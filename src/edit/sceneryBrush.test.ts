import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { forecourtCells, stationCells, stationsOf } from '../track/stations';
import { makeLayout, must, oval } from '../track/testLayouts';
import type { Layout, RoadPiece, SceneryItem } from '../track/types';
import { validateLayout } from '../track/validate';
import { nextId } from './edit';
import {
  BRUSH_FORECOURT_NOTE,
  BRUSH_HILL_NOTE,
  BRUSH_PLATFORM_NOTE,
  BRUSH_ROAD_NOTE,
  BRUSH_TRACK_NOTE,
  brushFootprint,
  brushLine,
  coveredSquares,
  describeBrushPreview,
  extendBrush,
  previewBrush,
  sceneryBlock,
  wantsScenery,
} from './sceneryBrush';

const board = { cols: 30, rows: 30 };
const grass = (): Layout => makeLayout([], 30, 30);
const key = (c: { col: number; row: number }): string => `${c.col},${c.row}`;
const tree = (id: string, col: number, row: number): SceneryItem => ({ id, kind: 'tree', col, row });

describe('brushFootprint', () => {
  it('is 1, 9 and 21 squares in the middle of a board, row by row', () => {
    const centre = { col: 10, row: 10 };
    expect(brushFootprint(centre, 'small', board)).toEqual([centre]);
    const medium = brushFootprint(centre, 'medium', board);
    expect(medium).toHaveLength(9);
    expect(medium[0]).toEqual({ col: 9, row: 9 });
    expect(medium[8]).toEqual({ col: 11, row: 11 });
    const large = brushFootprint(centre, 'large', board);
    expect(large).toHaveLength(21);
    expect(large.some((c) => c.col === 8 && c.row === 8)).toBe(false);
    expect(large.some((c) => c.col === 12 && c.row === 8)).toBe(false);
    expect(large.some((c) => c.col === 10 && c.row === 8)).toBe(true);
  });

  it('drops squares off the board', () => {
    expect(brushFootprint({ col: 0, row: 0 }, 'large', board)).toHaveLength(8);
    expect(brushFootprint({ col: 0, row: 0 }, 'medium', board)).toHaveLength(4);
    expect(brushFootprint({ col: 29, row: 29 }, 'small', board)).toHaveLength(1);
  });
});

describe('brushLine and extendBrush', () => {
  it('fills a diagonal jump and a long straight jump, and is empty for the same square', () => {
    expect(brushLine({ col: 0, row: 0 }, { col: 3, row: 3 })).toEqual([{ col: 1, row: 1 }, { col: 2, row: 2 }, { col: 3, row: 3 }]);
    expect(brushLine({ col: 2, row: 5 }, { col: 7, row: 5 })).toHaveLength(5);
    expect(brushLine({ col: 2, row: 5 }, { col: 2, row: 5 })).toEqual([]);
  });

  it('ignores a repeat, starts from nothing, and never pops on a back-step', () => {
    const one = extendBrush([], { col: 4, row: 4 });
    expect(one).toEqual([{ col: 4, row: 4 }]);
    expect(extendBrush(one, { col: 4, row: 4 })).toEqual(one);
    const two = extendBrush(one, { col: 6, row: 4 });
    expect(two).toEqual([{ col: 4, row: 4 }, { col: 5, row: 4 }, { col: 6, row: 4 }]);
    const back = extendBrush(two, { col: 5, row: 4 });
    expect(back).toHaveLength(4);
    expect(back.slice(0, 3)).toEqual(two);
  });
});

describe('coveredSquares', () => {
  it('lists each square once, in the order it was first covered', () => {
    const covered = coveredSquares([{ col: 5, row: 5 }, { col: 6, row: 5 }], 'medium', board);
    expect(covered).toHaveLength(12);
    expect(new Set(covered.map(key)).size).toBe(12);
    expect(covered[0]).toEqual({ col: 4, row: 4 });
    expect(covered[9]).toEqual({ col: 7, row: 4 });
  });
});

