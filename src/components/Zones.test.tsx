import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import L from 'leaflet'
import { MapCanvas, relativeZoomScale, unconstrainedFitZoom } from './MapCanvas'
import { DEFAULT_MAP_SETTINGS, type MapItem } from '../domain'
import { DEFAULT_ZONES, ZoneSchema } from '../domain/zones'
import { ALL_ZONES_ID, ZoneSidebar, ZoneInspector } from './ZoneEditor'

const sidebarProps = { selection: { zoneIds: [], category: null }, filter: null, adding: false, onPickCategory: vi.fn(), onAddCategory: vi.fn(), onToggleCategory: vi.fn(), onPickZone: vi.fn(), onClearSelection: vi.fn(), onAdd: vi.fn() }
const inspectorProps = { fontUrls: {}, fontNames: {}, onFontUpload: vi.fn(), onChange: vi.fn(), onSelectZones: vi.fn(), onClear: vi.fn(), onDuplicate: vi.fn(), onDeleteZones: vi.fn(), onDeleteCategory: vi.fn(), onChooseImage: vi.fn() }

it('shows the selected content translation on the map, list and inspector and falls back when absent', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  let zone = ZoneSchema.parse({ id: 'zone', title: 'Deutsche Zone', translations: { en: 'English zone' }, position: { x: .5, y: .5 } })
  let settings = { ...DEFAULT_ZONES, labels: [zone] }
  const view = (locale: string) => <>
    <MapCanvas backgroundUrl="/map.png" backgroundWidth={1000} backgroundHeight={600} items={[]} categories={[]} defaultLocale="de" contentLocale={locale} zoneEditMode mapSettings={{ ...DEFAULT_MAP_SETTINGS, zones: settings }}/>
    <ZoneSidebar locale={locale} defaultLocale="de" settings={settings} {...sidebarProps}/>
    <ZoneInspector settings={settings} selection={{ zoneIds: ['zone'], category: null }} locale={locale} defaultLocale="de" {...inspectorProps}/>
  </>
  const ui = render(view('en'))
  await waitFor(() => expect(ui.container.querySelector('.map-zone-label')).toHaveTextContent('English zone'))
  expect(ui.container.querySelector('.zone-sidebar .item-list')).toHaveTextContent('English zone')
  expect(ui.getByRole('heading', { name: 'English zone' })).toBeInTheDocument()
  zone = { ...zone, translations: { en: 'Updated English name' } }
  settings = { ...settings, labels: [zone] }
  ui.rerender(view('en'))
  expect(ui.container.querySelector('.map-zone-label')).toHaveTextContent('Updated English name')
  for (const locale of ['de', 'fr']) {
    ui.rerender(view(locale))
    expect(ui.container.querySelector('.map-zone-label')).toHaveTextContent('Deutsche Zone')
    expect(ui.container.querySelector('.zone-sidebar .item-list')).toHaveTextContent('Deutsche Zone')
    expect(ui.getByRole('heading', { name: 'Deutsche Zone' })).toBeInTheDocument()
  }
})

it('updates the visitor zoom threshold under all zones', () => {
  const change = vi.fn()
  const ui = render(<ZoneInspector settings={DEFAULT_ZONES} selection={{ zoneIds: [], category: ALL_ZONES_ID }} locale="de" defaultLocale="de" {...inspectorProps} onChange={change}/>)
  fireEvent.change(ui.getByRole('slider', { name: 'Umschaltpunkt' }), { target: { value: '150' } })
  expect(change).toHaveBeenLastCalledWith({ ...DEFAULT_ZONES, threshold: 1.5 })
  fireEvent.change(ui.getByRole('slider', { name: 'Schriftgröße' }), { target: { value: '32' } })
  expect(change.mock.lastCall?.[0].appearance.fontSize).toBe(32)
  // All zones together unless overlapping names should wait for more zoom.
  const overlapping = ui.getByRole('checkbox', { name: 'Überlappende Namen ausblenden' })
  expect(overlapping).not.toBeChecked()
  fireEvent.click(overlapping)
  expect(change).toHaveBeenLastCalledWith({ ...DEFAULT_ZONES, hideOverlapping: true })
})

