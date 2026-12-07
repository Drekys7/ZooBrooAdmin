import { describe, expect, it } from 'vitest'
import { applyContentPack, contentPackFiles, describeContentPackChanges, exportContentPack, setBackground, type ApplyContentPackOptions } from '../application'
import { createEmptyProject, localizeItem, MapProjectSchema } from '../domain'

const now = '2026-12-07T10:00:00.000Z'
const base = setBackground(createEmptyProject(), { assetId: 'map', width: 2000, height: 1000, now })
const options: ApplyContentPackOptions = { fileAssetId: (ref) => `file:${ref}`, assets: [{ id: 'map', kind: 'background' }, { id: 'paw', kind: 'icon' }], now }

const pack = {
  format: 'zoobroo-content-pack',
  version: 1,
  categories: [
    { key: 'animals', name: 'Tiere', type: 'animal', color: '#2F7D59', icon: 'asset:paw', translations: { en: { name: 'Animals' } } },
    { key: 'food', name: 'Gastronomie', type: 'restaurant', color: '#C2662D', showAtZoom: 1.5 },
  ],
  items: [
    {
      key: 'wolf', category: 'animals', title: 'Wolf', description: 'Rudel im Nordwald.', position: { x: 500, y: 250 },
      icon: 'icons/wolf.png', images: ['photos/wolf-1.jpg', 'photos/wolf-2.jpg'],
      facts: [{ label: 'Herkunft', value: 'Europa', translations: { en: { label: 'Origin', value: 'Europe' } } }],
      translations: { en: { title: 'Wolf', description: 'Pack in the northern forest.' } },
    },
    { key: 'kiosk', category: 'food', title: 'Kiosk am See', subtitle: 'Snacks', position: { normalized: { x: 0.8, y: 0.7 } } },
  ],
}

