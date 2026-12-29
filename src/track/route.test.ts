import { describe, expect, it } from 'vitest';
import { stepTrain } from '../drive/driveStep';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from '../drive/throttle';
import { BUFFER_STOP_STAND_OFF, LEVEL_HEIGHT } from './constants';
import { advanceAlong } from './motion';
import { buildLoopPath } from './path';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart, runLength, spansOnRoute, trainClearOfBranches, type RouteStart } from './route';
import { gradeLine, gradeOval, junction, makeLayout, must, openLine, oval, passingLoop, twoLoops, ySiding, yJunctionLayout } from './testLayouts';
import { defaultSettings, toggleTurnout, type TurnoutSettings } from './turnouts';
import { sampleLayout } from '../layouts/sample';
import { portsOf } from './pieces';
import type { Layout, TrackPiece } from './types';
import { trainSpan, WAGON_COUNT, wagonPoses } from './wagons';

const ENGINE = 1;

/** A train on a route: the engine's distance, its settings and a way to move it, as the frame loop does. */
function drive(layout: Layout, initial?: TurnoutSettings, count = WAGON_COUNT, options: { start?: RouteStart; margin?: number } = {}) {
  let settings = initial ?? defaultSettings(layout);
  const route = must(createRoute(layout, settings, options));
  let distance = 0;
  const span = () => trainSpan(distance, ENGINE, count, [], []);
  const move = (step: number): number => {
    const reach = span();
    const out = route.advance(distance, step, settings, distance - reach.rear, reach.front - distance);
    distance = out.distance;
    return out.moved;
  };
  move(0);
  const train = {
    route,
    span,
    move,
    get distance() {
      return distance;
    },
    get settings() {
      return settings;
    },
    flip(id: string) {
      settings = toggleTurnout(settings, id);
    },
    /** Moves in `step`s until `done` holds; fails after `limit` moves. */
    until(done: () => boolean, step = 0.05, limit = 4000) {
      for (let i = 0; i < limit; i += 1) {
        if (done()) return;
        move(step);
      }
      throw new Error('never got there');
    },
    onPiece: () => route.pieceAt(distance),
    /** The ids of the pieces the engine's centre stands on, in order, until `done`. */
    trail(done: () => boolean, step = 0.05): string[] {
      const seen: string[] = [];
      train.until(() => {
        const id = route.pieceAt(distance);
        if (seen[seen.length - 1] !== id) seen.push(id);
        return done();
      }, step);
      return seen;
    },
  };
  return train;
}

const junctionLayout = makeLayout(junction(), 5, 4);
const passing = makeLayout(passingLoop(0, 0, 2), 4, 6);

describe('the route on a single loop', () => {
  it('runs the same as buildLoopPath, position for position', () => {
    const layout = makeLayout(oval(0, 0, 3), 5, 2);
    const loop = must(buildLoopPath(layout));
    const train = drive(layout);
    let along = 0;
    for (let i = 0; i < 200; i += 1) {
      along += train.move((loop.length / 200) * 1.01 > 0.4 ? 0.4 : (loop.length / 200) * 1.01);
      const want = loop.poseAt(along);
      const got = train.route.poseAt(train.distance);
      expect(got.point.x).toBeCloseTo(want.point.x, 9);
      expect(got.point.z).toBeCloseTo(want.point.z, 9);
      expect(got.heading).toBeCloseTo(want.heading, 9);
    }
  });

  it('puts the engine where buildLoopPath starts and the wagons behind it', () => {
    const layout = makeLayout(oval(0, 0, 3), 5, 2);
    const loop = must(buildLoopPath(layout));
    const train = drive(layout);
    const want = loop.poseAt(0);
    const got = train.route.poseAt(train.distance);
    expect(got.point.x).toBeCloseTo(want.point.x, 9);
    expect(got.point.z).toBeCloseTo(want.point.z, 9);
    const wagons = wagonPoses(train.route, train.distance - ENGINE / 2);
    const wanted = wagonPoses(loop, -ENGINE / 2);
    wagons.forEach((wagon, k) => {
      expect(wagon.position.x).toBeCloseTo(must(wanted[k]).position.x, 9);
      expect(wagon.position.z).toBeCloseTo(must(wanted[k]).position.z, 9);
    });
  });

  it('has no route on an empty table', () => {
    expect(createRoute(makeLayout([], 3, 3), {})).toBeNull();
  });
});

