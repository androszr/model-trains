import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { applyDaylight, markGlow } from './daylight';
import {
  FIREBOX_GLOW,
  FIREBOX_NAME,
  fireboxFlicker,
  fireboxLevel,
  FLICKER_MAX,
  FLICKER_MIN,
  flickerFirebox,
} from './engineGlow';
import { buildLocomotive } from './locomotive';

function fireboxOf(root: Group): Mesh & { material: MeshStandardMaterial } {
  const firebox = root.getObjectByName(FIREBOX_NAME);
  if (!(firebox instanceof Mesh) || !(firebox.material instanceof MeshStandardMaterial)) throw new Error('no firebox');
  return firebox as Mesh & { material: MeshStandardMaterial };
}

const sweep = (): number[] => Array.from({ length: 12001 }, (_, i) => fireboxFlicker(i * 0.01));

describe('fireboxFlicker', () => {
  it('gives the same number for the same moment every time', () => {
    for (const t of [0, 0.37, 12.5, 3600]) expect(fireboxFlicker(t)).toBe(fireboxFlicker(t));
  });

  it('stays inside its floor and ceiling over two minutes of samples', () => {
    for (const value of sweep()) {
      expect(value).toBeGreaterThanOrEqual(FLICKER_MIN);
      expect(value).toBeLessThanOrEqual(FLICKER_MAX);
    }
  });

  it('is never flat', () => {
    const values = sweep();
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.2);
  });

  it('treats a nonsense time as steady', () => {
    expect(fireboxFlicker(Number.NaN)).toBe(FLICKER_MAX);
    expect(fireboxFlicker(Number.POSITIVE_INFINITY)).toBe(FLICKER_MAX);
    expect(fireboxFlicker(Number.NEGATIVE_INFINITY)).toBe(FLICKER_MAX);
  });
});

describe('fireboxLevel', () => {
  it('is the day level by day, the dusk level at dusk, and halfway at half a fade', () => {
    expect(fireboxLevel(0)).toBe(FIREBOX_GLOW.day);
    expect(fireboxLevel(1)).toBe(FIREBOX_GLOW.dusk);
    expect(fireboxLevel(0.5)).toBeCloseTo(FIREBOX_GLOW.day + (FIREBOX_GLOW.dusk - FIREBOX_GLOW.day) * 0.5, 12);
  });

  it('rises steadily through the fade', () => {
    for (let i = 1; i <= 10; i += 1) expect(fireboxLevel(i / 10)).toBeGreaterThan(fireboxLevel((i - 1) / 10));
  });

  it('agrees with applyDaylight on a mesh marked with the same levels', () => {
    const scene = new Scene();
    const group = new Group();
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
    markGlow(mesh, FIREBOX_GLOW);
    group.add(mesh);
    scene.add(group);
    for (const blend of [0, 0.3, 0.75, 1, 1.5, 2]) {
      applyDaylight(scene, group, blend);
      expect(mesh.material.emissiveIntensity).toBeCloseTo(fireboxLevel(blend), 12);
    }
  });
});

describe('flickerFirebox', () => {
  it('sets the firebox to the steady level times the flicker', () => {
    const loco = buildLocomotive();
    for (const [t, blend] of [
      [0.42, 0],
      [17.3, 0.6],
    ] as const) {
      flickerFirebox(loco, t, blend);
      expect(fireboxOf(loco).material.emissiveIntensity).toBeCloseTo(fireboxLevel(blend) * fireboxFlicker(t), 12);
    }
  });

  it('keeps the dusk fire brighter than the day fire, even at its lowest flicker', () => {
    expect(fireboxLevel(1) * FLICKER_MIN).toBeGreaterThan(fireboxLevel(0) * FLICKER_MAX);
    const loco = buildLocomotive();
    for (const t of [0, 3.1, 59.9]) {
      flickerFirebox(loco, t, 0);
      const day = fireboxOf(loco).material.emissiveIntensity;
      flickerFirebox(loco, t, 1);
      expect(fireboxOf(loco).material.emissiveIntensity).toBeGreaterThan(day);
    }
  });

  it('leaves an engine without a firebox alone', () => {
    expect(() => flickerFirebox(new Group(), 1, 1)).not.toThrow();
  });

  it('owns the firebox: it is not marked, so the dusk fade never writes it', () => {
    const loco = buildLocomotive();
    const firebox = fireboxOf(loco);
    expect(firebox.userData.glow).toBeUndefined();
    const scene = new Scene();
    scene.add(loco);
    applyDaylight(scene, loco, 1);
    expect(firebox.material.emissiveIntensity).toBe(FIREBOX_GLOW.day);
  });
});
