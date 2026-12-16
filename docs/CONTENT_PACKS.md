# Inhaltspakete: Zoo-Karten per Datei füllen

Ein Inhaltspaket ist eine JSON-Datei, die den **Entwurf** eines Zoos in einem Schritt füllt oder ändert: Hintergrundkarte, Kategorien, Punkte, Zonen (Bereichsnamen), Texte, Übersetzungen, Symbole und Fotos. Gedacht für Menschen und für KI-Werkzeuge (z. B. Claude Code), die aus Vorlagen (Lageplan, Symbolordner, Texte) eine interaktive Karte bauen.

- Einträge werden über ihren `key` gefunden. Derselbe Key bedeutet dasselbe Objekt: ein Paket erneut anzuwenden ändert nur, was sich unterscheidet, und legt nichts doppelt an.
- Es ändern sich nur Felder, die im Paket stehen. Gelöscht wird nur, was unter `remove` steht.
- Alles wird geprüft wie eine Änderung im Editor (Zod-Schemas, `src/application/commands.ts`) und als **eine** Entwurfsrevision gespeichert.
- Veröffentlichen bleibt ein Schritt im Editor.

Code: `src/application/content-pack.ts` (Format, Anwenden, Export), `scripts/zoo-content.ts` (Befehle).

## Befehle

```bash
# Anmeldung: Konto mit Bearbeitungsrechten für den Zoo
set ZOOBROO_EMAIL=…  &  set ZOOBROO_PASSWORD=…      # PowerShell: $env:ZOOBROO_EMAIL = '…'

npm run zoo -- export aktuell.json --zoo <zooId>    # Entwurf als Paket lesen
npm run zoo -- plan   paket.json   --zoo <zooId>    # prüfen und Änderungen zeigen, nichts speichern
npm run zoo -- apply  paket.json   --zoo <zooId>    # Dateien hochladen, Entwurf speichern
```

- `--target emulators` (Standard, `npm run emulators`), `--target hosting` (zoobros-dev aus `.env.hosting`) oder Pfad einer `.env`-Datei.
- Echtes Projekt: Der Web-Schlüssel aus `.env.hosting` ist auf die Websites von Admin und Karte beschränkt; Skripte senden keine Website-Adresse und bekommen `403 PERMISSION_DENIED`. Für die Befehle einen eigenen API-Schlüssel anlegen (ohne Website-Beschränkung, nur Identity Toolkit, Token Service, Cloud Firestore, Cloud Storage for Firebase), in `.env.cli` eintragen (nicht im Repository, Vorlage siehe Kommentar dort) und `--target .env.cli` verwenden.
- `--project <id>`, falls der Zoo mehrere Karten hat (sonst die neueste; ohne Karte wird eine leere angelegt).
- Dateien werden relativ zur Paketdatei gelesen. Eine Datei mit gleichem Namen, gleicher Größe und gleicher Art, die schon im Zoo liegt, wird wiederverwendet statt erneut hochgeladen.
- Ist der Zoo gleichzeitig im Editor geöffnet, fordert der Editor beim nächsten Speichern zum Neuladen auf. Hat jemand im Editor gerade gespeichert, schlägt `apply` mit einem Konflikt fehl: einfach erneut ausführen.

Empfohlener Ablauf: `export` → Paket bearbeiten oder neu schreiben → `plan` → `apply` → im Editor prüfen und veröffentlichen.

## Format (Version 1)

```json
{
  "format": "zoobroo-content-pack",
  "version": 1,
  "reference": { "width": 8000, "height": 6000 },
  "background": { "file": "karte.png" },
  "categories": [
    { "key": "tiere", "name": "Tiere", "type": "animal", "color": "#2F7D59", "icon": "symbole/tatze.svg",
      "showAtZoom": 1.5, "translations": { "en": { "name": "Animals" } } }
  ],
  "items": [
    { "key": "wolf", "category": "tiere", "title": "Wolf", "description": "Rudel im Nordwald.",
      "position": { "x": 2140, "y": 1385 },
      "icon": "symbole/wolf.png", "images": ["fotos/wolf-1.jpg", "fotos/wolf-2.jpg"],
      "facts": [{ "label": "Herkunft", "value": "Europa", "translations": { "en": { "label": "Origin", "value": "Europe" } } }],
      "translations": { "en": { "title": "Wolf", "description": "Pack in the northern forest." } } }
  ],
  "zoneSettings": { "enabled": true, "threshold": 1 },
  "zoneCategories": [
    { "key": "themenwelten", "name": "Themenwelten", "hideAtZoom": 1.4,
      "appearance": { "textColor": "#FFFFFF", "backgroundColor": "#2F5D46" } }
  ],
  "zones": [
    { "key": "afrika", "title": "Afrika-Savanne", "category": "themenwelten", "position": { "x": 4100, "y": 3100 },
      "translations": { "en": { "title": "African savannah" } } }
  ],
  "remove": { "items": ["alter-kiosk"], "categories": [], "zones": [], "zoneCategories": [] }
}
```

