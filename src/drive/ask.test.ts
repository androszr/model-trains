import { describe, expect, it } from 'vitest';
import { DELIVERED_SECONDS, delivering, LINES, markedStretch, newAsk, pressAsk, slowFor, stepAsk } from './ask';
import { zone } from './stopZone';
import { BUILD_LINES, carryingText, MAX_WISH_WORDS, type Plan, waitingText, type Wish } from './wishPlan';

const DT = 0.5;
const AT = zone({ start: 10, end: 14 });
const DELIVER: Wish = {
  type: 'wish',
  kind: 'journey',
  fromId: '',
  toId: 'yard',
  fromName: '',
  toName: 'the Goods Yard',
  load: 'crates',
  units: 3,
  who: 'Mia',
  open: false,
  preloaded: true,
  count: 0,
};

/** An ask with a train to move by hand. */
function ride(plan: Plan = DELIVER, closed = true) {
  let state = newAsk(plan);
  const events: string[] = [];
  const at = (nose: number, speed: number, direction: 'forward' | 'reverse' = 'forward', besideIds: string[] = [], notch = speed === 0 ? 0 : 2) => {
    const step = stepAsk(state, { dt: DT, closed, zone: AT, pickup: AT, nose, speed, notch, direction, besideIds, clear: true, moved: speed * DT, toFarEnd: Infinity, lap: 40, reach: 6 });
    state = step.state;
    if (step.event) events.push(step.event.type);
    return step;
  };
  return {
    at,
    events,
    press: (press: 'go' | 'stop' | 'back', nose: number, beside = false) => (state = pressAsk(state, press, AT, nose, beside)),
    state: () => state,
  };
}

