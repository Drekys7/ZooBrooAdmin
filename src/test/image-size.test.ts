import { describe, expect, it } from 'vitest'
import { imageInfo } from '../infrastructure/image-size'

const bytes = (values: number[]) => new Uint8Array(values)

describe('imageInfo', () => {
  it('reads PNG, GIF and SVG sizes', () => {
    const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x1f, 0x40, 0, 0, 0x17, 0x70])
    expect(imageInfo(png)).toEqual({ mimeType: 'image/png', width: 8000, height: 6000 })
    expect(imageInfo(bytes([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00]))).toEqual({ mimeType: 'image/gif', width: 320, height: 240 })
    const svg = new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 48"><path/></svg>')
    expect(imageInfo(svg)).toEqual({ mimeType: 'image/svg+xml', width: 64, height: 48 })
    expect(imageInfo(new TextEncoder().encode('<svg width="120px" height="80" viewBox="0 0 12 8"/>'))).toEqual({ mimeType: 'image/svg+xml', width: 120, height: 80 })
  })

  it('reads the frame size of a JPEG after other segments', () => {
    const jpeg = bytes([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x03, 0x20, 0x04, 0xb0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(imageInfo(jpeg)).toEqual({ mimeType: 'image/jpeg', width: 1200, height: 800 })
  })

  it('reads lossless WebP and rejects unknown data', () => {
    const width = 999, height = 499
    const bits = (width - 1) | ((height - 1) << 14)
    const webp = bytes([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c, 0, 0, 0, 0, 0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >>> 24) & 255, 0, 0, 0, 0, 0])
    expect(imageInfo(webp)).toEqual({ mimeType: 'image/webp', width, height })
    expect(imageInfo(new TextEncoder().encode('kein Bild'))).toBeUndefined()
  })
})
