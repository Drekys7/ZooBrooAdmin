import { averageFixes, deviations, distanceMetres, fitCalibration, metresPerPixel, pixelsToMetres, project, splitRoute } from './geo.js'
import { openStore } from './store.js'

const L = window.L
const RECORD_MS = 20_000
const RECORD_MAX_MS = 40_000
const MIN_FIXES = 5
const STALE_MS = 10_000
const APP_FILES = ['/', '/style.css', '/app.js', '/geo.js', '/store.js', '/vendor/leaflet.js', '/vendor/leaflet.css']

const $ = (id) => document.getElementById(id)
const metres = (value) => (value < 10 ? value.toFixed(1).replace('.', ',') : Math.round(value)) + ' m'
const clock = (ms) => {
  const seconds = Math.max(0, Math.floor(ms / 1000)), two = (n) => String(n).padStart(2, '0')
  return `${seconds >= 3600 ? `${Math.floor(seconds / 3600)}:` : ''}${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`
}

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter((child) => child !== null && child !== undefined))
  return node
}
const button = (label, onclick, className = '') => element('button', { type: 'button', textContent: label, onclick, className })

let messageTimer
function say(text, duration = 5000) {
  $('message').textContent = text
  $('message').hidden = false
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => { $('message').hidden = true }, duration)
}

const state = {
  /** {id, label, x, y, own?, recordings: []}; the last recording counts. */
  points: [],
  selectedId: null,
  calibration: null,
  fix: null,
  watchId: null,
  /** {pointId, startedAt, fixes} while a point is being recorded. */
  recording: null,
  /** Start time of the running route; identifies its fixes. */
  routeId: null,
  routeFixes: [],
  routeMetres: 0,
  placing: false,
  follow: false,
  /** Fingers on the map: following must not move it away underneath them. */
  touching: false,
}
let mapInfo, store, map, meMarker, accuracyCircle, wakeLock
const markers = new Map()
let routeLayers = []

const toLatLng = ({ x, y }) => L.latLng(-y, x)
const currentRecording = (point) => point.recordings.at(-1)
const recordedPoints = () => state.points.filter(currentRecording)
const pairs = () => recordedPoints().map((point) => ({ x: point.x, y: point.y, lat: currentRecording(point).lat, lng: currentRecording(point).lng }))
const nextPoint = () => state.points.find((point) => !currentRecording(point))
const pointNumber = (point) => state.points.indexOf(point) + 1

// ---------- Map ----------

function setupMap() {
  const bounds = L.latLngBounds(toLatLng({ x: 0, y: mapInfo.height }), toLatLng({ x: mapInfo.width, y: 0 }))
  // No zoom animation: while it runs (250 ms after every pinch) Leaflet ignores the next pinch completely.
  map = L.map('map', { crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomAnimation: false, zoomSnap: 0, minZoom: -6, maxZoom: 4, maxBounds: bounds.pad(0.5) })
  L.imageOverlay(`${mapInfo.base}/${mapInfo.image}`, bounds).addTo(map)
  map.fitBounds(bounds)
  map.setMinZoom(map.getZoom() - 0.5)
  // Twelve times the whole map is plenty for a phone; more only costs memory.
  map.setMaxZoom(map.getZoom() + 3.6)
  const overview = map.getZoom() + 1
  const sizePoints = () => $('map').classList.toggle('overview', map.getZoom() < overview)
  map.on('zoomend', sizePoints); sizePoints()
  new ResizeObserver(() => map.invalidateSize({ pan: false })).observe($('map'))
  map.on('dragstart', () => { state.follow = false })
  for (const type of ['touchstart', 'touchend', 'touchcancel']) {
    $('map').addEventListener(type, (event) => { state.touching = event.touches.length > 0 }, { passive: true, capture: true })
  }
}

function drawPoints() {
  for (const marker of markers.values()) marker.remove()
  markers.clear()
  for (const point of state.points) {
    const selected = point.id === state.selectedId
    const size = selected ? 34 : 28
    const marker = L.marker(toLatLng(point), {
      title: point.label,
      zIndexOffset: selected ? 1000 : 0,
      icon: L.divIcon({ className: 'point-spot', html: `<span class="point${currentRecording(point) ? ' done' : ''}${selected ? ' selected' : ''}">${pointNumber(point)}</span>`, iconSize: [size, size] }),
    })
    marker.on('click', () => { if (!state.recording && !state.placing) select(point.id) })
    markers.set(point.id, marker.addTo(map))
  }
}