describe('stepAsk', () => {
  it('says the wish until GO, then where to press, then delivers once', () => {
    const g = ride();
    expect(g.at(2, 0).line).toBe('Take 3 crates to the Goods Yard!');
    g.press('go', 2);
    expect(g.at(3, 0.8).line).toBe(LINES.keepGoing);
    const red = g.at(8, 0.8);
    expect([red.line, red.stopNow]).toEqual([LINES.stopNow, true]);
    g.press('stop', 8);
    expect(g.at(8.2, 0.4, 'forward', [], 0).line).toBe(LINES.stopping);
    expect(g.at(8.3, 0).line).toBe(LINES.delivered);
    expect(delivering(g.state())).toBe(false);
    expect(g.events).toEqual(['delivered']);
  });

  it('reports the offset from the mark, Back and the seconds since GO', () => {
    const g = ride();
    g.at(2, 0);
    g.press('back', 2);
    g.at(5, 0.8);
    g.at(12, 0.8);
    const done = g.at(13, 0);
    expect(done.event).toEqual({ type: 'delivered', offsetFromMark: -0.5, verdict: 'by_flag', usedBack: true, seconds: DT * 3 });
  });

  it('says past the platform for a press at its end that brakes beyond it', () => {
    const g = ride();
    g.at(2, 0);
    g.press('go', 2);
    g.at(8, 2);
    g.at(13.9, 2);
    g.press('stop', 13.9);
    g.at(14.6, 1, 'forward', [], 0);
    expect(g.at(15.4, 0).event).toMatchObject({ type: 'delivered', verdict: 'past' });
  });

  it('says past for an overshoot on a small loop, whichever lap the zone came from', () => {
    let state = newAsk(DELIVER);
    const frame = { dt: DT, closed: true, pickup: AT, direction: 'forward' as const, clear: true, toFarEnd: Infinity, lap: 12, reach: 6, besideIds: [] };
    state = stepAsk(state, { ...frame, zone: AT, nose: 2, speed: 0, notch: 0, moved: 0 }).state;
    state = pressAsk(state, 'go', AT, 2);
    state = stepAsk(state, { ...frame, zone: AT, nose: 8, speed: 2, notch: 5, moved: 1 }).state;
    state = pressAsk(state, 'stop', AT, 13.9);
    const done = stepAsk(state, { ...frame, zone: zone({ start: 22, end: 26 }), nose: 17, speed: 0, notch: 0, moved: 0.1 });
    expect(done.event).toMatchObject({ type: 'delivered', verdict: 'past' });
  });

  it('never calls a delivery with no platform in view a stop by the flag', () => {
    let state = newAsk(DELIVER);
    const frame = { dt: DT, closed: true, pickup: AT, direction: 'forward' as const, clear: true, toFarEnd: Infinity, lap: 40, reach: 6, besideIds: [] };
    state = stepAsk(state, { ...frame, zone: AT, nose: 2, speed: 0, notch: 0, moved: 0 }).state;
    state = pressAsk(state, 'go', AT, 2);
    state = stepAsk(state, { ...frame, zone: AT, nose: 8, speed: 0.8, notch: 2, moved: 0.4 }).state;
    state = pressAsk(state, 'stop', AT, 8);
    const done = stepAsk(state, { ...frame, zone: null, nose: 9, speed: 0, notch: 0, moved: 0.1 });
    expect(done.event).toMatchObject({ type: 'delivered', offsetFromMark: 0, verdict: 'near' });
  });

  it('says Too far once for the count, and Keep going while backing to the flag', () => {
    const g = ride();
    g.at(2, 0);
    g.press('go', 2);
    g.at(8, 0.8);
    expect(g.at(16, 0.8).line).toBe(LINES.tooFar);
    expect(g.at(17, 0.8).line).toBe(LINES.tooFar);
    expect(g.events).toEqual(['overshot']);
    g.press('back', 17);
    expect(g.at(16, -0.8, 'reverse').line).toBe(LINES.keepGoing);
    expect(g.at(13, -0.8, 'reverse').stopNow).toBe(true);
  });

  it('says how to carry on after a rest short of the flag, whichever way it faces', () => {
    const g = ride();
    g.at(2, 0);
    g.press('go', 2);
    g.at(4, 0.8);
    expect(g.at(4.2, 0).line).toBe(LINES.notThereGo);
    expect(g.at(4, -0.8, 'reverse').line).toBe(LINES.notThereBack);
  });

  it('says Back to a train driving on past the flag on a line it was never in', () => {
    const line = ride(DELIVER, false);
    line.at(16, 0);
    line.press('go', 16);
    expect(line.at(17, 0.8).line).toBe(LINES.notThereBack);
    expect(line.at(17, 0).line).toBe(LINES.notThereBack);
    expect(line.at(16, -0.8, 'reverse').line).toBe(LINES.keepGoing);
    const loop = ride();
    loop.at(16, 0);
    loop.press('go', 16);
    expect(loop.at(17, 0.8).line).toBe(LINES.keepGoing);
  });

  it('holds "Delivered!" for three seconds and then asks for the next thing', () => {
    const g = ride();
    g.at(2, 0);
    g.at(12, 0.8);
    g.at(12, 0);
    let steps = 0;
    while (!g.at(12, 0).next) steps += 1;
    expect((steps + 1) * DT).toBe(DELIVERED_SECONDS);
  });

  it('gives the build line as it stands', () => {
    const build: Plan = { type: 'build', reason: 'no_station', line: BUILD_LINES.noStation };
    expect(ride(build).at(0, 0).line).toBe('Build a station to get a wish.');
    expect(delivering(ride(build).state())).toBe(false);
  });

  it('delivers a long train resting with only its end beside the platform', () => {
    const g = ride();
    g.at(2, 0);
    g.press('go', 2);
    g.at(8, 0.8);
    expect(g.at(16, 0.8, 'forward', ['yard']).line).toBe(LINES.stopNow);
    expect(g.at(16.2, 0, 'forward', ['yard']).event?.type).toBe('delivered');
  });
});

const FETCH: Wish = { ...DELIVER, fromId: 'mill', fromName: 'Mill Street', load: 'people', preloaded: false };
const ROUND: Wish = { ...FETCH, kind: 'ride', toId: 'mill', toName: 'Mill Street' };

