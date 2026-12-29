import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { walkMainRoute } from '../track/mainRoute';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart, runLength } from '../track/route';
import { stationsOf } from '../track/stations';
import { makeLayout, must, openLine, oval } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import type { Layout, Station } from '../track/types';
import { COACH_SIZE, MAX_WAGON_COUNT, trainSpan, type VehicleSize, WAGON_COUNT } from '../track/wagons';
import { type AskState, newAsk, stepAsk } from './ask';
import { planStationStops } from './stationStops';
import { noseAt } from './stopZone';
import {
  besideAtRest,
  boards,
  BUILD_LINES,
  carryingText,
  keepWish,
  keptWish,
  MAX_WISH_WORDS,
  nextWish,
  onwardDirection,
  possibleWishes,
  SECOND_STATION_LINE,
  sideLine,
  waitingText,
  type Wish,
  type WishFacts,
  type WishStation,
  visitorWish,
} from './wishPlan';
import { roomToBuffer } from '../track/bufferStops';
import { fittingWagons } from './fitTrain';
import { besideStations, mainAt, mainRouteStart, readWish } from './wishTrack';

/** The engine's buffer-to-buffer length (`render/locomotive.ts`, which drive may not import). */
const LOCOMOTIVE_LENGTH = 0.5;

const at = (id: string, start: number | null, name = id): WishStation => ({
  id,
  name,
  along: start === null ? undefined : { start, end: start + 3, length: 3 },
});

const facts = (extra: Partial<WishFacts> = {}): WishFacts => ({
  ride: 'own',
  yardId: 'yard',
  hasTrack: true,
  stations: [at('a', 2, 'Mill Street'), at('b', 20, 'Oak Hill')],
  drawnStations: 2,
  closed: true,
  routeStart: 0,
  length: 40,
  beside: undefined,
  arrivedId: undefined,
  count: 0,
  ...extra,
});

const one = (extra: Partial<WishFacts> = {}): WishFacts => facts({ stations: [at('a', 10, 'Mill Street')], drawnStations: 1, ...extra });

