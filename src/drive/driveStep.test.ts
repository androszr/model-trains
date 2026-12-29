import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { BUFFER_STOP_STAND_OFF } from '../track/constants';
import { advanceAlong, MAX_STEP_SECONDS } from '../track/motion';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart, type RouteStart } from '../track/route';
import { must, terminusLine } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import { consistKinds, MAX_WAGON_COUNT, trainSpan } from '../track/wagons';
import { stepTrain } from './driveStep';
import { loadedConfig, MAX_SPEED_FACTOR, MIN_BRAKING } from './load';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG, stepThrottle, throttlePhase, type ThrottleConfig, type ThrottleState } from './throttle';

const ENGINE = 0.5;
const WEST: RouteStart = { pieceId: 'tl-0', entry: 'W' };

/** A train on `terminusLine()` driven through `stepTrain`, as the frame loop does. */
function terminus(options: { count?: number; config?: ThrottleConfig; dt?: number } = {}) {
  const layout = terminusLine();
  const settings = defaultSettings(layout);
  const route = must(createRoute(layout, settings, { start: WEST, margin: ROUTE_LOOKAHEAD }));
  const count = options.count ?? 0;
  const config = options.config ?? DEFAULT_THROTTLE_CONFIG;
  const dt = options.dt ?? 1 / 60;
  const first = trainSpan(0, ENGINE, count);
  let distance = placeTrain(route, settings, -first.rear, first.front);
  let throttle = createThrottle();
  const frames: { asked: number; moved: number; speed: number }[] = [];
  const frame = (): { asked: number; moved: number } => {
    const reach = trainSpan(distance, ENGINE, count);
    const ran = stepTrain({ throttle, route, distance, dt, config, settings, behind: distance - reach.rear, ahead: reach.front - distance });
    throttle = ran.throttle;
    distance = ran.distance;
    frames.push({ asked: ran.asked, moved: ran.moved, speed: throttle.speed });
    return ran;
  };
  return {
    route,
    frames,
    frame,
    act: (action: Parameters<typeof applyAction>[1]) => {
      throttle = applyAction(throttle, action, config);
    },
    get throttle() {
      return throttle;
    },
    get distance() {
      return distance;
    },
    front: () => trainSpan(distance, ENGINE, count).front,
    rear: () => trainSpan(distance, ENGINE, count).rear,
    /** Runs frames until `done`, failing after `limit`. */
    run(done: () => boolean, limit = 6000) {
      for (let i = 0; i < limit; i += 1) {
        if (done()) return;
        frame();
      }
      throw new Error('did not finish');
    },
  };
}

function openUp(t: ReturnType<typeof terminus>, times = 5) {
  for (let i = 0; i < times; i += 1) t.act('notch-up');
}