describe('the lines say what is true now', () => {
  it('says the train is stopping once STOP is pressed, and asks for nothing', () => {
    const g = ride();
    g.at(2, 0);
    g.press('go', 2);
    expect(g.at(8, 0.8).stopNow).toBe(true);
    g.press('stop', 8);
    const braking = g.at(8.2, 0.4, 'forward', [], 0);
    expect([braking.line, braking.stopNow]).toEqual([LINES.stopping, false]);
  });

  it('never asks for STOP after a STOP pressed before the zone', () => {
    const g = ride();
    g.at(2, 0);
    g.press('go', 2);
    g.at(6, 0.8);
    g.press('stop', 6);
    for (const [nose, speed] of [[7.2, 0.6], [8, 0.4], [9, 0.2]] as const) {
      const step = g.at(nose, speed, 'forward', [], 0);
      expect([step.line, step.stopNow]).toEqual([LINES.stopping, false]);
    }
  });

  it('takes the passenger aboard after a STOP beside the pickup, even rolled past it', () => {
    const g = ride(FETCH);
    expect(g.at(8, 0).line).toBe(waitingText(FETCH));
    g.press('go', 8);
    expect(g.at(12, 0.8, 'forward', ['mill']).line).toBe(LINES.stopNow);
    g.press('stop', 12, true);
    expect(g.at(14, 0.4, 'forward', ['mill'], 0).line).toBe(LINES.stopping);
    expect(g.at(15, 0).event?.type).toBe('boarded');
  });

  it('forgets the held STOP on GO, so a later rest elsewhere boards nobody', () => {
    for (const press of ['go', 'back'] as const) {
      const g = ride(FETCH);
      g.press('go', 8);
      g.at(12, 0.8, 'forward', ['mill']);
      g.press('stop', 12, true);
      g.press(press, 12);
      expect(g.at(15, 0).event).toBeUndefined();
      expect(g.state().aboard).toBe(false);
    }
  });

  it('says what to press after a rest away from the pickup', () => {
    const loop = ride(FETCH);
    loop.press('go', 2);
    expect(loop.at(4, 0.8).line).toBe(LINES.keepGoing);
    expect(loop.at(5, 0).line).toBe(LINES.notThereGo);
    const line = ride(FETCH, false);
    line.press('go', 15);
    line.at(16, 0.8);
    expect(line.at(16, 0).line).toBe(LINES.notThereBack);
  });

  it('says a ride is not all round yet when it rests early, and Press GO once it is', () => {
    const g = ride(ROUND);
    g.at(12, 0, 'forward', ['mill']);
    expect(g.state().aboard).toBe(true);
    g.press('go', 12);
    g.at(20, 0.8);
    expect(g.at(21, 0).line).toBe(LINES.notAllRound);
    const step = stepAsk({ ...g.state(), progress: { ...g.state().progress, net: 40, away: true } }, { dt: DT, closed: true, zone: AT, nose: 21, speed: 0, notch: 0, direction: 'forward', besideIds: [], clear: true, moved: 0, toFarEnd: Infinity, lap: 40, reach: 6 });
    expect(step.line).toBe(LINES.notThereGo);
  });

  // Where the rails end, self drive rests with no notch and no speed, then comes back by itself.
  const atEndRest = (state: ReturnType<typeof newAsk>, selfDriving: boolean, direction: 'forward' | 'reverse' = 'forward') =>
    stepAsk(state, { dt: DT, closed: false, zone: AT, pickup: AT, nose: 17, speed: 0, notch: 0, direction, selfDriving, besideIds: [], clear: true, moved: 0, toFarEnd: 0, lap: 20, reach: 6 }).line;

  it('asks for no press while the train rests at an end of a line and will set off by itself', () => {
    for (const direction of ['forward', 'reverse'] as const) {
      const pickup = ride(FETCH, false);
      pickup.press('go', 15);
      pickup.at(16, 0.8);
      expect(atEndRest(pickup.state(), true, direction)).toBe(waitingText(FETCH));
      const journey = ride(DELIVER, false);
      journey.at(2, 0);
      journey.press('go', 2);
      journey.at(4, 0.8);
      expect(atEndRest(journey.state(), true, direction)).toBe(carryingText(DELIVER));
      const round = ride({ ...ROUND, open: true }, false);
      round.at(12, 0, 'forward', ['mill']);
      round.press('go', 12);
      round.at(16, 0.8);
      expect(atEndRest(round.state(), true, direction)).toBe(carryingText({ ...ROUND, open: true }));
      expect(atEndRest(round.state(), false, direction)).toBe(LINES.notThereGo);
    }
  });

  it('keeps every line to twelve words', () => {
    for (const line of Object.values(LINES)) expect(line.split(/\s+/).length).toBeLessThanOrEqual(MAX_WISH_WORDS);
  });
});

