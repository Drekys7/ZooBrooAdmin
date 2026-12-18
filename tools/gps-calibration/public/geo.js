// Pure maths of the GPS calibration: no browser APIs, tested by ../geo.test.mjs.
// A calibration maps GPS positions to pixels of the 2D map: GPS -> metres around an origin (east, south) -> pixels.

function metresPerDegree(lat) {
  const phi = (lat * Math.PI) / 180
  return {
    lat: 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi),
    lng: 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi),
  }
}

/** East / south in metres; south points down like the y axis of the picture. */
export function toPlane(position, origin) {
  const scale = metresPerDegree(origin.lat)
  return { x: (position.lng - origin.lng) * scale.lng, y: -(position.lat - origin.lat) * scale.lat }
}

export function distanceMetres(a, b) {
  const plane = toPlane(b, a)
  return Math.hypot(plane.x, plane.y)
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length

/** Gaussian elimination with pivoting; null if the system is degenerate. */
function solve(matrix, vector) {
  const size = vector.length
  const rows = matrix.map((row, i) => [...row, vector[i]])
  for (let col = 0; col < size; col++) {
    let pivot = col
    for (let row = col + 1; row < size; row++) if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row
    if (Math.abs(rows[pivot][col]) < 1e-9) return null
    ;[rows[col], rows[pivot]] = [rows[pivot], rows[col]]
    for (let row = 0; row < size; row++) {
      if (row === col) continue
      const factor = rows[row][col] / rows[col][col]
      for (let k = col; k <= size; k++) rows[row][k] -= factor * rows[col][k]
    }
  }
  return rows.map((row, i) => row[size] / row[i])
}

/** Spread across / spread along the main direction of the points (0 = all on one line). */
function flatness(points) {
  const cx = mean(points.map((p) => p.x)), cy = mean(points.map((p) => p.y))
  let xx = 0, yy = 0, xy = 0
  for (const p of points) { xx += (p.x - cx) ** 2; yy += (p.y - cy) ** 2; xy += (p.x - cx) * (p.y - cy) }
  const root = Math.hypot(xx - yy, 2 * xy)
  return xx + yy + root === 0 ? 0 : Math.sqrt(Math.max(0, xx + yy - root) / (xx + yy + root))
}

/** Shift, rotation and one scale. */
function fitSimilarity(points) {
  const cx = mean(points.map((p) => p.x)), cy = mean(points.map((p) => p.y))
  const cu = mean(points.map((p) => p.u)), cv = mean(points.map((p) => p.v))
  let size = 0, s = 0, r = 0
  for (const p of points) {
    const x = p.x - cx, y = p.y - cy, u = p.u - cu, v = p.v - cv
    size += x * x + y * y; s += x * u + y * v; r += x * v - y * u
  }
  if (size < 1) return null
  s /= size; r /= size
  return { a: s, b: -r, c: r, d: s, tx: cu - s * cx + r * cy, ty: cv - r * cx - s * cy }
}

function fitAffine(points) {
  let xx = 0, yy = 0, xy = 0, x = 0, y = 0
  const u = [0, 0, 0], v = [0, 0, 0]
  for (const p of points) {
    xx += p.x * p.x; yy += p.y * p.y; xy += p.x * p.y; x += p.x; y += p.y
    u[0] += p.x * p.u; u[1] += p.y * p.u; u[2] += p.u
    v[0] += p.x * p.v; v[1] += p.y * p.v; v[2] += p.v
  }
  const matrix = [[xx, xy, x], [xy, yy, y], [x, y, points.length]]
  const first = solve(matrix, u), second = solve(matrix, v)
  return first && second && { a: first[0], b: first[1], tx: first[2], c: second[0], d: second[1], ty: second[2] }
}

const bend = (dx, dy) => { const square = dx * dx + dy * dy; return square < 1e-12 ? 0 : square * Math.log(square) / 2 }
/** Gives GPS errors of a few metres less weight than distortions of the drawing (tried out on simulated maps). */
const SMOOTHING = 0.01

/** Thin plate spline: bends the map smoothly through the points, for drawings that are not to scale. */
function fitBent(points) {
  const size = Math.max(...['x', 'y'].map((axis) => Math.max(...points.map((p) => p[axis])) - Math.min(...points.map((p) => p[axis])))) / 2
  const nodes = points.map((p) => ({ x: p.x / size, y: p.y / size }))
  const matrix = [
    ...nodes.map((a, i) => [...nodes.map((b, j) => bend(a.x - b.x, a.y - b.y) + (i === j ? SMOOTHING : 0)), 1, a.x, a.y]),
    ...[() => 1, (p) => p.x, (p) => p.y].map((column) => [...nodes.map(column), 0, 0, 0]),
  ]
  const u = solve(matrix, [...points.map((p) => p.u), 0, 0, 0]), v = solve(matrix, [...points.map((p) => p.v), 0, 0, 0])
  return u && v && { size, nodes, u, v }
}

/**
 * @param pairs {x, y, lat, lng}[]: pixel of the map and the GPS position measured there.
 * Two to four points give a similarity; from five points that are not on one line an affine fit.
 * `distorted`: the map is a drawing that is not to scale; from eight points on it is bent locally as well.
 * Null with fewer than two usable points.
 */
export function fitCalibration(pairs, { distorted = false } = {}) {
  if (pairs.length < 2) return null
  const origin = { lat: mean(pairs.map((p) => p.lat)), lng: mean(pairs.map((p) => p.lng)) }
  const points = pairs.map((pair) => ({ ...toPlane(pair, origin), u: pair.x, v: pair.y }))
  const affine = points.length >= 5 && flatness(points) > 0.15 ? fitAffine(points) : null
  const matrix = affine ?? fitSimilarity(points)
  if (!matrix || Math.abs(matrix.a * matrix.d - matrix.b * matrix.c) < 1e-9) return null
  const bent = distorted && affine && points.length >= 8 ? fitBent(points) : null
  return { kind: bent ? 'bent' : affine ? 'affine' : 'similarity', origin, ...matrix, bent }
}

/** GPS position -> pixel of the map. */
export function project(calibration, position) {
  const { x, y } = toPlane(position, calibration.origin)
  if (calibration.bent) {
    const { size, nodes, u, v } = calibration.bent, n = nodes.length
    const at = (c) => nodes.reduce((sum, node, i) => sum + c[i] * bend(node.x - x / size, node.y - y / size), c[n] + c[n + 1] * x / size + c[n + 2] * y / size)
    return { x: at(u), y: at(v) }
  }
  return { x: calibration.a * x + calibration.b * y + calibration.tx, y: calibration.c * x + calibration.d * y + calibration.ty }
}

/** Length in metres of a step on the map given in pixels. */
export function pixelsToMetres(calibration, dx, dy) {
  const { a, b, c, d } = calibration
  const det = a * d - b * c
  return Math.hypot((d * dx - b * dy) / det, (a * dy - c * dx) / det)
}

export function metresPerPixel(calibration) {
  return 1 / Math.sqrt(Math.abs(calibration.a * calibration.d - calibration.b * calibration.c))
}

/** How far each point lies from where the OTHER points predict it, in metres (null = not computable). */
export function deviations(pairs, options) {
  return pairs.map((pair, index) => {
    if (pairs.length < 3) return null
    const calibration = fitCalibration(pairs.filter((_, other) => other !== index), options)
    if (!calibration) return null
    const predicted = project(calibration, pair)
    return pixelsToMetres(calibration, predicted.x - pair.x, predicted.y - pair.y)
  })
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** One position out of many fixes taken while standing still; inaccurate fixes and jumps are left out. */
export function averageFixes(fixes) {
  if (!fixes.length) return null
  const best = Math.min(...fixes.map((fix) => fix.accuracy))
  const accurate = fixes.filter((fix) => fix.accuracy <= best * 2 + 5)
  const centre = { lat: median(accurate.map((fix) => fix.lat)), lng: median(accurate.map((fix) => fix.lng)) }
  const typical = median(accurate.map((fix) => distanceMetres(centre, fix)))
  const used = accurate.filter((fix) => distanceMetres(centre, fix) <= Math.max(5, typical * 3))
  const weights = used.map((fix) => 1 / Math.max(fix.accuracy, 3) ** 2)
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const position = {
    lat: used.reduce((sum, fix, i) => sum + fix.lat * weights[i], 0) / total,
    lng: used.reduce((sum, fix, i) => sum + fix.lng * weights[i], 0) / total,
  }
  return {
    ...position,
    accuracy: median(used.map((fix) => fix.accuracy)),
    spread: Math.sqrt(mean(used.map((fix) => distanceMetres(position, fix) ** 2))),
    used: used.length,
    total: fixes.length,
  }
}

/** Splits a recorded route where fixes are missing (screen off, page in the background). */
export function splitRoute(fixes, maxGapMs = 15000) {
  const segments = []
  fixes.forEach((fix, i) => {
    if (i === 0 || fix.t - fixes[i - 1].t > maxGapMs) segments.push([])
    segments[segments.length - 1].push(fix)
  })
  return segments
}
