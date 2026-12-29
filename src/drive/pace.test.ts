import { describe, expect, it } from 'vitest';
import { CAR_LENGTH, crossingClosed, type Traffic } from '../track/cars';
import { STOP_LINE_SETBACK } from '../track/constants';
import { barriersWanted, createCrossingState, lampLit } from '../track/crossings';
import { approachLimit } from '../track/motion';
import { consistKinds } from '../track/wagons';
import { loadedConfig } from './load';
import { aheadOfStop, beforeBuffer, crossingHaste, crossingSpeed, FINE_SQUARES, hurryCrossing, hurryTraffic, shortOfFlag, NOTHING_AHEAD, PACE_RATE, pacedConfig, pacedPar, pacedParAndBack, pacedSeconds, paceTarget } from './pace';
import { quick } from './stars';
import { LEAD_SQUARES, NEW_STOP, OVERSHOOT_REACH, stepStop, zone } from './stopZone';
import { createThrottle, DEFAULT_THROTTLE_CONFIG, holdShort, stepThrottle, type ThrottleState } from './throttle';

const DT = 1 / 60;
const PLATFORM = 5;
const engine = loadedConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: 0, gradient: 0 });
// What a wish really couples up: three wagons.
const wishTrain = loadedConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: 3, kinds: consistKinds(3), gradient: 0 });
const goods = loadedConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: 8, kinds: consistKinds(8), gradient: 0 });
const loads = [
  ['the engine alone', engine],
  ['the goods train', goods],
] as const;

/** GO toward a flag `flag` squares on, STOP at `press`; the speeds in the fine stretch and where it rests. */
function drive(loaded: typeof engine, flag: number, press: number, on: boolean): { rest: number; fine: number[] } {
  let throttle: ThrottleState = { ...createThrottle(), notch: 2 };
  let gone = 0;
  const fine: number[] = [];
  for (let i = 0; i < 60 * 600; i += 1) {
    if (gone >= press) throttle = { ...throttle, notch: 0 };
    const ahead = { toZone: flag - LEAD_SQUARES - PLATFORM - gone, toFine: flag - FINE_SQUARES - gone };
    const { config } = pacedConfig({ config: loaded, approachBraking: loaded.braking }, { on, notch: throttle.notch, speed: throttle.speed, ahead });
    throttle = stepThrottle(throttle, DT, config);
    if (ahead.toFine <= 0 && throttle.notch > 0) fine.push(throttle.speed);
    gone += throttle.speed * DT;
    if (throttle.notch === 0 && throttle.speed === 0) break;
  }
  return { rest: gone, fine };
}

describe('paceTarget', () => {
  it('cruises in the open, is at twice the notch speed in the zone and at it by the mark', () => {
    expect(paceTarget(2, engine, NOTHING_AHEAD)).toBe(7);
    expect(paceTarget(5, engine, NOTHING_AHEAD)).toBe(10);
    expect(paceTarget(2, engine, { toZone: 0, toFine: 5 })).toBeCloseTo(1.6);
    expect(paceTarget(2, engine, { toZone: -5, toFine: 0 })).toBeCloseTo(0.8);
    expect(paceTarget(2, engine, { toZone: 3, toFine: 9 })).toBeCloseTo(Math.sqrt(1.6 ** 2 + 2 * PACE_RATE * 2.75));
    expect(paceTarget(1, engine, NOTHING_AHEAD)).toBeCloseTo(0.4);
  });
});

describe('pacedConfig', () => {
  const frame = { config: goods, approachBraking: goods.braking };
  it('leaves the loaded config alone at notch 1 and when off', () => {
    expect(pacedConfig(frame, { on: true, notch: 1, speed: 0.4, ahead: NOTHING_AHEAD })).toEqual(frame);
    expect(pacedConfig(frame, { on: false, notch: 2, speed: 0.8, ahead: NOTHING_AHEAD })).toEqual(frame);
    expect(pacedConfig(frame, { on: true, notch: 0, speed: 0.8, ahead: NOTHING_AHEAD })).toEqual(frame);
  });

  it('gathers speed and sheds it at the pace rate only above the old speed', () => {
    const made = pacedConfig(frame, { on: true, notch: 2, speed: 3, ahead: NOTHING_AHEAD });
    expect(made.config).toMatchObject({ acceleration: PACE_RATE, braking: PACE_RATE, topSpeed: 17.5 });
    expect(made.approachBraking).toBe(PACE_RATE);
    const stopping = pacedConfig(frame, { on: false, notch: 0, speed: 3, ahead: NOTHING_AHEAD });
    expect(stopping.config.braking).toBe(PACE_RATE);
  });

  it.each(loads)('runs the last squares at the old speed and stops as far on: %s', (_, loaded) => {
    const paced = drive(loaded, 40, 39, true);
    const plain = drive(loaded, 40, 39, false);
    expect(paced.fine.length).toBeGreaterThan(0);
    for (const speed of paced.fine) expect(speed).toBeCloseTo(0.8, 6);
    expect(paced.rest).toBeCloseTo(plain.rest, 1);
  });
});

