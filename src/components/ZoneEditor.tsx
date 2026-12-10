import { Copy, Eye, EyeOff, ImageIcon, Layers, MapPin, Plus, Trash2, Type, X } from 'lucide-react'
import {
  DEFAULT_ZONE_IMAGE_HEIGHT,
  DEFAULT_ZONE_IMAGE_OUTLINE_COLOR,
  effectiveZoneAppearance,
  zoneAppearance,
  zoneCategory,
  zoneShown,
  zoneTitle,
  type Zone,
  type ZoneAppearanceOverride,
  type ZoneCategory,
  type ZoneSettings,
} from '../domain/zones'
import { FontSettings } from './FontSettings'
import { useMapFont } from './useMapFont'
import type { ZoneImageOutline } from './zone-label'

/** Inspector target of the zone layer: all zones (shared settings) or one zone category. */
export const ALL_ZONES_ID = '__all-zones__'

export interface ZoneSelection {
  zoneIds: string[]
  /** ALL_ZONES_ID, a zone category id or null. */
  category: string | null
}

const OVERRIDE_COLORS = [['backgroundColor', 'Hintergrundfarbe'], ['textColor', 'Textfarbe'], ['borderColor', 'Konturfarbe']] as const

function categoryZones(settings: ZoneSettings, categoryId: string) {
  return categoryId === ALL_ZONES_ID ? settings.labels : settings.labels.filter((zone) => zone.categoryId === categoryId)
}

