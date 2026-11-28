import { Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, BoxGeometry, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { boardSize } from '../track/geometry';
import {
  applyDaylight,
  createDaylight,
  DAY_SUN_DIRECTION,
  daylightAt,
  DUSK_SECONDS,
  DUSK_SUN_DIRECTION,
  isSettled,
  sunDistance,
  markGlow,
  stepDaylight,
  toggleTimeOfDay,
} from './daylight';
import { createLights, SKY_LIGHT_NAME, SUN_NAME } from './lights';
import { PALETTE } from './palette';
import { buildWorld } from './world';

function run(state: ReturnType<typeof createDaylight>, seconds: number) {
  let current = state;
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i += 1) {
    current = stepDaylight(current, 1 / 60);
    expect(current.blend).toBeLessThanOrEqual(1);
    expect(current.blend).toBeGreaterThanOrEqual(0);
  }
  return current;
}

function sampleScene(): { scene: Scene; world: ReturnType<typeof buildWorld>; sun: DirectionalLight; sky: HemisphereLight } {
  const scene = new Scene();
  scene.background = new Color(PALETTE.sky);
  const world = buildWorld(sampleLayout);
  scene.add(world, ...createLights(boardSize(sampleLayout)));
  const sun = scene.getObjectByName(SUN_NAME);
  const sky = scene.getObjectByName(SKY_LIGHT_NAME);
  if (!(sun instanceof DirectionalLight) || !(sky instanceof HemisphereLight)) throw new Error('lights missing');
  return { scene, world, sun, sky };
}

describe('the fade state', () => {
  it('starts at day and toggling flips the target but not the blend', () => {
    const start = createDaylight();
    expect(start).toEqual({ target: 'day', blend: 0 });
    const toggled = toggleTimeOfDay(start);
    expect(toggled).toEqual({ target: 'dusk', blend: 0 });
    expect(toggleTimeOfDay(toggled).target).toBe('day');
  });

  it('climbs to dusk in DUSK_SECONDS and never overshoots', () => {
    const half = run(toggleTimeOfDay(createDaylight()), DUSK_SECONDS / 2);
    expect(half.blend).toBeCloseTo(0.5, 6);
    const done = run(toggleTimeOfDay(createDaylight()), DUSK_SECONDS + 1);
    expect(done.blend).toBe(1);
    expect(isSettled(done)).toBe(true);
  });

  it('descends the same way when toggled back', () => {
    const dusk = run(toggleTimeOfDay(createDaylight()), 2);
    const back = toggleTimeOfDay(dusk);
    expect(isSettled(back)).toBe(false);
    expect(run(back, DUSK_SECONDS / 2).blend).toBeCloseTo(0.5, 6);
    expect(run(back, 2).blend).toBe(0);
  });

  it('caps a long gap at one fade', () => {
    expect(stepDaylight(toggleTimeOfDay(createDaylight()), 10).blend).toBe(1);
    const part = { target: 'dusk', blend: 0.25 } as const;
    expect(stepDaylight(part, 10).blend).toBe(1);
    expect(stepDaylight({ target: 'day', blend: 0.75 }, 10).blend).toBe(0);
  });

  it('leaves the state unchanged for a bad dt', () => {
    const state = { target: 'dusk', blend: 0.3 } as const;
    for (const dt of [Number.NaN, Infinity, -1]) expect(stepDaylight(state, dt)).toBe(state);
  });

  it('is settled only at the target end', () => {
    expect(isSettled(createDaylight())).toBe(true);
    expect(isSettled(toggleTimeOfDay(createDaylight()))).toBe(false);
    expect(isSettled({ target: 'dusk', blend: 1 })).toBe(true);
    expect(isSettled({ target: 'day', blend: 1 })).toBe(false);
  });
});

describe('daylightAt', () => {
  it('is exactly the old picture at day', () => {
    const day = daylightAt(0);
    expect(day.sun.color.getHex()).toBe(PALETTE.sun);
    expect(day.sun.intensity).toBe(2.4);
    expect(day.sun.direction.distanceTo(DAY_SUN_DIRECTION)).toBeLessThan(1e-12);
    expect(day.sky.getHex()).toBe(PALETTE.sky);
    expect(day.ground.getHex()).toBe(PALETTE.grass);
    expect(day.skyIntensity).toBe(1.2);
    expect(day.glow).toBe(0);
  });

  it('is the dusk palette at dusk: low, warm, dim and dark', () => {
    const dusk = daylightAt(1);
    expect(dusk.sun.color.getHex()).toBe(PALETTE.duskSun);
    expect(dusk.sky.getHex()).toBe(PALETTE.duskSky);
    expect(dusk.ground.getHex()).toBe(PALETTE.duskGround);
    expect(dusk.sun.intensity).toBeLessThan(2.4);
    expect(dusk.skyIntensity).toBeLessThan(1.2);
    expect(dusk.sun.direction.distanceTo(DUSK_SUN_DIRECTION)).toBeLessThan(1e-12);
    expect(dusk.sun.direction.y).toBeLessThan(DAY_SUN_DIRECTION.y);
    expect(dusk.glow).toBe(1);
  });

  it('lies strictly between the two halfway', () => {
    const [day, mid, dusk] = [daylightAt(0), daylightAt(0.5), daylightAt(1)];
    for (const channel of ['r', 'g', 'b'] as const) {
      const picks: ((l: typeof day) => Color)[] = [(l) => l.sun.color, (l) => l.sky, (l) => l.ground];
      for (const pick of picks) {
        const [a, m, b] = [pick(day)[channel], pick(mid)[channel], pick(dusk)[channel]];
        expect(m).toBeGreaterThan(Math.min(a, b) - 1e-12);
        expect(m).toBeLessThan(Math.max(a, b) + 1e-12);
      }
    }
    for (const pick of [(l: typeof day) => l.sun.color, (l: typeof day) => l.sky, (l: typeof day) => l.ground]) {
      expect(pick(mid).getHex()).not.toBe(pick(day).getHex());
      expect(pick(mid).getHex()).not.toBe(pick(dusk).getHex());
    }
    expect(mid.sun.intensity).toBeLessThan(day.sun.intensity);
    expect(mid.sun.intensity).toBeGreaterThan(dusk.sun.intensity);
    expect(mid.sun.direction.length()).toBeCloseTo(1, 12);
    expect(mid.glow).toBeCloseTo(0.5, 12);
  });
});

