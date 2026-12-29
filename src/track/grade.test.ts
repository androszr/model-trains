import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { LEVEL_HEIGHT } from './constants';
import { bridgeIssues } from './bridges';
import { endLevels, flatReason, gradeIssues, heightAlong, isRaised, pieceLevel, pieceRise, portLevel, withEndLevels } from './grade';
import { issueCells } from './issues';
import { portsOf } from './pieces';
import { circle, gradedSiding, gradeLine, gradeOval, junction, makeLayout, must, oval, terminusLine, westHill, westLoop, ySiding } from './testLayouts';
import type { Layout, LayoutIssue, Rotation, TrackPiece } from './types';
import { validateLayout } from './validate';

const straight = (id: string, col: number, level?: number, rise?: number, row = 1, rotation: Rotation = 0): TrackPiece => {
  const piece: TrackPiece = { id, kind: 'straight', col, row, rotation };
  if (level !== undefined) piece.level = level;
  if (rise !== undefined) piece.rise = rise;
  return piece;
};
/** A west–east line of straights `a`, `b`, … from column 1 on a 12 × 3 board. */
const line = (...pieces: TrackPiece[]): Layout => makeLayout(pieces, 12, 3);
const codes = (issues: LayoutIssue[]): string[] => issues.map((i) => i.code);

describe('the helpers', () => {
  it('reads a piece without the keys as flat', () => {
    const piece = straight('a', 1);
    expect(pieceLevel(piece)).toBe(0);
    expect(pieceRise(piece)).toBe(0);
    expect(endLevels(piece)).toEqual([0, 0]);
    expect(isRaised(piece)).toBe(false);
    expect(heightAlong(piece, 0.5)).toBe(0);
  });

  it('reads the heights in portsOf order for every rotation of a straight', () => {
    for (const rotation of [0, 1, 2, 3] as const) {
      const piece = straight('a', 1, 1, 1, 1, rotation);
      const [first, second] = portsOf(piece);
      expect(endLevels(piece)).toEqual([1, 2]);
      expect(portLevel(piece, first)).toBe(1);
      expect(portLevel(piece, second)).toBe(2);
    }
  });

  it('gives the level at a turnout port and null for a port the piece lacks', () => {
    const turnout: TrackPiece = { id: 't', kind: 'turnout-left', col: 1, row: 1, rotation: 0 };
    expect(portLevel(turnout, 'W')).toBe(0);
    expect(portLevel(turnout, 'E')).toBe(0);
    expect(portLevel(turnout, 'N')).toBe(0);
    expect(portLevel(turnout, 'S')).toBeNull();
    const raised = { ...turnout, level: 2 };
    expect(portLevel(raised, 'N')).toBe(2);
    expect(portLevel(straight('a', 1, 1, 1), 'N')).toBeNull();
  });

  it('writes level and rise with withEndLevels, omits zeros, removes keys, keeps other fields, never mutates', () => {
    const base = straight('a', 3);
    const snapshot = structuredClone(base);
    expect(withEndLevels(base, 1, 2)).toEqual({ ...base, level: 1, rise: 1 });
    expect(withEndLevels(base, 0, 1)).toEqual({ ...base, rise: 1 });
    expect(withEndLevels(base, 2, 2)).toEqual({ ...base, level: 2 });
    const flat = withEndLevels({ ...base, level: 2, rise: -1 }, 0, 0);
    expect(flat).toEqual(base);
    expect('level' in flat).toBe(false);
    expect('rise' in flat).toBe(false);
    expect(withEndLevels(base, 3, 2).rise).toBe(-1);
    expect(base).toEqual(snapshot);
  });

  it('measures heightAlong at 0, half, 1 and clamps outside', () => {
    const piece = straight('a', 1, 2, 1);
    expect(heightAlong(piece, 0)).toBeCloseTo(2 * LEVEL_HEIGHT, 12);
    expect(heightAlong(piece, 0.5)).toBeCloseTo(2.5 * LEVEL_HEIGHT, 12);
    expect(heightAlong(piece, 1)).toBeCloseTo(3 * LEVEL_HEIGHT, 12);
    expect(heightAlong(piece, -3)).toBeCloseTo(2 * LEVEL_HEIGHT, 12);
    expect(heightAlong(piece, 9)).toBeCloseTo(3 * LEVEL_HEIGHT, 12);
  });
});

