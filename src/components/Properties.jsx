import * as THREE from 'three'
import { useState } from 'react'
import { useApp } from '../store.js'
import { cache, exportZip, rotAngle } from '../lib/models.js'
import { putClip, download, dlMsg, getMode } from '../lib/storage.js'
import { Area, EditorBtn, Panel, Prop, TextField, NumField, Check, Btn, ClipVideo, Seg } from './ui.jsx'
import { sliceWorld, chain, toDXF } from '../lib/cad.js'
import { fname } from '../lib/models.js'
import { I } from './icons.jsx'
import { addQuestion, fmtMm } from './Viewport.jsx'

const TABS = [
  { id: 'tool', icon: 'wrench', label: 'Active Tool' },
  { id: 'scene', icon: 'scene', label: 'Machine' },
  { id: 'object', icon: 'object', label: 'Part' },
  { id: 'questions', icon: 'question', label: 'Questions' },
  { id: 'export', icon: 'printer', label: 'Export' },
]

/* model-local <-> scene (world) coordinates, so Location reads like Blender's object location */
const toWorld = (pos, m, lay) => { const v = new THREE.Vector3(...pos).applyAxisAngle(new THREE.Vector3(1, 0, 0), rotAngle(m.rot)); if (lay) v.add(new THREE.Vector3(...lay.offset)); return v }
const toLocal = (w, m, lay) => { const v = w.clone(); if (lay) v.sub(new THREE.Vector3(...lay.offset)); return v.applyAxisAngle(new THREE.Vector3(1, 0, 0), -rotAngle(m.rot)).toArray().map((n) => +n.toFixed(5)) }

function ToolTab() {
  const tool = useApp((s) => s.tool), measure = useApp((s) => s.measure), m = useApp((s) => s.cur())
  const info = {
    select: ['Select', 'Click a part tag in the viewport or a row in the outliner to select it. Drag to orbit, right-drag or two fingers to pan, scroll or pinch to zoom.'],
    part: ['Tag Part', 'Click the model where a part is. A tag named Part, Part.001… is added and selected so you can name it in the Part tab.'],
    measure: ['Measure', 'Click two points on the model. The distance shows in the viewport.'],
    scale: ['Set Scale', 'Click two points whose real distance you know, such as both ends of the base, then type that distance.'],
  }[tool]
  return (
    <>
      <Panel title={info[0]}><p className="ptext">{info[1]}</p></Panel>
      {tool === 'measure' && <Panel title="Result"><Prop label="Distance"><div className="ro">{measure ? (m.mm ? fmtMm(measure.d * m.mm) : measure.d.toFixed(4) + ' units') : '—'}</div></Prop>{!m.mm && <p className="ptext dim">Set the scale to read millimetres.</p>}</Panel>}
      <Panel title="Keyboard" open={false}>
        <div className="keys">
          {[['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'], ['Home', 'Frame all'], ['1 / 3 / 7', 'Front / right / top'], ['W / Shift A / M / S', 'Select / tag / measure / scale'], ['X or Delete', 'Delete selected'], ['Space', 'Play / pause'], ['T', 'Toolbar'], ['Esc', 'Cancel tool']].map(([k, v]) => <div key={k}><kbd>{k}</kbd><span>{v}</span></div>)}
        </div>
      </Panel>
    </>
  )
}