Unbekannte Felder werden abgelehnt (Tippfehler fallen sofort auf).

### Positionen

- **Pixel** `{ "x": 2140, "y": 1385 }`: bezogen auf `reference` (Breite × Höhe des Bildes, auf dem gemessen wurde). Ohne `reference` gilt die Größe der Hintergrundkarte (aus `background` oder der vorhandenen).
- **Anteilig** `{ "normalized": { "x": 0.2675, "y": 0.2308 } }`: 0…1 von links oben.
- Gemessen wird der **Ankerpunkt** des Symbols, wie er auf der Karte sitzen soll. Stammen die Pixel aus einem anderen Bild als der Hintergrundkarte (anderer Ausschnitt oder Maßstab), müssen sie vorher umgerechnet werden.

### Kategorien (`categories[]`)

`key` (Pflicht), für neue Kategorien zusätzlich `name`. Optional: `type` (`animal`, `restaurant`, `restroom`, `souvenir`, `entrance`, `custom`), `color`, `icon` (Standardsymbol), `markerStyle` (`image`, `circle`, `pin`), `iconScale`, `iconContentScale`, `iconBackgroundColor`, `colorizeIcon`, `outlineEnabled`, `outlineWidth`, `outlineColor`, `shadowEnabled`, `shadowBlur`, `shadowOpacity`, `shadowColor`, `showAtZoom` (ab welcher Zoomstufe die Punkte erscheinen, 1 = Gesamtansicht; `null` = wieder automatisch), `visible`, `sortOrder`, `translations`.

### Punkte (`items[]`)

`key` (Pflicht), für neue Punkte zusätzlich `category`, `title`, `position`. Optional: `subtitle` (nicht bei Tieren), `description`, `icon` (eigenes Symbol; `null` entfernt es), `images` (ersetzt die Galerie, erstes Bild = Titelbild), `imageCredits` (Bildnachweis je Bild aus `images`, gleicher Dateipfad als Schlüssel: `{ "author", "source", "license", "licenseUrl", "changes" }`, Links mit `https://`; erscheint in der Besucherkarte unter dem Foto – bei CC BY / CC BY-SA Pflicht), `coverFocusX` (Bildausschnitt des Titelbilds in der kleinen Karte: `-1` linker Rand, `0` Mitte, `1` rechter Rand; `null` = Mitte), `facts` (ersetzt alle Fakten; je Fakt `label`, `value`, optional `key`, `icon`, `translations`), `visible`, `markerOverrides`, `translations`, `textSource` (nur in der Admin, wird nicht veröffentlicht: Herkunft der Texte für den Bereich „Texte“ – `"zoo-website"` von der Website des Zoos, `"zoobroo"` vom Entwicklungsteam verfasst, `"zoo"` vom Zoo geliefert; `null` entfernt die Angabe).

Texte ohne `translations` gehören zur Hauptsprache der Karte (meist `de`). `translations` ergänzt weitere Sprachen; vorhandene Übersetzungen anderer Sprachen bleiben erhalten.

### Zonen (`zoneSettings`, `zoneCategories[]`, `zones[]`)

Zonen sind Bereichsnamen auf der Karte (Themenwelten, Areale). Besucher sehen sie in der Gesamtansicht; beim Hineinzoomen verschwinden sie und die Punkte erscheinen.