describe('the slope rules', () => {
  it('finds nothing wrong with a sound sloped run', () => {
    expect(validateLayout(gradeLine())).toEqual([]);
  });

  it('refuses a slope that is too steep, not whole, below the table or above the top', () => {
    expect(codes(gradeIssues(line(straight('a', 1, 0, 2))))).toEqual(['grade-step']);
    expect(codes(gradeIssues(line(straight('a', 1, 0, 0.5))))).toEqual(['grade-step']);
    expect(codes(gradeIssues(line(straight('a', 1, -1, 0))))).toEqual(['grade-step']);
    expect(codes(gradeIssues(line(straight('a', 1, 12, 1))))).toEqual(['grade-step']);
    expect(gradeIssues(line(straight('a', 1, 0, 2)))[0]?.message).toMatch(/at most one step per square/);
  });

  it('refuses a raised curve and a sloped turnout', () => {
    const curved = makeLayout(circle(0, 0).map((p, i) => (i === 0 ? { ...p, level: 1 } : p)), 3, 3);
    const found = gradeIssues(curved).filter((i) => i.code === 'grade-piece');
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toMatch(/is a curve.*lie flat/);
    const siding = ySiding();
    const points = makeLayout(siding.pieces.map((p) => (p.id === 'ys-t' ? { ...p, rise: 1 } : p)), 14, 6);
    expect(gradeIssues(points).map((i) => [i.code, i.id])).toContainEqual(['grade-piece', 'ys-t']);
  });

  it('refuses a sloped straight a station names', () => {
    const base = terminusLine();
    const layout = { ...base, pieces: base.pieces.map((p) => (p.id === 'tl-1' ? { ...p, level: 1 } : p)) };
    const found = gradeIssues(layout).filter((i) => i.code === 'grade-piece');
    expect(found.map((i) => i.id)).toEqual(['tl-1']);
    expect(found[0]?.message).toMatch(/platform/);
  });

  it('judges a raised straight with a road on its square by the bridge rule, not as a grade-piece', () => {
    const layout = makeLayout([straight('a', 1), straight('b', 2, 1, 0), straight('c', 3)], 5, 3, [], undefined, [
      { id: 'r', kind: 'straight', col: 2, row: 1, rotation: 1 },
    ]);
    expect(gradeIssues(layout).filter((i) => i.code === 'grade-piece')).toEqual([]);
    const found = bridgeIssues(layout);
    expect(found.map((i) => i.id)).toEqual(['b']);
    expect(found[0]?.message).toMatch(/too low/);
  });

  it('refuses a sloped tunnel piece', () => {
    const layout: Layout = { ...makeLayout(westLoop().map((p) => (p.id === 'w-6' ? { ...p, level: 1 } : p)), 6, 11), hill: westHill() };
    const found = gradeIssues(layout).filter((i) => i.code === 'grade-piece');
    expect(found.map((i) => i.id)).toEqual(['w-6']);
    expect(found[0]?.message).toMatch(/tunnel/);
  });

  it('reports two joined ports at different heights once, naming both pieces', () => {
    const found = gradeIssues(line(straight('a', 1, 0, 1), straight('b', 2, 0, 0)));
    expect(found).toHaveLength(1);
    expect(found[0]?.code).toBe('grade-join');
    expect(found[0]?.message).toContain('"a"');
    expect(found[0]?.message).toContain('"b"');
  });

  it('refuses a raised loose end and accepts a flat one', () => {
    const raised = gradeIssues(line(straight('a', 1, 1, 0)));
    expect(raised.length).toBeGreaterThan(0);
    expect(raised.every((i) => i.code === 'grade-join' && /mid-air/.test(i.message))).toBe(true);
    expect(gradeIssues(line(straight('a', 1), straight('b', 2)))).toEqual([]);
  });

  it('allows a raised level crest between matching slopes', () => {
    expect(gradeIssues(line(straight('a', 1, 0, 1), straight('b', 2, 1, 1), straight('c', 3, 2, 0), straight('d', 4, 2, -1), straight('e', 5, 1, -1)))).toEqual([]);
  });

  it('reports a bad step once, with no extra join against its flat neighbour', () => {
    const found = gradeIssues(line(straight('a', 1, 0, 2), straight('b', 2)));
    expect(codes(found)).toEqual(['grade-step']);
  });

  it('lights the piece\'s own square for every new issue', () => {
    const layout = line(straight('a', 1, 0, 2), straight('b', 2, 1, 0), straight('c', 3), { id: 'd', kind: 'curve', col: 4, row: 1, rotation: 0, level: 1 });
    const found = gradeIssues(layout);
    expect(new Set(codes(found))).toEqual(new Set(['grade-step', 'grade-join', 'grade-piece']));
    for (const issue of found) {
      const piece = layout.pieces.find((p) => p.id === issue.id);
      expect(issueCells(layout, issue)).toEqual([{ col: piece?.col, row: piece?.row }]);
    }
  });

  it('finds nothing in a layout stored before slopes', () => {
    for (const layout of [makeLayout(circle(0, 0), 3, 3), makeLayout(junction(), 8, 6), ySiding(), terminusLine(), makeLayout(oval(0, 0, 3), 6, 3)]) {
      expect(gradeIssues(layout)).toEqual([]);
    }
  });

  it('accepts the graded siding, the graded oval and the shipped map', () => {
    expect(validateLayout(gradedSiding())).toEqual([]);
    expect(validateLayout(gradeOval())).toEqual([]);
    expect(validateLayout(sampleLayout)).toEqual([]);
  });

  it('tolerates a layout it cannot read', () => {
    expect(gradeIssues({ pieces: 'nope' } as unknown as Layout)).toEqual([]);
    expect(gradeIssues({ pieces: [null, 3, { id: 'x', level: 'a' }] } as unknown as Layout).map((i) => i.code)).toEqual(['grade-step']);
  });
});

