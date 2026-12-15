import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { applyContentPack, buildPublishedSnapshot, setBackground, updateItem } from '../application'
import { PhoneClientPreview } from '../components/PhoneClientPreview'
import { coverObjectPosition, createEmptyProject, type MapItem } from '../domain'
import { validatePublishedZooMap } from '../public-contract'

afterEach(cleanup)

const now = '2026-12-15T10:00:00.000Z'
const pack = {
  format: 'zoobroo-content-pack', version: 1,
  categories: [{ key: 'tiere', name: 'Tiere', type: 'animal' }],
  items: [{ key: 'vikunja', category: 'tiere', title: 'Vikunja', position: { normalized: { x: 0.5, y: 0.5 } }, images: ['asset:foto'], coverFocusX: -0.6 }],
}
const options = { fileAssetId: (ref: string) => ref, assets: [{ id: 'foto', kind: 'image' as const }, { id: 'map', kind: 'background' as const }], now }

describe('crop of the cover photo in the small card', () => {
  it('maps -1 … 1 to the left edge … right edge of the photo', () => {
    expect(coverObjectPosition(undefined)).toBe('50% 35%')
    expect(coverObjectPosition(-1)).toBe('0% 35%')
    expect(coverObjectPosition(1)).toBe('100% 35%')
    expect(coverObjectPosition(-0.6)).toBe('20% 35%')
    expect(coverObjectPosition(3)).toBe('100% 35%')
  })

  it('is set by content packs, published with the point and reset with null', () => {
    const project = applyContentPack(setBackground(createEmptyProject(), { assetId: 'map', width: 1000, height: 600, now }), pack, options).project
    expect(project.items[0]?.coverFocusX).toBe(-0.6)
    const snapshot = buildPublishedSnapshot(project, 1, now, (id) => `https://example.org/${id}`)
    expect(validatePublishedZooMap(snapshot).items[0]?.coverFocusX).toBe(-0.6)
    const reset = applyContentPack(project, { format: 'zoobroo-content-pack', version: 1, items: [{ key: 'vikunja', coverFocusX: null }] }, options).project
    expect(reset.items[0]?.coverFocusX).toBeUndefined()
    expect(buildPublishedSnapshot(reset, 2, now, (id) => `https://example.org/${id}`).items[0]).not.toHaveProperty('coverFocusX')
    expect(updateItem(project, { itemId: 'vikunja', patch: { coverFocusX: 1 }, now }).items[0]?.coverFocusX).toBe(1)
    expect(() => updateItem(project, { itemId: 'vikunja', patch: { coverFocusX: 1.5 }, now })).toThrow()
  })

  it('moves the photo in the small card of the phone preview', () => {
    const item = { id: 'vikunja', categoryId: 'tiere', type: 'animal', title: 'Vikunja', subtitle: '', description: '', position: { x: 0.5, y: 0.5 }, facts: [], visible: true, coverFocusX: 0.5, createdAt: now, updatedAt: now } as MapItem
    const { container } = render(<PhoneClientPreview item={item} category={undefined} imageUrl="/vikunja.jpg" iconUrl="/icon.svg" expanded={false} onExpand={() => {}} onClose={() => {}} />)
    expect(screen.getByLabelText('Vikunja Vorschau')).toBeInTheDocument()
    expect(container.querySelector<HTMLImageElement>('.map-client-preview__image')?.style.objectPosition).toBe('75% 35%')
  })
})
