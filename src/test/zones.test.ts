import { describe, expect, it } from 'vitest'
import { DEFAULT_ZONES, ZoneSchema, ZoneSettingsSchema, effectiveZoneAppearance, overlappingZoneLabels, pointsVisibleAt, publishedZoneSettings, showZones, zoneAppearance, zoneVisibleAt, zoomBreakpoints } from '../domain/zones'
import { createEmptyProject } from '../domain'
import { buildPublishedSnapshot, createCategory, exportProjectToJson, importProjectFromJson, publishedAssetIds, setBackground, updateCategory, updateMapSettings } from '../application'
import { DEFAULT_TYPOGRAPHY } from '../domain/typography'

const zone = ZoneSchema.parse({ id: 'kajanaland', title: 'KAJANALAND', position: { x: .4, y: .6 } })
describe('zone layer', () => {
  it('hides labels that would cover an earlier label, keeping the list order as priority', () => {
    const box = (id: string, left: number, top: number, width = 100, height = 20) => ({ id, left, top, right: left + width, bottom: top + height })
    const hidden = overlappingZoneLabels([
      box('takamanda', 0, 0),
      box('samburu', 50, 10), // covers takamanda
      box('manitoba', 0, 30), // free below takamanda (gap 10 ≥ 4)
      box('aquarium', 102, 0), // closer than the gap to takamanda
      box('angkor', 200, 0),
      box('unrendered', 0, 0, 0, 0),
    ])
    expect([...hidden]).toEqual(['samburu', 'aquarium'])
    expect(overlappingZoneLabels([box('a', 0, 0), box('b', 102, 0)], 0).size).toBe(0)
    // A hidden label does not hide others: c only meets b, which is already hidden.
    expect([...overlappingZoneLabels([box('a', 0, 0), box('b', 60, 0), box('c', 150, 0)])]).toEqual(['b'])
  })

  it('preserves shared legacy appearance when deleting the first zone', () => {
    const labels = [{ ...zone, backgroundColor: '#FFDD00' }, { ...zone, id: 'second', backgroundColor: '#000000' }]
    const project = createEmptyProject()
    project.mapSettings.zones = { ...DEFAULT_ZONES, labels }
    expect(zoneAppearance(project.mapSettings.zones).backgroundColor).toBe('#FFDD00')
    const updated = updateMapSettings(project, { patch: { zones: { ...DEFAULT_ZONES, labels: [labels[1]] } } })
    expect(zoneAppearance(updated.mapSettings.zones).backgroundColor).toBe('#FFDD00')
    const edited = updateMapSettings(updated, { patch: { zones: { ...updated.mapSettings.zones!, appearance: { ...zoneAppearance(updated.mapSettings.zones), fontSize: 36 } } } })
    expect(importProjectFromJson(exportProjectToJson(edited)).mapSettings.zones?.appearance?.fontSize).toBe(36)
  })
  it('switches at the configured boundary and keeps icons when no visible zones exist', () => {
    const settings = { ...DEFAULT_ZONES, labels: [zone], threshold: .8 }
    expect(showZones(settings, .8)).toBe(true)
    expect(showZones(settings, .81)).toBe(false)
    expect(showZones({ ...settings, enabled: false }, .5)).toBe(false)
    expect(showZones({ ...settings, labels: [] }, .5)).toBe(false)
    expect(showZones({ ...settings, labels: [{ ...zone, visible: false }] }, .5)).toBe(false)
  })
  it('validates rectangles, coordinates and unique IDs', () => {
    expect(ZoneSchema.safeParse({ ...zone, borderWidth: 0 }).success).toBe(true)
    expect(ZoneSchema.safeParse({ ...zone, borderWidth: -1 }).success).toBe(false)
    expect(ZoneSchema.safeParse({ ...zone, position: { x: 2, y: .5 } }).success).toBe(false)
    expect(ZoneSettingsSchema.safeParse({ labels: [zone, zone] }).success).toBe(false)
  })
  it('round-trips labels, translations and an independent published font', () => {
    const project = updateMapSettings(setBackground(createEmptyProject(), { assetId: 'map', width: 1000, height: 600 }), { patch: { zones: {
      ...DEFAULT_ZONES, labels: [{ ...zone, translations: { en: 'Kajanaland' }, backgroundColor: '#FFFFEE' }],
      typography: { ...DEFAULT_TYPOGRAPHY, preset: 'custom', regularAssetId: 'zone-font' },
    } } })
    expect(importProjectFromJson(exportProjectToJson(project))).toEqual(project)
    const published = buildPublishedSnapshot(project, 1, undefined, id => `https://example.org/${id}`)
    expect(published.mapSettings.zones?.labels).toEqual(project.mapSettings.zones?.labels)
    expect(published.mapSettings.zones?.typography?.regular?.url).toBe('https://example.org/zone-font')
    expect(published.mapSettings.typography).toBeUndefined()
  })
  it('publishes the lettering picture of a zone as an asset and keeps it out of the text', () => {
    const project = updateMapSettings(setBackground(createEmptyProject(), { assetId: 'map', width: 1000, height: 600 }), { patch: { zones: {
      ...DEFAULT_ZONES, labels: [{ ...zone, imageAssetId: 'lettering', imageHeight: 44 }, { ...zone, id: 'plain' }],
    } } })
    const published = buildPublishedSnapshot(project, 1, undefined, id => `https://example.org/${id}`)
    const [picture, plain] = published.mapSettings.zones!.labels
    expect(picture).toMatchObject({ image: { assetId: 'lettering', url: 'https://example.org/lettering' }, imageHeight: 44 })
    expect(picture).not.toHaveProperty('imageAssetId')
    expect(plain).not.toHaveProperty('image')
    expect(publishedAssetIds(project)).toContain('lettering')
    // Without a resolver (editor preview, visibility checks) the picture is left out.
    expect(publishedZoneSettings(project.mapSettings.zones!).labels[0]).not.toHaveProperty('image')
  })
  it('shows zones and point categories each up to or from their own zoom', () => {
    const settings = ZoneSettingsSchema.parse({ threshold: 1.2, labels: [
      { ...zone, id: 'world' },
      { ...zone, id: 'area', hideAtZoom: 2 },
    ] })
    const [world, area] = settings.labels
    expect([zoneVisibleAt(settings, world!, 1.2), zoneVisibleAt(settings, world!, 1.3)]).toEqual([true, false])
    expect([zoneVisibleAt(settings, area!, 2), zoneVisibleAt(settings, area!, 2.1)]).toEqual([true, false])
    expect(showZones(settings, 1.5)).toBe(true)
    // Without their own zoom, points appear once the shared switch has passed.
    expect([pointsVisibleAt(settings, undefined, 1.2), pointsVisibleAt(settings, undefined, 1.25)]).toEqual([false, true])
    expect([pointsVisibleAt(settings, 1.5, 1.4), pointsVisibleAt(settings, 1.5, 1.5)]).toEqual([false, true])
    expect(pointsVisibleAt({ ...settings, enabled: false }, undefined, 1)).toBe(true)
    expect(pointsVisibleAt({ ...settings, labels: [] }, undefined, 1)).toBe(true)
    expect(zoomBreakpoints(settings, [1.5, undefined, 1.2])).toEqual([1.2, 1.5, 2])
  })
  it('publishes the zoom of a point category only when it is set', () => {
    const withCategory = createCategory(setBackground(createEmptyProject(), { assetId: 'map', width: 1000, height: 600 }), { id: 'animals', name: 'Tiere', type: 'animal', color: '#4F8F64', defaultIconAssetId: null, markerStyle: 'circle', visible: true })
    expect(buildPublishedSnapshot(withCategory, 1).categories[0]).not.toHaveProperty('showAtZoom')
    const zoomed = updateCategory(withCategory, { categoryId: 'animals', patch: { showAtZoom: 1.5 } })
    expect(buildPublishedSnapshot(zoomed, 1).categories[0]?.showAtZoom).toBe(1.5)
  })
  it('keeps zone categories in the admin and hides the zones of a hidden category when publishing', () => {
    const settings = {
      ...DEFAULT_ZONES,
      appearance: zoneAppearance({ labels: [zone] }),
      categories: [{ id: 'worlds', name: 'Themenwelten', visible: false, appearance: { backgroundColor: '#2F7D59' }, hideAtZoom: 1.4 }],
      labels: [{ ...zone, categoryId: 'worlds', appearanceOverride: { fontSize: 30 } }, { ...zone, id: 'free' }],
    }
    expect(effectiveZoneAppearance(settings, settings.labels[0]!)).toMatchObject({ backgroundColor: '#2F7D59', fontSize: 30 })
    expect(showZones({ ...settings, labels: [settings.labels[0]!] }, .5)).toBe(false)
    const project = updateMapSettings(setBackground(createEmptyProject(), { assetId: 'map', width: 1000, height: 600 }), { patch: { zones: settings } })
    expect(importProjectFromJson(exportProjectToJson(project)).mapSettings.zones?.categories?.[0]?.hideAtZoom).toBe(1.4)
    const published = publishedZoneSettings(project.mapSettings.zones!)
    expect(published).not.toHaveProperty('categories')
    expect(published.labels.map((label) => [label.id, label.visible, 'categoryId' in label])).toEqual([['kajanaland', false, false], ['free', true, false]])
    expect(published.labels[0]).toMatchObject({ appearanceOverride: { backgroundColor: '#2F7D59', fontSize: 30 }, hideAtZoom: 1.4 })
    expect(published.labels[1]).not.toHaveProperty('appearanceOverride')
    expect(published.labels[1]).not.toHaveProperty('hideAtZoom')
    expect(publishedZoneSettings(published)).toEqual(published)
    expect(ZoneSettingsSchema.strict().safeParse(buildPublishedSnapshot(project, 1).mapSettings.zones).success).toBe(true)
  })
  it('publishes the outline of lettering pictures from all zones, a category or one zone, and none by default', () => {
    const settings = {
      ...DEFAULT_ZONES,
      appearance: { ...zoneAppearance({ labels: [zone] }), imageOutlineWidth: 1, imageOutlineColor: '#FFFFFF' },
      categories: [{ id: 'worlds', name: 'Themenwelten', visible: true, appearance: { imageOutlineWidth: 2 } }],
      labels: [{ ...zone, categoryId: 'worlds', appearanceOverride: { imageOutlineColor: '#123456' } }, { ...zone, id: 'free' }],
    }
    expect(effectiveZoneAppearance(settings, settings.labels[0]!)).toMatchObject({ imageOutlineWidth: 2, imageOutlineColor: '#123456' })
    expect(effectiveZoneAppearance(settings, settings.labels[1]!)).toMatchObject({ imageOutlineWidth: 1, imageOutlineColor: '#FFFFFF' })
    const project = updateMapSettings(setBackground(createEmptyProject(), { assetId: 'map', width: 1000, height: 600 }), { patch: { zones: settings } })
    const published = buildPublishedSnapshot(project, 1).mapSettings.zones!
    expect(published.appearance).toMatchObject({ imageOutlineWidth: 1 })
    expect(published.labels[0]).toMatchObject({ appearanceOverride: { imageOutlineWidth: 2, imageOutlineColor: '#123456' } })
    expect(ZoneSettingsSchema.strict().safeParse(published).success).toBe(true)
    // Older maps and snapshots have no outline fields: nothing changes for them.
    expect(zoneAppearance({ labels: [zone] })).not.toHaveProperty('imageOutlineWidth')
  })
})
