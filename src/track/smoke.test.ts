import { describe, expect, it } from 'vitest';
import { TRACK_GAUGE } from './constants';
import { TAU } from './wheels';
import { MAX_STEP_SECONDS } from './motion';
import { createSmoke, DEFAULT_SMOKE_CONFIG, PUFF_POOL, puffLook, type Puff, type SmokeInput, type SmokeState, stepSmoke } from './smoke';

// The engine's wheel radius, 0.2 x the gauge (LOCOMOTIVE_WHEEL_RADIUS in src/render/locomotive.ts); track code may not import the render layer.
const LOCOMOTIVE_WHEEL_RADIUS = 0.2 * TRACK_GAUGE;

const source = { x: 1, y: 0.3, z: 2 };
const q = TAU / 4;
const input = (over: Partial<SmokeInput> = {}): SmokeInput => ({ source, wheelAngle: 0, turned: 0, effort: 0, dt: 1 / 60, ...over });

/** Steps `frames` frames of `dt` seconds with the wheel turning at `beatsPerSecond` beats. */
function run(state: SmokeState, frames: number, dt: number, beatsPerSecond: number, effort: number): SmokeState {
  let angle = 0;
  let s = state;
  for (let i = 0; i < frames; i += 1) {
    const turned = beatsPerSecond * q * dt;
    s = stepSmoke(s, input({ wheelAngle: angle, turned, effort, dt }));
    angle = (((angle + turned) % TAU) + TAU) % TAU;
  }
  return s;
}

