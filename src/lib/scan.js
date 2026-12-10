// Client for the cloud scanning server in netlify/functions (KIRI Engine behind it).
// The page can only reach it when the app is hosted on Netlify (or run with `netlify dev`).
const BASE = (import.meta.env.VITE_SCAN_API || '') + '/api/scan'
const PASS_KEY = 'm3-scan-passcode'
const JOBS_KEY = 'm3-scans'

export const inArtifact = () => typeof window !== 'undefined' && !!(window.claude && window.claude.use)
const ls = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v) } catch { return d } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage unavailable */ } },
}
export const getPasscode = () => ls.get(PASS_KEY, '')
export const setPasscode = (v) => ls.set(PASS_KEY, v)
export const loadJobs = () => ls.get(JOBS_KEY, [])
export const saveJobs = (jobs) => ls.set(JOBS_KEY, jobs.slice(0, 30))
const hdr = (extra = {}) => ({ ...extra, ...(getPasscode() ? { 'x-scan-passcode': getPasscode() } : {}) })
export const newJobId = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).toLowerCase()

export async function health() {
  if (inArtifact()) return { ok: false, reason: 'artifact' }
  try {
    const r = await fetch(BASE + '/health', { headers: hdr() })
    const ct = r.headers.get('content-type') || ''
    if (!r.ok || !ct.includes('json')) return { ok: false, reason: 'offline' }
    return { ok: true, ...(await r.json()) }
  } catch { return { ok: false, reason: 'offline' } }
}

async function putChunk(job, kind, i, blob, tries = 3) {
  for (let a = 1; ; a++) {
    try {
      const r = await fetch(`${BASE}/chunk?job=${job}&kind=${kind}&i=${i}`, { method: 'POST', headers: hdr({ 'content-type': 'application/octet-stream' }), body: blob })
      if (r.status === 401) throw Object.assign(new Error('Wrong or missing passcode'), { fatal: true })
      if (!r.ok) throw new Error('Upload failed (' + r.status + ')')
      return
    } catch (e) {
      if (e.fatal || a >= tries) throw e
      await new Promise((ok) => setTimeout(ok, 800 * a))
    }
  }
}

/** Upload frames (array of Blobs) or a video File in ≤4 MB pieces, then ask the server to send them to KIRI. */
export async function submitScan({ job, kind, frames, video, method, modelQuality = 1, textureQuality = 1, isMask = true, onProgress }) {
  const pieces = []
  if (kind === 'frame') frames.forEach((b) => pieces.push(b))
  else { const CH = 4 * 1024 * 1024; for (let o = 0; o < video.size; o += CH) pieces.push(video.slice(o, o + CH)) }
  const total = pieces.reduce((s, b) => s + b.size, 0)
  let done = 0, next = 0
  const worker = async () => {
    while (next < pieces.length) {
      const i = next++
      await putChunk(job, kind, i, pieces[i])
      done += pieces[i].size
      onProgress && onProgress(done / total, done, total)
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, pieces.length) }, worker))
  const r = await fetch(BASE + '/start', { method: 'POST', headers: hdr({ 'content-type': 'application/json' }), body: JSON.stringify({ job, kind, method, modelQuality, textureQuality, isMask, fileFormat: 'GLB' }) })
  if (r.status === 401) throw new Error('Wrong or missing passcode')
  if (!r.ok && r.status !== 202) throw new Error('The server did not accept the scan (' + r.status + ')')
}

export async function jobStatus(job) {
  const r = await fetch(`${BASE}/status?job=${job}`, { headers: hdr() })
  const j = await r.json().catch(() => ({}))
  if (r.status === 401) return { state: 'error', error: 'Wrong or missing passcode' }
  return j
}

/** Download the finished ZIP through the server. Returns {blob} or {tooLarge, modelUrl}. */
export async function fetchModelZip(job, onProgress) {
  const r = await fetch(`${BASE}/model?job=${job}`, { headers: hdr() })
  if (r.status === 413) { const j = await r.json().catch(() => ({})); return { tooLarge: true, modelUrl: j.modelUrl } }
  if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Could not download the model') }
  const total = Number(r.headers.get('content-length') || 0), reader = r.body.getReader(), parts = []
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value); got += value.length
    onProgress && onProgress(total ? got / total : 0, got, total)
  }
  return { blob: new Blob(parts, { type: 'application/zip' }) }
}

export const STATE_TEXT = {
  uploading: 'Uploading', starting: 'Starting', sending: 'Sending to KIRI Engine', submitted: 'Sent', queued: 'Waiting in the queue',
  processing: 'Building the 3D model', ready: 'Ready', failed: 'Failed', error: 'Error', imported: 'Imported', importing: 'Importing',
}
export const isPending = (s) => ['uploading', 'starting', 'sending', 'submitted', 'queued', 'processing'].includes(s)
