/**
 * Offline tools for exact positions (no Firebase, no sign-in):
 *
 *   npm run zoo:geo -- align   <pack.json> --control <passpunkte.json> --out <pack-ausgerichtet.json>
 *   npm run zoo:geo -- preview <pack.json|markers.json> --background <karte.png> --out <vorschau.png>
 *                              [--crop x,y,breite,höhe] [--width 1600] [--labels key|title|none]
 *
 * align:   moves pixel positions measured on another picture (site plan) onto the background with
 *          an affine transform from control points; prints the remaining error per point.
 * preview: draws the positions over the background so a person or an AI can check them; --crop
 *          (background pixels) zooms into a part, --width limits the image size.
 *
 * Formats: docs/CONTENT_PACKS.md.
 */
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { ContentPackSchema, fitAffine, transformContentPack, type ContentPack } from "../src/application";

const ControlFileSchema = z.object({
  /** Size of the target picture (usually the background). */
  target: z.object({ width: z.number().positive(), height: z.number().positive() }).strict(),
  pairs: z.array(z.object({
    label: z.string().optional(),
    from: z.object({ x: z.number().finite(), y: z.number().finite() }).strict(),
    to: z.object({ x: z.number().finite(), y: z.number().finite() }).strict(),
  }).strict()).min(3),
}).strict();

/** Written by scripts/illustrator/zoobroo-export-map.jsx. */
export const MarkersFileSchema = z.object({
  kind: z.literal("zoobroo-markers"),
  image: z.object({ file: z.string(), width: z.number().positive(), height: z.number().positive() }).passthrough(),
  markers: z.array(z.object({
    layer: z.string(),
    type: z.string(),
    name: z.string().optional(),
    symbol: z.string().optional(),
    text: z.string().optional(),
    x: z.number().finite(),
    y: z.number().finite(),
  }).passthrough()),
}).passthrough();

type Spot = { x: number; y: number; label: string; group: string };

function flags(rest: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let index = 0; index < rest.length; index += 2) {
    const name = rest[index]?.replace(/^--/, "");
    if (!name || rest[index + 1] === undefined) throw new Error(`Unvollständige Option: ${rest[index]}`);
    result[name] = rest[index + 1]!;
  }
  return result;
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(resolve(path), "utf8"));
}

async function align(packPath: string, options: Record<string, string>) {
  if (!options.control || !options.out) throw new Error("Aufruf: npm run zoo:geo -- align <pack.json> --control <passpunkte.json> --out <ziel.json>");
  const pack = ContentPackSchema.parse(await readJson(packPath));
  const control = ControlFileSchema.parse(await readJson(options.control));
  const fit = fitAffine(control.pairs);
  for (const [index, entry] of fit.errors.entries()) console.log(`  ${entry.label ?? `Passpunkt ${index + 1}`}: Abweichung ${entry.error.toFixed(1)} px`);
  console.log(`Größte Abweichung ${fit.maxError.toFixed(1)} px${fit.maxError > 15 ? " — bitte Passpunkte prüfen" : ""}`);
  await writeFile(resolve(options.out), `${JSON.stringify(transformContentPack(pack, fit.transform, control.target), null, 2)}\n`);
  console.log(`Ausgerichtetes Paket: ${resolve(options.out)}`);
}

function spotsOf(value: unknown, background: { width: number; height: number }, labels: string): Spot[] {
  const markers = MarkersFileSchema.safeParse(value);
  if (markers.success) {
    const sx = background.width / markers.data.image.width, sy = background.height / markers.data.image.height;
    return markers.data.markers.map((marker, index) => ({
      x: marker.x * sx, y: marker.y * sy, group: marker.layer,
      label: labels === "none" ? "" : marker.text?.trim() || marker.symbol || marker.name || `#${index + 1}`,
    }));
  }
  const pack: ContentPack = ContentPackSchema.parse(value);
  const reference = pack.reference ?? background;
  return (pack.items ?? []).flatMap((item) => {
    if (!item.position) return [];
    const point = "normalized" in item.position
      ? { x: item.position.normalized.x * background.width, y: item.position.normalized.y * background.height }
      : { x: item.position.x * background.width / reference.width, y: item.position.y * background.height / reference.height };
    return [{ ...point, group: item.category ?? "", label: labels === "none" ? "" : labels === "title" ? item.title ?? item.key : item.key }];
  });
}

