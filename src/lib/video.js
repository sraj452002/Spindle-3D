// Reads a machinery video frame by frame in the browser: sharpness (variance of the Laplacian),
// camera movement (share of pixels that change between samples), and picks the sharpest frames for a photo scan.
const median = (a) => { const b = [...a].sort((p, q) => p - q); return b[b.length >> 1] || 0 }
export const fmtT = (s) => { s = Math.round(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') }

export function seek(v, t) {
  return new Promise((r) => {
    let to
    const done = () => { clearTimeout(to); v.removeEventListener('seeked', done); r() }
    to = setTimeout(done, 4000)
    v.addEventListener('seeked', done)
    v.currentTime = t
  })
}

export async function analyzeVideo(v, onProgress) {
  try { await v.play(); v.pause() } catch { /* some browsers need a play before seeking draws */ }
  const dur = v.duration, W = v.videoWidth, H = v.videoHeight
  if (!isFinite(dur) || !W) throw new Error('unreadable')
  const N = Math.max(24, Math.min(240, Math.round(dur * 4))), sw = 200, sh = Math.max(2, Math.round((200 * H) / W))
  const c = document.createElement('canvas'); c.width = sw; c.height = sh
  const x = c.getContext('2d', { willReadFrequently: true })
  const scores = [], moves = [], times = []
  let prev = null
  for (let i = 0; i < N; i++) {
    const t = ((i + 0.5) * dur) / N
    await seek(v, t)
    x.drawImage(v, 0, 0, sw, sh)
    const d = x.getImageData(0, 0, sw, sh).data, g = new Float32Array(sw * sh)
    for (let p = 0, q = 0; q < g.length; p += 4, q++) g[q] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]
    let s = 0, s2 = 0, n = 0
    for (let yy = 1; yy < sh - 1; yy++) for (let xx = 1; xx < sw - 1; xx++) {
      const k = yy * sw + xx, L = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - sw] - g[k + sw]
      s += L; s2 += L * L; n++
    }
    scores.push(s2 / n - (s / n) * (s / n)); times.push(t)
    if (prev) { let ch = 0; for (let q = 0; q < g.length; q += 2) if (Math.abs(g[q] - prev[q]) > 18) ch++; moves.push(ch / (g.length / 2)) }
    prev = g
    onProgress && onProgress((i + 1) / N, i + 1, N)
  }
  const thr = median(scores) * 0.45
  return { dur, W, H, scores, moves, times, thr, blur: scores.map((s) => s < thr) }
}

export function checks(r) {
  const bp = Math.round((100 * r.blur.filter(Boolean).length) / r.scores.length), mm = median(r.moves)
  const big = Math.max(r.W, r.H), small = Math.min(r.W, r.H), it = []
  it.push(r.dur > 180 ? ['warn', 'Length ' + fmtT(r.dur), 'Longer than 3 minutes. Trim it, or use the frames ZIP.']
    : r.dur < 20 ? ['warn', 'Length ' + fmtT(r.dur), 'Very short. Walk all the way round the machine, about 1–2 minutes.']
    : ['ok', 'Length ' + fmtT(r.dur), 'A good length for a 3D scan.'])
  it.push(small < 720 ? ['warn', `${r.W} × ${r.H}`, 'Low resolution. Film at 1080p or higher.']
    : big > 1920 || small > 1080 ? ['ok', `${r.W} × ${r.H}`, 'Sharp source. KIRI’s video upload takes up to 1920 × 1080, so send the frames ZIP or export at 1080p.']
    : ['ok', `${r.W} × ${r.H}`, 'Good resolution.'])
  it.push(bp > 35 ? ['bad', bp + '% blurry frames', 'Too much blur. Move slower, add light and hold the phone steady.']
    : bp > 15 ? ['warn', bp + '% blurry frames', 'Some blur. The frames ZIP leaves blurry frames out.']
    : ['ok', bp + '% blurry frames', 'Sharp enough to scan.'])
  it.push(mm < 0.01 ? ['bad', 'The camera barely moves', 'The view hardly changes. Walk around the machine so every side is filmed.']
    : mm < 0.22 ? ['warn', 'Fixed camera, something moving', 'The camera seems to stay put while parts move. This can’t become a 3D model: attach it to a part as a running clip.']
    : ['ok', 'The camera moves around', 'Good: a 3D scan needs many viewpoints.'])
  it.push(['info', 'Was the machine running?', 'Moving parts smear in a 3D scan. Film it switched off for the model.'])
  return it
}

function grabGray(v, ctx, w, h) {
  ctx.drawImage(v, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h)
  for (let p = 0, q = 0; q < g.length; p += 4, q++) g[q] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]
  return g
}
const mad = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length }
function lapVar(g, w, h) {
  let s = 0, s2 = 0, n = 0
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x, L = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - w] - g[k + w]; s += L; s2 += L * L; n++ }
  return s2 / n - (s / n) * (s / n)
}
function fullCanvas(r, maxEdge) {
  const s = Math.min(1, maxEdge / Math.max(r.W, r.H)), c = document.createElement('canvas')
  c.width = Math.round(r.W * s); c.height = Math.round(r.H * s)
  return c
}
const toJpeg = (c, q = 0.9) => new Promise((res) => c.toBlob(res, 'image/jpeg', q))

