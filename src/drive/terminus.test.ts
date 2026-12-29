import { describe, expect, it } from 'vitest';
import { BUFFER_STOP_STAND_OFF } from '../track/constants';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, spansOnRoute, trainClearOfBranches, type RouteStart, type TrainRoute } from '../track/route';
import { stationsBeside, stationRun, stationsOf, trainAtPlatform } from '../track/stations';
import { must, terminusLine, ySiding } from '../track/testLayouts';
import { defaultSettings, toggleTurnout, type TurnoutSettings } from '../track/turnouts';
import type { Layout } from '../track/types';
import { COACH_SIZE, consistKinds, trainSpan, vehicleCentres, type VehicleSize } from '../track/wagons';
import { createDelivery, DWELL_SECONDS, stepDelivery, type Stop } from './delivery';
import { stepTrain } from './driveStep';
import { loadedConfig } from './load';
import { advanceTarget } from './nextStop';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG, type ThrottleAction, type ThrottleState } from './throttle';
import { createTimetable, stepTimetable, type TimetableState } from './timetable';

const ENGINE = 0.5;
const DT = 1 / 60;

/** A train on a layout, moved by `stepTrain` as the frame loop moves it. */
function train(layout: Layout, start: RouteStart, options: { count: number; sizes?: readonly VehicleSize[]; goods?: boolean }) {
  let settings: TurnoutSettings = defaultSettings(layout);
  const route: TrainRoute = must(createRoute(layout, settings, { start, margin: ROUTE_LOOKAHEAD }));
  const sizes = options.sizes ?? [];
  const config = loadedConfig(DEFAULT_THROTTLE_CONFIG, {
    wagonCount: options.count,
    kinds: options.goods ? consistKinds(options.count) : undefined,
    gradient: 0,
  });
  const first = trainSpan(0, ENGINE, options.count, [], sizes);
  let distance = placeTrain(route, settings, -first.rear, first.front);
  let throttle: ThrottleState = createThrottle();
  let clamped = 0;
  let strayed = 0;
  const ids = new Set(layout.pieces.map((p) => p.id));
  const self = {
    route,
    config,
    get throttle() {
      return throttle;
    },
    get settings() {
      return settings;
    },
    act(...actions: ThrottleAction[]) {
      for (const action of actions) throttle = applyAction(throttle, action, config);
    },
    flip(id: string) {
      settings = toggleTurnout(settings, id);
    },
    span: () => trainSpan(distance, ENGINE, options.count, [], sizes),
    centres: () => vehicleCentres(distance, ENGINE, options.count, [], sizes),
    frame() {
      const reach = self.span();
      const ran = stepTrain({ throttle, route, distance, dt: DT, config, settings, behind: distance - reach.rear, ahead: reach.front - distance });
      throttle = ran.throttle;
      distance = ran.distance;
      if (Math.abs(ran.asked - ran.moved) > 1e-12) clamped += 1;
      const now = self.span();
      for (const id of route.occupiedPieceIds(now.rear, now.front)) if (!ids.has(id)) strayed += 1;
      return ran;
    },
    run(done: () => boolean, limit = 8000) {
      for (let i = 0; i < limit; i += 1) {
        if (done()) return;
        self.frame();
      }
      throw new Error('did not finish');
    },
    /** Runs to a standstill at a buffer stop (regulator shut, speed 0). */
    runToBuffer() {
      self.frame();
      self.run(() => throttle.speed === 0 && throttle.notch === 0);
    },
    spansOf: (stationIds: readonly string[]) => spansOnRoute(route, stationIds),
    get clamped() {
      return clamped;
    },
    get strayed() {
      return strayed;
    },
    /** How far the leading end is from the end of the rails ahead (heading 1) or behind (−1). */
    gapToEnd(heading: 1 | -1): number {
      const reach = self.span();
      return heading === 1 ? route.length - reach.front : reach.rear;
    },
  };
  return self;
}

const run = (layout: Layout, id: string): string[] => {
  const station = must(stationsOf(layout).find((s) => s.id === id));
  return must(stationRun(layout, station)).map((p) => p.id);
};

