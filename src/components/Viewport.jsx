import * as THREE from 'three'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, GizmoHelper, GizmoViewport, Html } from '@react-three/drei'
import { useApp, HINTS } from '../store.js'
import { cache, prep, sampleObject, layoutFor, applyShading, parseModel, rotAngle } from '../lib/models.js'
import { getModel } from '../lib/storage.js'
import { sliceWorld, chain, bounds2D } from '../lib/cad.js'
import { Area, EditorBtn, Menu, Seg, NumField, Btn } from './ui.jsx'
import { I } from './icons.jsx'

THREE.Object3D.DEFAULT_UP.set(0, 0, 1) // Z up, like Blender
const BG = '#3a3a3a'
const VIEWS = { front: [0, -1, 0.0001], back: [0, 1, 0.0001], right: [1, 0, 0.0001], left: [-1, 0, 0.0001], top: [0, -0.0001, 1], user: [0.65, -0.61, 0.44] }

/* ---------------- model loading ---------------- */
function useModel(m) {
  const [st, setSt] = useState({ obj: cache.get(m.id) || null })
  useEffect(() => {
    let alive = true
    const c = cache.get(m.id)
    if (c) { setSt({ obj: c }); return }
    if (m.sample) { const o = prep(sampleObject()); cache.set(m.id, o); setSt({ obj: o }); return }
    if (!m.modelRef) { setSt({ obj: null, err: 'This machine has no saved model' }); return }
    setSt({ obj: null, loading: true }); useApp.setState({ loading: 'Loading ' + m.name + '…' })
    getModel(m.modelRef).then((buf) => parseModel(buf, m.fmt)).then((o) => {
      if (!alive) return
      prep(o); cache.set(m.id, o); setSt({ obj: o }); useApp.setState({ loading: '' })
    }).catch(() => { if (alive) { setSt({ obj: null, err: 'Could not load the model' }); useApp.setState({ loading: '' }); useApp.getState().say('Could not load the 3D model for ' + m.name, 'error') } })
    return () => { alive = false }
  }, [m.id, m.modelRef, m.fmt, m.sample, m.name])
  return st
}

/* ---------------- floor grid + axes, Blender style ---------------- */
function Floor({ diag }) {
  const g = useMemo(() => {
    const step = Math.pow(10, Math.floor(Math.log10(Math.max(diag, 1e-6) / 1.5)))
    const size = step * 60, grp = new THREE.Group()
    const fine = new THREE.GridHelper(size, 600, 0x464646, 0x464646)
    const major = new THREE.GridHelper(size, 60, 0x555555, 0x555555)
    ;[fine, major].forEach((x) => { x.rotation.x = Math.PI / 2; x.material.transparent = true; x.material.depthWrite = false })
    fine.material.opacity = 0.55; major.material.opacity = 0.9
    const ax = (to, col) => { const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...to.map((v) => -v * size / 2)), new THREE.Vector3(...to.map((v) => v * size / 2))]); const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col })); l.position.z = diag * 0.0004; return l }
    grp.add(fine, major, ax([1, 0, 0], 0xb3364b), ax([0, 1, 0], 0x6c9d1e))
    return grp
  }, [diag])
  useEffect(() => () => g.traverse((o) => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose() }), [g])
  return <primitive object={g} />
}

/* ---------------- part tags ---------------- */
function Tags({ m }) {
  const ws = useApp((s) => s.workspace), sel = useApp((s) => s.selected), names = useApp((s) => s.showNames), quiz = useApp((s) => s.quiz)
  const reveal = {}
  if (ws === 'assess' && quiz && quiz.ans && !quiz.done) { const q = quiz.qs[quiz.i]; if (q.t === 'find') { reveal[q.pid] = 'right'; if (quiz.ans.near) reveal[quiz.ans.near] = 'wrong' } }
  const list = m.parts.filter((p) => (ws === 'assess' ? reveal[p.id] : !p.hide))
  return list.map((p) => {
    const on = ws !== 'assess' && sel && sel.type === 'part' && sel.id === p.id
    return (
      <Html key={p.id} position={p.pos} zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
        <button className={'tag ' + (on ? 'sel ' : '') + (reveal[p.id] || '')} style={{ pointerEvents: ws === 'assess' ? 'none' : 'auto' }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => { useApp.getState().select({ type: 'part', id: p.id }); useApp.setState({ fly: { pos: p.pos, t: Date.now() } }) }}>
          <b>{m.parts.indexOf(p) + 1}</b>{(names || on || reveal[p.id]) && <span>{p.name}</span>}
        </button>
      </Html>
    )
  })
}

