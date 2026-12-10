// GET /api/scan/health -> is the scanning server set up, and how many credits are left
import { env, json, denied, kiri } from '../lib/scan.mjs'

export default async (req) => {
  const configured = !!env('KIRI_API_KEY'), needsPasscode = !!env('SCAN_PASSCODE')
  if (!configured) return json({ configured, needsPasscode })
  if (denied(req)) return json({ configured, needsPasscode, authorized: false })
  try {
    const d = await kiri('/v1/open/balance')
    return json({ configured, needsPasscode, authorized: true, balance: d.balance ?? null })
  } catch (e) {
    return json({ configured, needsPasscode, authorized: true, error: e.message })
  }
}

export const config = { path: '/api/scan/health', method: 'GET' }
