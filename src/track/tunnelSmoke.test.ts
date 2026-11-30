import { describe, expect, it } from 'vitest';
import { ARCH_TOP } from './constants';
import { MAX_STEP_SECONDS } from './motion';
import { createSmoke, type Puff, stepSmoke } from './smoke';
import { makeLayout, westHill, westLoop } from './testLayouts';
import { boreCoordinates, tunnelBore } from './tunnelBore';
import { confinePuff, DEFAULT_TUNNEL_SMOKE_CONFIG as C, tunnelConfiner } from './tunnelSmoke';

const layout = makeLayout(westLoop(), 6, 11);
layout.hill = westHill();
const bore = (() => {
  const b = tunnelBore(layout);
  if (!b) throw new Error('west bore expected');
  return b;
})();

const puffAt = (x: number, y: number, z: number, squash = 0): Puff => ({
  serial: 0, age: 0.2, life: 1.2, x, y, z, vx: 0, vz: 0, size: 0.04, darkness: 0.5, squash,
});
const STEP = 1 / 60;

describe('confinePuff inside the bore', () => {
  it('holds a risen puff under the roof and slides it toward the south mouth past halfway', () => {
    const out = confinePuff(puffAt(1.5, 0.515, 7), puffAt(1.5, 0.52, 7), STEP, bore);
    expect(out.y).toBeCloseTo(ARCH_TOP - 0.03, 9);
    expect(out.z).toBeCloseTo(7 + C.slideSpeed * STEP, 9);
  });

  it('slides toward the north mouth on the near half', () => {
    const out = confinePuff(puffAt(1.5, 0.515, 6), puffAt(1.5, 0.52, 6), STEP, bore);
    expect(out.z).toBeCloseTo(6 - C.slideSpeed * STEP, 9);
  });

  it('leaves a puff under the ceiling where it is', () => {
    const out = confinePuff(puffAt(1.5, 0.44, 7), puffAt(1.5, 0.45, 7), STEP, bore);
    expect(out.y).toBe(0.45);
    expect(out.z).toBeCloseTo(7, 9);
  });

  it('keeps a puff off the side wall', () => {
    const out = confinePuff(puffAt(1.7, 0.4, 7), puffAt(1.74, 0.4, 7), STEP, bore);
    expect(out.x).toBeCloseTo(1.5 + 0.21, 9);
  });

  it('grows squash each frame and saturates at 1', () => {
    const one = confinePuff(puffAt(1.5, 0.4, 7, 0), puffAt(1.5, 0.4, 7, 0), 0.05, bore);
    expect(one.squash).toBeCloseTo(C.squashRate * 0.05, 9);
    let p = puffAt(1.5, 0.4, 7);
    for (let i = 0; i < 10; i += 1) p = confinePuff(p, p, 0.05, bore);
    expect(p.squash).toBe(1);
  });
});

describe('confinePuff outside the bore', () => {
  it('lingers just past a mouth, relaxes squash and keeps age', () => {
    const before = puffAt(1.5, 0.4, 9.1, 1);
    const moved = { ...puffAt(1.5, 0.42, 9.2, 1), age: 0.3 };
    const out = confinePuff(before, moved, STEP, bore);
    expect(out.z).toBeCloseTo(9.1 + 0.1 * C.linger, 9);
    expect(out.y).toBeCloseTo(0.4 + 0.02 * C.linger, 9);
    expect(out.squash).toBeCloseTo(1 - C.relaxRate * STEP, 9);
    expect(out.age).toBe(0.3);
    expect(out.life).toBe(moved.life);
  });

  it('moves fully when well past the reach', () => {
    const out = confinePuff(puffAt(1.5, 0.4, 9.4), puffAt(1.5, 0.42, 9.5), STEP, bore);
    expect(out.z).toBe(9.5);
    expect(out.y).toBe(0.42);
  });

  it('moves fully when off to the side of the mouth', () => {
    const out = confinePuff(puffAt(1.9, 0.4, 9.1), puffAt(1.9, 0.42, 9.2), STEP, bore);
    expect(out.z).toBe(9.2);
  });

  it('returns moved itself for a bad step', () => {
    const moved = puffAt(1.5, 0.52, 7);
    expect(confinePuff(puffAt(1.5, 0.5, 7), moved, 0, bore)).toBe(moved);
    expect(confinePuff(puffAt(1.5, 0.5, 7), moved, -1, bore)).toBe(moved);
    expect(confinePuff(puffAt(1.5, 0.5, 7), moved, Number.NaN, bore)).toBe(moved);
  });
});

describe('a long frame', () => {
  it('keeps a puff held at the ceiling under the roof after one capped step', () => {
    const held = puffAt(1.5, ARCH_TOP - C.roofGap, 7, 1);
    const moved = puffAt(1.5, ARCH_TOP - C.roofGap + 0.25 * MAX_STEP_SECONDS, 7, 1);
    const out = confinePuff(held, moved, MAX_STEP_SECONDS, bore);
    expect(out.y).toBeLessThanOrEqual(ARCH_TOP - C.roofGap + 1e-9);
  });

  it('keeps every puff over the bore span under the roof across a hitch', () => {
    const confine = tunnelConfiner(bore);
    let s = createSmoke();
    const frame = (dt: number) => {
      s = stepSmoke(s, { source: { x: 1.5, y: 0.435, z: 7 }, wheelAngle: 0.1, turned: Math.PI / 2, effort: 0.5, dt, confine });
    };
    for (let i = 0; i < 40; i += 1) frame(STEP);
    frame(1);
    for (let i = 0; i < 30; i += 1) frame(STEP);
    for (const p of s.puffs) {
      const { along, across } = boreCoordinates(bore, p.x, p.z);
      if (along >= 0 && along <= bore.length && Math.abs(across) <= bore.halfWidth) {
        expect(p.y).toBeLessThanOrEqual(ARCH_TOP - C.roofGap + 1e-9);
      }
    }
  });
});

describe('tunnelConfiner through stepSmoke', () => {
  const run = () => {
    const confine = tunnelConfiner(bore);
    let s = createSmoke();
    for (let i = 0; i < 60; i += 1) {
      s = stepSmoke(s, { source: { x: 1.5, y: 0.435, z: 7 }, wheelAngle: 0.1, turned: Math.PI / 2, effort: 0.5, dt: STEP, confine });
    }
    return s;
  };

  it('keeps every inside puff under the roof and is deterministic', () => {
    const s = run();
    expect(s.puffs.length).toBeGreaterThan(5);
    for (const p of s.puffs) {
      const { along, across } = boreCoordinates(bore, p.x, p.z);
      if (along >= 0 && along <= bore.length && Math.abs(across) <= bore.halfWidth) {
        expect(p.y).toBeLessThanOrEqual(ARCH_TOP - 0.03 + 1e-9);
      }
    }
    expect(run()).toEqual(s);
  });
});
