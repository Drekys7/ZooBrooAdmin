// node --test tools/gps-calibration/geo.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { averageFixes, deviations, distanceMetres, fitCalibration, metresPerPixel, project, splitRoute, toPlane } from './public/geo.js'

const origin = { lat: 52, lng: 8 }
/** GPS position `east`/`south` metres away from the origin. */
const at = (east, south) => {
  const unit = toPlane({ lat: 53, lng: 9 }, origin)
  return { lat: 52 + south / unit.y, lng: 8 + east / unit.x }
}
/** Map rotated by 30 degrees, 2 px per metre. */
const turned = (east, south) => {
  const c = Math.cos(Math.PI / 6) * 2, s = Math.sin(Math.PI / 6) * 2
  return { x: 100 + c * east - s * south, y: 50 + s * east + c * south }
}
const stretched = (east, south) => ({ x: 20 + 3 * east + 0.4 * south, y: 10 - 0.2 * east + 1.5 * south })
const pairsOf = (map, spots) => spots.map(([east, south]) => ({ ...map(east, south), ...at(east, south) }))
const near = (actual, expected, tolerance = 0.01) => {
  assert.ok(Math.abs(actual.x - expected.x) < tolerance && Math.abs(actual.y - expected.y) < tolerance, `${JSON.stringify(actual)} vs ${JSON.stringify(expected)}`)
}

test('distances match the size of the earth', () => {
  assert.ok(Math.abs(distanceMetres({ lat: 52, lng: 8 }, { lat: 52.001, lng: 8 }) - 111.27) < 0.1)
  assert.ok(Math.abs(distanceMetres({ lat: 52, lng: 8 }, { lat: 52, lng: 8.001 }) - 68.68) < 0.1)
})

test('two points are enough for a turned map drawn to scale', () => {
  const calibration = fitCalibration(pairsOf(turned, [[0, 0], [200, 80]]))
  assert.equal(calibration.kind, 'similarity')
  near(project(calibration, at(50, 170)), turned(50, 170), 0.1)
  assert.ok(Math.abs(metresPerPixel(calibration) - 0.5) < 1e-3)
})

test('five points follow a stretched map; points on one line stay with the simple fit', () => {
  const calibration = fitCalibration(pairsOf(stretched, [[0, 0], [200, 0], [0, 150], [200, 150], [90, 60]]))
  assert.equal(calibration.kind, 'affine')
  near(project(calibration, at(130, 20)), stretched(130, 20), 0.1)
  assert.equal(fitCalibration(pairsOf(turned, [[0, 0], [50, 1], [100, 0], [150, 1], [200, 0]])).kind, 'similarity')
})

test('a drawing that is not to scale is followed locally', () => {
  const drawn = (east, south) => ({ x: 2 * east + 40 * Math.sin(south / 120), y: 2 * south + 40 * Math.sin(east / 150) })
  const pairs = pairsOf(drawn, [0, 100, 200, 300, 400].flatMap((east) => [0, 100, 200, 300].map((south) => [east, south])))
  const off = (calibration) => { const a = project(calibration, at(250, 150)), b = drawn(250, 150); return Math.hypot(a.x - b.x, a.y - b.y) / 2 }
  const bent = fitCalibration(pairs, { distorted: true })
  assert.equal(bent.kind, 'bent')
  assert.ok(off(bent) < 2 && off(fitCalibration(pairs)) > 4, `${off(bent)} / ${off(fitCalibration(pairs))}`)
  assert.equal(fitCalibration(pairs.slice(0, 7), { distorted: true }).bent, null)
})

test('too few or identical points give no calibration', () => {
  assert.equal(fitCalibration([]), null)
  assert.equal(fitCalibration(pairsOf(turned, [[0, 0]])), null)
  assert.equal(fitCalibration(pairsOf(turned, [[5, 5], [5, 5]])), null)
})

test('a wrongly recorded point stands out with its error in metres', () => {
  const pairs = pairsOf(turned, [[0, 0], [200, 0], [0, 150], [200, 150], [100, 70], [40, 120], [160, 30]])
  Object.assign(pairs[4], at(125, 70))
  const errors = deviations(pairs)
  assert.equal(errors.indexOf(Math.max(...errors)), 4)
  assert.ok(Math.abs(errors[4] - 25) < 0.5, String(errors[4]))
  assert.deepEqual(deviations(pairs.slice(0, 2)), [null, null])
})

test('averaging leaves out jumps and inaccurate fixes', () => {
  const still = [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]].map(([e, s]) => ({ ...at(e, s), accuracy: 4 }))
  const result = averageFixes([...still, { ...at(60, 0), accuracy: 5 }, { ...at(5, 5), accuracy: 80 }])
  assert.equal(result.used, 5)
  assert.equal(result.total, 7)
  assert.ok(distanceMetres(result, origin) < 0.01)
  assert.equal(averageFixes([]), null)
})

test('a route is split where recording was interrupted', () => {
  assert.deepEqual(splitRoute([{ t: 0 }, { t: 1000 }, { t: 60000 }, { t: 61000 }]).map((part) => part.length), [2, 2])
  assert.deepEqual(splitRoute([]), [])
})
