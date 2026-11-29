import { DataTexture, NearestFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { hashUnit } from './hash';

// Tiny tiled pictures for the room's surfaces (plan
// `plans/2026-11-28-pixel-art-room-around-board.md`): made in code from palette
// colours, so there is no image file, no loader and no network. Every texel is
// one of the colours passed in, and the same name always gives the same bytes.

/** Texels along each side of a texture. */
export const TEXTURE_SIZE = 16;
/** World units one texel covers. */
export const PIXEL_SIZE = 1;

/** A colour's red, green and blue, 0 to 255 each. Decimal arithmetic: hex literals belong to the palette. */
export function channelsOf(hex: number): [number, number, number] {
  return [Math.floor(hex / 65536) % 256, Math.floor(hex / 256) % 256, hex % 256];
}

function build(fill: (x: number, y: number) => number): DataTexture {
  const data = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4);
  for (let y = 0; y < TEXTURE_SIZE; y += 1) {
    for (let x = 0; x < TEXTURE_SIZE; x += 1) {
      const [r, g, b] = channelsOf(fill(x, y));
      const at = (y * TEXTURE_SIZE + x) * 4;
      data[at] = r;
      data[at + 1] = g;
      data[at + 2] = b;
      data[at + 3] = 255;
    }
  }
  const texture = new DataTexture(data, TEXTURE_SIZE, TEXTURE_SIZE);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** `base` with `dark` flecks on about `share` of the texels. */
export function speckleTexture(name: string, base: number, dark: number, share: number): DataTexture {
  return build((x, y) => (hashUnit(`${name}:${x}:${y}`, 11) < share ? dark : base));
}

/** Planks four texels wide: a `dark` line between planks and one hashed seam in each. */
export function plankTexture(name: string, light: number, dark: number): DataTexture {
  return build((x, y) => {
    if (y % 4 === 0) return dark;
    const seam = Math.floor(hashUnit(`${name}:seam:${Math.floor(y / 4)}`, 13) * TEXTURE_SIZE);
    return x === seam ? dark : light;
  });
}

/** Soft vertical stripes of `a` and `b`, four texels wide, with a small `b` dot in each `a` stripe: a calm wallpaper. */
export function wallpaperTexture(a: number, b: number): DataTexture {
  return build((x, y) => {
    const column = x % 8;
    if (column >= 4) return b;
    return (column === 1 || column === 2) && (y % 8 === 3 || y % 8 === 4) ? b : a;
  });
}

/** Bands of `a` and `b`, each `period` texels tall, starting at a phase the name picks. */
export function stripeTexture(name: string, a: number, b: number, period: number): DataTexture {
  const phase = Math.floor(hashUnit(`${name}:phase`, 17) * period * 2);
  return build((_x, y) => (Math.floor((y + phase) / period) % 2 === 0 ? a : b));
}

/** How many times a texture repeats across `span` world units, each texel covering `texelSize` units. */
export function repeatFor(span: number, texelSize = PIXEL_SIZE): number {
  return span / (TEXTURE_SIZE * texelSize);
}

/** A copy sharing `texture`'s bytes, repeated to suit a face `width` by `height` world units at `texelSize` units a texel. */
export function tiled(texture: DataTexture, width: number, height: number, texelSize = PIXEL_SIZE): DataTexture {
  const copy = texture.clone();
  copy.repeat.set(repeatFor(width, texelSize), repeatFor(height, texelSize));
  copy.needsUpdate = true;
  return copy;
}
