/**
 * The success criterion in code: a figure-of-eight with a bridge, driven through `frameConfig` and `stepTrain`
 * exactly as `src/app.ts`'s frame loop drives it, runs over the bridge and later under it on the same square,
 * lap after lap, and the cars on a road under a railway bridge never stop for it.
 */
import { describe, expect, it } from 'vitest';
import { createTraffic, stepTraffic, trafficPoses } from '../track/cars';
import { levelCrossings } from '../track/crossings';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, type RouteStart, type TrainRoute } from '../track/route';
import { buildRoadPath } from '../track/roadPath';
import { bridgeEight, trackOverRoad, must } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import type { Layout } from '../track/types';
import { consistKinds, trainSpan, WAGON_COUNT, wagonPoses } from '../track/wagons';
import { frameConfig, stepTrain } from './driveStep';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from './throttle';

/** The engine's buffer-to-buffer length, as `src/render/locomotive.ts` models it (drive tests cannot import render). */
const ENGINE = 0.5;
const DECK = 'b8-up-11';
const UNDER = 'b8-low-11';
const DT = 1 / 60;

interface Run {
  frames: number;
  /** How many times the engine's centre came onto the deck / the line under it from another piece. */
  overs: number;
  unders: number;
  worstAsked: number;
  deckPoses: { y: number; pitch: number }[];
  underPoses: { y: number }[];
  wagonsOver: number[];
  wagonsUnder: number[];
}

/** Drives the whole default goods train at notch 5 until it has crossed the deck and passed under it twice. */
function drive(layout: Layout, start: RouteStart): Run {
  const settings = defaultSettings(layout);
  const route: TrainRoute = must(createRoute(layout, settings, { start, margin: ROUTE_LOOKAHEAD }));
  const first = trainSpan(0, ENGINE, WAGON_COUNT);
  let distance = placeTrain(route, settings, -first.rear, first.front);
  let throttle = createThrottle();
  for (let i = 0; i < 5; i += 1) throttle = applyAction(throttle, 'notch-up', DEFAULT_THROTTLE_CONFIG);
  const kinds = consistKinds(WAGON_COUNT);
  const run: Run = { frames: 0, overs: 0, unders: 0, worstAsked: 0, deckPoses: [], underPoses: [], wagonsOver: [], wagonsUnder: [] };
  let previous = '';
  for (let i = 0; i < 40000 && (run.overs < 2 || run.unders < 2); i += 1) {
    const reach = trainSpan(distance, ENGINE, WAGON_COUNT);
    const config = frameConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: WAGON_COUNT, kinds }, route, distance, throttle.direction);
    const ran = stepTrain({
      throttle,
      route,
      distance,
      dt: DT,
      config: config.config,
      settings,
      behind: distance - reach.rear,
      ahead: reach.front - distance,
      approachBraking: config.approachBraking,
    });
    throttle = ran.throttle;
    distance = ran.distance;
    run.worstAsked = Math.max(run.worstAsked, Math.abs(ran.asked - ran.moved));
    run.frames += 1;

    const piece = route.pieceAt(distance);
    const pose = route.poseAt(distance);
    if (piece === DECK) {
      if (previous !== DECK) run.overs += 1;
      run.deckPoses.push({ y: pose.y ?? 0, pitch: pose.pitch ?? 0 });
    } else if (piece === UNDER) {
      if (previous !== UNDER) run.unders += 1;
      run.underPoses.push({ y: pose.y ?? 0 });
    }
    previous = piece;

    // Every wagon with both bogies on the deck or on the line under it: the bogies' distances are logged as `wagonPoses` asks.
    const asked: number[] = [];
    const sampler = {
      length: route.length,
      wraps: false as const,
      poseAt: (d: number) => {
        asked.push(d);
        return route.poseAt(d);
      },
    };
    const wagons = wagonPoses(sampler, distance - ENGINE / 2, WAGON_COUNT);
    wagons.forEach((wagon, k) => {
      const onFront = route.pieceAt(must(asked[2 * k]));
      const onRear = route.pieceAt(must(asked[2 * k + 1]));
      if (onFront === DECK && onRear === DECK) run.wagonsOver.push(wagon.y);
      if (onFront === UNDER && onRear === UNDER) run.wagonsUnder.push(wagon.y);
    });
  }
  return run;
}

describe('a train on the figure-of-eight bridge', () => {
  const cases: [string, RouteStart][] = [
    ['one way round', { pieceId: 'b8-low-1', entry: 'W' }],
    ['the other way round', { pieceId: 'b8-low-1', entry: 'E' }],
  ];

  for (const [name, start] of cases) {
    it(`rides high over the bridge and level under it, lap after lap, ${name}`, () => {
      const run = drive(bridgeEight(), start);
      expect(run.overs).toBeGreaterThanOrEqual(2);
      expect(run.unders).toBeGreaterThanOrEqual(2);
      expect(run.deckPoses.length).toBeGreaterThan(0);
      for (const pose of run.deckPoses) {
        expect(pose.y).toBeCloseTo(0.5, 9);
        expect(pose.pitch).toBeCloseTo(0, 9);
      }
      expect(run.underPoses.length).toBeGreaterThan(0);
      for (const pose of run.underPoses) expect(pose.y).toBe(0);
      // The route's end-of-rails clamp never bit: the train is never stopped short of what it asked.
      expect(run.worstAsked).toBeLessThan(1e-9);
    });
  }

  it('lifts every wagon standing wholly on the deck and leaves every wagon wholly under it on the ground', () => {
    const run = drive(bridgeEight(), { pieceId: 'b8-low-1', entry: 'W' });
    expect(run.wagonsOver.length).toBeGreaterThan(0);
    expect(run.wagonsUnder.length).toBeGreaterThan(0);
    for (const y of run.wagonsOver) expect(y).toBeCloseTo(0.5, 9);
    for (const y of run.wagonsUnder) expect(y).toBe(0);
  });
});

describe('cars on a road under a railway bridge', () => {
  it('drive under it at road level and stop only for the level crossing beside it', () => {
    const layout = trackOverRoad();
    expect(levelCrossings(layout).map((c) => c.roadPieceId)).toEqual(['ro-1']);
    const path = must(buildRoadPath(layout));
    let traffic = createTraffic(path.length);
    const under: number[] = [];
    for (let i = 0; i < 1800; i += 1) {
      traffic = stepTraffic(traffic, DT, { forward: [], reverse: [] }, path.length);
      for (const car of trafficPoses(path, traffic)) {
        if (Math.floor(car.position.x) === 7 && Math.floor(car.position.z) === 0) under.push(car.y ?? 0);
      }
    }
    expect(under.length).toBeGreaterThan(0);
    for (const y of under) expect(y).toBe(0);
  });
});
