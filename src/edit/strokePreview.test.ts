import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { endLevels } from '../track/grade';
import { bridgeEight } from '../track/testLayouts';
import { bridgeShortNote } from './slope';
import type { Cell } from '../track/geometry';
import { headingStep } from '../track/pieces';
import { makeLayout } from '../track/testLayouts';
import type { Heading, Layout, RoadPiece, Rotation, TrackPiece } from '../track/types';
import type { Layer } from './edit';
import { previewThroughTrees } from './kindPreview';
import { extendStroke } from './paint';
import { bridgeStroke } from './bridgeStroke';
import { describeStrokePreview, previewPaintStroke } from './strokePreview';

const committedBy = (start: Layout, cells: readonly Cell[], layer: Layer) => {
  const { layout, refused, note, junction } = bridgeStroke(start, cells, layer);
  return { layout, refused, note, ...(junction ? { junction } : {}) };
};

const board = (pieces: TrackPiece[] = [], road?: RoadPiece[], scenery: Layout['scenery'] = []): Layout => makeLayout(pieces, 14, 10, scenery, undefined, road);

function walk(start: Cell, moves: string): readonly Cell[] {
  let stroke: readonly Cell[] = extendStroke([], start);
  let { col, row } = start;
  for (const move of moves) {
    const { dcol, drow } = headingStep(move as Heading);
    col += dcol;
    row += drow;
    stroke = extendStroke(stroke, { col, row });
  }
  return stroke;
}

function railLine(from: Cell, length: number, rotation: Rotation): TrackPiece[] {
  return Array.from({ length }, (_, i) => ({
    id: `s-${i}`,
    kind: 'straight' as const,
    col: from.col + (rotation % 2 === 0 ? i : 0),
    row: from.row + (rotation % 2 === 0 ? 0 : i),
    rotation,
  }));
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) deepFreeze(inner);
    Object.freeze(value);
  }
  return value;
}

const key = (p: { id: string; kind: string; col: number; row: number; rotation: number }): string => `${p.id}/${p.kind}/${p.col}/${p.row}/${p.rotation}`;
const layerOf = (layout: Layout, layer: Layer): string[] => (layer === 'track' ? layout.pieces : (layout.road ?? [])).map(key).sort();

interface Fixture {
  name: string;
  layer: Layer;
  start: Layout;
  cells: readonly Cell[];
}

const tree = { id: 'tree-1', kind: 'tree' as const, col: 3, row: 2 };
const fixtures: Fixture[] = [
  { name: 'a straight line on grass', layer: 'track', start: board(), cells: walk({ col: 1, row: 2 }, 'EEEE') },
  { name: 'an L', layer: 'track', start: board(), cells: walk({ col: 1, row: 2 }, 'EESS') },
  { name: 'along existing straights', layer: 'track', start: board(railLine({ col: 2, row: 4 }, 5, 0)), cells: walk({ col: 2, row: 4 }, 'EEEE') },
  { name: 'a branch off a straight', layer: 'track', start: board(railLine({ col: 2, row: 4 }, 5, 0)), cells: walk({ col: 4, row: 4 }, 'SS') },
  { name: 'a loose end turned', layer: 'track', start: board(railLine({ col: 2, row: 4 }, 3, 0)), cells: walk({ col: 5, row: 4 }, 'WSS') },
  { name: 'across a tree', layer: 'track', start: board([], undefined, [tree]), cells: walk({ col: 1, row: 2 }, 'EEEE') },
  {
    name: 'a tee off a road',
    layer: 'road',
    start: board([], [0, 1, 2].map((i) => ({ id: `r-${i}`, kind: 'straight' as const, col: 3 + i, row: 4, rotation: 0 as Rotation, sidewalks: true }))),
    cells: walk({ col: 4, row: 4 }, 'SS'),
  },
  { name: 'a road on grass', layer: 'road', start: board(), cells: walk({ col: 2, row: 2 }, 'EESS') },
  { name: 'a road across a tree', layer: 'road', start: board([], undefined, [tree]), cells: walk({ col: 1, row: 2 }, 'EEEE') },
];