function drawMe() {
  const visible = state.calibration && state.fix
  $('locate').hidden = !visible
  if (!visible) {
    meMarker?.remove(); accuracyCircle?.remove()
    meMarker = accuracyCircle = null
    return
  }
  const position = toLatLng(project(state.calibration, state.fix))
  const radius = state.fix.accuracy / metresPerPixel(state.calibration)
  if (!meMarker) {
    accuracyCircle = L.circle(position, { radius, weight: 1, color: '#1769e0', fillOpacity: 0.12, interactive: false }).addTo(map)
    meMarker = L.marker(position, { icon: L.divIcon({ className: 'me', iconSize: [22, 22] }), interactive: false, zIndexOffset: 2000 }).addTo(map)
  }
  meMarker.setLatLng(position)
  accuracyCircle.setLatLng(position).setRadius(radius)
  meMarker.getElement()?.classList.toggle('stale', Date.now() - state.fix.t > STALE_MS)
  if (state.follow && !state.touching) map.panTo(position, { animate: false })
}

function drawRoutes() {
  routeLayers.forEach((layer) => layer.remove())
  routeLayers = []
  if (!state.calibration) return
  for (const [route, fixes] of groupByRoute(state.routeFixes)) {
    for (const segment of splitRoute(fixes)) {
      routeLayers.push(L.polyline(segment.map((fix) => toLatLng(project(state.calibration, fix))),
        { color: route === state.routeId ? '#d81b60' : '#7b1fa2', weight: 4, opacity: 0.75, interactive: false }).addTo(map))
    }
  }
}

function groupByRoute(fixes) {
  const routes = new Map()
  for (const fix of fixes) {
    if (!routes.has(fix.route)) routes.set(fix.route, [])
    routes.get(fix.route).push(fix)
  }
  return routes
}

/** Cheap path while walking: only the last line grows. A pause starts a new line. */
function extendRoute(fix, previous) {
  if (!state.calibration) return
  const last = routeLayers.at(-1)
  if (!last || !previous || fix.t - previous.t > 15_000) drawRoutes()
  else last.addLatLng(toLatLng(project(state.calibration, fix)))
}

function recalibrate() {
  state.calibration = fitCalibration(pairs(), mapInfo)
  drawPoints(); drawRoutes(); drawMe()
}

// ---------- GPS ----------

function startGps() {
  if (state.watchId !== null) return
  state.blocked = false
  if (!navigator.geolocation) { say('Dieser Browser kann den Standort nicht bestimmen.'); return }
  state.watchId = navigator.geolocation.watchPosition((position) => onPosition(position), onPositionError, { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 })
  void navigator.storage?.persist?.()
  void keepScreenOn()
  renderPanel(); renderChip()
}

function onPositionError(error) {
  if (error.code === error.PERMISSION_DENIED) {
    navigator.geolocation.clearWatch(state.watchId)
    state.watchId = null
    state.blocked = true
    if (state.recording) cancelRecording()
    renderPanel()
  }
  renderChip()
}

/** `asked`: answer to an explicit request; it confirms the position even if the phone has no newer fix. */
function onPosition({ coords, timestamp }, asked = false) {
  if (!asked && state.fix?.source === timestamp) return
  const previous = state.routeFixes.at(-1)
  const fix = {
    t: Date.now(), source: timestamp, lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy,
    altitude: coords.altitude, speed: coords.speed, heading: coords.heading,
  }
  state.fix = fix
  if (state.recording) state.recording.fixes.push(fix)
  if (state.routeId) {
    const stored = { ...fix, route: state.routeId }
    const before = previous?.route === state.routeId ? previous : null
    addDistance(fix)
    state.routeFixes.push(stored)
    store.addFix(stored).catch(() => say('Die Route kann nicht gespeichert werden. Ist der Speicher voll?', 10_000))
    extendRoute(stored, before)
  }
  drawMe(); renderChip(); renderLive()
}