function Helpers({ diag }) {
  const pts = useApp((s) => s.pts), quiz = useApp((s) => s.quiz), ws = useApp((s) => s.workspace)
  const list = ws === 'assess' ? (quiz && quiz.ans && quiz.ans.tap ? [quiz.ans.tap] : []) : pts
  const line = useMemo(() => {
    if (list.length !== 2) return null
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(list.map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: 0xffaf29, depthTest: false }))
    l.renderOrder = 10; return l
  }, [list.length === 2 ? list.flat().join(',') : ''])
  return (
    <>
      {list.map((p, i) => (
        <mesh key={i} position={p} renderOrder={10}>
          <sphereGeometry args={[diag * 0.007, 16, 12]} />
          <meshBasicMaterial color="#ffaf29" depthTest={false} />
        </mesh>
      ))}
      {line && <primitive object={line} />}
    </>
  )
}

/* ---------------- section plane (CAD) ---------------- */
function SectionOverlay({ obj, lay, rot }) {
  const sec = useApp((s) => s.section)
  const [geo, setGeo] = useState(null)
  useEffect(() => {
    if (!sec || !sec.on || !obj || !lay) { setGeo(null); return }
    const t = setTimeout(() => {
      obj.updateWorldMatrix(true, true)
      const segs = sliceWorld(obj, sec.axis, sec.value)
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs.flat()), 3))
      setGeo((old) => { if (old) old.dispose(); return g })
      const lines = chain(segs, sec.axis, lay.diag * 1e-5), b = bounds2D(lines)
      useApp.setState({ sectionInfo: { count: lines.length, w: b ? b.w : 0, h: b ? b.h : 0 } })
    }, 60)
    return () => clearTimeout(t)
  }, [sec, obj, lay, rot])
  if (!sec || !sec.on || !lay) return null
  const s = lay.size, pad = 1.15
  const plane = sec.axis === 'z' ? { pos: [0, 0, sec.value], rot: [0, 0, 0], size: [s.x * pad, s.y * pad] }
    : sec.axis === 'y' ? { pos: [0, sec.value, s.z / 2], rot: [Math.PI / 2, 0, 0], size: [s.x * pad, s.z * pad] }
    : { pos: [sec.value, 0, s.z / 2], rot: [0, Math.PI / 2, 0], size: [s.z * pad, s.y * pad] }
  return (
    <>
      <mesh position={plane.pos} rotation={plane.rot} renderOrder={5}>
        <planeGeometry args={plane.size} />
        <meshBasicMaterial color="#4772b3" transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {geo && <lineSegments geometry={geo} renderOrder={11}><lineBasicMaterial color="#ffaf29" depthTest={false} /></lineSegments>}
    </>
  )
}

