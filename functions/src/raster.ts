import sharp from "sharp";
import { RASTER_PREVIEW_WIDTH, RASTER_TILE_SIZE, rasterZoomOffset } from "../../src/application/server-publishing";

export type RasterFile = { path: string; bytes: Buffer; contentType: string };

/** Rasters cut before transparency support have "preview.jpg" and no name in raster.json. */
export const RASTER_PREVIEW_FILE = "preview.webp";
export const LEGACY_RASTER_PREVIEW_FILE = "preview.jpg";

/**
 * Cuts the map background into the tiles the visitor map loads: level `zoomOffset` is full
 * resolution, every level below halves it, level 0 fits into one 512 px tile. Plus a small WebP
 * preview shown while tiles load (WebP keeps transparency: outside the drawn map the page shows the
 * map's background colour, never a white or black box). Same output as `npm run sync:admin` in the visitor client.
 *
 * Each level is decoded once into raw pixels; tiles are cut from that buffer, so a 8000 px map does
 * not decode the source again for every tile.
 */
export async function cutRaster(
  source: Buffer,
  width: number,
  height: number,
  write: (file: RasterFile) => Promise<void>,
  concurrency = 8,
  backgroundColor?: string,
): Promise<{ zoomOffset: number; tiles: number; preview: string }> {
  const zoomOffset = rasterZoomOffset(width, height);
  const background = parseHexColor(backgroundColor);
  const previewRaw = await sharp(source).resize({ width: RASTER_PREVIEW_WIDTH, withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (background) flattenPartialAlpha(previewRaw.data, previewRaw.info.channels, background);
  const preview = await sharp(previewRaw.data, { raw: { width: previewRaw.info.width, height: previewRaw.info.height, channels: previewRaw.info.channels } })
    .webp({ quality: 82, alphaQuality: 90 }).toBuffer();
  await write({ path: RASTER_PREVIEW_FILE, bytes: preview, contentType: "image/webp" });
  let tiles = 0;
  for (let z = 0; z <= zoomOffset; z++) {
    const scale = 2 ** (z - zoomOffset);
    const levelWidth = Math.ceil(width * scale);
    const levelHeight = Math.ceil(height * scale);
    const { data, info } = await sharp(source).resize(levelWidth, levelHeight, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (background) flattenPartialAlpha(data, info.channels, background);
    const raw = { width: info.width, height: info.height, channels: info.channels };
    const jobs: Array<() => Promise<void>> = [];
    for (let x = 0; x < Math.ceil(levelWidth / RASTER_TILE_SIZE); x++) {
      for (let y = 0; y < Math.ceil(levelHeight / RASTER_TILE_SIZE); y++) {
        jobs.push(async () => {
          const tileWidth = Math.min(RASTER_TILE_SIZE, levelWidth - x * RASTER_TILE_SIZE);
          const tileHeight = Math.min(RASTER_TILE_SIZE, levelHeight - y * RASTER_TILE_SIZE);
          const bytes = await sharp(data, { raw })
            .extract({ left: x * RASTER_TILE_SIZE, top: y * RASTER_TILE_SIZE, width: tileWidth, height: tileHeight })
            .extend({ top: 0, left: 0, right: RASTER_TILE_SIZE - tileWidth, bottom: RASTER_TILE_SIZE - tileHeight, background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .webp({ quality: 88 })
            .toBuffer();
          await write({ path: `${z}/${x}/${y}.webp`, bytes, contentType: "image/webp" });
          tiles++;
        });
      }
    }
    await runLimited(jobs, concurrency);
  }
  return { zoomOffset, tiles, preview: RASTER_PREVIEW_FILE };
}

type Rgb = { r: number; g: number; b: number };

function parseHexColor(value: string | undefined): Rgb | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(value?.trim() ?? "");
  if (!match) return null;
  const hex = parseInt(match[1]!, 16);
  return { r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255 };
}

/**
 * Partly transparent pixels of the map art (semi-transparent fills such as an area drawn with
 * reduced opacity, smoothed edges) are mixed with the map's background colour and made opaque;
 * fully transparent pixels stay transparent. On the page this looks exactly like the transparent
 * picture over that colour, but the visitor map stacks the preview, the previous zoom level and the
 * new tiles while loading: semi-transparent pixels would turn darker with every layer and show tile
 * edges of a different shade. Works in place on unpremultiplied RGBA (sharp's raw output).
 */
export function flattenPartialAlpha(data: Buffer, channels: number, background: Rgb): void {
  if (channels < 4) return;
  for (let i = 0; i < data.length; i += channels) {
    const alpha = data[i + 3]!;
    if (alpha === 0 || alpha === 255) continue;
    const k = alpha / 255;
    data[i] = Math.round(data[i]! * k + background.r * (1 - k));
    data[i + 1] = Math.round(data[i + 1]! * k + background.g * (1 - k));
    data[i + 2] = Math.round(data[i + 2]! * k + background.b * (1 - k));
    data[i + 3] = 255;
  }
}

/** Runs the jobs with at most `limit` at a time; the first failure rejects. */
export async function runLimited(jobs: Array<() => Promise<void>>, limit: number): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) await jobs[next++]();
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
}
