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
//   4. Writes zoobroo-export.json with the bounds and settings, then restores the layer
//      visibility. The .ai file is never saved by this script.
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

  var settings = showDialog(doc);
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
      paths: paths ? { name: settings.pathName, file: "wege.json", preview: "wege.svg" } : null
    }));
  } catch (error) {
    alert("Export fehlgeschlagen:\n" + error.message + (error.line ? " (Zeile " + error.line + ")" : ""));
    return;
  } finally {
    for (i = 0; i < doc.layers.length; i++) {
      if (doc.layers[i].visible !== savedVisibility[i]) doc.layers[i].visible = savedVisibility[i];
    }
    app.coordinateSystem = savedCoordinateSystem;
  }

  alert("ZooBroo-Export fertig:\n" + outFolder.fsName + "\n\n" + report.join("\n"));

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

    return {
      include: include,
      width: width,
      margin: margin,
      pathName: trim(pathInput.text),
      transparent: transparentBox.value
    };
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