describe('stepSmoke', () => {
  it('starts empty', () => {
    expect(createSmoke()).toEqual({ effort: 0, nextSerial: 0, puffs: [] });
  });

  it('returns the same object for a bad dt or bad inputs', () => {
    const s = createSmoke();
    expect(stepSmoke(s, input({ dt: 0 }))).toBe(s);
    expect(stepSmoke(s, input({ dt: -1 }))).toBe(s);
    expect(stepSmoke(s, input({ dt: Number.NaN }))).toBe(s);
    expect(stepSmoke(s, input({ turned: Number.NaN }))).toBe(s);
    expect(stepSmoke(s, input({ effort: Number.NaN }))).toBe(s);
  });

  it('births nothing while the wheel is still', () => {
    expect(run(createSmoke(), 300, 1 / 60, 0, 1).puffs).toHaveLength(0);
  });

  it('births one puff at the source on a quarter-turn, shaded by the eased effort', () => {
    const next = stepSmoke(createSmoke(), input({ turned: q, effort: 1, dt: 0.4 }));
    expect(next.puffs).toHaveLength(1);
    const puff = next.puffs[0];
    // The beat lands on the frame's very end, so the puff is born right at the chimney.
    expect(puff?.serial).toBe(0);
    expect(puff?.x).toBeCloseTo(source.x, 9);
    expect(puff?.y).toBeCloseTo(source.y, 9);
    expect(puff?.z).toBeCloseTo(source.z, 9);
    expect(puff?.darkness).toBeCloseTo(next.effort, 12);
    expect(next.nextSerial).toBe(1);
  });

  it('births four puffs for four beats in one frame, with ascending ages inside the frame', () => {
    const dt = 0.2;
    const next = stepSmoke(createSmoke(), input({ turned: TAU, effort: 0.5, dt }));
    expect(next.puffs).toHaveLength(4);
    const ages = next.puffs.map((p) => p.age);
    for (let i = 1; i < ages.length; i += 1) expect(ages[i]).toBeLessThan(ages[i - 1] ?? 0);
    for (const age of ages) {
      expect(age).toBeGreaterThanOrEqual(0);
      expect(age).toBeLessThanOrEqual(dt);
    }
  });

  it('starts a puff born part-way through a frame already drifted and risen for its age', () => {
    // Two quarter-turns over the frame: the first beat falls half-way, so that puff is half a frame old.
    const dt = 0.2;
    const next = stepSmoke(createSmoke(), input({ turned: 2 * q, effort: 0, dt }));
    const early = next.puffs[0];
    expect(early?.age).toBeCloseTo(dt / 2, 9);
    const age = early?.age ?? 0;
    expect(early?.x).toBeCloseTo(source.x + ((early?.vx ?? 0) + DEFAULT_SMOKE_CONFIG.wind.x) * age, 12);
    expect(early?.y).toBeCloseTo(source.y + DEFAULT_SMOKE_CONFIG.rise * age, 12);
    expect(early?.z).toBeCloseTo(source.z + ((early?.vz ?? 0) + DEFAULT_SMOKE_CONFIG.wind.z) * age, 12);
    expect(early?.y).toBeGreaterThan(next.puffs[1]?.y ?? Infinity);
  });

  it('moves a puff by its drift and rise each frame', () => {
    const first = stepSmoke(createSmoke(), input({ turned: q, effort: 1, dt: 0.1 }));
    const born = first.puffs[0];
    const dt = 1 / 30;
    const next = stepSmoke(first, input({ dt }));
    const moved = next.puffs[0];
    expect(born).toBeDefined();
    expect(moved?.x).toBeCloseTo((born?.x ?? 0) + ((born?.vx ?? 0) + DEFAULT_SMOKE_CONFIG.wind.x) * dt, 12);
    expect(moved?.z).toBeCloseTo((born?.z ?? 0) + ((born?.vz ?? 0) + DEFAULT_SMOKE_CONFIG.wind.z) * dt, 12);
    expect(moved?.y).toBeCloseTo((born?.y ?? 0) + DEFAULT_SMOKE_CONFIG.rise * dt, 12);
  });

  it('drops a puff once its age reaches its life', () => {
    let s = stepSmoke(createSmoke(), input({ turned: q, effort: 0, dt: 0.1 }));
    expect(s.puffs).toHaveLength(1);
    for (let i = 0; i < 20; i += 1) s = stepSmoke(s, input({ dt: 0.1 }));
    expect(s.puffs).toHaveLength(0);
  });

  it('eases effort toward the input', () => {
    // One 0.25 s frame (the cap) against a 0.4 s time constant.
    const s = stepSmoke(createSmoke(), input({ effort: 1, dt: 0.25 }));
    expect(s.effort).toBeCloseTo(1 - Math.exp(-0.25 / DEFAULT_SMOKE_CONFIG.effortTimeConstant), 6);
  });

  it('caps the frame time at MAX_STEP_SECONDS', () => {
    const a = stepSmoke(createSmoke(), input({ effort: 1, dt: 10 }));
    const b = stepSmoke(createSmoke(), input({ effort: 1, dt: MAX_STEP_SECONDS }));
    expect(a).toEqual(b);
  });

  it('makes a puff born at full effort bigger, darker and more opaque than a coasting one', () => {
    const born = (effort: number): Puff => {
      const s = stepSmoke({ ...createSmoke(), effort }, input({ turned: q, effort, dt: 0.25 }));
      const puff = s.puffs[0];
      if (!puff) throw new Error('no puff was born');
      return puff;
    };
    const hard = born(1);
    const soft = born(0.15);
    expect(hard.size).toBeGreaterThan(soft.size);
    expect(puffLook(hard).darkness).toBeGreaterThan(puffLook(soft).darkness);
    expect(puffLook(hard).opacity).toBeGreaterThan(puffLook(soft).opacity);
  });

  it('never holds more than the pool, and recycles the oldest', () => {
    let s = createSmoke();
    let angle = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 400; i += 1) {
      // 32 beats per second.
      const turned = 32 * q * dt;
      s = stepSmoke(s, input({ wheelAngle: angle, turned, effort: 1, dt }));
      angle = (((angle + turned) % TAU) + TAU) % TAU;
      expect(s.puffs.length).toBeLessThanOrEqual(PUFF_POOL);
    }
    expect(s.puffs.length).toBeGreaterThan(0);
    // The newest puff always survives.
    expect(s.puffs.some((p) => p.serial === s.nextSerial - 1)).toBe(true);
    const oldest = Math.max(...s.puffs.map((p) => p.age));
    expect(oldest).toBeLessThan(DEFAULT_SMOKE_CONFIG.life + DEFAULT_SMOKE_CONFIG.lifePerEffort);
  });

  it('is deterministic', () => {
    expect(run(createSmoke(), 200, 1 / 60, 20, 0.7)).toEqual(run(createSmoke(), 200, 1 / 60, 20, 0.7));
  });

  it('keeps every number finite over 1000 frames', () => {
    const s = run(createSmoke(), 1000, 1 / 60, 30, 1);
    expect(Number.isFinite(s.effort)).toBe(true);
    for (const puff of s.puffs) {
      for (const value of Object.values(puff)) expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('has a pool that covers top-notch, full-effort smoke', () => {
    const turnsPerSecond = 2 / (TAU * LOCOMOTIVE_WHEEL_RADIUS);
    const needed = Math.ceil(turnsPerSecond * 4 * (DEFAULT_SMOKE_CONFIG.life + DEFAULT_SMOKE_CONFIG.lifePerEffort));
    expect(PUFF_POOL).toBeGreaterThanOrEqual(needed);
  });
});

describe('puffLook', () => {
  const base = { serial: 0, age: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vz: 0, size: 0.05, darkness: 0.5, squash: 0 };

  it('keeps opacity in [0, 1] and reaches 0 at the end of life', () => {
    for (let i = 0; i <= 10; i += 1) {
      const { opacity } = puffLook({ ...base, age: i / 10 });
      expect(opacity).toBeGreaterThanOrEqual(0);
      expect(opacity).toBeLessThanOrEqual(1);
    }
    expect(puffLook({ ...base, age: 1 }).opacity).toBe(0);
  });

  it('grows monotonically', () => {
    let last = 0;
    for (let i = 0; i < 10; i += 1) {
      const { scale } = puffLook({ ...base, age: i / 10 });
      expect(scale).toBeGreaterThan(last);
      last = scale;
    }
  });
});

describe('confine hook and squash look', () => {
  const beats = (confine?: SmokeInput['confine']) => {
    const extra = confine ? { confine } : {};
    let s = createSmoke();
    let angle = 0;
    for (let i = 0; i < 30; i += 1) {
      const turned = 6 * q * (1 / 60);
      s = stepSmoke(s, input({ wheelAngle: angle, turned, effort: 0.5, dt: 1 / 60, ...extra }));
      angle = (((angle + turned) % TAU) + TAU) % TAU;
    }
    return s;
  };

  it('an identity confiner gives the same states as none', () => {
    expect(beats((_previous, moved) => moved)).toEqual(beats());
  });

  it('a confiner reaches aged puffs and newborns alike', () => {
    const s = beats((_previous, moved) => ({ ...moved, y: 0.5 }));
    expect(s.puffs.length).toBeGreaterThan(1);
    for (const puff of s.puffs) expect(puff.y).toBe(0.5);
  });

  it('puffLook is round at squash 0 and wide and low at squash 1', () => {
    const base: Puff = { serial: 0, age: 0.3, life: 1, x: 0, y: 0, z: 0, vx: 0, vz: 0, size: 0.05, darkness: 0.5, squash: 0 };
    const round = puffLook(base);
    expect(round.width).toBeCloseTo(round.scale, 9);
    expect(round.height).toBeCloseTo(round.scale, 9);
    const flat = puffLook({ ...base, squash: 1 });
    expect(flat.width).toBeCloseTo(1.7 * flat.scale, 9);
    expect(flat.height).toBeCloseTo(0.4 * flat.scale, 9);
  });
});