describe('applyDaylight', () => {
  it('moves the sun on a constant radius, lower at dusk', () => {
    const { scene, world, sun } = sampleScene();
    const radius = sun.position.length();
    const dayY = sun.position.y;
    applyDaylight(scene, world, 0);
    expect(sun.position.y).toBeCloseTo(dayY, 9);
    applyDaylight(scene, world, 1);
    expect(sun.position.length()).toBeCloseTo(radius, 9);
    expect(sun.position.y).toBeLessThan(dayY);
    expect(sun.position.x).toBeLessThan(0);
  });

  it('recolours the sun, the sky light and the background', () => {
    const { scene, world, sun, sky } = sampleScene();
    applyDaylight(scene, world, 1);
    expect(sun.color.getHex()).toBe(PALETTE.duskSun);
    expect(sky.color.getHex()).toBe(PALETTE.duskSky);
    expect(sky.groundColor.getHex()).toBe(PALETTE.duskGround);
    expect((scene.background as Color).getHex()).toBe(PALETTE.duskSky);
  });

  it('leaves a null background null', () => {
    const { scene, world } = sampleScene();
    scene.background = null;
    applyDaylight(scene, world, 1);
    expect(scene.background).toBeNull();
  });

  it('sets glow on marked meshes and leaves unmarked ones alone', () => {
    const { scene, world } = sampleScene();
    const material = new MeshStandardMaterial({ emissiveIntensity: 0.3 });
    const plain = new Mesh(new BoxGeometry(), material);
    const lit = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ emissiveIntensity: 0 }));
    markGlow(lit, { day: 0.2, dusk: 1 });
    world.add(plain, lit);
    applyDaylight(scene, world, 1);
    expect(plain.material).toBe(material);
    expect(material.emissiveIntensity).toBe(0.3);
    expect((lit.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(1, 12);
    applyDaylight(scene, world, 0);
    expect((lit.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(0.2, 12);
  });

  it('lights every glow part at dusk and darkens it by day (glow)', () => {
    const { scene, world } = sampleScene();
    // Each part follows its own mark: the station and house parts go 0 → 1, the cab panes faint → lit.
    const parts: { material: MeshStandardMaterial; glow: { day: number; dusk: number } }[] = [];
    world.traverse((node) => {
      if (node.userData.glow && node instanceof Mesh) {
        parts.push({ material: node.material as MeshStandardMaterial, glow: node.userData.glow as { day: number; dusk: number } });
      }
    });
    expect(parts.length).toBeGreaterThan(2);
    applyDaylight(scene, world, 1);
    for (const { material, glow } of parts) expect(material.emissiveIntensity).toBe(glow.dusk);
    applyDaylight(scene, world, 0);
    for (const { material, glow } of parts) expect(material.emissiveIntensity).toBe(glow.day);
    for (const { glow } of parts) expect(glow.dusk).toBeGreaterThan(glow.day);
  });
});

describe('the day sun', () => {
  it('stands where the scene always put it: the day direction at the shadow reach', () => {
    const { sun } = sampleScene();
    const size = boardSize(sampleLayout);
    const reach = Math.hypot(size.width, size.depth) / 2 + 1;
    expect(sun.position.distanceTo(DAY_SUN_DIRECTION.clone().multiplyScalar(sunDistance(reach)))).toBeLessThan(1e-9);
    expect(sun.position.x / reach).toBeCloseTo(-0.6, 9);
    expect(sun.position.y / reach).toBeCloseTo(1.6, 9);
    expect(sun.position.z / reach).toBeCloseTo(0.9, 9);
  });

  it('keeps the dusk sun low: an elevation under 20 degrees, in the west', () => {
    expect(Math.asin(DUSK_SUN_DIRECTION.y)).toBeLessThan((20 * Math.PI) / 180);
    expect(DUSK_SUN_DIRECTION.y).toBeGreaterThan(Math.sin((15 * Math.PI) / 180));
    expect(DUSK_SUN_DIRECTION.x).toBeLessThan(0);
    expect(DUSK_SUN_DIRECTION.length()).toBeCloseTo(1, 12);
  });

  it('never mutates the state it is given', () => {
    const state = createDaylight();
    toggleTimeOfDay(state);
    stepDaylight(toggleTimeOfDay(state), 1);
    expect(state).toEqual({ target: 'day', blend: 0 });
  });
});