describe('stepTrain at a buffer stop', () => {
  for (const dt of [1 / 60, 0.2]) {
    it(`eases an engine to a halt short of the buffer stop at dt = ${dt.toFixed(3)}`, () => {
      const t = terminus({ dt });
      openUp(t);
      t.run(() => t.frames.length > 5 && t.throttle.speed === 0 && t.throttle.notch === 0);
      for (const f of t.frames) expect(Math.abs(f.moved - f.asked)).toBeLessThan(1e-12);
      expect(t.front()).toBeCloseTo(t.route.length - BUFFER_STOP_STAND_OFF, 6);
      expect(throttlePhase(t.throttle)).toBe('stopped');
      expect(t.frame().moved).toBe(0);
    });
  }

  it('slows steadily: the fall in speed never beats the braking rate', () => {
    const t = terminus();
    openUp(t);
    t.run(() => t.frames.length > 5 && t.throttle.speed === 0);
    const dt = 1 / 60;
    for (let i = 1; i < t.frames.length; i += 1) {
      const fall = (t.frames[i - 1] as { speed: number }).speed - (t.frames[i] as { speed: number }).speed;
      expect(fall).toBeLessThanOrEqual(2 * DEFAULT_THROTTLE_CONFIG.braking * dt + 1e-9);
    }
  });

  it('stops the heaviest goods train short too, with no clamp', () => {
    const config = loadedConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: MAX_WAGON_COUNT, kinds: consistKinds(MAX_WAGON_COUNT), gradient: 0 });
    const t = terminus({ count: MAX_WAGON_COUNT, config });
    openUp(t);
    t.run(() => t.frames.length > 5 && t.throttle.speed === 0 && t.throttle.notch === 0);
    for (const f of t.frames) expect(Math.abs(f.moved - f.asked)).toBeLessThan(1e-12);
    expect(t.front()).toBeCloseTo(t.route.length - BUFFER_STOP_STAND_OFF, 6);
  });

  it('keeps the heaviest train inside the route lookahead', () => {
    const config = loadedConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: MAX_WAGON_COUNT, kinds: consistKinds(MAX_WAGON_COUNT), gradient: 0 });
    expect(config.topSpeed ** 2 / (2 * config.braking) + BUFFER_STOP_STAND_OFF).toBeLessThan(ROUTE_LOOKAHEAD);
  });

  it('keeps the worst downhill stop inside the route lookahead: fastest descent speed, weakest brakes, one capped frame', () => {
    const fastest = DEFAULT_THROTTLE_CONFIG.topSpeed * MAX_SPEED_FACTOR;
    const worst = fastest ** 2 / (2 * MIN_BRAKING) + BUFFER_STOP_STAND_OFF + MAX_STEP_SECONDS * fastest;
    expect(worst).toBeLessThan(ROUTE_LOOKAHEAD);
  });

  it('leaves the train at the buffer stop when the throttle is opened towards it, and backs out when reversed', () => {
    const t = terminus();
    openUp(t);
    t.run(() => t.frames.length > 5 && t.throttle.speed === 0 && t.throttle.notch === 0);
    const at = t.distance;
    t.act('notch-up');
    const ran = t.frame();
    expect(ran.moved).toBe(0);
    expect(t.throttle.notch).toBe(0);
    expect(t.distance).toBe(at);
    t.act('reverse');
    openUp(t);
    const before = t.distance;
    t.frame();
    t.frame();
    expect(t.distance).toBeLessThan(before);
    expect(t.frames[t.frames.length - 1]?.moved).toBeLessThan(0);
  });

  it('brakes, stops no closer than the stand-off and flips when Reverse is pressed on approach', () => {
    const t = terminus();
    openUp(t);
    t.run(() => t.route.endsAhead && t.throttle.speed > 1);
    t.act('reverse');
    t.run(() => t.throttle.direction === 'reverse');
    expect(t.front()).toBeLessThanOrEqual(t.route.length - BUFFER_STOP_STAND_OFF + 1e-9);
    expect(t.throttle.speed).toBe(0);
    expect(t.throttle.pendingReverse).toBe(false);
  });
});

describe('stepTrain on the shipped table', () => {
  it('moves exactly as the throttle step then the route move did', () => {
    const layout = sampleLayout;
    const settings = defaultSettings(layout);
    const start = must(routeStart(layout));
    const a = must(createRoute(layout, settings, { start, margin: ROUTE_LOOKAHEAD }));
    const b = must(createRoute(layout, settings, { start, margin: ROUTE_LOOKAHEAD }));
    const first = trainSpan(0, ENGINE, 3);
    let da = placeTrain(a, settings, -first.rear, first.front);
    let db = placeTrain(b, settings, -first.rear, first.front);
    let ta: ThrottleState = createThrottle();
    let tb: ThrottleState = createThrottle();
    const config = DEFAULT_THROTTLE_CONFIG;
    const dt = 1 / 60;
    const script = (frame: number): Parameters<typeof applyAction>[1] | null => {
      if (frame === 0) return 'notch-up';
      if (frame < 5) return 'notch-up';
      if (frame === 1500) return 'stop';
      if (frame === 2200) return 'reverse';
      if (frame === 2201) return 'notch-up';
      if (frame === 2202) return 'notch-up';
      if (frame === 2203) return 'notch-up';
      return null;
    };
    for (let frame = 0; frame < 4000; frame += 1) {
      const action = script(frame);
      if (action) {
        ta = applyAction(ta, action, config);
        tb = applyAction(tb, action, config);
      }
      const reach = trainSpan(da, ENGINE, 3);
      const ran = stepTrain({ throttle: ta, route: a, distance: da, dt, config, settings, behind: da - reach.rear, ahead: reach.front - da });
      ta = ran.throttle;
      da = ran.distance;

      tb = stepThrottle(tb, dt, config);
      const reachB = trainSpan(db, ENGINE, 3);
      const old = b.advance(db, advanceAlong(db, tb.speed, dt) - db, settings, db - reachB.rear, reachB.front - db);
      db = old.distance;

      expect(da).toBe(db);
      expect(ran.moved).toBe(old.moved);
      expect(ta).toEqual(tb);
    }
  });
});