function SceneTab() {
  const m = useApp((s) => s.cur()), lay = useApp((s) => s.lay), mode = useApp((s) => s.mode)
  const st = useApp.getState, can = st().canEditCur()
  const sz = lay ? lay.size : null
  return (
    <>
      <Panel title="Machine">
        <Prop label="Name"><TextField value={m.name} disabled={!can} onCommit={(v) => v.trim() && st().edit((d) => { d.name = v.trim() }, 'Rename machine')} /></Prop>
        <Prop label="Source"><div className="ro">{m.sample ? 'Built-in sample' : (m.fmt || '').toUpperCase() + ' file'}</div></Prop>
        <Prop label="Storage"><div className="ro">{m.sample ? 'Not saved' : m.unsaved ? 'This view only' : mode === 'cloud' ? 'Shared in this app' : mode === 'local' ? 'This browser' : 'Memory only'}</div></Prop>
      </Panel>
      <Panel title="Units">
        <Prop label="1 unit ="><NumField value={m.mm} unit="mm" step={1} min={0.0001} digits={3} disabled={!can} onCommit={(v) => st().edit((d) => { d.mm = v }, 'Change scale')} /></Prop>
        <Prop label=""><Btn icon="scale" disabled={!can} onClick={() => { st().setWorkspace('layout'); st().setTool('scale') }}>Set from two points</Btn></Prop>
        {sz && <>
          <Prop label="Dimensions X"><div className="ro">{m.mm ? fmtMm(sz.x * m.mm) : sz.x.toFixed(3) + ' u'}</div></Prop>
          <Prop label="Y"><div className="ro">{m.mm ? fmtMm(sz.y * m.mm) : sz.y.toFixed(3) + ' u'}</div></Prop>
          <Prop label="Z"><div className="ro">{m.mm ? fmtMm(sz.z * m.mm) : sz.z.toFixed(3) + ' u'}</div></Prop>
        </>}
      </Panel>
      <Panel title="Orientation">
        <Prop label="Rotation X"><div className="ro">{Math.round((rotAngle(m.rot) * 180) / Math.PI)}°</div></Prop>
        <Prop label=""><Btn icon="rotate" disabled={!can} onClick={() => st().edit((d) => { d.rot = ((d.rot || 0) + 1) % 4 }, 'Rotate 90°')}>Rotate 90°</Btn></Prop>
        <p className="ptext dim">Scans often arrive lying on their side. Rotate until the machine stands on the grid. Part tags stay attached.</p>
      </Panel>
      <Panel title="Assessment">
        <Prop label="Pass mark"><NumField value={m.pass || 80} unit="%" step={5} min={0} max={100} digits={0} disabled={!can} onCommit={(v) => st().edit((d) => { d.pass = Math.round(v) }, 'Change pass mark')} /></Prop>
        <Prop label="Questions"><div className="ro">{m.parts.filter((p) => p.ask !== false).length} find · {m.mcq.length} multiple choice</div></Prop>
      </Panel>
      {!m.sample && can && (
        <Panel title="Delete" open={false}>
          <Btn danger icon="trash" onClick={() => useApp.setState({ dialog: { title: 'Delete ' + m.name + '?', text: 'This removes the model, its parts and its questions' + (mode === 'cloud' ? ' for everyone using this app.' : '.'), ok: 'Delete', onOk: () => st().deleteMachine(m.id) } })}>Delete machine</Btn>
        </Panel>
      )}
    </>
  )
}