describe('previewPaintStroke', () => {
  it('a five-square line on grass lays five pieces', () => {
    const p = previewPaintStroke(board(), walk({ col: 1, row: 2 }, 'EEEE'), 'track');
    expect(p.laid).toBe(5);
    expect(p.ghost.pieces).toHaveLength(5);
    expect(p.refused).toEqual([]);
    expect(p.replaced).toEqual([]);
  });

  it('an L puts a curve in the ghost', () => {
    const p = previewPaintStroke(board(), walk({ col: 1, row: 2 }, 'EESS'), 'track');
    expect(p.ghost.pieces.some((x) => x.kind === 'curve')).toBe(true);
  });

  it('a stroke along existing straights lays nothing and leaves under as start', () => {
    const f = fixtures[2] as Fixture;
    const p = previewPaintStroke(f.start, f.cells, 'track');
    expect(p.laid).toBe(0);
    expect(p.under).toBe(f.start);
    expect(p.replaced).toEqual([]);
  });

  it('a branch off the middle of a straight replaces the straight with a turnout', () => {
    const f = fixtures[3] as Fixture;
    const p = previewPaintStroke(f.start, f.cells, 'track');
    expect(p.replaced).toContain('s-2');
    expect(p.ghost.pieces.some((x) => x.kind.startsWith('turnout'))).toBe(true);
    expect(p.under.pieces.some((x) => x.id === 's-2')).toBe(false);
  });

  it('a turned loose end is listed as replaced', () => {
    const f = fixtures[4] as Fixture;
    const p = previewPaintStroke(f.start, f.cells, 'track');
    expect(p.replaced).toContain('s-2');
    expect(p.laid).toBeGreaterThan(0);
  });

  it('a building square is refused and not in the ghost', () => {
    const start = board([], undefined, [{ id: 'building-1', kind: 'building', col: 3, row: 2 }]);
    const p = previewPaintStroke(start, walk({ col: 1, row: 2 }, 'EEEE'), 'track');
    expect(p.refused).toEqual([{ col: 3, row: 2 }]);
    expect(p.ghost.pieces.some((x) => x.col === 3 && x.row === 2)).toBe(false);
    expect(p.ghost.scenery).toEqual([]);
  });

  it('a tree square is built on, in the ghost, and counted', () => {
    const f = fixtures[5] as Fixture;
    const p = previewThroughTrees(f.start, f.cells, 'track');
    expect(p.refused).toEqual([]);
    expect(p.ghost.pieces.some((x) => x.col === 3 && x.row === 2)).toBe(true);
    expect(p.treesReplaced).toBe(1);
    expect(p.result.layout.scenery).toEqual([]);
    expect(f.start.scenery).toHaveLength(1);
  });

  it('counts the tree on the corner of a two-way junction', () => {
    const start = board(railLine({ col: 3, row: 4 }, 3, 0), undefined, [{ id: 'tree-1', kind: 'tree', col: 5, row: 3 }]);
    const p = previewThroughTrees(start, walk({ col: 4, row: 4 }, 'NN'), 'track');
    expect(p.result.junction).toMatchObject({ twoWay: true, upgrade: false });
    expect(p.treesReplaced).toBe(1);
    expect(p.result.layout.scenery).toEqual([]);
  });

  it('a tee off a road sits in the road ghost and replaces the straight', () => {
    const f = fixtures[6] as Fixture;
    const p = previewPaintStroke(f.start, f.cells, 'road');
    expect(p.ghost.road?.some((x) => x.kind === 'tee')).toBe(true);
    expect(p.replaced).toEqual(['r-1']);
    expect(p.ghost.pieces).toEqual([]);
  });

  it.each(fixtures)('the preview agrees with the commit: $name', ({ start, cells, layer }) => {
    const committed = committedBy(start, cells, layer);
    const p = previewPaintStroke(start, cells, layer);
    expect(p.result).toEqual(committed);
    expect([...layerOf(p.under, layer), ...layerOf(p.ghost, layer)].sort()).toEqual(layerOf(committed.layout, layer));
  });

  it('the preview agrees with the commit on the shipped map', () => {
    const cells = walk({ col: 2, row: 2 }, 'EEEESSS');
    for (const layer of ['track', 'road'] as const) {
      const p = previewPaintStroke(sampleLayout, cells, layer);
      expect([...layerOf(p.under, layer), ...layerOf(p.ghost, layer)].sort()).toEqual(layerOf(committedBy(sampleLayout, cells, layer).layout, layer));
    }
  });

  it('never mutates the start layout', () => {
    const f = fixtures[3] as Fixture;
    const frozen = deepFreeze(structuredClone(f.start));
    expect(() => previewPaintStroke(frozen, f.cells, 'track')).not.toThrow();
  });
});