describe('pacedSeconds', () => {
  it('runs a loop-long leg at GO in time', () => {
    expect(pacedSeconds(48, 2, engine, PLATFORM)).toBeLessThanOrEqual(15);
    expect(pacedSeconds(60, 2, engine, PLATFORM)).toBeLessThanOrEqual(16);
  });

  // Heavier trains roll longer from the last STOP, so they are a shade slower.
  it.each([['a wish train', wishTrain], ['the goods train', goods]] as const)('runs it nearly as fast with a load: %s', (_, loaded) => {
    expect(pacedSeconds(48, 2, loaded, PLATFORM)).toBeLessThanOrEqual(15.1);
    expect(pacedSeconds(60, 2, loaded, PLATFORM)).toBeLessThanOrEqual(17);
  });

  it.each(loads)('never makes GO alone quick, and keeps Faster within it: %s', (_, loaded) => {
    for (let distance = 12; distance <= 60; distance += 1) {
      const go = pacedSeconds(distance, 2, loaded, PLATFORM);
      const fast = pacedSeconds(distance, 5, loaded, PLATFORM);
      expect(Number.isFinite(fast), `${distance}`).toBe(true);
      expect(go, `${distance}`).toBeGreaterThan(1.3 * fast);
    }
  });

  it.each(loads)('is never quick on GO wherever it stops, and Faster is: %s', (_, loaded) => {
    for (let distance = 12; distance <= 60; distance += 1) {
      for (let short = 0; short <= 7; short += 1) {
        const par = pacedPar(distance, loaded, PLATFORM, short);
        expect(quick(pacedSeconds(distance, 2, loaded, PLATFORM, short), par), `GO ${distance} short ${short}`).toBe(false);
        // Stopping 7 squares short of a short leg, a heavy train hardly runs at all: GO and full speed tie.
        if (short < 7) expect(quick(pacedSeconds(distance, 5, loaded, PLATFORM, short), par), `full ${distance} short ${short}`).toBe(true);
      }
    }
  });

  it('gives Infinity for nonsense', () => {
    expect(pacedSeconds(Number.NaN, 2, engine, PLATFORM)).toBe(Infinity);
    expect(pacedSeconds(0, 2, engine, PLATFORM)).toBe(Infinity);
    expect(pacedSeconds(20, 0, engine, PLATFORM)).toBe(Infinity);
    expect(pacedSeconds(20, 2, { ...engine, braking: 0 }, PLATFORM)).toBe(Infinity);
    expect(pacedSeconds(1e6, 2, engine, PLATFORM)).toBe(Infinity);
  });
});

