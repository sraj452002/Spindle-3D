import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js'
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'

export const FORMATS = ['glb', 'gltf', 'obj', 'stl', 'ply', 'zip']
export const cache = new Map() // machine id -> Object3D
const ORIG = new WeakMap() // mesh -> its own material
const BOX = new WeakMap() // object -> local bounding box

const grey = () => new THREE.MeshStandardMaterial({ color: 0xa9b1b6, roughness: 0.6, metalness: 0.15 })
const withVertexColors = (m) => { m.vertexColors = true; m.color.set(0xffffff); return m }

export async function parseModel(buf, fmt) {
  if (fmt === 'zip') return (await parseZip(buf)).obj
  if (fmt === 'glb' || fmt === 'gltf') return (await new GLTFLoader().parseAsync(buf, '')).scene
  if (fmt === 'obj') {
    const o = new OBJLoader().parse(new TextDecoder().decode(buf))
    o.traverse((c) => { if (c.isMesh) c.material = grey() })
    return o
  }
  if (fmt === 'stl') {
    const g = new STLLoader().parse(buf)
    g.computeVertexNormals()
    return new THREE.Mesh(g, g.hasColors ? withVertexColors(grey()) : grey())
  }
  if (fmt === 'ply') {
    const l = new PLYLoader()
    l.setCustomPropertyNameMapping({ fdc: ['f_dc_0', 'f_dc_1', 'f_dc_2'] }) // Gaussian-splat colours
    const g = l.parse(buf)
    if (!g.attributes.color && g.attributes.fdc) {
      const f = g.attributes.fdc.array, c = new Float32Array(f.length)
      for (let i = 0; i < f.length; i++) c[i] = Math.min(1, Math.max(0, 0.5 + 0.2821 * f[i]))
      g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    }
    const col = !!g.attributes.color
    if (g.index) {
      if (!g.attributes.normal) g.computeVertexNormals()
      return new THREE.Mesh(g, col ? withVertexColors(grey()) : grey())
    }
    return new THREE.Points(g, new THREE.PointsMaterial({ size: 0.01, vertexColors: col, color: col ? 0xffffff : 0xa9b1b6 }))
  }
  throw new Error('format')
}

/** A scanning service's ZIP: GLB, GLTF with its files, OBJ + MTL + textures, STL or PLY (meshes preferred over splats). */
export async function parseZip(buf) {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(buf)
  const files = Object.values(zip.files).filter((f) => !f.dir && !f.name.includes('__MACOSX') && !f.name.split('/').pop().startsWith('.'))
  const by = (ext) => files.filter((f) => f.name.toLowerCase().endsWith('.' + ext)).sort((a, b) => a.name.length - b.name.length)
  const glb = by('glb')[0]
  if (glb) return { obj: await parseModel(await glb.async('arraybuffer'), 'glb'), inner: 'glb' }
  const urls = new Map()
  for (const f of files) {
    if (/\.(gltf|obj|mtl)$/i.test(f.name)) continue
    urls.set(f.name.split('/').pop().toLowerCase(), URL.createObjectURL(await f.async('blob')))
  }
  const manager = new THREE.LoadingManager()
  manager.setURLModifier((u) => { const k = decodeURIComponent(String(u).split(/[\\/]/).pop().split('?')[0]).toLowerCase(); return urls.get(k) || u })
  const gltf = by('gltf')[0]
  if (gltf) return { obj: (await new GLTFLoader(manager).parseAsync(await gltf.async('string'), '')).scene, inner: 'gltf' }
  const objF = by('obj')[0]
  if (objF) {
    const loader = new OBJLoader(manager), mtl = by('mtl')[0]
    if (mtl) { const mats = new MTLLoader(manager).parse(await mtl.async('string'), ''); mats.preload(); loader.setMaterials(mats) }
    const o = loader.parse(await objF.async('string'))
    if (!mtl) o.traverse((c) => { if (c.isMesh) c.material = grey() })
    return { obj: o, inner: 'obj' }
  }
  for (const e of ['stl', 'ply']) { const f = by(e)[0]; if (f) return { obj: await parseModel(await f.async('arraybuffer'), e), inner: e } }
  throw new Error('No 3D model found in the ZIP')
}

/** Record materials and the local box once, before the object is mounted. */
export function prep(o) {
  o.updateMatrixWorld(true)
  BOX.set(o, new THREE.Box3().setFromObject(o))
  o.traverse((c) => { if (c.isMesh) ORIG.set(c, c.material) })
  return o
}

/** The world is Z-up like Blender. rot counts quarter turns; 0 = model was authored Y-up (GLB), 1 = Z-up (STL). */
export const rotAngle = (rot) => ((1 - (rot || 0)) * Math.PI) / 2