describe('a facing turnout', () => {
  it('takes the through route by default', () => {
    const train = drive(junctionLayout);
    const trail = train.trail(() => train.onPiece() === 'o-bottom-2');
    expect(trail).toContain('j-t');
    expect(trail).not.toContain('j-s-1');
  });

  it('takes the diverging branch once toggled', () => {
    const train = drive(junctionLayout, toggleTurnout(defaultSettings(junctionLayout), 'j-t'));
    const trail = train.trail(() => train.onPiece() === 'j-s-1');
    expect(trail).toContain('j-t');
    expect(trail).not.toContain('o-bottom-2');
  });

  it('follows a flip made just before the engine arrives, and flips back', () => {
    const train = drive(junctionLayout);
    train.until(() => train.onPiece() === 'o-sw');
    train.flip('j-t');
    expect(train.trail(() => train.onPiece() === 'j-s-1')).toContain('j-t');

    const second = drive(junctionLayout);
    second.until(() => second.onPiece() === 'o-sw');
    second.flip('j-t');
    second.move(0.05);
    second.flip('j-t');
    expect(second.trail(() => second.onPiece() === 'o-bottom-2')).toContain('j-t');
  });

  it('leaves the train where it is when a turnout it already entered is flipped', () => {
    const train = drive(junctionLayout);
    train.until(() => train.onPiece() === 'j-t');
    const before = train.route.poseAt(train.distance);
    train.flip('j-t');
    train.move(0.2);
    train.move(-0.2);
    const after = train.route.poseAt(train.distance);
    expect(after.point.x).toBeCloseTo(before.point.x, 9);
    expect(after.point.z).toBeCloseTo(before.point.z, 9);
    expect(train.trail(() => train.onPiece() === 'o-bottom-2')).not.toContain('j-s-1');
  });

  it('keeps every wagon on the diverging leg behind the engine', () => {
    const train = drive(junctionLayout, { 'j-t': 'diverging' });
    train.until(() => train.onPiece() === 'j-s-1');
    train.move(0.4);
    const reach = train.span();
    const wagons = wagonPoses(train.route, reach.rear + 0.3, 1);
    expect(wagons).toHaveLength(1);
    const owned = train.route.occupiedPieceIds(reach.rear, reach.front);
    expect(owned).not.toContain('o-bottom-2');
    for (let d = reach.rear; d <= reach.front; d += 0.05) {
      expect(['o-nw', 'o-sw', 'o-bottom-1', 'j-t', 'j-s-1', 'j-s-2']).toContain(train.route.pieceAt(d));
    }
  });
});

describe('a trailing move', () => {
  // `traceLoops` runs the passing loop down its west side, so the south turnout `pl-t-s` is met at its toe and the north one `pl-t-n` from its through or branch leg.
  it('passes through to the toe from the through leg under both settings', () => {
    for (const setting of ['through', 'diverging'] as const) {
      const train = drive(passing, { ...defaultSettings(passing), 'pl-t-n': setting });
      const trail = train.trail(() => train.onPiece() === 'pl-ne');
      expect(trail).toContain('pl-e-2');
      expect(trail[trail.indexOf('pl-t-n') + 1]).toBe('pl-ne');
    }
  });

  it('passes through to the toe from the branch leg under both settings', () => {
    for (const setting of ['through', 'diverging'] as const) {
      const train = drive(passing, { 'pl-t-s': 'diverging', 'pl-t-n': setting });
      const trail = train.trail(() => train.onPiece() === 'pl-ne');
      expect(trail).toContain('pl-p-se');
      expect(trail).toContain('pl-p-ne');
      expect(trail.indexOf('pl-t-n')).toBe(trail.indexOf('pl-p-ne') + 1);
      expect(trail[trail.indexOf('pl-t-n') + 1]).toBe('pl-ne');
      expect(trail).not.toContain('pl-e-2');
    }
  });
});

