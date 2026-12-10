import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cutRaster, type RasterFile } from "../../functions/src/raster";

describe("map raster", () => {
  it("keeps the transparent surroundings of the map in the preview and the tiles", async () => {
    // 600 × 400: opaque green map in the middle, transparent around it.
    const source = await sharp({ create: { width: 600, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 47, g: 125, b: 89, alpha: 1 } } }).png().toBuffer(), left: 150, top: 100 }])
      .png().toBuffer();
    const files: RasterFile[] = [];
    const result = await cutRaster(source, 600, 400, async (file) => { files.push(file); });
    expect(result.preview).toBe("preview.webp");
    const preview = files.find((file) => file.path === "preview.webp")!;
    expect(preview.contentType).toBe("image/webp");
    const pixel = async (bytes: Buffer, x: number, y: number) => {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return data[(y * info.width + x) * info.channels + 3];
    };
    expect(await pixel(preview.bytes, 5, 5)).toBe(0);
    expect(await pixel(preview.bytes, 300, 200)).toBe(255);
    const tile = files.find((file) => file.path === `${result.zoomOffset}/0/0.webp`)!;
    expect(await pixel(tile.bytes, 5, 5)).toBe(0);
    expect(await pixel(tile.bytes, 300, 200)).toBe(255);
  });

  it("mixes semi-transparent map areas with the background colour so stacked layers keep their shade", async () => {
    // A green area drawn with ~84 % opacity (like an island in the plan), transparent around it.
    const source = await sharp({ create: { width: 600, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 100, g: 120, b: 80, alpha: 215 / 255 } } }).png().toBuffer(), left: 150, top: 100 }])
      .png().toBuffer();
    const files: RasterFile[] = [];
    const result = await cutRaster(source, 600, 400, async (file) => { files.push(file); }, 8, "#ECE8D8");
    const rgba = async (bytes: Buffer, x: number, y: number) => {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 4)];
    };
    // 100·0.843 + 236·0.157 ≈ 121, 120·0.843 + 232·0.157 ≈ 138, 80·0.843 + 216·0.157 ≈ 101.
    for (const file of [files.find((entry) => entry.path === "preview.webp")!, files.find((entry) => entry.path === `${result.zoomOffset}/0/0.webp`)!]) {
      const [r, g, b, a] = await rgba(file.bytes, 300, 200);
      expect(a).toBe(255);
      expect(Math.abs(r! - 121)).toBeLessThanOrEqual(3);
      expect(Math.abs(g! - 138)).toBeLessThanOrEqual(3);
      expect(Math.abs(b! - 101)).toBeLessThanOrEqual(3);
      expect((await rgba(file.bytes, 5, 5))[3]).toBe(0);
    }
  });
});
