import { describe, expect, it } from 'vitest'
import { applyAffine, fitAffine, transformContentPack, type ContentPack } from '../application'

describe('map alignment', () => {
  // Site plan → background: scaled by 2, rotated by 10°, shifted by (300, -40).
  const angle = (10 * Math.PI) / 180
  const truth = { a: 2 * Math.cos(angle), b: -2 * Math.sin(angle), c: 300, d: 2 * Math.sin(angle), e: 2 * Math.cos(angle), f: -40 }
  const corners = [{ x: 100, y: 80 }, { x: 3900, y: 120 }, { x: 3800, y: 2900 }, { x: 150, y: 2950 }]

  it('recovers scale, rotation and shift from control points', () => {
    const fit = fitAffine(corners.map((from, index) => ({ from, to: applyAffine(truth, from), label: `P${index + 1}` })))
    expect(fit.maxError).toBeLessThan(1e-6)
    expect(fit.errors.map((entry) => entry.label)).toEqual(['P1', 'P2', 'P3', 'P4'])
    const sample = applyAffine(fit.transform, { x: 2000, y: 1500 })
    const expected = applyAffine(truth, { x: 2000, y: 1500 })
    expect(sample.x).toBeCloseTo(expected.x, 6)
    expect(sample.y).toBeCloseTo(expected.y, 6)
  })

  it('reports the remaining error of an imprecise control point', () => {
    const pairs = corners.map((from) => ({ from, to: applyAffine(truth, from) }))
    pairs[2] = { ...pairs[2]!, to: { x: pairs[2]!.to.x + 12, y: pairs[2]!.to.y } }
    const fit = fitAffine(pairs)
    expect(fit.maxError).toBeGreaterThan(2)
    expect(fit.maxError).toBeLessThan(12)
  })

  it('refuses too few or collinear control points', () => {
    expect(() => fitAffine([{ from: { x: 0, y: 0 }, to: { x: 0, y: 0 } }, { from: { x: 1, y: 1 }, to: { x: 1, y: 1 } }])).toThrow('Mindestens drei')
    expect(() => fitAffine([0, 1, 2].map((n) => ({ from: { x: n * 100, y: n * 50 }, to: { x: n, y: n } })))).toThrow('auf einer Linie')
  })

  it('moves the pixel positions of a pack into the background', () => {
    const pack: ContentPack = {
      format: 'zoobroo-content-pack', version: 1, reference: { width: 4000, height: 3000 },
      items: [
        { key: 'wolf', position: { x: 1000, y: 500 } },
        { key: 'kiosk', position: { normalized: { x: 0.5, y: 0.5 } } },
        { key: 'text-only', title: 'Neu' },
      ],
      zones: [{ key: 'savanne', title: 'Savanne', position: { x: 2000, y: 1000 } }],
    }
    const shifted = transformContentPack(pack, { a: 2, b: 0, c: 10, d: 0, e: 2, f: 20 }, { width: 8000, height: 6000 })
    expect(shifted.reference).toEqual({ width: 8000, height: 6000 })
    expect(shifted.items).toEqual([
      { key: 'wolf', position: { x: 2010, y: 1020 } },
      { key: 'kiosk', position: { normalized: { x: 0.5, y: 0.5 } } },
      { key: 'text-only', title: 'Neu' },
    ])
    expect(shifted.zones).toEqual([{ key: 'savanne', title: 'Savanne', position: { x: 4010, y: 2020 } }])
  })
})
