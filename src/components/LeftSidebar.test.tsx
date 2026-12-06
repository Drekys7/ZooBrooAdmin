import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MapCategory, MapItem } from '../domain/models'
import { LeftSidebar, type VisibilityFilter } from './LeftSidebar'

const hiddenCategory: MapCategory = {
  id: 'animals',
  name: 'Tiere',
  type: 'animal',
  color: '#4F8F64',
  defaultIconAssetId: null,
  visible: false,
  sortOrder: 0,
}

const visibleItem: MapItem = {
  id: 'bear',
  categoryId: hiddenCategory.id,
  type: 'animal',
  title: 'Bär',
  subtitle: 'Kraftvoller Allesfresser',
  description: '',
  iconAssetId: null,
  imageAssetId: null,
  colorOverride: null,
  markerOverrides: null,
  position: { x: 0.5, y: 0.5 },
  facts: [],
  visible: true,
  createdAt: '2026-09-02T00:00:00.000Z',
  updatedAt: '2026-09-02T00:00:00.000Z',
}

afterEach(cleanup)

function renderSidebar(visibility: VisibilityFilter) {
  return render(
    <LeftSidebar
      categories={[hiddenCategory]}
      items={[visibleItem]}
      selectedItemId={null}
      selectedCategoryId={null}
      inspectedCategoryId={null}
      search=""
      visibility={visibility}
      activeTool="select"
      onSearch={vi.fn()}
      onVisibility={vi.fn()}
      onCategory={vi.fn()}
      onToggleCategory={vi.fn()}
      onToggleAllCategories={vi.fn()}
      onCreateCategory={vi.fn()}
      onSelectItem={vi.fn()}
      onFocusItem={vi.fn()}
      onAddItem={vi.fn()}
    />,
  )
}

describe('LeftSidebar visibility filter', () => {
  it('finds members by their own name and focuses the primary marker while keeping group filters', () => {
    const member = { id: 'lynx', title: 'Luchs', subtitle: '', description: '', facts: [] }
    const root = { ...visibleItem, members: [member] }
    const onSelectItem = vi.fn(), onFocusItem = vi.fn()
    const props = {
      categories: [{ ...hiddenCategory, visible: true }], items: [root], selectedItemId: root.id,
      selectedEntryId: member.id, selectedCategoryId: null, inspectedCategoryId: null,
      search: '  LUChS  ', visibility: 'all' as const, activeTool: 'select' as const,
      onSearch: vi.fn(), onVisibility: vi.fn(), onCategory: vi.fn(), onToggleCategory: vi.fn(),
      onToggleAllCategories: vi.fn(), onCreateCategory: vi.fn(), onSelectItem, onFocusItem, onAddItem: vi.fn(),
    }
    const { container, rerender } = render(<LeftSidebar {...props} />)
    const ui = within(container)
    fireEvent.click(ui.getByRole('button', { name: 'Luchs Tiere · Gruppe: Bär' }))
    expect(onSelectItem).toHaveBeenCalledWith('bear', 'lynx', false)
    fireEvent.click(ui.getByRole('button', { name: 'Luchs auf der Karte zentrieren' }))
    expect(onFocusItem).toHaveBeenCalledWith('bear')
    rerender(<LeftSidebar {...props} search="" />)
    expect(ui.queryByText('Luchs')).not.toBeInTheDocument()
    expect(ui.getByText('Bär')).toBeInTheDocument()
    rerender(<LeftSidebar {...props} selectedCategoryId="another-category" />)
    expect(ui.getByText('Keine Punkte gefunden')).toBeInTheDocument()
    rerender(<LeftSidebar {...props} categories={[hiddenCategory]} visibility="visible" />)
    expect(ui.getByText('Keine Punkte gefunden')).toBeInTheDocument()
    rerender(<LeftSidebar {...props} categories={[hiddenCategory]} visibility="hidden" />)
    expect(ui.getByText('Luchs')).toBeInTheDocument()
  })

  it('adds points with Shift or Ctrl and shows the selection bar for several points', () => {
    const wolf = { ...visibleItem, id: 'wolf', title: 'Wolf' }
    const onSelectItem = vi.fn(), onClearSelection = vi.fn()
    const props = {
      categories: [{ ...hiddenCategory, visible: true }], items: [visibleItem, wolf], selectedItemId: null,
      selectedCategoryId: null, inspectedCategoryId: null, search: '', visibility: 'all' as const, activeTool: 'select' as const,
      onSearch: vi.fn(), onVisibility: vi.fn(), onCategory: vi.fn(), onToggleCategory: vi.fn(),
      onToggleAllCategories: vi.fn(), onCreateCategory: vi.fn(), onSelectItem, onFocusItem: vi.fn(), onAddItem: vi.fn(), onClearSelection,
    }
    const { container, rerender } = render(<LeftSidebar {...props} selectedItemIds={['bear']} selectedItemId="bear" />)
    const ui = within(container)
    fireEvent.click(ui.getByRole('button', { name: 'Wolf Tiere' }), { shiftKey: true })
    expect(onSelectItem).toHaveBeenLastCalledWith('wolf', undefined, true)
    fireEvent.click(ui.getByRole('button', { name: 'Wolf Tiere' }), { ctrlKey: true })
    expect(onSelectItem).toHaveBeenLastCalledWith('wolf', undefined, true)
    expect(ui.getByRole('button', { name: 'Punkt hinzufügen' })).toBeInTheDocument()

    rerender(<LeftSidebar {...props} selectedItemIds={['bear', 'wolf']} />)
    expect(ui.getByText('2 Punkte ausgewählt')).toBeInTheDocument()
    expect(ui.getByText('2 ausgewählt')).toBeInTheDocument()
    expect(container.querySelectorAll('.item-row.selected')).toHaveLength(2)
    expect(ui.queryByRole('button', { name: 'Punkt hinzufügen' })).toBeNull()
    fireEvent.click(ui.getByRole('button', { name: 'Aufheben' }))
    expect(onClearSelection).toHaveBeenCalled()
  })

  it('treats an item in a hidden category as hidden', () => {
    const { rerender } = renderSidebar('visible')

    expect(screen.queryByText('Bär')).not.toBeInTheDocument()
    expect(screen.getByText('Keine Punkte gefunden')).toBeInTheDocument()

    rerender(
      <LeftSidebar
        categories={[hiddenCategory]}
        items={[visibleItem]}
        selectedItemId={null}
        selectedCategoryId={null}
        inspectedCategoryId={null}
        search=""
        visibility="hidden"
        activeTool="select"
        onSearch={vi.fn()}
        onVisibility={vi.fn()}
        onCategory={vi.fn()}
        onToggleCategory={vi.fn()}
        onToggleAllCategories={vi.fn()}
        onCreateCategory={vi.fn()}
        onSelectItem={vi.fn()}
        onFocusItem={vi.fn()}
        onAddItem={vi.fn()}
      />,
    )

    expect(screen.getByText('Bär')).toBeInTheDocument()
  })
})
