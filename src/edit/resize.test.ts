import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { carParkSquares, deadEnds } from '../track/connectivity';
import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import { makeLayout, oval, WEST_RUN, westHill, westLoop } from '../track/testLayouts';
import type { Layout, RoadPiece, Station } from '../track/types';
import { validateLayout } from '../track/validate';
import { MAX_BOARD_SIZE, MIN_BOARD_SIZE } from './boardSize';
import { isWholeSwap } from './empty';
import { createHistory, pushEdit, redo, undo } from './history';
import { describeRemoval, isNoTrim, NO_TRIM, type Removed, resizeLayout, SIDES, sameStationSquares, sameTrim, stepTrim, type Trim, trimmedBoard } from './resize';

const NONE: Removed = { track: 0, trees: 0, buildings: 0, road: 0, stations: 0, hill: 0 };
const trim = (part: Partial<Trim>): Trim => ({ ...NO_TRIM, ...part });
const byId = (layout: Layout) => new Map(layout.pieces.map((piece) => [piece.id, piece]));

describe('trimmedBoard', () => {
  it('adds each side to its axis and returns a fresh object', () => {
    const board = { cols: 40, rows: 24 };
    const next = trimmedBoard(board, { north: 1, south: -2, east: 3, west: -4 });
    expect(next).toEqual({ cols: 39, rows: 23 });
    expect(next).not.toBe(board);
  });
});

describe('stepTrim', () => {
  const board = { cols: 40, rows: 24 };

  it('one step on one side gives a new trim with only that side changed', () => {
    const next = stepTrim(board, NO_TRIM, 'west', 1);
    expect(next).toEqual({ north: 0, south: 0, east: 0, west: 1 });
    expect(next).not.toBe(NO_TRIM);
    expect(NO_TRIM).toEqual({ north: 0, south: 0, east: 0, west: 0 });
  });

  it('a minus on a side at +1 goes back to zero', () => {
    const next = stepTrim(board, stepTrim(board, NO_TRIM, 'north', 1), 'north', -1);
    expect(isNoTrim(next)).toBe(true);
  });

  it('stops at the smallest table: every minus returns the same trim', () => {
    const start = trim({});
    for (const side of SIDES) expect(stepTrim(MIN_BOARD_SIZE, start, side, -1)).toBe(start);
  });

  it('stops at the largest table: every plus returns the same trim', () => {
    const start = trim({});
    for (const side of SIDES) expect(stepTrim(MAX_BOARD_SIZE, start, side, 1)).toBe(start);
  });

  it('lets a saved table larger than the range shrink towards it, but not grow', () => {
    const big = { cols: 100, rows: 60 };
    const narrower = stepTrim(big, NO_TRIM, 'east', -1);
    expect(narrower).toEqual(trim({ east: -1 }));
    expect(stepTrim(big, NO_TRIM, 'south', -1)).toEqual(trim({ south: -1 }));
    expect(stepTrim(big, NO_TRIM, 'east', 1)).toBe(NO_TRIM);
    expect(stepTrim(big, NO_TRIM, 'north', 1)).toBe(NO_TRIM);
  });

  it('lets a saved table smaller than the range grow towards it, but not shrink', () => {
    const small = { cols: 4, rows: 3 };
    expect(stepTrim(small, NO_TRIM, 'west', 1)).toEqual(trim({ west: 1 }));
    expect(stepTrim(small, NO_TRIM, 'north', 1)).toEqual(trim({ north: 1 }));
    expect(stepTrim(small, NO_TRIM, 'west', -1)).toBe(NO_TRIM);
    expect(stepTrim(small, NO_TRIM, 'south', -1)).toBe(NO_TRIM);
  });

  it('judges each axis on its own: a table too wide can still change its depth inside the range', () => {
    const wide = { cols: 100, rows: 24 };
    expect(stepTrim(wide, NO_TRIM, 'north', 1)).toEqual(trim({ north: 1 }));
    expect(stepTrim(wide, NO_TRIM, 'south', -1)).toEqual(trim({ south: -1 }));
  });

  it('never mutates its input', () => {
    const start = trim({ east: 2 });
    stepTrim(board, start, 'east', 1);
    expect(start).toEqual(trim({ east: 2 }));
  });

  it('sameTrim compares every side', () => {
    expect(sameTrim(trim({ south: 1 }), trim({ south: 1 }))).toBe(true);
    expect(sameTrim(trim({ south: 1 }), trim({ north: 1 }))).toBe(false);
  });
});