describe('nextWish', () => {
  it('asks for track first', () => {
    expect(nextWish(facts({ hasTrack: false }))).toEqual({ type: 'build', reason: 'no_track', line: 'Lay some track first.' });
  });

  it('asks for a station', () => {
    expect(nextWish(facts({ stations: [], drawnStations: 0 }))).toEqual({ type: 'build', reason: 'no_station', line: 'Build a station to get a wish.' });
  });

  it('asks for a station on the main line when none is', () => {
    const plan = nextWish(one({ stations: [at('a', null)] }));
    expect(plan).toEqual({ type: 'build', reason: 'side_line', line: 'Put a station on the main line to get a wish.' });
    expect(sideLine([at('a', null), at('b', 3)])).toEqual(['a']);
    // Drawn but not joined to the driven track at all.
    expect(nextWish(one({ stations: [] }))).toMatchObject({ reason: 'side_line' });
  });

  it('asks for a ride round with one station on a loop', () => {
    expect(nextWish(one())).toMatchObject({ type: 'wish', kind: 'ride', fromId: 'a', toId: 'a', load: 'people', who: 'Mia', open: false });
  });

  it('asks for a ride to the end on a line with three squares beyond the platform', () => {
    expect(nextWish(one({ closed: false, stations: [at('a', 0)], length: 6 }))).toMatchObject({ kind: 'ride', open: true });
    expect(nextWish(one({ closed: false, stations: [at('a', 0)], length: 5.9 }))).toEqual({ type: 'build', reason: 'short_line', line: BUILD_LINES.shortLine });
  });

  it('goes from the station just arrived at, else the one beside, else the first', () => {
    expect(nextWish(facts())).toMatchObject({ kind: 'journey', fromId: 'a', toId: 'b' });
    expect(nextWish(facts({ beside: 'b' }))).toMatchObject({ fromId: 'b', toId: 'a' });
    expect(nextWish(facts({ beside: 'a', arrivedId: 'b' }))).toMatchObject({ fromId: 'b', toId: 'a' });
  });

  it('counts both directions with two stations, one after the other', () => {
    const first = nextWish(facts()) as Wish;
    const second = nextWish(facts({ arrivedId: first.toId, count: 1 })) as Wish;
    expect([first.fromId, first.toId, second.fromId, second.toId]).toEqual(['a', 'b', 'b', 'a']);
  });

  it('visits all of three stations in turn', () => {
    const three = facts({ stations: [at('c', 30), at('a', 2), at('b', 20)], drawnStations: 3 });
    const visited: string[] = [];
    let arrivedId: string | undefined;
    for (let count = 0; count < 3; count += 1) {
      const plan = nextWish({ ...three, arrivedId, count }) as Wish;
      visited.push(plan.toId);
      arrivedId = plan.toId;
    }
    expect(visited).toEqual(['b', 'c', 'a']);
  });

  it('alternates people and crates, and a journey touching the yard carries crates only', () => {
    const loads = [0, 1, 2, 3].map((count) => (nextWish(facts({ count })) as Wish).load);
    expect(loads).toEqual(['people', 'crates', 'people', 'crates']);
    expect([1, 3, 5].map((count) => (nextWish(facts({ count })) as Wish).units)).toEqual([4, 3, 2]);
    const yard = facts({ stations: [at('yard', 1, 'Goods Yard'), at('a', 20)] });
    for (let count = 0; count < 4; count += 1) expect(nextWish({ ...yard, count })).toMatchObject({ load: 'crates', fromId: 'a', toId: 'yard' });
  });

  it('keeps the first ride as it was: crates already aboard for the Goods Yard, then build your own', () => {
    const ready = facts({ ride: 'first', stations: [at('a', 2), at('yard', 20, 'Goods Yard')] });
    const plan = nextWish(ready) as Wish;
    expect(plan).toMatchObject({ preloaded: true, toId: 'yard', load: 'crates', units: 3 });
    expect(carryingText(plan)).toBe('Take 3 crates to the Goods Yard!');
    expect(nextWish({ ...ready, count: 1 })).toMatchObject({ type: 'build', line: 'Now build your own!' });
  });
});

describe('the kept wish', () => {
  const made = nextWish(facts({ count: 2 })) as Wish;
  const memory = { count: 2, wish: keepWish(made) };

  it('comes back after building, from its own station', () => {
    expect(keptWish(facts({ beside: 'b' }), memory)).toEqual(made);
  });

  it('is dropped when a station is gone or off the main line, or the kind no longer fits', () => {
    expect(keptWish(one(), memory)).toBeNull();
    expect(keptWish(facts({ stations: [at('a', 2), at('b', null)] }), memory)).toBeNull();
    const ride = nextWish(one()) as Wish;
    expect(keptWish(facts(), { count: 0, wish: keepWish(ride) })).toBeNull();
    expect(keptWish(one(), { count: 0, wish: keepWish(ride) })).toEqual(ride);
    expect(keptWish(facts(), { count: 0 })).toBeNull();
  });
});

