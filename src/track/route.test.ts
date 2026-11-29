import { describe, expect, it } from 'vitest';
import { advanceAlong } from './motion';
import { buildLoopPath } from './path';
import { createRoute, loopDistanceAt, trainOnLoop } from './route';
import { junction, makeLayout, must, oval, passingLoop } from './testLayouts';
import { defaultSettings, toggleTurnout, type TurnoutSettings } from './turnouts';
import type { Layout } from './types';
import { trainSpan, WAGON_COUNT, wagonPoses } from './wagons';

const ENGINE = 1;

/** A train on a route: the engine's distance, its settings and a way to move it, as the frame loop does. */
function drive(layout: Layout, initial?: TurnoutSettings, count = WAGON_COUNT) {
  let settings = initial ?? defaultSettings(layout);
  const route = must(createRoute(layout, settings));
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
      const mapped = loopDistanceAt(train.route, loop, train.distance) as number;
      const gap = Math.abs((((mapped - along) % loop.length) + loop.length) % loop.length);
      expect(Math.min(gap, loop.length - gap)).toBeLessThan(1e-9);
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

  it('has no route when there is no loop', () => {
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

describe('the whole train on the main loop', () => {
  it('holds on the through route and fails once any of the train is on the branch', () => {
    const loop = must(buildLoopPath(junctionLayout));
    const through = drive(junctionLayout);
    through.until(() => through.onPiece() === 'o-bottom-2');
    const plain = through.span();
    expect(trainOnLoop(through.route, loop, plain.rear, plain.front)).toBe(true);

    const branch = drive(junctionLayout, { 'j-t': 'diverging' });
    branch.until(() => branch.onPiece() === 'j-s-1');
    const off = branch.span();
    expect(loopDistanceAt(branch.route, loop, branch.distance)).toBeNull();
    expect(trainOnLoop(branch.route, loop, off.rear, off.front)).toBe(false);
    // Only the engine past the toe: the wagons still behind on the loop do not make the train count.
    const leaving = drive(junctionLayout, { 'j-t': 'diverging' });
    leaving.until(() => leaving.route.segmentAt(leaving.distance).route === 'diverging');
    const half = leaving.span();
    expect(trainOnLoop(leaving.route, loop, half.rear, half.front)).toBe(false);
  });
});
