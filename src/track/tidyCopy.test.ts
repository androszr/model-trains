import { describe, expect, it } from 'vitest';
import { kindStroke } from '../edit/kindStroke';
import { paintStroke } from '../edit/paint';
import { emptyLayout } from '../edit/empty';
import { stepSelfDrive, startSelfDrive } from '../drive/selfDrive';
import { stepTrain } from '../drive/driveStep';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from '../drive/throttle';
import type { Cell } from './geometry';
import { hashUnit } from './hash';
import { createRoute, placeTrain, routeStart } from './route';
import { bridgeEight, makeLayout, must, oval, passingLoop } from './testLayouts';
import { NO_TRACK_NOTE, tidyCopy } from './tidyCopy';
import { defaultSettings } from './turnouts';
import type { Layout, Station, TrackPiece } from './types';

const across = (row: number, from: number, to: number, prefix: string): TrackPiece[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ id: `${prefix}-${i}`, kind: 'straight' as const, col: from + i, row, rotation: 0 as const }));
const down = (col: number, from: number, to: number, prefix: string): TrackPiece[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ id: `${prefix}-${i}`, kind: 'straight' as const, col, row: from + i, rotation: 1 as const }));
const station = (id: string, pieces: readonly TrackPiece[]): Station => ({ id, kind: 'station', name: id, side: 'S', pieceIds: pieces.map((p) => p.id) });
const table = (pieces: TrackPiece[], structures?: Station[]): Layout => makeLayout(pieces, 20, 12, [], structures);
const ids = (layout: Layout): string[] => layout.pieces.map((p) => p.id);

/** Squares the self-driving train moves in `seconds`. */
function drive(layout: Layout, seconds: number): number {
  const copy = must(tidyCopy(layout)).layout;
  const settings = defaultSettings(copy);
  const route = must(createRoute(copy, settings, { start: must(routeStart(copy)), margin: 16 }));
  let distance = placeTrain(route, settings, 0.3, 0.3);
  let { state, actions } = startSelfDrive();
  let throttle = createThrottle();
  for (const action of actions) throttle = applyAction(throttle, action);
  let moved = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const ran = stepTrain({ throttle, route, distance, dt: 1 / 60, config: DEFAULT_THROTTLE_CONFIG, settings, behind: 0.3, ahead: 0.3 });
    ({ throttle, distance } = ran);
    moved += Math.abs(ran.moved);
    ({ state, actions } = stepSelfDrive(state, { dt: 1 / 60, throttle }));
    for (const action of actions) throttle = applyAction(throttle, action);
  }
  return moved;
}

describe('tidyCopy', () => {
  it('prefers the piece with two stations to a longer one with none', () => {
    const small = across(1, 1, 6, 'a');
    const copy = must(tidyCopy(table([...across(5, 1, 15, 'b'), ...small], [station('one', small.slice(0, 3)), station('two', small.slice(3))])));
    expect(ids(copy.layout)).toEqual(small.map((p) => p.id));
    expect(copy.layout.structures?.map((s) => s.id)).toEqual(['one', 'two']);
    expect(copy.leftOut).toEqual([]);
  });

  it('takes the longest of equal stations, and the first laid on a tie', () => {
    const short = across(1, 1, 4, 'a');
    const long = across(5, 1, 9, 'b');
    expect(ids(must(tidyCopy(table([...short, ...long]))).layout)).toEqual(long.map((p) => p.id));
    const first = across(8, 1, 4, 'c');
    expect(ids(must(tidyCopy(table([...first, ...short]))).layout)).toEqual(first.map((p) => p.id));
    expect(ids(must(tidyCopy(table([...short, ...first]))).layout)).toEqual(short.map((p) => p.id));
  });

  it('lists a station on a cut-off bit in leftOut', () => {
    const main = across(1, 1, 6, 'a');
    const cut = across(5, 1, 3, 'b');
    const copy = must(tidyCopy(table([...main, ...cut], [station('in', main.slice(0, 3)), station('out', cut)])));
    expect(copy.leftOut).toEqual(['out']);
    expect(copy.layout.structures?.map((s) => s.id)).toEqual(['in']);
  });

  it('keeps loose ends, and drives a line ending against the side of another', () => {
    const main = across(1, 1, 9, 'a');
    const side = down(4, 2, 6, 'b');
    const layout = table([...main, ...side]);
    const copy = must(tidyCopy(layout));
    expect(ids(copy.layout)).toEqual(main.map((p) => p.id));
    expect(copy.closed).toBe(false);
    expect(drive(layout, 12)).toBeGreaterThan(5);
  });

  it('keeps a side-on join inside one group, and a turnout branch with it', () => {
    const top = oval(1, 3, 8).map((p): TrackPiece => (p.id === 'o-top-3' ? { ...p, kind: 'turnout-left', rotation: 0 } : p));
    const branch: TrackPiece[] = [
      { id: 'up', kind: 'curve', col: 3, row: 2, rotation: 1 },
      { id: 'over', kind: 'straight', col: 4, row: 2, rotation: 0 },
      { id: 'back', kind: 'curve', col: 5, row: 2, rotation: 2 },
    ];
    const layout = table([...top, ...branch]);
    const copy = must(tidyCopy(layout));
    expect(copy.layout.pieces).toHaveLength(layout.pieces.length);
    expect(copy.closed).toBe(true);
    expect(drive(layout, 12)).toBeGreaterThan(5);
  });

  it('keeps both lines of a bridge figure eight and a passing loop, and drives them', () => {
    for (const layout of [bridgeEight(), makeLayout(passingLoop(1, 1, 3), 20, 12)]) {
      expect(must(tidyCopy(layout)).layout.pieces).toHaveLength(layout.pieces.length);
      expect(drive(layout, 12)).toBeGreaterThan(5);
    }
  });

  it('is null with no track, and says so in one short line', () => {
    expect(tidyCopy(table([]))).toBeNull();
    expect(NO_TRACK_NOTE.split(' ').length).toBeLessThanOrEqual(12);
  });

  it('never mutates and shares every other key', () => {
    const main = across(1, 1, 6, 'a');
    const layout = table([...main, ...across(5, 1, 3, 'b')], [station('in', main.slice(0, 3))]);
    const before = structuredClone(layout);
    const copy = must(tidyCopy(layout));
    expect(layout).toEqual(before);
    expect(copy.layout.board).toBe(layout.board);
    expect(copy.layout.scenery).toBe(layout.scenery);
  });

  it('drives a seeded scribble, leaving the drawing as it was', () => {
    let draws = 0;
    const pick = (n: number): number => Math.floor(hashUnit(`scribble:${(draws += 1)}`) * n);
    let layout = emptyLayout(table([]));
    for (let stroke = 0; stroke < 25; stroke += 1) {
      const cells: Cell[] = [{ col: pick(20), row: pick(12) }];
      for (let step = 0; step < 8; step += 1) {
        const at = must(cells[cells.length - 1]);
        const [dc, dr] = must([[1, 0], [-1, 0], [0, 1], [0, -1]][pick(4)]);
        const next = { col: at.col + must(dc), row: at.row + must(dr) };
        if (next.col >= 0 && next.row >= 0 && next.col < 20 && next.row < 12) cells.push(next);
      }
      layout = paintStroke(layout, kindStroke(layout, cells).cells, 'track').layout;
    }
    const before = structuredClone(layout);
    expect(drive(layout, 12)).toBeGreaterThan(0);
    expect(layout).toEqual(before);
  });
});
