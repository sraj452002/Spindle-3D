// Cut the scanned mesh with a plane and export the outline as DXF, so it can be traced or extruded in CAD.
import * as THREE from 'three'

const AX = { x: 0, y: 1, z: 2 }
const PLANE2D = { x: [1, 2], y: [0, 2], z: [0, 1] } // which world axes become the drawing's X and Y

/** Segments [x1,y1,z1,x2,y2,z2] (world units) where the plane axis = value crosses the meshes under root. */
export function sliceWorld(root, axis, value) {
  const k = AX[axis], segs = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return
    const pos = o.geometry.attributes.position, idx = o.geometry.index, m = o.matrixWorld
    const n = idx ? idx.count : pos.count
    const vtx = (i, v) => v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m)
    for (let i = 0; i + 2 < n; i += 3) {
      vtx(i, a); vtx(i + 1, b); vtx(i + 2, c)
      const da = a.getComponent(k) - value, db = b.getComponent(k) - value, dc = c.getComponent(k) - value
      if ((da > 0 && db > 0 && dc > 0) || (da < 0 && db < 0 && dc < 0)) continue
      const pts = []
      const edge = (p, q, dp, dq) => { if ((dp > 0) !== (dq > 0) && dp !== dq) { const t = dp / (dp - dq); pts.push(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, p.z + (q.z - p.z) * t) } }
      edge(a, b, da, db); edge(b, c, db, dc); edge(c, a, dc, da)
      if (pts.length >= 6) segs.push(pts.slice(0, 6))
    }
  })
  return segs
}

/** Join segments that share end points into polylines. */
export function chain(segs, axis, tol) {
  const [u, w] = PLANE2D[axis]
  const key = (x, y) => Math.round(x / tol) + ',' + Math.round(y / tol)
  const ends = new Map(), used = new Uint8Array(segs.length)
  const P = segs.map((s) => [[s[u], s[w]], [s[3 + u], s[3 + w]]])
  P.forEach((s, i) => s.forEach((p, j) => { const kk = key(p[0], p[1]); if (!ends.has(kk)) ends.set(kk, []); ends.get(kk).push([i, j]) }))
  const lines = []
  for (let i = 0; i < P.length; i++) {
    if (used[i]) continue
    used[i] = 1
    const line = [P[i][0], P[i][1]]
    for (const dir of [1, 0]) {
      for (;;) {
        const tip = dir ? line[line.length - 1] : line[0]
        const cand = (ends.get(key(tip[0], tip[1])) || []).find(([s]) => !used[s])
        if (!cand) break
        used[cand[0]] = 1
        const other = P[cand[0]][1 - cand[1]]
        dir ? line.push(other) : line.unshift(other)
      }
    }
    const f = line[0], l = line[line.length - 1]
    lines.push({ pts: line, closed: line.length > 3 && key(f[0], f[1]) === key(l[0], l[1]) })
  }
  return lines
}

/** Minimal R12 DXF (entities only, millimetres): one POLYLINE per outline. */
export function toDXF(lines, scale = 1) {
  const o = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES']
  const f = (n) => (n * scale).toFixed(4)
  for (const ln of lines) {
    if (ln.pts.length < 2) continue
    o.push('0', 'POLYLINE', '8', 'SECTION', '66', '1', '70', ln.closed ? '1' : '0')
    for (const p of ln.closed ? ln.pts.slice(0, -1) : ln.pts) o.push('0', 'VERTEX', '8', 'SECTION', '10', f(p[0]), '20', f(p[1]), '30', '0')
    o.push('0', 'SEQEND', '8', 'SECTION')
  }
  o.push('0', 'ENDSEC', '0', 'EOF')
  return o.join('\r\n') + '\r\n'
}

export function bounds2D(lines) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  lines.forEach((l) => l.pts.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }))
  return isFinite(x0) ? { w: x1 - x0, h: y1 - y0 } : null
}