describe('sceneryBlock', () => {
  const road: RoadPiece[] = [{ id: 'r-1', kind: 'straight', col: 10, row: 3, rotation: 0 }, { id: 'r-2', kind: 'straight', col: 3, row: 1, rotation: 0 }];
  const withAll = (): Layout => ({ ...makeLayout(oval(1, 1, 2), 30, 30, [], undefined, road), hill: { id: 'hill', footprint: { col: 20, row: 20, cols: 3, rows: 3 }, height: 1, tunnel: { pieceIds: [] } } });

  it('answers track, road and the hill, and null on grass', () => {
    const layout = withAll();
    expect(sceneryBlock(layout, { col: 1, row: 1 })).toBe('track');
    expect(sceneryBlock(layout, { col: 10, row: 3 })).toBe('road');
    expect(sceneryBlock(layout, { col: 21, row: 21 })).toBe('hill');
    expect(sceneryBlock(layout, { col: 15, row: 15 })).toBeNull();
  });

  it('track is reported before road where both stand on a square', () => {
    expect(sceneryBlock(withAll(), { col: 3, row: 1 })).toBe('track');
  });

  it('answers platform and forecourt for a station on the shipped map', () => {
    const station = must(stationsOf(sampleLayout).find((st) => st.id === 'station-2'));
    const platform = must(stationCells(sampleLayout, station)[0]);
    expect(sceneryBlock(sampleLayout, platform)).toBe('platform');
    // Northfield's forecourt is its street (road); Eastgate's is open grass kept clear for the passengers.
    expect(forecourtCells(sampleLayout, station).every((c) => sceneryBlock(sampleLayout, c) === 'forecourt')).toBe(true);
    const north = must(stationsOf(sampleLayout).find((st) => st.id === 'station-1'));
    expect(forecourtCells(sampleLayout, north).every((c) => sceneryBlock(sampleLayout, c) === 'road')).toBe(true);
  });
});

describe('wantsScenery', () => {
  it('is true for every Small square', () => {
    for (let c = 0; c < 10; c++) expect(wantsScenery({ col: c, row: 3 }, 'tree', 'small')).toBe(true);
  });

  it('takes between 35% and 65% of a 20 x 20 patch for Medium and Large, the same on every call', () => {
    for (const size of ['medium', 'large'] as const) {
      let yes = 0;
      for (let c = 0; c < 20; c++) for (let r = 0; r < 20; r++) if (wantsScenery({ col: c, row: r }, 'tree', size)) yes++;
      expect(yes / 400).toBeGreaterThan(0.35);
      expect(yes / 400).toBeLessThan(0.65);
    }
    const a = [0, 1, 2, 3, 4, 5].map((c) => wantsScenery({ col: c, row: 2 }, 'building', 'medium'));
    const b = [0, 1, 2, 3, 4, 5].map((c) => wantsScenery({ col: c, row: 2 }, 'building', 'medium'));
    expect(a).toEqual(b);
  });
});