describe('flatReason', () => {
  it('names why a piece must lie flat, and is null for a free straight', () => {
    const free = straight('a', 1);
    expect(flatReason(line(free), free)).toBeNull();
    const curve: TrackPiece = { id: 'c', kind: 'curve', col: 2, row: 1, rotation: 0 };
    const points: TrackPiece = { id: 't', kind: 'turnout-left', col: 3, row: 1, rotation: 0 };
    expect(flatReason(line(free, curve, points), curve)).toBe('not-straight');
    expect(flatReason(line(free, curve, points), points)).toBe('not-straight');
    const platform = { ...line(free), structures: [{ id: 's', kind: 'station' as const, name: 'S', pieceIds: ['a'], side: 'S' as const }] };
    expect(flatReason(platform, free)).toBe('platform');
    const crossing = { ...line(free), road: [{ id: 'r', kind: 'straight' as const, col: 1, row: 1, rotation: 1 as const }] };
    expect(flatReason(crossing, free)).toBeNull();
    const under = straight('under', 1, 0, 0, 1, 1);
    const over = straight('over', 1, 10, 0);
    expect(flatReason(line(over, under), under)).toBe('under-bridge');
    expect(flatReason(line(over, under), over)).toBeNull();
    const loop = westLoop();
    const bore = { ...makeLayout(loop, 6, 11), hill: westHill() };
    expect(flatReason(bore, must(loop.find((p) => p.id === 'w-6')))).toBe('tunnel');
  });

  it('agrees with the checker: a raised piece the rule refuses gets a grade-piece line', () => {
    const raised = straight('a', 1, 1, 0, 1, 1);
    const layout = line(straight('over', 1, 10, 0), raised);
    expect(flatReason(layout, raised)).toBe('under-bridge');
    expect(codes(gradeIssues(layout))).toContain('grade-piece');
  });
});