- `zoneSettings`: `enabled` (Zonen überhaupt zeigen), `threshold` (gemeinsamer Umschaltpunkt, 1 = Gesamtansicht), `hideOverlapping` (Standard `false`: alle Zonen erscheinen und verschwinden gemeinsam; `true`: überdeckende Namen warten auf mehr Zoom, siehe unten). Sollen alle Zonen gleichzeitig verschwinden und alle Punkte gleichzeitig erscheinen: nur `threshold` setzen, Zonenkategorien `"hideAtZoom": null`, Punktkategorien `"showAtZoom": null`.
- `zoneCategories[]`: `key` (Pflicht), für neue zusätzlich `name`. Optional `visible`, `hideAtZoom` (bis zu welcher Zoomstufe die Zonen der Kategorie sichtbar sind; `null` = gemeinsamer Umschaltpunkt), `appearance`.
- `zones[]`: `key` (Pflicht), für neue zusätzlich `title` und `position` (Mitte des Namens, wie bei Punkten). Optional `category` (Key einer Zonenkategorie; `null` nimmt die Zone aus ihrer Kategorie), `visible`, `appearance`, `translations` (`{ "en": { "title": "…" } }`), `image` und `imageHeight` (siehe unten).
- **Schriftzug als Bild:** `"image": "lettering/40.png"` zeigt statt des Textschilds den eigenen Schriftzug des Zoos (transparentes PNG, z. B. mit Sponsorenlogo), `"imageHeight": 24` seine Höhe auf dem Bildschirm in Pixeln (12–160, Standard 32). `title` bleibt Pflicht: Suche, Vorlesefunktion und Tooltip nutzen ihn. `"image": null` schaltet zurück auf Text. Das Bild gilt für alle Sprachen.
- `appearance`: `textColor`, `backgroundColor`, `borderColor` (`#RRGGBB`), `fontSize` (10–72), für Schriftzüge als Bild `imageOutlineWidth` (Kontur entlang der Form des Bildes in Pixeln, 0–6; ohne Angabe oder 0 = keine) und `imageOutlineColor` (`#RRGGBB`, Standard Weiß). Ersetzt die bisherige eigene Darstellung ganz; `null` entfernt sie. Schrift und übrige Darstellung aller Zonen bleiben im Editor („Alle Zonen“).
- `remove.zones`, `remove.zoneCategories`: Zonen der gelöschten Kategorie bleiben erhalten, ohne Kategorie (wie im Editor).
- **Reihenfolge = Priorität** (nur mit `hideOverlapping: true`): Zonennamen behalten auf dem Bildschirm ihre Größe. Würden sich zwei Namen überdecken (auf dem Handy in der Gesamtansicht häufig), zeigt die Karte den früheren und blendet den anderen aus, bis beim Hineinzoomen Platz ist. Große Themenwelten daher zuerst, kleine Orte zuletzt. Neue Zonen werden hinten angefügt; vorhandene behalten ihren Platz.

**Wichtig:** Sobald es sichtbare Zonen gibt, erscheinen Punkte einer Kategorie **ohne** `showAtZoom` erst nach dem gemeinsamen Umschaltpunkt. Kategorien, die schon in der Gesamtansicht sichtbar sein sollen (z. B. Gastronomie, Eingänge), bekommen daher `"showAtZoom": 0.1`.

### Dateien

- Pfad relativ zur Paketdatei: wird hochgeladen (PNG, JPEG, WebP, GIF, SVG).
- `asset:<id>`: eine Datei, die schon im Zoo liegt (so stehen sie im Export).

## Exakte Positionen

### Aus Adobe Illustrator (bevorzugt)

`scripts/illustrator/zoobroo-export-map.jsx` (Datei → Skripte → Anderes Skript) schreibt neben die `.ai`-Datei einen Ordner `<name>-zoobroo/`:

- `basemap.png`: Hintergrundkarte ohne Symbole und Beschriftungen (für den Editor),
- `reference.png`: dieselbe Karte mit allen Ebenen, gleicher Ausschnitt und Maßstab,
- `markers.json`: jedes Objekt der Positionsebenen (Symbole, Beschriftungen, Tierzeichnungen) mit Ebene, Typ, Name, Symbolname, Text, Mittelpunkt `x`/`y` und `bounds` in Pixeln von `basemap.png`,
- `wege.json`/`wege.svg`: Wegeflächen,
- `objects/<n>.png`: jedes Objekt der gewählten Ebenen einzeln, freigestellt (transparent, quadratisch, 256 px; Nachbarn ausgeblendet). `n` ist die Position in `markers.json`, dort steht der Pfad als `image`. So werden die **eigenen Zeichnungen und Piktogramme des Zoos** zu Markern: im Paket `"icon": "objects/93.png"` beim Punkt bzw. als Standardsymbol der Kategorie, dazu `"markerStyle": "image"` und `"colorizeIcon": false`.

Werden die Tierzeichnungen als Marker benutzt, gehört ihre Ebene **nicht** in `basemap.png` (sonst erscheinen sie doppelt). Marker haben eine feste Bildschirmgröße: mit `iconScale` (Bild-Marker: 1 ≈ 73 px) und `showAtZoom` so einstellen, dass die Gesamtansicht nicht überfüllt ist.

