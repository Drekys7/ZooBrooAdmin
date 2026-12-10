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
): Promise<{ zoomOffset: number; tiles: number; preview: string }> {
  const zoomOffset = rasterZoomOffset(width, height);
  const preview = await sharp(source).resize({ width: RASTER_PREVIEW_WIDTH, withoutEnlargement: true }).webp({ quality: 82, alphaQuality: 90 }).toBuffer();
  await write({ path: RASTER_PREVIEW_FILE, bytes: preview, contentType: "image/webp" });
  let tiles = 0;
  for (let z = 0; z <= zoomOffset; z++) {
    const scale = 2 ** (z - zoomOffset);
    const levelWidth = Math.ceil(width * scale);
    const levelHeight = Math.ceil(height * scale);
    const { data, info } = await sharp(source).resize(levelWidth, levelHeight, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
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

/** Runs the jobs with at most `limit` at a time; the first failure rejects. */
export async function runLimited(jobs: Array<() => Promise<void>>, limit: number): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) await jobs[next++]();
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
}