describe('describeStrokePreview', () => {
  it('says one piece, seven pieces, a refusal and nothing to lay', () => {
    const two = board([{ id: 'x', kind: 'straight', col: 1, row: 2, rotation: 0 }, { id: 'y', kind: 'straight', col: 2, row: 2, rotation: 0 }]);
    expect(describeStrokePreview(previewPaintStroke(two, walk({ col: 1, row: 2 }, 'EE'), 'track'))).toBe('Laying 1 piece.');
    expect(describeStrokePreview(previewPaintStroke(board(), walk({ col: 1, row: 2 }, 'EEEEEE'), 'track'))).toBe('Laying 7 pieces.');
    const blocked = board([], undefined, [{ id: 'building-1', kind: 'building', col: 3, row: 2 }, { id: 'building-2', kind: 'building', col: 5, row: 2 }]);
    expect(describeStrokePreview(previewPaintStroke(blocked, walk({ col: 1, row: 2 }, 'EEEEEE'), 'track'))).toBe("Laying 5 pieces — 2 squares can't be built: A tree or building is in the way.");
    const f = fixtures[2] as Fixture;
    expect(describeStrokePreview(previewPaintStroke(f.start, f.cells, 'track'))).toBe('Nothing new to lay here.');
  });
});

describe('a Paint stroke across another line', () => {
  const gap = (): Layout => {
    const eight = bridgeEight();
    return { ...eight, pieces: eight.pieces.filter((p) => !p.id.startsWith('b8-up-')) };
  };
  const column = (from: number, to: number): readonly Cell[] => Array.from({ length: to - from + 1 }, (_, i) => ({ col: 11, row: from + i })).reduce<readonly Cell[]>((so, c) => extendStroke(so, c), []);

  it('previews the ramps and deck with their heights', () => {
    const p = previewPaintStroke(gap(), column(1, 21), 'track');
    expect(p.ghost.pieces).toHaveLength(21);
    expect(Math.max(...p.ghost.pieces.flatMap((x) => endLevels(x)))).toBe(10);
    expect(p.replaced).toEqual([]);
    expect(p.refused).toEqual([]);
    expect(describeStrokePreview(p)).toBe('Laying 21 pieces, rising to a bridge 10 steps up.');
  });

  it('a short stroke says the ramp sentence and counts the flat pieces', () => {
    const p = previewPaintStroke(gap(), column(5, 17), 'track');
    expect(describeStrokePreview(p)).toBe(`Laying 12 pieces — 1 square can't be built: ${bridgeShortNote(10)}`);
  });

  it('an existing straight the stroke lifts is replaced and its raised copy is in the ghost', () => {
    const start = { ...gap(), pieces: [...gap().pieces, { id: 'loose', kind: 'straight' as const, col: 11, row: 1, rotation: 1 as const }] };
    const p = previewPaintStroke(start, column(1, 21), 'track');
    expect(p.replaced).toEqual(['loose']);
    const raised = p.ghost.pieces.find((x) => x.id === 'loose');
    expect(raised && endLevels(raised)).not.toEqual([0, 0]);
    expect(p.under.pieces.some((x) => x.id === 'loose')).toBe(false);
  });
});

describe('a junction off a curve', () => {
  it('is refused red in the preview, with its sentence', () => {
    const road: RoadPiece[] = [
      { id: 'a', kind: 'straight', col: 3, row: 4, rotation: 0 },
      { id: 'b', kind: 'straight', col: 4, row: 3, rotation: 1 },
      { id: 'c', kind: 'curve', col: 4, row: 4, rotation: 3 },
    ];
    const p = previewPaintStroke(board([], road), walk({ col: 6, row: 4 }, 'WW'), 'road');
    expect(p.refused).toContainEqual({ col: 4, row: 4 });
    expect(describeStrokePreview(p).endsWith("— 1 square can't be built: A side road can only leave a straight stretch of road.")).toBe(true);
  });
});

