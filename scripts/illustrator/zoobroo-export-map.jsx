// ZooBroo: Kartenexport aus Adobe Illustrator.
//
// Run in Illustrator: Datei > Skripte > Anderes Skript... (Ctrl+F12) and pick this file.
//
// What it does with the active document:
//   1. Shows a dialog: which top-level layers belong on the base map, output width,
//      name of the walkway object, margin, background.
//   2. Temporarily hides the excluded layers and renders the visible art (cropped to
//      the art, not the artboard) to <name>-zoobroo/basemap.png.
//   3. Exports the walkway object (default name "Weg") as polygon rings in normalized
//      image coordinates 0..1 (wege.json) and as a preview SVG over the PNG (wege.svg).
//   4. Renders the full map with all layers to reference.png (same crop and scale).
//   5. Writes markers.json: position, type, name, symbol and text of every object on the
//      chosen marker layers (icons, labels, animal drawings), in pixels of basemap.png,
//      so content packs can place points exactly (docs/CONTENT_PACKS.md).
//   6. Optionally renders every object of chosen layers alone (neighbours hidden) as a
//      transparent PNG, objects/<n>.png with n = position in markers.json: the zoo's own
//      animal drawings and pictograms, used as marker images in a content pack. Objects of
//      area-name layers ("Beschriftungen Areale", or letteringLayers) go to lettering/<n>.png,
//      cropped to the object at the scale of basemap.png: the zoo's own lettering for zones.
//   7. Writes zoobroo-export.json with the bounds and settings, then restores the layer and
//      object visibility. The .ai file is never saved by this script.
//
// Without dialog (automation): set $.global.ZOOBROO_EXPORT = { include: [layer names],
// markerLayers: [layer names], objectImageLayers: [layer names], letteringLayers: [layer names],
// objectImageSize, width,
// margin, pathName, transparent } before running the script. Then nothing is shown and the
// report goes into zoobroo-export.json.
//
// ExtendScript is ES3: no let/const, no JSON object, no Array.prototype.map etc.
// Non-ASCII text is written as \u escapes so the file encoding does not matter.

#target illustrator