/* ---------------- camera: fit, fly to part, view commands ---------------- */
function CameraRig({ lay, mroot }) {
  const { camera, size } = useThree(), controls = useThree((s) => s.controls)
  const fitKey = useApp((s) => s.fitKey), cmd = useApp((s) => s.viewCmd), fly = useApp((s) => s.fly)
  const anim = useRef(null), ok = size.width > 20 && size.height > 20
  const dist = () => { const v = THREE.MathUtils.degToRad(camera.fov / 2), h = Math.atan(Math.tan(v) * camera.aspect), r = lay.diag / 2; return Math.max(r / Math.tan(v), r / Math.tan(h)) * 1.12 }
  const go = (target, pos, instant) => {
    if (instant) { controls.target.copy(target); camera.position.copy(pos); controls.update(); anim.current = null; return }
    anim.current = { t0: performance.now(), fT: controls.target.clone(), tT: target, fP: camera.position.clone(), tP: pos }
  }
  const fitDir = (dir, instant) => { const t = new THREE.Vector3(0, 0, lay.size.z / 2); go(t, t.clone().add(new THREE.Vector3(...dir).normalize().multiplyScalar(dist())), instant) }
  useEffect(() => {
    if (!lay || !controls || !ok) return
    camera.near = lay.diag / 400; camera.far = lay.diag * 200; camera.updateProjectionMatrix()
    fitDir(VIEWS.user, true)
  }, [lay, controls, fitKey, ok])
  useEffect(() => {
    if (!cmd || !lay || !controls) return
    if (cmd.type === 'frame') { const dir = camera.position.clone().sub(controls.target); fitDir([dir.x, dir.y, dir.z]) }
    else if (cmd.type === 'zoomIn' || cmd.type === 'zoomOut') { const k = cmd.type === 'zoomIn' ? 0.75 : 1.33, p = controls.target.clone().add(camera.position.clone().sub(controls.target).multiplyScalar(k)); go(controls.target.clone(), p) }
    else if (VIEWS[cmd.type]) fitDir(VIEWS[cmd.type])
  }, [cmd])
  useEffect(() => {
    if (!fly || !controls || !mroot.current) return
    const to = mroot.current.localToWorld(new THREE.Vector3(...fly.pos)), d = to.clone().sub(controls.target)
    go(to, camera.position.clone().add(d))
  }, [fly])
  useFrame(() => {
    const a = anim.current
    if (!a || !controls) return
    const k = Math.min(1, (performance.now() - a.t0) / 420), e = 1 - Math.pow(1 - k, 3)
    controls.target.lerpVectors(a.fT, a.tT, e); camera.position.lerpVectors(a.fP, a.tP, e); controls.update()
    if (k >= 1) anim.current = null
  })
  return null
}

function Scene() {
  const m = useApp((s) => s.machines[s.curId])
  const shading = useApp((s) => s.shading), showGrid = useApp((s) => s.showGrid)
  const { obj } = useModel(m)
  const lay = useMemo(() => (obj ? layoutFor(obj, m.rot) : null), [obj, m.rot])
  const mroot = useRef()
  const scene = useThree((s) => s.scene), raycaster = useThree((s) => s.raycaster)
  useEffect(() => { if (obj) applyShading(obj, shading) }, [obj, shading])
  useEffect(() => {
    if (!lay) return
    useApp.setState({ diag: lay.diag, lay })
    scene.fog = new THREE.Fog(BG, lay.diag * 5, lay.diag * 22)
    raycaster.params.Points.threshold = lay.diag * 0.01
    obj.traverse((o) => { if (o.isPoints) o.material.size = lay.diag * 0.004 })
  }, [lay])
  useFrame(() => {
    const sp = obj && obj.spinners
    if (!sp) return
    const f = useApp.getState().frame
    sp.forEach((s) => { s.o.rotation.x = (s.v * f) / 24 })
  })
  const onClick = (e) => {
    if (e.delta > 6 || !mroot.current) return
    e.stopPropagation()
    const local = mroot.current.worldToLocal(e.point.clone()).toArray().map((n) => +n.toFixed(5))
    useApp.getState().tapModel(local)
  }
  return (
    <>
      <hemisphereLight args={['#ffffff', '#55585c', 1.5]} />
      <directionalLight position={[3, -4, 6]} intensity={2} />
      <directionalLight position={[-4, 3, 2]} intensity={0.5} />
      {showGrid && lay && <Floor diag={lay.diag} />}
      {obj && lay && (
        <group position={lay.offset}>
          <group ref={mroot} rotation={[rotAngle(m.rot), 0, 0]}>
            <primitive object={obj} onClick={onClick} />
            <Tags m={m} />
            <Helpers diag={lay.diag} />
          </group>
        </group>
      )}
      {obj && lay && <SectionOverlay obj={obj} lay={lay} rot={m.rot} />}
      <OrbitControls makeDefault enableDamping dampingFactor={0.14} />
      <CameraRig lay={lay} mroot={mroot} />
      <GizmoHelper alignment="top-right" margin={[62, 62]}>
        <GizmoViewport axisColors={['#ff3352', '#8bdc00', '#2890ff']} labelColor="#111" axisHeadScale={0.95} />
      </GizmoHelper>
    </>
  )
}

/* ---------------- overlays ---------------- */
const view = (type) => useApp.setState({ viewCmd: { type, t: Date.now() } })

