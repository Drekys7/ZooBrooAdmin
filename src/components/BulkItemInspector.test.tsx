import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MapCategory, MapItem } from '../domain/models'
import { BulkItemInspector } from './BulkItemInspector'

afterEach(cleanup)

const category = (id: string, name: string, sortOrder: number): MapCategory => ({ id, name, type: 'animal', color: '#4F8F64', defaultIconAssetId: null, visible: true, sortOrder })
const item = (id: string, categoryId: string, patch: Partial<MapItem> = {}): MapItem => ({
  id, categoryId, type: 'animal', title: id, subtitle: '', description: '', iconAssetId: null, imageAssetId: null,
  colorOverride: null, markerOverrides: null, position: { x: 0.5, y: 0.5 }, facts: [], visible: true,
  createdAt: '2026-12-06T00:00:00.000Z', updatedAt: '2026-12-06T00:00:00.000Z', ...patch,
})

const categories = [category('animals', 'Tiere', 0), category('food', 'Gastronomie', 1)]

describe('BulkItemInspector', () => {
  it('marks differing values as mixed and applies one patch to all points', () => {
    const onUpdate = vi.fn()
    render(<BulkItemInspector items={[item('Wolf', 'animals'), item('Kiosk', 'food', { visible: false })]} categories={categories} onUpdate={onUpdate} onDuplicate={vi.fn()} onDelete={vi.fn()} onClear={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '2 Punkte ausgewählt' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Kategorie' })).toHaveValue('')
    expect(screen.getByText('Gemischt: einige sichtbar, einige ausgeblendet')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Kategorie' }), { target: { value: 'food' } })
    expect(onUpdate).toHaveBeenLastCalledWith({ categoryId: 'food' })
    fireEvent.click(screen.getByRole('button', { name: 'Ausgeblendet' }))
    expect(onUpdate).toHaveBeenLastCalledWith({ visible: false })
  })

  it('changes the marker style per point and keeps other overrides', () => {
    const onUpdate = vi.fn()
    const styled = item('Wolf', 'animals', { markerOverrides: { iconScale: 1.5 } })
    render(<BulkItemInspector items={[styled, item('Luchs', 'animals')]} categories={categories} onUpdate={onUpdate} onDuplicate={vi.fn()} onDelete={vi.fn()} onClear={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Pin' }))
    const patch = onUpdate.mock.lastCall![0] as (entry: MapItem) => Partial<MapItem>
    expect(patch(styled)).toEqual({ markerOverrides: { iconScale: 1.5, markerStyle: 'pin' } })
    fireEvent.click(screen.getByRole('button', { name: 'Wie Kategorie' }))
    const reset = onUpdate.mock.lastCall![0] as (entry: MapItem) => Partial<MapItem>
    expect(reset(item('Luchs', 'animals', { markerOverrides: { markerStyle: 'pin' } }))).toEqual({ markerOverrides: null })
  })
})