export function layoutFor(obj, rot) {
  const b = (BOX.get(obj) || new THREE.Box3().setFromObject(obj)).clone().applyMatrix4(new THREE.Matrix4().makeRotationX(rotAngle(rot)))
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3())
  return { offset: [-c.x, -c.y, -b.min.z], size: s, diag: s.length() || 1 }
}

const solidMat = new THREE.MeshStandardMaterial({ color: 0xbdbdbd, roughness: 0.78, metalness: 0 })
const wireMat = new THREE.MeshBasicMaterial({ color: 0x0d0d0d, wireframe: true })
export function applyShading(o, mode) {
  o.traverse((c) => {
    if (!c.isMesh) return
    c.material = mode === 'solid' ? solidMat : mode === 'wire' ? wireMat : ORIG.get(c) || c.material
  })
  o.traverse((c) => { if (c.isPoints) c.visible = true })
}

export const fname = (s) => String(s || 'machine').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'machine'

/** STL in millimetres (Z up), GLB in metres (Y up, glTF standard), and a parts list. */
export async function exportZip(m, obj) {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip(), base = fname(m.name), c = obj.clone(true)
  const src = [], dst = []
  obj.traverse((x) => src.push(x)); c.traverse((x) => dst.push(x))
  dst.forEach((x, i) => { if (x.isMesh && ORIG.has(src[i])) x.material = ORIG.get(src[i]) })
  let mesh = false
  c.traverse((x) => { if (x.isMesh) mesh = true })
  const g1 = new THREE.Group()
  g1.rotation.x = rotAngle(m.rot); g1.scale.setScalar(m.mm || 1); g1.add(c); g1.updateMatrixWorld(true)
  if (mesh) zip.file(`${base} ${m.mm ? 'mm' : 'model units'}.stl`, new STLExporter().parse(g1, { binary: true }).buffer)
  g1.remove(c)
  const g2 = new THREE.Group()
  g2.rotation.x = rotAngle(m.rot) - Math.PI / 2; g2.scale.setScalar(m.mm ? m.mm / 1000 : 1); g2.add(c); g2.updateMatrixWorld(true)
  zip.file(`${base}.glb`, await new GLTFExporter().parseAsync(g2, { binary: true }))
  zip.file(`${base} parts.json`, JSON.stringify({
    machine: m.name, millimetresPerModelUnit: m.mm || null,
    parts: m.parts.map((p) => ({ name: p.name, description: p.desc, position: p.pos, inAssessment: p.ask !== false })),
    questions: m.mcq.map((q) => ({ question: q.q, answers: q.opts, correct: q.opts[q.ans] })),
  }, null, 2))
  return { blob: await zip.generateAsync({ type: 'blob' }), mesh, name: `${base} 3D files.zip` }
}

/** GLB (Y up, metres when the scale is set) for the AR viewer. */
export async function exportGLB(m, obj) {
  const c = obj.clone(true), src = [], dst = []
  obj.traverse((x) => src.push(x)); c.traverse((x) => dst.push(x))
  dst.forEach((x, i) => { if (x.isMesh && ORIG.has(src[i])) x.material = ORIG.get(src[i]) })
  const g = new THREE.Group()
  g.rotation.x = rotAngle(m.rot) - Math.PI / 2; g.scale.setScalar(m.mm ? m.mm / 1000 : 1); g.add(c); g.updateMatrixWorld(true)
  return new Blob([await new GLTFExporter().parseAsync(g, { binary: true })], { type: 'model/gltf-binary' })
}

