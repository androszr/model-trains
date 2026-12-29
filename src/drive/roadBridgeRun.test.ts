/**
 * The road half of the bridge success criterion in code: cars drive over a road bridge high up, without stopping,
 * while the train passes underneath on the same square, driven through `frameConfig` and `stepTrain` and the
 * traffic functions exactly as `src/app.ts`'s frame loop calls them; and on a road that crosses itself, the cars
 * drive over the bridge and later under it.
 */
import { describe, expect, it } from 'vitest';
import { createTraffic, stepTraffic, trafficPoses, trafficStops, type TrafficCrossing } from '../track/cars';
import { levelCrossings } from '../track/crossings';
import { buildRoadPath } from '../track/roadPath';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart, type TrainRoute } from '../track/route';
import { must, roadOverRoad, roadOverTrack } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import { consistKinds, trainSpan, WAGON_COUNT } from '../track/wagons';
import { frameConfig, stepTrain } from './driveStep';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from './throttle';

/** The engine's buffer-to-buffer length, as `src/render/locomotive.ts` models it (drive tests cannot import render). */
const ENGINE = 0.5;
const DT = 1 / 60;

/** The distance along the drive of the middle of piece `id`. */
function middleOf(path: ReturnType<typeof buildRoadPath>, id: string): number {
  const road = must(path);
  const index = road.pieceIds.indexOf(id);
  expect(index).toBeGreaterThanOrEqual(0);
  return (road.starts[index] as number) + 0.5;
}

describe('cars over a road bridge and the train under it', () => {
  it('the road deck lifts the cars to 0.5 level, and two laps of the train pass under it at ground level', () => {
    const layout = roadOverTrack();
    const path = must(buildRoadPath(layout));
    for (const id of ['rot-10', 'rot-11']) {
      for (const lane of [0, 0.125, -0.125]) {
        const pose = path.poseAt(middleOf(path, id), lane);
        expect(pose.y ?? NaN).toBeCloseTo(0.5, 9);
        expect(pose.pitch ?? NaN).toBeCloseTo(0, 9);
      }
    }

    const settings = defaultSettings(layout);
    const start = must(routeStart(layout));
    const route: TrainRoute = must(createRoute(layout, settings, { start, margin: ROUTE_LOOKAHEAD }));
    const first = trainSpan(0, ENGINE, WAGON_COUNT);
    let distance = placeTrain(route, settings, -first.rear, first.front);
    let throttle = createThrottle();
    for (let i = 0; i < 5; i += 1) throttle = applyAction(throttle, 'notch-up', DEFAULT_THROTTLE_CONFIG);
    const kinds = consistKinds(WAGON_COUNT);
    const entries = { 'rt-top-11': 0, 'rt-bottom-11': 0 };
    let previous = '';
    let worstAsked = 0;
    let underFrames = 0;
    for (let i = 0; i < 60000 && (entries['rt-top-11'] < 2 || entries['rt-bottom-11'] < 2); i += 1) {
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
      worstAsked = Math.max(worstAsked, Math.abs(ran.asked - ran.moved));
      const piece = route.pieceAt(distance);
      if (piece === 'rt-top-11' || piece === 'rt-bottom-11') {
        if (previous !== piece) entries[piece] += 1;
        underFrames += 1;
        expect(route.poseAt(distance).y ?? 0).toBe(0);
      }
      previous = piece;
    }
    expect(entries['rt-top-11']).toBeGreaterThanOrEqual(2);
    expect(entries['rt-bottom-11']).toBeGreaterThanOrEqual(2);
    expect(underFrames).toBeGreaterThan(0);
    expect(worstAsked).toBeLessThan(1e-9);
  });

  it('the cars never wait before the bridge: there is no crossing to stop for and every car keeps moving', () => {
    const layout = roadOverTrack();
    const path = must(buildRoadPath(layout));
    const crossings: TrafficCrossing[] = [];
    expect(levelCrossings(layout)).toEqual([]);
    let traffic = createTraffic(path.length);
    let previous = [...traffic.forward, ...traffic.reverse].map((c) => c.distance);
    for (let i = 0; i < 1800; i += 1) {
      const stops = trafficStops(crossings, path.length);
      expect(stops).toEqual({ forward: [], reverse: [] });
      traffic = stepTraffic(traffic, DT, stops, path.length);
      const now = [...traffic.forward, ...traffic.reverse].map((c) => c.distance);
      if (i * DT > 2) now.forEach((d, k) => expect(d).not.toBe(previous[k]));
      previous = now;
    }
  });
});

describe('cars on a road that crosses itself on a bridge', () => {
  it('the drive passes the square twice: high on the deck and later flat underneath', () => {
    const path = must(buildRoadPath(roadOverRoad()));
    const deck = path.poseAt(middleOf(path, 'rr-up-6'));
    const under = path.poseAt(middleOf(path, 'rr-low-6'));
    expect(deck.y ?? NaN).toBeCloseTo(0.25, 9);
    expect(under.y ?? NaN).toBeCloseTo(0, 9);
    expect(Math.floor(deck.point.x)).toBe(6);
    expect(Math.floor(deck.point.z)).toBe(6);
    expect(Math.floor(under.point.x)).toBe(6);
    expect(Math.floor(under.point.z)).toBe(6);
  });

  it('cars standing in the crossing square are at either 0 or 0.25, and both heights occur', () => {
    const layout = roadOverRoad();
    const path = must(buildRoadPath(layout));
    let traffic = createTraffic(path.length);
    const heights: number[] = [];
    for (let i = 0; i < 3600; i += 1) {
      traffic = stepTraffic(traffic, DT, { forward: [], reverse: [] }, path.length);
      for (const car of trafficPoses(path, traffic)) {
        if (Math.floor(car.position.x) === 6 && Math.floor(car.position.z) === 6) heights.push(car.y ?? 0);
      }
    }
    expect(heights.length).toBeGreaterThan(0);
    for (const y of heights) expect(Math.min(Math.abs(y), Math.abs(y - 0.25))).toBeLessThan(1e-9);
    expect(heights.some((y) => Math.abs(y) < 1e-9)).toBe(true);
    expect(heights.some((y) => Math.abs(y - 0.25) < 1e-9)).toBe(true);
  });
});