describe('resizeLayout', () => {
  it('a zero trim returns the very same layout and nothing removed', () => {
    const layout = makeLayout(oval(1, 1, 2), 8, 6);
    const result = resizeLayout(layout, NO_TRIM);
    expect(result.layout).toBe(layout);
    expect(result.removed).toEqual(NONE);
  });

  it('a west grow by 1 shifts every col by +1 and removes nothing', () => {
    const layout = makeLayout(oval(1, 1, 2), 8, 6);
    const { layout: next, removed } = resizeLayout(layout, trim({ west: 1 }));
    expect(next.board).toEqual({ cols: 9, rows: 6 });
    expect(removed).toEqual(NONE);
    expect(next.pieces.map((p) => p.id)).toEqual(layout.pieces.map((p) => p.id));
    layout.pieces.forEach((piece, index) => {
      expect(next.pieces[index]).toEqual({ ...piece, col: piece.col + 1 });
    });
    expect(validateLayout(next)).toEqual([]);
  });

  it('a north grow by 2 shifts every row by +2 and leaves col alone', () => {
    const layout = makeLayout(oval(1, 1, 2), 8, 6);
    const { layout: next } = resizeLayout(layout, trim({ north: 2 }));
    expect(next.board).toEqual({ cols: 8, rows: 8 });
    layout.pieces.forEach((piece, index) => {
      expect(next.pieces[index]).toEqual({ ...piece, row: piece.row + 2 });
    });
  });

  it('an east shrink drops exactly the pieces in the cut columns and leaves loose ends as dead ends', () => {
    const layout = makeLayout(oval(3, 1, 2), 8, 6);
    const { layout: next, removed } = resizeLayout(layout, trim({ east: -2 }));
    expect(next.board.cols).toBe(6);
    const cut = layout.pieces.filter((piece) => piece.col >= 6).map((piece) => piece.id);
    expect(cut).toHaveLength(2);
    expect(removed).toEqual({ ...NONE, track: 2 });
    expect(next.pieces.map((p) => p.id)).toEqual(layout.pieces.filter((p) => !cut.includes(p.id)).map((p) => p.id));
    const old = byId(layout);
    for (const piece of next.pieces) expect(piece).toEqual(old.get(piece.id));
    expect(validateLayout(next)).toEqual([]);
    expect(deadEnds(next).length).toBeGreaterThan(0);
  });

  it('an east shrink that cuts nothing still makes a new, smaller layout', () => {
    const layout = makeLayout(oval(1, 1, 2), 8, 6);
    const { layout: next, removed } = resizeLayout(layout, trim({ east: -1 }));
    expect(next).not.toBe(layout);
    expect(next.board.cols).toBe(7);
    expect(removed).toEqual(NONE);
  });

  it('a west shrink by 2 drops the pieces in column 1 and shifts the rest by −2', () => {
    const layout = makeLayout(oval(1, 1, 2), 8, 6);
    const { layout: next, removed } = resizeLayout(layout, trim({ west: -2 }));
    expect(removed.track).toBe(2);
    const old = byId(layout);
    expect(next.pieces).toHaveLength(layout.pieces.length - 2);
    for (const piece of next.pieces) expect(piece.col).toBe((old.get(piece.id)?.col ?? Number.NaN) - 2);
    expect(next.pieces.some((piece) => piece.id === 'o-nw' || piece.id === 'o-sw')).toBe(false);
  });

  it('counts trees and buildings cut, and shifts the scenery that survives', () => {
    const layout = makeLayout([], 8, 6, [
      { id: 'tree-1', kind: 'tree', col: 7, row: 2 },
      { id: 'building-1', kind: 'building', col: 2, row: 3 },
    ]);
    const { layout: next, removed } = resizeLayout(layout, trim({ east: -1, north: 1 }));
    expect(removed).toEqual({ ...NONE, trees: 1 });
    expect(next.scenery).toEqual([{ id: 'building-1', kind: 'building', col: 2, row: 4 }]);
  });

  describe('road and car parks', () => {
    const straight: RoadPiece = { id: 'r-1', kind: 'straight', col: 1, row: 2, rotation: 0, sidewalks: true };

    it('drops a car park in the cut and the annex that loses it; sidewalks survive on the rest', () => {
      const road: RoadPiece[] = [straight, { id: 'cp-1', kind: 'car-park', col: 7, row: 2, rotation: 0 }, { id: 'cpa-1', kind: 'car-park-annex', col: 7, row: 3, rotation: 0 }];
      const layout = makeLayout([], 8, 6, [], undefined, road);
      expect(carParkSquares(layout, 'cp-1')).toHaveLength(2);
      const { layout: next, removed } = resizeLayout(layout, trim({ east: -1 }));
      expect(removed).toEqual({ ...NONE, road: 2 });
      expect(next.road).toEqual([straight]);
    });

    it('drops an annex outside the cut when its car park is inside it', () => {
      const road: RoadPiece[] = [straight, { id: 'cp-1', kind: 'car-park', col: 7, row: 2, rotation: 1 }, { id: 'cpa-1', kind: 'car-park-annex', col: 6, row: 2, rotation: 1 }];
      const layout = makeLayout([], 8, 6, [], undefined, road);
      expect(carParkSquares(layout, 'cpa-1')).toHaveLength(2);
      const { layout: next, removed } = resizeLayout(layout, trim({ east: -1 }));
      expect(removed.road).toBe(2);
      expect(next.road?.map((piece) => piece.id)).toEqual(['r-1']);
    });

    it('keeps a car park and its annex that are both outside the cut', () => {
      const road: RoadPiece[] = [straight, { id: 'cp-1', kind: 'car-park', col: 5, row: 2, rotation: 0 }, { id: 'cpa-1', kind: 'car-park-annex', col: 5, row: 3, rotation: 0 }];
      const layout = makeLayout([], 8, 6, [], undefined, road);
      const { layout: next, removed } = resizeLayout(layout, trim({ east: -1 }));
      expect(removed).toEqual(NONE);
      expect(next.road?.map((piece) => piece.id)).toEqual(['r-1', 'cp-1', 'cpa-1']);
    });

    it('leaves the road key out when the input had none', () => {
      const { layout: next } = resizeLayout(makeLayout(oval(1, 1, 2), 8, 6), trim({ east: 1 }));
      expect('road' in next).toBe(false);
      expect('structures' in next).toBe(false);
    });
  });

  describe('stations', () => {
    const station: Station = { id: 'station-1', kind: 'station', name: 'Top', pieceIds: ['o-top-2', 'o-top-3'], side: 'N' };
    const layout = makeLayout(oval(1, 1, 2), 8, 6, [], [station]);

    it('drops a station whose platform would fall off the table, keeping its pieces', () => {
      const { layout: next, removed } = resizeLayout(layout, trim({ north: -1 }));
      expect(removed).toEqual({ ...NONE, stations: 1 });
      expect(next.structures).toEqual([]);
      expect(next.pieces).toHaveLength(layout.pieces.length);
    });

    it('keeps a station clear of the cut as the same object', () => {
      const { layout: next, removed } = resizeLayout(layout, trim({ south: -1 }));
      expect(removed).toEqual(NONE);
      expect(next.structures?.[0]).toBe(station);
    });

    it('keeps a station that already named a missing piece: only the cut counts against it', () => {
      const broken = makeLayout(oval(1, 1, 2), 8, 6, [], [{ ...station, pieceIds: ['o-top-2', 'o-top-3', 'gone-1'] }]);
      const { layout: next, removed } = resizeLayout(broken, trim({ east: 1 }));
      expect(removed).toEqual(NONE);
      expect(next.structures?.[0]).toBe(broken.structures?.[0]);
    });

    it('drops a station when one of its platform pieces is cut', () => {
      const { layout: next, removed } = resizeLayout(layout, trim({ west: -3 }));
      expect(next.pieces.some((piece) => piece.id === 'o-top-2')).toBe(false);
      expect(next.pieces.some((piece) => piece.id === 'o-top-3')).toBe(true);
      expect(removed.stations).toBe(1);
    });
  });

  describe('the hill', () => {
    const layout = (): Layout => ({ ...makeLayout(westLoop(), 8, 11), hill: westHill() });

    it('a west shrink cuts its ground and drops it; the key is left out', () => {
      const { layout: next, removed } = resizeLayout(layout(), trim({ west: -1 }));
      expect(removed.hill).toBe(1);
      expect('hill' in next).toBe(false);
    });

    it('an east grow keeps it with the same footprint and tunnel', () => {
      const before = layout();
      const { layout: next, removed } = resizeLayout(before, trim({ east: 1 }));
      expect(removed.hill).toBe(0);
      expect(next.hill?.footprint).toEqual(before.hill?.footprint);
      expect(next.hill?.tunnel).toBe(before.hill?.tunnel);
    });

    it('a west grow shifts its footprint and leaves the tunnel ids alone', () => {
      const { layout: next } = resizeLayout(layout(), trim({ west: 1 }));
      expect(next.hill?.footprint.col).toBe(1);
      expect(next.hill?.tunnel.pieceIds).toEqual(WEST_RUN);
      expect(validateLayout(next)).toEqual([]);
    });

    it('keeps a hill whose tunnel already named a missing piece when nothing it names is cut', () => {
      const broken: Layout = { ...makeLayout(westLoop(), 8, 11), hill: westHill({ tunnel: { pieceIds: [...WEST_RUN, 'gone-1'] } }) };
      const { layout: next, removed } = resizeLayout(broken, trim({ east: 1 }));
      expect(removed.hill).toBe(0);
      expect(next.hill?.tunnel).toBe(broken.hill?.tunnel);
    });

    it('a cut that takes a tunnel piece drops the hill even when its ground still fits', () => {
      const tunnelled: Layout = { ...makeLayout(westLoop(), 8, 11), hill: westHill({ tunnel: { pieceIds: [...WEST_RUN, 'nw'] } }) };
      const { layout: next, removed } = resizeLayout(tunnelled, trim({ north: -5 }));
      expect(next.hill).toBeUndefined();
      expect(removed.hill).toBe(1);
    });
  });

  it('never mutates the layout it is given', () => {
    const before = structuredClone(sampleLayout);
    resizeLayout(sampleLayout, trim({ west: -3, north: -2 }));
    expect(sampleLayout).toEqual(before);
  });

  it('a shift that keeps the size (west +1, east −1) is a whole swap too, and so is its undo', () => {
    const layout = makeLayout(oval(1, 1, 2), 8, 6);
    const shifted = resizeLayout(layout, trim({ west: 1, east: -1 })).layout;
    expect(shifted.board).toEqual(layout.board);
    expect('structures' in shifted).toBe(false);
    expect(isWholeSwap(layout, shifted)).toBe(true);
    expect(isWholeSwap(shifted, layout)).toBe(true);
  });

  describe('sameStationSquares', () => {
    const north: Station = { id: 'station-1', kind: 'station', name: 'Top', pieceIds: ['o-top-2', 'o-top-3'], side: 'N' };
    const south: Station = { id: 'station-2', kind: 'station', name: 'Bottom', pieceIds: ['o-bottom-2', 'o-bottom-3'], side: 'S' };
    const layout = makeLayout(oval(1, 1, 2), 8, 6, [], [north, south]);

    it('holds when the stations stand where they did (a grow on the east or south)', () => {
      expect(sameStationSquares(layout, layout)).toBe(true);
      expect(sameStationSquares(layout, resizeLayout(layout, trim({ east: 1, south: 1 })).layout)).toBe(true);
    });

    it('fails when a resize shifts the stations (a grow on the west or north)', () => {
      expect(sameStationSquares(layout, resizeLayout(layout, trim({ west: 1 })).layout)).toBe(false);
      expect(sameStationSquares(layout, resizeLayout(layout, trim({ north: 1 })).layout)).toBe(false);
    });

    it('fails when a resize drops one of several stations', () => {
      const { layout: next, removed } = resizeLayout(layout, trim({ south: -3 }));
      expect(removed.stations).toBe(1);
      expect(sameStationSquares(layout, next)).toBe(false);
    });
  });

  it('a size-only change is a whole swap for the editor', () => {
    const layout = makeLayout(oval(1, 1, 2), 8, 6);
    expect(isWholeSwap(layout, resizeLayout(layout, trim({ east: 1 })).layout)).toBe(true);
  });

  it('is one undo step: undo brings the very same old layout back and redo the resized one', () => {
    const layout = makeLayout(oval(3, 1, 2), 8, 6);
    const resized = resizeLayout(layout, trim({ east: -2 })).layout;
    const h = pushEdit(createHistory(layout), resized);
    expect(undo(h).present).toBe(layout);
    expect(redo(undo(h)).present).toBe(resized);
  });

  it('round-trips through the saved-layout codec with no change to the stored shape', () => {
    const resized = resizeLayout(sampleLayout, trim({ west: 2, south: 1 })).layout;
    const decoded = decodeSavedLayout(encodeSavedLayout(resized));
    expect(decoded.kind).toBe('layout');
    if (decoded.kind !== 'layout') return;
    expect(decoded.layout.board).toEqual(resized.board);
    expect(decoded.layout.pieces).toEqual(resized.pieces);
  });

  it('growing the sample east and south removes nothing and keeps it clean', () => {
    const { layout: next, removed } = resizeLayout(sampleLayout, trim({ east: 1, south: 1 }));
    expect(removed).toEqual(NONE);
    expect(next.pieces).toHaveLength(120);
    expect(validateLayout(next)).toEqual([]);
  });
});

describe('describeRemoval', () => {
  it.each<[Partial<Removed>, string]>([
    [{}, 'Nothing will be removed.'],
    [{ track: 1 }, '1 track piece will be removed.'],
    [{ track: 3, trees: 1 }, '3 track pieces and 1 tree will be removed.'],
    [{ track: 1, road: 2, stations: 1, hill: 1 }, '1 track piece, 2 road pieces, 1 station and the hill will be removed.'],
    [{ buildings: 2 }, '2 buildings will be removed.'],
  ])('%o → %s', (part, sentence) => {
    expect(describeRemoval({ ...NONE, ...part })).toBe(sentence);
  });
});
