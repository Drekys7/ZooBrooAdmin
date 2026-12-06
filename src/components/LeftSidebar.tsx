import { ArrowRight, Eye, EyeOff, ListFilter, Plus, Search, SlidersHorizontal } from 'lucide-react'
import type { MapCategory, MapItem } from '../domain/models'
import { groupEntries } from '../domain/groups'
import { CategoryIcon } from './CategoryIcon'

export type VisibilityFilter = 'all' | 'visible' | 'hidden'
export const ALL_CATEGORIES_ID = '__all-categories__'

interface LeftSidebarProps {
  categories: MapCategory[]
  items: MapItem[]
  selectedItemId: string | null
  /** All selected points (Shift/Ctrl+click); more than one shows the selection bar. */
  selectedItemIds?: readonly string[]
  selectedEntryId?: string | null
  selectedCategoryId: string | null
  inspectedCategoryId: string | null
  search: string
  visibility: VisibilityFilter
  activeTool: 'select' | 'add'
  onSearch: (value: string) => void
  onVisibility: (value: VisibilityFilter) => void
  onCategory: (id: string | null) => void
  onToggleCategory: (id: string) => void
  onToggleAllCategories: () => void
  onCreateCategory: () => void
  onSelectItem: (id: string, memberId?: string, additive?: boolean) => void
  onClearSelection?: () => void
  onFocusItem: (id: string) => void
  onAddItem: () => void
}

