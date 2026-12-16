import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyContentPack, buildPublishedSnapshot, createCategory, exportContentPack, matchesTextSource, setBackground, createItem, duplicateItem, factTextPatch, itemText, itemTextPatch, matchesTextFilter,
  missingTranslations, textEntries, updateItem, updateProjectLanguages,
} from '../application'
import { TextsPage } from '../components/TextsPage'
import { focusZoom } from '../components/MapCanvas'
import { createEmptyProject, seedProjectTranslations, type MapItem, type MapProject } from '../domain'

afterEach(cleanup)

const now = '2026-12-16T10:00:00.000Z'

function project(): MapProject {
  let value = setBackground(createEmptyProject(), { assetId: 'map', width: 1000, height: 600, now })
  value = createCategory(value, { id: 'food', name: 'Gastronomie', type: 'restaurant', color: '#2F7D59', defaultIconAssetId: null, visible: true, sortOrder: 1, now })
  value = createCategory(value, { id: 'animals', name: 'Tiere', type: 'animal', color: '#4F8F64', defaultIconAssetId: null, visible: true, sortOrder: 0, now })
  value = createItem(value, { id: 'zebra', categoryId: 'animals', title: 'Zebra', description: 'Gestreift.', position: { x: 0.2, y: 0.2 }, now,
    facts: [{ id: 'region', label: 'Region', value: 'Afrika' }] })
  value = createItem(value, { id: 'elch', categoryId: 'animals', title: 'Elch', description: '', position: { x: 0.3, y: 0.3 }, now })
  value = createItem(value, { id: 'kiosk', categoryId: 'food', title: 'Kiosk', subtitle: 'Snacks', description: 'Eis und Getränke.', position: { x: 0.4, y: 0.4 }, now,
    members: [{ id: 'kiosk-eis', title: 'Eisstand', subtitle: '', description: 'Softeis.', facts: [] }] })
  value = updateProjectLanguages(value, { defaultLocale: 'de', enabledLocales: ['de', 'en'], now })
  value = seedProjectTranslations(value)
  return updateItem(value, { itemId: 'zebra', now, patch: {
    translations: { ...value.items.find((item) => item.id === 'zebra')!.translations, en: { title: 'Zebra', description: 'Striped.' } },
  } })
}

const item = (value: MapProject, id: string) => textEntries(value).find((entry) => entry.item.id === id)!.item