describe('the words', () => {
  it('are at most twelve, whatever the station names', () => {
    const long = 'a b c d e f g hh';
    const other = 'i j k l m n o pp';
    expect(long).toHaveLength(16);
    const lines = [...Object.values(BUILD_LINES), SECOND_STATION_LINE];
    for (const closed of [true, false]) {
      for (let count = 0; count < 4; count += 1) {
        for (const stations of [[at('a', 0, long)], [at('a', 0, long), at('b', 20, other)]]) {
          const plan = nextWish(facts({ stations, closed, count })) as Wish;
          lines.push(waitingText(plan), carryingText(plan));
        }
      }
    }
    for (const line of lines) expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(MAX_WISH_WORDS);
    expect(waitingText(nextWish(facts({ stations: [at('a', 0, long), at('b', 20, other)], count: 1 })) as Wish)).toBe(
      'Take 4 crates from the flag to the next flag!',
    );
  });

  it('read as a child would say them', () => {
    const ride = nextWish(one()) as Wish;
    expect([waitingText(ride), carryingText(ride)]).toEqual(['Mia at Mill Street wants a ride round.', 'Take Mia all the way round!']);
    expect(carryingText(nextWish(one({ closed: false, stations: [at('a', 0)] })) as Wish)).toBe('Take Mia to the end and back!');
    expect(carryingText(nextWish(facts({ count: 2 })) as Wish)).toBe('Take Sam to Oak Hill!');
    expect(waitingText(nextWish(facts({ count: 1 })) as Wish)).toBe('Take 4 crates from Mill Street to Oak Hill!');
  });
});

describe('boarding', () => {
  it('is on the first stopped frame beside the station, never while moving or on a branch', () => {
    expect(boards(0, ['a'], 'a', true)).toBe(true);
    expect(boards(0.1, ['a'], 'a', true)).toBe(false);
    expect(boards(0, ['b'], 'a', true)).toBe(false);
    expect(boards(0, ['a'], 'a', false)).toBe(false);
  });
});

const station = (id: string, pieceIds: string[], side: 'N' | 'S', name = id): Station => ({ id, kind: 'station', name, pieceIds, side });

const smallest = (): Layout => makeLayout(oval(1, 2, 3), 7, 6, [], [station('s', ['o-top-2', 'o-top-3', 'o-top-4'], 'N')]);

const sampleOne = (): Layout => ({ ...sampleLayout, structures: stationsOf(sampleLayout).slice(0, 1) });

/** A railway with its real route, the train moved by hand and the ask stepped as `app.ts` steps it. */
function game(layout: Layout, count = WAGON_COUNT, sizes: readonly VehicleSize[] = []) {
  const start = must(routeStart(layout));
  const main = walkMainRoute(layout, start);
  const plan = planStationStops(layout, main);
  const settings = defaultSettings(layout);
  const route = must(createRoute(layout, settings, { start, margin: ROUTE_LOOKAHEAD }));
  const span = (d: number) => trainSpan(d, LOCOMOTIVE_LENGTH, count, [], sizes);
  const first = span(0);
  let distance = placeTrain(route, settings, -first.rear, first.front);
  const stations = plan.stops.map((s) => ({ id: s.station.id, name: s.station.name, along: s.along }));
  const wishFacts = (extra: Partial<WishFacts> = {}): WishFacts => ({
    ride: 'own',
    yardId: undefined,
    hasTrack: true,
    stations,
    drawnStations: stations.length,
    closed: main.closed,
    routeStart: mainRouteStart(main),
    length: main.length,
    beside: undefined,
    arrivedId: undefined,
    count: 0,
    ...extra,
  });
  let asked: AskState;
  let wish: Wish;
  const events: string[] = [];

  const step = (speed: number, moved: number) => {
    const train = { route, distance, engineLength: LOCOMOTIVE_LENGTH, count, gaps: [], sizes };
    const made = stepAsk(asked, {
      ...readWish(train, main, plan.stopById, wish, []),
      dt: 1 / 60,
      moved,
      closed: main.closed,
      lap: main.length,
      nose: noseAt(distance, LOCOMOTIVE_LENGTH),
      speed,
      notch: speed === 0 ? 0 : 2,
      direction: speed < 0 ? 'reverse' : 'forward',
    });
    asked = made.state;
    if (made.event) events.push(made.event.type);
    return made;
  };
  /** Sets a wish and lets the train stand a frame. */
  const ask = (extra: Partial<WishFacts> = {}, given?: Wish) => {
    wish = given ?? (nextWish(wishFacts(extra)) as Wish);
    asked = newAsk(wish);
    events.length = 0;
    return step(0, 0);
  };
  /** Moves `squares` (backwards when negative) without stopping. */
  const move = (squares: number) => {
    const sign = Math.sign(squares);
    let left = Math.abs(squares);
    while (left > 1e-9) {
      const by = sign * Math.min(0.05, left);
      const reach = span(distance);
      // The window is re-based as it goes: what was really moved is what `advance` says.
      const ran = route.advance(distance, by, settings, distance - reach.rear, reach.front - distance);
      distance = ran.distance;
      step(sign, ran.moved);
      left -= Math.abs(by);
    }
  };
  const rest = () => step(0, 0);
  const run = (squares: number) => {
    move(squares);
    return rest();
  };
  /** Drives forward round the loop until the nose is `past` squares beyond the platform's end (negative: short of it), and stops. */
  const driveTo = (id: string, past = -0.5) => {
    const along = must(plan.stopById.get(id)?.along);
    const nose = must(mainAt(route, main, noseAt(distance, LOCOMOTIVE_LENGTH)));
    return run((((along.end + past - nose) % main.length) + main.length) % main.length);
  };
  const delivered = () => events.filter((e) => e === 'delivered').length;
  const length = () => span(distance);
  /** To where the buffer stop holds the train, `sign` forward or back. */
  const room = (sign: 1 | -1) => roomToBuffer(route, distance, distance - length().rear, length().front - distance, sign);
  const beside = () => besideStations({ route, distance, engineLength: LOCOMOTIVE_LENGTH, count, gaps: [], sizes }, plan.stopById, stations.map((s) => s.id));
  return { ask, move, rest, run, driveTo, route, room, beside, stations, wishFacts, delivered, events, main, stops: plan.stopById, state: () => asked, wish: () => wish, distance: () => distance };
}

