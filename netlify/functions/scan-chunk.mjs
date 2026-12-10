// POST /api/scan/chunk?job=&kind=frame|video&i=  body: one JPEG frame or one ≤4 MB slice of the video.
// Function payloads are capped at 6 MB, so uploads arrive in pieces and wait in Netlify Blobs.
import { store, json, okJob, denied } from '../lib/scan.mjs'

export default async (req) => {
  const deny = denied(req)
  if (deny) return deny
  const u = new URL(req.url)
  const job = u.searchParams.get('job'), kind = u.searchParams.get('kind'), i = Number(u.searchParams.get('i'))
  if (!okJob(job) || !['frame', 'video'].includes(kind) || !Number.isInteger(i) || i < 0 || i > 1999) return json({ error: 'Bad request' }, 400)
  const buf = await req.arrayBuffer()
  if (!buf.byteLength) return json({ error: 'Empty upload' }, 400)
  await store().set(`${job}/${kind}/${String(i).padStart(4, '0')}`, buf)
  return json({ ok: true, bytes: buf.byteLength })
}

export const config = { path: '/api/scan/chunk', method: 'POST' }
