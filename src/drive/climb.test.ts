/**
 * The success criterion in code: the shipped map and the graded test layouts driven through `frameConfig` and
 * `stepTrain` exactly as `src/app.ts`'s frame loop drives them, with the engine and wagons placed from the route.
 */
import { describe, expect, it } from 'vitest';
import { sampleLayout, southRise } from '../layouts/sample';
import { BUFFER_STOP_STAND_OFF } from '../track/constants';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart, type RouteStart, type TrainRoute } from '../track/route';
import { gradedSiding, gradeLine, gradeOval, must } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import type { Layout } from '../track/types';
import { consistKinds, MAX_WAGON_COUNT, trainSpan, WAGON_COUNT, wagonPoses } from '../track/wagons';
import { frameConfig, stepTrain } from './driveStep';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG, type ThrottleAction } from './throttle';

/** The engine's buffer-to-buffer length, as `src/render/locomotive.ts` models it (drive tests cannot import render). */
const ENGINE = 0.5;

interface Frame {
  asked: number;
  moved: number;
  speed: number;
  piece: string;
  approachBraking: number;
  /** Distance from the engine's nose to the end of the window, while the window ends there. */
  room: number | null;
}

function train(layout: Layout, start: RouteStart, count: number, dt = 1 / 60) {
  const settings = defaultSettings(layout);
  const route: TrainRoute = must(createRoute(layout, settings, { start, margin: ROUTE_LOOKAHEAD }));
  const first = trainSpan(0, ENGINE, count);
  let distance = placeTrain(route, settings, -first.rear, first.front);
  let throttle = createThrottle();
  const kinds = consistKinds(count);
  const frames: Frame[] = [];
  let travelled = 0;
  const frame = (): Frame => {
    const reach = trainSpan(distance, ENGINE, count);
    const config = frameConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: count, kinds }, route, distance, throttle.direction);
    const ran = stepTrain({
      throttle,
      route,
      distance,
      dt,
      config: config.config,
      settings,
      behind: distance - reach.rear,
      ahead: reach.front - distance,
      approachBraking: config.approachBraking,
    });
    throttle = ran.throttle;
    distance = ran.distance;
    travelled += Math.abs(ran.moved);
    const front = trainSpan(distance, ENGINE, count).front;
    const f: Frame = {
      asked: ran.asked,
      moved: ran.moved,
      speed: throttle.speed,
      piece: route.pieceAt(distance),
      approachBraking: config.approachBraking,
      room: route.endsAhead ? route.length - front : null,
    };
    frames.push(f);
    return f;
  };
  const self = {
    route,
    settings,
    frames,
    frame,
    act: (action: ThrottleAction) => {
      throttle = applyAction(throttle, action, DEFAULT_THROTTLE_CONFIG);
    },
    openUp: () => {
      for (let i = 0; i < 5; i += 1) self.act('notch-up');
    },
    get throttle() {
      return throttle;
    },
    get distance() {
      return distance;
    },
    get travelled() {
      return travelled;
    },
    front: () => trainSpan(distance, ENGINE, count).front,
    run(done: () => boolean, limit = 40000) {
      for (let i = 0; i < limit; i += 1) {
        if (done()) return;
        frame();
      }
      throw new Error('did not finish');
    },
    stopped: () => frames.length > 5 && throttle.speed === 0 && throttle.notch === 0,
    speedsOn: (piece: string): number[] => frames.filter((f) => f.piece === piece).map((f) => f.speed),
  };
  return self;
}

describe('the shipped south line', () => {
  const start: RouteStart = { pieceId: 's-south-4', entry: 'W' };
  const trains: [string, number][] = [
    ['the engine alone', 0],
    ['the default goods train', WAGON_COUNT],
  ];

  for (const [name, count] of trains) {
    it(`slows ${name} on the climb, speeds it on the descent and settles back on the flat`, () => {
      const t = train(sampleLayout, start, count);
      t.openUp();
      t.run(() => t.frames.at(-1)?.piece === 'c-jog-s');
      const jog = t.travelled;
      t.run(() => t.travelled > jog + 4);
      const [, , crest, , , last] = southRise.pieceIds;
      expect(Math.max(...t.speedsOn(must(crest)))).toBeLessThanOrEqual(2 - 0.1);
      expect(Math.min(...t.speedsOn(must(last)))).toBeGreaterThanOrEqual(2 + 0.1);
      // Before the hump the engine had room to reach its notch speed on the flat.
      expect(Math.max(...t.speedsOn('s-south-13'))).toBeCloseTo(2, 6);
      expect(t.throttle.speed).toBeCloseTo(2, 6);
    });
  }

  it('tilts the engine nose-up on the rise and nose-down on the fall, with every wagon lifted on the hump and none off it', () => {
    const settings = defaultSettings(sampleLayout);
    const route = must(createRoute(sampleLayout, settings, { start: { pieceId: 's-south-10', entry: 'W' }, margin: ROUTE_LOOKAHEAD }));
    const first = trainSpan(0, ENGINE, WAGON_COUNT);
    const origin = placeTrain(route, settings, -first.rear, first.front);
    const reach = trainSpan(origin, ENGINE, WAGON_COUNT);
    const opened = route.advance(origin, 0, settings, origin - reach.rear, 14).distance;
    const centreOf = (id: string): number => {
      const seg = must(route.segments.find((s) => s.piece.id === id));
      return seg.start + seg.length / 2;
    };
    expect(opened).toBeCloseTo(origin, 9);
    const rise = route.poseAt(centreOf('s-south-15'));
    expect(rise.y).toBeGreaterThan(0);
    expect(rise.pitch).toBeGreaterThan(0);
    expect(must(route.poseAt(centreOf('s-south-18')).pitch)).toBeLessThan(0);
    const wagonsAt = (id: string) => wagonPoses(route, centreOf(id) - ENGINE / 2, WAGON_COUNT);
    for (const wagon of wagonsAt('s-south-18')) expect(wagon.y).toBeGreaterThan(0);
    for (const wagon of wagonsAt('s-south-12')) {
      expect(wagon.y).toBe(0);
      expect(wagon.pitch).toBe(0);
    }
    expect(route.poseAt(centreOf('s-south-12')).y).toBe(0);
  });
});