describe('which way a standing train faces for a new wish', () => {
  const line = { closed: false, start: 0, length: 40 };
  const { stations } = facts();
  const back = nextWish(facts({ closed: false, arrivedId: 'b', count: 1 })) as Wish;

  it('is back down the line after resting short of the platform it arrived at', () => {
    // STOP counts from three squares before the platform (20 to 23): no vehicle is beside it yet.
    const nose = 18;
    const aboard = boards(0, besideAtRest([], 'b'), back.fromId, true);
    expect(aboard).toBe(true);
    expect(onwardDirection(back, stations, line, nose, aboard)).toBe('reverse');
  });

  it('is toward the pickup while the load still waits there', () => {
    expect(boards(0, besideAtRest([], undefined), back.fromId, true)).toBe(false);
    expect(onwardDirection(back, stations, line, 18, false)).toBe('forward');
    expect(onwardDirection(back, stations, line, 30, false)).toBe('reverse');
  });

  it('is forward round a loop', () => {
    expect(onwardDirection(back, stations, { ...line, closed: true }, 18, true)).toBe('forward');
  });

  it('is toward the longer end for a ride on a line', () => {
    const ride = nextWish(one({ closed: false })) as Wish;
    expect(onwardDirection(ride, one().stations, line, 12, true)).toBe('forward');
    expect(onwardDirection(ride, [at('a', 30)], line, 32, true)).toBe('reverse');
  });
});

