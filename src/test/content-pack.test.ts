import { describe, expect, it } from 'vitest'
import { applyContentPack, buildPublishedSnapshot, contentPackFiles, describeContentPackChanges, exportContentPack, setBackground, type ApplyContentPackOptions } from '../application'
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

  const zonePack = {
    format: 'zoobroo-content-pack',
    version: 1,
    zoneSettings: { threshold: 1.2 },
    zoneCategories: [{ key: 'areas', name: 'Themenwelten', hideAtZoom: 1.4, appearance: { textColor: '#FFFFFF', backgroundColor: '#2F5D46' } }],
    zones: [
      { key: 'savanne', title: 'Savanne', category: 'areas', position: { x: 1000, y: 500 }, translations: { en: { title: 'Savannah' } } },
      { key: 'aquarium', title: 'Aquarium', position: { normalized: { x: 0.1, y: 0.2 } }, appearance: { fontSize: 16 } },
    ],
  }

  it('creates zone categories and zones with pixel positions and translations', () => {
    const { project, changes } = applyContentPack(base, zonePack, options)
    expect(changes.map((change) => `${change.entity}:${change.key}:${change.action}`)).toEqual(['zoneSettings:zones:update', 'zoneCategory:areas:create', 'zone:savanne:create', 'zone:aquarium:create'])
    const zones = project.mapSettings.zones!
    expect(zones).toMatchObject({ enabled: true, threshold: 1.2, categories: [{ id: 'areas', name: 'Themenwelten', visible: true, hideAtZoom: 1.4, appearance: { textColor: '#FFFFFF', backgroundColor: '#2F5D46' } }] })
    expect(zones.labels[0]).toMatchObject({ id: 'savanne', title: 'Savanne', categoryId: 'areas', position: { x: 0.5, y: 0.5 }, translations: { en: 'Savannah' }, visible: true })
    expect(zones.labels[1]).toMatchObject({ id: 'aquarium', position: { x: 0.1, y: 0.2 }, appearanceOverride: { fontSize: 16 } })
    expect(zones.labels[1]).not.toHaveProperty('categoryId')
    expect(zones.appearance).toBeDefined()
    expect(zones.hideOverlapping).toBe(false)
    expect(applyContentPack(project, { format: 'zoobroo-content-pack', version: 1, zoneSettings: { hideOverlapping: true } }, options).project.mapSettings.zones?.hideOverlapping).toBe(true)
    expect(MapProjectSchema.safeParse(project).success).toBe(true)
    expect(describeContentPackChanges(changes)).toContain('2 × Zone neu')
  })

  it('leaves zones unchanged when the same pack is applied again', () => {
    const first = applyContentPack(base, zonePack, options).project
    const again = applyContentPack(first, zonePack, { ...options, now: '2026-12-08T10:00:00.000Z' })
    expect(again.changes.every((change) => change.action === 'unchanged')).toBe(true)
    expect(again.project).toBe(first)
  })

  it('changes and removes zones explicitly', () => {
    const first = applyContentPack(base, zonePack, options).project
    const { project, changes } = applyContentPack(first, {
      format: 'zoobroo-content-pack', version: 1,
      zoneCategories: [{ key: 'areas', hideAtZoom: null, appearance: null }],
      zones: [{ key: 'savanne', title: 'Große Savanne', category: null }],
      remove: { zones: ['aquarium'] },
    }, options)
    expect(changes).toEqual([
      { entity: 'zone', key: 'aquarium', action: 'remove' },
      { entity: 'zoneCategory', key: 'areas', action: 'update', fields: ['appearance', 'hideAtZoom'] },
      { entity: 'zone', key: 'savanne', action: 'update', fields: ['categoryId', 'title'] },
    ])
    expect(project.mapSettings.zones?.labels.map((zone) => zone.id)).toEqual(['savanne'])
    expect(project.mapSettings.zones?.labels[0]).toMatchObject({ title: 'Große Savanne', translations: { en: 'Savannah' } })
    const withoutCategory = applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, remove: { zoneCategories: ['areas'] } }, options).project
    expect(withoutCategory.mapSettings.zones?.categories).toEqual([])
    expect(withoutCategory.mapSettings.zones?.labels[0]).not.toHaveProperty('categoryId')
  })

  it('uses a picture as the lettering of a zone and goes back to text with null', () => {
    const first = applyContentPack(base, zonePack, options).project
    const withImage = applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, zones: [{ key: 'savanne', image: 'schriftzuege/savanne.png', imageHeight: 40 }] }, options)
    expect(contentPackFiles({ format: 'zoobroo-content-pack', version: 1, zones: [{ key: 'savanne', image: 'schriftzuege/savanne.png' }] })).toEqual([{ ref: 'schriftzuege/savanne.png', kind: 'image' }])
    expect(withImage.changes).toEqual([{ entity: 'zone', key: 'savanne', action: 'update', fields: ['imageAssetId', 'imageHeight'] }])
    expect(withImage.project.mapSettings.zones?.labels[0]).toMatchObject({ imageAssetId: 'file:schriftzuege/savanne.png', imageHeight: 40, title: 'Savanne' })
    expect(exportContentPack(withImage.project).zones?.[0]).toMatchObject({ image: 'asset:file:schriftzuege/savanne.png', imageHeight: 40 })
    const text = applyContentPack(withImage.project, { format: 'zoobroo-content-pack', version: 1, zones: [{ key: 'savanne', image: null }] }, options).project
    expect(text.mapSettings.zones?.labels[0]).not.toHaveProperty('imageAssetId')
    expect(() => applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, zones: [{ key: 'savanne', image: 'asset:missing' }] }, options)).toThrow('Zone „savanne“: Unbekannte Datei „asset:missing“')
  })

  it('sets and removes the filter bar colour of a category and publishes it', () => {
    const first = applyContentPack(base, pack, options).project
    const coloured = applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, categories: [{ key: 'animals', chipIconColor: '#2F7D59', chipIconScale: 1.4 }] }, options).project
    expect(coloured.categories.find((category) => category.id === 'animals')).toMatchObject({ chipIconColor: '#2F7D59', chipIconScale: 1.4 })
    const published = buildPublishedSnapshot(coloured, 1, now, (id) => `https://example.org/${id}`)
    expect(published.categories.find((category) => category.id === 'animals')).toMatchObject({ chipIconColor: '#2F7D59', chipIconScale: 1.4 })
    expect(published.categories.find((category) => category.id === 'food')).not.toHaveProperty('chipIconScale')
    expect(published.categories.find((category) => category.id === 'food')).not.toHaveProperty('chipIconColor')
    expect(exportContentPack(coloured).categories?.find((category) => category.key === 'animals')?.chipIconColor).toBe('#2F7D59')
    const plain = applyContentPack(coloured, { format: 'zoobroo-content-pack', version: 1, categories: [{ key: 'animals', chipIconColor: null }] }, options).project
    expect(plain.categories.find((category) => category.id === 'animals')?.chipIconColor).toBeUndefined()
    expect(buildPublishedSnapshot(plain, 2, now, (id) => `https://example.org/${id}`).categories.find((category) => category.id === 'animals')).not.toHaveProperty('chipIconColor')
  })

  it('stores photo credits with the photos and exports them again', () => {
    const credit = { author: 'Diego Delso', source: 'https://commons.wikimedia.org/wiki/File:Hyena.jpg', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', changes: 'Quadratisch zugeschnitten' }
    const first = applyContentPack(base, pack, options).project
    const { project } = applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, items: [{ key: 'kiosk', images: ['fotos/hyaene.jpg'], imageCredits: { 'fotos/hyaene.jpg': credit } }] }, options)
    expect(project.items.find((item) => item.id === 'kiosk')?.imageCredits).toEqual({ 'file:fotos/hyaene.jpg': credit })
    const published = buildPublishedSnapshot(project, 1, now, (id) => `https://example.org/${id}`)
    expect(published.items.find((item) => item.id === 'kiosk')?.imageCredits).toEqual({ 'file:fotos/hyaene.jpg': credit })
    expect(exportContentPack(project).items?.find((item) => item.key === 'kiosk')?.imageCredits).toEqual({ 'asset:file:fotos/hyaene.jpg': credit })
    expect(() => applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, items: [{ key: 'kiosk', images: ['a.jpg'], imageCredits: { 'b.jpg': credit } }] }, options)).toThrow('Bildnachweis für „b.jpg“')
    expect(() => applyContentPack(first, { format: 'zoobroo-content-pack', version: 1, items: [{ key: 'kiosk', images: ['a.jpg'], imageCredits: { 'a.jpg': { ...credit, licenseUrl: 'http://x' } } }] }, options)).toThrow()
  })

  it('names the zone that does not fit', () => {
    const run = (zones: unknown[], extra: Record<string, unknown> = {}) => () => applyContentPack(base, { format: 'zoobroo-content-pack', version: 1, zones, ...extra }, options)
    expect(run([{ key: 'a', title: 'A' }])).toThrow('Zone „a“: Neue Zonen brauchen')
    expect(run([{ key: 'a', title: 'A', position: { x: 5000, y: 10 } }])).toThrow('Zone „a“: Position 5000, 10 liegt außerhalb')
    expect(run([{ key: 'a', title: 'A', category: 'nope', position: { x: 10, y: 10 } }])).toThrow('unbekannte Zonenkategorie „nope“')
    expect(run([{ key: 'a', title: 'A', position: { x: 10, y: 10 }, appearance: { fontSize: 200 } }])).toThrow()
    expect(run([{ key: 'a', title: 'A', position: { x: 10, y: 10 } }, { key: 'a', title: 'B', position: { x: 10, y: 10 } }])).toThrow('Doppelter key „a“')
    expect(run([], { zoneCategories: [{ key: 'areas' }] })).toThrow('Zonenkategorie „areas“: Neue Zonenkategorien brauchen')
    expect(run([], { remove: { zones: ['missing'] } })).toThrow('Zu löschende Zone „missing“ existiert nicht')
  })

  it('exports the draft as a pack that applies without changes', () => {
    const filled = applyContentPack(applyContentPack(base, pack, options).project, zonePack, options).project
    const exported = exportContentPack(filled)
    expect(exported.reference).toEqual({ width: 2000, height: 1000 })
    expect(exported.items?.find((item) => item.key === 'wolf')).toMatchObject({ position: { x: 500, y: 250 }, icon: 'asset:file:icons/wolf.png' })
    expect(exported.zones?.find((zone) => zone.key === 'savanne')).toEqual({ key: 'savanne', title: 'Savanne', category: 'areas', position: { x: 1000, y: 500 }, visible: true, translations: { en: { title: 'Savannah' } } })
    expect(exported.zoneCategories).toEqual([{ key: 'areas', name: 'Themenwelten', visible: true, hideAtZoom: 1.4, appearance: { textColor: '#FFFFFF', backgroundColor: '#2F5D46' } }])
    const assets = [...options.assets, ...['icons/wolf.png', 'photos/wolf-1.jpg', 'photos/wolf-2.jpg'].map((ref) => ({ id: `file:${ref}`, kind: 'image' as const }))]
    const again = applyContentPack(filled, exported, { ...options, assets })
    expect(again.changes.filter((change) => change.action !== 'unchanged')).toEqual([])
  })
})
