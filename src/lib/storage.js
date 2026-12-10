// Storage adapter.
// - Inside a Claude artifact (window.claude present): shared db rows + uploaded assets, so trainers and trainees see the same machines.
// - Anywhere else (npm run dev, Netlify, GitHub Pages): IndexedDB in this browser.
// - If IndexedDB is unavailable: memory only.
import { createStore, get as iget, set as iset, del as idel, entries as ientries, values as ivalues } from 'idb-keyval'

const hasClaude = () => typeof window !== 'undefined' && !!(window.claude && window.claude.use)
const use = (n) => (hasClaude() ? Promise.resolve(window.claude.use(n)).catch(() => null) : Promise.resolve(null))
const rid = () => Math.random().toString(36).slice(2, 10)

let db = null, assets = null, user = null, uid = null, canEdit = true, mode = 'memory'
let mS, bS, aS
const mem = { m: new Map(), b: new Map(), a: new Map() }
const urlCache = new Map()

export const getMode = () => mode

export async function initStorage() {
  if (hasClaude()) {
    ;[db, assets, user] = await Promise.all([use('db'), use('assets'), use('user')])
    if (user) {
      try { canEdit = await user.canEdit() } catch { canEdit = null }
      try { uid = await user.id() } catch { uid = null }
    }
    if (db) { mode = 'cloud'; return { mode, canEdit, uid } }
    canEdit = true
  }
  try {
    mS = createStore('m3-machines', 'kv'); bS = createStore('m3-blobs', 'kv'); aS = createStore('m3-attempts', 'kv')
    await iget('probe', mS)
    mode = 'local'
  } catch { mode = 'memory' }
  return { mode, canEdit: true, uid: 'me' }
}

const ser = (m) => ({
  name: m.name, fmt: m.fmt, rot: m.rot || 0, mm: m.mm || null, pass: m.pass || 80,
  modelRef: m.modelRef || null, created: m.created || Date.now(), updated: Date.now(),
  parts: m.parts.map((p) => ({ id: p.id, name: p.name, desc: p.desc || '', pos: p.pos, ask: p.ask !== false, hide: !!p.hide, clip: p.clip || null, clipT: +p.clipT || 0 })),
  mcq: m.mcq.map((q) => ({ id: q.id, q: q.q, opts: q.opts, ans: q.ans })),
})
const norm = (id, d) => ({ id, ...d, modelRef: d.modelRef || d.modelAsset || null, pass: d.pass || 80, parts: d.parts || [], mcq: d.mcq || [] })

export function subscribeMachines(cb, onErr = () => {}) {
  if (mode === 'cloud') return db.collection('machines').onSnapshot((s) => cb(s.docs.map((x) => norm(x.id, structuredClone(x.data())))), onErr)
  const list = mode === 'local' ? ientries(mS) : Promise.resolve([...mem.m.entries()])
  list.then((es) => cb(es.map(([k, v]) => norm(k, v)))).catch(onErr)
  return () => {}
}

export async function saveMachine(m) {
  const d = ser(m)
  if (mode === 'cloud') { d.modelAsset = d.modelRef; return db.doc('machines/' + m.id).set(d) }
  if (mode === 'local') return iset(m.id, d, mS)
  mem.m.set(m.id, d)
}

export async function deleteMachine(m) {
  const refs = [m.modelRef, ...m.parts.map((p) => p.clip)].filter(Boolean)
  if (mode === 'cloud') {
    await db.doc('machines/' + m.id).delete()
    if (assets) refs.forEach((r) => assets.delete(r).catch(() => {}))
    return
  }
  if (mode === 'local') { await idel(m.id, mS); refs.forEach((r) => idel(r, bS).catch(() => {})); return }
  mem.m.delete(m.id)
}

const toB64 = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(f) })

