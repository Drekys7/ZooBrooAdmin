import { removeFactIcon } from '../domain/fact-icons'
import { create } from 'zustand'
import {
  CommandHistory,
  createCategory,
  createEvent,
  createItem,
  deleteCategory,
  deleteEvent,
  deleteEvents,
  deleteItem,
  duplicateItem,
  moveItem,
  setBackground,
  setBackgroundColor,
  updateCategory,
  updateEvent,
  updateItem,
  updateMapSettings,
  updateProjectLanguages,
  updateProfile,
  type CreateEventInput,
  type UpdateProfileInput,
  type OperationRecord,
  type OperationType,
  type ZooRepositories,
  type ZooRepositoryFactory,
} from '../application'
import { createEmptyProject, seedProjectTranslations, type Asset, type MapCategory, type MapEvent, type MapItem, type MapProject, type MapSettings, type NormalizedPosition } from '../domain'
import { createLocalApplication, LOCAL_ZOO_ID } from '../infrastructure'
import { exportWithFonts, importWithFonts } from '../application/font-transfer'
import { fontMimeType } from '../domain/typography'
import { exportStartupTemplate, loadStartupTemplate } from '../application/startup-template'

type SaveStatus = 'saved' | 'dirty' | 'saving'
type Tool = 'select' | 'add'
type VisibilityFilter = 'all' | 'visible' | 'hidden'

interface EditorState {
  project: MapProject | null
  assets: Asset[]
  assetUrls: Record<string, string>
  selectedItemId: string | null
  /** Every selected point; selectedItemId is set only when exactly one is selected. */
  selectedItemIds: string[]
  selectedCategoryId: string | null
  inspectedCategoryId: string | null
  search: string
  visibilityFilter: VisibilityFilter
  activeTool: Tool
  saveStatus: SaveStatus
  loading: boolean
  error: string | null
  lastPublishedAt: string | null
  publishedVersion: number
  canUndo: boolean
  canRedo: boolean
  journal: readonly OperationRecord[]
  dragPreview: { itemId: string; position: NormalizedPosition } | null
  /**
   * Opens the zoo chosen after sign-in (or the local zoo). Can run only once per page load.
   * `repositories` are the Firebase repositories; without them the zoo lives in IndexedDB.
   */
  initialize: (zooId: string, repositories?: ZooRepositoryFactory) => Promise<void>
  setSearch: (search: string) => void
  setVisibilityFilter: (filter: VisibilityFilter) => void
  setSelectedCategoryId: (id: string | null) => void
  setInspectedCategoryId: (id: string | null) => void
  setSelectedItemId: (id: string | null) => void
  setSelectedItemIds: (ids: string[]) => void
  /** Adds the point to the selection or removes it (Shift/Ctrl+click). */
  toggleItemSelection: (id: string) => void
  setActiveTool: (tool: Tool) => void
  createItemAt: (position: NormalizedPosition) => void
  updateItem: (id: string, patch: Partial<MapItem>) => void
  /** Same patch for several points as one undo step. */
  updateItems: (ids: string[], patch: Partial<MapItem> | ((item: MapItem) => Partial<MapItem>)) => void
  moveItem: (id: string, position: NormalizedPosition) => void
  previewMoveItem: (id: string, position: NormalizedPosition) => void
  duplicateSelected: () => void
  deleteSelected: () => void
  createCategory: () => void
  updateCategory: (id: string, patch: Partial<MapCategory>) => void
  updateAllCategories: (patch: Partial<MapCategory>) => void
  createEvent: (input: Omit<CreateEventInput, 'id' | 'now'>) => string
  updateEvent: (id: string, patch: Partial<MapEvent>) => void
  deleteEvent: (id: string) => void
  deleteEvents: (ids: string[]) => void
  beginContinuousEdit: () => void
  endContinuousEdit: () => void
  deleteSelectedCategory: () => void
  undo: () => void
  redo: () => void
  uploadAsset: (file: File, kind: Asset['kind']) => Promise<Asset>
  deleteAsset: (id: string) => Promise<void>
  setBackgroundAsset: (id: string) => void
  setBackgroundFile: (file: File) => Promise<void>
  setBackgroundColor: (color: string) => void
  removeFactIcon: (id: string) => void
  updateMapSettings: (patch: Partial<MapSettings>) => void
  updateProjectLanguages: (defaultLocale: string, enabledLocales: string[]) => void
  /** Throws on invalid input so dialogs can show the problem in place. */
  updateProfile: (patch: UpdateProfileInput['patch']) => void
  importProjectFile: (file: File) => Promise<void>
  exportProject: () => Promise<void>
  saveStartupTemplate: () => Promise<void>
  publish: () => Promise<number>
}

