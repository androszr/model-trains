import { describe, expect, it } from 'vitest';
import { MAX_STEP_SECONDS } from './motion';
import { createSlack, DEFAULT_SLACK_CONFIG, SLACK_MAX, type SlackState, stepSlack, wagonSteps } from './slack';
import { BOGIE_SPAN, type PathSampler, WAGON_COUNT, WAGON_LENGTH, wagonPoses } from './wagons';

const DT = 1 / 60;
const MAX = DEFAULT_SLACK_CONFIG.max;

/** `list[i]`, failing the test rather than yielding `undefined`. */
function at(list: readonly number[], i: number): number {
  const item = list[i];
  if (item === undefined) throw new Error(`no item at ${i}`);
  return item;
}

function inRange(state: SlackState): void {
  for (const gap of state.extraGaps) {
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(MAX);
  }
}

/** Steps `state` through `frames` frames of `stepFor(i)` distance each. */
function run(state: SlackState, frames: number, stepFor: (i: number) => number, check?: (s: SlackState, i: number) => void): SlackState {
  let s = state;
  for (let i = 0; i < frames; i += 1) {
    s = stepSlack(s, stepFor(i), DT);
    check?.(s, i);
  }
  return s;
}

describe('createSlack', () => {
  it('starts at rest with three couplings at their rest gap', () => {
    expect(createSlack()).toEqual({ speed: 0, pull: 0, extraGaps: [0, 0, 0] });
    expect(createSlack(2).extraGaps).toEqual([0, 0]);
  });

  it('an empty train has no couplings, still tracks speed, and has no wagon steps', () => {
    const empty = createSlack(0);
    expect(empty.extraGaps).toEqual([]);
    const next = stepSlack(empty, 1.5 * DT, DT);
    expect(next.extraGaps).toEqual([]);
    expect(next.speed).toBeGreaterThan(0);
    expect(wagonSteps(0.025, [], [])).toEqual([]);
  });
});