describe('running backwards', () => {
  it('retraces the way it came, position for position', () => {
    const train = drive(junctionLayout, { 'j-t': 'diverging' });
    const start = train.route.poseAt(train.distance);
    let steps = 0;
    train.until(() => {
      steps += 1;
      return train.onPiece() === 'j-s-1';
    });
    for (let i = 0; i < steps - 1; i += 1) train.move(-0.05);
    const back = train.route.poseAt(train.distance);
    expect(back.point.x).toBeCloseTo(start.point.x, 6);
    expect(back.point.z).toBeCloseTo(start.point.z, 6);
  });

  it('takes the setting when its last wagon backs into a turnout by the toe', () => {
    const run = (setting: 'through' | 'diverging') => {
      const train = drive(passing, defaultSettings(passing));
      const rearPiece = () => train.route.pieceAt(train.span().rear);
      train.until(() => rearPiece() === 'pl-ne', 0.05);
      if (setting === 'diverging') train.flip('pl-t-n');
      train.until(() => rearPiece() === 'pl-e-2' || rearPiece() === 'pl-p-ne', -0.05);
      return rearPiece();
    };
    expect(run('through')).toBe('pl-e-2');
    expect(run('diverging')).toBe('pl-p-ne');
  });
});

describe('the end of the rails', () => {
  it('stops the leading end at a dead end', () => {
    const train = drive(junctionLayout, { 'j-t': 'diverging' });
    train.until(() => train.onPiece() === 'j-s-2');
    let moved = 1;
    for (let i = 0; i < 200 && moved !== 0; i += 1) moved = train.move(0.05);
    expect(moved).toBe(0);
    expect(train.span().front).toBeCloseTo(train.route.length, 9);
    expect(train.move(0.25)).toBe(0);
    // And it can back out again.
    expect(train.move(-0.25)).toBeCloseTo(-0.25, 9);
  });

  it('keeps the wagons on the rails with their rear past the window start, without wrapping', () => {
    const train = drive(junctionLayout, { 'j-t': 'diverging' });
    train.until(() => train.onPiece() === 'j-s-2');
    for (let i = 0; i < 40; i += 1) train.move(0.05);
    const reach = train.span();
    const wagons = wagonPoses(train.route, train.distance - ENGINE / 2, WAGON_COUNT, []);
    const nose = train.route.poseAt(reach.front).point;
    for (const wagon of wagons) expect(Math.hypot(wagon.position.x - nose.x, wagon.position.z - nose.z)).toBeLessThan(3);
  });
});

describe('occupancy', () => {
  it('covers the engine and every wagon, and touching counts', () => {
    const train = drive(junctionLayout);
    train.until(() => train.onPiece() === 'o-bottom-2');
    const reach = train.span();
    const owned = train.route.occupiedPieceIds(reach.rear, reach.front);
    expect(owned).toContain('o-bottom-2');
    expect(owned).toContain('j-t');
    for (const id of owned) expect(train.route.segments.some((s) => s.piece.id === id)).toBe(true);
    const seg = must(train.route.segments.find((s) => s.piece.id === 'o-bottom-2'));
    expect(train.route.occupiedPieceIds(seg.start + seg.length, seg.start + seg.length)).toContain('o-bottom-2');
    expect(train.route.occupiedPieceIds(seg.start + seg.length + 1e-6, seg.start + seg.length + 1e-6)).not.toContain('o-bottom-2');
  });

  it('does not count a turnout the train has not reached', () => {
    const train = drive(junctionLayout);
    const reach = train.span();
    expect(train.route.occupiedPieceIds(reach.rear, reach.front)).not.toContain('j-t');
  });
});

describe('the step', () => {
  it('never wraps and moves by what advanceAlong gave', () => {
    const train = drive(makeLayout(oval(0, 0, 3), 5, 2));
    let total = 0;
    for (let i = 0; i < 100; i += 1) total += train.move(advanceAlong(0, 2, 0.25));
    expect(total).toBeCloseTo(50, 6);
  });
});