Die Pixel aus `markers.json` passen direkt in ein Paket mit `"reference": { "width": …, "height": … }` aus `markers.json` → `image`. Ohne Dialog (Automatisierung): vor dem Skript `$.global.ZOOBROO_EXPORT = { pathName: "Weg" }` setzen (optional `include`, `markerLayers`, `objectImageLayers`, `objectImageSize`, `width`, `margin`, `transparent`). Aus PowerShell über COM, im bereits geöffneten Dokument (es wird weder gespeichert noch geschlossen):

```powershell
$ai = New-Object -ComObject Illustrator.Application
$ai.DoJavaScript('$.global.ZOOBROO_EXPORT = { include: ["Wasser", "Flächen"], objectImageLayers: ["Tiere"] }; $.evalFile(new File("C:/…/scripts/illustrator/zoobroo-export-map.jsx"));')
```

Beschriftungen, deren Text außerhalb der Karte steht (mit Hinweislinie), markieren nicht den Ort selbst: die Position am Ziel der Linie bzw. am Symbol daneben ablesen (`reference.png`).

Bereichsnamen (z. B. Ebene „Beschriftungen Areale“) werden zu Zonen: Text aus `markers.json` → `title` (Schreibweise aus `reference.png` übernehmen, Zeilenumbrüche entfernen), Mittelpunkt → `position`. Die Ebene gehört dann nicht in `basemap.png`.

Mit `letteringLayers: ["Beschriftungen Areale"]` (bzw. automatisch bei Ebenen namens „Beschriftungen Areale“, „Areale“, „Zonen“, „Themenwelten“, wenn Einzelbilder gewählt sind) schreibt das Skript jeden Bereichsnamen als `lettering/<n>.png`: eng zugeschnitten, transparent, im Maßstab von `basemap.png` (große Namen bleiben größer). Im Paket als `image` der Zone, `imageHeight` z. B. proportional zur Höhe in `markers.json` (`bounds`).

### Prüfwerkzeuge (offline, ohne Anmeldung)

```bash
# Kontaktbogen: jedes Objekt als nummeriertes Vorschaubild, um es zu erkennen (#12 = WC, #40 = Giraffe …)
npm run zoo:geo -- sheet markers.json --image reference.png --out bogen.png [--layer "Icons WC etc."] [--size 140] [--columns 8]

# Vorschau: Positionen eines Pakets oder von markers.json über der Karte; --crop zoomt (Pixel der Karte)
npm run zoo:geo -- preview paket.json --background basemap.png --out vorschau.png [--crop 2000,300,1800,1200] [--width 1600] [--labels key|title|none]

# Ausrichten: Positionen aus einem anderen Bild (Lageplan) über Passpunkte auf die Hintergrundkarte umrechnen
npm run zoo:geo -- align paket.json --control passpunkte.json --out paket-ausgerichtet.json
```

`passpunkte.json`: mindestens drei gut erkennbare Punkte (Gebäudeecken, Wegkreuzungen) aus verschiedenen Ecken der Karte, jeweils im Quell- und im Zielbild:

```json
{ "target": { "width": 8000, "height": 4778 },
  "pairs": [ { "label": "Haupteingang", "from": { "x": 812, "y": 1440 }, "to": { "x": 2650, "y": 4402 } }, … ] }
```

`align` gibt die Abweichung je Passpunkt aus; über etwa 15 px stimmt meist ein Passpunkt nicht.

### Ablauf für eine KI

1. Illustrator-Export erzeugen (oder bei reinen Bildern Passpunkte bestimmen).
2. `sheet` je Positionsebene erzeugen und die Bilder ansehen: Nummer → Bedeutung (Symbolart, Tierart, Beschriftung).
3. Paket schreiben: Kategorien, Punkte mit `position` aus `markers.json` (Pixel, `reference` = Bildgröße), Texte; Symbole und Fotos als Dateien.
4. `preview` (ganze Karte und Ausschnitte mit `--crop`) ansehen und Positionen korrigieren.
5. `npm run zoo -- plan`, dann `apply`; im Editor prüfen und veröffentlichen.

### Noch nicht im Paket

Gruppen (mehrere Tiere an einem Punkt), Veranstaltungen, Zooprofil, Kartendarstellung (auch Schrift und gemeinsame Darstellung der Zonen). Diese bleiben im Editor.
