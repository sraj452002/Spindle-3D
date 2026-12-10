// GET /api/scan/model?job=  -> streams the finished model ZIP (KIRI's link has no browser CORS).
// Streamed responses are capped at 20 MB; larger files answer 413 with the direct link.
import { store, json, okJob, denied } from '../lib/scan.mjs'

export default async (req) => {
  const deny = denied(req)
  if (deny) return deny
  const job = new URL(req.url).searchParams.get('job')
  if (!okJob(job)) return json({ error: 'Bad request' }, 400)
  const meta = await store().get(`${job}/meta`, { type: 'json' })
  if (!meta || !meta.modelUrl) return json({ error: 'The model is not ready yet' }, 404)
  const r = await fetch(meta.modelUrl)
  if (!r.ok || !r.body) return json({ error: 'Could not fetch the model from KIRI Engine', modelUrl: meta.modelUrl }, 502)
  const len = Number(r.headers.get('content-length') || 0)
  if (len > 19.5e6) { r.body.cancel(); return json({ error: 'too-large', bytes: len, modelUrl: meta.modelUrl }, 413) }
  const headers = { 'content-type': 'application/zip', 'cache-control': 'no-store' }
  if (len) headers['content-length'] = String(len)
  return new Response(r.body, { headers })
}

export const config = { path: '/api/scan/model', method: 'GET' }