describe('trainClearOfBranches', () => {
  it('holds on the through route and fails once any of the train is on the diverging leg', () => {
    const through = drive(junctionLayout);
    through.until(() => through.onPiece() === 'o-bottom-2');
    const plain = through.span();
    expect(trainClearOfBranches(through.route, plain.rear, plain.front)).toBe(true);

    const branch = drive(junctionLayout, { 'j-t': 'diverging' });
    branch.until(() => branch.onPiece() === 'j-s-1');
    const off = branch.span();
    expect(trainClearOfBranches(branch.route, off.rear, off.front)).toBe(false);
    // Only the engine past the toe: the wagons still behind on the loop do not make the train clear.
    const leaving = drive(junctionLayout, { 'j-t': 'diverging' });
    leaving.until(() => leaving.route.segmentAt(leaving.distance).route === 'diverging');
    const half = leaving.span();
    expect(trainClearOfBranches(leaving.route, half.rear, half.front)).toBe(false);
  });

  it('holds on the passing loop on the through route', () => {
    const train = drive(passing);
    train.until(() => train.onPiece() === 'pl-e-3');
    const reach = train.span();
    expect(trainClearOfBranches(train.route, reach.rear, reach.front)).toBe(true);
  });
});

describe('an explicit start and the lookahead', () => {
  const west: RouteStart = { pieceId: 'l-0', entry: 'W' };

  it('starts where it is told, and not at all without a start or track', () => {
    expect(routeStart(makeLayout([], 3, 3))).toBeNull();
    expect(createRoute(makeLayout([], 3, 3), {})).toBeNull();
    expect(createRoute(openLine(), {}, { start: { pieceId: 'nope', entry: 'W' } })).toBeNull();
    expect(createRoute(openLine(), {}, { start: { pieceId: 'l-0', entry: 'N' } })).toBeNull();
    expect(must(routeStart(makeLayout(oval(0, 0, 3), 5, 2)))).toMatchObject({ entry: expect.any(String) });
  });

  it('drives an open line to its dead end at the last piece', () => {
    const train = drive(openLine(), {}, WAGON_COUNT, { start: west });
    train.until(() => train.onPiece() === 'l-9');
    let moved = 1;
    for (let i = 0; i < 400 && moved !== 0; i += 1) moved = train.move(0.05);
    expect(moved).toBe(0);
    expect(train.span().front).toBeCloseTo(train.route.length, 9);
    expect(train.onPiece()).toBe('l-9');
  });

  it('stops at the dead end exactly where it did with the default margin', () => {
    const stopsAt = (margin?: number): number => {
      const train = drive(junctionLayout, { 'j-t': 'diverging' }, WAGON_COUNT, margin === undefined ? {} : { margin });
      train.until(() => train.onPiece() === 'j-s-2');
      let moved = 1;
      for (let i = 0; i < 400 && moved !== 0; i += 1) moved = train.move(0.05);
      return train.route.length - train.span().front;
    };
    expect(stopsAt(ROUTE_LOOKAHEAD)).toBeCloseTo(stopsAt(), 9);
    expect(stopsAt(ROUTE_LOOKAHEAD)).toBeCloseTo(0, 9);
  });
});