describe('a ride round', () => {
  it('starts aboard at once when the train already stands at the station', () => {
    const g = game(smallest());
    expect(g.ask().event?.type).toBe('boarded');
    expect(g.state().aboard).toBe(true);
  });

  it.each([1, -1])('counts after a full lap, going %s', (way) => {
    const g = game(smallest());
    g.ask();
    g.run(way * g.main.length);
    expect(g.delivered()).toBe(1);
  });

  it('counts after a full lap of the sample loop', () => {
    const g = game(sampleOne());
    g.ask();
    if (!g.state().aboard) g.driveTo(g.wish().fromId);
    expect(g.state().aboard).toBe(true);
    g.move(g.main.length - 1);
    expect(g.delivered()).toBe(0);
    g.run(1);
    expect(g.delivered()).toBe(1);
  });

  it.each([
    ['the smallest loop', smallest, WAGON_COUNT],
    ['the sample loop', sampleOne, WAGON_COUNT],
    ['the smallest loop with the longest train', smallest, MAX_WAGON_COUNT],
  ] as const)('counts no wish for 30 rounds of nudging forward and back on %s', (_, layout, wagons) => {
    const g = game(layout(), wagons);
    g.ask();
    for (let i = 0; i < 30; i += 1) {
      g.run(1.5);
      g.run(-1.5);
    }
    expect(g.delivered()).toBe(0);
    expect(g.state().phase).toBe('open');
  });

  it('counts nothing for leaving, reversing and coming back', () => {
    const g = game(smallest());
    g.ask();
    g.run(g.main.length * 0.6);
    g.run(-g.main.length * 0.6);
    expect(g.state().progress.away).toBe(true);
    expect(g.delivered()).toBe(0);
  });

  it('counts one wish once', () => {
    const g = game(smallest());
    g.ask();
    g.run(g.main.length);
    g.run(g.main.length);
    expect(g.delivered()).toBe(1);
  });

  it('counts on an open line only after the far end', () => {
    const g = game(openLine());
    g.ask();
    expect(g.wish()).toMatchObject({ kind: 'ride', open: true });
    if (!g.state().aboard) g.run(2);
    expect(g.state().aboard).toBe(true);
    g.run(2);
    g.run(-2);
    expect(g.delivered()).toBe(0);
    g.run(10);
    expect(g.state().progress.farSeen).toBe(true);
    expect(g.delivered()).toBe(0);
    // Back until the engine is beside the platform again.
    const along = must(g.stops.get(g.wish().toId)?.along);
    g.run(along.end - 0.5 - noseAt(g.distance(), LOCOMOTIVE_LENGTH));
    expect(g.delivered()).toBe(1);
  });
});

describe('a journey', () => {
  const two = (): Layout =>
    makeLayout(
      oval(1, 2, 12),
      16,
      6,
      [],
      [station('a', ['o-top-2', 'o-top-3', 'o-top-4'], 'N'), station('b', ['o-bottom-8', 'o-bottom-9', 'o-bottom-10'], 'S')],
    );
  const coaches = [COACH_SIZE, COACH_SIZE];

  it('counts with only the last coach beside the platform', () => {
    const g = game(two(), 2, coaches);
    g.ask();
    if (!g.state().aboard) g.driveTo(g.wish().fromId);
    expect(g.state().aboard).toBe(true);
    // The engine and the first coach have run past; the end of the train is still beside the platform.
    g.driveTo(g.wish().toId, 1.8);
    expect(g.delivered()).toBe(1);
  });
});