describe('previewBrush planting', () => {
  const row = (n: number, r = 5) => Array.from({ length: n }, (_, i) => ({ col: 2 + i, row: r }));

  it('Small along a row plants one tree per square, ids tree-1 upward, and never mutates the start', () => {
    const start = grass();
    const frozen = JSON.stringify(start);
    const preview = previewBrush(start, row(5), 'tree', 'small');
    expect(preview.planted.map((t) => t.id)).toEqual(['tree-1', 'tree-2', 'tree-3', 'tree-4', 'tree-5']);
    expect(preview.planted.map((t) => t.col)).toEqual([2, 3, 4, 5, 6]);
    expect(preview.result.scenery).toHaveLength(5);
    expect(preview.refused).toEqual([]);
    expect(JSON.stringify(start)).toBe(frozen);
  });

  it('ids skip ids taken anywhere and equal repeated nextId', () => {
    const base = makeLayout(oval(1, 1, 2), 30, 30, [tree('tree-2', 20, 20)], [{ id: 'tree-1', kind: 'station', name: 'X', pieceIds: [], side: 'S' }], [{ id: 'tree-3', kind: 'straight', col: 25, row: 25, rotation: 0 }]);
    const preview = previewBrush(base, row(3, 12), 'tree', 'small');
    let grown = base;
    const expected: string[] = [];
    for (const item of preview.planted) {
      const id = nextId(grown, 'tree');
      expected.push(id);
      grown = { ...grown, scenery: [...grown.scenery, { ...item, id }] };
    }
    expect(preview.planted.map((t) => t.id)).toEqual(expected);
    expect(expected).toEqual(['tree-4', 'tree-5', 'tree-6']);
  });

  it('Buildings mode plants building-n of kind building', () => {
    const preview = previewBrush(grass(), row(2), 'building', 'small');
    expect(preview.planted.map((t) => [t.id, t.kind])).toEqual([['building-1', 'building'], ['building-2', 'building']]);
  });

  it('a square that already holds scenery is neither replaced nor refused', () => {
    const start = makeLayout([], 30, 30, [{ id: 'building-1', kind: 'building', col: 3, row: 5 }]);
    const preview = previewBrush(start, row(3), 'tree', 'small');
    expect(preview.planted.map((t) => t.col)).toEqual([2, 4]);
    expect(preview.result.scenery.find((s) => s.col === 3)?.kind).toBe('building');
    expect(preview.refused).toEqual([]);
  });

  it('refuses a blocked square the scatter wanted, with the reason, and ignores one it did not want', () => {
    const start = makeLayout(oval(1, 1, 2), 30, 30);
    const small = previewBrush(start, [{ col: 1, row: 1 }], 'tree', 'small');
    expect(small.refused).toEqual([{ col: 1, row: 1 }]);
    expect(small.reason).toBe(BRUSH_TRACK_NOTE);
    expect(small.result).toBe(start);
    const medium = previewBrush(start, [{ col: 1, row: 1 }], 'tree', 'medium');
    const blockedWanted = medium.covered.filter((c) => sceneryBlock(start, c) && wantsScenery(c, 'tree', 'medium'));
    expect(medium.refused.map(key)).toEqual(blockedWanted.map(key));
    expect(medium.refused.length).toBeLessThan(medium.covered.filter((c) => sceneryBlock(start, c)).length + 1);
  });

  it('names each other reason too', () => {
    const road = makeLayout([], 30, 30, [], undefined, [{ id: 'r-1', kind: 'straight', col: 5, row: 5, rotation: 0 }]);
    expect(previewBrush(road, [{ col: 5, row: 5 }], 'tree', 'small').reason).toBe(BRUSH_ROAD_NOTE);
    const hill: Layout = { ...grass(), hill: { id: 'hill', footprint: { col: 5, row: 5, cols: 3, rows: 3 }, height: 1, tunnel: { pieceIds: [] } } };
    expect(previewBrush(hill, [{ col: 6, row: 6 }], 'tree', 'small').reason).toBe(BRUSH_HILL_NOTE);
    const station = must(stationsOf(sampleLayout).find((st) => st.id === 'station-2'));
    const free = (c: { col: number; row: number }): boolean => !sampleLayout.pieces.some((p) => p.col === c.col && p.row === c.row) && !(sampleLayout.road ?? []).some((p) => p.col === c.col && p.row === c.row) && sceneryBlock(sampleLayout, c) !== null;
    const fore = forecourtCells(sampleLayout, station).find((c) => free(c) && sceneryBlock(sampleLayout, c) === 'forecourt' && !sampleLayout.scenery.some((s) => s.col === c.col && s.row === c.row));
    expect(previewBrush(sampleLayout, [must(fore)], 'tree', 'small').reason).toBe(BRUSH_FORECOURT_NOTE);
    const plat = stationCells(sampleLayout, station).find((c) => sceneryBlock(sampleLayout, c) === 'platform' && !sampleLayout.scenery.some((s) => s.col === c.col && s.row === c.row));
    expect(previewBrush(sampleLayout, [must(plat)], 'tree', 'small').reason).toBe(BRUSH_PLATFORM_NOTE);
  });

  it('growing a stroke keeps the earlier stroke ids as a prefix, and the same stroke twice is equal', () => {
    const start = grass();
    const short = previewBrush(start, [{ col: 10, row: 10 }], 'tree', 'medium');
    const longer = previewBrush(start, extendBrush([{ col: 10, row: 10 }], { col: 14, row: 12 }), 'tree', 'medium');
    expect(longer.planted.slice(0, short.planted.length)).toEqual(short.planted);
    expect(previewBrush(start, extendBrush([{ col: 10, row: 10 }], { col: 14, row: 12 }), 'tree', 'medium')).toEqual(longer);
  });

  it('nothing to do gives the start object back', () => {
    const start = grass();
    expect(previewBrush(start, [{ col: 10, row: 10 }], 'erase', 'large').result).toBe(start);
    const taken = makeLayout([], 30, 30, [tree('tree-1', 4, 4)]);
    expect(previewBrush(taken, [{ col: 4, row: 4 }], 'tree', 'small').result).toBe(taken);
  });

  it('on the shipped map nothing planted breaks the checker or lands on a blocked square', () => {
    const centres = Array.from({ length: 30 }, (_, i) => ({ col: 5 + i, row: 12 }));
    const preview = previewBrush(sampleLayout, centres, 'tree', 'large');
    for (const item of preview.planted) expect(sceneryBlock(sampleLayout, item)).toBeNull();
    const had = new Set(validateLayout(sampleLayout).map((i) => i.code));
    const bad = validateLayout(preview.result).filter((i) => (i.code.startsWith('scenery-') || i.code === 'station-on-scenery') && !had.has(i.code));
    expect(bad).toEqual([]);
  });
});

