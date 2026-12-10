// Shared helpers for the scanning functions. Not a function itself (lives outside netlify/functions).
import { getStore } from '@netlify/blobs'

// KIRI_API_BASE only exists so the flow can be tested against a stand-in server.
export const KIRI = (globalThis.Netlify ? Netlify.env.get('KIRI_API_BASE') : process.env.KIRI_API_BASE) || 'https://api.kiriengine.app/api'
export const METHODS = ['photo', 'featureless', '3dgs']

export const store = () => getStore({ name: 'scans', consistency: 'strong' })
export const env = (k) => (globalThis.Netlify ? Netlify.env.get(k) : process.env[k])
export const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
export const okJob = (j) => typeof j === 'string' && /^[a-z0-9-]{8,64}$/.test(j)

/** Optional shared passcode: set SCAN_PASSCODE so strangers can't spend your scan credits. */
export function denied(req) {
  const pass = env('SCAN_PASSCODE')
  if (!pass) return null
  return req.headers.get('x-scan-passcode') === pass ? null : json({ error: 'Wrong or missing passcode' }, 401)
}

export async function kiri(path, init = {}) {
  const key = env('KIRI_API_KEY')
  if (!key) throw new Error('KIRI_API_KEY is not set on the server')
  const r = await fetch(KIRI + path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${key}` } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.code !== 0) throw Object.assign(new Error(kiriMessage(r.status, j)), { status: r.status, code: j.code })
  return j.data || {}
}

const CODES = {
  2000: 'The model is still processing', 2001: 'The scan failed to build a model', 2002: 'The model was already exported',
  2003: 'Could not read the model status', 2004: 'No photos were received', 2005: 'Too many photos (300 max)',
  2006: 'The scan was not found', 2007: 'Too few photos (20 minimum)', 2008: 'The scan is waiting in the queue',
  2009: 'The video must be at most 1920×1080 and 3 minutes long', 2010: 'File format not accepted', 2012: 'File larger than 3 GB',
}
export function kiriMessage(status, j) {
  if (j && CODES[j.code]) return CODES[j.code]
  if (status === 401) return 'The KIRI API key was rejected'
  if (status === 403) return 'Not enough KIRI credits'
  return (j && j.msg) || 'KIRI Engine returned an error (' + status + ')'
}
