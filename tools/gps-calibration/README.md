# GPS-Kalibrierung (Werkzeug für vor Ort)

Eigene kleine Website, unabhängig von Admin und Besucherkarte: kein gemeinsamer Code, keine gemeinsamen Daten, eigene Hosting-Site `zoobros-dev-gps`. Sie misst, welche GPS-Position zu welchem Pixel einer 2D-Karte gehört.

## Ablauf

1. Link mit Karte öffnen (`https://zoobros-dev-gps.web.app/?karte=<id>`), „GPS starten“.
2. Zum markierten Punkt gehen, „Hier speichern“, 20 s still stehen. Danach zeigt die Seite den nächsten Punkt.
3. Ab zwei Punkten erscheint die eigene Position auf der Karte. „Abweichung“ = Abstand zwischen der Messung und der Stelle, die die übrigen Punkte vorhersagen.
4. „Route aufzeichnen“ speichert jede GPS-Position, auch während Punkte aufgenommen werden.
5. „Daten“ → „Datei speichern“ oder „Teilen“.

Alles liegt in der IndexedDB des Handys. Der Bildschirm muss an bleiben, im Hintergrund liefert der Browser kein GPS.

## Neue Karte

`public/karten/<id>/` mit `karte.webp` und `karte.json`:

```json
{ "id": "<id>", "title": "Testkarte", "image": "karte.webp", "width": 1077, "height": 805,
  "points": [{ "id": "p1", "label": "Haupteingang", "x": 315.5, "y": 499.4 }] }
```

`"distorted": true` für gezeichnete Karten, die nicht maßstäblich sind. `x`/`y` sind Pixel des Bildes, die Reihenfolge ist der Rundgang. `id` nur aus `a-z`, `0-9`, `-`; für nicht öffentliche Karten eine zufällige wählen, denn wer den Link kennt, sieht die Karte. Der Ordner `public/karten/` ist nicht in Git.

**Achtung:** Die Dateien werden beim Ausliefern vollständig ersetzt. Fehlt eine Karte lokal, verschwindet sie auch online.

## Datei (`zoobroo-gps-kalibrierung`, Version 1)

- `points[]`: `x`, `y` (Pixel), `normalized` (0…1 wie in der Admin-Karte), `recordings[]` mit `lat`, `lng`, `accuracy`, `spread` und allen Einzelmessungen; die letzte Aufnahme gilt.
- `routes[]`: `startedAt` und `fixes[]` (`t`, `lat`, `lng`, `accuracy`, …).

## Befehle

```powershell
node --test tools/gps-calibration/geo.test.mjs
npx firebase deploy --only hosting --config tools/gps-calibration/firebase.json --project zoobros-dev
```

Die Rechnung (`public/geo.js`) nutzt bis vier Punkte Verschiebung, Drehung und einen Maßstab, ab fünf eine affine Abbildung. Mit `distorted` biegt ab acht Punkten zusätzlich ein geglätteter Thin-Plate-Spline die Karte örtlich.
