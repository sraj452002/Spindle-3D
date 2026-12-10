// GET /api/scan/status?job=  -> sending | submitted/queued/processing | ready (with model link) | failed | error
import { store, json, okJob, denied, kiri } from '../lib/scan.mjs'

const STATES = { '-1': 'uploading', 0: 'processing', 1: 'failed', 2: 'ready', 3: 'queued', 4: 'ready' }

export default async (req) => {
  const deny = denied(req)
  if (deny) return deny
  const job = new URL(req.url).searchParams.get('job')
  if (!okJob(job)) return json({ error: 'Bad request' }, 400)
  const s = store(), meta = await s.get(`${job}/meta`, { type: 'json' })
  if (!meta) return json({ state: 'starting' })
  if (meta.state === 'sending' || meta.state === 'error') return json(meta)
  if (meta.modelUrl && Date.now() - (meta.modelUrlAt || 0) < 50 * 60 * 1000) return json({ state: 'ready', method: meta.method, modelUrl: meta.modelUrl })
  try {
    const st = await kiri(`/v1/open/model/getStatus?serialize=${encodeURIComponent(meta.serialize)}`)
    const state = STATES[st.status] || 'processing'
    if (state !== 'ready') return json({ state, method: meta.method, kiriStatus: st.status })
    const z = await kiri(`/v1/open/model/getModelZip?serialize=${encodeURIComponent(meta.serialize)}`)
    if (!z.modelUrl) return json({ state: 'processing', method: meta.method })
    await s.setJSON(`${job}/meta`, { ...meta, state: 'ready', modelUrl: z.modelUrl, modelUrlAt: Date.now() })
    return json({ state: 'ready', method: meta.method, modelUrl: z.modelUrl })
  } catch (e) {
    if (e.code === 2000 || e.code === 2008) return json({ state: e.code === 2008 ? 'queued' : 'processing', method: meta.method })
    if (e.code === 2001) return json({ state: 'failed', method: meta.method, error: e.message })
    return json({ state: 'error', method: meta.method, error: e.message }, 502)
  }
}

export const config = { path: '/api/scan/status', method: 'GET' }
