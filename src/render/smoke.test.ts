import { Sprite } from 'three';
import { describe, expect, it } from 'vitest';
import { createSmoke, PUFF_POOL, type Puff, type SmokeState } from '../track/smoke';
import { unlitBrightness } from './daylight';
import { PALETTE } from './palette';
import { buildSmoke, placeSmoke, PUFF_TEXTURE_SIZE, puffTexture, SMOKE_NAME } from './smoke';

const puff = (over: Partial<Puff> = {}): Puff => ({
  serial: 0,
  age: 0.1,
  life: 1.2,
  x: 1,
  y: 2,
  z: 3,
  vx: 0,
  vz: 0,
  size: 0.05,
  darkness: 0.5,
  squash: 0,
  ...over,
});
const stateOf = (...puffs: Puff[]): SmokeState => ({ ...createSmoke(), puffs });
const sprites = (group: ReturnType<typeof buildSmoke>): Sprite[] => group.children.filter((c): c is Sprite => c instanceof Sprite);

describe('buildSmoke', () => {
  it('holds exactly the pool, named in order, all hidden sprites that cast no shadow', () => {
    const group = buildSmoke();
    expect(group.name).toBe(SMOKE_NAME);
    expect(group.children).toHaveLength(PUFF_POOL);
    group.children.forEach((child, i) => {
      expect(child).toBeInstanceOf(Sprite);
      expect(child.name).toBe(`puff-${i}`);
      expect(child.visible).toBe(false);
      expect(child.castShadow).toBe(false);
    });
    expect(group.children[PUFF_POOL - 1]?.name).toBe('puff-63');
  });

  it('shares one texture and does not write depth', () => {
    const list = sprites(buildSmoke());
    const map = list[0]?.material.map;
    expect(map).toBeTruthy();
    for (const s of list) {
      expect(s.material.map).toBe(map);
      expect(s.material.depthWrite).toBe(false);
    }
  });

  it('is deterministic', () => {
    const snapshot = (g: ReturnType<typeof buildSmoke>) => g.children.map((c) => [c.name, c.matrix.toArray(), c.visible]);
    expect(snapshot(buildSmoke())).toEqual(snapshot(buildSmoke()));
  });
});

describe('puffTexture', () => {
  it('is a white disc: solid centre, clear corners', () => {
    const texture = puffTexture();
    const { width, height, data } = texture.image as { width: number; height: number; data: Uint8Array };
    expect(width).toBe(PUFF_TEXTURE_SIZE);
    expect(height).toBe(PUFF_TEXTURE_SIZE);
    const alphaAt = (col: number, row: number): number => data[(row * width + col) * 4 + 3] ?? -1;
    expect(alphaAt(width / 2, height / 2)).toBe(255);
    expect(alphaAt(0, 0)).toBe(0);
    expect(alphaAt(width - 1, height - 1)).toBe(0);
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i]).toBe(255);
      expect(data[i + 1]).toBe(255);
      expect(data[i + 2]).toBe(255);
    }
  });
});

describe('placeSmoke', () => {
  it('shows exactly the live puffs at their places with bounded opacity', () => {
    const group = buildSmoke();
    placeSmoke(group, stateOf(puff(), puff({ x: 4, y: 5, z: 6, serial: 1 })));
    const list = sprites(group);
    expect(list.filter((s) => s.visible)).toHaveLength(2);
    expect(list[0]?.position.toArray()).toEqual([1, 2, 3]);
    expect(list[1]?.position.toArray()).toEqual([4, 5, 6]);
    for (const s of list.slice(0, 2)) {
      expect(s.material.opacity).toBeGreaterThan(0);
      expect(s.material.opacity).toBeLessThanOrEqual(1);
    }
    expect(list[2]?.visible).toBe(false);
  });

  it('fades an old puff below a fresh one', () => {
    const group = buildSmoke();
    placeSmoke(group, stateOf(puff({ age: 0 }), puff({ age: 1.15 })));
    const [fresh, old] = sprites(group);
    expect(old?.material.opacity).toBeLessThan(fresh?.material.opacity ?? 0);
  });

  it('colours the palette greys at the two ends', () => {
    const group = buildSmoke();
    placeSmoke(group, stateOf(puff({ darkness: 0 }), puff({ darkness: 1 })));
    const [light, dark] = sprites(group);
    expect(light?.material.color.getHex()).toBe(PALETTE.smokeLight);
    expect(dark?.material.color.getHex()).toBe(PALETTE.smokeDark);
  });

  it('draws the same puff darker at night and exactly the palette grey by day', () => {
    const group = buildSmoke();
    placeSmoke(group, stateOf(puff({ darkness: 0 })), unlitBrightness(0));
    const [byDay] = sprites(group);
    expect(byDay?.material.color.getHex()).toBe(PALETTE.smokeLight);
    const dayLuma = byDay?.material.color.r ?? 0;
    placeSmoke(group, stateOf(puff({ darkness: 0 })), unlitBrightness(2));
    const [atNight] = sprites(group);
    expect(atNight?.material.color.r ?? 1).toBeLessThan(dayLuma * 0.6);
    expect(unlitBrightness(1)).toBeLessThan(1);
    expect(unlitBrightness(2)).toBeLessThan(unlitBrightness(1));
  });

  it('hides everything when the state is empty', () => {
    const group = buildSmoke();
    placeSmoke(group, stateOf(puff(), puff()));
    placeSmoke(group, createSmoke());
    expect(group.children.every((c) => !c.visible)).toBe(true);
  });
});

describe('placeSmoke squash', () => {
  it('draws a puff with no squash round', () => {
    const group = buildSmoke();
    placeSmoke(group, stateOf(puff()));
    const sprite = sprites(group)[0];
    expect(sprite?.scale.x).toBe(sprite?.scale.y);
  });

  it('draws a fully squashed puff wider than it is tall, z left at 1', () => {
    const group = buildSmoke();
    placeSmoke(group, stateOf(puff({ squash: 1 })));
    const sprite = sprites(group)[0];
    expect(sprite?.scale.x).toBeGreaterThan(sprite?.scale.y ?? 0);
    expect(sprite?.scale.z).toBe(1);
  });
});