async function keepScreenOn() {
  if (state.watchId === null || document.hidden || (wakeLock && !wakeLock.released)) return
  try { wakeLock = await navigator.wakeLock.request('screen') }
  catch { say('Der Bildschirm kann nicht wach gehalten werden. Bitte die automatische Sperre ausschalten.', 8000) }
}

let hiddenSince = null
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenSince = Date.now(); return }
  void keepScreenOn()
  const pause = hiddenSince ? Date.now() - hiddenSince : 0
  hiddenSince = null
  if (pause > 15_000 && (state.routeId || state.recording)) say(`Die Seite war ${clock(pause)} im Hintergrund. In dieser Zeit fehlen GPS-Daten.`, 8000)
})

// ---------- Recording a point ----------

function startRecording(point) {
  startGps()
  if (state.watchId === null) return
  // Phones may stay silent while the position does not change; then the position on arrival counts.
  const arrival = state.fix && Date.now() - state.fix.t < 15_000 ? state.fix : null
  state.recording = { pointId: point.id, startedAt: Date.now(), fixes: [], arrival }
  renderPanel()
}

function cancelRecording() {
  state.recording = null
  renderPanel()
}

async function tickRecording() {
  const { recording } = state
  if (!recording || recording.saving) return
  const elapsed = Date.now() - recording.startedAt
  // Some phones report nothing while nobody moves; ask for a position in that case.
  if (Date.now() - (recording.fixes.at(-1)?.t ?? recording.startedAt) > 2500 && !recording.asking) {
    recording.asking = true
    const done = () => { recording.asking = false }
    navigator.geolocation.getCurrentPosition((position) => { done(); onPosition(position, true) }, done, { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 })
  }
  renderLive()
  if (elapsed < RECORD_MS || (recording.fixes.length < MIN_FIXES && elapsed < RECORD_MAX_MS)) return
  if (recording.fixes.length < MIN_FIXES && recording.arrival) recording.fixes.unshift(recording.arrival)
  if (!recording.fixes.length) {
    cancelRecording()
    say('Zu wenig GPS-Signal. Bitte ein Stück weg von Gebäuden und noch einmal versuchen.', 8000)
    return
  }
  recording.saving = true
  const point = state.points.find((candidate) => candidate.id === recording.pointId)
  point.recordings.push({ startedAt: new Date(recording.startedAt).toISOString(), ...averageFixes(recording.fixes), fixes: recording.fixes })
  try { await store.savePoint(point) } catch {
    point.recordings.pop()
    cancelRecording()
    say('Der Punkt konnte nicht gespeichert werden. Ist der Speicher voll?', 10_000)
    return
  }
  state.recording = null
  navigator.vibrate?.(200)
  recalibrate()
  const next = nextPoint()
  const { accuracy, total } = currentRecording(point)
  say(`Punkt ${pointNumber(point)} gespeichert (±${metres(accuracy)}${total < MIN_FIXES ? `, nur ${total} ${total === 1 ? 'Messung' : 'Messungen'}` : ''}).${next ? ` Weiter zu Punkt ${pointNumber(next)}.` : ' Alle Punkte sind aufgenommen.'}`)
  select(next?.id ?? null)
}

// ---------- Route ----------

const routeKey = () => `route-${mapInfo.id}`

/** Small steps are only the trembling of the signal; they would add up to metres nobody walked. */
function addDistance(fix) {
  state.routeAnchor ??= fix
  const step = distanceMetres(state.routeAnchor, fix)
  if (step < Math.max(6, fix.accuracy * 1.5)) return
  state.routeMetres += step
  state.routeAnchor = fix
}

function toggleRoute() {
  if (state.routeId) {
    state.routeId = null
    localStorage.removeItem(routeKey())
    say('Route gespeichert.')
    drawRoutes()
  } else {
    startGps()
    if (state.watchId === null) return
    state.routeId = new Date().toISOString()
    state.routeMetres = 0
    state.routeAnchor = null
    localStorage.setItem(routeKey(), state.routeId)
  }
  renderPanel()
}

