import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { bridgeDeckIds, bridgeIssues, bridgesOf, clearanceOver } from './bridges';
import { deadEnds, traceLoops, trackNetworks } from './connectivity';
import { levelCrossings } from './crossings';
import { flatReason, withEndLevels } from './grade';
import { straightRunThrough } from './stations';
import { bridgeEight, gradeLine, makeLayout, must, roadHumpLayout, trackOverRoad, ySiding } from './testLayouts';
import type { Layout, RoadPiece, Rotation, TrackPiece } from './types';
import { validateLayout } from './validate';

const straight = (id: string, col: number, row: number, rotation: Rotation, level?: number, rise = 0): TrackPiece => {
  const piece: TrackPiece = { id, kind: 'straight', col, row, rotation };
  return level === undefined ? piece : withEndLevels(piece, level, level + rise);
};

/** A cross at (3, 3) on a 7 × 7 board with arms to both edges: `lower` runs west to east, `deck` north to south at `level`. */
function crossing(level: number, rise = 0, lowerLevel = 0): Layout {
  const lower: TrackPiece[] = [0, 1, 2, 3, 4, 5, 6].map((col) => straight(`l${col}`, col, 3, 0));
  const arms: TrackPiece[] = [0, 1, 2, 4, 5, 6].map((row) => straight(`d${row}`, 3, row, 1));
  const deck = straight('deck', 3, 3, 1, level, rise);
  const low = lowerLevel > 0 ? lower.map((p) => (p.id === 'l3' ? withEndLevels(p, lowerLevel, lowerLevel) : p)) : lower;
  return makeLayout([...low, ...arms, deck], 7, 7);
}

const road = (id: string, col: number, row: number): RoadPiece => ({ id, kind: 'straight', col, row, rotation: 1 });
const bridgeCodes = (layout: Layout): string[] => bridgeIssues(layout).map((i) => i.message);

/** `bridgeEight()` with its upper line flattened onto the ground: every piece joins up, the two lines cross at one height. */
function flatEight(): Layout {
  const base = bridgeEight();
  return { ...base, pieces: base.pieces.map((p) => withEndLevels(p, 0, 0)) };
}

/** `bridgeEight()` with the piece `id` changed by `change`. */
const editedEight = (id: string, change: (piece: TrackPiece) => TrackPiece): Layout => {
  const base = bridgeEight();
  return { ...base, pieces: base.pieces.map((p) => (p.id === id ? change(p) : p)) };
};

/** A west–east line along row 3 with a road crossing at column 3 and the line's middle at `level`. */
function overRoad(level: number, rise = 0): Layout {
  const pieces = [1, 2, 3, 4, 5].map((col) => straight(`t${col}`, col, 3, 0, col === 3 ? level : undefined, col === 3 ? rise : 0));
  return makeLayout(pieces, 7, 7, [], undefined, [road('r', 3, 3)]);
}

describe('bridgesOf and the checker on the test layouts', () => {
  it('bridgeEight reports nothing and holds one bridge over track', () => {
    const layout = bridgeEight();
    expect(layout.pieces).toHaveLength(88);
    expect(validateLayout(layout)).toEqual([]);
    expect(bridgesOf(layout)).toEqual([{ col: 11, row: 11, deckLayer: 'track', deckId: 'b8-up-11', underLayer: 'track', underId: 'b8-low-11' }]);
  });

  it('trackOverRoad reports nothing and holds one bridge over a road', () => {
    const layout = trackOverRoad();
    expect(validateLayout(layout)).toEqual([]);
    expect(bridgesOf(layout)).toEqual([{ col: 7, row: 0, deckLayer: 'track', deckId: 'o-top-7', underLayer: 'road', underId: 'ro-0' }]);
  });

  it('old layouts report no bridge issue and hold no bridge', () => {
    for (const layout of [ySiding(), gradeLine(), roadHumpLayout(), sampleLayout]) {
      expect(validateLayout(layout).filter((i) => i.code === 'bridge')).toEqual([]);
      expect(bridgesOf(layout)).toEqual([]);
    }
  });
});

