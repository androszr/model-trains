import { describe, expect, it } from 'vitest';
import { goodsRun, sampleLayout } from '../layouts/sample';
import { stationAlong, walkMainRoute } from '../track/mainRoute';
import { routeStart } from '../track/route';
import { spanContains, stationsOf } from '../track/stations';
import {
  createDelivery,
  DWELL_SECONDS,
  describeDelivery,
  type DeliveryFrame,
  type DeliveryState,
  latePay,
  loadAboard,
  makeJob,
  pairCycle,
  shortestBetween,
  stepDelivery,
  type Stop,
} from './delivery';

const LOOP = 20;
const a: Stop = { id: 'a', name: 'A', start: 0, end: 4, length: 4 };
const b: Stop = { id: 'b', name: 'B', start: 10, end: 12, length: 2 };
const c: Stop = { id: 'c', name: 'C', start: 16, end: 18, length: 2 };
const fixture = (): DeliveryState => createDelivery([a, b], LOOP) as DeliveryState;
const three = (): DeliveryState => createDelivery([a, b, c], LOOP) as DeliveryState;

/**
 * A frame with the engine's centre `at` a distance along the main route (default 2, on platform A):
 * `beside` is every stop of the run whose platform holds it, `clear: false` is a train on a branch.
 */
type Place = Partial<Omit<DeliveryFrame, 'beside' | 'clearOfBranches'>> & { at?: number; clear?: boolean };
const frame = (over: Place, goods: DeliveryState = fixture()): DeliveryFrame => {
  const { at = 2, clear = true, ...rest } = over;
  const beside = goods.run.stops.filter((stop) => spanContains(stop, at, goods.run.loopLength)).map((stop) => stop.id);
  return { dt: 0.25, speed: 0, beside, clearOfBranches: clear, ...rest };
};
const run = (s: DeliveryState, seconds: number, over: Place): DeliveryState => {
  let state = s;
  const n = Math.round(seconds / 0.25);
  for (let i = 0; i < n; i += 1) state = stepDelivery(state, frame(over, s));
  return state;
};

const loaded = (): DeliveryState => run(fixture(), 2.1, { at: 2 });

describe('pairCycle', () => {
  it('is the plain alternation for two and the chained six pairs for three', () => {
    expect(pairCycle(2)).toEqual([[0, 1], [1, 0]]);
    expect(pairCycle(3)).toEqual([[0, 1], [1, 2], [2, 0], [0, 2], [2, 1], [1, 0]]);
  });

  it('lists every ordered pair of four exactly once', () => {
    const pairs = pairCycle(4);
    expect(pairs).toHaveLength(12);
    expect(new Set(pairs.map(([x, y]) => `${x}>${y}`)).size).toBe(12);
  });

  it('is empty for fewer than two', () => {
    expect(pairCycle(1)).toEqual([]);
    expect(pairCycle(0)).toEqual([]);
  });

  it('chains: every pair ends where the next begins, and the last returns to the first', () => {
    for (const n of [2, 3, 4]) {
      const pairs = pairCycle(n);
      pairs.forEach((pair, i) => expect(pair[1], `n=${n} i=${i}`).toBe((pairs[(i + 1) % pairs.length] as readonly [number, number])[0]));
    }
  });
});