/** Up to K of the sharpest frames, one per stretch of the video so the views are spread out. */
export async function pickSharpFrames(v, r, K = 100, maxEdge = 1920, onProgress) {
  const n = r.scores.length, k = Math.min(K, n), pick = []
  for (let b = 0; b < k; b++) {
    const a = Math.floor((b * n) / k), e = Math.max(a + 1, Math.floor(((b + 1) * n) / k))
    let best = a
    for (let i = a; i < e; i++) if (r.scores[i] > r.scores[best]) best = i
    if (r.scores[best] >= r.thr) pick.push(best)
  }
  const c = fullCanvas(r, maxEdge), x = c.getContext('2d'), out = []
  for (let j = 0; j < pick.length; j++) {
    await seek(v, r.times[pick[j]])
    x.drawImage(v, 0, 0, c.width, c.height)
    out.push({ t: r.times[pick[j]], blob: await toJpeg(c) })
    onProgress && onProgress(j + 1, pick.length)
  }
  return out
}

/* Compare a(x,y) with b(x+dx, y+dy) inside a margin, so camera movement can be cancelled out. */
function shiftMad(a, b, w, h, dx, dy, m) {
  let s = 0, n = 0
  for (let y = m; y < h - m; y++) {
    const ya = y * w, yb = (y + dy) * w + dx
    for (let x = m; x < w - m; x++) { s += Math.abs(a[ya + x] - b[yb + x]); n++ }
  }
  return n ? s / n : Infinity
}
function bestShift(a, b, w, h, R, cx = 0, cy = 0, m = R + Math.max(Math.abs(cx), Math.abs(cy))) {
  let best = Infinity, bx = cx, by = cy
  for (let dy = cy - R; dy <= cy + R; dy++) for (let dx = cx - R; dx <= cx + R; dx++) {
    if (Math.abs(dx) > m || Math.abs(dy) > m) continue
    const v = shiftMad(a, b, w, h, dx, dy, m)
    if (v < best) { best = v; bx = dx; by = dy }
  }
  return { dx: bx, dy: by, v: best }
}
const SW = 96

/**
 * Running machine: look for steady, repeating motion (rotation, strokes) in a short dense window.
 * Camera movement is cancelled frame to frame; what changes after that is the machine. Frames one period
 * apart then look alike, so the difference curve dips at the period.
 */
export async function estimatePeriod(v, r, onProgress) {
  const dt = 1 / 30, win = Math.min(4, r.dur * 0.6), t0 = Math.max(0, r.dur / 2 - win / 2), N = Math.floor(win / dt)
  const w = SW, h = Math.max(8, Math.round((SW * r.H) / r.W)), c = document.createElement('canvas')
  c.width = w; c.height = h
  const x = c.getContext('2d', { willReadFrequently: true }), G = []
  for (let i = 0; i < N; i++) { await seek(v, t0 + i * dt); G.push(grabGray(v, x, w, h)); onProgress && onProgress((i + 1) / N) }
  return periodFromFrames(G, w, h, dt)
}

/** Sub-pixel camera shift between two frames (parabola through the best integer shift). */
function subShift(a, b, w, h, R) {
  const s = bestShift(a, b, w, h, R), f = (dx, dy) => shiftMad(a, b, w, h, dx, dy, R + 1)
  const c0 = f(s.dx, s.dy), xl = f(s.dx - 1, s.dy), xr = f(s.dx + 1, s.dy), yu = f(s.dx, s.dy - 1), yd = f(s.dx, s.dy + 1)
  const px = xl - 2 * c0 + xr > 0 ? (0.5 * (xl - xr)) / (xl - 2 * c0 + xr) : 0, py = yu - 2 * c0 + yd > 0 ? (0.5 * (yu - yd)) / (yu - 2 * c0 + yd) : 0
  return [s.dx + Math.max(-0.5, Math.min(0.5, px)), s.dy + Math.max(-0.5, Math.min(0.5, py))]
}