/* ---------------- sample machine (authored Y-up, metres) ---------------- */
export function sampleObject() {
  const g = new THREE.Group(), M = (c, r = 0.5, m = 0.3) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })
  const steel = M(0x3b444b, 0.7, 0.4), blue = M(0x285877, 0.45, 0.35), blue2 = M(0x3d6f91, 0.45, 0.35), orng = M(0xe8560a, 0.5, 0.2), bright = M(0xb9c3c9, 0.3, 0.8)
  const light = M(0xd8dde0, 0.6, 0.1), red = M(0xd0221b, 0.4, 0.1), yel = M(0xf2c200, 0.5, 0.1), dark = M(0x22292e, 0.6, 0.3), pump = M(0x56707c, 0.5, 0.4), grn = M(0x1f9d55, 0.5, 0.1)
  const box = (w, h, d, mt, x, y, z, p = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mt); o.position.set(x, y, z); p.add(o); return o }
  const cyl = (r, l, mt, x, y, z, ax = 'x', p = g) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 40), mt)
    if (ax === 'x') o.rotation.z = Math.PI / 2
    if (ax === 'z') o.rotation.x = Math.PI / 2
    o.position.set(x, y, z); p.add(o); return o
  }
  box(1.9, 0.08, 0.8, steel, 0, 0.04, 0)
  box(0.36, 0.06, 0.34, dark, -0.58, 0.11, 0); cyl(0.18, 0.5, blue, -0.58, 0.32, 0); cyl(0.16, 0.06, dark, -0.86, 0.32, 0)
  for (let i = 0; i < 5; i++) cyl(0.19, 0.02, blue2, -0.76 + i * 0.09, 0.32, 0)
  box(0.12, 0.08, 0.14, dark, -0.55, 0.53, 0)
  const cp = new THREE.Group(); cp.position.set(-0.27, 0.32, 0); g.add(cp); cyl(0.07, 0.12, orng, 0, 0, 0, 'x', cp); box(0.13, 0.02, 0.02, dark, 0, 0.07, 0, cp)
  cyl(0.03, 0.06, bright, -0.19, 0.32, 0)
  box(0.38, 0.42, 0.4, blue2, 0.02, 0.29, 0); box(0.42, 0.04, 0.44, dark, 0.02, 0.52, 0)
  cyl(0.035, 0.3, bright, 0.32, 0.36, 0)
  const fw = new THREE.Group(); fw.position.set(0.46, 0.36, 0); g.add(fw); cyl(0.26, 0.07, bright, 0, 0, 0, 'x', fw); cyl(0.07, 0.11, dark, 0, 0, 0, 'x', fw); box(0.075, 0.05, 0.05, orng, 0, 0.235, 0, fw)
  box(0.22, 0.04, 0.22, dark, 0.75, 0.1, 0.18); cyl(0.11, 0.32, pump, 0.75, 0.28, 0.18, 'y'); cyl(0.12, 0.03, orng, 0.75, 0.455, 0.18, 'y'); cyl(0.03, 0.3, bright, 0.75, 0.36, -0.02, 'z')
  box(0.06, 0.7, 0.06, dark, -0.82, 0.43, -0.32); box(0.3, 0.36, 0.1, light, -0.82, 0.9, -0.32)
  cyl(0.07, 0.02, yel, -0.82, 0.98, -0.26, 'z'); cyl(0.05, 0.05, red, -0.82, 0.98, -0.235, 'z'); cyl(0.03, 0.02, grn, -0.88, 0.82, -0.26, 'z'); cyl(0.03, 0.02, dark, -0.76, 0.82, -0.26, 'z')
  g.name = 'Sample machine'
  g.userData = {}
  Object.defineProperty(g, 'spinners', { value: [{ o: cp, v: 22 }, { o: fw, v: 7 }], enumerable: false })
  return g
}

export const SAMPLE = {
  id: 'sample', sample: true, name: 'Sample machine', fmt: 'sample', mm: 1000, rot: 0, pass: 80,
  parts: [
    { id: 's1', name: 'Electric motor', desc: 'Drives the whole machine. Check it for heat and unusual noise at the start of each shift.', pos: [-0.7, 0.52, 0.04], ask: true },
    { id: 's2', name: 'Shaft coupling', desc: 'Joins the motor shaft to the gearbox and takes up small misalignment. It must stay behind its guard.', pos: [-0.27, 0.4, 0], ask: true },
    { id: 's3', name: 'Gearbox', desc: 'Lowers the motor speed and raises torque for the flywheel. Check the oil level weekly.', pos: [0.02, 0.55, 0], ask: true },
    { id: 's4', name: 'Flywheel', desc: 'Stores energy to smooth out the load. It keeps turning after a stop, so wait until it is still.', pos: [0.46, 0.63, 0], ask: true },
    { id: 's5', name: 'Hydraulic pump', desc: 'Pushes oil to the press cylinders. Look for leaks around the outlet.', pos: [0.75, 0.48, 0.18], ask: true },
    { id: 's6', name: 'Emergency stop', desc: 'Red mushroom button. Press it to stop all motion at once; twist to release.', pos: [-0.82, 0.98, -0.2], ask: true },
  ],
  mcq: [
    { id: 'm1', q: 'The machine is running and you notice a guard is open. What do you do first?', opts: ['Press the emergency stop', 'Close the guard while it runs', 'Finish the job, then report it', 'Slow the flywheel by hand'], ans: 0 },
    { id: 'm2', q: 'What does the gearbox do on this machine?', opts: ['Lowers speed and raises torque', 'Cools the motor', 'Stores hydraulic oil', 'Measures shaft speed'], ans: 0 },
    { id: 'm3', q: 'Before cleaning or repairing the machine, you should…', opts: ['Lock out and tag out the power', 'Run it once to check it', 'Take the guards off first', 'Put gloves on and start'], ans: 0 },
  ],
}