export function ZoneSidebar({ settings, selection, filter, locale = 'de', defaultLocale = 'de', adding, onPickCategory, onAddCategory, onToggleCategory, onPickZone, onClearSelection, onAdd }: {
  settings: ZoneSettings
  selection: ZoneSelection
  /** Zone category whose zones the list shows; null for all zones. */
  filter: string | null
  locale?: string
  defaultLocale?: string
  adding: boolean
  onPickCategory: (id: string) => void
  onAddCategory: () => void
  onToggleCategory: (id: string) => void
  onPickZone: (id: string, additive: boolean) => void
  onClearSelection: () => void
  onAdd: () => void
}) {
  const categories = settings.categories ?? []
  const zones = filter && filter !== ALL_ZONES_ID ? categoryZones(settings, filter) : settings.labels
  const multiple = selection.zoneIds.length > 1
  const filterName = filter && filter !== ALL_ZONES_ID ? categories.find((category) => category.id === filter)?.name : null
  const rows: Array<{ id: string; name: string; visible: boolean; swatch: string }> = [
    { id: ALL_ZONES_ID, name: 'Alle Zonen', visible: settings.enabled, swatch: zoneAppearance(settings).backgroundColor },
    ...categories.map((category) => ({ id: category.id, name: category.name, visible: category.visible, swatch: category.appearance?.backgroundColor ?? zoneAppearance(settings).backgroundColor })),
  ]
  return <aside className="sidebar left-sidebar zone-sidebar" aria-label="Zonen">
    <div className="panel-section categories-section">
      <div className="section-title"><span>Zonenkategorien</span><button className="section-add-button" onClick={onAddCategory} title="Zonenkategorie hinzufügen" aria-label="Zonenkategorie hinzufügen"><Plus size={15}/></button></div>
      <div className="category-list">
        {rows.map((row) => {
          const count = categoryZones(settings, row.id).length
          const active = selection.category === row.id || (!selection.category && filter === row.id && row.id !== ALL_ZONES_ID)
          const label = row.id === ALL_ZONES_ID ? (row.visible ? 'Zonen für Besucher ausschalten' : 'Zonen für Besucher einschalten') : `${row.visible ? 'Ausblenden' : 'Einblenden'}: ${row.name}`
          return <div key={row.id} className={`category-row ${active ? 'selected' : ''}`}>
            <button className="category-select" onClick={() => onPickCategory(row.id)} title={row.id === ALL_ZONES_ID ? 'Gemeinsame Darstellung und Zoom aller Zonen' : 'Darstellung dieser Zonenkategorie bearbeiten'}>
              <span className="category-icon zone-swatch" style={{ background: row.swatch }}>{row.id === ALL_ZONES_ID ? <Layers size={14}/> : null}</span>
              <span className="category-name">{row.name}</span>
              <span className="count-badge">{count}</span>
            </button>
            <button className="visibility-button" onClick={() => onToggleCategory(row.id)} title={label} aria-label={label}>{row.visible ? <Eye size={14}/> : <EyeOff size={14}/>}</button>
          </div>
        })}
      </div>
    </div>
    <div className="section-title list-title"><span>{filterName ? `Zonen · ${filterName}` : 'Alle Zonen'}</span><small>{selection.zoneIds.length > 1 ? `${selection.zoneIds.length} ausgewählt` : `${zones.length} ${zones.length === 1 ? 'Zone' : 'Zonen'}`}</small></div>
    <div className="panel-section items-section">
      <div className="item-list">
        {zones.map((zone) => {
          const category = zoneCategory(settings, zone)
          const shown = zoneShown(settings, zone)
          return <div key={zone.id} className={`item-row ${selection.zoneIds.includes(zone.id) ? 'selected' : ''} ${shown ? '' : 'muted'}`}>
            <button className="item-select" onClick={(event) => onPickZone(zone.id, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <span className="item-dot zone-dot" style={{ background: effectiveZoneAppearance(settings, zone).backgroundColor }}/>
              <span className="item-copy"><strong>{zoneTitle(zone, locale, defaultLocale)}</strong><small>{category?.name ?? 'Ohne Kategorie'}{zone.appearanceOverride && Object.keys(zone.appearanceOverride).length ? ' · eigene Darstellung' : ''}</small></span>
              {!shown && <EyeOff size={13}/>}
            </button>
          </div>
        })}
        {zones.length === 0 && <div className="compact-empty"><MapPin size={20}/><p>Noch keine Zonen</p><small>„Zone hinzufügen“ wählen und auf die Karte klicken</small></div>}
      </div>
    </div>
    {multiple
      ? <div className="selection-bar" role="status"><strong>{selection.zoneIds.length} Zonen ausgewählt</strong><button className="button" onClick={onClearSelection}>Aufheben</button></div>
      : <button className={`add-point-button ${adding ? 'active' : ''}`} onClick={onAdd}><Plus size={17}/>{adding ? 'Auf die Karte klicken' : 'Zone hinzufügen'}{adding && <kbd>Esc</kbd>}</button>}
  </aside>
}

/** Colors and font size that override the next level; empty values come from it. */
function OverrideFields({ base, values, mixed, onChange, onReset, resetLabel }: {
  base: ReturnType<typeof zoneAppearance>
  values: ZoneAppearanceOverride
  mixed?: ReadonlySet<keyof ZoneAppearanceOverride>
  onChange: (patch: ZoneAppearanceOverride) => void
  onReset: () => void
  resetLabel: string
}) {
  const value = { ...base, ...values }
  const hasOverride = Object.keys(values).length > 0
  return <>
    {OVERRIDE_COLORS.map(([key, label]) => <label className="zone-color" key={key}>
      <span>{label}{mixed?.has(key) ? ' · Gemischt' : values[key] ? '' : ' · übernommen'}</span>
      <input type="color" value={value[key]} onChange={(event) => onChange({ [key]: event.target.value })}/>
    </label>)}
    <label className="field zone-slider"><span>Schriftgröße{mixed?.has('fontSize') ? ' · Gemischt' : ''}<strong>{value.fontSize}px</strong></span><input aria-label="Schriftgröße" type="range" min={10} max={72} step={1} value={value.fontSize} onChange={(event) => onChange({ fontSize: Number(event.target.value) })}/></label>
    <ImageOutlineFields value={value} mixed={mixed} inherited={(key) => values[key] === undefined} onChange={onChange}/>
    {hasOverride && <button className="button ghost" onClick={onReset}>{resetLabel}</button>}
  </>
}

/** Width a newly switched-on lettering outline starts with. */
const DEFAULT_ZONE_IMAGE_OUTLINE_WIDTH = 2

/** Outline along the shape of a lettering picture; text signs keep their border settings. */
function ImageOutlineFields({ value, mixed, inherited, onChange }: {
  value: ZoneImageOutline
  mixed?: ReadonlySet<string>
  /** Whether the value comes from the next level (shown as "übernommen"). */
  inherited?: (key: 'imageOutlineWidth' | 'imageOutlineColor') => boolean
  onChange: (patch: ZoneImageOutline) => void
}) {
  const width = value.imageOutlineWidth ?? 0
  const note = (key: 'imageOutlineWidth' | 'imageOutlineColor') => mixed?.has(key) ? ' · Gemischt' : inherited?.(key) ? ' · übernommen' : ''
  return <div className="zone-outline-fields">
    <label className="switch-row"><span>Bildkontur{note('imageOutlineWidth')}</span>
      <input type="checkbox" checked={width > 0} onChange={(event) => onChange({ imageOutlineWidth: event.target.checked ? DEFAULT_ZONE_IMAGE_OUTLINE_WIDTH : 0 })}/><i/>
    </label>
    {width > 0 && <>
      <label className="field zone-slider"><span>Stärke der Bildkontur<strong>{width}px</strong></span>
        <input aria-label="Stärke der Bildkontur" type="range" min={0.5} max={6} step={0.5} value={width} onChange={(event) => onChange({ imageOutlineWidth: Number(event.target.value) })}/>
      </label>
      <label className="zone-color"><span>Farbe der Bildkontur{note('imageOutlineColor')}</span>
        <input type="color" aria-label="Farbe der Bildkontur" value={value.imageOutlineColor ?? DEFAULT_ZONE_IMAGE_OUTLINE_COLOR} onChange={(event) => onChange({ imageOutlineColor: event.target.value })}/>
      </label>
    </>}
    <p className="zone-help">Nur für Schriftzüge als Bild: Kontur entlang der Form des Bildes (Buchstaben, Plaketten, Logos). Weiß auf weißen Plaketten fällt kaum auf: für eine sichtbare Kontur eine dunkle Farbe wählen. Textschilder nutzen Konturfarbe und Konturstärke.</p>
  </div>
}

const sharedSliders = [
  ['fontSize', 'Schriftgröße', 10, 72, 1, 'px'], ['fontWeight', 'Schriftstärke', 100, 900, 100, ''],
  ['maxWidth', 'Maximale Schildbreite', 80, 500, 5, 'px'], ['borderWidth', 'Konturstärke', 0, 8, 0.5, 'px'],
  ['borderRadius', 'Eckenradius', 0, 32, 1, 'px'], ['paddingX', 'Innenabstand horizontal', 2, 40, 1, 'px'], ['paddingY', 'Innenabstand vertikal', 2, 30, 1, 'px'],
] as const

interface ZoneInspectorProps {
  settings: ZoneSettings
  selection: ZoneSelection
  locale: string
  defaultLocale: string
  maxZoomScale?: number
  fontUrls: Record<string, string>
  fontNames: Record<string, string>
  onFontUpload: (file: File) => Promise<string>
  /** Every change replaces the zone settings as one undo step. */
  onChange: (settings: ZoneSettings) => void
  onSelectZones: (ids: string[]) => void
  onClear: () => void
  onDuplicate: (id: string) => void
  onDeleteZones: (ids: string[]) => void
  onDeleteCategory: (id: string) => void
  /** Opens the media manager to pick the lettering picture for these zones. */
  onChooseImage: (zoneIds: string[]) => void
}

/** Lettering picture instead of the text sign: choose, remove, height on screen. */
function ZoneImageFields({ zones, imageUrls, onChoose, onUpdate }: {
  zones: Zone[]
  imageUrls: Record<string, string>
  onChoose: () => void
  onUpdate: (update: (zone: Zone) => Zone) => void
}) {
  const withImage = zones.filter((zone) => zone.imageAssetId)
  const single = zones.length === 1 ? zones[0]! : null
  const preview = single?.imageAssetId ? imageUrls[single.imageAssetId] : undefined
  const heights = new Set(withImage.map((zone) => zone.imageHeight ?? DEFAULT_ZONE_IMAGE_HEIGHT))
  const [height = DEFAULT_ZONE_IMAGE_HEIGHT] = heights
  return <section className="inspector-section zone-inspector-section">
    <h3>Schriftzug als Bild</h3>
    <p className="zone-help">Eigener Schriftzug des Zoos (z. B. aus dem Lageplan) statt des Textschilds. Der Zonenname bleibt für Suche und Vorlesefunktion.</p>
    {preview && <img className="zone-image-preview" src={preview} alt={`Schriftzug ${single!.title}`}/>}
    {!single && withImage.length > 0 && withImage.length < zones.length && <small className="bulk-hint">Gemischt: {withImage.length} von {zones.length} Zonen mit Bild</small>}
    <div className="zone-image-actions">
      <button type="button" className="button ghost" onClick={onChoose}><ImageIcon size={15}/>{withImage.length ? 'Bild ändern' : 'Bild wählen'}</button>
      {withImage.length > 0 && <button type="button" className="button ghost" onClick={() => onUpdate(({ imageAssetId: _image, ...zone }) => { void _image; return zone })}><Type size={15}/>Text verwenden</button>}
    </div>
    {withImage.length > 0 && <label className="field zone-slider"><span>Bildhöhe{heights.size > 1 ? ' · Gemischt' : ''}<strong>{height}px</strong></span>
      <input aria-label="Bildhöhe" type="range" min={12} max={160} step={1} value={height} onChange={(event) => onUpdate((zone) => zone.imageAssetId ? { ...zone, imageHeight: Number(event.target.value) } : zone)}/>
    </label>}
  </section>
}

export function ZoneInspector(props: ZoneInspectorProps) {
  const { settings, selection, onChange, onClear } = props
  const updateZones = (ids: readonly string[], update: (zone: Zone) => Zone) => onChange({ ...settings, labels: settings.labels.map((zone) => ids.includes(zone.id) ? update(zone) : zone) })
  const categories = settings.categories ?? []

  if (selection.category === ALL_ZONES_ID) return <AllZonesInspector {...props}/>
  const category = categories.find((entry) => entry.id === selection.category)
  if (category) return <ZoneCategoryInspector {...props} category={category}/>

  const zones = settings.labels.filter((zone) => selection.zoneIds.includes(zone.id))
  if (zones.length === 0) return <aside className="sidebar zone-inspector" aria-label="Zoneninspektor">
    <div className="zone-inspector-empty">
      <div className="zone-inspector-empty__icon"><MapPin size={26} strokeWidth={1.6} aria-hidden="true"/></div>
      <h3>Keine Zone ausgewählt</h3>
      <p>Zone in der Liste oder auf der Karte anklicken. Shift + Klick wählt mehrere Zonen. Eine Zonenkategorie anklicken, um Darstellung und Zoom aller ihrer Zonen festzulegen.</p>
    </div>
  </aside>

  const ids = zones.map((zone) => zone.id)
  const single = zones.length === 1 ? zones[0]! : null
  const categoryIds = new Set(zones.map((zone) => zone.categoryId ?? ''))
  const visibleValues = new Set(zones.map((zone) => zone.visible))
  const base = zoneAppearance(settings)
  const categoryBase = single ? { ...base, ...zoneCategory(settings, single)?.appearance } : base
  const overrideKeys = ['backgroundColor', 'textColor', 'borderColor', 'fontSize', 'imageOutlineWidth', 'imageOutlineColor'] as const
  const mixed = new Set(overrideKeys.filter((key) => new Set(zones.map((zone) => effectiveZoneAppearance(settings, zone)[key])).size > 1))
  const sharedOverride = Object.fromEntries(overrideKeys.flatMap((key) => {
    const values = new Set(zones.map((zone) => zone.appearanceOverride?.[key]))
    const [first] = values
    return values.size === 1 && first !== undefined ? [[key, first]] : []
  })) as ZoneAppearanceOverride
  const setOverride = (patch: ZoneAppearanceOverride) => updateZones(ids, (zone) => ({ ...zone, appearanceOverride: { ...zone.appearanceOverride, ...patch } }))
  const resetOverride = () => updateZones(ids, ({ appearanceOverride: _override, ...zone }) => { void _override; return zone })
  const setCategory = (value: string) => updateZones(ids, ({ categoryId: _old, ...zone }) => { void _old; return value ? { ...zone, categoryId: value } : zone })

  return <aside className="sidebar inspector zone-inspector" aria-label="Zoneninspektor">
    <div className="inspector-titlebar">
      <div><span className="eyebrow">{single ? 'Zone' : 'Mehrfachauswahl'}</span><h2>{single ? zoneTitle(single, props.locale, props.defaultLocale) : `${zones.length} Zonen ausgewählt`}</h2></div>
      <button className="icon-button" title="Auswahl aufheben" aria-label="Auswahl aufheben" onClick={onClear}><X size={17}/></button>
    </div>
    <div className="inspector-scroll">
      <section className="inspector-section zone-inspector-section">
        {single && <label className="field"><span>Zonenname · {props.locale.toUpperCase()}</span><input maxLength={160} value={props.locale === props.defaultLocale ? single.title : single.translations[props.locale] ?? ''} placeholder={single.title} onChange={(event) => updateZones(ids, (zone) => props.locale === props.defaultLocale ? { ...zone, title: event.target.value } : { ...zone, translations: { ...zone.translations, [props.locale]: event.target.value } })}/></label>}
        <label className="field"><span>Zonenkategorie</span>
          <select value={categoryIds.size === 1 ? [...categoryIds][0] : '__mixed__'} onChange={(event) => event.target.value !== '__mixed__' && setCategory(event.target.value)}>
            {categoryIds.size > 1 && <option value="__mixed__">Gemischt</option>}
            <option value="">Ohne Kategorie</option>
            {categories.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <div className="field"><span>Für Besucher</span>
          <div className="segmented" role="group" aria-label="Für Besucher">
            <button type="button" className={visibleValues.size === 1 && visibleValues.has(true) ? 'active' : ''} onClick={() => updateZones(ids, (zone) => ({ ...zone, visible: true }))}>Sichtbar</button>
            <button type="button" className={visibleValues.size === 1 && visibleValues.has(false) ? 'active' : ''} onClick={() => updateZones(ids, (zone) => ({ ...zone, visible: false }))}>Ausgeblendet</button>
          </div>
          {visibleValues.size > 1 && <small className="bulk-hint">Gemischt: einige sichtbar, einige ausgeblendet</small>}
        </div>
        {single && <p className="zone-help">Position durch Ziehen auf der Karte ändern.</p>}
      </section>
      <ZoneImageFields zones={zones} imageUrls={props.fontUrls} onChoose={() => props.onChooseImage(ids)} onUpdate={(update) => updateZones(ids, update)}/>
      <section className="inspector-section zone-inspector-section">
        <h3>{single ? 'Abweichende Darstellung' : 'Darstellung'}</h3>
        <OverrideFields base={categoryBase} values={single ? single.appearanceOverride ?? {} : sharedOverride} mixed={single ? undefined : mixed} onChange={setOverride} onReset={resetOverride} resetLabel={single ? 'Auf Kategorie zurücksetzen' : 'Alle auf Kategorie zurücksetzen'}/>
      </section>
    </div>
    <div className="inspector-actions">
      {single && <button className="button ghost" onClick={() => props.onDuplicate(single.id)}><Copy size={15}/>Duplizieren</button>}
      <button className="button danger-ghost" onClick={() => props.onDeleteZones(ids)}><Trash2 size={15}/>{single ? 'Löschen' : `${zones.length} löschen`}</button>
    </div>
  </aside>
}

function ZoneCategoryInspector({ settings, category, onChange, onClear, onSelectZones, onDeleteCategory }: ZoneInspectorProps & { category: ZoneCategory }) {
  const zones = categoryZones(settings, category.id)
  const updateCategory = (patch: Partial<ZoneCategory>) => onChange({ ...settings, categories: (settings.categories ?? []).map((entry) => entry.id === category.id ? { ...entry, ...patch } : entry) })
  const hideAt = Math.round((category.hideAtZoom ?? settings.threshold) * 100)
  return <aside className="sidebar inspector zone-inspector" aria-label="Zonenkategorie">
    <div className="inspector-titlebar">
      <div><span className="eyebrow">Zonenkategorie</span><h2>{category.name}</h2></div>
      <button className="icon-button" title="Schließen" aria-label="Schließen" onClick={onClear}><X size={17}/></button>
    </div>
    <div className="inspector-scroll">
      <section className="inspector-section zone-inspector-section">
        <p className="zone-help">Gilt für {zones.length === 1 ? 'eine Zone' : `alle ${zones.length} Zonen`} dieser Kategorie.</p>
        <label className="field"><span>Name</span><input maxLength={80} value={category.name} onChange={(event) => event.target.value.trim() && updateCategory({ name: event.target.value })}/></label>
        <label className="switch-row"><span>Für Besucher sichtbar</span><input type="checkbox" checked={category.visible} onChange={(event) => updateCategory({ visible: event.target.checked })}/><i/></label>
        <div className="zone-zoom-box">
          <label className="field zone-slider"><span>Ausblenden ab Zoom<strong>{hideAt} %</strong></span><input aria-label="Ausblenden ab Zoom" type="range" min={100} max={400} step={5} value={hideAt} onChange={(event) => updateCategory({ hideAtZoom: Number(event.target.value) / 100 })}/></label>
          <p>Bis zu dieser Zoomstufe sehen Besucher die Zonen dieser Kategorie. Ohne eigene Stufe gilt der Umschaltpunkt unter „Alle Zonen“. Wann Punkte erscheinen, legt jede Punktkategorie fest.</p>
          {category.hideAtZoom !== undefined && <button className="button ghost" onClick={() => updateCategory({ hideAtZoom: undefined })}>Gemeinsamen Umschaltpunkt verwenden</button>}
        </div>
      </section>
      <section className="inspector-section zone-inspector-section">
        <h3>Darstellung</h3>
        <OverrideFields base={zoneAppearance(settings)} values={category.appearance ?? {}} onChange={(patch) => updateCategory({ appearance: { ...category.appearance, ...patch } })} onReset={() => updateCategory({ appearance: undefined })} resetLabel="Auf „Alle Zonen“ zurücksetzen"/>
      </section>
    </div>
    <div className="inspector-actions">
      {zones.length > 0 && <button className="button ghost" onClick={() => onSelectZones(zones.map((zone) => zone.id))}>{zones.length === 1 ? '1 Zone auswählen' : `Alle ${zones.length} Zonen auswählen`}</button>}
      <button className="button danger-ghost" onClick={() => onDeleteCategory(category.id)}><Trash2 size={15}/>Kategorie löschen</button>
    </div>
  </aside>
}

function AllZonesInspector({ settings, maxZoomScale = 4, fontUrls, fontNames, onFontUpload, onChange, onClear, onSelectZones }: ZoneInspectorProps) {
  const family = useMapFont(settings.typography, fontUrls)
  const appearance = zoneAppearance(settings)
  return <aside className="sidebar inspector zone-inspector" aria-label="Alle Zonen">
    <div className="inspector-titlebar">
      <div><span className="eyebrow">Alle Zonen</span><h2>Gemeinsame Darstellung</h2></div>
      <button className="icon-button" title="Schließen" aria-label="Schließen" onClick={onClear}><X size={17}/></button>
    </div>
    <div className="inspector-scroll">
      <section className="inspector-section zone-inspector-section" aria-label="Zonen und Zoom">
        <h3>Zonen &amp; Zoom</h3>
        <label className="switch-row"><span>Automatisch nach Zoom wechseln</span><input type="checkbox" checked={settings.enabled} onChange={(event) => onChange({ ...settings, enabled: event.target.checked })}/><i/></label>
        <label className="field zone-slider"><span>Umschaltpunkt<strong>{Math.round(settings.threshold * 100)} %</strong></span><input aria-label="Umschaltpunkt" type="range" min={10} max={400} step={5} value={Math.round(settings.threshold * 100)} onChange={(event) => onChange({ ...settings, threshold: Number(event.target.value) / 100 })}/></label>
        <p className="zone-help">Bis {Math.round(settings.threshold * 100)} %: Zonen. Darüber: Kartenpunkte. 100 % entspricht der Gesamtansicht. Im Handy-Simulator prüfen.</p>
        {settings.threshold >= maxZoomScale && <p className="zone-help" role="status">Der Umschaltpunkt muss unter der maximalen Vergrößerung liegen, damit Kartenpunkte erreichbar bleiben.</p>}
        <label className="switch-row"><span>Überlappende Namen ausblenden</span><input type="checkbox" checked={settings.hideOverlapping ?? false} onChange={(event) => onChange({ ...settings, hideOverlapping: event.target.checked })}/><i/></label>
        <p className="zone-help">Aus: Alle Zonen erscheinen und verschwinden gemeinsam. An: Würde ein Name einen früheren in der Liste überdecken, wartet er, bis beim Hineinzoomen Platz ist (sinnvoll bei vielen Zonen auf kleinen Bildschirmen).</p>
      </section>
      <section className="inspector-section zone-inspector-section" aria-label="Gemeinsames Zonenbild">
        <h3>Darstellung aller Zonen</h3>
        <label className="switch-row"><span>Alles in Großbuchstaben</span><input type="checkbox" checked={appearance.uppercase ?? false} onChange={(event) => onChange({ ...settings, appearance: { ...appearance, uppercase: event.target.checked } })}/><i/></label>
        {OVERRIDE_COLORS.map(([key, label]) => <label className="zone-color" key={key}><span>{label}</span><input type="color" value={appearance[key]} onChange={(event) => onChange({ ...settings, appearance: { ...appearance, [key]: event.target.value } })}/></label>)}
        {sharedSliders.map(([key, label, min, max, step, unit]) => <label className="field zone-slider" key={key}><span>{label}<strong>{appearance[key]}{unit}</strong></span><input aria-label={label} type="range" min={min} max={max} step={step} value={appearance[key]} onChange={(event) => onChange({ ...settings, appearance: { ...appearance, [key]: Number(event.target.value) } })}/></label>)}
        <ImageOutlineFields value={appearance} onChange={(patch) => onChange({ ...settings, appearance: { ...appearance, ...patch } })}/>
      </section>
      <FontSettings title="Schrift für Zonennamen" description="Gilt nur für die Zonenschilder. Besuchertexte behalten ihre eigene Schrift." value={settings.typography} fontFamily={family} names={fontNames} onUpload={onFontUpload} onChange={(typography) => onChange({ ...settings, typography })}/>
    </div>
    {settings.labels.length > 0 && <div className="inspector-actions"><button className="button ghost" onClick={() => onSelectZones(settings.labels.map((zone) => zone.id))}>Alle {settings.labels.length} Zonen auswählen</button></div>}
  </aside>
}