export function LeftSidebar(props: LeftSidebarProps) {
  const query = props.search.trim().toLocaleLowerCase('de-DE')
  const categoriesById = new Map(props.categories.map((category) => [category.id, category]))
  const isEffectivelyVisible = (item: MapItem) => item.visible && (categoriesById.get(item.categoryId)?.visible ?? true)
  const visibleItems = props.items
    .filter((item) => !props.selectedCategoryId || props.selectedCategoryId === ALL_CATEGORIES_ID || item.categoryId === props.selectedCategoryId)
    .filter((item) => props.visibility === 'all' || (props.visibility === 'visible' ? isEffectivelyVisible(item) : !isEffectivelyVisible(item)))
    .flatMap((root) => (query ? groupEntries(root) : [root]).map((item) => ({ item, root })))
    .filter(({ item }) => !query || `${item.title} ${item.type === 'animal' ? '' : item.subtitle}`.toLocaleLowerCase('de-DE').includes(query))
    .sort((a, b) => a.item.title.localeCompare(b.item.title, 'de-DE'))
  const allCategoriesVisible = props.categories.every((category) => category.visible)
  const selectedIds = props.selectedItemIds ?? (props.selectedItemId ? [props.selectedItemId] : [])
  const multiple = selectedIds.length > 1
  const listTitle = !props.selectedCategoryId || props.selectedCategoryId === ALL_CATEGORIES_ID ? 'Alle Punkte' : `Punkte · ${categoriesById.get(props.selectedCategoryId)?.name ?? ''}`
  const listInfo = selectedIds.length > 1 ? `${selectedIds.length} ausgewählt` : `${visibleItems.length} ${visibleItems.length === 1 ? 'Punkt' : 'Punkte'}`

  return (
    <aside className="sidebar left-sidebar" aria-label="Kartenobjekte">
      <label className="search-field sidebar-search">
        <Search size={15} />
        <input value={props.search} onChange={(event) => props.onSearch(event.target.value)} placeholder="Punkte durchsuchen…" aria-label="Punkte durchsuchen" />
      </label>

      <div className="panel-section categories-section">
        <div className="section-title"><span>Kategorien</span><button className="section-add-button" onClick={props.onCreateCategory} title="Kategorie hinzufügen" aria-label="Kategorie hinzufügen"><Plus size={15}/></button></div>
        <div className="category-list">
          <div className={`category-row ${props.inspectedCategoryId === ALL_CATEGORIES_ID ? 'selected' : props.selectedCategoryId === ALL_CATEGORIES_ID ? 'active' : ''}`}>
            <button className="category-select" onClick={() => props.onCategory(ALL_CATEGORIES_ID)}>
              <span className="category-icon neutral"><ListFilter size={15} /></span>
              <span className="category-name">Alle Kategorien</span>
              <span className="count-badge">{props.items.length}</span>
            </button>
            <button className="visibility-button" onClick={props.onToggleAllCategories} title={allCategoriesVisible ? 'Alle Kategorien ausblenden' : 'Alle Kategorien anzeigen'} aria-label={allCategoriesVisible ? 'Alle Kategorien ausblenden' : 'Alle Kategorien anzeigen'}>
              {allCategoriesVisible ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>
          </div>
          {[...props.categories].sort((a, b) => a.sortOrder - b.sortOrder).map((category) => {
            const count = props.items.filter((item) => item.categoryId === category.id).length
            const selectedInInspector = props.inspectedCategoryId === category.id || props.inspectedCategoryId === ALL_CATEGORIES_ID
            const activeAsFilter = !selectedInInspector && props.selectedCategoryId === category.id
            return <div key={category.id} className={`category-row ${selectedInInspector ? 'selected' : activeAsFilter ? 'active' : ''}`}>
              <button className="category-select" onClick={() => props.onCategory(category.id)}>
                <span className="category-icon" style={{ color: category.color, background: `${category.color}18` }}><CategoryIcon type={category.type} size={15} /></span>
                <span className="category-name">{category.name}</span>
                <span className="count-badge">{count}</span>
              </button>
              <button className="visibility-button" onClick={() => props.onToggleCategory(category.id)} title={category.visible ? 'Kategorie ausblenden' : 'Kategorie anzeigen'}>
                {category.visible ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </div>
          })}
        </div>
      </div>

      <div className="section-title list-title"><span>{listTitle}</span><small>{listInfo}</small></div>

      <div className="filter-row" aria-label="Sichtbarkeitsfilter">
        <SlidersHorizontal size={14} />
        {(['all', 'visible', 'hidden'] as VisibilityFilter[]).map((filter) => (
          <button key={filter} className={props.visibility === filter ? 'active' : ''} onClick={() => props.onVisibility(filter)}>
            {filter === 'all' ? 'Alle' : filter === 'visible' ? 'Sichtbar' : 'Ausgeblendet'}
          </button>
        ))}
      </div>

      <div className="panel-section items-section">
        <div className="item-list">
          {visibleItems.map(({ item, root }) => {
            const category = categoriesById.get(item.categoryId)
            const isMember = item.id !== root.id
            const isSelected = multiple ? !isMember && selectedIds.includes(root.id) : props.selectedItemId === root.id && (!query || (props.selectedEntryId ?? root.id) === item.id)
            const effectivelyVisible = isEffectivelyVisible(item)
            return <div key={item.id} className={`item-row ${isSelected ? 'selected' : ''} ${!effectivelyVisible ? 'muted' : ''}`}>
              <button
                className="item-select"
                onClick={(event) => props.onSelectItem(root.id, isMember ? item.id : undefined, event.shiftKey || event.ctrlKey || event.metaKey)}
                onDoubleClick={() => isSelected && props.onFocusItem(root.id)}
              >
                <span className="item-dot" style={{ background: category?.color ?? '#60756d' }} />
                <span className="item-copy"><strong>{item.title}</strong><small>{category?.name ?? 'Ohne Kategorie'}{item.type !== 'animal' && item.subtitle ? ` · ${item.subtitle}` : ''}{isMember ? ` · Gruppe: ${root.title}` : ''}</small></span>
                {!effectivelyVisible && <EyeOff size={13} />}
              </button>
              {isSelected && !multiple && <button
                className="item-focus-button"
                onClick={() => props.onFocusItem(root.id)}
                title="Auf der Karte zentrieren"
                aria-label={`${item.title} auf der Karte zentrieren`}
              >
                <ArrowRight size={16} />
              </button>}
            </div>
          })}
          {visibleItems.length === 0 && <div className="compact-empty"><Search size={20} /><p>Keine Punkte gefunden</p><small>Ändern Sie den Filter oder Suchbegriff</small></div>}
        </div>
      </div>

      {multiple ? <div className="selection-bar" role="status"><strong>{selectedIds.length} Punkte ausgewählt</strong><button className="button" onClick={props.onClearSelection}>Aufheben</button></div> : <button className={`add-point-button ${props.activeTool === 'add' ? 'active' : ''}`} onClick={props.onAddItem}>
        <Plus size={17} />
        {props.activeTool === 'add' ? 'Auf die Karte klicken' : 'Punkt hinzufügen'}
        {props.activeTool === 'add' && <kbd>Esc</kbd>}
      </button>}
    </aside>
  )
}
