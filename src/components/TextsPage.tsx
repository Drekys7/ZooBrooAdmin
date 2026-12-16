import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { ArrowDown, ArrowUp, Check, CheckCheck, MapPin, Search } from 'lucide-react'
import {
  factText, factTextPatch, hasDescription, itemText, itemTextFields, itemTextPatch, matchesTextFilter, matchesTextSearch, matchesTextSource,
  missingTranslations, textEntries, TEXT_SOURCE_LABELS, type ItemTextField, type TextEntry, type TextFilter, type TextSourceFilter,
} from '../application'
import { itemIconAssetId } from '../domain/groups'
import { hasTranslationValue, localeName, localizeCategory } from '../domain/localization'
import { TextSourceSchema, type MapItem, type MapProject, type TextSource } from '../domain/models'
import { CategoryIcon } from './CategoryIcon'
import './texts-page.css'

const FIELD_LABELS: Record<ItemTextField, string> = { title: 'Name', subtitle: 'Untertitel', description: 'Beschreibung' }

interface TextsPageProps {
  project: MapProject
  assetUrls: Record<string, string>
  selectedId: string | null
  onSelect: (id: string | null) => void
  onUpdate: (id: string, patch: Partial<MapItem>) => void
  onShowOnMap: (rootId: string, entryId: string) => void
}

/** Text that is written to the draft when the field loses focus (one undo step per field). */
function CommitField({ label, value, placeholder, multiline = false, missing = false, required = false, onCommit }: {
  label: string; value: string; placeholder?: string; multiline?: boolean; missing?: boolean; required?: boolean; onCommit: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = () => {
    if (draft === value) return
    if (required && !draft.trim()) { setDraft(value); return }
    onCommit(draft)
  }
  const className = missing ? 'is-missing' : undefined
  return multiline
    ? <textarea className={className} aria-label={label} value={draft} placeholder={placeholder} rows={7} onChange={(event) => setDraft(event.target.value)} onBlur={commit} />
    : <input className={className} aria-label={label} value={draft} placeholder={placeholder} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} />
}

function SourceBadge({ source }: { source: TextSource | undefined }) {
  if (!source) return null
  return <span className={`texts-source is-${source}`} title={`Textquelle: ${TEXT_SOURCE_LABELS[source].label}`}>{TEXT_SOURCE_LABELS[source].short}</span>
}

function EntryIcon({ entry, assetUrls }: { entry: TextEntry; assetUrls: Record<string, string> }) {
  const iconId = itemIconAssetId(entry.item, entry.category)
  const url = iconId ? assetUrls[iconId] : undefined
  const color = entry.category?.color ?? '#50796a'
  return <span className="texts-icon" style={{ color, background: `${color}18` }} aria-hidden>{url ? <img src={url} alt="" /> : <CategoryIcon type={entry.item.type} size={15} />}</span>
}

/**
 * Every text of the map in one place: points and group members as a table with the state of their
 * description, facts, translation and review, and an editor with the main language next to a
 * second language. Changes go through the same commands as the inspector on the map.
 */