/** Pure part of estimatePeriod, on grey frames sampled every dt seconds. Exported for testing. */
export function periodFromFrames(G, w, h, dt) {
  const N = G.length, cum = [[0, 0]]
  for (let i = 1; i < N; i++) { const s = subShift(G[i - 1], G[i], w, h, 3); cum.push([cum[i - 1][0] + s[0], cum[i - 1][1] + s[1]]) }
  const maxL = Math.min(45, Math.floor(N / 2)), d = []
  for (let L = 1; L <= maxL; L++) {
    let sum = 0, n = 0
    for (let t = 0; t + L < N; t++) {
      const dx = Math.round(cum[t + L][0] - cum[t][0]), dy = Math.round(cum[t + L][1] - cum[t][1]), m = Math.max(2, Math.abs(dx), Math.abs(dy))
      if (m > w / 4 || m > h / 4) continue
      sum += shiftMad(G[t], G[t + L], w, h, dx, dy, m); n++
    }
    d[L] = n ? sum / n : NaN
  }
  const Ls = [], ds = []
  for (let L = 1; L <= maxL; L++) if (isFinite(d[L])) { Ls.push(L); ds.push(d[L]) }
  if (Ls.length < 6) return null
  // remove the slow trend (camera drift, lighting), then look for the deepest dip
  const mL = Ls.reduce((a, b) => a + b, 0) / Ls.length, mD = ds.reduce((a, b) => a + b, 0) / ds.length
  let num = 0, den = 0
  Ls.forEach((L, i) => { num += (L - mL) * (ds[i] - mD); den += (L - mL) ** 2 })
  const slope = den ? num / den : 0, res = []
  Ls.forEach((L, i) => { res[L] = ds[i] - (mD + slope * (L - mL)) })
  const range = Math.max(...ds) - Math.min(...ds) || 1
  const isMin = (L) => isFinite(res[L]) && res[L] <= (isFinite(res[L - 1]) ? res[L - 1] : Infinity) && res[L] <= (isFinite(res[L + 1]) ? res[L + 1] : Infinity)
  // local dip depth against the curve a few steps either side
  const depth = (L) => { const nb = [L - 3, L - 2, L + 2, L + 3].filter((k) => isFinite(res[k])).map((k) => res[k]); return nb.length ? nb.reduce((a, b) => a + b, 0) / nb.length - res[L] : 0 }
  let Lmin = -1
  for (let L = 2; L < maxL; L++) if (isMin(L) && (Lmin < 0 || depth(L) > depth(Lmin))) Lmin = L
  if (Lmin < 0 || depth(Lmin) / range < 0.12) return null
  for (const k of [3, 2]) { // prefer the fundamental if a dip at a half or a third is nearly as deep
    const Lk = Math.round(Lmin / k)
    if (Lk < 2) continue
    for (const L of [Lk - 1, Lk, Lk + 1]) if (isMin(L) && depth(L) >= 0.6 * depth(Lmin)) { Lmin = L; break }
  }
  const a1 = res[Lmin - 1], a2 = res[Lmin + 1], cv = a1 - 2 * res[Lmin] + a2
  const lag = isFinite(cv) && cv > 0 ? Lmin + Math.max(-0.5, Math.min(0.5, (0.5 * (a1 - a2)) / cv)) : Lmin
  return { lag, period: lag * dt, strength: depth(Lmin) / range }
}

/**
 * Phase-locked frames: step about half a second at a time, and inside each step pick the frame whose
 * moving parts sit in the same position as in the last kept frame (after cancelling camera movement).
 * Re-locking at every step stops drift from building up.
 */
export async function phaseLockedFrames(v, r, est, maxEdge = 1600, onProgress) {
  const P = est.period, dt = 1 / 30, m = Math.max(1, Math.round(0.45 / P)), step = m * P, grid = Math.max(dt, P / 12)
  const w = SW, h = Math.max(8, Math.round((SW * r.H) / r.W)), sc = document.createElement('canvas')
  sc.width = w; sc.height = h
  const sx = sc.getContext('2d', { willReadFrequently: true }), c = fullCanvas(r, maxEdge), x = c.getContext('2d')
  const sharp = document.createElement('canvas'); sharp.width = 200; sharp.height = Math.max(2, Math.round((200 * r.H) / r.W))
  const shx = sharp.getContext('2d', { willReadFrequently: true })
  const out = []
  let t = Math.min(0.1, r.dur / 4)
  await seek(v, t)
  let prev = grabGray(v, sx, w, h)
  x.drawImage(v, 0, 0, c.width, c.height); out.push({ t, blob: await toJpeg(c) })
  const total = Math.max(1, Math.floor((r.dur - t) / step))
  while (t + step < r.dur - 0.05 && out.length < 150) {
    const target = t + step
    let best = target, bd = Infinity, bestG = null, cam = null
    for (let s = target - P / 2; s <= target + P / 2 + 1e-6; s += grid) {
      if (s <= t || s >= r.dur) continue
      await seek(v, s)
      const g = grabGray(v, sx, w, h)
      const sh = cam ? bestShift(prev, g, w, h, 2, cam.dx, cam.dy) : bestShift(prev, g, w, h, 8)
      if (!cam) cam = sh
      if (sh.v < bd) { bd = sh.v; best = s; bestG = g }
    }
    t = best
    if (!bestG) break
    prev = bestG
    await seek(v, best)
    const sg = grabGray(v, shx, sharp.width, sharp.height)
    if (lapVar(sg, sharp.width, sharp.height) >= r.thr) { x.drawImage(v, 0, 0, c.width, c.height); out.push({ t: best, blob: await toJpeg(c) }) }
    onProgress && onProgress(Math.min(1, out.length / Math.min(150, total)), out.length)
  }
  return out
}

export async function framesZip(v, r, onProgress) {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip(), frames = await pickSharpFrames(v, r, 100, 1920, onProgress)
  frames.forEach((f, j) => zip.file('frame_' + String(j + 1).padStart(3, '0') + '.jpg', f.blob))
  return { blob: await zip.generateAsync({ type: 'blob' }), count: frames.length }
}
