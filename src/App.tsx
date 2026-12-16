import { FactIconManager } from './components/FactIconManager'
import { ZooProfileDialog, type ZooProfileDraft } from './components/ZooProfileDialog'
import { ChevronDown, Clock3, Languages, LoaderCircle, Redo2, Smartphone, SquarePen, Undo2, UploadCloud } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityPanel } from './components/ActivityPanel'
import { AppSidebar } from './components/AppSidebar'
import { SECTION_LABELS, usePublicMapUrl, useTeamZoo, type AppSection } from './components/app-sections'
import { PublicMapLink } from './components/PublicMapLink'
import { AssetManager, type AssetView } from './components/AssetManager'
import { ConfirmDialog } from './components/ConfirmDialog'
import { SettingsPage } from './components/SettingsPage'
import { TeamDialog } from './components/TeamDialog'
import { TextsPage } from './components/TextsPage'
import { BulkItemInspector } from './components/BulkItemInspector'
import { CategoryInspector } from './components/CategoryInspector'
import { EventManager } from './components/EventManager'
import { InspectorPanel } from './components/InspectorPanel'
import { GroupInspector } from './components/GroupInspector'
import { groupEntries, itemIconAssetId, itemImageIds } from './domain/groups'
import { ALL_CATEGORIES_ID, LeftSidebar } from './components/LeftSidebar'
import { MapCanvas, type MapFocusRequest } from './components/MapCanvas'
import { ToastRegion, type ToastData } from './components/Toast'
import { useEditorStore } from './store/editorStore'
import { useSessionStore } from './store/sessionStore'
import { useColorEditHistory } from './hooks/useColorEditHistory'
import { localizeCategory, localizeEvent, localizeFact, localizeItem, localizeProfile, localeName, projectProfile, translationCompletion, type MapCategory, type MapEvent, type MapItem } from './domain'
import './styles.css'
import './components/zones.css'
import { validateFont } from './domain/typography'
import { DEFAULT_ZONES, ZoneCategorySchema, ZoneSchema, type Zone } from './domain/zones'
import { ALL_ZONES_ID, ZoneInspector, ZoneSidebar, type ZoneSelection } from './components/ZoneEditor'

type AssetSelectionField = 'factIconAssetId' | 'imageGallery' | 'iconAssetId' | 'categoryIconAssetId' | 'backgroundAssetId' | 'profileLogoAssetId' | 'zoneImageAssetId'