function ObjectTab() {
  const m = useApp((s) => s.cur()), sel = useApp((s) => s.selected), lay = useApp((s) => s.lay)
  const st = useApp.getState, can = st().canEditCur()
  const [busy, setBusy] = useState(false)
  const p = sel && sel.type === 'part' ? m.parts.find((x) => x.id === sel.id) : null
  if (!p) return <div className="empty-tab"><I.object /><p>No part selected.</p><p className="dim">Select a tag in the viewport or outliner{can ? ', or use Tag Part in the toolbar to add one.' : '.'}</p></div>
  const upd = (fn, label) => st().edit((d) => fn(d.parts.find((x) => x.id === p.id)), label)
  const w = toWorld(p.pos, m, lay), k = m.mm || 1, unit = m.mm ? 'mm' : 'u'
  const setAxis = (i, val) => { const nw = w.clone(); nw.setComponent(i, val / k); upd((x) => { x.pos = toLocal(nw, m, lay) }, 'Move ' + p.name) }
  return (
    <>
      <div className="objname"><I.empty /><TextField value={p.name} disabled={!can} onCommit={(v) => v.trim() && upd((x) => { x.name = v.trim() }, 'Rename part')} /></div>
      <Panel title="Part">
        <Prop label="Description" full><TextField multiline maxLength={500} value={p.desc} disabled={!can} placeholder="What it does, or a safety note" onCommit={(v) => upd((x) => { x.desc = v.trim() }, 'Edit description')} /></Prop>
      </Panel>
      <Panel title="Transform">
        {['X', 'Y', 'Z'].map((a, i) => <Prop key={a} label={i === 0 ? 'Location ' + a : a}><NumField value={w.getComponent(i) * k} unit={unit} step={m.mm ? 5 : 0.01} digits={m.mm ? 1 : 3} disabled={!can} onCommit={(v) => setAxis(i, v)} /></Prop>)}
      </Panel>
      <Panel title="Running Clip">
        {p.clip || p.clipUrl ? <ClipVideo refId={p.clip} url={p.clipUrl} start={p.clipT} /> : <p className="ptext dim">A short video of this part working. Trainees see it after they answer.</p>}
        {can && <Prop label="">
          <label className="btn filebtn"><I.upload size={14} />{busy ? 'Uploading…' : p.clip || p.clipUrl ? 'Replace clip' : 'Add clip'}
            <input type="file" accept="video/*" disabled={busy} onChange={async (e) => {
              const f = e.target.files[0]; e.target.value = ''; if (!f) return
              if (m.sample || m.unsaved) { const u = URL.createObjectURL(f); upd((x) => { x.clipUrl = u; x.clip = null }, 'Add clip'); st().say('Clip added for this view only'); return }
              setBusy(true)
              try { const ref = await putClip(f); upd((x) => { x.clip = ref; x.clipUrl = '' }, 'Add clip') } catch { st().say('The clip did not upload (32 MB limit in the app)', 'error') }
              setBusy(false)
            }} />
          </label>
        </Prop>}
        {(p.clip || p.clipUrl) && <Prop label="Start at"><NumField value={p.clipT || 0} unit="s" step={0.5} min={0} digits={1} disabled={!can} onCommit={(v) => upd((x) => { x.clipT = v }, 'Clip start')} /></Prop>}
        {(p.clip || p.clipUrl) && can && <Prop label=""><Btn icon="x" onClick={() => upd((x) => { x.clip = null; x.clipUrl = '' }, 'Remove clip')}>Remove clip</Btn></Prop>}
      </Panel>
      <Panel title="Visibility">
        <Prop label=""><Check checked={!p.hide} disabled={!can} label="Show in viewport" onChange={(v) => upd((x) => { x.hide = !v }, 'Toggle visibility')} /></Prop>
        <Prop label=""><Check checked={p.ask !== false} disabled={!can} label="Ask trainees to find it" onChange={(v) => upd((x) => { x.ask = v }, 'Toggle assessment')} /></Prop>
      </Panel>
      {can && <div className="pad"><Btn danger icon="trash" onClick={() => st().deleteSelected()}>Delete part</Btn></div>}
    </>
  )
}

