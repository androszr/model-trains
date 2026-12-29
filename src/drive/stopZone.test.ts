import { describe, expect, it } from 'vitest';
import { LEAD_SQUARES, nearestZone, NEW_STOP, noseAt, pressStop, REST_SLACK, stepStop, type StopFrame, type StopState, type StopZone, zone } from './stopZone';

const PLATFORM = { start: 10, end: 14 };
const AT: StopZone = zone(PLATFORM);

const frame = (nose: number, speed: number, extra: Partial<StopFrame> = {}): StopFrame => ({
  zone: AT,
  nose,
  speed,
  notch: speed === 0 ? 0 : 2,
  direction: 'forward',
  ...extra,
});

/** Drives the noses given, moving, then comes to rest at `rest`; says whether it ever delivered. */
function play(noses: number[], options: { press?: number; rest?: number; state?: StopState; direction?: 'forward' | 'reverse' } = {}) {
  let state = options.state ?? NEW_STOP;
  let delivered = false;
  const extra = { direction: options.direction ?? 'forward' } as const;
  let step = stepStop(state, frame(noses[0] ?? 0, 0.8, extra));
  for (const nose of noses) {
    step = stepStop(state, frame(nose, 0.8, extra));
    state = step.state;
    if (nose === options.press) state = pressStop(state, 'stop', AT, nose);
    delivered ||= step.delivered;
  }
  if (options.rest !== undefined) {
    step = stepStop(state, frame(options.rest, 0, extra));
    state = step.state;
    delivered ||= step.delivered;
  }
  return { state, delivered, step };
}

describe('zone', () => {
  it('starts a lead before the platform, or at the far end of a tunnel just before it', () => {
    expect(AT).toEqual({ from: 10 - LEAD_SQUARES, start: 10, to: 14, mark: 13.5 });
    expect(zone(PLATFORM, [{ start: 4, end: 8 }]).from).toBe(8);
  });

  it('ignores a tunnel after the platform or far behind it', () => {
    expect(zone(PLATFORM, [{ start: 15, end: 19 }]).from).toBe(7);
    expect(zone({ start: 40, end: 44 }, [{ start: 4, end: 8 }]).from).toBe(37);
  });

  it('takes the nearest of two spans', () => {
    const spans = [PLATFORM, { start: 30, end: 34 }];
    expect(nearestZone(spans, [], 12)?.to).toBe(14);
    expect(nearestZone(spans, [], 25)?.to).toBe(34);
    expect(nearestZone([], [], 25)).toBeNull();
  });

  it('measures from the front of the engine', () => {
    expect(noseAt(5, 0.5)).toBe(5.25);
  });
});

describe('a STOP press', () => {
  it.each([AT.from, 11, AT.to])('at %s delivers when the train rests, however far braking took it', (press) => {
    const run = play([AT.from - 1, press], { press, rest: AT.to + 3 });
    expect(run.delivered).toBe(true);
  });

  it('just before the zone is short', () => {
    const run = play([AT.from - 1, AT.from - 0.1], { press: AT.from - 0.1, rest: AT.from - 0.05 });
    expect(run.delivered).toBe(false);
  });

  it('is forgotten on GO, Back and a faster notch', () => {
    for (const press of ['go', 'back', 'notch-up'] as const) {
      const held = play([5, 11], { press: 11 }).state;
      expect(held.pressed).toBe(true);
      expect(pressStop(held, press, AT, 11).pressed).toBe(false);
    }
  });

  it('is not taken before the zone is armed: the train may start beside it', () => {
    const run = play([11, 12], { press: 11, rest: 12 });
    expect(run.delivered).toBe(false);
    expect(run.step.inNow).toBe(false);
  });
});

describe('a rest without a press', () => {
  it('delivers inside the zone and a little past it, and not further', () => {
    expect(play([5, 12], { rest: 12 }).delivered).toBe(true);
    expect(play([5, 14], { rest: AT.to + REST_SLACK }).delivered).toBe(true);
    expect(play([5, 14], { rest: AT.to + REST_SLACK + 0.1 }).delivered).toBe(false);
  });

  it('is not the moment a moving train turns round', () => {
    const state = play([5, 12]).state;
    expect(stepStop(state, frame(12, 0, { notch: 2 })).delivered).toBe(false);
  });
});

describe('going too far', () => {
  it('is said past the zone until eight squares on', () => {
    expect(play([5, 11, AT.to + 1]).step.tooFar).toBe(true);
    expect(play([5, 11, AT.to + 7.9]).step.tooFar).toBe(true);
    expect(play([5, 11, AT.to + 9]).step.tooFar).toBe(false);
  });

  it('is not said to a train that was never in it', () => {
    expect(play([AT.to + 1, AT.to + 2]).step.tooFar).toBe(false);
  });

  it('ends on backing into the zone, where a rest delivers', () => {
    const gone = play([5, 11, AT.to + 2], { rest: AT.to + 2 });
    expect(gone.delivered).toBe(false);
    const back = play([AT.to + 1, 13], { state: gone.state, direction: 'reverse', rest: 13 });
    expect(back.step.tooFar).toBe(false);
    expect(back.delivered).toBe(true);
  });
});