describe('descending to a buffer stop', () => {
  const east: RouteStart = { pieceId: 'gl-0', entry: 'W' };
  const west: RouteStart = { pieceId: 'gl-26', entry: 'E' };
  const cases: [string, RouteStart, number, number][] = [];
  for (const [name, start] of [['east', east], ['west', west]] as const) {
    for (const [what, count] of [['the heaviest goods train', MAX_WAGON_COUNT], ['the engine alone', 0]] as const) {
      for (const dt of [1 / 60, 0.2]) cases.push([`${what} running ${name} at dt ${dt.toFixed(3)}`, start, count, dt]);
    }
  }

  for (const [name, start, count, dt] of cases) {
    it(`stops ${name} short of the buffer stop with no jolt and no clamp`, () => {
      const t = train(gradeLine(), start, count, dt);
      t.openUp();
      t.run(() => t.stopped());
      for (const f of t.frames) expect(Math.abs(f.moved - f.asked)).toBeLessThan(1e-12);
      expect(t.front()).toBeCloseTo(t.route.length - BUFFER_STOP_STAND_OFF, 6);
      // On the final approach, past the crest, no frame's speed falls faster than the brakes it was planned with.
      for (let i = 1; i < t.frames.length; i += 1) {
        const f = t.frames[i] as Frame;
        const before = t.frames[i - 1] as Frame;
        if (f.room === null || f.room >= 12) continue;
        expect(before.speed - f.speed).toBeLessThanOrEqual(2 * f.approachBraking * dt + 1e-9);
      }
    });
  }
});

describe('hills on branched and looped railways', () => {
  it('runs the graded siding to its dead end over the hump, reverses and runs back past the points', () => {
    const t = train(gradedSiding(), { pieceId: 'ys-0', entry: 'W' }, 3);
    t.openUp();
    t.run(() => t.stopped());
    expect(t.speedsOn('ys-8').length).toBeGreaterThan(0);
    expect(Math.max(...t.speedsOn('ys-7'))).toBeLessThan(2);
    expect(t.front()).toBeCloseTo(t.route.length - BUFFER_STOP_STAND_OFF, 6);
    t.act('reverse');
    t.openUp();
    const mark = t.frames.length;
    t.run(() => t.frames.at(-1)?.piece === 'ys-3');
    for (const f of t.frames) expect(Math.abs(f.moved - f.asked)).toBeLessThan(1e-12);
    expect(t.frames.slice(mark).some((f) => f.piece === 'ys-8')).toBe(true);
    expect(t.frames.slice(mark).some((f) => f.piece === 'ys-t')).toBe(true);
  });

  it('runs three laps of the graded oval with no clamp, slowing on the climb and quickening on the fall every lap', () => {
    const layout = gradeOval();
    const t = train(layout, must(routeStart(layout)), 0);
    t.openUp();
    const lap = Math.PI + 12;
    const perLap = (laps: number) => Array.from({ length: laps }, () => ({ climb: [] as number[], fall: [] as number[] }));
    const laps = perLap(3);
    t.run(() => {
      const f = t.frames.at(-1);
      const index = Math.floor(t.travelled / lap);
      const bucket = laps[index];
      if (f && bucket) {
        // Anticlockwise, the top row runs east to west: `o-top-6` is the climb in travel order, `o-top-1` the fall.
        if (f.piece === 'o-top-6') bucket.climb.push(f.speed);
        if (f.piece === 'o-top-1') bucket.fall.push(f.speed);
      }
      return t.travelled >= 3 * lap;
    });
    for (const f of t.frames) expect(Math.abs(f.moved - f.asked)).toBeLessThan(1e-12);
    for (const bucket of laps) {
      expect(bucket.climb.length).toBeGreaterThan(0);
      expect(Math.min(...bucket.climb)).toBeLessThanOrEqual(2 - 0.1);
    }
    for (const bucket of laps.slice(1)) expect(Math.max(...bucket.fall)).toBeGreaterThanOrEqual(2 + 0.1);
  });
});