describe('a journey whose pickup is already inside the arrival stretch', () => {
  const straight = (i: number) => ({ id: `s-${i}`, kind: 'straight' as const, col: i, row: 1, rotation: 0 as const });
  const short = (): Layout =>
    makeLayout(
      Array.from({ length: 7 }, (_, i) => straight(i)),
      9,
      4,
      [],
      [station('a', ['s-0', 's-1', 's-2'], 'S'), station('b', ['s-4', 's-5', 's-6'], 'S')],
    );
  const adjacent = (): Layout =>
    makeLayout(
      oval(1, 2, 8),
      12,
      6,
      [],
      [station('a', ['o-top-2', 'o-top-3', 'o-top-4'], 'N'), station('b', ['o-top-5', 'o-top-6', 'o-top-7'], 'N')],
    );
  const coaches = [COACH_SIZE, COACH_SIZE];

  /** Stops with any vehicle beside the pickup, so the load gets on. */
  const board = (g: ReturnType<typeof game>) => {
    for (let i = 0; i < 40 && !g.state().aboard; i += 1) g.run(i < 20 ? 0.25 : -0.25);
    expect(g.state().aboard).toBe(true);
  };
  /** Drives along the line until the nose is just short of the destination platform's far end. */
  const arrive = (g: ReturnType<typeof game>) => {
    const along = must(g.stops.get(g.wish().toId)?.along);
    const gap = along.end - 0.5 - must(mainAt(g.route, g.main, noseAt(g.distance(), LOCOMOTIVE_LENGTH)));
    g.run(Math.abs(gap) < 0.1 ? 0.3 : gap);
  };

  it.each([
    ['a', 'b'],
    ['b', 'a'],
  ])('counts once on a short open line, from %s to %s', (from, to) => {
    const g = game(short(), 2, coaches);
    expect(g.main.closed).toBe(false);
    g.ask({ arrivedId: from });
    expect([g.wish().fromId, g.wish().toId]).toEqual([from, to]);
    board(g);
    // Nothing counts before the train has moved since boarding.
    g.rest();
    expect(g.delivered()).toBe(0);
    arrive(g);
    expect(g.delivered()).toBe(1);
    g.run(-0.5);
    g.run(0.5);
    expect(g.delivered()).toBe(1);
  });

  it.each([
    ['a short line', short, 'a'],
    ['a short line', short, 'b'],
    ['stations side by side', adjacent, 'a'],
    ['stations side by side', adjacent, 'b'],
  ] as const)('counts nothing for nudging at the pickup on %s', (_, layout, from) => {
    const g = game(layout(), 2, coaches);
    g.ask({ arrivedId: from });
    // Stand wholly at the pickup, then set the wish afresh: it boards where the train is.
    const along = must(g.stops.get(from)?.along);
    if (g.main.closed) g.driveTo(from);
    else g.run(along.end - 0.5 - must(mainAt(g.route, g.main, noseAt(g.distance(), LOCOMOTIVE_LENGTH))));
    g.ask({ arrivedId: from });
    expect(g.state().aboard).toBe(true);
    for (let i = 0; i < 5; i += 1) {
      g.run(-0.3);
      g.run(0.3);
    }
    expect(g.delivered()).toBe(0);
    expect(g.state().phase).toBe('open');
  });

  it('counts the first stop at a station on the next squares of a loop', () => {
    const g = game(adjacent(), 2, coaches);
    for (const from of ['a', 'b']) {
      g.ask({ arrivedId: from });
      if (!g.state().aboard) g.driveTo(from);
      expect(g.state().aboard).toBe(true);
      expect(g.delivered()).toBe(0);
      g.driveTo(g.wish().toId);
      expect(g.delivered()).toBe(1);
    }
  });
});

describe('the visitor\'s wish', () => {
  it('is aboard from the start and bound away from where the train stands', () => {
    const plan = visitorWish(facts({ beside: 'a' }), 'elephant', '2027-01-05');
    expect(plan).toMatchObject({ kind: 'journey', preloaded: true, visitor: 'elephant', toId: 'b', near: true });
    expect(carryingText(must(plan))).toBe('Take the elephant to Oak Hill!');
    expect(waitingText(must(plan))).toBe('Take the elephant to Oak Hill!');
  });

  it('keeps the station it chose while it is still there, else picks again', () => {
    expect(visitorWish(facts({ beside: 'b' }), 'rocket', '2027-01-05', 'b')).toMatchObject({ toId: 'b', near: false });
    expect(visitorWish(facts({ beside: 'b' }), 'rocket', '2027-01-05', 'gone')).toMatchObject({ toId: 'a' });
  });

  it('goes to the only station, and nowhere when no wish could end there', () => {
    expect(visitorWish(one({ beside: 'a' }), 'pumpkin', '2027-01-05')).toMatchObject({ toId: 'a', near: false });
    expect(visitorWish(facts({ stations: [], drawnStations: 0 }), 'pumpkin', '2027-01-05')).toBeNull();
    expect(visitorWish(facts({ hasTrack: false }), 'pumpkin', '2027-01-05')).toBeNull();
    expect(visitorWish(one({ closed: false, routeStart: 9, length: 5 }), 'pumpkin', '2027-01-05')).toBeNull();
  });
});