it('switches the lettering outline on with a visible width and then offers width and colour', () => {
  const change = vi.fn()
  const view = (settings: typeof DEFAULT_ZONES) => <ZoneInspector settings={settings} selection={{ zoneIds: [], category: ALL_ZONES_ID }} locale="de" defaultLocale="de" {...inspectorProps} onChange={change}/>
  const ui = render(view(DEFAULT_ZONES))
  const outline = ui.getByRole('checkbox', { name: 'Bildkontur' })
  expect(outline).not.toBeChecked()
  expect(ui.queryByRole('slider', { name: 'Stärke der Bildkontur' })).toBeNull()
  fireEvent.click(outline)
  const switchedOn = change.mock.lastCall?.[0]
  expect(switchedOn.appearance.imageOutlineWidth).toBe(2)
  ui.rerender(view(switchedOn))
  expect(ui.getByRole('checkbox', { name: 'Bildkontur' })).toBeChecked()
  fireEvent.change(ui.getByRole('slider', { name: 'Stärke der Bildkontur' }), { target: { value: '4' } })
  expect(change.mock.lastCall?.[0].appearance.imageOutlineWidth).toBe(4)
  fireEvent.input(ui.getByLabelText('Farbe der Bildkontur'), { target: { value: '#123456' } })
  expect(change.mock.lastCall?.[0].appearance.imageOutlineColor).toBe('#123456')
  fireEvent.click(ui.getByRole('checkbox', { name: 'Bildkontur' }))
  expect(change.mock.lastCall?.[0].appearance.imageOutlineWidth).toBe(0)
})

it('styles zones per category in the editor and selects all zones of a category', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  const africa = { ...ZoneSchema.parse({ id: 'africa', title: 'Afrika', position: { x: .3, y: .4 } }), categoryId: 'worlds' }
  const parking = ZoneSchema.parse({ id: 'parking', title: 'Parkplatz', position: { x: .7, y: .8 } })
  const settings = { ...DEFAULT_ZONES, categories: [{ id: 'worlds', name: 'Themenwelten', visible: true, appearance: { backgroundColor: '#2f7d59' } }], labels: [africa, parking] }
  const ui = render(<MapCanvas backgroundUrl="/map.png" backgroundWidth={1000} backgroundHeight={600} items={[]} categories={[]} zoneEditMode mapSettings={{ ...DEFAULT_MAP_SETTINGS, zones: settings }}/>)
  await waitFor(() => expect(ui.container.querySelectorAll('.map-zone-label')).toHaveLength(2))
  const [africaLabel, parkingLabel] = [...ui.container.querySelectorAll<HTMLElement>('.map-zone-label')]
  expect(africaLabel!.style.backgroundColor).toBe('rgb(47, 125, 89)')
  expect(parkingLabel!.style.backgroundColor).not.toBe('rgb(47, 125, 89)')
  cleanup()

  const selectZones = vi.fn()
  const inspector = render(<ZoneInspector settings={settings} selection={{ zoneIds: [], category: 'worlds' }} locale="de" defaultLocale="de" {...inspectorProps} onSelectZones={selectZones}/>)
  expect(inspector.getByRole('heading', { name: 'Themenwelten' })).toBeInTheDocument()
  fireEvent.click(inspector.getByRole('button', { name: '1 Zone auswählen' }))
  expect(selectZones).toHaveBeenCalledWith(['africa'])
})

it('adds zones with Shift and edits several zones at once', () => {
  const zones = ['a', 'b'].map((id) => ZoneSchema.parse({ id, title: `Zone ${id}`, position: { x: .5, y: .5 } }))
  const settings = { ...DEFAULT_ZONES, categories: [{ id: 'worlds', name: 'Themenwelten', visible: true }], labels: zones }
  const pick = vi.fn()
  const sidebar = render(<ZoneSidebar settings={settings} {...sidebarProps} selection={{ zoneIds: ['a'], category: null }} onPickZone={pick}/>)
  fireEvent.click(sidebar.getByRole('button', { name: 'Zone b Ohne Kategorie' }), { shiftKey: true })
  expect(pick).toHaveBeenCalledWith('b', true)
  cleanup()

  const change = vi.fn()
  const inspector = render(<ZoneInspector settings={settings} selection={{ zoneIds: ['a', 'b'], category: null }} locale="de" defaultLocale="de" {...inspectorProps} onChange={change}/>)
  expect(inspector.getByRole('heading', { name: '2 Zonen ausgewählt' })).toBeInTheDocument()
  fireEvent.change(inspector.getByRole('combobox', { name: 'Zonenkategorie' }), { target: { value: 'worlds' } })
  expect(change.mock.lastCall?.[0].labels.map((zone: { categoryId?: string }) => zone.categoryId)).toEqual(['worlds', 'worlds'])
  fireEvent.click(inspector.getByRole('button', { name: 'Ausgeblendet' }))
  expect(change.mock.lastCall?.[0].labels.every((zone: { visible: boolean }) => !zone.visible)).toBe(true)
})