/** Phones reload pages to free memory; a running route goes on afterwards. */
function resumeRoute() {
  const routeId = localStorage.getItem(routeKey())
  if (!routeId) return
  state.routeId = routeId
  state.routeFixes.filter((fix) => fix.route === routeId).forEach(addDistance)
  startGps()
}

// ---------- Panel ----------

function select(id, pan = true) {
  state.selectedId = id
  const point = state.points.find((candidate) => candidate.id === id)
  drawPoints(); renderPanel()
  if (!point || !pan) return
  state.follow = false
  map.invalidateSize({ pan: false })
  if (state.calibration && state.fix && !currentRecording(point)) {
    // The way to the next point: both ends in view.
    map.fitBounds(L.latLngBounds([toLatLng(project(state.calibration, state.fix)), toLatLng(point)]), { padding: [60, 60], maxZoom: map.getMinZoom() + 2 })
  } else map.panTo(toLatLng(point))
}

function renderChip() {
  const chip = $('gps')
  const { fix } = state
  chip.className = 'chip'
  if (state.watchId === null) chip.textContent = 'GPS aus'
  else if (!fix) chip.textContent = 'GPS sucht …'
  else if (Date.now() - fix.t > STALE_MS) { chip.textContent = `GPS seit ${clock(Date.now() - fix.t)} still`; chip.classList.add('fair') }
  else {
    chip.textContent = `GPS ±${metres(fix.accuracy)}`
    chip.classList.add(fix.accuracy <= 10 ? 'good' : fix.accuracy <= 25 ? 'fair' : 'poor')
  }
}

function renderPanel() {
  const panel = $('panel')
  panel.replaceChildren()
  $('crosshair').hidden = !state.placing
  if (state.watchId === null && !state.placing) {
    panel.append(
      element('h2', { textContent: state.blocked ? 'Standort ist gesperrt' : 'Bereit zum Aufnehmen' }),
      element('p', { textContent: state.blocked
        ? 'In den Einstellungen des Browsers den Standort für diese Seite erlauben und am Handy den genauen Standort einschalten.'
        : 'GPS starten und den genauen Standort freigeben.' }),
      button('GPS starten', startGps, 'primary'),
    )
    return
  }
  if (state.placing) {
    panel.append(
      element('h2', { textContent: 'Eigener Punkt' }),
      element('p', { textContent: 'Karte verschieben, bis das Kreuz genau auf dem Standort liegt.' }),
      element('div', { className: 'buttons' }, button('Abbrechen', () => { state.placing = false; renderPanel() }, 'secondary'), button('Punkt setzen', placePoint)),
    )
    return
  }
  const point = state.points.find((candidate) => candidate.id === state.selectedId)
  if (state.recording) {
    panel.append(
      element('h2', { textContent: `${pointNumber(point)} · ${point.label}` }),
      element('p', { id: 'live' }),
      element('progress', { id: 'progress', max: RECORD_MS, value: 0 }),
      button('Abbrechen', cancelRecording, 'secondary'),
    )
  } else if (point) {
    const recorded = currentRecording(point)
    panel.append(
      element('h2', { textContent: `${pointNumber(point)} · ${point.label}` }),
      element('p', { id: 'live' }),
      button(recorded ? 'Noch einmal aufnehmen' : 'Hier speichern', () => startRecording(point), recorded ? 'secondary' : 'primary'),
    )
    if (recorded) panel.append(button('Aufnahme löschen', () => removeRecording(point), 'danger'))
    const next = nextPoint()
    if (recorded && next) panel.append(button(`Weiter zu Punkt ${pointNumber(next)}`, () => select(next.id)))
  } else {
    const next = nextPoint()
    panel.append(element('h2', { textContent: next ? `${recordedPoints().length} von ${state.points.length} Punkten aufgenommen` : 'Alle Punkte sind aufgenommen' }), element('p', { id: 'live' }))
    if (next) panel.append(button(`Weiter zu Punkt ${pointNumber(next)}`, () => select(next.id), 'primary'))
  }
  panel.append(element('div', { className: `route${state.routeId ? ' is-on' : ''}` },
    element('span', { id: 'route-text' }),
    button(state.routeId ? 'Route beenden' : 'Route aufzeichnen', toggleRoute, 'secondary')))
  renderLive()
}