export async function putModel(file) {
  if (mode === 'cloud') {
    if (!assets) throw new Error('no-assets')
    const b64 = await toB64(file)
    if (b64.length > 31e6) throw Object.assign(new Error('too-big'), { big: true })
    const a = await assets.upload(new Blob([JSON.stringify({ b64 })], { type: 'application/json' }))
    return a.id
  }
  const key = 'model_' + rid()
  if (mode === 'local') await iset(key, file, bS); else mem.b.set(key, file)
  return key
}

export async function getModel(ref) {
  if (mode === 'cloud') {
    const r = await fetch('/_blob/' + ref)
    if (!r.ok) throw new Error('fetch')
    const j = await r.json(), bin = atob(j.b64), u = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i)
    return u.buffer
  }
  const b = mode === 'local' ? await iget(ref, bS) : mem.b.get(ref)
  if (!b) throw new Error('missing')
  return b.arrayBuffer()
}

export async function putClip(file) {
  if (mode === 'cloud') { if (!assets) throw new Error('no-assets'); return (await assets.upload(file)).id }
  const key = 'clip_' + rid()
  if (mode === 'local') await iset(key, file, bS); else mem.b.set(key, file)
  return key
}

export async function blobUrl(ref) {
  if (!ref) return ''
  if (mode === 'cloud') return '/_blob/' + ref
  if (urlCache.has(ref)) return urlCache.get(ref)
  const b = mode === 'local' ? await iget(ref, bS) : mem.b.get(ref)
  if (!b) return ''
  const u = URL.createObjectURL(b)
  urlCache.set(ref, u)
  return u
}

export async function saveAttempt(rec) {
  if (mode === 'cloud') {
    if (!uid) throw new Error('no-user')
    const ref = db.doc('attempts/' + uid), s = await ref.get()
    const d = s.exists ? structuredClone(s.data()) : {}
    d.list = (d.list || []).concat(rec).slice(-60)
    return ref.set(d)
  }
  if (mode === 'local') return iset(rid(), rec, aS)
  mem.a.set(rid(), rec)
}

export async function listAttempts(all) {
  if (mode === 'cloud') {
    if (all !== false) {
      try {
        const s = await db.collection('attempts').get(), ids = s.docs.map((d) => d.id)
        const ps = user ? await user.profiles(ids).catch(() => ({})) : {}
        const rows = []
        s.docs.forEach((d) => (d.data().list || []).forEach((r) => rows.push({ ...r, who: (ps && ps[d.id] && ps[d.id].name) || (d.id === uid ? 'You' : 'Someone') })))
        return rows
      } catch { /* fall back to own results */ }
    }
    if (!uid) return []
    const s = await db.doc('attempts/' + uid).get()
    return s.exists ? (s.data().list || []).map((r) => ({ ...r, who: 'You' })) : []
  }
  const vs = mode === 'local' ? await ivalues(aS) : [...mem.a.values()]
  return vs.map((r) => ({ ...r, who: r.who || 'You' }))
}

const ALLOWED = /\.(gif|png|jpe?g|webp|mp4|webm|txt|json|md|csv|html|svg|pdf|xlsx|zip|docx|pptx)$/i
export async function download(filename, blob) {
  if (hasClaude()) {
    const d = await use('downloads')
    if (!d) throw { code: 'unavailable' }
    if (!ALLOWED.test(filename)) { // e.g. .dxf: the artifact viewer only saves common types, so wrap it
      const JSZip = (await import('jszip')).default, z = new JSZip()
      z.file(filename, blob)
      return d.save({ filename: filename.replace(/\.[^.]+$/, '') + '.zip', data: await z.generateAsync({ type: 'blob' }) })
    }
    return d.save({ filename, data: blob })
  }
  const u = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(u), 4000)
  return { status: 'saved' }
}

export const dlMsg = (e) =>
  ({ declined: 'Download cancelled', rate_limited: 'Another download is waiting. Try again in a moment', host_unavailable: 'This app can’t save files here. Open it in a browser', too_large: 'The file is too large to save here' })[e && e.code] ||
  'Saving files isn’t available in this view'