function QuestionsTab() {
  const m = useApp((s) => s.cur()), sel = useApp((s) => s.selected)
  const st = useApp.getState, can = st().canEditCur()
  const q = sel && sel.type === 'mcq' ? m.mcq.find((x) => x.id === sel.id) : null
  const upd = (fn, label) => st().edit((d) => fn(d.mcq.find((x) => x.id === q.id)), label)
  const move = (dir) => st().edit((d) => { const i = d.mcq.findIndex((x) => x.id === q.id), j = i + dir; if (j < 0 || j >= d.mcq.length) return; [d.mcq[i], d.mcq[j]] = [d.mcq[j], d.mcq[i]] }, 'Move question')
  return (
    <>
      <Panel title="Multiple Choice">
        <div className="uilist">
          <div className="uirows" role="listbox" aria-label="Questions">
            {m.mcq.length ? m.mcq.map((x) => (
              <div key={x.id} role="option" aria-selected={q === x} className={'uirow ' + (q === x ? 'on' : '')} onClick={() => st().select({ type: 'mcq', id: x.id })}><I.text size={13} /><span>{x.q}</span></div>
            )) : <div className="uirow empty">No questions yet</div>}
          </div>
          {can && <div className="uiside">
            <button onClick={addQuestion} title="Add question" aria-label="Add question"><I.plus size={14} /></button>
            <button onClick={() => st().deleteSelected()} disabled={!q} title="Remove question" aria-label="Remove question"><I.minus size={14} /></button>
            <span className="gap" />
            <button onClick={() => move(-1)} disabled={!q} title="Move up" aria-label="Move up"><I.up size={14} /></button>
            <button onClick={() => move(1)} disabled={!q} title="Move down" aria-label="Move down"><I.down size={14} /></button>
          </div>}
        </div>
        <p className="ptext dim">Every part marked with the camera icon in the outliner also becomes a "find this part" question.</p>
      </Panel>
      {q && (
        <Panel title="Question">
          <Prop label="Text" full><TextField multiline maxLength={300} value={q.q} disabled={!can} onCommit={(v) => v.trim() && upd((x) => { x.q = v.trim() }, 'Edit question')} /></Prop>
          <div className="answers">
            <div className="small dim">Answers · tick the correct one</div>
            {[0, 1, 2, 3].map((i) => (
              <div className="ansrow" key={i}>
                <Check checked={q.ans === i && !!q.opts[i]} disabled={!can || !q.opts[i]} onChange={() => upd((x) => { x.ans = i }, 'Set correct answer')} />
                <TextField value={q.opts[i] || ''} disabled={!can} placeholder={'Answer ' + (i + 1) + (i > 1 ? ' (optional)' : '')} maxLength={140}
                  onCommit={(v) => upd((x) => {
                    const o = [...x.opts]; o[i] = v.trim()
                    const keep = o.map((t, k) => ({ t, k })).filter((p) => p.t)
                    if (keep.length < 2) { st().say('A question needs at least two answers', 'error'); return }
                    const ni = keep.findIndex((p) => p.k === x.ans)
                    x.opts = keep.map((p) => p.t); x.ans = ni >= 0 ? ni : 0
                  }, 'Edit answer')} />
              </div>
            ))}
          </div>
        </Panel>
      )}
    </>
  )
}

function ExportTab() {
  const m = useApp((s) => s.cur())
  const [msg, setMsg] = useState('')
  const run = async () => {
    const obj = cache.get(m.id)
    if (!obj) { setMsg('The model is still loading'); return }
    setMsg('Building files…')
    try {
      const r = await exportZip(m, obj)
      setMsg('Ready, confirm the download')
      await download(r.name, r.blob)
      setMsg('Saved.' + (r.mesh ? '' : ' This model is a point cloud, so there is no STL.') + (m.mm ? '' : ' Set the scale first for real millimetres.'))
    } catch (e) { setMsg(e && e.code ? dlMsg(e) : 'Could not build the export') }
  }
  return (
    <>
      <Panel title="3D Files">
        <p className="ptext">One ZIP with an STL in millimetres (Z up, for 3D printing), a GLB in metres for AR and the web, and the parts list with questions as JSON.</p>
        <Prop label=""><Btn primary icon="download" onClick={run}>Export STL + GLB</Btn></Prop>
        {msg && <p className="ptext dim" role="status">{msg}</p>}
      </Panel>
      <SectionPanel />
      <Panel title="Web Viewer and AR">
        <p className="ptext">Look at the model full screen, and on a phone place it in the room at real size.</p>
        <Prop label=""><Btn icon="camera" onClick={() => useApp.setState({ arOpen: true })}>View in AR</Btn></Prop>
      </Panel>
      <Panel title="Video Frames" open={false}>
        <p className="ptext">To save the sharpest frames of a video for a photo scan, use the Video workspace.</p>
        <Prop label=""><Btn icon="film" onClick={() => useApp.getState().setWorkspace('video')}>Open Video workspace</Btn></Prop>
      </Panel>
      <Panel title="Storage" open={false}><p className="ptext dim">{getMode() === 'cloud' ? 'Machines are shared with everyone you share this app with.' : 'Machines are saved in this browser (IndexedDB).'}</p></Panel>
    </>
  )
}

const RANGE = (lay, axis) => { const s = lay.size; return axis === 'x' ? [-s.x / 2, s.x / 2] : axis === 'y' ? [-s.y / 2, s.y / 2] : [0, s.z] }