describe('createDelivery and makeJob', () => {
  it('is null for fewer than two distinct stops or a bad loop length', () => {
    expect(createDelivery([a], LOOP)).toBeNull();
    expect(createDelivery([a, a], LOOP)).toBeNull();
    expect(createDelivery([a, undefined], LOOP)).toBeNull();
    expect(createDelivery([], LOOP)).toBeNull();
    expect(createDelivery([a, b], 0)).toBeNull();
    expect(createDelivery([a, b], Number.NaN)).toBeNull();
  });

  it('drops a missing or repeated stop and keeps the rest in order', () => {
    expect(createDelivery([a, undefined, b], LOOP)?.run.stops.map((s) => s.id)).toEqual(['a', 'b']);
    expect(createDelivery([a, b, a, c], LOOP)?.run.stops.map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('takes the short way across the seam and is symmetric', () => {
    expect(shortestBetween(a, b, LOOP)).toBe(9);
    expect(shortestBetween(b, a, LOOP)).toBe(9);
    const seam: Stop = { id: 's', name: 'S', start: 18, end: 20, length: 2 };
    expect(shortestBetween(seam, a, LOOP)).toBe(3);
  });

  it('alternates direction between two stops and cycles units 3, 4, 2', () => {
    const jobs = [0, 1, 2, 3].map((i) => makeJob(i, fixture().run));
    expect(jobs.map((j) => j.fromId)).toEqual(['a', 'b', 'a', 'b']);
    expect(jobs.map((j) => j.toId)).toEqual(['b', 'a', 'b', 'a']);
    expect(jobs.map((j) => j.units)).toEqual([3, 4, 2, 3]);
    expect(jobs[0]?.allowedSeconds).toBe(24);
  });

  it('walks the six pairs of three stops, cycling kind, count and pay', () => {
    const jobs = [0, 1, 2, 3, 4, 5].map((i) => makeJob(i, three().run));
    expect(jobs.map((j) => `${j.fromId}${j.toId}`)).toEqual(['ab', 'bc', 'ca', 'ac', 'cb', 'ba']);
    expect(jobs.map((j) => j.kind)).toEqual(['crates', 'sacks', 'timber', 'milk', 'crates', 'sacks']);
    expect(jobs.map((j) => j.units)).toEqual([3, 4, 2, 3, 4, 2]);
    expect(jobs.map((j) => j.fullPay)).toEqual([60, 40, 60, 75, 80, 20]);
  });

  it('starts every job where the last one ended, across 13 jobs and the wrap', () => {
    const r = three().run;
    for (let i = 0; i < 13; i += 1) expect(makeJob(i + 1, r).fromId, `job ${i + 1}`).toBe(makeJob(i, r).toId);
    expect(makeJob(6, r).fromId).toBe('a');
  });

  it('pays late deliveries per kind down to a quarter', () => {
    expect(latePay(40, 1000)).toBe(10);
    expect(latePay(75, 1000)).toBe(19);
  });
});

const sampleStart = routeStart(sampleLayout);
const sampleLoop = walkMainRoute(sampleLayout, sampleStart as NonNullable<typeof sampleStart>).length;
const sample = (): DeliveryState => {
  const span = (id: string): Stop => {
    const st = stationsOf(sampleLayout).find((s) => s.id === id);
    const sp = st && stationAlong(sampleLayout, st, sampleStart);
    return { id, name: st?.name ?? '', start: sp?.start ?? 0, end: sp?.end ?? 0, length: sp?.length ?? 0 };
  };
  return createDelivery(goodsRun.stopIds.map(span), sampleLoop) as DeliveryState;
};

describe('the sample map', () => {
  it('opens with Northfield to the yard and a 44 s allowance', () => {
    const s = sample();
    expect(s.job.fromId).toBe('station-1');
    expect(s.job.toId).toBe('station-4');
    expect(s.job.allowedSeconds).toBe(44);
    expect(describeDelivery(s)).toBe('Job 1 · 3 crates Northfield → Goods Yard · stop at Northfield to load · earned 0');
  });

  it('runs the yard to Eastgate in 69 s and Eastgate to Northfield in 35 s, never touching Southmoor', () => {
    const jobs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => makeJob(i, sample().run));
    expect(jobs[1]).toMatchObject({ fromId: 'station-4', toId: 'station-2', allowedSeconds: 69 });
    expect(jobs[2]).toMatchObject({ fromId: 'station-2', toId: 'station-1', allowedSeconds: 35 });
    expect(jobs.some((j) => j.fromId === 'station-3' || j.toId === 'station-3')).toBe(false);
    expect(jobs[6]).toMatchObject({ kind: 'timber', units: 3 });
  });

  it('success criterion: three legs on the sample map chain Northfield, the yard, Eastgate, with pay by kind', () => {
    let s = sample();
    const [north, yard, east] = s.run.stops as [Stop, Stop, Stop];
    s = run(s, 2.1, { at: north.start + 4 });
    expect(s.phase).toBe('carrying');
    s = run(s, 10, { at: north.start + 4 + 20, speed: 2 });
    s = run(s, 2.1, { at: yard.start + 2 });
    expect(s.delivered).toBe(1);
    expect(s.total).toBe(60);
    expect(s.lastOutcome?.pay).toBe(60);
    expect(s.job).toMatchObject({ index: 1, fromId: 'station-4', toId: 'station-2', kind: 'sacks', units: 4 });
    expect(describeDelivery(s).startsWith('Delivered on time, +60 · Job 2 · 4 sacks Goods Yard → Eastgate')).toBe(true);
    s = run(s, 2.1, { at: yard.start + 2 });
    expect(s.phase).toBe('carrying');
    expect(loadAboard(s)).toEqual({ kind: 'sacks', units: 4 });
    s = run(s, 20, { at: yard.start + 20, speed: 2 });
    s = run(s, 2.1, { at: east.start + 4 });
    expect(s.delivered).toBe(2);
    expect(s.total).toBe(100);
    expect(s.job).toMatchObject({ index: 2, fromId: 'station-2', toId: 'station-1', kind: 'timber', units: 2, allowedSeconds: 35 });
    s = run(s, 2.1, { at: east.start + 4 });
    expect(s.phase).toBe('carrying');
    expect(loadAboard(s)).toEqual({ kind: 'timber', units: 2 });
  });
});

describe('stepDelivery', () => {
  it('ignores a bad dt and caps a long one', () => {
    const s = fixture();
    for (const dt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(stepDelivery(s, frame({ dt }))).toBe(s);
    expect(stepDelivery(s, frame({ dt: 5 })).dwell).toBe(0.25);
  });

  it('does nothing on open track, at the drop-off first, off the loop or while rolling', () => {
    expect(run(fixture(), 3, { at: 7 })).toMatchObject({ dwell: 0, phase: 'awaiting-pickup' });
    expect(run(fixture(), 3, { at: 11 })).toMatchObject({ dwell: 0, phase: 'awaiting-pickup' });
    expect(run(fixture(), 3, { at: 2, clear: false })).toMatchObject({ dwell: 0, phase: 'awaiting-pickup' });
    expect(run(fixture(), 3, { at: 2, speed: 0.1 })).toMatchObject({ dwell: 0, phase: 'awaiting-pickup' });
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
    const rolled = run(c, 3, { at: 7, speed: 1 });
    expect(rolled.clock).toBeCloseTo(3, 5);
    expect(rolled.phase).toBe('carrying');
    expect(run(rolled, 1, { at: 11 }).phase).toBe('unloading');
  });

  it('counts a full allowance as on time, 7 s late as 53 and never below the floor', () => {
    const onTime = stepDelivery({ ...loaded(), clock: 23.75, phase: 'unloading', dwell: 1.75 }, frame({ at: 11 }));
    expect(onTime.lastOutcome).toEqual({ jobIndex: 0, secondsLate: 0, pay: 60 });
    const late = stepDelivery({ ...loaded(), clock: 30.75, phase: 'unloading', dwell: 1.75 }, frame({ at: 11 }));
    expect(late.lastOutcome?.secondsLate).toBe(7);
    expect(late.lastOutcome?.pay).toBe(53);
    expect(latePay(60, 10000)).toBe(15);
    expect(latePay(1, 999)).toBe(1);
  });

  it('treats the frame a reverse flips at speed exactly 0 as stopped', () => {
    expect(stepDelivery(fixture(), frame({ speed: -0 })).phase).toBe('loading');
  });
});

describe('on an open line', () => {
  it('allows the plain distance between the platforms, with no wrap, and refuses NaN', () => {
    const open = createDelivery([a, b], Number.POSITIVE_INFINITY) as DeliveryState;
    // centres 2 and 11: 9 cells, 13.5 s rounded up to 14, plus 10 s of grace
    expect(open.job.allowedSeconds).toBe(Math.ceil(9 * 1.5) + 10);
    expect(shortestBetween(a, c, Number.POSITIVE_INFINITY)).toBe(15);
    expect(createDelivery([a, b], Number.NaN)).toBeNull();
    expect(createDelivery([a, b], 0)).toBeNull();
  });

  it('blocks loading on a branch and loads beside the platform', () => {
    const open = createDelivery([a, b], Number.POSITIVE_INFINITY) as DeliveryState;
    expect(run(open, 3, { at: 2, clear: false }).phase).toBe('awaiting-pickup');
    expect(run(open, 2.1, { at: 2 }).phase).toBe('carrying');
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

  it('names the goods by kind in the awaiting, loading and carrying phases', () => {
    const job = (i: number) => makeJob(i, three().run);
    const at = (i: number, phase: DeliveryState['phase']) => describeDelivery({ ...three(), job: job(i), phase });
    expect(at(1, 'awaiting-pickup')).toContain('4 sacks B → C');
    expect(at(2, 'loading')).toBe('Loading 2 logs at C…');
    expect(at(3, 'carrying')).toContain('3 churns to C');
    expect(describeDelivery({ ...three(), job: { ...job(2), units: 1 }, phase: 'loading' })).toBe('Loading 1 log at C…');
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
    const s = createDelivery([{ ...a, name: '' }, b], LOOP) as DeliveryState;
    expect(describeDelivery(s)).toContain('a → B');
  });
});

describe('more rules', () => {
  it('does not load at the drop-off before loading', () => {
    expect(run(fixture(), 3, { at: 11 }).phase).toBe('awaiting-pickup');
  });

  it('does not load with the train off the main loop', () => {
    expect(stepDelivery(fixture(), frame({ clear: false })).phase).toBe('awaiting-pickup');
  });

  it('does not load a creeping train', () => {
    expect(stepDelivery(fixture(), frame({ speed: 0.001 })).dwell).toBe(0);
  });

  it('starts the next pickup where the train already stands', () => {
    const next = stepDelivery({ ...loaded(), clock: 10, phase: 'unloading', dwell: 1.75 }, frame({ at: 11 }));
    expect(next.phase).toBe('awaiting-pickup');
    expect(next.job.fromId).toBe('b');
    expect(run(next, 2, { at: 11 }).phase).toBe('carrying');
  });

  it('keeps the job unchanged while carrying past the allowance', () => {
    const late = run(loaded(), 30, { at: 7, speed: 1 });
    expect(late.phase).toBe('carrying');
    expect(describeDelivery(late)).toContain('s late');
  });

  it('pays the first three jobs 60, 80 and 40 in full when on time', () => {
    expect([60, 80, 40].map((p) => latePay(p, 0))).toEqual([60, 80, 40]);
    expect([60, 80, 40].map((p) => latePay(p, 100000))).toEqual([15, 20, 10]);
  });
});

describe('loadAboard', () => {
  const base = sample();
  const phased = (phase: DeliveryState['phase']): DeliveryState => ({ ...base, phase });

  it("is the job's load only between the end of loading and the end of unloading", () => {
    expect(loadAboard(null)).toBeNull();
    expect(loadAboard(phased('awaiting-pickup'))).toBeNull();
    expect(loadAboard(phased('loading'))).toBeNull();
    expect(loadAboard(phased('carrying'))).toEqual({ kind: 'crates', units: 3 });
    expect(loadAboard(phased('unloading'))).toEqual({ kind: 'crates', units: 3 });
  });

  it('is nothing again for the next job after a delivery', () => {
    const [north, yard] = sample().run.stops as [Stop, Stop];
    let s = run(sample(), 2.1, { at: north.start + 4 });
    expect(loadAboard(s)).toEqual({ kind: 'crates', units: 3 });
    s = run(s, 2.1, { at: yard.start + 2 });
    expect(s.phase).toBe('awaiting-pickup');
    expect(loadAboard(s)).toBeNull();
  });
});