describe('text overview', () => {
  it('lists points by category order and name, with group members after their point', () => {
    const entries = textEntries(project())
    expect(entries.map((entry) => entry.item.id)).toEqual(['elch', 'zebra', 'kiosk', 'kiosk-eis'])
    expect(entries.find((entry) => entry.item.id === 'kiosk-eis')).toMatchObject({ rootId: 'kiosk', member: true })
  })

  it('counts only texts of the main language that are missing in the other language', () => {
    const value = project()
    // Zebra: name and description translated, fact label and value not.
    expect(missingTranslations(item(value, 'zebra'), 'en', 'de')).toBe(2)
    // Elch: empty description needs no translation.
    expect(missingTranslations(item(value, 'elch'), 'en', 'de')).toBe(1)
    // Kiosk: name, subtitle and description.
    expect(missingTranslations(item(value, 'kiosk'), 'en', 'de')).toBe(3)
    expect(missingTranslations(item(value, 'zebra'), 'de', 'de')).toBe(0)
  })

  it('writes one text in one language and keeps the other language', () => {
    const value = project()
    const zebra = item(value, 'zebra')
    const next = updateItem(value, { itemId: 'zebra', now, patch: itemTextPatch(zebra, 'en', 'description', 'Black and white.') })
    const updated = item(next, 'zebra')
    expect(itemText(updated, 'description', 'en', 'de')).toBe('Black and white.')
    expect(itemText(updated, 'description', 'de', 'de')).toBe('Gestreift.')
    const withFact = item(updateItem(next, { itemId: 'zebra', now, patch: factTextPatch(updated, 'region', 'en', 'value', 'Africa') }), 'zebra')
    expect(withFact.facts[0]?.translations).toMatchObject({ de: { label: 'Region', value: 'Afrika' }, en: { value: 'Africa' } })
  })

  it('edits group members through the same command', () => {
    const value = project()
    const member = item(value, 'kiosk-eis')
    const next = updateItem(value, { itemId: 'kiosk-eis', now, patch: itemTextPatch(member, 'en', 'title', 'Ice cream') })
    expect(itemText(item(next, 'kiosk-eis'), 'title', 'en', 'de')).toBe('Ice cream')
    expect(itemText(item(next, 'kiosk'), 'title', 'en', 'de')).toBe('')
  })

  it('keeps the review mark in the draft only and per point', () => {
    let value = updateItem(project(), { itemId: 'kiosk', now, patch: { reviewed: true } })
    expect(item(value, 'kiosk').reviewed).toBe(true)
    // A member does not inherit the mark of its point.
    expect(item(value, 'kiosk-eis').reviewed).toBeUndefined()
    expect(matchesTextFilter(textEntries(value).find((entry) => entry.item.id === 'kiosk')!, 'reviewed', 'en', 'de')).toBe(true)
    expect(matchesTextFilter(textEntries(value).find((entry) => entry.item.id === 'elch')!, 'noDescription', 'en', 'de')).toBe(true)
    const snapshot = JSON.stringify(buildPublishedSnapshot(value, 1, now, (id) => `https://example.org/${id}`))
    expect(snapshot).not.toContain('reviewed')
    value = duplicateItem(value, { itemId: 'kiosk', id: 'kiosk-2', now })
    expect(value.items.find((entry) => entry.id === 'kiosk-2')?.reviewed).toBeUndefined()
    value = updateItem(value, { itemId: 'kiosk', now, patch: { reviewed: undefined } })
    expect(item(value, 'kiosk').reviewed).toBeUndefined()
  })
})

describe('origin of the texts', () => {
  it('is set by content packs, removed with null, exported again and never published', () => {
    const options = { fileAssetId: (ref: string) => ref, assets: [{ id: 'map', kind: 'background' as const }], now }
    const pack = (items: unknown[]) => ({ format: 'zoobroo-content-pack', version: 1, items })
    let value = applyContentPack(project(), pack([{ key: 'zebra', textSource: 'zoobroo' }, { key: 'kiosk', textSource: 'zoo-website' }]), options).project
    expect(item(value, 'zebra')).toMatchObject({ textSource: 'zoobroo', translations: { de: { title: 'Zebra', description: 'Gestreift.' } } })
    expect(item(value, 'kiosk-eis').textSource).toBeUndefined()
    const entries = textEntries(value)
    expect(entries.filter((entry) => matchesTextSource(entry, 'zoobroo')).map((entry) => entry.item.id)).toEqual(['zebra'])
    expect(entries.filter((entry) => matchesTextSource(entry, 'none')).map((entry) => entry.item.id)).toEqual(['elch', 'kiosk-eis'])
    expect(exportContentPack(value).items?.find((entry) => entry.key === 'zebra')?.textSource).toBe('zoobroo')
    expect(JSON.stringify(buildPublishedSnapshot(value, 1, now, (id) => `https://example.org/${id}`))).not.toContain('textSource')
    expect(() => applyContentPack(value, pack([{ key: 'zebra', textSource: 'wikipedia' }]), options)).toThrow()
    value = applyContentPack(value, pack([{ key: 'zebra', textSource: null }]), options).project
    expect(item(value, 'zebra').textSource).toBeUndefined()
  })

  it('is shown and changed in the Texte section', () => {
    const initial = updateItem(project(), { itemId: 'elch', now, patch: { textSource: 'zoobroo' } })
    render(<Harness initial={initial} />)
    expect(screen.getByTitle('Textquelle: Vom Entwicklungsteam verfasst')).toHaveTextContent('Entwicklungsteam')
    fireEvent.click(screen.getByRole('button', { name: /1 vom Entwicklungsteam verfasst/ }))
    expect(screen.getAllByRole('checkbox', { name: /geprüft$/ })).toHaveLength(1)
    const select = screen.getByLabelText('Textquelle des Punkts')
    expect(select).toHaveValue('zoobroo')
    fireEvent.change(select, { target: { value: 'zoo' } })
    expect(screen.getByLabelText('Textquelle des Punkts')).toHaveValue('zoo')
    expect(screen.queryByRole('button', { name: /vom Entwicklungsteam verfasst/ })).toBeNull()
  })
})

