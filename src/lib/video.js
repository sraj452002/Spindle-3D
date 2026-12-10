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

export async function framesZip(v, r, onProgress) {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip(), n = r.scores.length, K = Math.min(100, n), pick = []
  for (let b = 0; b < K; b++) {
    const a = Math.floor((b * n) / K), e = Math.max(a + 1, Math.floor(((b + 1) * n) / K))
    let best = a
    for (let i = a; i < e; i++) if (r.scores[i] > r.scores[best]) best = i
    if (r.scores[best] >= r.thr) pick.push(best)
  }
  const s = Math.min(1, 1920 / Math.max(r.W, r.H)), c = document.createElement('canvas')
  c.width = Math.round(r.W * s); c.height = Math.round(r.H * s)
  const x = c.getContext('2d')
  for (let j = 0; j < pick.length; j++) {
    await seek(v, r.times[pick[j]])
    x.drawImage(v, 0, 0, c.width, c.height)
    const b = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92))
    zip.file('frame_' + String(j + 1).padStart(3, '0') + '.jpg', b)
    onProgress && onProgress(j + 1, pick.length)
  }
  return { blob: await zip.generateAsync({ type: 'blob' }), count: pick.length }
}