// Local mode: one IndexedDB database per zoo. In the Firebase mode `initialize` gets the
// Firebase repositories from the session instead.
const container = createLocalApplication()
let openedZoo: ZooRepositories | null = null
const zoo = {
  get contentRepository() { return opened().contentRepository },
  get assetRepository() { return opened().assetRepository },
  get publishRepository() { return opened().publishRepository },
}
function opened(): ZooRepositories {
  if (!openedZoo) throw new Error('Es ist kein Zoo geöffnet.')
  return openedZoo
}
const history = new CommandHistory(150)
let saveTimer: ReturnType<typeof setTimeout> | null = null
let pendingSave: MapProject | null = null
let saveInFlight: Promise<void> = Promise.resolve()
let initialized = false

function selection(ids: string | null | readonly string[]) {
  const list = typeof ids === 'string' ? [ids] : ids ? [...new Set(ids)] : []
  return { selectedItemIds: list, selectedItemId: list.length === 1 ? list[0]! : null }
}

// Product defaults for a brand-new zoo: generic categories and icons only, no zoo content.
const defaultCategories: Array<Omit<MapCategory, 'sortOrder'>> = [
  { id: 'animals', name: 'Tiere', type: 'animal', color: '#4F8F64', defaultIconAssetId: 'zooweb-icon-paw', visible: true },
  { id: 'restaurants', name: 'Gastronomie', type: 'restaurant', color: '#2F7D59', defaultIconAssetId: 'zooweb-icon-restaurant', visible: true },
  { id: 'restrooms', name: 'Toiletten', type: 'restroom', color: '#2F79A8', defaultIconAssetId: 'zooweb-icon-restroom', visible: true },
  { id: 'souvenirs', name: 'Souvenirshops', type: 'souvenir', color: '#A66B2E', defaultIconAssetId: 'zooweb-icon-souvenir', visible: true },
  { id: 'entrances', name: 'Ein- und Ausgänge', type: 'entrance', color: '#5D6F7B', defaultIconAssetId: 'zooweb-icon-entrance', visible: true },
]

const builtinIcons: Array<{ id: string; url: string; name: string }> = [
  ...['paw', 'restaurant', 'restroom', 'souvenir', 'entrance'].map((name) => ({ id: `zooweb-icon-${name}`, url: `/zooweb/icons/${name}.png`, name: `${name}.png` })),
  ...['region', 'lifespan', 'weight', 'food'].map((name) => ({ id: `zooweb-fact-${name}`, url: `/zooweb/facts/${name === 'food' ? 'food-type' : name}.png`, name: `${name}.png` })),
]

async function ensureBuiltinIcons() {
  for (const icon of builtinIcons) {
    if (await zoo.assetRepository.get(icon.id)) continue
    const response = await fetch(icon.url)
    if (!response.ok) throw new Error(`Symbol konnte nicht geladen werden: ${icon.name}`)
    const blob = await response.blob()
    await zoo.assetRepository.put({ id: icon.id, blob, name: icon.name, mimeType: blob.type, kind: 'icon', width: 512, height: 512 })
  }
}

function buildDefaultProject(): MapProject {
  let project = createEmptyProject()
  for (const [sortOrder, category] of defaultCategories.entries()) project = createCategory(project, { ...category, sortOrder })
  return project
}