describe('a visitor after a wish that left the train short of its platform', () => {
  const days = Array.from({ length: 28 }, (_, i) => `2027-02-${String(i + 1).padStart(2, '0')}`);

  it('never picks that station while there is another, nor arms by a nudge at the only one', () => {
    for (const day of days) expect(visitorWish(facts(), 'elephant', day, undefined, 'b')).toMatchObject({ toId: 'a', near: true });
    expect(visitorWish(one(), 'elephant', '2027-02-01', undefined, 'a')).toMatchObject({ toId: 'a', near: false });
  });
});

describe('the only station of a line with two ends, the train not beside it', () => {
  it('is what the train is turned toward', () => {
    const open = one({ stations: [at('a', 8, 'Mill Street')], closed: false, routeStart: 0, length: 12 });
    const plan = must(visitorWish(open, 'rocket', '2027-01-05') ?? undefined);
    expect(plan).toMatchObject({ toId: 'a', near: true });
    expect(onwardDirection(plan, open.stations, { closed: false, start: 0, length: 12 }, 1.5, true)).toBe('forward');
  });
});

/** A line with two ends and one platform `platform` squares long, `before` squares behind it and `after` beyond. */
function shortLine(before: number, platform: number, after: number): Layout {
  const length = before + platform + after;
  const pieces = Array.from({ length }, (_, i) => ({ id: `l-${i}`, kind: 'straight' as const, col: i, row: 1, rotation: 0 as const }));
  const held = pieces.slice(before, before + platform).map((piece) => piece.id);
  return makeLayout(pieces, length, 4, [], [station('s', held, 'S')]);
}

/** The visitor on `layout` as the game sets it out: the train where it opens, or driven to stand at `at`. */
function visit(layout: Layout, at?: string) {
  const fitted = fittingWagons(runLength(layout, must(routeStart(layout))), WAGON_COUNT, LOCOMOTIVE_LENGTH);
  const g = game(layout, fitted);
  if (at !== undefined) {
    g.ask();
    g.driveTo(at);
  }
  const plan = visitorWish(g.wishFacts({ beside: g.beside()[0] }), 'elephant', '2027-02-01');
  if (!plan) return null;
  g.ask({}, plan);
  const nose = must(mainAt(g.route, g.main, noseAt(g.distance(), LOCOMOTIVE_LENGTH)));
  const route = { closed: g.main.closed, start: mainRouteStart(g.main), length: g.main.length };
  const way = onwardDirection(plan, g.stations, route, nose, true) === 'forward' ? 1 : -1;
  /** Drives `sign` until the card says STOP or `limit` squares are done, and stops if told to. */
  const drive = (sign: 1 | -1, limit: number): void => {
    for (let gone = 0; gone < limit - 1e-6 && g.delivered() === 0; gone += 0.05) {
      g.move(sign * Math.min(0.05, limit - gone));
      if (g.state().stop.armed && g.beside().length > 0) g.rest();
    }
    g.rest();
  };
  return { g, plan, way: way as 1 | -1, drive };
}