describe('spansOnRoute', () => {
  const west: RouteStart = { pieceId: 'l-0', entry: 'W' };
  const platform = ['l-3', 'l-4', 'l-5', 'l-6'];
  const startOf = (train: ReturnType<typeof drive>, id: string): number =>
    must(train.route.segments.find((seg) => seg.piece.id === id)).start;

  it('finds the whole platform as one span of length 4 once the train is beside it', () => {
    const train = drive(openLine(), {}, 2, { start: west });
    train.until(() => train.onPiece() === 'l-5');
    const spans = spansOnRoute(train.route, platform);
    expect(spans).toHaveLength(1);
    expect(spans[0]?.length).toBeCloseTo(4, 9);
    expect(spans[0]?.start).toBeCloseTo(startOf(train, 'l-3'), 9);
  });

  it('adds on the pieces it cannot see yet when only part of the run is in the window', () => {
    const train = drive(openLine(), {}, 2, { start: west });
    train.until(() => train.onPiece() === 'l-2');
    expect(train.route.segments.some((seg) => seg.piece.id === 'l-6')).toBe(false);
    const spans = spansOnRoute(train.route, platform);
    expect(spans).toHaveLength(1);
    expect(spans[0]?.length).toBeCloseTo(4, 9);
    expect(spans[0]?.start).toBeCloseTo(startOf(train, 'l-3'), 9);
    expect(spans[0]?.end).toBeCloseTo(startOf(train, 'l-3') + 4, 9);
  });

  it('extrapolates behind the window as well, once the train has passed the platform', () => {
    const train = drive(openLine(), {}, 2, { start: west });
    train.until(() => train.onPiece() === 'l-8');
    expect(train.route.segments.some((seg) => seg.piece.id === 'l-3')).toBe(false);
    const spans = spansOnRoute(train.route, platform);
    expect(spans).toHaveLength(1);
    expect(spans[0]?.length).toBeCloseTo(4, 9);
    expect(spans[0]?.end).toBeCloseTo(startOf(train, 'l-6') + 1, 9);
  });

  it('is empty when the run is out of view', () => {
    const train = drive(openLine(), {}, 2, { start: west });
    expect(spansOnRoute(train.route, platform)).toEqual([]);
    expect(spansOnRoute(train.route, ['nope'])).toEqual([]);
    expect(spansOnRoute(train.route, [])).toEqual([]);
  });

  it('puts the crossing in view 7 short of it only with the lookahead margin', () => {
    const near = (margin?: number): number => {
      const train = drive(openLine(), {}, 0, { start: west, ...(margin === undefined ? {} : { margin }) });
      // The front is 7 short of the start of l-8 (distance 8 in this line, as the window starts at l-0).
      train.until(() => train.span().front >= 1 - 1e-9);
      return spansOnRoute(train.route, ['l-8']).length;
    };
    expect(near(ROUTE_LOOKAHEAD)).toBe(1);
    expect(near()).toBe(0);
  });

  it('returns every sighting of a run seen twice on a small loop, and leaves a diverging leg out', () => {
    const loop = makeLayout(oval(0, 0, 1), 4, 2);
    const train = drive(loop, {}, 0, { margin: 12 });
    expect(spansOnRoute(train.route, ['o-top-1']).length).toBeGreaterThanOrEqual(2);
    const branch = drive(junctionLayout, { 'j-t': 'diverging' });
    branch.until(() => branch.onPiece() === 'j-s-1');
    expect(spansOnRoute(branch.route, ['j-t'])).toEqual([]);
  });
});

describe('where the train starts on any network', () => {
  const sampleStart = (layout: Layout): RouteStart => {
    const piece = must(layout.pieces.find((p) => p.id === must(buildLoopPath(layout)).pieceIds[0]));
    return { pieceId: piece.id, entry: portsOf(piece)[0] };
  };

  it('keeps the loop rule on a layout with a loop', () => {
    expect(routeStart(sampleLayout)).toEqual(sampleStart(sampleLayout));
    const passing = makeLayout(passingLoop(), 4, 6);
    expect(routeStart(passing)).toEqual(sampleStart(passing));
    const two = makeLayout(twoLoops(), 10, 5);
    expect(routeStart(two)).toEqual(sampleStart(two));
    expect(must(routeStart(two)).pieceId.startsWith('a-')).toBe(true);
  });

  it('starts an open line at its station, facing the longer way', () => {
    expect(routeStart(openLine())).toEqual({ pieceId: 'l-3', entry: 'W' });
  });

  it('starts the Y on its stem, facing the junction', () => {
    expect(routeStart(yJunctionLayout())).toEqual({ pieceId: 'y-s-0', entry: 'W' });
  });

  it('seeds a station-less open line at its first piece, facing the longer way', () => {
    const line = makeLayout(
      [3, 4, 5, 6, 7].map((col): TrackPiece => ({ id: `s-${col}`, kind: 'straight', col, row: 1, rotation: 0 })).reverse(),
      10,
      3,
    );
    expect(routeStart(line)).toEqual({ pieceId: 's-7', entry: 'E' });
    const first = makeLayout([3, 4, 5, 6, 7].map((col): TrackPiece => ({ id: `s-${col}`, kind: 'straight', col, row: 1, rotation: 0 })), 10, 3);
    expect(routeStart(first)).toEqual({ pieceId: 's-3', entry: 'W' });
  });

  it('gives a legal start when the first piece is a turnout', () => {
    const layout = makeLayout(
      [{ id: 't', kind: 'turnout-right', col: 1, row: 1, rotation: 0 }, ...[2, 3].map((col): TrackPiece => ({ id: `s-${col}`, kind: 'straight', col, row: 1, rotation: 0 }))],
      5,
      3,
    );
    const start = must(routeStart(layout));
    expect(start.pieceId).toBe('t');
    expect(createRoute(layout, defaultSettings(layout), { start })).not.toBeNull();
  });

  it('skips an unreadable first piece and never throws on half-built input', () => {
    const layout = makeLayout([{ id: 'odd', kind: 'loop' as never, col: 0, row: 0, rotation: 9 as never }, { id: 's', kind: 'straight', col: 1, row: 1, rotation: 0 }], 4, 3);
    expect(must(routeStart(layout)).pieceId).toBe('s');
    expect(routeStart(makeLayout([{ id: 'odd', kind: 'loop' as never, col: 0, row: 0, rotation: 9 as never }]))).toBeNull();
    expect(() => routeStart({ pieces: 'x' } as never)).not.toThrow();
  });
});

