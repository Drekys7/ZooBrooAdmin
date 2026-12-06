import { Copy, Trash2, X } from 'lucide-react'
import type { MapCategory, MapItem, MarkerStyle } from '../domain'

const STYLE_OPTIONS: Array<{ value: MarkerStyle | null; label: string }> = [
  { value: null, label: 'Wie Kategorie' },
  { value: 'image', label: 'Nur Bild' },
  { value: 'circle', label: 'Im Kreis' },
  { value: 'pin', label: 'Pin' },
]

const MIXED = Symbol('mixed')
function common<T>(values: readonly T[]): T | typeof MIXED {
  return values.length && values.every((value) => value === values[0]) ? values[0]! : MIXED
}

type ItemPatch = Partial<MapItem> | ((item: MapItem) => Partial<MapItem>)

interface BulkItemInspectorProps {
  items: readonly MapItem[]
  categories: readonly MapCategory[]
  onUpdate: (patch: ItemPatch) => void
  onDuplicate: () => void
  onDelete: () => void
  onClear: () => void
}

/** Settings shared by several selected points; every change is one undo step. */
export function BulkItemInspector({ items, categories, onUpdate, onDuplicate, onDelete, onClear }: BulkItemInspectorProps) {
  const categoryId = common(items.map((item) => item.categoryId))
  const visible = common(items.map((item) => item.visible))
  const style = common(items.map((item) => item.markerOverrides?.markerStyle ?? null))
  const scale = common(items.map((item) => item.markerOverrides?.iconScale ?? null))
  const names = items.slice(0, 4).map((item) => item.title)
  const sortedCategories = [...categories].sort((a, b) => a.sortOrder - b.sortOrder)

  const setOverride = (key: 'markerStyle' | 'iconScale', value: MarkerStyle | number | null) => onUpdate((item) => {
    const next = { ...(item.markerOverrides ?? {}) } as Record<string, unknown>
    if (value === null) delete next[key]
    else next[key] = value
    return { markerOverrides: Object.keys(next).length ? next : null }
  })
  const resetAppearance = () => onUpdate((item) => {
    if (!item.markerOverrides && !item.colorOverride) return {}
    return { markerOverrides: null, colorOverride: null }
  })

  return (
    <aside className="sidebar inspector bulk-inspector" aria-label="Mehrfachauswahl">
      <div className="inspector-titlebar">
        <div><span className="eyebrow">Mehrfachauswahl</span><h2>{items.length} Punkte ausgewählt</h2></div>
        <button className="icon-button" title="Auswahl aufheben" aria-label="Auswahl aufheben" onClick={onClear}><X size={17} /></button>
      </div>
      <div className="inspector-scroll">
        <section className="inspector-section">
          <div className="bulk-names">
            {names.map((name, index) => <span key={`${name}-${index}`}>{name}</span>)}
            {items.length > names.length && <span>+{items.length - names.length} weitere</span>}
          </div>
          <label className="field">
            <span>Kategorie</span>
            <select value={categoryId === MIXED ? '' : categoryId} onChange={(event) => event.target.value && onUpdate({ categoryId: event.target.value })}>
              {categoryId === MIXED && <option value="">Gemischt</option>}
              {sortedCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <div className="field">
            <span>Für Besucher</span>
            <div className="segmented" role="group" aria-label="Für Besucher">
              <button type="button" className={visible === true ? 'active' : ''} aria-pressed={visible === true} onClick={() => onUpdate({ visible: true })}>Sichtbar</button>
              <button type="button" className={visible === false ? 'active' : ''} aria-pressed={visible === false} onClick={() => onUpdate({ visible: false })}>Ausgeblendet</button>
            </div>
            {visible === MIXED && <small className="bulk-hint">Gemischt: einige sichtbar, einige ausgeblendet</small>}
          </div>
        </section>
        <section className="inspector-section">
          <h3>Darstellung</h3>
          <div className="field">
            <span>Markierungsstil{style === MIXED ? ' · Gemischt' : ''}</span>
            <div className="segmented" role="group" aria-label="Markierungsstil">
              {STYLE_OPTIONS.map((option) => (
                <button key={option.label} type="button" className={style === option.value ? 'active' : ''} aria-pressed={style === option.value} onClick={() => setOverride('markerStyle', option.value)}>{option.label}</button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>Symbolgröße · {scale === MIXED ? 'Gemischt' : scale === null ? 'wie Kategorie' : `${Math.round(scale * 100)} %`}</span>
            <input type="range" min={0.5} max={2} step={0.05} value={scale === MIXED || scale === null ? 1 : scale} onChange={(event) => setOverride('iconScale', Number(event.target.value))} aria-label="Symbolgröße" />
          </label>
          <button type="button" className="button ghost" onClick={resetAppearance}>Darstellung auf Kategorie zurücksetzen</button>
          <p className="bulk-hint">Farben, Kontur und Schatten aller Punkte einer Kategorie stellen Sie in der Kategorie ein.</p>
        </section>
      </div>
      <div className="inspector-actions">
        <button className="button ghost" onClick={onDuplicate}><Copy size={15} />Duplizieren</button>
        <button className="button danger-ghost" onClick={onDelete}><Trash2 size={15} />{items.length} löschen</button>
      </div>
    </aside>
  )
}