describe('aheadOfStop', () => {
  const platform = { start: 20, end: 25 };

  it('measures to the zone and to the last squares, forward and in reverse', () => {
    expect(aheadOfStop([platform], [], 10, 'forward', false)).toEqual({ toZone: 7, toFine: 12.5 });
    expect(aheadOfStop([platform], [], 40, 'reverse', false)).toEqual({ toZone: 15, toFine: 13.5 });
  });

  it('takes the next lap once just past, not the zone behind', () => {
    const spans = [platform, { start: 68, end: 73 }];
    expect(aheadOfStop(spans, [], 25.5, 'forward', false).toZone).toBeCloseTo(65 - 25.5);
    expect(aheadOfStop([platform], [], 25.5, 'forward', false)).toEqual(NOTHING_AHEAD);
    expect(aheadOfStop([platform], [], 16, 'reverse', false)).toEqual(NOTHING_AHEAD);
  });

  it('keeps the notch speed just past a platform the train was at, either way', () => {
    const slow = { toZone: 0, toFine: 0 };
    expect(aheadOfStop([platform], [], 25 + OVERSHOOT_REACH, 'forward', false, true)).toEqual(slow);
    expect(aheadOfStop([platform], [], 26 + OVERSHOOT_REACH, 'forward', false, true)).toEqual(NOTHING_AHEAD);
    expect(aheadOfStop([platform], [], 17 - OVERSHOOT_REACH, 'reverse', false, true)).toEqual(slow);
    expect(aheadOfStop([platform], [], 16 - OVERSHOOT_REACH, 'reverse', false, true)).toEqual(NOTHING_AHEAD);
  });

  it('leaves "Too far!" up for seconds on a loop with pacing on', () => {
    const lap = 48;
    const spans = [0, 1, 2].map((k) => ({ start: platform.start + k * lap, end: platform.end + k * lap }));
    let throttle: ThrottleState = { ...createThrottle(), notch: 2 };
    let stop = NEW_STOP;
    let nose = 0;
    let shown = 0;
    for (let i = 0; i < 60 * 60 && nose < lap; i += 1) {
      const ahead = aheadOfStop(spans, [], nose, 'forward', false, stop.entered);
      const { config } = pacedConfig({ config: engine, approachBraking: engine.braking }, { on: true, notch: 2, speed: throttle.speed, ahead });
      throttle = stepThrottle(throttle, DT, config);
      nose += throttle.speed * DT;
      const made = stepStop(stop, { zone: zone(platform), nose, speed: throttle.speed, notch: 2, direction: 'forward' });
      stop = made.state;
      if (made.tooFar) shown += DT;
    }
    expect(shown).toBeGreaterThanOrEqual(5);
  });

  it('starts the zone at a tunnel before the platform', () => {
    const tunnel = { start: 10, end: 15 };
    expect(aheadOfStop([platform], [tunnel], 10, 'forward', false).toZone).toBe(zone(platform, [tunnel]).from - 10);
    expect(aheadOfStop([platform], [tunnel], 10, 'forward', false).toZone).toBe(5);
  });

  it('is there while any of the train is beside the platform', () => {
    expect(aheadOfStop([platform], [], 30, 'forward', true)).toEqual({ toZone: 0, toFine: 0 });
  });

  it('is slow before the end of the rails as well', () => {
    const frame = { config: engine, approachBraking: 0.5 };
    expect(beforeBuffer(NOTHING_AHEAD, 10, 2, frame).toFine).toBeCloseTo(10 - 0.64);
    expect(beforeBuffer({ toZone: 1, toFine: 3 }, 10, 2, frame).toFine).toBe(3);
    expect(beforeBuffer(NOTHING_AHEAD, Infinity, 2, frame)).toBe(NOTHING_AHEAD);
  });
});

describe('the crossings', () => {
  it('hurry only above the old top speed', () => {
    expect([0, 1, -2, 7, -10].map(crossingHaste)).toEqual([1, 1, 1, 3.5, 5]);
  });

  it.each([1 / 60, 1 / 30, 1 / 15])('are fully down before an engine 7 squares off arrives at speed 10, at %s s frames', (dt) => {
    let state = createCrossingState();
    for (let gone = 0; gone < 7; gone += 10 * dt) state = hurryCrossing(state, true, dt, 10);
    expect(state.barrier).toBe(0);
  });
});