/** Cut the model with a plane and save the outline as DXF for CAD. */
function SectionPanel() {
  const m = useApp((s) => s.cur()), lay = useApp((s) => s.lay), sec = useApp((s) => s.section), info = useApp((s) => s.sectionInfo)
  const [msg, setMsg] = useState('')
  if (!lay) return null
  const k = m.mm || 1, unit = m.mm ? 'mm' : 'u'
  const cur = sec || { axis: 'z', value: lay.size.z / 2, on: false }
  const setSec = (p) => useApp.setState({ section: { ...cur, ...p } })
  const [lo, hi] = RANGE(lay, cur.axis)
  const exportDxf = async () => {
    const obj = cache.get(m.id)
    if (!obj) return
    const lines = chain(sliceWorld(obj, cur.axis, cur.value), cur.axis, lay.diag * 1e-5)
    if (!lines.length) { setMsg('The plane doesn’t cross the model here'); return }
    setMsg('Ready, confirm the download')
    try {
      await download(`${fname(m.name)} section ${cur.axis.toUpperCase()} ${Math.round(cur.value * k)}${unit}.dxf`, new Blob([toDXF(lines, k)], { type: 'application/dxf' }))
      setMsg(`Saved ${lines.length} outline${lines.length === 1 ? '' : 's'}${m.mm ? ' in millimetres' : '. Set the scale for millimetres'}.`)
    } catch (e) { setMsg(e && e.code ? dlMsg(e) : 'Could not save the DXF') }
  }
  return (
    <Panel title="Section to CAD (DXF)">
      <p className="ptext">Slice the scan with a plane and save the outline. Import the DXF into Fusion, SolidWorks, FreeCAD or AutoCAD to trace or extrude real parts. The STL above also imports into CAD as a mesh.</p>
      <Prop label="Plane"><Seg value={cur.axis} onChange={(a) => { const [l, h] = RANGE(lay, a); setSec({ axis: a, value: (l + h) / 2, on: true }) }} options={[{ v: 'x', label: 'X' }, { v: 'y', label: 'Y' }, { v: 'z', label: 'Z' }]} /></Prop>
      <Prop label="Position"><NumField value={cur.value * k} unit={unit} step={(hi - lo) * k / 100} min={lo * k} max={hi * k} digits={m.mm ? 1 : 3} onCommit={(v) => setSec({ value: v / k, on: true })} /></Prop>
      <Prop label=""><input type="range" className="slider" min={lo} max={hi} step={(hi - lo) / 400} value={cur.value} onChange={(e) => setSec({ value: +e.target.value, on: true })} aria-label="Section position" /></Prop>
      <Prop label=""><Check checked={cur.on} onChange={(on) => setSec({ on })} label="Show in viewport" /></Prop>
      {cur.on && info && <Prop label="Outline"><div className="ro">{info.count ? `${info.count} line${info.count === 1 ? '' : 's'} · ${(info.w * k).toFixed(m.mm ? 0 : 3)} × ${(info.h * k).toFixed(m.mm ? 0 : 3)} ${unit}` : 'No cut here'}</div></Prop>}
      <Prop label=""><Btn primary icon="download" onClick={exportDxf}>Export DXF</Btn></Prop>
      {msg && <p className="ptext dim" role="status">{msg}</p>}
    </Panel>
  )
}

export default function Properties({ className = '' }) {
  const tab = useApp((s) => s.propTab)
  const T = TABS.find((t) => t.id === tab) || TABS[1]
  return (
    <Area className={'a-props ' + className} header={<><EditorBtn icon="wrench" title="Properties" /><span className="htitle">{T.label}</span></>}>
      <div className="props">
        <nav className="ptabs" aria-label="Property tabs">
          {TABS.map((t) => { const Ic = I[t.icon]; return <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => useApp.setState({ propTab: t.id })} title={t.label} aria-label={t.label} aria-pressed={tab === t.id}><Ic /></button> })}
        </nav>
        <div className="pscroll">
          {tab === 'tool' && <ToolTab />}
          {tab === 'scene' && <SceneTab />}
          {tab === 'object' && <ObjectTab />}
          {tab === 'questions' && <QuestionsTab />}
          {tab === 'export' && <ExportTab />}
        </div>
      </div>
    </Area>
  )
}