async function imageDimensions(blob: Blob): Promise<{ width: number | null; height: number | null }> {
  try {
    const bitmap = await createImageBitmap(blob)
    const dimensions = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return dimensions
  } catch {
    const url = URL.createObjectURL(blob)
    try {
      return await new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve({ width: image.naturalWidth || null, height: image.naturalHeight || null })
        image.onerror = reject
        image.src = url
      })
    } catch {
      return { width: null, height: null }
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

async function loadAssetUrls(assets: Asset[]) {
  const entries = await Promise.all(assets.map(async (asset) => {
    const stored = await zoo.assetRepository.get(asset.id)
    return [asset.id, stored ? URL.createObjectURL(stored.blob) : ''] as const
  }))
  return Object.fromEntries(entries.filter(([, value]) => value))
}

function download(name: string, contents: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unbekannter Fehler'
}

/**
 * A new zoo gets its map on the first opening by someone who may edit it. Without such a role
 * (e.g. platform access only) say so plainly instead of showing the refused upload of an icon.
 */
export function loadErrorText(error: unknown, creating: boolean): string {
  if (creating && /nicht erlaubt/.test(errorMessage(error))) {
    return 'Dieser Zoo ist noch nicht eingerichtet. Die Karte wird beim ersten Öffnen durch Inhaber, Administratoren oder Bearbeiter angelegt – mit Ihrer Rolle in diesem Zoo (z. B. nur Plattformzugriff) ist das nicht möglich. Nehmen Sie die Einladung an oder lassen Sie sich im Team eintragen.'
  }
  const hint = creating ? 'Die Karte dieses Zoos wird beim ersten Öffnen durch Inhaber, Administratoren oder Bearbeiter angelegt. ' : ''
  return `Fehler beim Laden: ${hint}${errorMessage(error)}`
}

export const useEditorStore = create<EditorState>((set, get) => {
  const syncHistory = () => set({ canUndo: history.canUndo(), canRedo: history.canRedo(), journal: history.getJournal() })

  const saveNow = async (project: MapProject) => {
    set({ saveStatus: 'saving' })
    try {
      await zoo.contentRepository.save(project)
      if (get().project?.updatedAt === project.updatedAt) set({ saveStatus: 'saved' })
    } catch (error) {
      set({ error: `Projekt konnte nicht gespeichert werden: ${errorMessage(error)}`, saveStatus: 'dirty' })
      throw error
    }
  }

  const scheduleSave = (project: MapProject) => {
    if (saveTimer) clearTimeout(saveTimer)
    pendingSave = project
    set({ saveStatus: 'dirty' })
    saveTimer = setTimeout(() => {
      saveTimer = null
      pendingSave = null
      saveInFlight = saveNow(project).catch(() => undefined)
    }, 550)
  }

  /** Writes a scheduled save at once and waits for saves in flight (before publishing). */
  const flushSave = async () => {
    if (saveTimer && pendingSave) {
      clearTimeout(saveTimer)
      saveTimer = null
      const project = pendingSave
      pendingSave = null
      await saveInFlight
      await saveNow(project)
      return
    }
    await saveInFlight
    if (get().saveStatus === 'dirty') throw new Error('Die letzten Änderungen konnten nicht gespeichert werden. Bitte die Meldung beachten und erneut versuchen.')
  }

  const commit = (type: OperationType, entityType: 'project' | 'item' | 'category' | 'event' | 'asset', entityId: string, command: (project: MapProject) => MapProject) => {
    const project = get().project
    if (!project) return
    try {
      const next = history.execute(project, { type, affectedEntityType: entityType, affectedEntityId: entityId }, command)
      set({ project: next, error: null, dragPreview: null })
      scheduleSave(next)
      syncHistory()
    } catch (error) {
      set({ error: errorMessage(error) })
    }
  }

  return {
    project: null,
    assets: [],
    assetUrls: {},
    selectedItemId: null,
    selectedItemIds: [],
    selectedCategoryId: null,
    inspectedCategoryId: null,
    search: '',
    visibilityFilter: 'all',
    activeTool: 'select',
    saveStatus: 'saved',
    loading: true,
    error: null,
    lastPublishedAt: null,
    publishedVersion: 0,
    canUndo: false,
    canRedo: false,
    journal: [],
    dragPreview: null,

    initialize: async (zooId, repositories) => {
      if (initialized) return
      initialized = true
      let creating = false
      try {
        openedZoo = (repositories ?? container).forZoo(zooId)
        const localZoo = !repositories && zooId === LOCAL_ZOO_ID
        // The test-release reset and the demo start template belong to the single local zoo only.
        // Every other zoo starts with the product defaults: generic categories and the built-in icons,
        // copied into the zoo on its first opening.
        if (localZoo) await container.prepareLocalData()
        const projects = await zoo.contentRepository.list()
        let stored: MapProject | null = projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
        if (!stored) {
          creating = true
          let template = localZoo ? await loadStartupTemplate(zoo.assetRepository) : null
          if (!template) {
            await ensureBuiltinIcons()
            template = buildDefaultProject()
          }
          stored = template
        }
        const project = seedProjectTranslations(stored)
        // Write only what is new or was completed on loading; read-only roles can open a zoo, too.
        if (!projects.length || JSON.stringify(project) !== JSON.stringify(stored)) await zoo.contentRepository.save(project)
        creating = false
        const assets = await zoo.assetRepository.list()
        const assetUrls = await loadAssetUrls(assets)
        const latest = await zoo.publishRepository.getLatest(project.id)
        set({ project, assets, assetUrls, ...selection(project.items[0]?.id ?? null), inspectedCategoryId: null, loading: false, lastPublishedAt: latest?.publishedAt ?? null, publishedVersion: latest?.version ?? 0 })
      } catch (error) {
        initialized = false
        set({ loading: false, error: loadErrorText(error, creating) })
      }
    },
    setSearch: (search) => set({ search }),
    setVisibilityFilter: (visibilityFilter) => set({ visibilityFilter }),
    setSelectedCategoryId: (selectedCategoryId) => set({ selectedCategoryId, inspectedCategoryId: selectedCategoryId, ...selection(null), activeTool: 'select' }),
    setInspectedCategoryId: (inspectedCategoryId) => set({ inspectedCategoryId }),
    setSelectedItemId: (selectedItemId) => set({ ...selection(selectedItemId), inspectedCategoryId: null, activeTool: 'select' }),
    setSelectedItemIds: (ids) => set({ ...selection(ids), inspectedCategoryId: null, activeTool: 'select' }),
    toggleItemSelection: (id) => {
      const current = get().selectedItemIds
      set({ ...selection(current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]), inspectedCategoryId: null, activeTool: 'select' })
    },
    setActiveTool: (activeTool) => set({ activeTool }),

    createItemAt: (position) => {
      const project = get().project
      if (!project) return
      const categoryId = get().selectedCategoryId && project.categories.some((category) => category.id === get().selectedCategoryId) ? get().selectedCategoryId! : project.categories[0]?.id
      if (!categoryId) return set({ error: 'Erstellen Sie zuerst eine Kategorie' })
      const itemId = crypto.randomUUID()
      commit('createItem', 'item', itemId, (current) => createItem(current, { id: itemId, categoryId, title: 'Neuer Punkt', position }))
      set({ ...selection(itemId), inspectedCategoryId: null, activeTool: 'select' })
    },
    updateItem: (id, patch) => {
      const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...allowed } = patch
      void _id; void _createdAt; void _updatedAt
      if (Object.keys(allowed).length) commit('updateItem', 'item', id, (project) => updateItem(project, { itemId: id, patch: allowed }))
    },
    updateItems: (ids, patch) => {
      const unique = [...new Set(ids)]
      if (!unique.length) return
      const patchFor = (project: MapProject, itemId: string) => {
        const item = project.items.find((entry) => entry.id === itemId)
        const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...allowed } = typeof patch === 'function' ? (item ? patch(item) : {}) : patch
        void _id; void _createdAt; void _updatedAt
        return allowed
      }
      const apply = (project: MapProject, itemId: string) => {
        const allowed = patchFor(project, itemId)
        return Object.keys(allowed).length ? updateItem(project, { itemId, patch: allowed }) : project
      }
      if (unique.length === 1) return commit('updateItem', 'item', unique[0]!, (project) => apply(project, unique[0]!))
      commit('updateItem', 'project', 'multiple-items', (project) => unique.reduce(apply, project))
    },
    moveItem: (id, position) => commit('moveItem', 'item', id, (project) => moveItem(project, { itemId: id, position })),
    previewMoveItem: (itemId, position) => set({ dragPreview: { itemId, position } }),
    duplicateSelected: () => {
      const ids = get().selectedItemIds
      if (!ids.length) return
      const newIds = ids.map(() => crypto.randomUUID())
      if (ids.length === 1) commit('duplicateItem', 'item', ids[0]!, (project) => duplicateItem(project, { itemId: ids[0]!, id: newIds[0]! }))
      else commit('duplicateItem', 'project', 'multiple-items', (project) => ids.reduce((current, itemId, index) => duplicateItem(current, { itemId, id: newIds[index]! }), project))
      set(selection(newIds))
    },
    deleteSelected: () => {
      const ids = get().selectedItemIds
      if (!ids.length) return
      if (ids.length === 1) commit('deleteItem', 'item', ids[0]!, (project) => deleteItem(project, { itemId: ids[0]! }))
      else commit('deleteItem', 'project', 'multiple-items', (project) => ids.reduce((current, itemId) => deleteItem(current, { itemId }), project))
      set(selection(null))
    },
    createCategory: () => {
      const id = crypto.randomUUID()
      commit('createCategory', 'category', id, (project) => createCategory(project, { id, name: 'Neue Kategorie', type: 'custom', color: '#4F8F64', defaultIconAssetId: null, markerStyle: 'circle', visible: true }))
      set({ selectedCategoryId: id, inspectedCategoryId: id, ...selection(null), activeTool: 'select' })
    },
    updateCategory: (id, patch) => {
      const { id: _id, ...allowed } = patch
      void _id
      if (Object.keys(allowed).length) commit('updateCategory', 'category', id, (project) => updateCategory(project, { categoryId: id, patch: allowed }))
    },
    updateAllCategories: (patch) => {
      const { id: _id, sortOrder: _sortOrder, ...allowed } = patch
      void _id; void _sortOrder
      if (!Object.keys(allowed).length) return
      commit('updateCategory', 'project', 'all-categories', (project) =>
        project.categories.reduce(
          (current, category) => updateCategory(current, { categoryId: category.id, patch: allowed }),
          project,
        ),
      )
    },
    createEvent: (input) => {
      const id = crypto.randomUUID()
      commit('createEvent', 'event', id, (project) => createEvent(project, { ...input, id }))
      return id
    },
    updateEvent: (id, patch) => {
      const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...allowed } = patch
      void _id; void _createdAt; void _updatedAt
      if (Object.keys(allowed).length) commit('updateEvent', 'event', id, (project) => updateEvent(project, { eventId: id, patch: allowed }))
    },
    deleteEvent: (id) => commit('deleteEvent', 'event', id, (project) => deleteEvent(project, { eventId: id })),
    deleteEvents: (ids) => {
      const uniqueIds = [...new Set(ids)]
      if (uniqueIds.length === 0) return
      commit('deletePastEvents', 'event', 'past-events', (project) => deleteEvents(project, { eventIds: uniqueIds }))
    },
    beginContinuousEdit: () => {
      const project = get().project
      if (project) history.beginTransaction(project)
    },
    endContinuousEdit: () => {
      const project = get().project
      if (!project) return
      history.endTransaction(project)
      syncHistory()
    },
    deleteSelectedCategory: () => {
      const categoryId = get().inspectedCategoryId
      if (!categoryId || !get().project?.categories.some((category) => category.id === categoryId)) return
      commit('deleteCategory', 'category', categoryId, (project) => deleteCategory(project, { categoryId, deleteItems: true }))
      set({ selectedCategoryId: null, inspectedCategoryId: null, ...selection(null) })
    },
    undo: () => {
      const project = get().project
      if (!project) return
      history.endTransaction(project)
      const change = history.undo(project)
      if (!change) return
      set({ project: change.project, dragPreview: null })
      scheduleSave(change.project)
      syncHistory()
    },
    redo: () => {
      const project = get().project
      if (!project) return
      history.endTransaction(project)
      const change = history.redo(project)
      if (!change) return
      set({ project: change.project, dragPreview: null })
      scheduleSave(change.project)
      syncHistory()
    },
    uploadAsset: async (file, kind) => {
      const dimensions = kind === 'font' ? { width: null, height: null } : await imageDimensions(file)
      const asset = await zoo.assetRepository.put({ blob: file, name: file.name, mimeType: kind === 'font' ? fontMimeType(file.name) : file.type, kind, ...dimensions })
      const stored = await zoo.assetRepository.get(asset.id)
      set((state) => ({ assets: [asset, ...state.assets], assetUrls: { ...state.assetUrls, [asset.id]: stored ? URL.createObjectURL(stored.blob) : '' } }))
      return asset
    },
    deleteAsset: async (id) => {
      const project = get().project
      if (!project) return
      const used = project.backgroundAssetId === id || project.categories.some((category) => category.defaultIconAssetId === id) || project.items.some((item) => [item, ...(item.members ?? [])].some((entry) => entry.iconAssetId === id || entry.imageAssetId === id || entry.imageAssetIds?.includes(id) || entry.facts.some((fact) => fact.iconAssetId === id)))
      if (used || project.profile?.logoAssetId === id || project.mapSettings.factIcons?.some(icon => icon.id === id) || project.mapSettings.zones?.labels.some(zone => zone.imageAssetId === id) || [project.mapSettings.typography, project.mapSettings.zones?.typography].some(font => font?.regularAssetId === id || font?.boldAssetId === id)) throw new Error('Diese Ressource wird vom Projekt verwendet')
      await zoo.assetRepository.delete(id)
      const url = get().assetUrls[id]
      if (url) URL.revokeObjectURL(url)
      set((state) => ({ assets: state.assets.filter((asset) => asset.id !== id), assetUrls: Object.fromEntries(Object.entries(state.assetUrls).filter(([assetId]) => assetId !== id)) }))
    },
    setBackgroundAsset: (id) => {
      const asset = get().assets.find((entry) => entry.id === id)
      if (!asset) throw new Error('Die ausgewählte Ressource wurde nicht gefunden')
      if (!asset.mimeType.startsWith('image/')) throw new Error('Als Karte kann nur eine Bildressource verwendet werden')
      if (!asset.width || !asset.height) throw new Error('Die Bildgröße konnte nicht ermittelt werden')
      commit('setBackground', 'project', get().project?.id ?? 'project', (project) => setBackground(project, { assetId: asset.id, width: asset.width!, height: asset.height! }))
    },
    setBackgroundFile: async (file) => {
      const asset = await get().uploadAsset(file, 'background')
      get().setBackgroundAsset(asset.id)
    },
    setBackgroundColor: (color) => {
      commit(
        'setBackgroundColor',
        'project',
        get().project?.id ?? 'project',
        (project) => setBackgroundColor(project, { color }),
      )
    },
    removeFactIcon: (id) => commit('updateMapSettings', 'project', get().project?.id ?? 'project', project => removeFactIcon(project, id)),
    updateMapSettings: (patch) => {
      if (!Object.keys(patch).length) return
      commit(
        'updateMapSettings',
        'project',
        get().project?.id ?? 'project',
        (project) => updateMapSettings(project, { patch }),
      )
    },
    updateProjectLanguages: (defaultLocale, enabledLocales) => commit(
      'updateProject',
      'project',
      get().project?.id ?? 'project',
      (project) => updateProjectLanguages(project, { defaultLocale, enabledLocales }),
    ),
    updateProfile: (patch) => {
      const project = get().project
      if (!project) return
      updateProfile(project, { patch })
      commit('updateProfile', 'project', project.id, (current) => updateProfile(current, { patch }))
    },
    importProjectFile: async (file) => {
      const project = await importWithFonts(await file.text(), zoo.assetRepository)
      const assets = await zoo.assetRepository.list()
      const assetUrls = await loadAssetUrls(assets)
      set({ assets, assetUrls })
      await zoo.contentRepository.save(project)
      history.clear()
      set({ project, ...selection(project.items[0]?.id ?? null), selectedCategoryId: null, inspectedCategoryId: null, activeTool: 'select', saveStatus: 'saved', canUndo: false, canRedo: false, journal: [], error: null })
    },
    saveStartupTemplate: async () => {
      const project = get().project
      if (!project) return
      const response = await fetch('/__dev/startup-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-ZooWeb-Template': '1' },
        body: await exportStartupTemplate(project, zoo.assetRepository),
      })
      if (!response.ok) throw new Error(await response.text() || 'Startvorlage konnte nicht gespeichert werden.')
    },

    exportProject: async () => {
      const project = get().project
      if (!project) return
      const safeTitle = project.title.replace(/[^a-zäöüß0-9]+/gi, '-').replace(/^-|-$/g, '').toLocaleLowerCase('de-DE')
      download(`${safeTitle || 'zoo-map'}.json`, await exportWithFonts(project, zoo.assetRepository))
    },
    publish: async () => {
      const project = get().project
      if (!project) throw new Error('Projekt ist nicht geladen')
      if (!project.backgroundAssetId) throw new Error('Laden Sie zuerst eine Hintergrundkarte hoch')
      const font = project.mapSettings.typography
      const zoneFont = project.mapSettings.zones?.typography
      if (zoneFont?.preset === 'custom' && !zoneFont.regularAssetId) throw new Error('Bitte eine Zonenschrift hochladen oder eine integrierte Schrift wählen.')
      if (font?.preset === 'custom' && !font.regularAssetId) throw new Error('Bitte eine Schrift hochladen oder eine integrierte Schrift wählen.')
      for (const id of [font?.regularAssetId, font?.boldAssetId, zoneFont?.regularAssetId, zoneFont?.boldAssetId]) {
        if (id && (await zoo.assetRepository.get(id))?.asset.kind !== 'font') throw new Error('Eine verwendete Schriftdatei fehlt.')
      }
      await flushSave()
      const publication = await zoo.publishRepository.publishDraft(get().project ?? project)
      set({ lastPublishedAt: publication.publishedAt, publishedVersion: publication.version })
      return publication.version
    },
  }
})
