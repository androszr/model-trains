import { describe, expect, it } from 'vitest';
import { goodsRun, sampleLayout } from '../layouts/sample';
import { buildLoopPath } from '../track/path';
import { stationSpan, stationsOf } from '../track/stations';
import {
  createDelivery,
  cratesAboard,
  DWELL_SECONDS,
  describeDelivery,
  type DeliveryFrame,
  type DeliveryState,
  latePay,
  makeJob,
  shortestBetween,
  stepDelivery,
  type Stop,
} from './delivery';

const LOOP = 20;
const a: Stop = { id: 'a', name: 'A', start: 0, end: 4, length: 4 };
const b: Stop = { id: 'b', name: 'B', start: 10, end: 12, length: 2 };
const fixture = (): DeliveryState => createDelivery(a, b, LOOP) as DeliveryState;

const frame = (over: Partial<DeliveryFrame>): DeliveryFrame => ({ dt: 0.25, loopDistance: 2, speed: 0, onLoop: true, ...over });
const run = (s: DeliveryState, seconds: number, over: Partial<DeliveryFrame>): DeliveryState => {
  let state = s;
  const n = Math.round(seconds / 0.25);
  for (let i = 0; i < n; i += 1) state = stepDelivery(state, frame(over));
  return state;
};

const loaded = (): DeliveryState => run(fixture(), 2.1, { loopDistance: 2 });

describe('createDelivery and makeJob', () => {
  it('is null for a missing stop, the same stop twice, or a bad loop length', () => {
    expect(createDelivery(undefined, b, LOOP)).toBeNull();
    expect(createDelivery(a, undefined, LOOP)).toBeNull();
    expect(createDelivery(a, a, LOOP)).toBeNull();
    expect(createDelivery(a, b, 0)).toBeNull();
    expect(createDelivery(a, b, Number.NaN)).toBeNull();
  });

  it('takes the short way across the seam and is symmetric', () => {
    expect(shortestBetween(a, b, LOOP)).toBe(9);
    expect(shortestBetween(b, a, LOOP)).toBe(9);
    const seam: Stop = { id: 's', name: 'S', start: 18, end: 20, length: 2 };
    expect(shortestBetween(seam, a, LOOP)).toBe(3);
  });

  it('alternates direction and cycles crates 3, 4, 2 with pay 60, 80, 40', () => {
    const run0 = fixture().run;
    const jobs = [0, 1, 2, 3].map((i) => makeJob(i, run0));
    expect(jobs.map((j) => j.fromId)).toEqual(['a', 'b', 'a', 'b']);
    expect(jobs.map((j) => j.toId)).toEqual(['b', 'a', 'b', 'a']);
    expect(jobs.map((j) => j.crates)).toEqual([3, 4, 2, 3]);
    expect(jobs.map((j) => j.fullPay)).toEqual([60, 80, 40, 60]);
    expect(jobs[0]?.allowedSeconds).toBe(24);
  });
});

const sample = (): DeliveryState => {
  const path = buildLoopPath(sampleLayout);
  const span = (id: string): Stop => {
    const st = stationsOf(sampleLayout).find((s) => s.id === id);
    const sp = st && stationSpan(sampleLayout, st);
    return { id, name: st?.name ?? '', start: sp?.start ?? 0, end: sp?.end ?? 0, length: sp?.length ?? 0 };
  };
  return createDelivery(span(goodsRun.depotId), span(goodsRun.yardId), path?.length ?? 0) as DeliveryState;
};