describe('previewBrush erasing', () => {
  it('takes every tree and building under the brush and nothing else', () => {
    const road: RoadPiece[] = [{ id: 'r-1', kind: 'straight', col: 9, row: 9, rotation: 0 }];
    const start = makeLayout(oval(1, 1, 2), 30, 30, [tree('tree-1', 10, 10), { id: 'building-1', kind: 'building', col: 11, row: 10 }, tree('tree-2', 20, 20)], [], road);
    const preview = previewBrush(start, [{ col: 10, row: 10 }], 'erase', 'medium');
    expect(preview.removed.map((s) => s.id)).toEqual(['tree-1', 'building-1']);
    expect(preview.result.scenery.map((s) => s.id)).toEqual(['tree-2']);
    expect(preview.result.pieces).toBe(start.pieces);
    expect(preview.result.road).toBe(start.road);
    expect(preview.result.structures).toBe(start.structures);
    expect(preview.refused).toEqual([]);
  });
});

describe('describeBrushPreview', () => {
  it('words planting, refusals, nothing, erasing and nothing to clear', () => {
    const start = grass();
    const plant = previewBrush(start, [{ col: 5, row: 5 }, { col: 6, row: 5 }], 'tree', 'small');
    expect(describeBrushPreview(plant, 'tree')).toBe('Planting 2 trees.');
    expect(describeBrushPreview(previewBrush(start, [{ col: 5, row: 5 }], 'tree', 'small'), 'tree')).toBe('Planting 1 tree.');
    expect(describeBrushPreview(previewBrush(start, [{ col: 5, row: 5 }, { col: 6, row: 5 }], 'building', 'small'), 'building')).toBe('Placing 2 buildings.');
    const mixed = makeLayout(oval(1, 1, 2), 30, 30);
    const blocked = previewBrush(mixed, [{ col: 1, row: 1 }, { col: 2, row: 1 }, { col: 8, row: 8 }], 'tree', 'small');
    expect(describeBrushPreview(blocked, 'tree')).toMatch(/^Planting 1 tree — 2 squares can't take one: Track is in the way\.$/);
    const onlyBlocked = previewBrush(mixed, [{ col: 1, row: 1 }], 'tree', 'small');
    expect(describeBrushPreview(onlyBlocked, 'tree')).toBe("Nothing new to plant here — 1 square can't take one: Track is in the way.");
    expect(describeBrushPreview(previewBrush(start, [{ col: 5, row: 5 }], 'erase', 'small'), 'erase')).toBe('Nothing to clear there.');
    const dressed = makeLayout([], 30, 30, [tree('tree-1', 5, 5), tree('tree-2', 6, 5), { id: 'building-1', kind: 'building', col: 7, row: 5 }]);
    expect(describeBrushPreview(previewBrush(dressed, [{ col: 6, row: 5 }], 'erase', 'medium'), 'erase')).toBe('2 trees and 1 building will be removed.');
  });
});
