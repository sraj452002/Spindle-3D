import { create } from 'zustand'
import * as S from './lib/storage.js'
import { SAMPLE, cache, parseModel, prep, FORMATS, fname } from './lib/models.js'
import { loadJobs, saveJobs, fetchModelZip } from './lib/scan.js'

export const rid = () => Math.random().toString(36).slice(2, 10)
const clone = (o) => JSON.parse(JSON.stringify(o))
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
const snap = (m) => clone({ name: m.name, mm: m.mm, rot: m.rot, pass: m.pass, parts: m.parts, mcq: m.mcq })
export const HINTS = {
  select: 'Click a part tag to select it · drag to orbit · scroll to zoom',
  part: 'Click the model where the part is',
  measure: 'Click two points to measure',
  scale: 'Click two points whose real distance you know',
}

export function nextName(parts, base = 'Part') {
  const names = new Set(parts.map((p) => p.name))
  if (!names.has(base)) return base
  for (let i = 1; ; i++) { const n = base + '.' + String(i).padStart(3, '0'); if (!names.has(n)) return n }
}

const pending = new Set()
const timers = new Map()
function queueSave(m) {
  const set = useApp.setState
  if (!m || m.sample) { set({ saveState: 'Sample · not saved' }); return }
  if (m.unsaved) { set({ saveState: 'Not saved' }); return }
  set({ saveState: 'Saving…' }); pending.add(m.id)
  clearTimeout(timers.get(m.id))
  timers.set(m.id, setTimeout(async () => {
    try {
      await S.saveMachine(useApp.getState().machines[m.id] || m)
      set({ saveState: S.getMode() === 'cloud' ? 'Saved' : S.getMode() === 'local' ? 'Saved in this browser' : 'Not saved (no storage)' })
    } catch { set({ saveState: 'Could not save' }) }
    pending.delete(m.id)
  }, 600))
}