describe('every visitor offered can be delivered', () => {
  it('goes out and back on a short line with two ends, whatever lies either side of the platform', () => {
    let offered = 0;
    const stuck: string[] = [];
    for (let platform = 2; platform <= 5; platform += 1) {
      for (let before = 0; before <= 7; before += 1) {
        for (let after = 0; after <= 7; after += 1) {
          const shape = `${before}+${platform}+${after}`;
          const made = visit(shortLine(before, platform, after));
          if (!made) continue;
          offered += 1;
          const { g, way, drive } = made;
          drive(way, g.room(way));
          if (g.delivered() > 0) stuck.push(`${shape} delivered on the way out`);
          // The way it was turned is the way that takes it clear of the platform.
          if (!made.plan.near && !g.state().left) stuck.push(`${shape} turned the short way`);
          const back = way === 1 ? -1 : 1;
          drive(back, g.room(back));
          if (g.delivered() !== 1) stuck.push(shape);
        }
      }
    }
    expect(offered).toBeGreaterThan(100);
    expect(stuck).toEqual([]);
  }, 30_000); // heavy sums: past the 5 s default on a busy machine, though never a wrong answer

  it('is not delivered by a nudge at the only station, and is by a lap of the loop', () => {
    for (const layout of [smallest(), sampleOne()]) {
      const made = visit(layout, stationsOf(layout)[0]?.id);
      if (!made) throw new Error('no visitor');
      const { g, plan, drive } = made;
      expect(plan.near).toBe(false);
      g.run(0.2);
      g.run(-0.2);
      expect(g.delivered()).toBe(0);
      drive(1, g.main.length * 2);
      expect(g.delivered()).toBe(1);
    }
  });

  it('can be delivered between two stations side by side on a line', () => {
    const base = shortLine(3, 2, 4);
    const both = { ...base, structures: [...stationsOf(base), station('t', ['l-5', 'l-6'], 'S')] };
    const made = visit(both);
    if (!made) throw new Error('no visitor');
    const { g, way, drive } = made;
    drive(way, g.room(way));
    const back = way === 1 ? -1 : 1;
    drive(back, g.room(back));
    expect(g.delivered()).toBe(1);
  });
});

describe('the goods that building opens', () => {
  const loads = ['milk', 'timber', 'sacks'] as const;

  it('are offered to every station, never to or from the yard', () => {
    const opened = facts({ loads, stations: [at('a', 2, 'Mill Street'), at('b', 20, 'Oak Hill'), at('yard', 30, 'Goods Yard')], drawnStations: 3 });
    const possible = possibleWishes({ ...opened, beside: 'a' });
    expect(possible.filter((w) => w.toId === 'b').map((w) => w.load)).toEqual(['people', 'crates', 'milk', 'timber', 'sacks']);
    expect(possible.filter((w) => w.toId === 'yard').map((w) => w.load)).toEqual(['crates']);
    expect(possibleWishes({ ...opened, beside: 'yard' }).every((w) => w.load === 'crates')).toBe(true);
  });

  it('take turns on every other wish, and none opened behaves as before', () => {
    const load = (count: number, opened?: readonly ('milk' | 'timber' | 'sacks')[]) => {
      const plan = nextWish(facts({ count, loads: opened }));
      return plan.type === 'wish' ? plan.load : 'none';
    };
    expect([0, 1, 2, 3, 5, 7, 9].map((n) => load(n, loads))).toEqual(['people', 'crates', 'people', 'milk', 'timber', 'sacks', 'crates']);
    expect([0, 1, 2, 3].map((n) => load(n))).toEqual(['people', 'crates', 'people', 'crates']);
  });

  it('are named in at most twelve words, long station names falling back to the flag', () => {
    const plan = nextWish(facts({ count: 3, loads, stations: [at('a', 2, 'The Old Mill Street'), at('b', 20, 'Far Away Oak Hill')] })) as Wish;
    expect(waitingText(plan)).toBe('Take 3 churns from the flag to the next flag!');
    expect(carryingText({ ...plan, toName: 'Oak Hill' })).toBe('Take 3 churns to Oak Hill!');
    for (const text of [waitingText({ ...plan, fresh: 'crossing' }), waitingText(plan), carryingText(plan)]) {
      expect(text.split(' ').length).toBeLessThanOrEqual(MAX_WISH_WORDS);
    }
  });
});
