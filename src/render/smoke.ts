import { Color, DataTexture, Group, type Object3D, RGBAFormat, SRGBColorSpace, Sprite, SpriteMaterial, UnsignedByteType } from 'three';
import { PUFF_POOL, puffLook, type SmokeState } from '../track/smoke';
import { PALETTE } from './palette';

export const SMOKE_NAME = 'smoke';
export const PUFF_NAME_PREFIX = 'puff-';
/** Side of the generated soft-disc image, in pixels. */
export const PUFF_TEXTURE_SIZE = 32;

// Preallocated: `placeSmoke` runs every frame and must not make new colours.
const LIGHT = new Color(PALETTE.smokeLight);
const DARK = new Color(PALETTE.smokeDark);

/** 1 at `edge0`, 0 at `edge1` (edge0 > edge1 reads as a falling edge), smoothly between. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * A soft white disc as RGBA bytes: solid at the centre, fading to clear
 * towards the edge, fully clear at the corners. Generated, not loaded, and
 * built without a canvas so it works in Node.
 */
export function puffTexture(size = PUFF_TEXTURE_SIZE): DataTexture {
  const data = new Uint8Array(size * size * 4);
  const half = size / 2;
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const r = Math.min(1, Math.hypot(col + 0.5 - half, row + 0.5 - half) / half);
      const i = (row * size + col) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(255 * smoothstep(1, 0.15, r));
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A fixed pool of `count` hidden sprites sharing one soft-disc texture. They
 * never cast or receive shadows, and write no depth so overlapping puffs do
 * not punch holes in each other.
 */
export function buildSmoke(count = PUFF_POOL): Group {
  const group = new Group();
  group.name = SMOKE_NAME;
  const map = puffTexture();
  for (let i = 0; i < count; i += 1) {
    const material = new SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0 });
    const puff = new Sprite(material);
    puff.name = `${PUFF_NAME_PREFIX}${i}`;
    puff.visible = false;
    puff.castShadow = false;
    puff.receiveShadow = false;
    group.add(puff);
  }
  return group;
}

/**
 * Shows exactly the live puffs of `state` (first sprites first) and hides the rest.
 * Sprites ignore scene lights, so `brightness` (1 by day, lower at dusk and night)
 * darkens the palette grey to match the light on the board.
 */
export function placeSmoke(group: Object3D, state: SmokeState, brightness = 1): void {
  group.children.forEach((child, k) => {
    const puff = state.puffs[k];
    if (!puff || !(child instanceof Sprite)) {
      child.visible = false;
      return;
    }
    const look = puffLook(puff);
    child.position.set(puff.x, puff.y, puff.z);
    child.scale.set(look.width, look.height, 1);
    child.material.opacity = look.opacity;
    child.material.color.lerpColors(LIGHT, DARK, look.darkness).multiplyScalar(brightness);
    child.visible = true;
  });
}