describe('on a terminus line', () => {
  const layout = terminusLine();
  const WEST: RouteStart = { pieceId: 'tl-0', entry: 'W' };
  const order = ['st-west', 'st-mid', 'st-east'];

  /** Stands the train at a platform until its stop is boarded; returns the timetable. */
  function board(t: ReturnType<typeof train>, id: string): TimetableState {
    let timetable = createTimetable();
    const ids = run(layout, id);
    for (let i = 0; i < 600 && timetable.stop !== 'boarded'; i += 1) {
      const reach = t.span();
      const spans = t.spansOf(ids);
      timetable = stepTimetable(timetable, DT, {
        atPlatform: spans.some((sp) => trainAtPlatform(sp, reach.front, reach.rear)),
        stopped: t.throttle.speed === 0,
        passengerTrain: true,
        coachCount: 3,
      });
    }
    return timetable;
  }

  it('stops short of the buffer stop at each end, backs out when reversed, and boards at every station', () => {
    const t = train(layout, WEST, { count: 3, sizes: [COACH_SIZE, COACH_SIZE, COACH_SIZE] });
    const atWest = t.spansOf(run(layout, 'st-west'));
    expect(atWest.some((sp) => trainAtPlatform(sp, t.span().front, t.span().rear + 1e-6))).toBe(true);

    t.act('notch-up', 'notch-up', 'notch-up', 'notch-up', 'notch-up');
    t.runToBuffer();
    // Stops short of the buffer: the leading end rests at the stand-off from the end of the rails, never against it.
    expect(t.gapToEnd(1)).toBeCloseTo(BUFFER_STOP_STAND_OFF, 6);
    expect(t.clamped).toBe(0);
    const eastSpans = t.spansOf(run(layout, 'st-east'));
    expect(eastSpans.some((sp) => trainAtPlatform(sp, t.span().front, t.span().rear))).toBe(true);
    const boardedEast = board(t, 'st-east');
    expect(boardedEast.stop).toBe('boarded');
    // The order turns back at the end of an open line: the next stop is the middle one, not the first.
    expect(advanceTarget(order, 'st-east', 'dwelling', 'boarded', 'forward', false)).toBe('st-mid');
    expect(advanceTarget(order, 'st-east', 'dwelling', 'boarded', 'forward', true)).toBe('st-west');

    // Reverse, then open up gently: at the middle station the stop boards.
    t.act('reverse', 'notch-up');
    const mid = run(layout, 'st-mid');
    t.run(() => t.spansOf(mid).some((sp) => trainAtPlatform(sp, t.span().front, t.span().rear)));
    t.act('stop');
    t.run(() => t.throttle.speed === 0);
    expect(board(t, 'st-mid').stop).toBe('boarded');

    t.act('notch-up', 'notch-up', 'notch-up', 'notch-up');
    t.runToBuffer();
    expect(t.throttle.direction).toBe('reverse');
    expect(t.gapToEnd(-1)).toBeCloseTo(BUFFER_STOP_STAND_OFF, 6);
    expect(t.clamped).toBe(0);
    const westSpans = t.spansOf(run(layout, 'st-west'));
    expect(westSpans.some((sp) => trainAtPlatform(sp, t.span().front, t.span().rear))).toBe(true);
    expect(board(t, 'st-west').stop).toBe('boarded');
    expect(advanceTarget(order, 'st-west', 'dwelling', 'boarded', 'reverse', false)).toBe('st-mid');
  });

  it('loads a long goods train pushed wagons-first into the terminus, where the engine is off the platform', () => {
    const count = 8;
    const t = train(layout, WEST, { count, goods: true });
    const stops: Stop[] = [
      { id: 'st-east', name: 'East', start: 14, end: 18, length: 4 },
      { id: 'st-west', name: 'West', start: 0, end: 4, length: 4 },
    ];
    let delivery = must(createDelivery(stops, Number.POSITIVE_INFINITY));
    const eastIds = run(layout, 'st-east');
    const westIds = run(layout, 'st-west');
    const here = () => [
      { id: 'st-east', spans: t.spansOf(eastIds) },
      { id: 'st-west', spans: t.spansOf(westIds) },
    ];
    const settle = (seconds: number) => {
      for (let i = 0; i < seconds / DT; i += 1) {
        t.frame();
        const clear = trainClearOfBranches(t.route, t.span().rear, t.span().front);
        delivery = stepDelivery(delivery, { dt: DT, speed: t.throttle.speed, beside: stationsBeside(here(), t.centres()), clearOfBranches: clear });
      }
    };

    t.act('notch-up', 'notch-up', 'notch-up', 'notch-up', 'notch-up');
    t.runToBuffer();
    expect(delivery.phase).toBe('awaiting-pickup');
    settle(DWELL_SECONDS + 0.5);
    expect(delivery.phase).toBe('carrying');

    t.act('reverse', 'notch-up', 'notch-up', 'notch-up', 'notch-up', 'notch-up');
    t.runToBuffer();
    expect(t.gapToEnd(-1)).toBeCloseTo(BUFFER_STOP_STAND_OFF, 6);
    const engineAt = t.centres()[0] as number;
    const westSpan = must(here()[1]).spans[0] as { start: number; end: number };
    expect(engineAt).toBeGreaterThan(westSpan.end);
    expect(stationsBeside(here(), t.centres())).toContain('st-west');
    expect(stationsBeside(here(), [engineAt])).not.toContain('st-west');
    settle(DWELL_SECONDS + 0.5);
    expect(delivery.delivered).toBe(1);
    expect(t.clamped).toBe(0);
  });
});

describe('on a Y with a dead-end siding', () => {
  it('drives into the siding, backs out through the points and runs to both buffer stops', () => {
    const layout = ySiding();
    const t = train(layout, { pieceId: 'ys-0', entry: 'W' }, { count: 3, goods: true });
    t.flip('ys-t');
    expect(t.settings['ys-t']).toBe('diverging');
    t.act('notch-up', 'notch-up', 'notch-up', 'notch-up', 'notch-up');
    t.runToBuffer();
    expect(t.gapToEnd(1)).toBeCloseTo(BUFFER_STOP_STAND_OFF, 6);
    expect(t.route.pieceAt(t.route.length)).toBe('ys-s-3');
    expect(t.clamped).toBe(0);

    // Points thrown behind the train, then reverse out through them.
    t.flip('ys-t');
    expect(t.settings['ys-t']).toBe('through');
    t.act('reverse', 'notch-up', 'notch-up', 'notch-up', 'notch-up', 'notch-up');
    t.runToBuffer();
    expect(t.gapToEnd(-1)).toBeCloseTo(BUFFER_STOP_STAND_OFF, 6);
    expect(t.route.pieceAt(0)).toBe('ys-0');
    expect(t.clamped).toBe(0);

    // Forward with the points through: past the points and short of the far buffer stop.
    t.act('reverse', 'notch-up', 'notch-up', 'notch-up', 'notch-up', 'notch-up');
    t.runToBuffer();
    expect(t.throttle.direction).toBe('forward');
    expect(t.gapToEnd(1)).toBeCloseTo(BUFFER_STOP_STAND_OFF, 6);
    expect(t.route.pieceAt(t.route.length)).toBe('ys-11');
    expect(t.clamped).toBe(0);
    expect(t.strayed).toBe(0);
  });
});