afterEach(() => { cleanup(); vi.restoreAllMocks() })
it.each([1, 4])('focuses a tapped visitor zone and reveals icons with threshold %s', async threshold => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  const fly = vi.spyOn(L.Map.prototype, 'flyTo')
  const select = vi.fn()
  const zone = ZoneSchema.parse({ id: 'zone', title: 'Wald', position: { x: .6, y: .4 } })
  const item: MapItem = { id: 'animal', categoryId: 'animals', type: 'animal', title: 'Löwe', subtitle: '', description: '', facts: [], visible: true, position: zone.position, createdAt: '2026-09-12T00:00:00.000Z', updatedAt: '2026-09-12T00:00:00.000Z' }
  const ui = render(<MapCanvas backgroundUrl="/map.png" backgroundWidth={1000} backgroundHeight={600} items={[item]} categories={[]} zoneEditMode onSelectZone={select} mapSettings={{ ...DEFAULT_MAP_SETTINGS, maxZoomScale: 4, zones: { ...DEFAULT_ZONES, threshold, labels: [zone] } }}/>)
  fireEvent.click(ui.getByRole('button', { name: 'Handy-Vorschau anzeigen' }))
  await waitFor(() => expect(ui.container.querySelector('.map-zone-label')).not.toBeNull())
  fireEvent.click(ui.container.querySelector('.map-zone-label')!)
  expect(fly).toHaveBeenCalledTimes(1)
  expect(select).not.toHaveBeenCalled()
  const map = fly.mock.instances[0]
  await waitFor(() => expect(ui.container.querySelector('.map-zone-label')).toBeNull(), { timeout: 2000 })
  expect(ui.container.querySelectorAll('.map-canvas__marker')).toHaveLength(1)
  expect(relativeZoomScale(map.getZoom(), unconstrainedFitZoom(map, L.latLngBounds([0, 0], [600, 1000]), [14, 14]))).toBeGreaterThan(threshold)
  expect(map.getCenter().lng).toBeCloseTo(600, 0)
  expect(map.getCenter().lat).toBeCloseTo(360, 0)
})
it('uses the selected editor layer at every zoom and automatic switching only in phone preview', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  const zoomSpy = vi.spyOn(L.Map.prototype, 'zoomOut')
  const zone = ZoneSchema.parse({ id: 'zone', title: '<Kajanaland>', position: { x: .5, y: .5 } })
  const item: MapItem = { id: 'animal', categoryId: 'animals', type: 'animal', title: 'Löwe', subtitle: '', description: '', facts: [], visible: true, position: { x: .5, y: .5 }, createdAt: '2026-09-12T00:00:00.000Z', updatedAt: '2026-09-12T00:00:00.000Z' }
  const props = { backgroundUrl: '/map.png', backgroundWidth: 1000, backgroundHeight: 600, items: [item], categories: [], getItemIconUrl: () => '/lion.png', mapSettings: { ...DEFAULT_MAP_SETTINGS, zones: { ...DEFAULT_ZONES, enabled: false, labels: [zone] } } }
  const select = vi.fn()
  const { container, rerender } = render(<MapCanvas {...props} zoneEditMode onSelectZone={select}/>)
  await waitFor(() => expect(container.querySelector('.map-zone-label')).not.toBeNull())
  const label = container.querySelector('.map-zone-label')!
  expect(label).toHaveTextContent('<Kajanaland>')
  expect(label.querySelector('kajanaland')).toBeNull()
  expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(1)
  fireEvent.click(label)
  expect(select).toHaveBeenCalledWith('zone', { additive: false })
  rerender(<MapCanvas {...props} zoneEditMode={false}/>)
  expect(container.querySelector('.map-zone-label')).toBeNull()
  expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(1)
  rerender(<MapCanvas {...props} mapSettings={{ ...props.mapSettings, zones: { ...props.mapSettings.zones, enabled: true, threshold: 1 } }}/>)
  expect(container.querySelector('.map-zone-label')).toBeNull()
  expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(1)
  fireEvent.click(container.querySelector('[aria-label="Verkleinern"]')!)
  const editorMap = zoomSpy.mock.instances[0]
  act(() => { editorMap.setZoom(editorMap.getMinZoom(), { animate: false }) })
  expect(container.querySelector('.map-zone-label')).toBeNull()
  rerender(<MapCanvas {...props} zoneEditMode mapSettings={{ ...props.mapSettings, zones: { ...props.mapSettings.zones, enabled: true, threshold: 1 } }}/>)
  act(() => { editorMap.setZoom(editorMap.getMaxZoom(), { animate: false }) })
  expect(container.querySelector('.map-zone-label')).not.toBeNull()
  expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(1)
  act(() => { editorMap.setZoom(editorMap.getMinZoom(), { animate: false }) })
  fireEvent.click(container.querySelector('[aria-label="Handy-Vorschau anzeigen"]')!)
  await waitFor(() => expect(container.querySelector('.map-zone-label')).not.toBeNull())
  for (let step = 0; step < 4; step++) fireEvent.click(container.querySelector('[aria-label="Vergrößern"]')!)
  await waitFor(() => expect(container.querySelector('.map-zone-label')).toBeNull())
  expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(1)
  for (let step = 0; step < 6; step++) fireEvent.click(container.querySelector('[aria-label="Verkleinern"]')!)
  // jsdom disables 3D transforms, so Leaflet rounds half-step zooms to whole steps.
  const map = zoomSpy.mock.instances[0]
  act(() => { map.setZoom(map.getMinZoom(), { animate: false }) })
  await waitFor(() => expect(container.querySelector('.map-zone-label')).not.toBeNull())
  expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(1)
  fireEvent.click(container.querySelector('[aria-label="Desktopansicht anzeigen"]')!)
  expect(container.querySelector('.map-zone-label')).not.toBeNull()
})