function renderLive() {
  const live = $('live')
  if (live) live.textContent = liveText()
  const { recording } = state
  if (recording && $('progress')) $('progress').value = Math.min(RECORD_MS, Date.now() - recording.startedAt)
  if ($('route-text')) {
    $('route-text').textContent = state.routeId
      ? `● Route läuft · ${clock(Date.now() - Date.parse(state.routeId))} · ${metres(state.routeMetres)}`
      : 'Zeichnet den ganzen Weg auf, auch während Punkte gespeichert werden.'
  }
}

function liveText() {
  const { recording, calibration, fix } = state
  if (recording) {
    const left = Math.ceil((RECORD_MS - (Date.now() - recording.startedAt)) / 1000)
    return `${left > 0 ? `Still stehen bleiben, noch ${left} s` : 'Wartet auf mehr GPS-Signal'} · ${recording.fixes.length} Messungen`
  }
  const point = state.points.find((candidate) => candidate.id === state.selectedId)
  if (!point) {
    const errors = deviations(pairs(), mapInfo).filter((error) => error !== null)
    return errors.length ? `Mittlere Abweichung der Punkte: ${metres(errors.reduce((sum, error) => sum + error, 0) / errors.length)}` : ''
  }
  const recorded = currentRecording(point)
  if (recorded) {
    const error = deviationOf(point)
    return `Aufgenommen: ±${metres(recorded.accuracy)}, ${recorded.used} Messungen${error === null ? '' : ` · weicht ${metres(error)} von den anderen Punkten ab`}`
  }
  if (!calibration || !fix) return `Genau an diese Stelle gehen und ${RECORD_MS / 1000} Sekunden still stehen. Das Handy dabei frei in der Hand halten.`
  const me = project(calibration, fix)
  return `Noch etwa ${metres(pixelsToMetres(calibration, point.x - me.x, point.y - me.y))} laut bisheriger Kalibrierung. Dort ${RECORD_MS / 1000} Sekunden still stehen.`
}

const deviationOf = (point) => deviations(pairs(), mapInfo)[recordedPoints().indexOf(point)] ?? null

async function removeRecording(point) {
  if (!confirm(`Aufnahme von Punkt ${pointNumber(point)} löschen?`)) return
  point.recordings = []
  await store.savePoint(point)
  recalibrate(); renderPanel()
}

async function placePoint() {
  const centre = map.getCenter()
  const x = Math.round(centre.lng * 10) / 10, y = Math.round(-centre.lat * 10) / 10
  if (x < 0 || y < 0 || x > mapInfo.width || y > mapInfo.height) { say('Das Kreuz liegt außerhalb der Karte.'); return }
  const point = { id: `eigen-${Date.now()}`, label: 'Eigener Punkt', x, y, own: true, recordings: [] }
  state.points.push(point)
  await store.savePoint(point)
  state.placing = false
  select(point.id, false)
}

// ---------- Data ----------

function exportData() {
  const routes = [...groupByRoute(state.routeFixes)].map(([startedAt, fixes]) => ({ startedAt, fixes: fixes.map(({ route: _route, ...fix }) => fix) }))
  return JSON.stringify({
    format: 'zoobroo-gps-kalibrierung', version: 1, exportedAt: new Date().toISOString(), device: navigator.userAgent,
    map: { id: mapInfo.id, title: mapInfo.title, width: mapInfo.width, height: mapInfo.height },
    points: state.points.map((point) => ({ ...point, normalized: { x: point.x / mapInfo.width, y: point.y / mapInfo.height } })),
    routes,
  })
}

function fileName(extension) {
  const now = new Date(), two = (n) => String(n).padStart(2, '0')
  return `gps-${mapInfo.id}-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.${extension}`
}