describe('placeTrain', () => {
  it('puts the whole train on the rails of the Y', () => {
    const layout = yJunctionLayout();
    const settings = defaultSettings(layout);
    const route = must(createRoute(layout, settings, { start: must(routeStart(layout)), margin: ROUTE_LOOKAHEAD }));
    const d = placeTrain(route, settings, 3, 0.6);
    expect(d - 3).toBeGreaterThanOrEqual(-1e-9);
    expect(d + 0.6).toBeLessThanOrEqual(route.length + 1e-9);
  });

  it('does not roll on a loop', () => {
    const layout = makeLayout(oval(0, 0, 3), 5, 2);
    const settings = defaultSettings(layout);
    const make = () => must(createRoute(layout, settings, { start: must(routeStart(layout)), margin: ROUTE_LOOKAHEAD }));
    expect(placeTrain(make(), settings, 3, 0.6)).toBe(make().advance(0, 0, settings, 3, 0.6).distance);
  });

  it('rolls a train forward on a line shorter than it is, front at the end', () => {
    const layout = makeLayout([0, 1].map((col): TrackPiece => ({ id: `s-${col}`, kind: 'straight', col, row: 0, rotation: 0 })), 4, 2);
    const settings = defaultSettings(layout);
    const route = must(createRoute(layout, settings, { start: must(routeStart(layout)), margin: ROUTE_LOOKAHEAD }));
    const d = placeTrain(route, settings, 3, 0.6);
    expect(d + 0.6).toBeCloseTo(route.length, 9);
  });
});