export const useApp = create((set, get) => ({
  ready: false, mode: 'memory', canEdit: true, uid: null,
  machines: { sample: clone(SAMPLE) }, curId: 'sample', touched: false, listState: 'idle',
  workspace: 'layout', propTab: 'scene', mobilePane: 'props',
  tool: 'select', selected: null,
  shading: 'material', showNames: typeof window === 'undefined' || window.innerWidth > 700, showGrid: true, showToolbar: true,
  playing: false, frame: 1,
  pts: [], scaleOp: null, measure: null,
  fly: null, fitKey: 0, viewCmd: null, diag: 1, lay: null,
  quiz: null, past: [], future: [],
  report: null, saveState: '', menu: null, dialog: null, loading: '',
  section: null, sectionInfo: null, arOpen: false, scans: loadJobs(),

  cur: () => get().machines[get().curId],
  canEditCur: () => { const m = get().cur(); return !!m && (m.sample || m.unsaved || get().canEdit !== false) },
  say: (text, kind = 'info') => set({ report: { text, kind, t: Date.now() } }),

  async init() {
    const info = await S.initStorage()
    set({ mode: info.mode, canEdit: info.canEdit, uid: info.uid, ready: true, listState: 'loading' })
    if (info.canEdit === false) set({ workspace: 'assess' })
    S.subscribeMachines((list) => {
      const s = get(), ms = { ...s.machines }, ids = new Set(list.map((d) => d.id))
      list.forEach((d) => { if (!pending.has(d.id)) ms[d.id] = { ...ms[d.id], ...d } })
      Object.values(ms).forEach((m) => { if (!m.sample && !m.unsaved && !ids.has(m.id)) delete ms[m.id] })
      set({ machines: ms, listState: 'ok', curId: ms[s.curId] ? s.curId : 'sample' })
      if (get().curId === 'sample' && !get().touched) {
        const latest = Object.values(ms).filter((m) => !m.sample).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0]
        if (latest) { get().open(latest.id); set({ touched: false }) }
      }
    }, () => set({ listState: 'error' }))
  },

  setWorkspace(w) {
    const s = get()
    set({ workspace: w, tool: 'select', pts: [], scaleOp: null, measure: null, menu: null, quiz: s.quiz && s.quiz.mid !== s.curId ? null : s.quiz })
  },
  setTool(t) { set({ tool: t, pts: [], scaleOp: null, measure: null }) },
  select(sel) {
    const p = { selected: sel }
    if (sel && sel.type === 'part') p.propTab = 'object'
    if (sel && sel.type === 'mcq') p.propTab = 'questions'
    set(p)
  },
  open(id) {
    if (!get().machines[id]) return
    set({ curId: id, selected: null, quiz: null, past: [], future: [], touched: true, pts: [], measure: null, scaleOp: null, frame: 1, playing: false, fitKey: get().fitKey + 1 })
    const m = get().machines[id]
    set({ saveState: m.sample ? 'Sample · not saved' : m.unsaved ? 'Not saved' : '' })
  },

  edit(fn, label = '') {
    const s = get(), m = s.machines[s.curId]
    if (!m || !s.canEditCur()) return
    const before = snap(m), next = { ...m, parts: clone(m.parts), mcq: clone(m.mcq) }
    fn(next); next.updated = Date.now()
    set({ machines: { ...s.machines, [m.id]: next }, past: [...s.past.slice(-49), { id: m.id, snap: before, label }], future: [] })
    queueSave(next)
  },
  undo() {
    const s = get(), h = s.past[s.past.length - 1]
    if (!h || !s.machines[h.id]) { get().say('Nothing to undo'); return }
    const m = s.machines[h.id], next = { ...m, ...clone(h.snap) }
    set({ machines: { ...s.machines, [h.id]: next }, past: s.past.slice(0, -1), future: [...s.future, { id: h.id, snap: snap(m), label: h.label }] })
    queueSave(next); get().say('Undo ' + h.label)
  },
  redo() {
    const s = get(), h = s.future[s.future.length - 1]
    if (!h || !s.machines[h.id]) { get().say('Nothing to redo'); return }
    const m = s.machines[h.id], next = { ...m, ...clone(h.snap) }
    set({ machines: { ...s.machines, [h.id]: next }, future: s.future.slice(0, -1), past: [...s.past, { id: h.id, snap: snap(m), label: h.label }] })
    queueSave(next); get().say('Redo ' + h.label)
  },

  deleteSelected() {
    const s = get(), sel = s.selected, m = s.cur()
    if (!sel || !m || !s.canEditCur()) return
    if (sel.type === 'part') { const p = m.parts.find((x) => x.id === sel.id); if (!p) return; s.edit((d) => { d.parts = d.parts.filter((x) => x.id !== sel.id) }, 'Delete ' + p.name); s.say('Deleted ' + p.name + ' · Ctrl Z to undo') }
    if (sel.type === 'mcq') { s.edit((d) => { d.mcq = d.mcq.filter((x) => x.id !== sel.id) }, 'Delete question'); s.say('Deleted question · Ctrl Z to undo') }
    set({ selected: null })
  },

  tapModel(local) {
    const s = get()
    if (s.workspace === 'assess') return s.answerFind(local)
    if (s.tool === 'part') {
      if (!s.canEditCur()) return
      const id = rid(), name = nextName(s.cur().parts)
      s.edit((d) => { d.parts.push({ id, name, desc: '', pos: local, ask: true }) }, 'Add ' + name)
      set({ selected: { type: 'part', id }, propTab: 'object', mobilePane: 'props' })
      s.say('Added ' + name + ' · rename it in Properties')
      return
    }
    if (s.tool === 'measure' || s.tool === 'scale') {
      const pts = s.pts.length >= 2 ? [local] : [...s.pts, local]
      const p = { pts, measure: null, scaleOp: null }
      if (pts.length === 2) { const d = dist(pts[0], pts[1]); if (s.tool === 'measure') p.measure = { d }; else p.scaleOp = { d } }
      set(p)
      return
    }
    set({ selected: { type: 'model' } })
  },
  setScale(realMm) {
    const s = get()
    if (!s.scaleOp || !(realMm > 0) || !(s.scaleOp.d > 0)) return
    s.edit((d) => { d.mm = realMm / s.scaleOp.d }, 'Set Scale')
    set({ scaleOp: null, pts: [], tool: 'select' }); s.say('Scale set')
  },

  async importModel(file, name) {
    const s = get(), ext = (file.name.split('.').pop() || '').toLowerCase()
    if (!FORMATS.includes(ext)) { s.say('Use a GLB, GLTF, OBJ, STL, PLY or ZIP file', 'error'); return false }
    set({ loading: 'Reading ' + file.name + '…' })
    let obj
    try { obj = prep(await parseModel(await file.arrayBuffer(), ext)) }
    catch { set({ loading: '' }); s.say(ext === 'gltf' ? 'This GLTF links to other files. Export a single GLB instead' : 'Could not read this file. If it is a Draco-compressed GLB, export it again without compression', 'error'); return false }
    const m = { id: rid(), name: name || file.name.replace(/\.[^.]+$/, ''), fmt: ext, rot: ext === 'stl' || ext === 'ply' ? 1 : 0, mm: null, pass: 80, parts: [], mcq: [], created: Date.now(), updated: Date.now(), unsaved: true }
    cache.set(m.id, obj)
    set({ machines: { ...get().machines, [m.id]: m }, loading: '' })
    get().open(m.id); get().setWorkspace('layout')
    if (s.mode === 'cloud' && s.canEdit === false) { s.say('Only editors can save models. This one stays in this view', 'error'); return true }
    try {
      set({ saveState: 'Saving model…' })
      const ref = await S.putModel(file)
      const saved = { ...get().machines[m.id], modelRef: ref, unsaved: false }
      set({ machines: { ...get().machines, [m.id]: saved } })
      await S.saveMachine(saved)
      set({ saveState: S.getMode() === 'cloud' ? 'Saved' : 'Saved in this browser' })
    } catch (e) {
      set({ saveState: e && e.big ? 'Over 23 MB: not saved' : 'Not saved' })
    }
    return true
  },
  async deleteMachine(id) {
    const m = get().machines[id]
    if (!m || m.sample) return
    try {
      if (!m.unsaved) await S.deleteMachine(m)
      const ms = { ...get().machines }; delete ms[id]; cache.delete(id)
      set({ machines: ms }); if (get().curId === id) get().open('sample')
      get().say('Deleted ' + m.name)
    } catch { get().say('Could not delete ' + m.name, 'error') }
  },

  /* ---------- cloud scans ---------- */
  addJob(j) { const scans = [j, ...get().scans.filter((x) => x.job !== j.job)]; set({ scans }); saveJobs(scans) },
  updateJob(job, patch) { if (!get().scans.some((x) => x.job === job)) return; const scans = get().scans.map((x) => (x.job === job ? { ...x, ...patch } : x)); set({ scans }); saveJobs(scans) },
  removeJob(job) { const scans = get().scans.filter((x) => x.job !== job); set({ scans }); saveJobs(scans) },
  async importJob(job) {
    const s = get(), j = s.scans.find((x) => x.job === job)
    if (!j || j.state === 'importing') return
    s.updateJob(job, { state: 'importing', error: '' })
    try {
      const r = await fetchModelZip(job, (p) => set({ loading: 'Downloading the 3D model ' + Math.round(p * 100) + '%' }))
      set({ loading: '' })
      if (r.tooLarge) { s.updateJob(job, { state: 'ready', tooLarge: true, modelUrl: r.modelUrl }); s.say('The model is over 20 MB: download the ZIP and drop it into Import'); return }
      const ok = await get().importModel(new File([r.blob], fname(j.name) + '.zip', { type: 'application/zip' }), j.name)
      if (ok) { s.updateJob(job, { state: 'imported', machineId: get().curId }); s.say('3D model ready: ' + j.name) }
      else s.updateJob(job, { state: 'ready', error: 'Could not read the model' })
    } catch (e) { set({ loading: '' }); s.updateJob(job, { state: 'ready', error: e.message || 'Download failed' }) }
  },

  /* ---------- assessment ---------- */
  startQuiz() {
    const m = get().cur()
    const qs = [...m.parts.filter((p) => p.ask !== false).map((p) => ({ t: 'find', pid: p.id })), ...m.mcq.map((q) => ({ t: 'mcq', qid: q.id, o: shuffle(q.opts.map((_, i) => i)) }))]
    set({ quiz: { mid: m.id, qs: shuffle(qs), i: 0, score: 0, ans: null, log: [], done: false }, fitKey: get().fitKey + 1 })
  },
  answerFind(local) {
    const s = get(), q = s.quiz
    if (!q || q.ans || q.done) return
    const cq = q.qs[q.i], m = s.cur()
    if (cq.t !== 'find') return
    const target = m.parts.find((p) => p.id === cq.pid)
    if (!target) return
    let near = null, nd = Infinity
    m.parts.forEach((p) => { const d = dist(p.pos, local); if (d < nd) { nd = d; near = p } })
    const ok = near === target || dist(target.pos, local) < s.diag * 0.07
    set({ quiz: { ...q, ans: { ok, near: ok ? null : near.id, tap: local }, score: q.score + (ok ? 1 : 0), log: [...q.log, { txt: 'Find the ' + target.name, ok }] }, fly: { pos: target.pos, t: Date.now() } })
  },
  answerMcq(k) {
    const s = get(), q = s.quiz
    if (!q || q.ans || q.done) return
    const cq = q.qs[q.i], item = s.cur().mcq.find((x) => x.id === cq.qid)
    if (!item) return
    const ok = k === item.ans
    set({ quiz: { ...q, ans: { ok, k }, score: q.score + (ok ? 1 : 0), log: [...q.log, { txt: item.q, ok }] } })
  },
  async nextQ() {
    const s = get(), q = s.quiz
    if (!q) return
    if (q.i + 1 < q.qs.length) { set({ quiz: { ...q, i: q.i + 1, ans: null } }); return }
    const m = s.cur(), rec = { s: q.score, n: q.qs.length, at: Date.now(), mid: m.id, mname: m.name, pass: m.pass || 80 }
    let saved = false
    if (!m.sample) { try { await S.saveAttempt(rec); saved = true } catch { /* not saved */ } }
    set({ quiz: { ...q, done: true, ans: null, saved }, fitKey: get().fitKey + 1 })
  },
}))
