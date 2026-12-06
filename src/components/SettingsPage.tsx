import { useRef } from 'react'
import { Download, FileUp, Image as ImageIcon, Save } from 'lucide-react'

interface SettingsPageProps {
  mapUrl: string | null
  mapName: string | null
  mapWidth: number | null
  mapHeight: number | null
  onChangeMap: () => void
  onOpenMap: () => void
  onExport: () => void
  onImport: (file: File) => void
  /** Only offered by the local development server. */
  onSaveStartupTemplate?: () => void
}

/** Settings section: background map, data backup and (for now) a pointer to the map-wide settings. */
export function SettingsPage({ mapUrl, mapName, mapWidth, mapHeight, onChangeMap, onOpenMap, onExport, onImport, onSaveStartupTemplate }: SettingsPageProps) {
  const importRef = useRef<HTMLInputElement>(null)
  return (
    <div className="page-frame">
      <div className="settings-page">
        <section className="settings-card" aria-labelledby="settings-map">
          <div><h2 id="settings-map">Karte</h2><p>Hintergrundbild der Zoo-Karte.</p></div>
          <div className="settings-card__body">
            <div className="settings-card__map">
              {mapUrl ? <img src={mapUrl} alt="" /> : <span className="settings-card__thumb" aria-hidden />}
              <span><strong>{mapName ?? 'Noch keine Karte'}</strong><small>{mapWidth && mapHeight ? `${mapWidth} × ${mapHeight} px` : 'Bild in den Ressourcen hochladen oder auswählen'}</small></span>
              <button type="button" className="button" onClick={onChangeMap}><ImageIcon size={15} />{mapUrl ? 'Ändern' : 'Karte wählen'}</button>
            </div>
          </div>
        </section>
        <section className="settings-card" aria-labelledby="settings-display">
          <div><h2 id="settings-display">Sprachen &amp; Darstellung</h2><p>Sprachen, Farben, Kartenform und Zoomgrenzen.</p></div>
          <div className="settings-card__body">
            <p className="settings-card__note">Diese Einstellungen liegen vorerst noch auf der Karte unter „Globale Einstellungen“ und ziehen später hierher um.</p>
            <div className="settings-card__row"><button type="button" className="button" onClick={onOpenMap}>Zur Karte</button></div>
          </div>
        </section>
        <section className="settings-card" aria-labelledby="settings-data">
          <div><h2 id="settings-data">Daten</h2><p>Sicherung des Entwurfs als JSON-Datei.</p></div>
          <div className="settings-card__body">
            <div className="settings-card__row">
              <button type="button" className="button" onClick={onExport}><Download size={15} />Exportieren</button>
              <button type="button" className="button" onClick={() => importRef.current?.click()}><FileUp size={15} />Importieren…</button>
              {onSaveStartupTemplate && <button type="button" className="button" onClick={onSaveStartupTemplate} title="Aktuelle Karte samt Ressourcen als Startvorlage (public/startup-template.json) speichern"><Save size={15} />Als Startvorlage speichern</button>}
            </div>
            <input ref={importRef} hidden type="file" accept="application/json,.json" aria-label="Projektdatei importieren" onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.target.value = '' }} />
            <p className="settings-card__note">Bilder und Symbole bleiben in den Ressourcen; die JSON-Datei enthält nur die Karteninhalte.{onSaveStartupTemplate ? ' „Als Startvorlage speichern“ gibt es nur im lokalen Entwicklungsserver.' : ''}</p>
          </div>
        </section>
      </div>
    </div>
  )
}