describe('reversing out of a dead end', () => {
  const siding = ySiding();
  const diverging = toggleTurnout(defaultSettings(siding), 'ys-t');
  const options = { start: { pieceId: 'ys-1', entry: 'W' } as RouteStart, margin: ROUTE_LOOKAHEAD };

  it('knows when its rails end ahead and behind', () => {
    const train = drive(siding, undefined, 0, { start: { pieceId: 'ys-0', entry: 'W' }, margin: ROUTE_LOOKAHEAD });
    train.move(0);
    expect(train.route.endsBehind).toBe(true);
    // The line is 12 long and the window reaches ROUTE_LOOKAHEAD, so the far end is in view from the start.
    expect(train.route.endsAhead).toBe(true);
    train.until(() => train.onPiece() === 'ys-10');
    expect(train.route.endsAhead).toBe(true);
    expect(train.route.endsBehind).toBe(true);
  });

  it('runs into the siding when the points are set to it, and on when they are not', () => {
    const into = drive(siding, diverging, 0, options);
    const seen: string[] = [];
    let moved = 1;
    while (moved > 0.05 - 1e-9) {
      moved = into.move(0.05);
      const id = into.onPiece();
      if (seen[seen.length - 1] !== id) seen.push(id);
    }
    expect(seen).toEqual(['ys-1', 'ys-2', 'ys-3', 'ys-t', 'ys-s-1', 'ys-s-2', 'ys-s-3']);
    const past = drive(siding, undefined, 0, options);
    expect(past.trail(() => past.onPiece() === 'ys-11')).toContain('ys-t');
  });

  for (const name of ['diverging', 'through'] as const) {
    it(`backs the rear out of the siding over the points, still on the diverging leg,, and on west, with the points left ${name}`, () => {
      const train = drive(siding, diverging, 2, options);
      // Run in until the rails stop the leading end.
      while (train.move(0.05) > 0.05 - 1e-9);
      expect(train.onPiece()).toBe('ys-s-3');
      expect(train.route.endsAhead).toBe(true);
      expect(trainClearOfBranches(train.route, train.span().rear, train.span().front)).toBe(true);
      expect(train.route.pieceAt(train.span().rear)).toBe('ys-s-1');
      if (name === 'through') train.flip('ys-t');
      let sawPoints = false;
      let moved = -1;
      for (let i = 0; i < 4000 && moved < 0; i += 1) {
        moved = train.move(-0.05);
        const rearPiece = train.route.segmentAt(train.span().rear);
        if (rearPiece.piece.id === 'ys-t') {
          sawPoints = true;
          expect(rearPiece.route).toBe('diverging');
          expect(rearPiece.entry).toBe('W');
          expect(rearPiece.exit).toBe('S');
        }
        if (moved > -0.05 + 1e-9) break;
        moved = -1;
      }
      expect(sawPoints).toBe(true);
      expect(train.route.endsBehind).toBe(true);
      expect(train.route.pieceAt(train.span().rear)).toBe('ys-0');
    });
  }

  it('enters the points by the toe backwards and follows the setting', () => {
    for (const [setting, wanted] of [[diverging, 'ys-s-1'], [defaultSettings(siding), 'ys-5']] as const) {
      const train = drive(siding, setting, 0, { start: { pieceId: 'ys-2', entry: 'E' }, margin: ROUTE_LOOKAHEAD });
      train.until(() => train.route.segmentAt(train.span().rear).piece.id === wanted, -0.05);
      expect(train.route.segments.some((seg) => seg.piece.id === 'ys-t')).toBe(true);
    }
  });

  it('moves backwards away from a dead end at once', () => {
    const train = drive(siding, undefined, 0, { start: { pieceId: 'ys-0', entry: 'W' }, margin: ROUTE_LOOKAHEAD });
    while (train.move(0.05) > 0.05 - 1e-9);
    const asked = -0.2;
    expect(train.move(asked)).toBeCloseTo(asked, 12);
  });
});

describe('height and grade along the route', () => {
  const layout = gradeLine();
  /** A route whose window has been walked out 30 ahead of the start. */
  const opened = (start: RouteStart, on: Layout = layout) => {
    const made = defaultSettings(on);
    const route = must(createRoute(on, made, { start, margin: 30 }));
    route.advance(0, 0, made, 0, 30);
    return route;
  };
  const east = () => opened({ pieceId: 'gl-0', entry: 'W' });
  const west = () => opened({ pieceId: 'gl-26', entry: 'E' });
  const slope = LEVEL_HEIGHT;

  it('reads the sign of the grade for a train heading east', () => {
    const route = east();
    expect(route.gradeAt(12.5)).toBeCloseTo(slope, 12);
    expect(route.gradeAt(20.5)).toBeCloseTo(-slope, 12);
    expect(route.gradeAt(3.5)).toBe(0);
  });

  it('flips the signs for a train heading west', () => {
    const route = west();
    expect(route.gradeAt(26 - 12 - 0.5)).toBeCloseTo(-slope, 12);
    expect(route.gradeAt(26 - 20 - 0.5)).toBeCloseTo(slope, 12);
  });

  it('gives the pose a height and a tilt that follow the slope', () => {
    const route = east();
    expect(route.poseAt(10).y).toBeCloseTo(0, 12);
    expect(route.poseAt(18).y).toBeCloseTo(8 * slope, 12);
    expect(route.poseAt(26).y).toBeCloseTo(0, 12);
    expect(route.poseAt(14.5).y).toBeCloseTo(4.5 * slope, 12);
    expect(route.poseAt(12.5).pitch).toBeCloseTo(Math.atan(slope), 12);
    expect(route.poseAt(20.5).pitch).toBeCloseTo(-Math.atan(slope), 12);
    expect(route.poseAt(3.5).pitch).toBe(0);
    const back = west();
    expect(back.poseAt(26 - 17).y).toBeCloseTo(8 * slope, 12);
    expect(back.poseAt(26 - 12.5).pitch).toBeCloseTo(-Math.atan(slope), 12);
  });

  it('gives the travel-order sign on a piece run from its second port, and never returns -0', () => {
    const oval6 = gradeOval();
    const route = opened(must(routeStart(oval6)), oval6);
    const tops = route.segments.filter((seg) => seg.piece.id.startsWith('o-top'));
    expect(tops.length).toBeGreaterThan(0);
    expect(tops.some((seg) => seg.reversed)).toBe(true);
    for (const seg of tops) {
      const expected = (seg.reversed ? -1 : 1) * (seg.piece.rise ?? 0) * slope;
      expect(route.gradeAt(seg.start + seg.length / 2)).toBeCloseTo(expected, 12);
      expect(Object.is(route.gradeAt(seg.start + seg.length / 2), -0)).toBe(false);
    }
    for (const d of [0, 3, 7.5]) expect(Object.is(route.poseAt(d).pitch, -0)).toBe(false);
  });
});