function Harness({ initial }: { initial: MapProject }) {
  const [value, setValue] = useState(initial)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const update = (id: string, patch: Partial<MapItem>) => setValue((current) => updateItem(current, { itemId: id, patch, now }))
  return <TextsPage project={value} assetUrls={{}} selectedId={selectedId} onSelect={setSelectedId} onUpdate={update} onShowOnMap={() => {}} />
}

describe('Texte section', () => {
  it('shows the state of every point and edits the second language next to the main language', () => {
    render(<Harness initial={project()} />)
    expect(screen.getByRole('button', { name: /0 \/ 4 geprüft/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /1 ohne Beschreibung/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /4 mit fehlender Übersetzung \(EN\)/ })).toBeInTheDocument()

    // The first row is opened.
    const editor = screen.getByRole('complementary', { name: 'Texte von Elch' })
    const englishName = within(editor).getByLabelText('Name (EN)')
    expect(englishName).toHaveAttribute('placeholder', 'Elch')
    expect(englishName).toHaveClass('is-missing')
    fireEvent.change(englishName, { target: { value: 'Moose' } })
    fireEvent.blur(englishName)
    expect(within(editor).getByLabelText('Name (EN)')).toHaveValue('Moose')
    expect(screen.getByRole('button', { name: /3 mit fehlender Übersetzung/ })).toBeInTheDocument()

    // The name in the main language cannot be emptied.
    const germanName = within(editor).getByLabelText('Name (DE)')
    fireEvent.change(germanName, { target: { value: ' ' } })
    fireEvent.blur(germanName)
    expect(germanName).toHaveValue('Elch')
  })

  it('marks a point as checked and moves on to the next one', () => {
    render(<Harness initial={project()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Geprüft und weiter' }))
    expect(screen.getByRole('button', { name: /1 \/ 4 geprüft/ })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Elch geprüft' })).toBeChecked()
    expect(screen.getByRole('complementary', { name: 'Texte von Zebra' })).toBeInTheDocument()

    // Filter "Noch nicht geprüft": the checked point leaves the list.
    fireEvent.click(screen.getByRole('button', { name: /1 \/ 4 geprüft/ }))
    expect(screen.queryByRole('checkbox', { name: 'Elch geprüft' })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Zebra geprüft' }))
    expect(screen.queryByRole('checkbox', { name: 'Zebra geprüft' })).toBeNull()
    expect(screen.getByRole('button', { name: /2 \/ 4 geprüft/ })).toBeInTheDocument()
  })

  it('shows a point on the map zoomed in close, but never further out than now and not past the limit', () => {
    expect(focusZoom(-1, -1, 4)).toBe(1)
    expect(focusZoom(-1, 2.5, 4)).toBe(2.5)
    expect(focusZoom(-1, -1, 0.5)).toBe(0.5)
    expect(focusZoom(-1, Number.NaN, 4)).toBe(1)
  })

  it('finds points by text in both languages', () => {
    render(<Harness initial={project()} />)
    fireEvent.change(screen.getByLabelText('Texte durchsuchen'), { target: { value: 'striped' } })
    expect(screen.getByRole('checkbox', { name: 'Zebra geprüft' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Elch geprüft' })).toBeNull()
  })
})