describe('the cars at a crossing', () => {
  const line = 10;
  const centre = line + STOP_LINE_SETBACK;

  it.each([2, 7, 10])('get off the rails before a train at speed %s, from just past the stop line', (speed) => {
    for (let past = 0.01; past < 1.5; past += 0.02) {
      let crossing = createCrossingState();
      let traffic: Traffic = { forward: [{ distance: line + past, speed: 0.8 }], reverse: [] };
      // The crossing's piece is 0 to 1; the rails run down its middle.
      // From the frame the barriers are first asked for, 7 squares off.
      for (let front = -7; front - 2.5 <= 0.5; front += speed * DT) {
        const wanted = barriersWanted({ start: 0, end: 1 }, { front, rear: front - 2.5 }, 1);
        crossing = hurryCrossing(crossing, wanted, DT, speed);
        const stops = { forward: [{ at: line, closed: crossingClosed(crossing) }], reverse: [] };
        traffic = hurryTraffic(traffic, DT, stops, 100, speed, wanted);
        const nose = traffic.forward[0]?.distance ?? 0;
        const onRails = nose > centre - 0.2 && nose - CAR_LENGTH < centre + 0.2;
        expect(front >= 0.5 && onRails, `${past}`).toBe(false);
      }
    }
  });

  it.each([2, 5])('get off the rails before a train setting off from rest close by, at notch %s', (notch) => {
    for (const off of [0.5, 1, 2, 3, 4, 6]) {
      for (let past = -0.5; past < 1.5; past += 0.02) {
        let crossing = createCrossingState();
        let traffic: Traffic = { forward: [{ distance: line + past, speed: 0.8 }], reverse: [] };
        let throttle: ThrottleState = { ...createThrottle(), notch };
        for (let front = -off; front < 4; front += throttle.speed * DT) {
          const { config } = pacedConfig({ config: wishTrain, approachBraking: wishTrain.braking }, { on: true, notch, speed: throttle.speed, ahead: NOTHING_AHEAD });
          throttle = stepThrottle(throttle, DT, config);
          const run = crossingSpeed(throttle.speed, throttle.notch, config, true);
          const wanted = barriersWanted({ start: 0, end: 1 }, { front, rear: front - 2.5 }, 1);
          crossing = hurryCrossing(crossing, wanted, DT, run);
          const stops = { forward: [{ at: line, closed: crossingClosed(crossing) }], reverse: [] };
          traffic = hurryTraffic(traffic, DT, stops, 100, run, wanted);
          const nose = traffic.forward[0]?.distance ?? 0;
          const onRails = nose > centre - 0.2 && nose - CAR_LENGTH < centre + 0.2;
          expect(front >= 0.5 && front - 2.5 <= 0.5 && onRails, `${off} ${past}`).toBe(false);
        }
      }
    }
  });

  it('hurry by the speed it is set to reach when setting off, and by the real one when slowing', () => {
    const run = (notch: number, speed: number, ahead = NOTHING_AHEAD, on = true): number =>
      crossingSpeed(speed, notch, pacedConfig({ config: engine, approachBraking: engine.braking }, { on, notch, speed, ahead }).config, on);
    expect(run(2, 0)).toBeCloseTo(7);
    expect(run(5, 0)).toBeCloseTo(10);
    // Slowing for the station: the target is under the speed, so the speed itself counts.
    expect(run(2, 3, { toZone: 0, toFine: 4 })).toBe(3);
    expect(run(2, 0.8, { toZone: -2, toFine: 0 })).toBeCloseTo(0.8);
    expect(run(0, -1)).toBe(-1);
    // Slower is never hurried, so neither is the road.
    expect(run(1, 0.4)).toBe(0.4);
    expect(run(2, 0.8, NOTHING_AHEAD, false)).toBe(0.8);
  });

  it('flash the lamps in real time however much the arms hurry', () => {
    let state = createCrossingState();
    let was = lampLit(state, 0);
    let changes = 0;
    for (let i = 0; i < 120; i += 1) {
      state = hurryCrossing(state, true, DT, 10);
      const lit = lampLit(state, 0);
      if (lit !== was) changes += 1;
      was = lit;
    }
    expect(state.barrier).toBe(0);
    // Two seconds at half a second a lamp.
    expect(changes).toBeLessThanOrEqual(5);
  });

  it('still hold behind a closed line', () => {
    const traffic: Traffic = { forward: [{ distance: line - 0.1, speed: 0.8 }], reverse: [] };
    const stops = { forward: [{ at: line, closed: true }], reverse: [] };
    expect(hurryTraffic(traffic, 0.1, stops, 100, 10, true).forward[0]?.distance).toBeLessThanOrEqual(line);
  });
});

describe('a STOP short of the flag', () => {
  it('counts the same running either way', () => {
    // The front is behind the mark forward, and beyond it in the window's distance in reverse.
    expect(shortOfFlag(-3, 'forward')).toBe(3);
    expect(shortOfFlag(3, 'reverse')).toBe(3);
  });

  it.each([2, 3, 4])('is not quick on GO alone in reverse, %s short', (offset) => {
    for (const distance of [14, 20, 30, 48]) {
      const short = shortOfFlag(offset, 'reverse');
      const go = pacedSeconds(distance, 2, wishTrain, PLATFORM, short);
      expect(quick(go, pacedPar(distance, wishTrain, PLATFORM, short)), `${distance}`).toBe(false);
    }
  });
});

describe('to the end of a line and back', () => {
  /** From rest at the platform to rest at the buffer stop, `room` squares on, as the game drives it. */
  const toTheEnd = (room: number, notch: number): number => {
    const frame = { config: wishTrain, approachBraking: wishTrain.braking };
    let throttle: ThrottleState = { ...createThrottle(), notch };
    let left = room;
    for (let frames = 1; frames < 60 * 120; frames += 1) {
      const ahead = beforeBuffer(NOTHING_AHEAD, left, throttle.notch, frame);
      const paced = pacedConfig(frame, { on: true, notch: throttle.notch, speed: throttle.speed, ahead });
      throttle = holdShort(stepThrottle(throttle, DT, paced.config), approachLimit(left, paced.approachBraking, DT));
      left -= throttle.speed * DT;
      if (throttle.notch === 0 && throttle.speed === 0) return frames * DT;
    }
    return Infinity;
  };
  const there = (room: number, notch: number): number => toTheEnd(room, notch) + pacedSeconds(room, notch, wishTrain, PLATFORM);

  it.each([8, 10, 12, 16, 20, 30])('can be quick at full speed, never on GO alone: %s squares each way', (room) => {
    const par = pacedParAndBack(2 * room, wishTrain, PLATFORM);
    expect(quick(there(room, 5), par)).toBe(true);
    expect(quick(there(room, 2), par)).toBe(false);
  });

  it('is never beaten without a way to go', () => {
    expect(pacedParAndBack(Infinity, wishTrain, PLATFORM)).toBe(Infinity);
  });
});