describe('runLength', () => {
  const line = (): TrackPiece[] => Array.from({ length: 6 }, (_, i) => ({ id: `l-${i}`, kind: 'straight' as const, col: 1 + i, row: 1, rotation: 0 as const }));
  const spur = (): TrackPiece[] => Array.from({ length: 4 }, (_, i) => ({ id: `s-${i}`, kind: 'straight' as const, col: 3, row: 2 + i, rotation: 1 as const }));

  it('is a loop once round, from any piece of it', () => {
    const loop = makeLayout(oval(1, 1, 4), 12, 6);
    const expected = 8 * 1 + 4 * (Math.PI / 4);
    expect(runLength(loop, must(routeStart(loop)))).toBeCloseTo(expected, 9);
    expect(runLength(loop, { pieceId: 'o-top-3', entry: 'W' })).toBeCloseTo(expected, 9);
  });

  it('is the whole line, the start piece counted once, from either end or the middle', () => {
    const layout = makeLayout(line(), 12, 6);
    for (const pieceId of ['l-0', 'l-3', 'l-5']) expect(runLength(layout, { pieceId, entry: 'W' })).toBeCloseTo(6, 9);
  });

  it('ends at a side-on join', () => {
    const layout = makeLayout([...line(), ...spur()], 12, 8);
    expect(runLength(layout, { pieceId: 's-1', entry: 'S' })).toBeCloseTo(4, 9);
    expect(runLength(layout, { pieceId: 'gone', entry: 'S' })).toBe(0);
  });

  it('stops the train short of a side-on join instead of jumping into the piece', () => {
    const layout = makeLayout([...line(), ...spur()], 12, 8);
    const settings = defaultSettings(layout);
    // Northward, from the far end of the spur towards the side of the line.
    const route = must(createRoute(layout, settings, { start: { pieceId: 's-3', entry: 'S' }, margin: 16 }));
    let distance = placeTrain(route, settings, 0.3, 0.3);
    let throttle = applyAction(applyAction(createThrottle(), 'notch-up'), 'notch-up');
    for (let i = 0; i < 1200; i += 1) {
      const ran = stepTrain({ throttle, route, distance, dt: 1 / 60, config: DEFAULT_THROTTLE_CONFIG, settings, behind: 0.3, ahead: 0.3 });
      ({ throttle, distance } = ran);
    }
    expect(route.pieceAt(distance + 0.3)).toBe('s-0');
    expect(distance + 0.3).toBeCloseTo(route.length - BUFFER_STOP_STAND_OFF, 6);
    expect(route.occupiedPieceIds(0, route.length).some((id) => id.startsWith('l-'))).toBe(false);
  });
});
