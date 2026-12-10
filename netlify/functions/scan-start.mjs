// POST /api/scan/start  {job, kind, method, modelQuality, textureQuality, fileFormat, isMask}
// Background function (up to 15 min): joins the uploaded pieces and sends them to KIRI Engine.
import { store, env, okJob, denied, METHODS, KIRI, kiriMessage } from '../lib/scan.mjs'

const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d)

export default async (req) => {
  if (denied(req)) return
  let body
  try { body = await req.json() } catch { return }
  const { job, kind, method } = body || {}
  if (!okJob(job) || !['frame', 'video'].includes(kind) || !METHODS.includes(method)) return
  const s = store()
  const meta = { state: 'sending', kind, method, created: Date.now() }
  await s.setJSON(`${job}/meta`, meta)
  try {
    const key = env('KIRI_API_KEY')
    if (!key) throw new Error('KIRI_API_KEY is not set on the server')
    const keys = (await s.list({ prefix: `${job}/${kind}/` })).blobs.map((b) => b.key).sort()
    if (!keys.length) throw new Error('Nothing was uploaded')
    if (kind === 'frame' && keys.length < 20) throw new Error('At least 20 frames are needed')
    const form = new FormData()
    if (kind === 'video') {
      const parts = []
      for (const k of keys) parts.push(await s.get(k, { type: 'arrayBuffer' }))
      form.append('videoFile', new Blob(parts, { type: 'video/mp4' }), 'scan.mp4')
    } else {
      for (let n = 0; n < keys.length; n++) form.append('imagesFiles', new Blob([await s.get(keys[n], { type: 'arrayBuffer' })], { type: 'image/jpeg' }), `frame_${String(n + 1).padStart(3, '0')}.jpg`)
    }
    const fmt = ['OBJ', 'FBX', 'STL', 'PLY', 'GLB', 'GLTF', 'USDZ', 'XYZ'].includes(String(body.fileFormat).toUpperCase()) ? String(body.fileFormat).toUpperCase() : 'GLB'
    form.append('fileFormat', fmt)
    if (method === 'photo') {
      form.append('modelQuality', String(int(body.modelQuality, 0, 3, 1)))
      form.append('textureQuality', String(int(body.textureQuality, 0, 3, 1)))
      form.append('isMask', body.isMask ? '1' : '0')
      form.append('textureSmoothing', '1')
    }
    if (method === '3dgs') { form.append('isMesh', '1'); form.append('isMask', body.isMask ? '1' : '0') }
    const r = await fetch(`${KIRI}/v1/open/${method}/${kind === 'video' ? 'video' : 'image'}`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.code !== 0 || !(j.data && j.data.serialize)) throw new Error(kiriMessage(r.status, j))
    await s.setJSON(`${job}/meta`, { ...meta, state: 'submitted', serialize: j.data.serialize, submitted: Date.now() })
    for (const k of keys) await s.delete(k)
  } catch (e) {
    await s.setJSON(`${job}/meta`, { ...meta, state: 'error', error: String((e && e.message) || e) })
  }
}

export const config = { path: '/api/scan/start', method: 'POST', background: true }