function saveFile() {
  const url = URL.createObjectURL(new Blob([exportData()], { type: 'application/json' }))
  element('a', { href: url, download: fileName('json') }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

// Browsers share .txt but not .json.
const shareable = () => new File([exportData()], fileName('txt'), { type: 'text/plain' })
async function shareFile() {
  try { await navigator.share({ files: [shareable()] }) }
  catch (error) { if (error.name !== 'AbortError') say('Teilen hat nicht geklappt. Bitte „Datei speichern“ verwenden.') }
}

function openData() {
  const errors = deviations(pairs(), mapInfo)
  const recorded = recordedPoints()
  const routes = groupByRoute(state.routeFixes).size
  $('summary').textContent = `${recorded.length} von ${state.points.length} Punkten, ${routes} ${routes === 1 ? 'Route' : 'Routen'} mit ${state.routeFixes.length} Positionen.`
  $('point-list').replaceChildren(...state.points.map((point) => {
    const recording = currentRecording(point), error = recording ? errors[recorded.indexOf(point)] : null
    const status = !recording ? 'offen' : error === null ? `±${metres(recording.accuracy)}` : `±${metres(recording.accuracy)} · Abw. ${metres(error)}`
    const row = button('', () => { if (state.recording) return; $('data').close(); state.placing = false; select(point.id) })
    row.append(element('span', { textContent: `${pointNumber(point)} · ${point.label}` }), element('span', { textContent: status }))
    return element('li', {}, row)
  }))
  $('add-point').disabled = Boolean(state.recording)
  $('wipe').disabled = Boolean(state.recording || state.routeId)
  $('share-file').hidden = !navigator.canShare?.({ files: [shareable()] })
  $('data').showModal()
}

async function wipe() {
  if (!confirm('Wirklich alle Punkte und Routen von diesem Gerät löschen? Vorher die Datei speichern.')) return
  await store.wipe()
  location.reload()
}

async function prepareOffline() {
  if (!('serviceWorker' in navigator) || !window.caches) return
  await navigator.serviceWorker.register('/sw.js')
  const cache = await caches.open('gps-kalibrierung')
  await cache.addAll([...APP_FILES, `${mapInfo.base}/karte.json`, `${mapInfo.base}/${mapInfo.image}`])
  if (navigator.onLine) say('Karte geladen. Sie funktioniert jetzt auch ohne Internet.')
}

// ---------- Start ----------

async function start() {
  const mapId = new URLSearchParams(location.search).get('karte') ?? localStorage.getItem('karte')
  if (!mapId || !/^[a-z0-9-]+$/.test(mapId)) throw new Error('Bitte den vollständigen Link mit der Karte öffnen.')
  const base = `/karten/${mapId}`
  const response = await fetch(`${base}/karte.json`)
  if (!response.ok) throw new Error('Diese Karte wurde nicht gefunden. Bitte den Link prüfen.')
  mapInfo = { ...(await response.json()), base }
  localStorage.setItem('karte', mapId)
  $('title').textContent = mapInfo.title
  document.title = `${mapInfo.title} · GPS-Kalibrierung`

  store = await openStore(mapId)
  const saved = await store.points()
  state.points = [
    ...mapInfo.points.map((point) => ({ ...point, recordings: saved.find((entry) => entry.id === point.id)?.recordings ?? [] })),
    ...saved.filter((entry) => entry.own),
  ]
  state.routeFixes = await store.fixes()
  setupMap(); resumeRoute(); recalibrate()
  select(nextPoint()?.id ?? null, false)

  $('open-data').onclick = openData
  $('close-data').onclick = () => $('data').close()
  $('save-file').onclick = saveFile
  $('share-file').onclick = shareFile
  $('add-point').onclick = () => { $('data').close(); state.placing = true; renderPanel() }
  $('wipe').onclick = wipe
  $('locate').onclick = () => { state.follow = true; drawMe() }
  setInterval(() => { renderChip(); drawMe(); if (state.recording) void tickRecording(); else renderLive() }, 1000)
  prepareOffline().catch(async () => {
    const ready = await window.caches?.match(`${mapInfo.base}/${mapInfo.image}`)
    if (!ready) say('Offline-Speicherung hat nicht geklappt. Bitte mit Internet neu laden.', 8000)
  })
}

start().catch((error) => {
  $('panel').replaceChildren(element('h2', { textContent: 'Karte kann nicht geöffnet werden' }), element('p', { textContent: error.message }))
})