const COLORS = ["#d62828", "#1d4ed8", "#15803d", "#9333ea", "#c2410c", "#0e7490", "#be185d", "#4d7c0f"];
const escape = (text: string) => text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);

async function preview(inputPath: string, options: Record<string, string>) {
  if (!options.background || !options.out) throw new Error("Aufruf: npm run zoo:geo -- preview <pack.json|markers.json> --background <karte.png> --out <vorschau.png> [--crop x,y,b,h] [--width 1600]");
  const image = sharp(resolve(options.background), { limitInputPixels: false });
  const meta = await image.metadata();
  if (!meta.width || !meta.height) throw new Error("Bildgröße der Hintergrundkarte nicht lesbar.");
  const background = { width: meta.width, height: meta.height };
  const [cx, cy, cw, ch] = options.crop ? options.crop.split(",").map((part) => Math.round(Number(part))) : [0, 0, background.width, background.height];
  if (![cx, cy, cw, ch].every((value) => Number.isFinite(value)) || cw! <= 0 || ch! <= 0) throw new Error("--crop erwartet x,y,breite,höhe in Pixeln der Hintergrundkarte.");
  const crop = { left: Math.max(0, cx!), top: Math.max(0, cy!), width: Math.min(cw!, background.width - Math.max(0, cx!)), height: Math.min(ch!, background.height - Math.max(0, cy!)) };
  const outWidth = Math.min(Number(options.width ?? 1600), crop.width);
  const scale = outWidth / crop.width;
  const outHeight = Math.round(crop.height * scale);
  const spots = spotsOf(await readJson(inputPath), background, options.labels ?? "key");
  const groups = [...new Set(spots.map((spot) => spot.group))];
  const radius = Math.max(4, Math.min(9, outWidth / 200));
  const shapes = spots
    .map((spot) => ({ ...spot, px: (spot.x - crop.left) * scale, py: (spot.y - crop.top) * scale }))
    .filter((spot) => spot.px >= -radius && spot.py >= -radius && spot.px <= outWidth + radius && spot.py <= outHeight + radius)
    .map((spot) => {
      const color = COLORS[groups.indexOf(spot.group) % COLORS.length];
      const label = spot.label ? `<text x="${(spot.px + radius + 3).toFixed(1)}" y="${(spot.py + 4).toFixed(1)}" font-family="Arial, sans-serif" font-size="${Math.round(radius * 1.5)}" font-weight="700" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">${escape(spot.label)}</text>` : "";
      return `<circle cx="${spot.px.toFixed(1)}" cy="${spot.py.toFixed(1)}" r="${radius}" fill="${color}" fill-opacity="0.85" stroke="#fff" stroke-width="2"/><circle cx="${spot.px.toFixed(1)}" cy="${spot.py.toFixed(1)}" r="1.5" fill="#fff"/>${label}`;
    });
  const legend = groups.map((group, index) => `<rect x="10" y="${10 + index * 22}" width="14" height="14" fill="${COLORS[index % COLORS.length]}"/><text x="30" y="${22 + index * 22}" font-family="Arial, sans-serif" font-size="13" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">${escape(group || "ohne Gruppe")}</text>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${outWidth}" height="${outHeight}">${shapes.join("")}${legend.join("")}</svg>`;
  await image.extract(crop).resize(outWidth, outHeight).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toFile(resolve(options.out));
  console.log(`Vorschau ${outWidth} × ${outHeight} px mit ${shapes.length} von ${spots.length} Positionen: ${resolve(options.out)}`);
  console.log(`Ausschnitt ${crop.left},${crop.top},${crop.width},${crop.height} der Karte ${background.width} × ${background.height}; 1 Vorschau-Pixel = ${(1 / scale).toFixed(2)} Karten-Pixel.`);
}

/**
 * Contact sheet: a numbered thumbnail of every marker, cut from the full map (reference.png), so a
 * person or an AI can tell what each object is (WC symbol, giraffe drawing …) by its number.
 */
async function sheet(markersPath: string, options: Record<string, string>) {
  if (!options.image || !options.out) throw new Error("Aufruf: npm run zoo:geo -- sheet <markers.json> --image <reference.png> --out <blatt.png> [--layer <Ebene>] [--size 140] [--columns 8]");
  const file = MarkersFileSchema.parse(await readJson(markersPath));
  const image = sharp(resolve(options.image), { limitInputPixels: false });
  const meta = await image.metadata();
  if (!meta.width || !meta.height) throw new Error("Bildgröße nicht lesbar.");
  const sx = meta.width / file.image.width, sy = meta.height / file.image.height;
  const entries = file.markers.map((marker, index) => ({ marker, number: index + 1 }))
    .filter(({ marker }) => !options.layer || marker.layer === options.layer || marker.layer.startsWith(`${options.layer} / `));
  if (!entries.length) throw new Error("Keine Objekte für diese Auswahl.");
  const size = Number(options.size ?? 140), columns = Number(options.columns ?? 8), caption = 18;
  const source = await image.toBuffer();
  const tiles = await Promise.all(entries.map(async ({ marker, number }) => {
    const bounds = Array.isArray(marker.bounds) ? marker.bounds as number[] : [marker.x - 20, marker.y - 20, marker.x + 20, marker.y + 20];
    const side = Math.max((bounds[2]! - bounds[0]!) * sx, (bounds[3]! - bounds[1]!) * sy, 24) * 1.4;
    const left = Math.max(0, Math.round(marker.x * sx - side / 2)), top = Math.max(0, Math.round(marker.y * sy - side / 2));
    const width = Math.max(1, Math.min(Math.round(side), meta.width! - left)), height = Math.max(1, Math.min(Math.round(side), meta.height! - top));
    const tile = await sharp(source, { limitInputPixels: false }).extract({ left, top, width, height }).resize(size, size, { fit: "contain", background: "#ffffff" }).png().toBuffer();
    return { tile, number, marker };
  }));
  const rows = Math.ceil(tiles.length / columns);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${columns * size}" height="${rows * (size + caption)}">${tiles.map(({ number, marker }, index) => {
    const x = (index % columns) * size, y = Math.floor(index / columns) * (size + caption) + size;
    const hint = escape((marker.text || marker.symbol || marker.name || "").slice(0, 18));
    return `<rect x="${x}" y="${y}" width="${size}" height="${caption}" fill="#18201c"/><text x="${x + 4}" y="${y + 13}" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#fff">#${number} ${hint}</text><rect x="${x}" y="${y - size}" width="${size}" height="${size}" fill="none" stroke="#cfd8d3"/>`;
  }).join("")}</svg>`;
  await sharp({ create: { width: columns * size, height: rows * (size + caption), channels: 3, background: "#ffffff" } })
    .composite([
      ...tiles.map(({ tile }, index) => ({ input: tile, left: (index % columns) * size, top: Math.floor(index / columns) * (size + caption) })),
      { input: Buffer.from(svg), left: 0, top: 0 },
    ])
    .png().toFile(resolve(options.out));
  console.log(`Kontaktbogen mit ${tiles.length} Objekten: ${resolve(options.out)} (Nummern = Position in markers.json, ab 1)`);
}

async function main() {
  const [command, file, ...rest] = process.argv.slice(2).filter((argument) => argument !== "--");
  if (!file || !["align", "preview", "sheet"].includes(command ?? "")) throw new Error("Aufruf: npm run zoo:geo -- <align|preview|sheet> <datei.json> … (siehe docs/CONTENT_PACKS.md)");
  const options = flags(rest);
  if (command === "align") await align(file, options);
  else if (command === "sheet") await sheet(file, options);
  else await preview(file, options);
}

main().then(() => process.exit(0), (error) => {
  console.error(error instanceof z.ZodError ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n") : error instanceof Error ? error.message : error);
  process.exit(1);
});