describe('stepSlack', () => {
  it('uses the planned constants', () => {
    expect(SLACK_MAX).toBe(0.03);
    expect(DEFAULT_SLACK_CONFIG).toEqual({ max: 0.03, pullReference: 0.8, timeConstant: 0.35 });
  });

  it('never stretches a coupling at a steady speed', () => {
    // One priming frame at the steady speed, with no history, from a state already moving.
    let s: SlackState = { speed: 1.5, pull: 0, extraGaps: [0, 0, 0] };
    s = run(s, 180, () => 1.5 / 60, (state) => {
      expect(state.extraGaps).toEqual([0, 0, 0]);
    });
    expect(s.speed).toBeCloseTo(1.5, 9);
  });

  it('opens the front gap on the first moving frame from rest', () => {
    const s = stepSlack(createSlack(), 1.5 / 60, DT);
    expect(at(s.extraGaps, 0)).toBeGreaterThan(0);
    expect(s.speed).toBeCloseTo(1.5, 9);
    inRange(s);
  });

  it('pulls the front coupling taut on a start from rest the same way at any frame rate, then ripples back', () => {
    const pullAway = (dt: number): { peaks: number[]; peakFrames: number[]; final: readonly number[] } => {
      const peaks = [0, 0, 0];
      const peakFrames = [0, 0, 0];
      let s = createSlack();
      const frames = Math.round(4 / dt);
      for (let i = 0; i < frames; i += 1) {
        // One step from rest to 1.5 cells/s, then steady: today's page load.
        s = stepSlack(s, 1.5 * dt, dt);
        s.extraGaps.forEach((gap, k) => {
          if (gap > at(peaks, k)) {
            peaks[k] = gap;
            peakFrames[k] = i;
          }
        });
      }
      return { peaks, peakFrames, final: s.extraGaps };
    };
    const sixty = pullAway(1 / 60);
    const fast = pullAway(1 / 144);
    expect(at(sixty.peaks, 0)).toBeGreaterThan(0.5 * MAX);
    expect(at(fast.peaks, 0)).toBeGreaterThan(0.5 * MAX);
    expect(Math.abs(at(sixty.peaks, 0) - at(fast.peaks, 0))).toBeLessThanOrEqual(0.1 * Math.max(at(sixty.peaks, 0), at(fast.peaks, 0)));
    for (const run of [sixty, fast]) {
      // The pull reaches each coupling later than the one in front, and the last one still moves visibly.
      expect(at(run.peakFrames, 0)).toBeLessThan(at(run.peakFrames, 1));
      expect(at(run.peakFrames, 1)).toBeLessThan(at(run.peakFrames, 2));
      expect(at(run.peaks, 2)).toBeGreaterThan(0.1 * MAX);
      // And all of it settles back once the train is rolling steadily.
      for (const gap of run.final) expect(gap).toBeLessThan(MAX / 10);
    }
  });

  it('never pushes a wagon backwards while the engine pulls away from rest', () => {
    const line: PathSampler = { length: 1000, poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } }) };
    const overhang = (WAGON_LENGTH - BOGIE_SPAN) / 2;
    // Each wagon's front buffer, from the real placement maths and the stretched gaps.
    const fronts = (locoRear: number, gaps: readonly number[]): number[] =>
      wagonPoses(line, locoRear, WAGON_COUNT, gaps).map((pose) => pose.frontBogie.x + overhang);
    for (const hz of [60, 144, 240]) {
      const dt = 1 / hz;
      let s = createSlack();
      let locoRear = 10;
      let before = fronts(locoRear, s.extraGaps);
      for (let i = 0; i < Math.round(2 / dt); i += 1) {
        const step = 1.5 * dt;
        locoRear += step;
        s = stepSlack(s, step, dt);
        const after = fronts(locoRear, s.extraGaps);
        after.forEach((x, k) => {
          expect(x - at(before, k)).toBeGreaterThanOrEqual(-1e-12);
        });
        before = after;
      }
    }
  });

  it('drives the front gap to its cap under sustained acceleration, and never past it', () => {
    let s: SlackState = createSlack();
    s = run(s, 120, (i) => (0.8 / (60 * 60)) * (i + 1), (state) => inRange(state));
    expect(at(s.extraGaps, 0)).toBeGreaterThan(0.95 * MAX);
    expect(at(s.extraGaps, 0)).toBeLessThanOrEqual(MAX);
    // However hard it pulls, it is held at the cap.
    s = run(s, 60, (i) => (20 / (60 * 60)) * (i + 1), (state) => inRange(state));
    expect(at(s.extraGaps, 0)).toBeLessThanOrEqual(MAX);
  });

  it('ripples the stretch down the train while accelerating: front leads, back lags', () => {
    let lagged = false;
    run(createSlack(), 120, (i) => (0.8 / (60 * 60)) * (i + 1), (state) => {
      const [g0, g1, g2] = [at(state.extraGaps, 0), at(state.extraGaps, 1), at(state.extraGaps, 2)];
      expect(g0).toBeGreaterThanOrEqual(g1);
      expect(g1).toBeGreaterThanOrEqual(g2);
      if (g2 < g0) lagged = true;
    });
    expect(lagged).toBe(true);
  });

  it('keeps every gap in [0, max] over a scripted drive', () => {
    // Accelerate, hold, brake, stop, then accelerate backwards — every frame checked.
    const speeds: number[] = [];
    for (let i = 0; i < 120; i += 1) speeds.push(0.8 * (i + 1) * DT);
    for (let i = 0; i < 120; i += 1) speeds.push(1.6);
    for (let i = 0; i < 120; i += 1) speeds.push(Math.max(0, 1.6 - 2 * (i + 1) * DT));
    for (let i = 0; i < 60; i += 1) speeds.push(0);
    for (let i = 0; i < 120; i += 1) speeds.push(-0.8 * (i + 1) * DT);
    for (let i = 0; i < 60; i += 1) speeds.push(-1.6);
    for (let i = 0; i < 20; i += 1) speeds.push(i % 2 === 0 ? 3 : -3);
    expect(speeds.length).toBeGreaterThanOrEqual(600);
    run(createSlack(), speeds.length, (i) => at(speeds, i) * DT, (state) => inRange(state));
  });

  it('relaxes smoothly back once the speed is steady', () => {
    let s = run(createSlack(), 120, (i) => (0.8 / (60 * 60)) * (i + 1));
    const cruise = s.speed * DT;
    // The first steady frame still sees the last bit of acceleration; from then on the target is 0.
    s = stepSlack(s, cruise, DT);
    // The front coupling only ever closes, and so does the widest gap: each
    // coupling behind may still be catching up with the one in front for a
    // moment, but none ever opens wider than the widest already is.
    let previous = s.extraGaps;
    s = run(s, 179, () => cruise, (state) => {
      expect(at(state.extraGaps, 0)).toBeLessThanOrEqual(at(previous, 0));
      expect(Math.max(...state.extraGaps)).toBeLessThanOrEqual(Math.max(...previous));
      previous = state.extraGaps;
    });
    for (const gap of s.extraGaps) expect(gap).toBeLessThan(MAX / 10);
  });

  it('never stretches a coupling while braking', () => {
    const start: SlackState = { speed: 1.5, pull: 0, extraGaps: [0, 0, 0] };
    run(start, 120, (i) => Math.max(0, 1.5 - (i + 1) * 0.02) * DT, (state) => {
      expect(state.extraGaps).toEqual([0, 0, 0]);
    });
  });

  it('never stretches a coupling while accelerating in reverse', () => {
    run(createSlack(), 120, (i) => -(0.8 / (60 * 60)) * (i + 1), (state) => {
      expect(state.extraGaps).toEqual([0, 0, 0]);
    });
  });

  it('returns the same state for a frame time or step that is not usable', () => {
    const s = createSlack();
    expect(stepSlack(s, 0.025, 0)).toBe(s);
    expect(stepSlack(s, 0.025, -1)).toBe(s);
    expect(stepSlack(s, 0.025, Number.NaN)).toBe(s);
    expect(stepSlack(s, Number.NaN, DT)).toBe(s);
  });

  it('never mutates its input', () => {
    const gaps = Object.freeze([0.01, 0.005, 0.001]);
    const s: SlackState = Object.freeze({ speed: 1, pull: 0.01, extraGaps: gaps });
    const next = stepSlack(s, 0.03, DT);
    expect(s).toEqual({ speed: 1, pull: 0.01, extraGaps: [0.01, 0.005, 0.001] });
    expect(next).not.toBe(s);
    expect(next.extraGaps).not.toBe(gaps);
  });

  it('caps a long frame at MAX_STEP_SECONDS', () => {
    const s: SlackState = { speed: 0.5, pull: 0.01, extraGaps: [0.01, 0, 0] };
    expect(stepSlack(s, 0.3, 5)).toEqual(stepSlack(s, 0.3, MAX_STEP_SECONDS));
    expect(stepSlack(s, 0.3, 5).speed).toBeCloseTo(0.3 / MAX_STEP_SECONDS, 12);
  });
});

