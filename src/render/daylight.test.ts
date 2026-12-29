import { type InstancedMesh, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, BoxGeometry, Scene, SpotLight, PointLight } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { boardSize } from '../track/geometry';
import {
  applyDaylight,
  collectGlow,
  collectSkyPanes,
  CYCLE_SECONDS,
  NIGHT_SUN_DIRECTION,
  nearestTimeOfDay,
  nextTimeOfDay,
  paintDaylightButtons,
  shownTimeOfDay,
  startCycle,
  stopCycle,
  TIME_OF_DAY_LABEL,
  TIME_OF_DAY_ORDER,
  timeOfDayPosition,
  createDaylight,
  DAY_SUN_DIRECTION,
  daylightAt,
  DUSK_SECONDS,
  DUSK_SUN_DIRECTION,
  isSettled,
  sunDistance,
  markGlow,
  markSkyPane,
  collectRoomSurfaces,
  ROOM_FILL_NIGHT,
  roomFillAt,
  PANE_DIFFUSE,
  stepDaylight,
  cycleTimeOfDay,
  toggleDayNight,
  type DaylightState,
  type TimeOfDay,
} from './daylight';
import { RAIL_BEAM, RAIL_BEAM_NAME } from './lamps';
import { LAMP_LIGHT } from './station';
import { createLights, SKY_LIGHT_NAME, SUN_NAME } from './lights';
import { PALETTE } from './palette';
import { buildRoom } from './room';
import { buildWorld } from './world';

function at(target: TimeOfDay, blend: number): DaylightState {
  return { target, blend, running: false, direction: 1 };
}