describe('content pack', () => {
  it('creates categories and points with pixel positions, files and translations', () => {
    const { project, changes } = applyContentPack(base, pack, options)
    expect(changes.map((change) => `${change.entity}:${change.key}:${change.action}`)).toEqual(['category:animals:create', 'category:food:create', 'item:wolf:create', 'item:kiosk:create'])
    const wolf = project.items.find((item) => item.id === 'wolf')!
    expect(wolf.position).toEqual({ x: 0.25, y: 0.25 })
    expect(wolf.iconAssetId).toBe('file:icons/wolf.png')
    expect(wolf.imageAssetIds).toEqual(['file:photos/wolf-1.jpg', 'file:photos/wolf-2.jpg'])
    expect(wolf.imageAssetId).toBe('file:photos/wolf-1.jpg')
    expect(localizeItem(wolf, 'en', 'de')).toMatchObject({ title: 'Wolf', description: 'Pack in the northern forest.', facts: [{ label: 'Origin', value: 'Europe' }] })
    expect(localizeItem(wolf, 'de', 'de').facts[0]).toMatchObject({ id: 'wolf-fact-1', label: 'Herkunft', value: 'Europa' })
    expect(project.items.find((item) => item.id === 'kiosk')).toMatchObject({ position: { x: 0.8, y: 0.7 }, subtitle: 'Snacks', type: 'restaurant' })
    expect(project.categories.find((category) => category.id === 'food')).toMatchObject({ showAtZoom: 1.5 })
    expect(project.categories.find((category) => category.id === 'animals')?.defaultIconAssetId).toBe('paw')
    expect(MapProjectSchema.safeParse(project).success).toBe(true)
  })

  it('leaves everything unchanged when the same pack is applied again', () => {
    const first = applyContentPack(base, pack, options).project
    const again = applyContentPack(first, pack, options)
    expect(again.changes.every((change) => change.action === 'unchanged')).toBe(true)
    expect(again.project).toEqual(first)
  })

  it('changes only the fields in the pack and lists them', () => {
    const first = applyContentPack(base, pack, options).project
    const { project, changes } = applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, items: [{ key: 'wolf', title: 'Europäischer Wolf', position: { x: 600, y: 250 } }], categories: [{ key: 'food', showAtZoom: null }] }, { ...options, now: '2026-12-07T11:00:00.000Z' })
    expect(changes).toEqual([
      { entity: 'category', key: 'food', action: 'update', fields: ['showAtZoom'] },
      { entity: 'item', key: 'wolf', action: 'update', fields: ['position', 'title', 'translations'] },
    ])
    const wolf = project.items.find((item) => item.id === 'wolf')!
    expect(localizeItem(wolf, 'de', 'de').title).toBe('Europäischer Wolf')
    expect(localizeItem(wolf, 'en', 'de').title).toBe('Wolf')
    expect(wolf.description).toBe('Rudel im Nordwald.')
    expect(project.categories.find((category) => category.id === 'food')?.showAtZoom).toBeUndefined()
    expect(describeContentPackChanges(changes)).toContain('  geändert: Punkt wolf (position, title, translations)')
  })

  it('removes points and empty categories explicitly', () => {
    const first = applyContentPack(base, pack, options).project
    expect(() => applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, remove: { categories: ['food'] } }, options)).toThrow('Kategorie „food“ enthält noch Punkte')
    const { project } = applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, remove: { items: ['kiosk'], categories: ['food'] } }, options)
    expect(project.items.map((item) => item.id)).toEqual(['wolf'])
    expect(project.categories.map((category) => category.id)).toEqual(['animals'])
  })

  it('names the entry that does not fit', () => {
    const run = (items: unknown[], extra: Partial<ApplyContentPackOptions> = {}) => () => applyContentPack(base, { format: 'zoobroo-content-pack', version: 1, categories: [{ key: 'animals', name: 'Tiere' }], items }, { ...options, ...extra })
    expect(run([{ key: 'lion', category: 'animals', title: 'Löwe', position: { x: 2500, y: 10 } }])).toThrow('Punkt „lion“: Position 2500, 10 liegt außerhalb')
    expect(run([{ key: 'lion', title: 'Löwe', position: { x: 10, y: 10 } }])).toThrow('Punkt „lion“: Neue Punkte brauchen')
    expect(run([{ key: 'lion', category: 'cats', title: 'Löwe', position: { x: 10, y: 10 } }])).toThrow('unbekannte Kategorie „cats“')
    expect(run([{ key: 'lion', category: 'animals', title: 'Löwe', position: { x: 10, y: 10 }, icon: 'asset:missing' }])).toThrow('Unbekannte Datei „asset:missing“')
    expect(run([{ key: 'lion', category: 'animals', title: 'Löwe', position: { x: 10, y: 10 }, colour: 'red' }])).toThrow()
    expect(() => applyContentPack(createEmptyProject(), { format: 'zoobroo-content-pack', version: 1, categories: [{ key: 'animals', name: 'Tiere' }], items: [{ key: 'lion', category: 'animals', title: 'Löwe', position: { x: 10, y: 10 } }] }, options)).toThrow('Pixelposition ohne Bezugsgröße')
  })

  it('sets a new background and uses it as the reference for pixel positions', () => {
    const fresh = { format: 'zoobroo-content-pack', version: 1, background: { file: 'karte.png' }, categories: [{ key: 'animals', name: 'Tiere' }], items: [{ key: 'lion', category: 'animals', title: 'Löwe', position: { x: 4000, y: 1500 } }] }
    expect(contentPackFiles(fresh as never)).toEqual([{ ref: 'karte.png', kind: 'background' }])
    const { project } = applyContentPack(createEmptyProject(), fresh, { ...options, backgroundSize: { width: 8000, height: 6000 } })
    expect(project).toMatchObject({ backgroundAssetId: 'file:karte.png', backgroundWidth: 8000, backgroundHeight: 6000 })
    expect(project.items[0]?.position).toEqual({ x: 0.5, y: 0.25 })
  })

  it('exports the draft as a pack that applies without changes', () => {
    const filled = applyContentPack(base, pack, options).project
    const exported = exportContentPack(filled)
    expect(exported.reference).toEqual({ width: 2000, height: 1000 })
    expect(exported.items?.find((item) => item.key === 'wolf')).toMatchObject({ position: { x: 500, y: 250 }, icon: 'asset:file:icons/wolf.png' })
    const assets = [...options.assets, ...['icons/wolf.png', 'photos/wolf-1.jpg', 'photos/wolf-2.jpg'].map((ref) => ({ id: `file:${ref}`, kind: 'image' as const }))]
    const again = applyContentPack(filled, exported, { ...options, assets })
    expect(again.changes.filter((change) => change.action !== 'unchanged')).toEqual([])
  })
})