export function TextsPage({ project, assetUrls, selectedId, onSelect, onUpdate, onShowOnMap }: TextsPageProps) {
  const defaultLocale = project.defaultLocale
  const otherLocales = project.enabledLocales.filter((locale) => locale !== defaultLocale)
  const [compareLocale, setCompareLocale] = useState<string | null>(otherLocales[0] ?? null)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [filter, setFilter] = useState<TextFilter>('all')
  const [source, setSource] = useState<TextSourceFilter>('')
  const activeCompare = compareLocale && otherLocales.includes(compareLocale) ? compareLocale : null

  const entries = useMemo(() => textEntries(project), [project])
  const visible = useMemo(() => entries.filter((entry) =>
    (!categoryId || entry.category?.id === categoryId)
    && matchesTextFilter(entry, filter, activeCompare, defaultLocale)
    && matchesTextSource(entry, source)
    && matchesTextSearch(entry, search, activeCompare ? [defaultLocale, activeCompare] : [defaultLocale], defaultLocale),
  ), [activeCompare, categoryId, defaultLocale, entries, filter, search, source])

  const reviewedCount = entries.filter((entry) => entry.item.reviewed).length
  const ownTextCount = entries.filter((entry) => entry.item.textSource === 'zoobroo').length
  const noDescriptionCount = entries.filter((entry) => !hasDescription(entry.item, defaultLocale)).length
  const untranslatedCount = activeCompare ? entries.filter((entry) => missingTranslations(entry.item, activeCompare, defaultLocale) > 0).length : 0

  const selected = entries.find((entry) => entry.item.id === selectedId) ?? null
  useEffect(() => {
    if (!selected && visible[0]) onSelect(visible[0].item.id)
  }, [onSelect, selected, visible])

  // Next/previous in the order of the whole list, so a row that just left the filter still has neighbours.
  const step = (direction: 1 | -1) => {
    if (!selected) return
    const position = new Map(entries.map((entry, index) => [entry.item.id, index]))
    const current = position.get(selected.item.id) ?? -1
    const candidates = direction === 1
      ? visible.filter((entry) => (position.get(entry.item.id) ?? 0) > current)
      : visible.filter((entry) => (position.get(entry.item.id) ?? 0) < current).reverse()
    const next = candidates[0]
    if (!next) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    onSelect(next.item.id)
  }
  const setReviewed = (entry: TextEntry, reviewed: boolean) => onUpdate(entry.item.id, { reviewed: reviewed || undefined })
  const reviewAndNext = () => {
    if (!selected) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setReviewed(selected, true)
    step(1)
  }
  const handleKeys = (event: KeyboardEvent) => {
    if (!event.altKey || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
    event.preventDefault()
    step(event.key === 'ArrowDown' ? 1 : -1)
  }

  const categories = project.categories.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((category) => localizeCategory(category, defaultLocale, defaultLocale))
  const locales = activeCompare ? [defaultLocale, activeCompare] : [defaultLocale]
  const parentTitle = (entry: TextEntry) => {
    const root = project.items.find((item) => item.id === entry.rootId)
    return root ? itemText(root, 'title', defaultLocale, defaultLocale) : ''
  }

  return (
    <div className="page-frame texts-frame" onKeyDown={handleKeys}>
      <section className="texts-page" aria-labelledby="texts-title">
        <h2 id="texts-title" className="visually-hidden">Texte</h2>
        <div className="texts-toolbar">
          <label className="texts-search"><Search size={15} aria-hidden /><input type="search" placeholder="Name oder Text suchen …" aria-label="Texte durchsuchen" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <select aria-label="Kategorie" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">Alle Kategorien</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <select aria-label="Status" value={filter} onChange={(event) => setFilter(event.target.value as TextFilter)}>
            <option value="all">Alle Punkte</option>
            <option value="noDescription">Ohne Beschreibung</option>
            {activeCompare && <option value="untranslated">Übersetzung fehlt ({activeCompare.toUpperCase()})</option>}
            <option value="unreviewed">Noch nicht geprüft</option>
            <option value="reviewed">Geprüft</option>
          </select>
          <select aria-label="Textquelle" value={source} onChange={(event) => setSource(event.target.value as TextSourceFilter)}>
            <option value="">Alle Quellen</option>
            {TextSourceSchema.options.map((entry) => <option key={entry} value={entry}>{TEXT_SOURCE_LABELS[entry].label}</option>)}
            <option value="none">Ohne Quellenangabe</option>
          </select>
          {otherLocales.length > 0 && <label className="texts-compare">
            <span>Zweite Sprache</span>
            <select aria-label="Zweite Sprache" value={activeCompare ?? ''} onChange={(event) => { setCompareLocale(event.target.value || null); if (!event.target.value && filter === 'untranslated') setFilter('all') }}>
              <option value="">Keine</option>
              {otherLocales.map((locale) => <option key={locale} value={locale}>{locale.toUpperCase()} · {localeName(locale)}</option>)}
            </select>
          </label>}
        </div>

        <div className="texts-summary" role="group" aria-label="Überblick">
          <button type="button" className={`texts-chip${filter === 'unreviewed' ? ' is-active' : ''}`} onClick={() => setFilter(filter === 'unreviewed' ? 'all' : 'unreviewed')}>
            <CheckCheck size={14} aria-hidden /><strong>{reviewedCount} / {entries.length}</strong> geprüft
            <i className="texts-chip__bar"><i style={{ width: `${entries.length ? (reviewedCount / entries.length) * 100 : 0}%` }} /></i>
          </button>
          <button type="button" className={`texts-chip${noDescriptionCount ? ' is-warning' : ''}${filter === 'noDescription' ? ' is-active' : ''}`} onClick={() => setFilter(filter === 'noDescription' ? 'all' : 'noDescription')}>
            <strong>{noDescriptionCount}</strong> ohne Beschreibung
          </button>
          {ownTextCount > 0 && <button type="button" className={`texts-chip${source === 'zoobroo' ? ' is-active' : ''}`} onClick={() => setSource(source === 'zoobroo' ? '' : 'zoobroo')}>
            <strong>{ownTextCount}</strong> vom Entwicklungsteam verfasst
          </button>}
          {activeCompare && <button type="button" className={`texts-chip${untranslatedCount ? ' is-warning' : ''}${filter === 'untranslated' ? ' is-active' : ''}`} onClick={() => setFilter(filter === 'untranslated' ? 'all' : 'untranslated')}>
            <strong>{untranslatedCount}</strong> mit fehlender Übersetzung ({activeCompare.toUpperCase()})
          </button>}
        </div>

        <div className="texts-body">
          <div className="texts-table-wrap">
            <table className="texts-table">
              <colgroup>
                <col className="texts-col-name" />
                <col />
                <col className="texts-col-num" />
                {activeCompare && <col className="texts-col-locale" />}
                <col className="texts-col-check" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Punkt</th>
                  <th scope="col">Beschreibung</th>
                  <th scope="col" title="Kurzinformationen">Infos</th>
                  {activeCompare && <th scope="col">{activeCompare.toUpperCase()}</th>}
                  <th scope="col">Geprüft</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => {
                  const description = itemText(entry.item, 'description', defaultLocale, defaultLocale).trim()
                  const missing = activeCompare ? missingTranslations(entry.item, activeCompare, defaultLocale) : 0
                  const title = itemText(entry.item, 'title', defaultLocale, defaultLocale)
                  return (
                    <tr key={entry.item.id} className={`${entry.item.id === selectedId ? 'is-selected' : ''}${entry.member ? ' is-member' : ''}`} onClick={() => onSelect(entry.item.id)}>
                      <td>
                        <button type="button" className="texts-row-name" onClick={(event) => { event.stopPropagation(); onSelect(entry.item.id) }} aria-current={entry.item.id === selectedId ? 'true' : undefined}>
                          <EntryIcon entry={entry} assetUrls={assetUrls} />
                          <span><strong>{title || 'Ohne Namen'}</strong><small>{entry.member ? `in „${parentTitle(entry)}“` : entry.category ? localizeCategory(entry.category, defaultLocale, defaultLocale).name : ''}<SourceBadge source={entry.item.textSource} /></small></span>
                        </button>
                      </td>
                      <td>{description ? <span className="texts-excerpt">{description}</span> : <span className="texts-badge is-missing">fehlt</span>}</td>
                      <td className="texts-num">{entry.item.facts.length || '–'}</td>
                      {activeCompare && <td>{missing ? <span className="texts-badge is-missing">{missing} fehlen</span> : <span className="texts-badge is-done" title="Übersetzung vollständig"><Check size={12} aria-hidden /><span className="visually-hidden">vollständig</span></span>}</td>}
                      <td className="texts-check" onClick={(event) => event.stopPropagation()}>
                        <input type="checkbox" aria-label={`${title} geprüft`} checked={Boolean(entry.item.reviewed)} onChange={(event) => setReviewed(entry, event.target.checked)} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {visible.length === 0 && <p className="texts-empty">Keine Punkte für diese Auswahl.</p>}
          </div>

          {selected ? <TextEntryEditor
            key={selected.item.id}
            entry={selected}
            parentTitle={selected.member ? parentTitle(selected) : null}
            locales={locales}
            defaultLocale={defaultLocale}
            assetUrls={assetUrls}
            onUpdate={onUpdate}
            onReviewed={(reviewed) => setReviewed(selected, reviewed)}
            onReviewAndNext={reviewAndNext}
            onStep={step}
            onShowOnMap={() => onShowOnMap(selected.rootId, selected.item.id)}
          /> : <div className="texts-editor texts-editor--empty"><p>Wählen Sie links einen Punkt aus.</p></div>}
        </div>
      </section>
    </div>
  )
}

function TextEntryEditor({ entry, parentTitle, locales, defaultLocale, assetUrls, onUpdate, onReviewed, onReviewAndNext, onStep, onShowOnMap }: {
  entry: TextEntry
  parentTitle: string | null
  locales: string[]
  defaultLocale: string
  assetUrls: Record<string, string>
  onUpdate: (id: string, patch: Partial<MapItem>) => void
  onReviewed: (reviewed: boolean) => void
  onReviewAndNext: () => void
  onStep: (direction: 1 | -1) => void
  onShowOnMap: () => void
}) {
  const { item } = entry
  const title = itemText(item, 'title', defaultLocale, defaultLocale)
  const isMissing = (locale: string, translation: Record<string, unknown> | undefined, key: string, source: string) =>
    locale !== defaultLocale && source.trim().length > 0 && !hasTranslationValue(translation, key)

  return (
    <aside className="texts-editor" aria-label={`Texte von ${title}`} style={{ ['--texts-columns' as string]: locales.length }}>
      <header className="texts-editor__head">
        <EntryIcon entry={entry} assetUrls={assetUrls} />
        <div className="texts-editor__title">
          <h3>{title || 'Ohne Namen'}</h3>
          <small>{parentTitle ? `Teil der Gruppe „${parentTitle}“` : entry.category?.name}</small>
        </div>
        <div className="texts-editor__nav">
          <button type="button" className="icon-button" onClick={() => onStep(-1)} title="Vorheriger Punkt (Alt+↑)" aria-label="Vorheriger Punkt"><ArrowUp size={16} /></button>
          <button type="button" className="icon-button" onClick={() => onStep(1)} title="Nächster Punkt (Alt+↓)" aria-label="Nächster Punkt"><ArrowDown size={16} /></button>
          <button type="button" className="button ghost compact" onClick={onShowOnMap}><MapPin size={15} />Auf Karte zeigen</button>
        </div>
      </header>

      <div className="texts-editor__scroll">
        <div className="texts-grid texts-grid--head">
          <span />
          {locales.map((locale) => {
            const missing = missingTranslations(item, locale, defaultLocale)
            return <strong key={locale}>{locale.toUpperCase()} · {localeName(locale)}{locale === defaultLocale ? <em>Hauptsprache</em> : missing ? <em className="is-missing">{missing} fehlen</em> : <em className="is-done">vollständig</em>}</strong>
          })}
        </div>

        {itemTextFields(item).map((field) => (
          <div className={`texts-grid${field === 'description' ? ' is-tall' : ''}`} key={field}>
            <span className="texts-grid__label">{FIELD_LABELS[field]}</span>
            {locales.map((locale) => {
              const source = itemText(item, field, defaultLocale, defaultLocale)
              return <CommitField
                key={locale}
                label={`${FIELD_LABELS[field]} (${locale.toUpperCase()})`}
                value={itemText(item, field, locale, defaultLocale)}
                placeholder={locale === defaultLocale ? (field === 'description' ? 'Beschreibung für Besucher' : '') : source}
                multiline={field === 'description'}
                missing={isMissing(locale, item.translations?.[locale], field, source)}
                required={field === 'title' && locale === defaultLocale}
                onCommit={(value) => onUpdate(item.id, itemTextPatch(item, locale, field, value))}
              />
            })}
          </div>
        ))}

        <div className="texts-section-title">Kurzinformationen</div>
        {item.facts.length === 0 && <p className="texts-hint">Keine Kurzinformationen. Hinzufügen, löschen und Symbole wählen Sie im Inspektor auf der Karte.</p>}
        {item.facts.map((fact) => {
          const iconUrl = fact.iconAssetId ? assetUrls[fact.iconAssetId] : undefined
          return (
            <div className="texts-grid texts-fact" key={fact.id}>
              <span className="texts-grid__label">{iconUrl ? <img src={iconUrl} alt="" /> : null}{factText(fact, 'label', defaultLocale, defaultLocale) || 'Information'}</span>
              {locales.map((locale) => {
                const translation = fact.translations?.[locale]
                const label = factText(fact, 'label', defaultLocale, defaultLocale)
                const value = factText(fact, 'value', defaultLocale, defaultLocale)
                return (
                  <div className="texts-fact__pair" key={locale}>
                    <CommitField label={`Bezeichnung (${locale.toUpperCase()})`} value={factText(fact, 'label', locale, defaultLocale)} placeholder={locale === defaultLocale ? 'Bezeichnung' : label} missing={isMissing(locale, translation, 'label', label)} required={locale === defaultLocale} onCommit={(next) => onUpdate(item.id, factTextPatch(item, fact.id, locale, 'label', next))} />
                    <CommitField label={`Wert (${locale.toUpperCase()})`} value={factText(fact, 'value', locale, defaultLocale)} placeholder={locale === defaultLocale ? 'Wert' : value} missing={isMissing(locale, translation, 'value', value)} onCommit={(next) => onUpdate(item.id, factTextPatch(item, fact.id, locale, 'value', next))} />
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>

      <footer className="texts-editor__foot">
        <label className="texts-source-field">
          <span>Textquelle</span>
          <select aria-label="Textquelle des Punkts" value={item.textSource ?? ''} onChange={(event) => onUpdate(item.id, { textSource: (event.target.value || undefined) as TextSource | undefined })}>
            <option value="">Keine Angabe</option>
            {TextSourceSchema.options.map((entry) => <option key={entry} value={entry}>{TEXT_SOURCE_LABELS[entry].label}</option>)}
          </select>
        </label>
        <label className="texts-reviewed">
          <input type="checkbox" checked={Boolean(item.reviewed)} onChange={(event) => onReviewed(event.target.checked)} />
          <span><strong>Geprüft</strong><small>Nur intern, Besucher sehen das nicht</small></span>
        </label>
        <button type="button" className="button primary" onClick={onReviewAndNext}><CheckCheck size={16} />Geprüft und weiter</button>
      </footer>
    </aside>
  )
}
