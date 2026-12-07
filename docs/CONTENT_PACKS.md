# Inhaltspakete: Zoo-Karten per Datei füllen

Ein Inhaltspaket ist eine JSON-Datei, die den **Entwurf** eines Zoos in einem Schritt füllt oder ändert: Hintergrundkarte, Kategorien, Punkte, Texte, Übersetzungen, Symbole und Fotos. Gedacht für Menschen und für KI-Werkzeuge (z. B. Claude Code), die aus Vorlagen (Lageplan, Symbolordner, Texte) eine interaktive Karte bauen.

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
  "remove": { "items": ["alter-kiosk"], "categories": [] }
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

`key` (Pflicht), für neue Punkte zusätzlich `category`, `title`, `position`. Optional: `subtitle` (nicht bei Tieren), `description`, `icon` (eigenes Symbol; `null` entfernt es), `images` (ersetzt die Galerie, erstes Bild = Titelbild), `facts` (ersetzt alle Fakten; je Fakt `label`, `value`, optional `key`, `icon`, `translations`), `visible`, `markerOverrides`, `translations`.

Texte ohne `translations` gehören zur Hauptsprache der Karte (meist `de`). `translations` ergänzt weitere Sprachen; vorhandene Übersetzungen anderer Sprachen bleiben erhalten.

### Dateien

- Pfad relativ zur Paketdatei: wird hochgeladen (PNG, JPEG, WebP, GIF, SVG).
- `asset:<id>`: eine Datei, die schon im Zoo liegt (so stehen sie im Export).

### Noch nicht im Paket

Gruppen (mehrere Tiere an einem Punkt), Zonen, Veranstaltungen, Zooprofil, Kartendarstellung. Diese bleiben im Editor.