(function () {
  if (app.documents.length === 0) {
    alert("Kein Dokument geöffnet.");
    return;
  }

  var doc = app.activeDocument;

  // Layers whose names match are unchecked by default: legend, opening hours, icons, labels.
  // The ZooBroo apps draw these themselves.
  var EXCLUDE_BY_DEFAULT = /^(legende|legend|öffnungszeit|oeffnungszeit|icons?\b|piktogramm|beschriftung|div\.?\s*beschriftung|text|labels?\b)/i;
  // Layers whose objects mark places: icons, labels and the animal drawings.
  var MARKERS_BY_DEFAULT = /^(icons?\b|piktogramm|beschriftung|div\.?\s*beschriftung|tiere|animals?\b|labels?\b)/i;
  // Layers whose objects are pictures worth reusing as marker images.
  var OBJECT_IMAGES_BY_DEFAULT = /^(icons?\b|piktogramm|tiere|animals?\b)/i;
  // Layers with area names: their objects become lettering pictures for zones, cropped to the
  // object (not square) at the scale of basemap.png, so the sizes stay comparable.
  var LETTERING_BY_DEFAULT = /^(beschriftungen?\s+areale|areale|bereiche|zonen?\b|themenwelten)/i;
  var preset = $.global.ZOOBROO_EXPORT;
  var quiet = Boolean(preset);

  var settings = preset ? settingsFromPreset(doc, preset) : showDialog(doc);
  if (!settings) return;

  var outFolder = outputFolder(doc);
  if (!outFolder) return;

  var savedCoordinateSystem = app.coordinateSystem;
  var savedVisibility = [];
  var report = [];
  var i;

  for (i = 0; i < doc.layers.length; i++) savedVisibility.push(doc.layers[i].visible);

  try {
    app.coordinateSystem = CoordinateSystem.DOCUMENTCOORDINATESYSTEM;

    for (i = 0; i < doc.layers.length; i++) doc.layers[i].visible = settings.include[i];

    var art = visibleArtBounds(doc);
    if (!art) throw new Error("Auf den gewählten Ebenen ist nichts sichtbar.");

    // Pixels per point, chosen so that art + margin on both sides is exactly `width` px wide.
    var artWidth = art[2] - art[0];
    var scale = (settings.width - 2 * settings.margin) / artWidth;
    if (scale <= 0) throw new Error("Breite ist kleiner als der doppelte Rand.");
    var padPt = settings.margin / scale;
    var up = art[1] > art[3]; // document y axis points up when top > bottom
    var clip = [
      art[0] - padPt,
      up ? art[1] + padPt : art[1] - padPt,
      art[2] + padPt,
      up ? art[3] - padPt : art[3] + padPt
    ];
    var pixelWidth = Math.round((clip[2] - clip[0]) * scale);
    var pixelHeight = Math.round(Math.abs(clip[3] - clip[1]) * scale);

    var pngFile = new File(outFolder.fsName + "/basemap.png");
    var options = new ImageCaptureOptions();
    options.resolution = 72 * scale;
    options.antiAliasing = true;
    options.transparency = settings.transparent;
    doc.imageCapture(pngFile, clip, options);
    report.push("basemap.png  " + pixelWidth + " × " + pixelHeight + " px");

    // The full map as printed (icons and labels visible), same crop and scale: shows what each
    // marker is, e.g. for a contact sheet (npm run zoo:geo -- sheet).
    for (i = 0; i < doc.layers.length; i++) doc.layers[i].visible = true;
    doc.imageCapture(new File(outFolder.fsName + "/reference.png"), clip, options);
    report.push("reference.png  Gesamtansicht mit Symbolen und Beschriftungen");

    var paths = null;
    if (settings.pathName) {
      var item = findItemByName(doc, settings.pathName);
      if (!item) {
        report.push("Objekt \"" + settings.pathName + "\" nicht gefunden: wege.json und wege.svg fehlen.");
      } else {
        paths = collectRings(item);
        var normalized = normalizeRings(paths.rings, clip);
        writeText(new File(outFolder.fsName + "/wege.json"), toJson({
          kind: "walkable-area",
          source: settings.pathName,
          coordinateSpace: "normalized-image",
          fillRule: paths.evenodd ? "evenodd" : "nonzero",
          rings: normalized
        }));
        writeText(new File(outFolder.fsName + "/wege.svg"), ringsToSvg(normalized, pixelWidth, pixelHeight, paths.evenodd));
        report.push("wege.json / wege.svg  " + normalized.length + " Konturen, " + countPoints(normalized) + " Punkte");
      }
    }

    var markerList = [];
    var markerItems = [];
    var markerModes = [];
    for (i = 0; i < doc.layers.length; i++) {
      if (settings.markers[i]) collectMarkers(doc.layers[i], doc.layers[i].name, clip, pixelWidth, pixelHeight, markerList, markerItems, markerModes, settings.objectImages[i]);
    }
    var imageCount = exportObjectImages(doc, outFolder, markerList, markerItems, markerModes, settings.objectImageSize, scale);
    if (imageCount.square) report.push("objects/  " + imageCount.square + " Einzelbilder (" + settings.objectImageSize + " px)");
    if (imageCount.lettering) report.push("lettering/  " + imageCount.lettering + " Schriftzüge (zugeschnitten, Maßstab wie basemap.png)");
    writeText(new File(outFolder.fsName + "/markers.json"), toJson({
      kind: "zoobroo-markers",
      source: doc.name,
      image: { file: "basemap.png", width: pixelWidth, height: pixelHeight },
      markers: markerList
    }));
    report.push("markers.json  " + markerList.length + " Objekte");

    var included = [];
    var excluded = [];
    for (i = 0; i < doc.layers.length; i++) (settings.include[i] ? included : excluded).push(doc.layers[i].name);

    writeText(new File(outFolder.fsName + "/zoobroo-export.json"), toJson({
      source: doc.name,
      exportedAt: isoNow(),
      image: { file: "basemap.png", width: pixelWidth, height: pixelHeight, transparent: settings.transparent },
      boundsPt: [round(clip[0], 3), round(clip[1], 3), round(clip[2], 3), round(clip[3], 3)],
      marginPx: settings.margin,
      layers: { included: included, excluded: excluded },
      paths: paths ? { name: settings.pathName, file: "wege.json", preview: "wege.svg" } : null,
      markers: { file: "markers.json", count: markerList.length },
      report: report
    }));
  } catch (error) {
    if (quiet) throw error;
    alert("Export fehlgeschlagen:\n" + error.message + (error.line ? " (Zeile " + error.line + ")" : ""));
    return;
  } finally {
    for (i = 0; i < doc.layers.length; i++) {
      if (doc.layers[i].visible !== savedVisibility[i]) doc.layers[i].visible = savedVisibility[i];
    }
    app.coordinateSystem = savedCoordinateSystem;
  }

  if (!quiet) alert("ZooBroo-Export fertig:\n" + outFolder.fsName + "\n\n" + report.join("\n"));

  // ---------------------------------------------------------------- dialog

  function showDialog(document) {
    var dialog = new Window("dialog", "ZooBroo: Karte exportieren");
    dialog.orientation = "column";
    dialog.alignChildren = "fill";

    var layerPanel = dialog.add("panel", undefined, "Ebenen auf der Grundkarte");
    layerPanel.orientation = "column";
    layerPanel.alignChildren = "left";
    var boxes = [];
    for (var n = 0; n < document.layers.length; n++) {
      var layer = document.layers[n];
      var box = layerPanel.add("checkbox", undefined, layer.name);
      box.value = layer.visible && !EXCLUDE_BY_DEFAULT.test(layer.name);
      boxes.push(box);
    }

    var markerPanel = dialog.add("panel", undefined, "Positionen exportieren (markers.json)");
    markerPanel.orientation = "column";
    markerPanel.alignChildren = "left";
    var markerBoxes = [];
    for (var q = 0; q < document.layers.length; q++) {
      var markerBox = markerPanel.add("checkbox", undefined, document.layers[q].name);
      markerBox.value = MARKERS_BY_DEFAULT.test(document.layers[q].name);
      markerBoxes.push(markerBox);
    }

    var imagePanel = dialog.add("panel", undefined, "Objekte als Einzelbilder (objects/, nur mit Position)");
    imagePanel.orientation = "column";
    imagePanel.alignChildren = "left";
    var imageBoxes = [];
    for (var v = 0; v < document.layers.length; v++) {
      var imageBox = imagePanel.add("checkbox", undefined, document.layers[v].name);
      imageBox.value = OBJECT_IMAGES_BY_DEFAULT.test(document.layers[v].name);
      imageBoxes.push(imageBox);
    }

    var optionPanel = dialog.add("panel", undefined, "Ausgabe");
    optionPanel.orientation = "column";
    optionPanel.alignChildren = "left";
    var widthInput = labeledInput(optionPanel, "Breite (px):", "8000");
    var marginInput = labeledInput(optionPanel, "Rand (px):", "32");
    var pathInput = labeledInput(optionPanel, "Wege-Objekt (Name, leer = keins):", "Weg");
    var transparentBox = optionPanel.add("checkbox", undefined, "Transparenter Hintergrund");
    transparentBox.value = false;

    var buttons = dialog.add("group");
    buttons.alignment = "right";
    buttons.add("button", undefined, "Abbrechen", { name: "cancel" });
    buttons.add("button", undefined, "Exportieren", { name: "ok" });

    if (dialog.show() !== 1) return null;

    var width = parseInt(widthInput.text, 10);
    var margin = parseInt(marginInput.text, 10);
    if (!(width >= 256 && width <= 20000)) {
      alert("Breite muss zwischen 256 und 20000 px liegen.");
      return null;
    }
    if (!(margin >= 0) || margin * 2 >= width) margin = 0;

    var include = [];
    var any = false;
    for (var m = 0; m < boxes.length; m++) {
      include.push(boxes[m].value);
      if (boxes[m].value) any = true;
    }
    if (!any) {
      alert("Keine Ebene ausgewählt.");
      return null;
    }

    var markers = [];
    var objectImages = [];
    for (var r = 0; r < markerBoxes.length; r++) {
      markers.push(markerBoxes[r].value);
      objectImages.push(markerBoxes[r].value && imageBoxes[r].value ? imageMode(document.layers[r].name, null) : null);
    }

    return {
      include: include,
      markers: markers,
      objectImages: objectImages,
      objectImageSize: 256,
      width: width,
      margin: margin,
      pathName: trim(pathInput.text),
      transparent: transparentBox.value
    };
  }

  // Settings for automation: layer names instead of check boxes.
  function settingsFromPreset(document, value) {
    var include = [];
    var markers = [];
    var objectImages = [];
    for (var n = 0; n < document.layers.length; n++) {
      var name = document.layers[n].name;
      include.push(value.include ? contains(value.include, name) : document.layers[n].visible && !EXCLUDE_BY_DEFAULT.test(name));
      markers.push(value.markerLayers ? contains(value.markerLayers, name) : MARKERS_BY_DEFAULT.test(name));
      var lettering = value.letteringLayers && contains(value.letteringLayers, name);
      var wanted = lettering || (value.objectImageLayers ? contains(value.objectImageLayers, name) : OBJECT_IMAGES_BY_DEFAULT.test(name));
      objectImages.push(markers[n] && wanted ? imageMode(name, value.letteringLayers || null) : null);
    }
    return {
      include: include,
      markers: markers,
      objectImages: objectImages,
      objectImageSize: value.objectImageSize || 256,
      width: value.width || 8000,
      margin: value.margin === undefined ? 32 : value.margin,
      pathName: value.pathName === undefined ? "Weg" : value.pathName,
      transparent: Boolean(value.transparent)
    };
  }

  // "lettering" (cropped area name) or "square" (marker picture) for a layer whose objects are rendered.
  function imageMode(name, letteringLayers) {
    var lettering = letteringLayers ? contains(letteringLayers, name) : LETTERING_BY_DEFAULT.test(name);
    return lettering ? "lettering" : "square";
  }

  function contains(list, value) {
    for (var n = 0; n < list.length; n++) if (list[n] === value) return true;
    return false;
  }

  function labeledInput(parent, label, value) {
    var row = parent.add("group");
    row.add("statictext", undefined, label);
    var input = row.add("edittext", undefined, value);
    input.characters = 12;
    return input;
  }

  function outputFolder(document) {
    var base = document.name.replace(/\.[^.]+$/, "");
    var folder;
    try {
      folder = document.path && document.path.fsName ? new Folder(document.path.fsName + "/" + base + "-zoobroo") : null;
    } catch (ignored) {
      folder = null;
    }
    if (!folder) folder = Folder.selectDialog("Zielordner für den ZooBroo-Export wählen");
    if (!folder) return null;
    if (!folder.exists && !folder.create()) {
      alert("Ordner konnte nicht angelegt werden:\n" + folder.fsName);
      return null;
    }
    return folder;
  }

  // ---------------------------------------------------------------- bounds

  function visibleArtBounds(document) {
    var result = null;
    for (var n = 0; n < document.layers.length; n++) result = union(result, layerBounds(document.layers[n]));
    return result;
  }

  function layerBounds(layer) {
    if (!layer.visible) return null;
    var result = null;
    var n;
    for (n = 0; n < layer.pageItems.length; n++) result = union(result, itemBounds(layer.pageItems[n]));
    for (n = 0; n < layer.layers.length; n++) result = union(result, layerBounds(layer.layers[n]));
    return result;
  }

  function itemBounds(item) {
    if (item.hidden) return null;
    if (item.typename === "GroupItem") {
      if (item.clipped) {
        // Only the clipping path is visible, whatever the clipped content extends to.
        for (var n = 0; n < item.pageItems.length; n++) {
          var child = item.pageItems[n];
          if (isClippingPath(child)) return child.geometricBounds;
        }
      } else if (item.groupItems.length > 0) {
        // Nested groups may be clipped: measure children one by one.
        var result = null;
        for (var k = 0; k < item.pageItems.length; k++) result = union(result, itemBounds(item.pageItems[k]));
        return result;
      }
    }
    return item.visibleBounds;
  }

  function isClippingPath(item) {
    if (item.typename === "PathItem") return item.clipping;
    if (item.typename === "CompoundPathItem") return item.pathItems.length > 0 && item.pathItems[0].clipping;
    return false;
  }

  function union(a, b) {
    if (!a) return b ? [b[0], b[1], b[2], b[3]] : null;
    if (!b) return a;
    var up = a[1] > a[3];
    return [
      Math.min(a[0], b[0]),
      up ? Math.max(a[1], b[1]) : Math.min(a[1], b[1]),
      Math.max(a[2], b[2]),
      up ? Math.min(a[3], b[3]) : Math.max(a[3], b[3])
    ];
  }

  // ---------------------------------------------------------------- marker positions

  // One entry per top-level object of the layer (and its sublayers); groups report the text
  // they contain, symbols their symbol name, placed images their file name.
  // `items` gets the page item of every entry (same index) and `modes` how it is rendered
  // afterwards: "square" (objects/<n>.png), "lettering" (lettering/<n>.png) or null.
  function collectMarkers(layer, layerName, bounds, width, height, out, items, modes, imageMode) {
    var n;
    for (n = 0; n < layer.pageItems.length; n++) {
      var item = layer.pageItems[n];
      if (item.hidden) continue;
      var box = item.visibleBounds;
      var left = toPixelX(box[0], bounds, width);
      var right = toPixelX(box[2], bounds, width);
      var top = toPixelY(box[1], bounds, height);
      var bottom = toPixelY(box[3], bounds, height);
      var entry = {
        layer: layerName,
        type: item.typename,
        x: round((left + right) / 2, 1),
        y: round((top + bottom) / 2, 1),
        bounds: [round(Math.min(left, right), 1), round(Math.min(top, bottom), 1), round(Math.max(left, right), 1), round(Math.max(top, bottom), 1)]
      };
      if (item.name) entry.name = item.name;
      if (item.typename === "SymbolItem") {
        try { entry.symbol = item.symbol.name; } catch (ignored) {}
      }
      if (item.typename === "PlacedItem") {
        try { entry.file = item.file.name; } catch (ignored) {}
      }
      var text = textOf(item);
      if (text) entry.text = text;
      out.push(entry);
      items.push(imageMode ? item : null);
      modes.push(imageMode || null);
    }
    for (n = 0; n < layer.layers.length; n++) collectMarkers(layer.layers[n], layerName + " / " + layer.layers[n].name, bounds, width, height, out, items, modes, imageMode);
  }

  // Renders each marked object alone: every other layer and every other object of its layer is
  // hidden, so overlapping neighbours (icon clusters) stay out of the picture. Sets entry.image.
  // "square": marker picture, square, longest side `size` px. "lettering": cropped to the object
  // with a small margin, at the pixel scale of basemap.png (`mapScale` px per point).
  function exportObjectImages(document, folder, entries, items, modes, size, mapScale) {
    var targets = [];
    var counts = { square: 0, lettering: 0 };
    for (var n = 0; n < items.length; n++) if (items[n]) targets.push(n);
    if (!targets.length) return counts;
    for (n = 0; n < targets.length; n++) {
      var sub = modes[targets[n]] === "lettering" ? "lettering" : "objects";
      var imageFolder = new Folder(folder.fsName + "/" + sub);
      if (!imageFolder.exists && !imageFolder.create()) throw new Error("Ordner nicht anlegbar: " + imageFolder.fsName);
    }

    // Every object on a layer that has targets; hidden and locked states are restored at the end
    // (locked layers and objects cannot be hidden).
    var touched = [];
    var layerState = [];
    for (n = 0; n < document.layers.length; n++) layerState.push({ visible: document.layers[n].visible, locked: document.layers[n].locked });
    try {
      for (n = 0; n < document.layers.length; n++) document.layers[n].visible = false;
      for (var t = 0; t < targets.length; t++) {
        var layer = topLayer(items[targets[t]]);
        if (layer.visible) continue;
        layer.visible = true;
        layer.locked = false;
        collectLayerItems(layer, touched);
      }
      for (n = 0; n < touched.length; n++) {
        if (touched[n].locked) touched[n].item.locked = false;
        touched[n].item.hidden = true;
      }

      var options = new ImageCaptureOptions();
      options.antiAliasing = true;
      options.transparency = true;
      for (t = 0; t < targets.length; t++) {
        var index = targets[t];
        var item = items[index];
        var lettering = modes[index] === "lettering";
        var bounds = itemBounds(item) || item.visibleBounds;
        var box;
        if (lettering) {
          // Tight crop with 4 px of air, same scale for every name: big names stay bigger.
          box = padBox(bounds, 4 / mapScale);
          if (!(Math.abs(box[2] - box[0]) > 0)) continue;
          options.resolution = Math.min(2400, 72 * mapScale);
        } else {
          // Square picture with the object centred: marker images are square, so tall or wide
          // drawings keep their proportions instead of overflowing the marker.
          box = squareBox(bounds);
          var longest = Math.abs(box[2] - box[0]);
          if (!(longest > 0)) continue;
          options.resolution = Math.min(2400, 72 * size / longest);
        }
        item.hidden = false;
        var name = (lettering ? "lettering/" : "objects/") + (index + 1) + ".png";
        document.imageCapture(new File(folder.fsName + "/" + name), box, options);
        item.hidden = true;
        entries[index].image = name;
        counts[lettering ? "lettering" : "square"]++;
      }
    } finally {
      for (n = 0; n < touched.length; n++) {
        touched[n].item.hidden = touched[n].hidden;
        if (touched[n].locked) touched[n].item.locked = true;
      }
      for (n = 0; n < document.layers.length; n++) {
        document.layers[n].visible = layerState[n].visible;
        document.layers[n].locked = layerState[n].locked;
      }
    }
    return counts;
  }

  function padBox(box, pad) {
    var up = box[1] > box[3];
    return [box[0] - pad, up ? box[1] + pad : box[1] - pad, box[2] + pad, up ? box[3] - pad : box[3] + pad];
  }

  function squareBox(box) {
    var width = Math.abs(box[2] - box[0]);
    var height = Math.abs(box[1] - box[3]);
    var half = Math.max(width, height) / 2;
    var cx = (box[0] + box[2]) / 2;
    var cy = (box[1] + box[3]) / 2;
    var up = box[1] > box[3];
    return [cx - half, up ? cy + half : cy - half, cx + half, up ? cy - half : cy + half];
  }

  function topLayer(item) {
    var layer = item.layer;
    while (layer.parent && layer.parent.typename === "Layer") layer = layer.parent;
    return layer;
  }

  function collectLayerItems(layer, out) {
    for (var n = 0; n < layer.pageItems.length; n++) out.push({ item: layer.pageItems[n], hidden: layer.pageItems[n].hidden, locked: layer.pageItems[n].locked });
    for (n = 0; n < layer.layers.length; n++) collectLayerItems(layer.layers[n], out);
  }

  function textOf(item) {
    if (item.typename === "TextFrame") return trim(String(item.contents).replace(/[\r\n\u0003]+/g, " "));
    if (item.typename !== "GroupItem") return "";
    var parts = [];
    for (var n = 0; n < item.pageItems.length; n++) {
      var part = textOf(item.pageItems[n]);
      if (part) parts.push(part);
    }
    return parts.join(" ");
  }

  function toPixelX(value, bounds, width) {
    return (value - bounds[0]) / (bounds[2] - bounds[0]) * width;
  }

  function toPixelY(value, bounds, height) {
    return (value - bounds[1]) / (bounds[3] - bounds[1]) * height;
  }

  // ---------------------------------------------------------------- walkway geometry

  function findItemByName(document, name) {
    try {
      return document.pageItems.getByName(name);
    } catch (ignored) {
      return null;
    }
  }

  // Returns { rings: [[[x, y], ...], ...], evenodd } in document points.
  function collectRings(item) {
    var rings = [];
    var evenodd = true;
    var first = true;

    function visit(node) {
      if (node.hidden) return;
      var n;
      if (node.typename === "PathItem") {
        if (first) {
          evenodd = node.evenodd;
          first = false;
        }
        var ring = flattenPath(node);
        if (ring.length >= 3) rings.push(ring);
      } else if (node.typename === "CompoundPathItem") {
        for (n = 0; n < node.pathItems.length; n++) visit(node.pathItems[n]);
      } else if (node.typename === "GroupItem") {
        for (n = 0; n < node.pageItems.length; n++) visit(node.pageItems[n]);
      }
    }

    visit(item);
    return { rings: rings, evenodd: evenodd };
  }

  // Bezier segments are sampled; straight segments keep only their end point.
  function flattenPath(path) {
    var points = path.pathPoints;
    var count = points.length;
    var out = [];
    if (count === 0) return out;
    out.push(points[0].anchor);
    var segments = path.closed ? count : count - 1;
    for (var n = 0; n < segments; n++) {
      var a = points[n];
      var b = points[(n + 1) % count];
      var p0 = a.anchor;
      var p1 = a.rightDirection;
      var p2 = b.leftDirection;
      var p3 = b.anchor;
      var straight = same(p0, p1) && same(p2, p3);
      if (!straight) {
        var steps = 8;
        for (var s = 1; s < steps; s++) out.push(cubic(p0, p1, p2, p3, s / steps));
      }
      if (!(path.closed && n === segments - 1)) out.push(p3);
    }
    return out;
  }

  function same(p, q) {
    return Math.abs(p[0] - q[0]) < 0.001 && Math.abs(p[1] - q[1]) < 0.001;
  }

  function cubic(p0, p1, p2, p3, t) {
    var u = 1 - t;
    var a = u * u * u;
    var b = 3 * u * u * t;
    var c = 3 * u * t * t;
    var d = t * t * t;
    return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
  }

  // Maps document points to 0..1 over the exported image; y grows downward like in the app.
  function normalizeRings(rings, bounds) {
    var width = bounds[2] - bounds[0];
    var height = bounds[3] - bounds[1];
    var result = [];
    for (var r = 0; r < rings.length; r++) {
      var ring = [];
      var lastX = null;
      var lastY = null;
      for (var p = 0; p < rings[r].length; p++) {
        var x = round((rings[r][p][0] - bounds[0]) / width, 6);
        var y = round((rings[r][p][1] - bounds[1]) / height, 6);
        if (x === lastX && y === lastY) continue;
        ring.push([x, y]);
        lastX = x;
        lastY = y;
      }
      if (ring.length >= 3) result.push(ring);
    }
    return result;
  }

  function countPoints(rings) {
    var total = 0;
    for (var r = 0; r < rings.length; r++) total += rings[r].length;
    return total;
  }

  function ringsToSvg(rings, width, height, evenodd) {
    var d = [];
    for (var r = 0; r < rings.length; r++) {
      var parts = [];
      for (var p = 0; p < rings[r].length; p++) {
        parts.push((p === 0 ? "M" : "L") + round(rings[r][p][0] * width, 1) + " " + round(rings[r][p][1] * height, 1));
      }
      d.push(parts.join("") + "Z");
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
      'width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + " " + height + '">\n' +
      '  <image href="basemap.png" xlink:href="basemap.png" width="' + width + '" height="' + height + '"/>\n' +
      '  <path d="' + d.join(" ") + '" fill="#ff2d55" fill-opacity="0.45" stroke="#c00030" stroke-width="2" fill-rule="' +
      (evenodd ? "evenodd" : "nonzero") + '"/>\n' +
      "</svg>\n";
  }

  // ---------------------------------------------------------------- output helpers

  function writeText(file, text) {
    file.encoding = "UTF-8";
    file.lineFeed = "Unix";
    if (!file.open("w")) throw new Error("Datei nicht beschreibbar: " + file.fsName);
    file.write(text);
    file.close();
  }

  function toJson(value) {
    if (value === null || value === undefined) return "null";
    if (typeof value === "number") return isFinite(value) ? String(value) : "null";
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "string") return quote(value);
    if (value instanceof Array) {
      var items = [];
      for (var n = 0; n < value.length; n++) items.push(toJson(value[n]));
      return "[" + items.join(",") + "]";
    }
    var fields = [];
    for (var key in value) {
      if (value.hasOwnProperty(key)) fields.push(quote(key) + ":" + toJson(value[key]));
    }
    return "{" + fields.join(",") + "}";
  }

  function quote(text) {
    var out = '"';
    for (var n = 0; n < text.length; n++) {
      var ch = text.charAt(n);
      var code = text.charCodeAt(n);
      if (ch === '"' || ch === "\\") out += "\\" + ch;
      else if (code < 0x20) out += "\\u" + ("000" + code.toString(16)).slice(-4);
      else out += ch;
    }
    return out + '"';
  }

  function round(value, digits) {
    var factor = Math.pow(10, digits);
    return Math.round(value * factor) / factor;
  }

  function trim(text) {
    return String(text).replace(/^\s+|\s+$/g, "");
  }

  function isoNow() {
    var d = new Date();
    function two(v) { return v < 10 ? "0" + v : String(v); }
    return d.getUTCFullYear() + "-" + two(d.getUTCMonth() + 1) + "-" + two(d.getUTCDate()) + "T" +
      two(d.getUTCHours()) + ":" + two(d.getUTCMinutes()) + ":" + two(d.getUTCSeconds()) + "Z";
  }
})();