function Toolbar() {
  const tool = useApp((s) => s.tool), setTool = useApp((s) => s.setTool), show = useApp((s) => s.showToolbar), can = useApp((s) => s.canEditCur())
  if (!show) return null
  const tools = [
    { id: 'select', icon: 'cursor', label: 'Select', kbd: 'W' },
    { id: 'part', icon: 'pin', label: 'Tag Part', kbd: 'Shift A', edit: true },
    { id: 'measure', icon: 'ruler', label: 'Measure', kbd: 'M' },
    { id: 'scale', icon: 'scale', label: 'Set Scale', kbd: 'S', edit: true },
  ].filter((t) => can || !t.edit)
  return (
    <div className="toolbar" role="toolbar" aria-label="Tools">
      {tools.map((t) => { const Ic = I[t.icon]; return <button key={t.id} className={tool === t.id ? 'on' : ''} onClick={() => setTool(t.id)} title={`${t.label} (${t.kbd})`} aria-label={t.label} aria-pressed={tool === t.id}><Ic size={18} /></button> })}
    </div>
  )
}

function NavButtons() {
  return (
    <div className="navbtns">
      <button onClick={() => view('zoomIn')} title="Zoom in" aria-label="Zoom in"><I.zoom size={17} /></button>
      <button onClick={() => view('zoomOut')} title="Zoom out" aria-label="Zoom out"><I.minus size={17} /></button>
      <button onClick={() => view('frame')} title="Frame all (Home)" aria-label="Frame all"><I.home size={17} /></button>
      <button onClick={() => view('front')} title="Front view (1)" aria-label="Front view"><I.camera size={17} /></button>
    </div>
  )
}

function Info() {
  const m = useApp((s) => s.cur()), sel = useApp((s) => s.selected), ws = useApp((s) => s.workspace), measure = useApp((s) => s.measure)
  const part = sel && sel.type === 'part' ? m.parts.find((p) => p.id === sel.id) : null
  const d = measure ? (m.mm ? fmtMm(measure.d * m.mm) : measure.d.toFixed(3) + ' u') : null
  return (
    <div className="vpinfo">
      <div>User Perspective</div>
      <div>(1) {m.name} {part ? '| ' + part.name : ''}</div>
      {ws === 'layout' && d && <div className="measure">Distance: {d}{!m.mm && ' · set the scale for mm'}</div>}
    </div>
  )
}
export const fmtMm = (v) => (v >= 1000 ? (v / 1000).toFixed(3) + ' m' : v >= 10 ? Math.round(v) + ' mm' : v.toFixed(1) + ' mm')

function Hint() {
  const ws = useApp((s) => s.workspace), tool = useApp((s) => s.tool), quiz = useApp((s) => s.quiz), m = useApp((s) => s.cur())
  let t = ''
  if (ws === 'layout' && tool !== 'select') t = HINTS[tool]
  if (ws === 'assess' && quiz && !quiz.done && !quiz.ans) { const q = quiz.qs[quiz.i]; if (q.t === 'find') { const p = m.parts.find((x) => x.id === q.pid); t = 'Click the ' + (p ? p.name : 'part') } }
  return t ? <div className="vphint">{t}</div> : null
}

/** Operator panel in the corner of the viewport, like Blender's "Adjust Last Operation". */
function ScaleOp() {
  const op = useApp((s) => s.scaleOp), setScale = useApp((s) => s.setScale)
  const [val, setVal] = useState(1000), [unit, setUnit] = useState(1)
  if (!op) return null
  return (
    <div className="oppanel" role="dialog" aria-label="Set scale">
      <div className="oph"><I.chevD size={12} /> Set Scale</div>
      <div className="opb">
        <div className="small dim">Real distance between the two points</div>
        <div className="oprow"><NumField label="Distance" value={val} step={unit === 1 ? 10 : 0.1} min={0} digits={2} onCommit={setVal} />
          <select className="sel" value={unit} onChange={(e) => setUnit(+e.target.value)} aria-label="Unit"><option value={1}>mm</option><option value={10}>cm</option><option value={1000}>m</option><option value={25.4}>in</option></select></div>
        <div className="oprow"><Btn primary onClick={() => setScale(val * unit)}>OK</Btn><Btn onClick={() => useApp.setState({ scaleOp: null, pts: [] })}>Cancel</Btn></div>
      </div>
    </div>
  )
}

function Loading() {
  const t = useApp((s) => s.loading)
  return t ? <div className="vploading">{t}</div> : null
}