function run(state: ReturnType<typeof createDaylight>, seconds: number) {
  let current = state;
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i += 1) {
    current = stepDaylight(current, 1 / 60);
    expect(current.blend).toBeLessThanOrEqual(2);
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

describe('toggleDayNight', () => {
  it('goes from day or dusk to night and from night to day, and stops a running day', () => {
    const night = toggleDayNight(createDaylight());
    expect(night.target).toBe('night');
    expect(toggleDayNight(night).target).toBe('day');
    expect(toggleDayNight(cycleTimeOfDay(createDaylight())).target).toBe('night');
    expect(toggleDayNight({ ...createDaylight(), running: true }).running).toBe(false);
  });
});

describe('the fade state', () => {
  it('starts at day, and cycleTimeOfDay moves the target but not the blend', () => {
    const start = createDaylight();
    expect(start).toEqual({ target: 'day', blend: 0, running: false, direction: 1 });
    const toggled = cycleTimeOfDay(start);
    expect(toggled).toEqual({ target: 'dusk', blend: 0, running: false, direction: 1 });
    expect(cycleTimeOfDay(toggled).target).toBe('night');
  });

  it('climbs to dusk in DUSK_SECONDS and never overshoots', () => {
    const half = run(cycleTimeOfDay(createDaylight()), DUSK_SECONDS / 2);
    expect(half.blend).toBeCloseTo(0.5, 6);
    const done = run(cycleTimeOfDay(createDaylight()), DUSK_SECONDS + 1);
    expect(done.blend).toBe(1);
    expect(isSettled(done)).toBe(true);
  });

  it('descends the same way when sent back to day', () => {
    const dusk = run(cycleTimeOfDay(createDaylight()), 2);
    const back = { ...dusk, target: 'day' } as const;
    expect(isSettled(back)).toBe(false);
    expect(run(back, DUSK_SECONDS / 2).blend).toBeCloseTo(0.5, 6);
    expect(run(back, 2).blend).toBe(0);
  });

  it('caps a long gap at one fade', () => {
    expect(stepDaylight(cycleTimeOfDay(createDaylight()), 10).blend).toBe(1);
    const part = at('dusk', 0.25);
    expect(stepDaylight(part, 10).blend).toBe(1);
    expect(stepDaylight(at('day', 0.75), 10).blend).toBe(0);
  });

  it('leaves the state unchanged for a bad dt', () => {
    const state = at('dusk', 0.3);
    for (const dt of [Number.NaN, Infinity, -1]) expect(stepDaylight(state, dt)).toBe(state);
  });

  it('is settled only at the target end', () => {
    expect(isSettled(createDaylight())).toBe(true);
    expect(isSettled(cycleTimeOfDay(createDaylight()))).toBe(false);
    expect(isSettled(at('dusk', 1))).toBe(true);
    expect(isSettled(at('day', 1))).toBe(false);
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

  it('drives marked spotlights and leaves unmarked ones alone (rails)', () => {
    const { scene, world } = sampleScene();
    const marked = new SpotLight(0xffffff, 0);
    markGlow(marked, { day: 0, dusk: 3 });
    const plain = new SpotLight(0xffffff, 2);
    const lit = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ emissiveIntensity: 0 }));
    markGlow(lit, { day: 0.2, dusk: 1 });
    world.add(marked, plain, lit);
    applyDaylight(scene, world, 1);
    expect(marked.intensity).toBe(3);
    expect(plain.intensity).toBe(2);
    expect((lit.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(1, 12);
    applyDaylight(scene, world, 0.5);
    expect(marked.intensity).toBeCloseTo(1.5, 12);
    expect(plain.intensity).toBe(2);
    applyDaylight(scene, world, 0);
    expect(marked.intensity).toBe(0);
    expect(plain.intensity).toBe(2);
    applyDaylight(scene, world, 2);
    expect(marked.intensity).toBe(3);
  });

  it('drives marked point lights and leaves unmarked ones alone (pool)', () => {
    const { scene, world } = sampleScene();
    const marked = new PointLight(0xffffff, 0);
    markGlow(marked, { day: 0, dusk: 0.8 });
    const plain = new PointLight(0xffffff, 2);
    world.add(marked, plain);
    applyDaylight(scene, world, 1);
    expect(marked.intensity).toBe(0.8);
    expect(plain.intensity).toBe(2);
    applyDaylight(scene, world, 0.5);
    expect(marked.intensity).toBeCloseTo(0.4, 12);
    applyDaylight(scene, world, 0);
    expect(marked.intensity).toBe(0);
    expect(plain.intensity).toBe(2);
  });

  it('lights every station lamp light at dusk and none by day (pool)', () => {
    const { scene, world } = sampleScene();
    const lights: PointLight[] = [];
    world.traverse((node) => {
      if (node instanceof PointLight && node.userData.glow) lights.push(node);
    });
    expect(lights.length).toBeGreaterThanOrEqual(2);
    expect(lights.length % 2).toBe(0);
    applyDaylight(scene, world, 0);
    for (const light of lights) expect(light.intensity).toBe(0);
    applyDaylight(scene, world, 1);
    for (const light of lights) expect(light.intensity).toBe(LAMP_LIGHT.intensity);
  });

  it("lights the engine's rail beam in the sample world (rails)", () => {
    const { scene, world } = sampleScene();
    const beams: SpotLight[] = [];
    world.traverse((node) => {
      if (node.name === RAIL_BEAM_NAME) {
        expect(node).toBeInstanceOf(SpotLight);
        beams.push(node as SpotLight);
      }
    });
    expect(beams.length).toBeGreaterThanOrEqual(1);
    applyDaylight(scene, world, 1);
    for (const b of beams) expect(b.intensity).toBe(RAIL_BEAM.intensity);
    applyDaylight(scene, world, 0);
    for (const b of beams) expect(b.intensity).toBe(0);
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
    cycleTimeOfDay(state);
    stepDaylight(cycleTimeOfDay(state), 1);
    expect(state).toEqual({ target: 'day', blend: 0, running: false, direction: 1 });
  });
});

function runTracking(state: DaylightState, seconds: number, onFrame?: (s: DaylightState, elapsed: number) => void): DaylightState {
  let current = state;
  const frames = Math.round(seconds * 60);
  for (let i = 1; i <= frames; i += 1) {
    current = stepDaylight(current, 1 / 60);
    expect(current.blend).toBeGreaterThanOrEqual(0);
    expect(current.blend).toBeLessThanOrEqual(2);
    onFrame?.(current, i / 60);
  }
  return current;
}

describe('the three settings', () => {
  it('orders day, dusk, night and labels each', () => {
    expect(TIME_OF_DAY_ORDER).toEqual(['day', 'dusk', 'night']);
    expect(TIME_OF_DAY_ORDER.map(timeOfDayPosition)).toEqual([0, 1, 2]);
    expect(TIME_OF_DAY_ORDER.map(nextTimeOfDay)).toEqual(['dusk', 'night', 'day']);
    expect(TIME_OF_DAY_LABEL).toEqual({ day: 'Day', dusk: 'Dusk', night: 'Night' });
  });

  it('rounds a position to the nearest setting, halfway toward day, clamped at the ends', () => {
    expect([0, 0.49, 0.5, 0.51, 1, 1.3, 1.5, 1.51, 2].map(nearestTimeOfDay)).toEqual([
      'day', 'day', 'day', 'dusk', 'dusk', 'dusk', 'dusk', 'night', 'night',
    ]);
    expect(nearestTimeOfDay(-3)).toBe('day');
    expect(nearestTimeOfDay(9)).toBe('night');
    expect(nearestTimeOfDay(Number.NaN)).toBe('day');
  });
});

describe('cycleTimeOfDay', () => {
  it('walks day, dusk, night, day on three presses', () => {
    let state = createDaylight();
    const targets: string[] = [];
    for (let press = 0; press < 3; press += 1) {
      state = cycleTimeOfDay(state);
      targets.push(state.target);
      state = runTracking(state, 4);
      expect(state.blend).toBe(timeOfDayPosition(state.target));
    }
    expect(targets).toEqual(['dusk', 'night', 'day']);
  });

  it('fades dusk to night in DUSK_SECONDS without overshooting', () => {
    let state = cycleTimeOfDay(at('dusk', 1));
    expect(state.target).toBe('night');
    state = runTracking(state, DUSK_SECONDS / 2);
    expect(state.blend).toBeCloseTo(1.5, 6);
    state = runTracking(state, DUSK_SECONDS / 2 + 1);
    expect(state.blend).toBe(2);
    expect(isSettled(state)).toBe(true);
  });

  it('takes night back to day through dusk, in two fades, never below day', () => {
    const state = cycleTimeOfDay(at('night', 2));
    expect(state.target).toBe('day');
    let passedDusk = false;
    const end = runTracking(state, 2 * DUSK_SECONDS, (s) => {
      if (Math.abs(s.blend - 1) < 0.02) passedDusk = true;
    });
    expect(passedDusk).toBe(true);
    expect(end.blend).toBeCloseTo(0, 9);
    expect(runTracking(state, 2 * DUSK_SECONDS - 0.5).blend).toBeGreaterThan(0);
  });

  it('stops a running day and aims one setting past the nearest', () => {
    const running = { ...at('day', 1.3), running: true };
    const pressed = cycleTimeOfDay(running);
    expect(pressed.running).toBe(false);
    expect(pressed.target).toBe('night');
  });
});

describe('the running day (cycle)', () => {
  it('passes dusk at one minute, night at two, dusk at three and day at four', () => {
    const start = startCycle(createDaylight());
    expect(start.running).toBe(true);
    expect(start.direction).toBe(1);
    const at60 = runTracking(start, 60);
    expect(at60.blend).toBeCloseTo(1, 1);
    expect(Math.abs(at60.blend - 1)).toBeLessThan(0.02);
    const at120 = runTracking(at60, 60);
    expect(Math.abs(at120.blend - 2)).toBeLessThan(0.02);
    const at180 = runTracking(at120, 60);
    expect(Math.abs(at180.blend - 1)).toBeLessThan(0.02);
    expect(at180.direction).toBe(-1);
    const at240 = runTracking(at180, 60);
    expect(Math.abs(at240.blend)).toBeLessThan(0.02);
    expect(at240.running).toBe(true);
  });

  it('turns back at night and at day (cycle direction)', () => {
    const directions: { elapsed: number; direction: 1 | -1 }[] = [];
    runTracking(startCycle(createDaylight()), CYCLE_SECONDS + 10, (s, elapsed) => directions.push({ elapsed, direction: s.direction }));
    for (const { elapsed, direction } of directions) {
      if (elapsed > 121 && elapsed < 239) expect(direction).toBe(-1);
      if (elapsed < 119 || elapsed > 241) expect(direction).toBe(1);
    }
    expect(startCycle(at('night', 2)).direction).toBe(-1);
  });

  it('moves only a small, fixed amount over a very long frame (cycle)', () => {
    const start = startCycle(at('dusk', 1));
    expect(stepDaylight(start, 10).blend - 1).toBeCloseTo((DUSK_SECONDS * 4) / CYCLE_SECONDS, 12);
    expect(stepDaylight(start, 3600).blend).toBe(stepDaylight(start, 10).blend);
  });

  it('reflects off night rather than passing it (cycle)', () => {
    const near = { ...at('dusk', 1.99), running: true, direction: 1 as const };
    const next = stepDaylight(near, 1.5);
    expect(next.blend).toBeCloseTo(2 - (1.99 + 0.025 - 2), 12);
    expect(next.direction).toBe(-1);
  });

  it('stopCycle makes the nearest setting the goal and settles there within 0.75 s (cycle)', () => {
    const stopped = stopCycle({ ...at('day', 1.3), running: true });
    expect(stopped.running).toBe(false);
    expect(stopped.target).toBe('dusk');
    expect(isSettled(runTracking(stopped, 0.75))).toBe(true);
    expect(runTracking(stopped, 0.75).blend).toBe(1);
  });

  it('shows the nearest setting while running and the chosen one otherwise', () => {
    expect(shownTimeOfDay({ ...at('day', 1.6), running: true })).toBe('night');
    expect(shownTimeOfDay(at('day', 1.6))).toBe('day');
    expect(isSettled({ ...at('dusk', 1), running: true })).toBe(false);
  });
});

describe('the night keyframe', () => {
  it('is cool, dim and dark, lit from higher than the dusk sun, at full glow', () => {
    const night = daylightAt(2);
    expect(night.sun.color.getHex()).toBe(PALETTE.nightSun);
    expect(night.sky.getHex()).toBe(PALETTE.nightSky);
    expect(night.ground.getHex()).toBe(PALETTE.nightGround);
    expect(night.sun.direction.distanceTo(NIGHT_SUN_DIRECTION)).toBeLessThan(1e-12);
    expect(night.sun.direction.y).toBeGreaterThan(DUSK_SUN_DIRECTION.y);
    expect(night.sun.intensity).toBeLessThan(daylightAt(1).sun.intensity);
    expect(night.skyIntensity).toBeLessThan(daylightAt(1).skyIntensity);
    expect(night.sun.color.b).toBeGreaterThan(night.sun.color.r);
    expect(night.sky.b).toBeGreaterThan(night.sky.r);
    expect(night.glow).toBe(1);
    expect(NIGHT_SUN_DIRECTION.length()).toBeCloseTo(1, 12);
  });

  it('lies strictly between dusk and night a quarter of the way', () => {
    const [dusk, mid, night] = [daylightAt(1), daylightAt(1.25), daylightAt(2)];
    const picks: ((l: typeof dusk) => Color)[] = [(l) => l.sun.color, (l) => l.sky, (l) => l.ground];
    for (const pick of picks) {
      for (const channel of ['r', 'g', 'b'] as const) {
        const [a, m, b] = [pick(dusk)[channel], pick(mid)[channel], pick(night)[channel]];
        expect(m).toBeGreaterThanOrEqual(Math.min(a, b));
        expect(m).toBeLessThanOrEqual(Math.max(a, b));
      }
      expect(pick(mid).getHex()).not.toBe(pick(dusk).getHex());
      expect(pick(mid).getHex()).not.toBe(pick(night).getHex());
    }
    expect(mid.sun.intensity).toBeLessThan(dusk.sun.intensity);
    expect(mid.sun.intensity).toBeGreaterThan(night.sun.intensity);
    expect(mid.skyIntensity).toBeLessThan(dusk.skyIntensity);
    expect(mid.skyIntensity).toBeGreaterThan(night.skyIntensity);
    expect(mid.sun.direction.length()).toBeCloseTo(1, 12);
    for (const p of [0.5, 1, 1.25, 1.5, 1.99]) expect(daylightAt(p).sun.direction.length()).toBeCloseTo(1, 12);
  });

  it('clamps past night and before day', () => {
    expect(daylightAt(3)).toEqual(daylightAt(2));
    expect(daylightAt(-1)).toEqual(daylightAt(0));
  });

  it('keeps the moon on the sun radius', () => {
    const { scene, world, sun } = sampleScene();
    const radius = sun.position.length();
    applyDaylight(scene, world, 2);
    expect(sun.position.length()).toBeCloseTo(radius, 9);
    expect(sun.position.x).toBeGreaterThan(0);
    expect((scene.background as Color).getHex()).toBe(PALETTE.nightSky);
  });
});

describe('collectGlow', () => {
  it('finds every marked mesh, at least every lamp head and window', () => {
    const world = buildWorld(sampleLayout);
    world.updateMatrixWorld(true);
    const manual: (Mesh | SpotLight | PointLight)[] = [];
    let houses = 0;
    world.traverse((node) => {
      if ((node instanceof Mesh || node instanceof SpotLight || node instanceof PointLight) && node.userData.glow) manual.push(node);
      if (node.name === 'window') houses += (node as InstancedMesh).count / 4;
    });
    const glow = collectGlow(world);
    expect(new Set(glow)).toEqual(new Set(manual));
    expect(glow.length).toBe(manual.length);
    expect(houses).toBeGreaterThan(0);
    // Every house's windows are lit by the blocks of its stretch of table.
    expect(houses).toBe(sampleLayout.scenery.filter((item) => item.kind === 'building').length);
    expect(glow.filter((part) => part.name === 'window').length).toBeGreaterThan(0);
  });

  it('lights the same with the cached list as with a fresh search, all at 1 by night', () => {
    const a = sampleScene();
    const b = sampleScene();
    const cached = collectGlow(a.world);
    applyDaylight(a.scene, a.world, 2, cached);
    applyDaylight(b.scene, b.world, 2);
    const fresh = collectGlow(b.world);
    const level = (m: Mesh | SpotLight | PointLight): number => (m instanceof SpotLight || m instanceof PointLight ? m.intensity : (m.material as MeshStandardMaterial).emissiveIntensity);
    expect(cached.map(level)).toEqual(fresh.map(level));
    for (const m of cached) expect(level(m)).toBe(m instanceof SpotLight ? RAIL_BEAM.intensity : m instanceof PointLight ? LAMP_LIGHT.intensity : 1);
  });

  it('reads a mark without night as its dusk value, and honours an explicit night', () => {
    const { scene, world } = sampleScene();
    const old = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    old.userData.glow = { day: 0, dusk: 1 };
    const lamp = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    markGlow(lamp, { day: 0.4, dusk: 1, night: 0.6 });
    world.add(old, lamp);
    applyDaylight(scene, world, 2);
    expect((old.material as MeshStandardMaterial).emissiveIntensity).toBe(1);
    expect((lamp.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(0.6, 12);
    applyDaylight(scene, world, 1.5);
    expect((lamp.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(0.8, 12);
    applyDaylight(scene, world, 0);
    expect((lamp.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(0.4, 12);
  });
});

describe('paintDaylightButtons', () => {
  class FakeButton {
    textContent: string | null = 'stale';
    readonly attributes = new Map<string, string>();
    label: { textContent: string | null } | null = null;
    setAttribute(name: string, value: string): void {
      this.attributes.set(name, value);
    }
    querySelector(selector: string): { textContent: string | null } | null {
      return selector === '.label' ? this.label : null;
    }
  }

  it('names the chosen setting and reports the run as not pressed', () => {
    const [tod, run] = [new FakeButton(), new FakeButton()];
    expect(paintDaylightButtons(createDaylight(), tod, run)).toBe('day');
    expect(tod.textContent).toBe('Day');
    expect(tod.attributes.get('aria-label')).toBe('Time of day: Day');
    expect(tod.attributes.has('aria-pressed')).toBe(false);
    expect(run.attributes.get('aria-pressed')).toBe('false');
    paintDaylightButtons(cycleTimeOfDay(cycleTimeOfDay(createDaylight())), tod, run);
    expect(tod.textContent).toBe('Night');
    expect(tod.attributes.get('aria-label')).toBe('Time of day: Night');
  });

  it('writes the word into the label child and marks data-time-of-day', () => {
    const tod = new FakeButton();
    tod.label = { textContent: 'stale' };
    paintDaylightButtons(createDaylight(), tod, null);
    expect(tod.label.textContent).toBe('Day');
    expect(tod.textContent).toBe('stale');
    expect(tod.attributes.get('aria-label')).toBe('Time of day: Day');
    expect(tod.attributes.get('data-time-of-day')).toBe('day');
    paintDaylightButtons(cycleTimeOfDay(createDaylight()), tod, null);
    expect(tod.label.textContent).toBe('Dusk');
    expect(tod.attributes.get('data-time-of-day')).toBe('dusk');
  });

  it('follows the light while the day runs and shows the run pressed', () => {
    const [tod, run] = [new FakeButton(), new FakeButton()];
    let state = startCycle(createDaylight());
    const seen: string[] = [];
    for (let frame = 0; frame < 150 * 60; frame += 1) {
      state = stepDaylight(state, 1 / 60);
      paintDaylightButtons(state, tod, run);
      if (seen.at(-1) !== tod.textContent) seen.push(tod.textContent ?? '');
    }
    expect(seen).toEqual(['Day', 'Dusk', 'Night', 'Dusk']);
    expect(run.attributes.get('aria-pressed')).toBe('true');
    paintDaylightButtons(stopCycle(state), tod, run);
    expect(run.attributes.get('aria-pressed')).toBe('false');
    expect(tod.textContent).toBe('Dusk');
  });

  it('tolerates missing buttons', () => {
    expect(paintDaylightButtons(createDaylight(), null, undefined)).toBe('day');
  });
});

describe('sky panes', () => {
  function paneScene() {
    const { scene, world } = sampleScene();
    const pane = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: PALETTE.sky, emissive: PALETTE.sky }));
    markSkyPane(pane);
    const plain = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: PALETTE.grass, emissive: PALETTE.grass }));
    scene.add(pane, plain);
    return { scene, world, pane, plain };
  }

  it('takes the dusk sky at dusk and the night sky at night, in colour and emissive', () => {
    const { scene, world, pane } = paneScene();
    const panes = collectSkyPanes(scene);
    expect(panes).toEqual([pane]);
    const material = pane.material as MeshStandardMaterial;
    applyDaylight(scene, world, 1, [], panes);
    expect(material.color.getHex()).toBe(new Color(PALETTE.duskSky).multiplyScalar(PANE_DIFFUSE).getHex());
    expect(material.emissive.getHex()).toBe(PALETTE.duskSky);
    applyDaylight(scene, world, 2, [], panes);
    expect(material.color.getHex()).toBe(new Color(PALETTE.nightSky).multiplyScalar(PANE_DIFFUSE).getHex());
    expect(material.emissive.getHex()).toBe(PALETTE.nightSky);
  });

  it('leaves a mesh that is not a pane alone', () => {
    const { scene, world, plain } = paneScene();
    applyDaylight(scene, world, 2, [], collectSkyPanes(scene));
    expect((plain.material as MeshStandardMaterial).color.getHex()).toBe(PALETTE.grass);
  });
});

describe('room fill at night', () => {
  it('rises from nothing by day to a dim moonlit level at night', () => {
    expect(roomFillAt(0)).toBe(0);
    expect(roomFillAt(1)).toBeGreaterThan(0);
    expect(roomFillAt(1)).toBeLessThan(roomFillAt(2));
    expect(roomFillAt(2)).toBe(ROOM_FILL_NIGHT);
  });

  it('gives room surfaces a non-zero emissive at night and leaves the board alone', () => {
    const { scene, world } = sampleScene();
    const room = buildRoom(boardSize(sampleLayout));
    scene.add(room);
    const surfaces = collectRoomSurfaces(room);
    const wall = surfaces.find((m) => m.name === 'wall-north');
    expect(wall).toBeDefined();
    const board = world.getObjectByName('timber') as Mesh;
    const boardMaterial = board.material as MeshStandardMaterial;
    const before = { intensity: boardMaterial.emissiveIntensity, emissive: boardMaterial.emissive.getHex() };
    applyDaylight(scene, world, 2, [], [], surfaces);
    const material = (wall as Mesh).material as MeshStandardMaterial;
    expect(material.emissiveIntensity).toBe(ROOM_FILL_NIGHT);
    expect(material.emissive.getHex()).not.toBe(0);
    expect(boardMaterial.emissiveIntensity).toBe(before.intensity);
    expect(boardMaterial.emissive.getHex()).toBe(before.emissive);
    applyDaylight(scene, world, 0, [], [], surfaces);
    expect(material.emissiveIntensity).toBe(0);
  });

  it('leaves the laptop, the lamp and the sky pane out of the fill', () => {
    const surfaces = collectRoomSurfaces(buildRoom(boardSize(sampleLayout))).map((m) => m.name);
    for (const name of ['laptop-screen', 'lamp-head', 'window-pane', 'glass']) expect(surfaces).not.toContain(name);
    expect(surfaces).toContain('floor');
  });
});