describe('wagonSteps', () => {
  it('is the engine step for every wagon when no coupling changes', () => {
    expect(wagonSteps(0.025, [0.01, 0.02, 0], [0.01, 0.02, 0])).toEqual([0.025, 0.025, 0.025]);
  });

  it('holds back every wagon behind a coupling that opens, and adds the openings up down the train', () => {
    const steps = wagonSteps(0.025, [0, 0, 0], [0.01, 0.005, 0.002]);
    [0.015, 0.01, 0.008].forEach((expected, k) => expect(at(steps, k)).toBeCloseTo(expected, 12));
  });

  it('lets a wagon gain on the engine while the coupling in front closes', () => {
    const steps = wagonSteps(0.025, [0.03, 0, 0], [0.02, 0, 0]);
    steps.forEach((step) => expect(step).toBeCloseTo(0.035, 12));
  });

  it('matches each wagon’s real movement over a pull-away from rest', () => {
    const path: PathSampler = { length: 100, poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } }) };
    let s = createSlack();
    let distance = 50;
    for (let i = 0; i < 120; i += 1) {
      const step = 1.5 * DT;
      const next = stepSlack(s, step, DT);
      const before = wagonPoses(path, distance, WAGON_COUNT, s.extraGaps);
      const after = wagonPoses(path, distance + step, WAGON_COUNT, next.extraGaps);
      wagonSteps(step, s.extraGaps, next.extraGaps).forEach((moved, k) => {
        const a = after[k];
        const b = before[k];
        if (!a || !b) throw new Error(`no wagon ${k}`);
        expect(moved).toBeCloseTo(a.position.x - b.position.x, 9);
        expect(moved).toBeGreaterThanOrEqual(-1e-12);
      });
      s = next;
      distance += step;
    }
  });
});