describe('the stretch marked on the track', () => {
  it('starts with the lead on a journey, and is the platform alone, never gold, for a pickup', () => {
    expect(markedStretch(newAsk(DELIVER), AT)).toEqual({ from: AT.from, to: AT.to, gold: true });
    expect(markedStretch(newAsk(FETCH), AT)).toEqual({ from: AT.start, to: AT.to, gold: false });
  });

  it('leaves out the lead on a ride round, where a rest there does not count', () => {
    const g = ride(ROUND);
    expect(g.at(12, 0, 'forward', ['mill']).event?.type).toBe('boarded');
    g.press('go', 12);
    g.at(20, 80);
    g.at(8, 0.8);
    expect(g.at(8.5, 0).event).toBeUndefined();
    expect(markedStretch(g.state(), AT)).toEqual({ from: AT.start, to: AT.to, gold: true });
    g.at(12, 0.8, 'forward', ['mill']);
    expect(g.at(13.5, 0, 'forward', ['mill']).event?.type).toBe('delivered');
  });

  it('leaves out the lead for a visitor bound for the station the train stood at, not for another', () => {
    const guest: Wish = { ...DELIVER, visitor: 'elephant' };
    expect(markedStretch(newAsk({ ...guest, near: false }), AT).from).toBe(AT.start);
    expect(markedStretch(newAsk({ ...guest, near: true }), AT).from).toBe(AT.from);
  });
});

describe('where a stop counts now', () => {
  const frame = { dt: DT, closed: true, zone: AT, pickup: AT, nose: 2, speed: 0, notch: 0, direction: 'forward' as const, clear: true, moved: 0, toFarEnd: Infinity, lap: 40, reach: 6 };
  const step = (state: ReturnType<typeof newAsk>, changes: object = {}) => stepAsk(state, { ...frame, besideIds: [], ...changes });

  it('is the pickup, then the destination, then nowhere', () => {
    const pickup = step(newAsk({ ...DELIVER, preloaded: false, fromId: 'mill' }));
    expect(pickup.stopAt).toBe('mill');
    expect(step(pickup.state, { besideIds: ['mill'] }).stopAt).toBe('yard');
    const journey = step(newAsk(DELIVER));
    expect(journey.stopAt).toBe('yard');
    expect(step({ ...journey.state, phase: 'delivered' }).stopAt).toBeNull();
  });

  it('counts a ride only once it has gone round, though the train slows from leaving', () => {
    const ride: Wish = { ...DELIVER, kind: 'ride', load: 'people' };
    const first = step(newAsk(ride), { besideIds: ['yard'] });
    expect(first.stopAt).toBeNull();
    expect(slowFor(first.state, first.stopAt)).toBeNull();
    const gone = step(first.state, { moved: 10, speed: 2, notch: 2 });
    expect(gone.stopAt).toBeNull();
    expect(slowFor(gone.state, gone.stopAt)).toBe('yard');
    expect(step(gone.state, { moved: 30, speed: 2, notch: 2 }).stopAt).toBe('yard');
  });

  it('counts a visitor there and back only once the train has left', () => {
    const there: Wish = { ...DELIVER, visitor: 'pumpkin' };
    const first = step(newAsk(there), { besideIds: ['yard'] });
    expect(first.stopAt).toBeNull();
    const off = step(first.state, { moved: 1, speed: 0.8, notch: 2 });
    expect(off.stopAt).toBe('yard');
  });

  it('is nowhere when the ask is to build something', () => {
    expect(step(newAsk({ type: 'build', reason: 'no_station', line: BUILD_LINES.buildOwn } as Plan)).stopAt).toBeNull();
  });
});