describe('the clearance rule', () => {
  it('names ten steps over track and five over a road', () => {
    expect(clearanceOver('track')).toBe(10);
    expect(clearanceOver('road')).toBe(5);
  });

  it('refuses a deck at 9 over track and accepts one at 10', () => {
    const low = bridgeCodes(crossing(9));
    expect(low).toHaveLength(1);
    expect(low[0]).toContain('10');
    expect(low[0]).toContain('stands 9');
    expect(bridgeCodes(crossing(10))).toEqual([]);
  });

  it('refuses a deck at 4 over a road, accepts 5, and takes 0 as a level crossing', () => {
    const low = bridgeCodes(overRoad(4));
    expect(low).toHaveLength(1);
    expect(low[0]).toContain('5');
    expect(bridgeCodes(overRoad(5))).toEqual([]);
    expect(bridgeCodes(overRoad(0))).toEqual([]);
  });

  it('reports two crossing lines at the same height once, on the later piece, as neither an overlap nor a stray piece', () => {
    const issues = validateLayout(flatEight());
    expect(issues.map((i) => i.code)).toEqual(['bridge']);
    expect(must(issues[0]).id).toBe('b8-up-11');
    expect(must(issues[0]).message).toContain('same height');
  });

  it('refuses a sloping deck over track and over a road', () => {
    const track = bridgeCodes(crossing(10, 1));
    expect(track.some((m) => m.includes('level'))).toBe(true);
    const onRoad = bridgeCodes(overRoad(5, 1));
    expect(onRoad).toHaveLength(1);
    expect(onRoad[0]).toContain('level');
  });

  it('reports raised track under a bridge once, as a grade-piece, with no bridge line', () => {
    const issues = validateLayout(editedEight('b8-low-11', (p) => withEndLevels(p, 1, 1)));
    expect(issues).toHaveLength(1);
    expect(must(issues[0]).code).toBe('grade-piece');
    expect(must(issues[0]).message).toContain('runs under a bridge');
  });

  it('reports a deck with a half step once, as a grade-step', () => {
    const bad = editedEight('b8-up-11', (p) => ({ ...p, level: 10.5 }));
    expect(validateLayout(bad).map((i) => i.code)).toEqual(['grade-step']);
  });
});

describe('what may share a square', () => {
  it('still reports two straights on one axis, a curve and a straight, and a third piece as overlaps', () => {
    const same = makeLayout([straight('a', 1, 1, 0), straight('b', 1, 1, 2)], 4, 4);
    expect(validateLayout(same).map((i) => i.code)).toContain('overlap');
    const mixed = makeLayout([straight('a', 1, 1, 0), { id: 'c', kind: 'curve', col: 1, row: 1, rotation: 0 }], 4, 4);
    expect(validateLayout(mixed).map((i) => i.code)).toContain('overlap');
    const base = bridgeEight();
    const third = { ...base, pieces: [...base.pieces, straight('extra', 11, 11, 0)] };
    const overlaps = validateLayout(third).filter((i) => i.code === 'overlap');
    expect(overlaps.map((i) => i.id)).toEqual(['extra']);
  });

  it('keeps a road off a bridge square between two lines of track', () => {
    const layout = { ...bridgeEight(), road: [road('r', 11, 11)] };
    expect(validateLayout(layout).map((i) => i.code)).toContain('road-on-track');
  });
});

describe('drawing set and flat rule', () => {
  it('draws a deck even while it is too low, and never a raised straight alone on its square', () => {
    expect(bridgeDeckIds(crossing(3)).has('deck')).toBe(true);
    expect(bridgeDeckIds(gradeLine()).size).toBe(0);
  });

  it('names the lower piece of a bridge as under a bridge and a road square as free', () => {
    const layout = bridgeEight();
    expect(flatReason(layout, must(layout.pieces.find((p) => p.id === 'b8-low-11')))).toBe('under-bridge');
    expect(flatReason(layout, must(layout.pieces.find((p) => p.id === 'b8-up-11')))).toBeNull();
    const free = straight('f', 1, 1, 0);
    expect(flatReason(makeLayout([free], 4, 4, [], undefined, [road('r', 1, 1)]), free)).toBeNull();
  });
});

describe('the walkers on a figure-of-eight', () => {
  it('is one network, one loop through both pieces of the bridge square, with no dead end', () => {
    const layout = bridgeEight();
    const networks = trackNetworks(layout);
    expect(networks).toHaveLength(1);
    expect(must(networks[0])).toHaveLength(88);
    expect(deadEnds(layout)).toEqual([]);
    const loops = traceLoops(layout);
    expect(loops).toHaveLength(1);
    const loop = must(loops[0]);
    expect(loop).toHaveLength(88);
    expect(loop).toContain('b8-up-11');
    expect(loop).toContain('b8-low-11');
  });

  it('keeps level crossings to the ground: one under the line, none under a bridge', () => {
    const layout = trackOverRoad();
    expect(levelCrossings(layout).map((c) => [c.col, c.row, c.roadPieceId])).toEqual([[7, 1, 'ro-1']]);
    const eight = bridgeEight();
    const withRoad = { ...eight, road: [road('r', 11, 11)] };
    expect(levelCrossings(withRoad)).toEqual([]);
  });

  it('stops a station run before a bridge square and gives none for a piece on one', () => {
    const layout = bridgeEight();
    expect(straightRunThrough(layout, must(layout.pieces.find((p) => p.id === 'b8-low-11')))).toEqual([]);
    const run = straightRunThrough(layout, must(layout.pieces.find((p) => p.id === 'b8-low-5')));
    expect(run.at(-1)?.id).toBe('b8-low-10');
    expect(run[0]?.id).toBe('b8-low-1');
  });

  it('judges bridgeIssues directly on a layout without road or pieces', () => {
    expect(bridgeIssues({ ...makeLayout([], 4, 4) })).toEqual([]);
    expect(bridgeIssues({ version: 1, name: 'x', board: { cols: 1, rows: 1 } } as unknown as Layout)).toEqual([]);
  });
});