function Header() {
  useApp((s) => s.machines[s.curId])
  const ws = useApp((s) => s.workspace), shading = useApp((s) => s.shading), names = useApp((s) => s.showNames), grid = useApp((s) => s.showGrid)
  const set = useApp.setState, st = useApp.getState
  return (
    <>
      <EditorBtn icon="cube" title="3D Viewport" />
      <span className="mode"><I.object />{ws === 'assess' ? 'Assessment Mode' : 'Layout Mode'}</span>
      <div className="hmenus">
        <Menu id="vp-view" label="View" items={[
          { label: 'Frame All', kbd: 'Home', icon: 'home', onClick: () => view('frame') },
          { sep: true },
          { label: 'Front', kbd: 'Numpad 1', onClick: () => view('front') }, { label: 'Right', kbd: 'Numpad 3', onClick: () => view('right') },
          { label: 'Top', kbd: 'Numpad 7', onClick: () => view('top') }, { label: 'User Perspective', onClick: () => view('user') },
          { sep: true },
          { label: 'Toolbar', kbd: 'T', check: st().showToolbar, onClick: () => set({ showToolbar: !st().showToolbar }) },
          { label: 'Part Names', check: names, onClick: () => set({ showNames: !names }) },
          { label: 'Floor Grid', check: grid, onClick: () => set({ showGrid: !grid }) },
        ]} />
        {ws === 'layout' && <Menu id="vp-select" label="Select" items={[
          { label: 'None', kbd: 'Alt A', onClick: () => st().select(null) },
          { label: 'Machine Model', onClick: () => st().select({ type: 'model' }) },
          { sep: true },
          ...st().cur().parts.slice(0, 20).map((p) => ({ label: p.name, icon: 'empty', onClick: () => { st().select({ type: 'part', id: p.id }); set({ fly: { pos: p.pos, t: Date.now() } }) } })),
        ]} />}
        {ws === 'layout' && st().canEditCur() && <Menu id="vp-add" label="Add" items={[
          { label: 'Part Tag', icon: 'pin', kbd: 'Shift A', onClick: () => st().setTool('part') },
          { label: 'Question', icon: 'question', onClick: () => { addQuestion(); set({ mobilePane: 'props' }) } },
        ]} />}
      </div>
      <span className="grow" />
      <button className={'hbtn ' + (names ? 'on' : '')} onClick={() => set({ showNames: !names })} title="Show part names" aria-pressed={names}><I.tag /></button>
      <button className={'hbtn ' + (grid ? 'on' : '')} onClick={() => set({ showGrid: !grid })} title="Show floor grid" aria-pressed={grid}><I.grid /></button>
      <Seg value={shading} onChange={(v) => set({ shading: v })} options={[{ v: 'wire', icon: 'wire', title: 'Wireframe' }, { v: 'solid', icon: 'solid', title: 'Solid' }, { v: 'material', icon: 'material', title: 'Material Preview' }]} />
    </>
  )
}

export function addQuestion() {
  const st = useApp.getState(), id = Math.random().toString(36).slice(2, 10)
  st.edit((d) => { d.mcq.push({ id, q: 'New question', opts: ['Correct answer', 'Wrong answer'], ans: 0 }) }, 'Add Question')
  st.select({ type: 'mcq', id })
}

export default function Viewport({ className = '' }) {
  const ws = useApp((s) => s.workspace)
  return (
    <Area className={'a-vp ' + className} header={<Header />}>
      <div className="vp">
        <Canvas frameloop={ws === 'layout' || ws === 'assess' ? 'always' : 'never'} dpr={[1, 2]} camera={{ fov: 40, near: 0.01, far: 1000, position: [5, -5, 4] }} gl={{ antialias: true }}
          onPointerMissed={(e) => { if (e.type !== 'click') return; const s = useApp.getState(); if (s.workspace === 'assess') { if (s.quiz && !s.quiz.ans && !s.quiz.done) s.say('Click on the machine itself') } else if (s.tool === 'select') s.select(null) }}>
          <color attach="background" args={[BG]} />
          <Scene />
        </Canvas>
        {ws === 'layout' && <Toolbar />}
        <Info />
        <NavButtons />
        <Hint />
        {ws === 'layout' && <ScaleOp />}
        <Loading />
      </div>
    </Area>
  )
}