it('shows a zone as the zoo lettering picture and lets the inspector choose, size and remove it', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  const zone = { ...ZoneSchema.parse({ id: 'zone', title: 'Takamanda', position: { x: .5, y: .5 } }), imageAssetId: 'lettering', imageHeight: 40 }
  const settings = { ...DEFAULT_ZONES, labels: [zone] }
  const urls = { lettering: 'blob:lettering' }
  const ui = render(<MapCanvas backgroundUrl="/map.png" backgroundWidth={1000} backgroundHeight={600} items={[]} categories={[]} defaultLocale="de" zoneEditMode fontAssetUrls={urls} mapSettings={{ ...DEFAULT_MAP_SETTINGS, zones: settings }}/>)
  await waitFor(() => expect(ui.container.querySelector('.map-zone-label--image img')).toHaveAttribute('src', 'blob:lettering'))
  const picture = ui.container.querySelector<HTMLImageElement>('.map-zone-label--image img')!
  expect(picture).toHaveAttribute('alt', 'Takamanda')
  expect(picture.style.height).toBe('40px')
  ui.unmount()

  const change = vi.fn()
  const choose = vi.fn()
  const inspector = render(<ZoneInspector settings={settings} selection={{ zoneIds: ['zone'], category: null }} locale="de" defaultLocale="de" {...inspectorProps} fontUrls={urls} onChange={change} onChooseImage={choose}/>)
  expect(inspector.getByRole('img', { name: 'Schriftzug Takamanda' })).toHaveAttribute('src', 'blob:lettering')
  fireEvent.click(inspector.getByRole('button', { name: 'Bild ändern' }))
  expect(choose).toHaveBeenCalledWith(['zone'])
  fireEvent.change(inspector.getByRole('slider', { name: 'Bildhöhe' }), { target: { value: '56' } })
  expect(change.mock.lastCall?.[0].labels[0].imageHeight).toBe(56)
  fireEvent.click(inspector.getByRole('button', { name: 'Text verwenden' }))
  expect(change.mock.lastCall?.[0].labels[0]).not.toHaveProperty('imageAssetId')
})