describe('the sample map', () => {
  it('opens with Northfield to the yard and a 44 s allowance', () => {
    const s = sample();
    expect(s.job.fromId).toBe('station-1');
    expect(s.job.toId).toBe('station-4');
    expect(s.job.allowedSeconds).toBe(44);
    expect(describeDelivery(s)).toBe('Job 1 · 3 crates Northfield → Goods Yard · stop at Northfield to load · earned 0');
  });

  it('success criterion: stop at Northfield loads, stop at the yard delivers, pays, raises the total and starts the next job', () => {
    let s = sample();
    const north = s.run.depot;
    const yard = s.run.yard;
    s = run(s, 2.1, { loopDistance: north.start + 4 });
    expect(s.phase).toBe('carrying');
    s = run(s, 10, { loopDistance: north.start + 4 + 20, speed: 2 });
    s = run(s, 2.1, { loopDistance: yard.start + 2 });
    expect(s.delivered).toBe(1);
    expect(s.total).toBe(60);
    expect(s.lastOutcome?.pay).toBe(60);
    expect(s.job.index).toBe(1);
    expect(s.job.fromId).toBe('station-4');
    expect(describeDelivery(s).startsWith('Delivered on time, +60 · Job 2 · 4 crates Goods Yard → Northfield')).toBe(true);
  });
});