function formatDate(value: string | null) {
  if (!value) return 'Noch nicht veröffentlicht'
  return new Date(value).toLocaleString('de-DE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function App({ zooId }: { zooId: string }) {
  const editor = useEditorStore()
  const teamZoo = useTeamZoo()
  const publicUrl = usePublicMapUrl()
  const [section, setSection] = useState<AppSection>('points')
  const zoneMode = section === 'zones'
  const mapSection = section === 'points' || section === 'zones'
  const [publishOpen, setPublishOpen] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [zoneSelection, setZoneSelection] = useState<ZoneSelection>({ zoneIds: [], category: null })
  const [zoneFilter, setZoneFilter] = useState<string | null>(null)
  const selectedZoneId = zoneSelection.zoneIds.length === 1 ? zoneSelection.zoneIds[0]! : null
  const [addingZone, setAddingZone] = useState(false)
  useColorEditHistory(editor.beginContinuousEdit, editor.endContinuousEdit)
  const [factIconManagerOpen, setFactIconManagerOpen] = useState(false)
  const [assetManagerOpen, setAssetManagerOpen] = useState(false)
  const [assetSelectionField, setAssetSelectionField] = useState<AssetSelectionField | null>(null)
  const [assetTargetFactId, setAssetTargetFactId] = useState<string | null>(null)
  const [assetTargetItemId, setAssetTargetItemId] = useState<string | null>(null)
  const [assetTargetZoneIds, setAssetTargetZoneIds] = useState<string[]>([])
  const [inspectorEntry, setInspectorEntry] = useState<{ rootId: string; entryId: string } | null>(null)
  const [textsEntryId, setTextsEntryId] = useState<string | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleteCategoryDialogOpen, setDeleteCategoryDialogOpen] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)
  const [toasts, setToasts] = useState<ToastData[]>([])
  const [mapFocusRequest, setMapFocusRequest] = useState<MapFocusRequest | null>(null)
  const [phonePreviewRequest, setPhonePreviewRequest] = useState(0)
  const [phonePreviewToggle, setPhonePreviewToggle] = useState(0)
  const [phonePreviewActive, setPhonePreviewActive] = useState(false)
  const [contentLocale, setContentLocale] = useState('de')
  const lastError = useRef<string | null>(null)
  const mapFocusRequestId = useRef(0)
  const sliderInteractionActive = useRef(false)

  const beginSliderInteraction = (target: EventTarget) => {
    if (!(target instanceof HTMLInputElement) || target.type !== 'range' || sliderInteractionActive.current) return
    sliderInteractionActive.current = true
    editor.beginContinuousEdit()
  }

  const endSliderInteraction = () => {
    if (!sliderInteractionActive.current) return
    sliderInteractionActive.current = false
    editor.endContinuousEdit()
  }

  const toast = useCallback((message: string, tone: ToastData['tone'] = 'success') => {
    const id = crypto.randomUUID()
    setToasts((current) => [...current, { id, message, tone }])
    window.setTimeout(() => setToasts((current) => current.filter((entry) => entry.id !== id)), 3500)
  }, [])

  useEffect(() => { void editor.initialize(zooId, useSessionStore.getState().repositories ?? undefined) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (editor.error && editor.error !== lastError.current) {
      lastError.current = editor.error
      toast(editor.error, 'error')
    }
  }, [editor.error, toast])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const editable = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement
      if (event.key === 'Escape') {
        setAddingZone(false)
        if (assetManagerOpen) { setAssetManagerOpen(false); setAssetSelectionField(null) }
        else if (publishOpen) setPublishOpen(false)
        else if (!mapSection) return
        else if (deleteDialogOpen) setDeleteDialogOpen(false)
        else if (deleteCategoryDialogOpen) setDeleteCategoryDialogOpen(false)
        else if (editor.activeTool === 'add') editor.setActiveTool('select')
        else editor.setSelectedItemId(null)
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) editor.redo(); else editor.undo()
      } else if (!editable && mapSection && event.key === 'Delete') {
        if (editor.selectedItemIds.length) { event.preventDefault(); setDeleteDialogOpen(true) }
        else if (editor.inspectedCategoryId && editor.inspectedCategoryId !== ALL_CATEGORIES_ID) { event.preventDefault(); setDeleteCategoryDialogOpen(true) }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [assetManagerOpen, deleteCategoryDialogOpen, deleteDialogOpen, editor, mapSection, publishOpen])

  const project = editor.project
  useEffect(() => {
    if (project && !project.enabledLocales.includes(contentLocale)) setContentLocale(project.defaultLocale)
  }, [contentLocale, project])

  const localizedCategories = useMemo(
    () => project?.categories.map((category) => localizeCategory(category, contentLocale, project.defaultLocale)) ?? [],
    [contentLocale, project],
  )
  const localizedItems = useMemo(
    () => project?.items.map((item) => localizeItem(item, contentLocale, project.defaultLocale)) ?? [],
    [contentLocale, project],
  )
  const localizedEvents = useMemo(
    () => project?.events.map((event) => localizeEvent(event, contentLocale, project.defaultLocale)) ?? [],
    [contentLocale, project],
  )
  const selectedItem = useMemo(() => {
    const item = localizedItems.find((entry) => entry.id === editor.selectedItemId) ?? null
    return item && editor.dragPreview?.itemId === item.id ? { ...item, position: editor.dragPreview.position } : item
  }, [editor.dragPreview, editor.selectedItemId, localizedItems])
  const selectedItems = useMemo(() => {
    const ids = new Set(editor.selectedItemIds)
    return localizedItems.filter((item) => ids.has(item.id))
  }, [editor.selectedItemIds, localizedItems])
  const editAllCategories = editor.inspectedCategoryId === ALL_CATEGORIES_ID
  const selectedCategory = useMemo(
    () => localizedCategories.find((entry) => entry.id === editor.inspectedCategoryId) ?? null,
    [editor.inspectedCategoryId, localizedCategories],
  )

  const updateLocalizedItem = useCallback((id: string, patch: Partial<MapItem>) => {
    const source = project?.items.flatMap(groupEntries).find((item) => item.id === id)
    if (!source) return
    const defaultLocale = project?.defaultLocale ?? 'de'
    const next: Partial<MapItem> = { ...patch }
    const translated = { ...(source.translations?.[contentLocale] ?? {}) }
    for (const key of ['title', 'subtitle', 'description'] as const) {
      if (patch[key] !== undefined) {
        translated[key] = patch[key]
        delete next[key]
      }
    }
    if (patch.facts) {
      next.facts = patch.facts.map((fact) => {
        const original = source.facts.find((entry) => entry.id === fact.id)
        if (!original) return { ...fact, translations: { ...(fact.translations ?? {}), [contentLocale]: { label: fact.label, value: fact.value } } }
        const current = localizeFact(original, contentLocale, defaultLocale)
        const translatedFact = { ...(original.translations?.[contentLocale] ?? {}) }
        if (fact.label !== current.label) translatedFact.label = fact.label
        if (fact.value !== current.value) translatedFact.value = fact.value
        return { ...original, iconAssetId: fact.iconAssetId, translations: { ...(original.translations ?? {}), [contentLocale]: translatedFact } }
      })
    }
    if (Object.keys(translated).length) next.translations = { ...(source.translations ?? {}), [contentLocale]: translated }
    editor.updateItem(id, next)
  }, [contentLocale, editor, project])

  const updateLocalizedCategory = useCallback((id: string, patch: Partial<MapCategory>) => {
    const source = project?.categories.find((category) => category.id === id)
    if (!source) return
    const next = { ...patch }
    if (patch.name !== undefined) {
      next.translations = { ...(source.translations ?? {}), [contentLocale]: { ...(source.translations?.[contentLocale] ?? {}), name: patch.name } }
      delete next.name
    }
    editor.updateCategory(id, next)
  }, [contentLocale, editor, project])

  const translateEventPatch = useCallback((id: string, patch: Partial<MapEvent>): Partial<MapEvent> => {
    const source = project?.events.find((event) => event.id === id)
    if (!source) return patch
    const next = { ...patch }
    const translated = { ...(source.translations?.[contentLocale] ?? {}) }
    for (const key of ['title', 'description', 'location'] as const) {
      if (patch[key] !== undefined) {
        translated[key] = patch[key]
        delete next[key]
      }
    }
    return { ...next, translations: { ...(source.translations ?? {}), [contentLocale]: translated } }
  }, [contentLocale, project])

  const focusItemOnMap = useCallback((itemId: string, zoomIn = false) => {
    const item = project?.items.find((entry) => entry.id === itemId)
    if (!item) return
    mapFocusRequestId.current += 1
    setMapFocusRequest({
      requestId: mapFocusRequestId.current,
      position: item.position,
      zoomIn,
    })
  }, [project])

  const usedAssetIds = useMemo(() => {
    const ids = new Set<string>(project?.mapSettings.factIcons?.map(icon => icon.id) ?? [])
    if (!project) return ids
    if (project.backgroundAssetId) ids.add(project.backgroundAssetId)
    if (project.profile?.logoAssetId) ids.add(project.profile.logoAssetId)
    project.mapSettings.zones?.labels.forEach((zone) => zone.imageAssetId && ids.add(zone.imageAssetId))
    project.categories.forEach((category) => category.defaultIconAssetId && ids.add(category.defaultIconAssetId))
    project.items.flatMap(groupEntries).forEach((item) => {
      if (item.imageAssetId) ids.add(item.imageAssetId)
      item.imageAssetIds?.forEach((id) => ids.add(id))
      if (item.iconAssetId) ids.add(item.iconAssetId)
      item.facts.forEach((fact) => fact.iconAssetId && ids.add(fact.iconAssetId))
    })
    return ids
  }, [project])

  const assetViews: AssetView[] = editor.assets.filter(asset => asset.kind !== 'font').map((asset) => ({
    id: asset.id,
    name: asset.name,
    mimeType: asset.mimeType,
    size: asset.size,
    width: asset.width ?? undefined,
    height: asset.height ?? undefined,
    url: editor.assetUrls[asset.id],
    used: usedAssetIds.has(asset.id),
    kind: asset.kind as AssetView['kind'],
  }))

  const addGroupMember = (id: string) => {
    const current = useEditorStore.getState().project?.items.find((item) => item.id === id)
    if (!current) return
    setInspectorEntry(null)
    editor.updateItem(id, { members: [...(current.members ?? []), {
      id: crypto.randomUUID(), title: 'Neuer Punkt', subtitle: '', description: '',
      facts: [], imageAssetId: null, imageAssetIds: [],
    }] })
    editor.setSelectedItemId(id)
  }

  const uploadForItem = async (files: File[], field: 'imageGallery' | 'iconAssetId', itemId?: string) => {
    const targetId = itemId ?? selectedItem?.id
    const projectId = project?.id
    if (!targetId) return
    try {
      const assets = await Promise.all(files.map((file) => editor.uploadAsset(file, field === 'iconAssetId' ? 'icon' : 'image')))
      const currentProject = useEditorStore.getState().project
      const target = currentProject && currentProject.id === projectId ? currentProject.items.flatMap(groupEntries).find((item) => item.id === targetId) : null
      if (!target) return
      if (field === 'iconAssetId') editor.updateItem(target.id, { iconAssetId: assets[0]?.id ?? null })
      else {
        const currentIds = itemImageIds(target)
        const imageAssetIds = [...currentIds, ...assets.map((asset) => asset.id)]
        editor.updateItem(target.id, { imageAssetId: imageAssetIds[0] ?? null, imageAssetIds })
      }
      toast(assets.length > 1 ? `${assets.length} Fotos wurden hinzugefügt` : 'Ressource wurde hochgeladen und ausgewählt')
    } catch (error) { toast(error instanceof Error ? error.message : 'Fehler beim Hochladen', 'error') }
  }

  const selectAsset = (assetId: string) => {
    const target = project?.items.flatMap(groupEntries).find((item) => item.id === (assetTargetItemId ?? selectedItem?.id))
    if (assetSelectionField === 'backgroundAssetId') {
      editor.setBackgroundAsset(assetId)
    } else if (assetSelectionField === 'profileLogoAssetId') {
      editor.updateProfile({ logoAssetId: assetId })
    } else if (assetSelectionField === 'zoneImageAssetId') {
      setZones({ ...zones, labels: zones.labels.map((zone) => assetTargetZoneIds.includes(zone.id) ? { ...zone, imageAssetId: assetId } : zone) })
    } else if (assetSelectionField === 'categoryIconAssetId') {
      if (editAllCategories) editor.updateAllCategories({ defaultIconAssetId: assetId })
      else if (selectedCategory) editor.updateCategory(selectedCategory.id, { defaultIconAssetId: assetId })
    } else if (assetSelectionField && target) {
      if (assetSelectionField === 'factIconAssetId') {
        editor.updateItem(target.id, { facts: target.facts.map((fact) => fact.id === assetTargetFactId ? { ...fact, iconAssetId: assetId } : fact) })
      } else if (assetSelectionField === 'imageGallery') {
        const currentIds = itemImageIds(target)
        const imageAssetIds = [...currentIds, assetId]
        editor.updateItem(target.id, { imageAssetId: imageAssetIds[0] ?? null, imageAssetIds })
      } else editor.updateItem(target.id, { iconAssetId: assetId })
    }
    setAssetManagerOpen(false)
    setAssetSelectionField(null)
    toast('Ressource ausgewählt')
  }

  const openSection = (next: AppSection) => {
    setPublishOpen(false)
    if (next === 'zones' && section !== 'zones') {
      editor.setSelectedItemId(null)
      editor.setInspectedCategoryId(null)
      editor.setActiveTool('select')
    }
    if (next !== 'zones') setAddingZone(false)
    setSection(next)
  }

  const uploadAssets = (files: File[]) => {
    if (assetManagerOpen && assetSelectionField === 'backgroundAssetId') {
      const file = files[0]
      if (!file) return
      void editor.setBackgroundFile(file).then(() => {
        setAssetManagerOpen(false)
        setAssetSelectionField(null)
        toast('Karte wurde in den Ressourcen gespeichert und ausgewählt')
      }).catch((error) => toast(error instanceof Error ? error.message : 'Fehler beim Hochladen der Karte', 'error'))
      return
    }
    const iconField = assetManagerOpen && (assetSelectionField === 'iconAssetId' || assetSelectionField === 'categoryIconAssetId' || assetSelectionField === 'factIconAssetId')
    void Promise.all(files.map((file) => editor.uploadAsset(file, iconField ? 'icon' : 'image'))).then(() => toast('Ressourcen hochgeladen')).catch((error) => toast(error instanceof Error ? error.message : 'Fehler beim Hochladen', 'error'))
  }

  const deleteAsset = (id: string) => void editor.deleteAsset(id).then(() => toast('Ressource gelöscht')).catch((error) => toast(error instanceof Error ? error.message : 'Fehler beim Löschen', 'error'))

  const publish = async () => {
    if (publishing) return
    setPublishOpen(false)
    setPublishing(true)
    try { const version = await editor.publish(); toast(`Version ${version} wurde veröffentlicht`) } catch (error) { toast(error instanceof Error ? error.message : 'Veröffentlichungsfehler', 'error') } finally { setPublishing(false) }
  }

  if (editor.loading) return <div className="loading-screen"><div className="loading-box"><div className="loading-logo"><img src="/zooweb/icons/paw.png" alt=""/></div><strong>ZooWeb Map Admin</strong><span>Lokales Projekt wird geladen …</span></div></div>
  if (!project) return <div className="loading-screen"><div className="loading-box"><strong>Projekt konnte nicht geöffnet werden</strong><span>{editor.error ?? 'Bitte laden Sie die Anwendung neu'}</span></div></div>

  const backgroundUrl = project.backgroundAssetId ? editor.assetUrls[project.backgroundAssetId] ?? null : null
  const zones = project.mapSettings.zones ?? DEFAULT_ZONES
  const fontNames = Object.fromEntries(editor.assets.filter(asset => asset.kind === 'font').map(asset => [asset.id, asset.name]))
  const uploadFont = async (file: File) => { await validateFont(file); return (await editor.uploadAsset(file, 'font')).id }
  const updateZone = (id: string, patch: Partial<Zone>) => {
    const current = useEditorStore.getState().project?.mapSettings.zones ?? DEFAULT_ZONES
    editor.updateMapSettings({ zones: { ...current, labels: current.labels.map(zone => zone.id === id ? { ...zone, ...patch } : zone) } })
  }
  const setZones = (settings: typeof zones) => editor.updateMapSettings({ zones: settings })
  const pickZone = (id: string, additive = false, focus = false) => {
    if (additive) setZoneSelection((current) => ({ category: null, zoneIds: current.zoneIds.includes(id) ? current.zoneIds.filter((entry) => entry !== id) : [...current.zoneIds, id] }))
    else setZoneSelection({ zoneIds: [id], category: null })
    const zone = zones.labels.find((entry) => entry.id === id)
    if (focus && !additive && zone) setMapFocusRequest({ requestId: ++mapFocusRequestId.current, position: zone.position })
  }
  const pickZoneCategory = (id: string) => { setZoneSelection({ zoneIds: [], category: id }); setZoneFilter(id === ALL_ZONES_ID ? null : id) }
  const addZoneCategory = () => {
    const category = ZoneCategorySchema.parse({ id: crypto.randomUUID(), name: 'Neue Zonenkategorie' })
    setZones({ ...zones, categories: [...(zones.categories ?? []), category] })
    pickZoneCategory(category.id)
  }
  const toggleZoneCategory = (id: string) => {
    if (id === ALL_ZONES_ID) return setZones({ ...zones, enabled: !zones.enabled })
    setZones({ ...zones, categories: (zones.categories ?? []).map((category) => category.id === id ? { ...category, visible: !category.visible } : category) })
  }
  const profile = projectProfile(project)
  const saveProfile = ({ name, openingHours, ...shared }: ZooProfileDraft) => {
    // Name and opening hours belong to the edited language; the main language also keeps the fallback values.
    const translations = { ...(profile.translations ?? {}), [contentLocale]: { ...(profile.translations?.[contentLocale] ?? {}), name: name.trim(), openingHours } }
    editor.updateProfile({ ...shared, translations, ...(contentLocale === project.defaultLocale ? { name: name.trim(), openingHours } : {}) })
    toast('Zooprofil gespeichert')
  }
  const saveLabel = editor.saveStatus === 'saved' ? 'Gespeichert' : editor.saveStatus === 'saving' ? 'Wird gespeichert …' : 'Ungespeicherte Änderungen'
  const sectionDetail: Record<AppSection, string> = {
    points: `${project.items.length} Punkte · ${project.categories.length} Kategorien`,
    zones: `${zones.labels.length} Zonen`,
    texts: (() => {
      const entries = project.items.flatMap(groupEntries)
      return `${entries.length} Punkte · ${entries.filter((entry) => entry.reviewed).length} geprüft`
    })(),
    events: `${project.events.length} ${project.events.length === 1 ? 'Termin' : 'Termine'}`,
    assets: `${assetViews.length} ${assetViews.length === 1 ? 'Datei' : 'Dateien'}`,
    profile: 'Angaben für die Besucherkarte',
    team: teamZoo?.zooName ?? '',
    settings: 'Karte, Darstellung und Daten',
  }

  return (
    <div
      className="app-frame"
      onPointerDownCapture={(event) => beginSliderInteraction(event.target)}
      onPointerUpCapture={endSliderInteraction}
      onPointerCancelCapture={endSliderInteraction}
      onKeyDownCapture={(event) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) {
          beginSliderInteraction(event.target)
        }
      }}
      onKeyUpCapture={endSliderInteraction}
      onBlurCapture={(event) => {
        if (event.target instanceof HTMLInputElement && event.target.type === 'range') endSliderInteraction()
      }}
    >
      <AppSidebar
        section={section}
        onSection={openSection}
        localZooName={profile.name}
        counts={{ points: project.items.length, zones: zones.labels.length, events: project.events.length }}
      />
      <div className="app-main">
      <header className="app-topbar">
        <div className="app-topbar__title"><h1>{SECTION_LABELS[section]}</h1><span>{sectionDetail[section]}</span></div>
        {section !== 'texts' && <label className="topbar-language" title="Sprache der bearbeiteten Inhalte">
          <Languages size={15} />
          <select value={contentLocale} onChange={(event) => setContentLocale(event.target.value)} aria-label="Inhaltssprache">
            {project.enabledLocales.map((locale) => <option key={locale} value={locale}>{locale.toUpperCase()} · {localeName(locale)}{locale !== project.defaultLocale ? ` · ${translationCompletion(locale, project.defaultLocale, project.categories, project.items, project.events)}%` : ''}</option>)}
          </select>
        </label>}
        <div className="app-topbar__history">
          <button className="icon-button" disabled={!editor.canUndo} onClick={editor.undo} title="Rückgängig (Strg+Z)" aria-label="Rückgängig"><Undo2 size={17}/></button>
          <button className="icon-button" disabled={!editor.canRedo} onClick={editor.redo} title="Wiederholen (Strg+Umschalt+Z)" aria-label="Wiederholen"><Redo2 size={17}/></button>
          <button className="icon-button" onClick={() => setActivityOpen((open) => !open)} title={`Verlauf (${editor.journal.length})`} aria-label="Verlauf" aria-pressed={activityOpen}><Clock3 size={17}/></button>
        </div>
        <div className={`save-state ${editor.saveStatus}`}><i/><span>{saveLabel}</span></div>
        {mapSection && <button className="button compact-tool" aria-pressed={phonePreviewActive} onClick={() => setPhonePreviewToggle((request) => request + 1)} title={phonePreviewActive ? 'Zurück zum Karteneditor' : 'Karte so zeigen, wie Besucher sie auf dem Handy sehen'}>{phonePreviewActive ? <><SquarePen size={15}/>Editor</> : <><Smartphone size={15}/>Vorschau</>}</button>}
        {publishing
          ? <button className="button publish is-busy" disabled aria-busy="true" title="Karte, Medien und Kacheln werden für Besucher vorbereitet. Beim ersten Mal oder nach einer neuen Karte kann das etwas dauern."><LoaderCircle size={16} className="spin" aria-hidden="true"/>Wird veröffentlicht …</button>
          : <button className="button publish" aria-expanded={publishOpen} aria-haspopup="dialog" onClick={() => setPublishOpen((open) => !open)}><UploadCloud size={16}/>Veröffentlichen<ChevronDown size={12}/></button>}
        {publishing && <span className="visually-hidden" role="status">Version wird veröffentlicht</span>}
        {publishOpen && <>
          <div className="publish-scrim" onMouseDown={() => setPublishOpen(false)}/>
          <div className="publish-popover" role="dialog" aria-label="Veröffentlichung">
            <div className="publish-popover__live">
              <div><span className="eyebrow">Live für Besucher</span><strong>{editor.publishedVersion ? `Version ${editor.publishedVersion}` : 'Noch nicht veröffentlicht'}</strong>{editor.lastPublishedAt && <small>seit {formatDate(editor.lastPublishedAt)}</small>}</div>
              <span className={`publish-popover__badge${editor.publishedVersion ? '' : ' is-offline'}`}>{editor.publishedVersion ? 'Online' : 'Offline'}</span>
            </div>
            <p>Änderungen am Entwurf sehen Besucher erst nach dem Veröffentlichen.</p>
            <button className="button primary" onClick={publish}>Version {editor.publishedVersion + 1} veröffentlichen</button>
            {publicUrl && <PublicMapLink url={publicUrl} published={editor.publishedVersion > 0}/>}
          </div>
        </>}
      </header>

      <div className="app-content">
      <main className="main-grid" hidden={!mapSection}>
        <div className="content-sidebar">
        {zoneMode ? <ZoneSidebar
          locale={contentLocale}
          defaultLocale={project.defaultLocale}
          settings={zones}
          selection={zoneSelection}
          filter={zoneFilter}
          adding={addingZone}
          onPickCategory={pickZoneCategory}
          onAddCategory={addZoneCategory}
          onToggleCategory={toggleZoneCategory}
          onPickZone={(id, additive) => pickZone(id, additive, true)}
          onClearSelection={() => setZoneSelection({ zoneIds: [], category: null })}
          onAdd={() => setAddingZone(!addingZone)}
        /> : <LeftSidebar
          categories={localizedCategories}
          items={localizedItems}
          selectedItemId={editor.selectedItemId}
          selectedItemIds={editor.selectedItemIds}
          selectedEntryId={inspectorEntry?.rootId === editor.selectedItemId ? inspectorEntry.entryId : null}
          selectedCategoryId={editor.selectedCategoryId}
          inspectedCategoryId={editor.inspectedCategoryId}
          search={editor.search}
          visibility={editor.visibilityFilter}
          activeTool={editor.activeTool}
          onSearch={editor.setSearch}
          onVisibility={editor.setVisibilityFilter}
          onCategory={editor.setSelectedCategoryId}
          onToggleCategory={(id) => { const category = project.categories.find((entry) => entry.id === id); if (category) editor.updateCategory(id, { visible: !category.visible }) }}
          onToggleAllCategories={() => editor.updateAllCategories({ visible: !project.categories.every((category) => category.visible) })}
          onCreateCategory={editor.createCategory}
          onSelectItem={(rootId, memberId, additive) => {
            if (additive && !memberId) { setInspectorEntry(null); editor.toggleItemSelection(rootId); return }
            editor.setSelectedItemId(rootId)
            setInspectorEntry({ rootId, entryId: memberId ?? rootId })
          }}
          onClearSelection={() => editor.setSelectedItemId(null)}
          onFocusItem={focusItemOnMap}
          onAddItem={() => editor.setActiveTool(editor.activeTool === 'add' ? 'select' : 'add')}
        />}
        </div>
        <section className="map-workspace">
          <MapCanvas
            backgroundUrl={backgroundUrl}
            backgroundWidth={project.backgroundWidth ?? 1}
            backgroundHeight={project.backgroundHeight ?? 1}
            backgroundColor={project.backgroundColor}
            mapSettings={project.mapSettings}
            zoneEditMode={zoneMode}
            selectedZoneId={selectedZoneId}
            selectedZoneIds={zoneSelection.zoneIds}
            onSelectZone={(id, options) => pickZone(id, options?.additive)}
            onMoveZone={(id, position) => updateZone(id, { position })}
            fontAssetUrls={editor.assetUrls}
            fontAssetNames={Object.fromEntries(editor.assets.filter(asset => asset.kind === 'font').map(asset => [asset.id, asset.name]))}
            onFontUpload={async file => { await validateFont(file); return (await editor.uploadAsset(file, 'font')).id }}
            items={project.items}
            categories={project.categories}
            events={project.events}
            defaultLocale={project.defaultLocale}
            contentLocale={contentLocale}
            enabledLocales={project.enabledLocales}
            selectedItemId={editor.selectedItemId}
            selectedItemIds={editor.selectedItemIds}
            addMode={zoneMode ? addingZone : editor.activeTool === 'add'}
            focusRequest={mapFocusRequest}
            phonePreviewRequest={phonePreviewRequest}
            phonePreviewToggleRequest={phonePreviewToggle}
            onPhonePreviewChange={setPhonePreviewActive}
            getItemIconUrl={(item, category) => {
              const assetId = itemIconAssetId(item, category)
              return assetId ? editor.assetUrls[assetId] : null
            }}
            getCategoryIconUrl={(category) => category.defaultIconAssetId ? editor.assetUrls[category.defaultIconAssetId] : null}
            getItemImageUrl={(item) => item.imageAssetId ? editor.assetUrls[item.imageAssetId] : null}
            getItemImageUrls={(item) => {
              const ids = item.imageAssetIds?.length ? item.imageAssetIds : item.imageAssetId ? [item.imageAssetId] : []
              return ids.map((id) => editor.assetUrls[id]).filter(Boolean)
            }}
            getFactIconUrl={(fact) => fact.iconAssetId ? editor.assetUrls[fact.iconAssetId] : null}
            onSelect={(id, options) => { if (zoneMode) return; setInspectorEntry(null); if (id && options?.additive) editor.toggleItemSelection(id); else editor.setSelectedItemId(id) }}
            onAddGroupMember={addGroupMember}
            onAdd={position => {
              if (!zoneMode) { editor.createItemAt(position); return }
              const categoryId = zoneFilter && zones.categories?.some((category) => category.id === zoneFilter) ? zoneFilter : undefined
              const zone = { ...ZoneSchema.parse({ id: crypto.randomUUID(), title: 'Neue Zone', position }), ...(categoryId ? { categoryId } : {}) }
              setZones({ ...zones, labels: [...zones.labels, zone] })
              setZoneSelection({ zoneIds: [zone.id], category: null }); setAddingZone(false)
            }}
            onMove={editor.moveItem}
            onDragPreview={editor.previewMoveItem}
            onBackgroundColorChange={editor.setBackgroundColor}
            onMapSettingsChange={editor.updateMapSettings}
            onLanguagesChange={editor.updateProjectLanguages}
            onSettingsEditStart={editor.beginContinuousEdit}
            onSettingsEditEnd={editor.endContinuousEdit}
          />
        </section>
        {zoneMode ? <ZoneInspector
          settings={zones}
          selection={zoneSelection}
          locale={contentLocale}
          defaultLocale={project.defaultLocale}
          maxZoomScale={project.mapSettings.maxZoomScale}
          fontUrls={editor.assetUrls}
          fontNames={fontNames}
          onFontUpload={uploadFont}
          onChange={setZones}
          onChooseImage={(ids) => { setAssetTargetZoneIds(ids); setAssetSelectionField('zoneImageAssetId'); setAssetManagerOpen(true) }}
          onSelectZones={(ids) => setZoneSelection({ zoneIds: ids, category: null })}
          onClear={() => setZoneSelection({ zoneIds: [], category: null })}
          onDuplicate={(id) => {
            const source = zones.labels.find((zone) => zone.id === id)
            if (!source) return
            const zone = { ...source, id: crypto.randomUUID(), title: `${source.title} (Kopie)`, position: { x: Math.min(1, source.position.x + .03), y: Math.min(1, source.position.y + .03) } }
            setZones({ ...zones, labels: [...zones.labels, zone] }); setZoneSelection({ zoneIds: [zone.id], category: null })
          }}
          onDeleteZones={(ids) => { setZones({ ...zones, labels: zones.labels.filter((zone) => !ids.includes(zone.id)) }); setZoneSelection({ zoneIds: [], category: null }); toast(ids.length > 1 ? `${ids.length} Zonen gelöscht` : 'Zone gelöscht', 'info') }}
          onDeleteCategory={(id) => {
            setZones({ ...zones, categories: (zones.categories ?? []).filter((category) => category.id !== id), labels: zones.labels.map(({ categoryId, ...zone }) => categoryId === id ? zone : { ...zone, ...(categoryId ? { categoryId } : {}) }) })
            setZoneSelection({ zoneIds: [], category: null }); setZoneFilter(null)
            toast('Zonenkategorie gelöscht, ihre Zonen bleiben erhalten', 'info')
          }}
        /> : selectedItems.length > 1 ? <BulkItemInspector
            items={selectedItems}
            categories={localizedCategories}
            onUpdate={(patch) => editor.updateItems(editor.selectedItemIds, patch)}
            onDuplicate={() => { const count = selectedItems.length; editor.duplicateSelected(); toast(`${count} Punkte dupliziert`) }}
            onDelete={() => setDeleteDialogOpen(true)}
            onClear={() => editor.setSelectedItemId(null)}
          /> : selectedItem ? <GroupInspector
            focusEntry={inspectorEntry?.rootId === selectedItem.id ? inspectorEntry : undefined}
            onAddMember={addGroupMember}
            onRemoveMember={(parentId, memberId) => {
              const current = useEditorStore.getState().project?.items.find((item) => item.id === parentId)
              if (current) editor.updateItem(parentId, { members: current.members?.filter((member) => member.id !== memberId) })
            }}
            item={selectedItem}
            contentLocale={contentLocale}
            defaultLocale={project.defaultLocale}
            categories={localizedCategories}
            assetUrls={editor.assetUrls}
            factIcons={project.mapSettings.factIcons}
            onManageFactIcons={() => setFactIconManagerOpen(true)}
            onUpdate={updateLocalizedItem}
            onDuplicate={() => { editor.duplicateSelected(); toast('Punkt dupliziert') }}
            onDelete={() => setDeleteDialogOpen(true)}
            onUpload={(files, field, itemId) => void uploadForItem(files, field, itemId)}
            onChooseAsset={(field, itemId, factId) => { setAssetTargetFactId(factId ?? null); setAssetTargetItemId(itemId ?? selectedItem.id); setAssetSelectionField(field); setAssetManagerOpen(true) }}
            onDeselect={() => { setInspectorEntry(null); editor.setSelectedItemId(null) }}
          /> : (selectedCategory || editAllCategories) ? <CategoryInspector
            categories={localizedCategories}
            category={selectedCategory}
            contentLocale={contentLocale}
            defaultLocale={project.defaultLocale}
            editAll={editAllCategories}
            assetUrls={editor.assetUrls}
            onUpdateCategory={updateLocalizedCategory}
            onUpdateAll={editor.updateAllCategories}
            onChooseIcon={() => { setAssetSelectionField('categoryIconAssetId'); setAssetManagerOpen(true) }}
            onDelete={() => setDeleteCategoryDialogOpen(true)}
            onDeselect={() => editor.setInspectedCategoryId(null)}
            zoneThreshold={zones.threshold}
            itemCount={editAllCategories ? project.items.length : project.items.filter((item) => item.categoryId === selectedCategory?.id).length}
            onSelectItems={() => editor.setSelectedItemIds(project.items.filter((item) => editAllCategories || item.categoryId === selectedCategory?.id).map((item) => item.id))}
          /> : <InspectorPanel
            item={null}
            contentLocale={contentLocale}
            defaultLocale={project.defaultLocale}
            categories={localizedCategories}
            assetUrls={editor.assetUrls}
            onUpdate={editor.updateItem}
            onDuplicate={() => {}}
            onDelete={() => {}}
            onUpload={() => {}}
            onChooseAsset={() => {}}
            onDeselect={() => {}}
          />}
      </main>
      {section === 'texts' && <TextsPage
        project={project}
        assetUrls={editor.assetUrls}
        selectedId={textsEntryId}
        onSelect={setTextsEntryId}
        onUpdate={editor.updateItem}
        onShowOnMap={(rootId, entryId) => {
          openSection('points')
          editor.setSelectedItemId(rootId)
          setInspectorEntry({ rootId, entryId })
          focusItemOnMap(rootId, true)
        }}
      />}
      {section === 'events' && <EventManager
        layout="page"
        open
        contentLocale={contentLocale}
        defaultLocale={project.defaultLocale}
        enabledLocales={project.enabledLocales}
        onContentLocaleChange={setContentLocale}
        events={localizedEvents}
        items={localizedItems}
        onCreate={(input) => {
          const id = editor.createEvent({ ...input, translations: { [contentLocale]: { title: input.title, description: input.description, location: input.location } } })
          toast('Veranstaltung erstellt')
          return id
        }}
        onUpdate={(id, patch) => {
          editor.updateEvent(id, translateEventPatch(id, patch))
          toast('Veranstaltung gespeichert')
        }}
        onDelete={(id) => {
          editor.deleteEvent(id)
          toast('Veranstaltung gelöscht', 'info')
        }}
        onDeletePast={(ids) => {
          editor.deleteEvents(ids)
          toast(`${ids.length} vergangene Veranstaltungen gelöscht`, 'info')
        }}
        onPreview={(event) => {
          openSection('points')
          if (event.relatedItemId) focusItemOnMap(event.relatedItemId)
          setPhonePreviewRequest((request) => request + 1)
        }}
        onClose={() => openSection('points')}
      />}
      {section === 'assets' && <AssetManager
        layout="page"
        open
        assets={assetViews}
        onUpload={uploadAssets}
        onDelete={deleteAsset}
        onSelect={() => {}}
        onClose={() => openSection('points')}
      />}
      {section === 'profile' && <ZooProfileDialog
        key={contentLocale}
        layout="page"
        profile={profile}
        localized={localizeProfile(profile, contentLocale, project.defaultLocale)}
        contentLocale={contentLocale}
        defaultLocale={project.defaultLocale}
        items={localizedItems}
        logoUrl={profile.logoAssetId ? editor.assetUrls[profile.logoAssetId] ?? null : null}
        onSave={saveProfile}
        onChooseLogo={() => { setAssetSelectionField('profileLogoAssetId'); setAssetManagerOpen(true) }}
        onRemoveLogo={() => editor.updateProfile({ logoAssetId: null })}
        onClose={() => openSection('points')}
      />}
      {section === 'team' && teamZoo && <TeamDialog layout="page" zoo={teamZoo} onClose={() => openSection('points')}/>}
      {section === 'settings' && <SettingsPage
        mapUrl={backgroundUrl}
        mapName={editor.assets.find((asset) => asset.id === project.backgroundAssetId)?.name ?? null}
        mapWidth={project.backgroundWidth ?? null}
        mapHeight={project.backgroundHeight ?? null}
        onChangeMap={() => { setAssetSelectionField('backgroundAssetId'); setAssetManagerOpen(true) }}
        onOpenMap={() => openSection('points')}
        onExport={async () => { try { await editor.exportProject() } catch (error) { toast(error instanceof Error ? error.message : 'Exportfehler', 'error') } }}
        onImport={async (file) => { try { await editor.importProjectFile(file); toast('Projekt importiert') } catch (error) { toast(error instanceof Error ? error.message : 'Importfehler', 'error') } }}
        onSaveStartupTemplate={import.meta.env.DEV ? async () => { try { await editor.saveStartupTemplate(); toast('Startvorlage gespeichert') } catch (error) { toast(error instanceof Error ? error.message : 'Fehler beim Speichern der Startvorlage', 'error') } } : undefined}
      />}
      </div>
      </div>

      {factIconManagerOpen && <FactIconManager icons={project.mapSettings.factIcons ?? []} assetUrls={editor.assetUrls}
        onClose={() => setFactIconManagerOpen(false)}
        onDelete={editor.removeFactIcon}
        onRename={(id, label) => editor.updateMapSettings({ factIcons: (project.mapSettings.factIcons ?? []).map(icon => icon.id === id ? { ...icon, label } : icon) })}
        onAdd={async (file, label) => {
          const projectId = project.id
          const asset = await editor.uploadAsset(file, 'icon')
          const current = useEditorStore.getState().project
          if (!current || current.id !== projectId) throw new Error('Das Projekt wurde inzwischen gewechselt.')
          editor.updateMapSettings({ factIcons: [...(current.mapSettings.factIcons ?? []), { id: asset.id, label }] })
        }} />}
      <AssetManager
        open={assetManagerOpen}
        assets={assetViews}
        selectionMode={Boolean(assetSelectionField)}
        selectionKind={assetSelectionField === 'backgroundAssetId' ? 'background' : assetSelectionField === 'factIconAssetId' ? 'icon' : undefined}
        accept={assetSelectionField === 'iconAssetId' || assetSelectionField === 'categoryIconAssetId' || assetSelectionField === 'factIconAssetId' ? 'image/png,image/webp,image/svg+xml' : undefined}
        onUpload={uploadAssets}
        onDelete={deleteAsset}
        onSelect={selectAsset}
        onClose={() => { setAssetManagerOpen(false); setAssetSelectionField(null) }}
      />
      <ConfirmDialog
        open={deleteDialogOpen}
        title={selectedItems.length > 1 ? `${selectedItems.length} Punkte löschen?` : `„${selectedItem?.title ?? 'Punkt'}“ löschen?`}
        description={selectedItems.length > 1 ? 'Die ausgewählten Punkte werden aus dem Entwurf gelöscht. Einmal Strg+Z stellt alle wieder her.' : 'Der Punkt wird aus dem Entwurf gelöscht. Die Aktion kann mit Strg+Z rückgängig gemacht werden.'}
        onConfirm={() => { const count = selectedItems.length; editor.deleteSelected(); toast(count > 1 ? `${count} Punkte gelöscht` : 'Punkt gelöscht', 'info') }}
        onClose={() => setDeleteDialogOpen(false)}
      />
      <ConfirmDialog open={deleteCategoryDialogOpen} title={`„${selectedCategory?.name ?? 'Kategorie'}“ löschen?`} description="Die Kategorie und alle zugehörigen Punkte werden aus dem Entwurf gelöscht. Die Aktion kann mit Strg+Z rückgängig gemacht werden." onConfirm={() => { editor.deleteSelectedCategory(); toast('Kategorie gelöscht', 'info') }} onClose={() => setDeleteCategoryDialogOpen(false)}/>
      <ActivityPanel open={activityOpen} entries={editor.journal.map((entry) => ({ id: entry.id, type: entry.type, timestamp: entry.occurredAt, objectId: entry.affectedEntityId }))} onClose={() => setActivityOpen(false)}/>
      <ToastRegion toasts={toasts} dismiss={(id) => setToasts((current) => current.filter((entry) => entry.id !== id))}/>
    </div>
  )
}

export default App
