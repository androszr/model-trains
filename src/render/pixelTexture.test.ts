import { NearestFilter, RepeatWrapping, SRGBColorSpace, type DataTexture } from 'three';
import { describe, expect, it } from 'vitest';
import { PALETTE } from './palette';
import { channelsOf, plankTexture, repeatFor, speckleTexture, stripeTexture, TEXTURE_SIZE, tiled, wallpaperTexture } from './pixelTexture';

const generators: Array<[string, DataTexture, number[]]> = [
  ['speckle', speckleTexture('wall', PALETTE.roomWall, PALETTE.roomWallDark, 0.3), [PALETTE.roomWall, PALETTE.roomWallDark]],
  ['plank', plankTexture('floor', PALETTE.roomFloor, PALETTE.roomFloorDark), [PALETTE.roomFloor, PALETTE.roomFloorDark]],
  ['stripe', stripeTexture('rug', PALETTE.rug, PALETTE.rugDark, 4), [PALETTE.rug, PALETTE.rugDark]],
  ['wallpaper', wallpaperTexture(PALETTE.roomWall, PALETTE.roomWallDark), [PALETTE.roomWall, PALETTE.roomWallDark]],
];

describe.each(generators)('%s texture', (_label, texture, colors) => {
  it('is a small square of RGBA bytes', () => {
    expect(texture.image.width).toBe(TEXTURE_SIZE);
    expect(texture.image.height).toBe(TEXTURE_SIZE);
    expect(texture.image.data?.length).toBe(TEXTURE_SIZE * TEXTURE_SIZE * 4);
  });

  it('stays crisp, repeating and in sRGB', () => {
    expect(texture.magFilter).toBe(NearestFilter);
    expect(texture.minFilter).toBe(NearestFilter);
    expect(texture.wrapS).toBe(RepeatWrapping);
    expect(texture.wrapT).toBe(RepeatWrapping);
    expect(texture.colorSpace).toBe(SRGBColorSpace);
    expect(texture.generateMipmaps).toBe(false);
  });

  it('uses only the colours it was given, fully opaque', () => {
    const allowed = colors.map((c) => channelsOf(c).join(','));
    const data = texture.image.data as Uint8Array;
    for (let at = 0; at < data.length; at += 4) {
      expect(allowed).toContain(`${data[at]},${data[at + 1]},${data[at + 2]}`);
      expect(data[at + 3]).toBe(255);
    }
  });
});

describe('pixel texture determinism', () => {
  it('gives the same bytes for the same name and different bytes for another', () => {
    const a = speckleTexture('wall', PALETTE.roomWall, PALETTE.roomWallDark, 0.3).image.data as Uint8Array;
    const b = speckleTexture('wall', PALETTE.roomWall, PALETTE.roomWallDark, 0.3).image.data as Uint8Array;
    const c = speckleTexture('ceiling', PALETTE.roomWall, PALETTE.roomWallDark, 0.3).image.data as Uint8Array;
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
  });
});

describe('channelsOf and tiling', () => {
  it('splits a palette colour into its channels', () => {
    expect(channelsOf(PALETTE.sky)).toEqual([191, 217, 236]);
  });

  it('repeats once per 16 world units and tiles a copy, leaving the original alone', () => {
    expect(repeatFor(16)).toBe(1);
    const original = plankTexture('floor', PALETTE.roomFloor, PALETTE.roomFloorDark);
    const copy = tiled(original, 60, 27);
    expect(copy.repeat.x).toBeCloseTo(3.75, 9);
    expect(copy.repeat.y).toBeCloseTo(1.6875, 9);
    expect(original.repeat.x).toBe(1);
    expect(original.repeat.y).toBe(1);
    expect(copy.magFilter).toBe(NearestFilter);
  });
});

describe('texel size', () => {
  it('scales the repeat with the texel size and leaves the default alone', () => {
    expect(repeatFor(16)).toBe(1);
    expect(repeatFor(0.4, 0.025)).toBeCloseTo(1, 9);
    const copy = tiled(plankTexture('fascia', PALETTE.roomFloor, PALETTE.roomFloorDark), 40, 0.37, 0.025);
    expect(copy.repeat.x).toBeCloseTo(100, 9);
    expect(copy.repeat.y).toBeCloseTo(0.925, 9);
    const plain = tiled(plankTexture('floor', PALETTE.roomFloor, PALETTE.roomFloorDark), 16, 16);
    expect([plain.repeat.x, plain.repeat.y]).toEqual([1, 1]);
  });
});

describe('wallpaperTexture', () => {
  it('is calm: vertical stripes with only a few dots, never a speckle', () => {
    const data = wallpaperTexture(PALETTE.roomWall, PALETTE.roomWallDark).image.data as Uint8Array;
    const [r, g, b] = channelsOf(PALETTE.roomWallDark);
    const dark = (x: number, y: number): boolean => {
      const at = (y * TEXTURE_SIZE + x) * 4;
      return data[at] === r && data[at + 1] === g && data[at + 2] === b;
    };
    // The whole second half of every eight columns is the darker stripe, on every row.
    for (let y = 0; y < TEXTURE_SIZE; y += 1) for (let x = 4; x < 8; x += 1) expect(dark(x, y)).toBe(true);
    // The first half is plain but for four dots per eight rows.
    let dots = 0;
    for (let y = 0; y < TEXTURE_SIZE; y += 1) for (let x = 0; x < 4; x += 1) if (dark(x, y)) dots += 1;
    expect(dots).toBe(8);
  });
});