describe('stepDelivery', () => {
  it('ignores a bad dt and caps a long one', () => {
    const s = fixture();
    for (const dt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(stepDelivery(s, frame({ dt }))).toBe(s);
    expect(stepDelivery(s, frame({ dt: 5 })).dwell).toBe(0.25);
  });

  it('does nothing on open track, at the drop-off first, off the loop or while rolling', () => {
    expect(run(fixture(), 3, { loopDistance: 7 })).toMatchObject({ dwell: 0, phase: 'awaiting-pickup' });
    expect(run(fixture(), 3, { loopDistance: 11 })).toMatchObject({ dwell: 0, phase: 'awaiting-pickup' });
    expect(run(fixture(), 3, { loopDistance: 2, onLoop: false })).toMatchObject({ dwell: 0, phase: 'awaiting-pickup' });
    expect(run(fixture(), 3, { loopDistance: 2, speed: 0.1 })).toMatchObject({ dwell: 0, phase: 'awaiting-pickup' });
  });

  it('loads after the dwell, with the clock at 0', () => {
    expect(stepDelivery(fixture(), frame({})).phase).toBe('loading');
    const s = run(fixture(), DWELL_SECONDS + 0.1, {});
    expect(s.phase).toBe('carrying');
    expect(s.clock).toBe(0);
  });

  it('resets a half dwell when the train leaves', () => {
    let s = run(fixture(), 1.5, {});
    expect(s.phase).toBe('loading');
    s = stepDelivery(s, frame({ speed: 1 }));
    expect(s).toMatchObject({ dwell: 0, phase: 'awaiting-pickup' });
  });

  it('runs the clock only while carrying or unloading', () => {
    expect(run(fixture(), 1.5, {}).clock).toBe(0);
    const c = loaded();
    const rolled = run(c, 3, { loopDistance: 7, speed: 1 });
    expect(rolled.clock).toBeCloseTo(3, 5);
    expect(rolled.phase).toBe('carrying');
    expect(run(rolled, 1, { loopDistance: 11 }).phase).toBe('unloading');
  });

  it('counts a full allowance as on time, 7 s late as 53 and never below the floor', () => {
    const onTime = stepDelivery({ ...loaded(), clock: 23.75, phase: 'unloading', dwell: 1.75 }, frame({ loopDistance: 11 }));
    expect(onTime.lastOutcome).toEqual({ jobIndex: 0, secondsLate: 0, pay: 60 });
    const late = stepDelivery({ ...loaded(), clock: 30.75, phase: 'unloading', dwell: 1.75 }, frame({ loopDistance: 11 }));
    expect(late.lastOutcome?.secondsLate).toBe(7);
    expect(late.lastOutcome?.pay).toBe(53);
    expect(latePay(60, 10000)).toBe(15);
    expect(latePay(1, 999)).toBe(1);
  });

  it('treats the frame a reverse flips at speed exactly 0 as stopped', () => {
    expect(stepDelivery(fixture(), frame({ speed: -0 })).phase).toBe('loading');
  });
});

describe('describeDelivery', () => {
  it('writes each phase', () => {
    const s = fixture();
    expect(describeDelivery(s)).toBe('Job 1 · 3 crates A → B · stop at A to load · earned 0');
    expect(describeDelivery({ ...s, phase: 'loading' })).toBe('Loading 3 crates at A…');
    expect(describeDelivery({ ...s, phase: 'carrying', clock: 2 })).toBe('3 crates to B · 22 s left · earned 0');
    expect(describeDelivery({ ...s, phase: 'carrying', clock: 31 })).toBe('3 crates to B · 7 s late · earned 0');
    expect(describeDelivery({ ...s, phase: 'unloading' })).toBe('Unloading at B…');
  });

  it('switches to late only once the clock passes the allowance', () => {
    const s = fixture();
    expect(describeDelivery({ ...s, phase: 'carrying', clock: 24 })).toBe('3 crates to B · 0 s left · earned 0');
    expect(describeDelivery({ ...s, phase: 'carrying', clock: 24.5 })).toBe('3 crates to B · 1 s late · earned 0');
  });

  it('prefixes the last delivery', () => {
    const s = fixture();
    expect(describeDelivery({ ...s, lastOutcome: { jobIndex: 0, secondsLate: 0, pay: 60 }, total: 60 })).toContain('Delivered on time, +60 · Job 1');
    expect(describeDelivery({ ...s, lastOutcome: { jobIndex: 0, secondsLate: 7, pay: 53 }, total: 53 })).toContain('Delivered 7 s late, +53 · ');
  });

  it('falls back to the id for an empty name', () => {
    const s = createDelivery({ ...a, name: '' }, b, LOOP) as DeliveryState;
    expect(describeDelivery(s)).toContain('a → B');
  });
});

describe('more rules', () => {
  it('does not load at the drop-off before loading', () => {
    expect(run(fixture(), 3, { loopDistance: 11 }).phase).toBe('awaiting-pickup');
  });

  it('does not load with the train off the main loop', () => {
    expect(stepDelivery(fixture(), frame({ onLoop: false })).phase).toBe('awaiting-pickup');
  });

  it('does not load a creeping train', () => {
    expect(stepDelivery(fixture(), frame({ speed: 0.001 })).dwell).toBe(0);
  });

  it('starts the next pickup where the train already stands', () => {
    const next = stepDelivery({ ...loaded(), clock: 10, phase: 'unloading', dwell: 1.75 }, frame({ loopDistance: 11 }));
    expect(next.phase).toBe('awaiting-pickup');
    expect(next.job.fromId).toBe('b');
    expect(run(next, 2, { loopDistance: 11 }).phase).toBe('carrying');
  });

  it('keeps the job unchanged while carrying past the allowance', () => {
    const late = run(loaded(), 30, { loopDistance: 7, speed: 1 });
    expect(late.phase).toBe('carrying');
    expect(describeDelivery(late)).toContain('s late');
  });

  it('pays the first three jobs 60, 80 and 40 in full when on time', () => {
    expect([60, 80, 40].map((p) => latePay(p, 0))).toEqual([60, 80, 40]);
    expect([60, 80, 40].map((p) => latePay(p, 100000))).toEqual([15, 20, 10]);
  });
});

describe('cratesAboard', () => {
  const base = sample();
  const phased = (phase: DeliveryState['phase']): DeliveryState => ({ ...base, phase });

  it('counts the job\'s crates only between the end of loading and the end of unloading', () => {
    expect(cratesAboard(null)).toBe(0);
    expect(cratesAboard(phased('awaiting-pickup'))).toBe(0);
    expect(cratesAboard(phased('loading'))).toBe(0);
    expect(cratesAboard(phased('carrying'))).toBe(base.job.crates);
    expect(cratesAboard(phased('unloading'))).toBe(base.job.crates);
  });

  it('is zero again for the next job after a delivery', () => {
    let s = run(sample(), 2.1, { loopDistance: sample().run.depot.start + 4 });
    expect(cratesAboard(s)).toBe(3);
    s = run(s, 2.1, { loopDistance: s.run.yard.start + 2 });
    expect(s.phase).toBe('awaiting-pickup');
    expect(cratesAboard(s)).toBe(0);
  });
});
