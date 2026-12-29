import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { endLevels, gradeIssues, roadFlatReason, roadGradeIssues, roadPortLevel, withEndLevels } from './grade';
import { issueCells } from './issues';
import { roadPortsOf } from './pieces';
import { gradeLine, gradeOval, makeLayout, must, oval, roadHumpLayout } from './testLayouts';
import type { Layout, LayoutIssue, RoadPiece, RoadPieceKind, Rotation, TrackPiece } from './types';
import { validateLayout } from './validate';

const road = (id: string, col: number, level?: number, rise?: number, row = 1, rotation: Rotation = 0, kind: RoadPieceKind = 'straight'): RoadPiece => {
  const piece: RoadPiece = { id, kind, col, row, rotation };
  if (level !== undefined) piece.level = level;
  if (rise !== undefined) piece.rise = rise;
  return piece;
};
const withRoad = (...pieces: RoadPiece[]): Layout => makeLayout([], 12, 4, [], undefined, pieces);
const codes = (issues: LayoutIssue[]): string[] => issues.map((i) => i.code);

describe('roadPortLevel', () => {
  it('reads a road piece without the keys as flat on each of its ports and null on a port it lacks', () => {
    const cases: [RoadPieceKind, number][] = [['straight', 2], ['curve', 2], ['tee', 3], ['car-park', 1], ['car-park-annex', 0]];
    for (const [kind, count] of cases) {
      const piece = road('r', 1, undefined, undefined, 1, 0, kind);
      const ports = roadPortsOf(piece);
      expect(ports).toHaveLength(count);
      for (const port of ports) expect(roadPortLevel(piece, port)).toBe(0);
      for (const port of ['N', 'E', 'S', 'W'] as const) if (!ports.includes(port)) expect(roadPortLevel(piece, port)).toBeNull();
    }
  });

  it('follows roadPortsOf order on a sloped straight in all four rotations', () => {
    for (const rotation of [0, 1, 2, 3] as const) {
      const piece = road('r', 1, 1, 1, 1, rotation);
      const [first, second] = roadPortsOf(piece);
      expect(roadPortLevel(piece, must(first))).toBe(1);
      expect(roadPortLevel(piece, must(second))).toBe(2);
    }
  });

  it('keeps sidewalks and omits zero keys under withEndLevels on a road piece', () => {
    const base: RoadPiece = { ...road('r', 1), sidewalks: true };
    expect(withEndLevels(base, 1, 2)).toEqual({ ...base, level: 1, rise: 1 });
    expect(withEndLevels({ ...base, level: 2, rise: -1 }, 0, 0)).toEqual(base);
    expect(endLevels(withEndLevels(base, 2, 1))).toEqual([2, 1]);
  });
});

describe('roadGradeIssues', () => {
  it('is clean on the hump layout', () => {
    expect(validateLayout(roadHumpLayout())).toEqual([]);
  });

  it('reports grade-step in road words for a rise of 2, 0.5, a negative level or a climb out of range', () => {
    for (const piece of [road('a', 1, undefined, 2), road('a', 1, undefined, 0.5), road('a', 1, -1), road('a', 1, 12, 1)]) {
      const issues = roadGradeIssues(withRoad(piece));
      expect(codes(issues)).toEqual(['grade-step']);
      expect(must(issues[0]).message.startsWith('Road piece')).toBe(true);
    }
  });

  it('reports grade-piece for a raised bend, junction, car park and annex', () => {
    const cases: [RoadPieceKind, string][] = [['curve', 'bend'], ['tee', 'junction'], ['car-park', 'car park'], ['car-park-annex', 'car park']];
    for (const [kind, word] of cases) {
      const issues = roadGradeIssues(withRoad({ ...road('a', 3, 1, undefined, 1, 0, kind) }));
      expect(codes(issues)).toContain('grade-piece');
      expect(must(issues.find((i) => i.code === 'grade-piece')).message).toContain(word);
    }
  });

  it('reports a raised road across track once, and raised track under flat road once', () => {
    const track: TrackPiece = { id: 't', kind: 'straight', col: 3, row: 1, rotation: 1 };
    const raisedRoad = makeLayout([track], 8, 4, [], undefined, [road('a', 3, 1, 0, 1, 0)]);
    // A raised road over flat track is judged by the bridge rule (plan 13): too low a bridge, said once, and no grade-piece.
    expect(validateLayout(raisedRoad).filter((i) => i.code === 'grade-piece')).toEqual([]);
    const issues = validateLayout(raisedRoad).filter((i) => i.code === 'bridge');
    expect(issues).toHaveLength(1);
    expect(must(issues[0]).message).toContain('10');
    expect(must(issues[0]).message.startsWith('Road piece')).toBe(true);

    const raisedTrack = makeLayout([{ ...track, level: 1 }], 8, 4, [], undefined, [road('a', 3, undefined, undefined, 1, 0)]);
    // Raised track over a road is judged by the bridge rule (plan 12): too low a bridge, said once.
    const track2 = validateLayout(raisedTrack).filter((i) => i.code === 'bridge');
    expect(track2).toHaveLength(1);
    expect(must(track2[0]).message.startsWith('Track piece')).toBe(true);
    expect(roadGradeIssues(raisedTrack)).toEqual([]);
  });

  it("reports a raised road straight on a station's forecourt", () => {
    const track: TrackPiece[] = [1, 2, 3].map((c) => ({ id: `s${c}`, kind: 'straight', col: c, row: 1, rotation: 0 }));
    const layout = makeLayout(track, 8, 4, [], [{ id: 'st', kind: 'station', name: 'S', pieceIds: ['s1', 's2', 's3'], side: 'S' }], [road('a', 2, 1, 0, 3)]);
    expect(roadFlatReason(layout, must(layout.road?.[0]))).toBe('forecourt');
    const issues = roadGradeIssues(layout);
    expect(issues.map((i) => i.code)).toEqual(['grade-piece']);
    expect(must(issues[0]).message).toContain("station's street");
  });

  it('reports exactly one grade-join naming both pieces where two roads meet at different heights', () => {
    const issues = roadGradeIssues(withRoad(road('a', 1), road('b', 2, 1)));
    const joins = issues.filter((i) => i.code === 'grade-join' && i.message.includes('different heights'));
    expect(joins).toHaveLength(1);
    expect(must(joins[0]).message).toContain('"a"');
    expect(must(joins[0]).message).toContain('"b"');
  });

  it('reports a raised loose end as mid-air, on grass and at the board edge, and a flat one not at all', () => {
    expect(roadGradeIssues(withRoad(road('a', 3, 1, 0))).filter((i) => i.message.includes('mid-air')).length).toBeGreaterThan(0);
    const edge = roadGradeIssues(makeLayout([], 3, 3, [], undefined, [road('a', 0, 0, 1, 1), road('b', 1, 1, 0, 1), road('c', 2, 1, 0, 1)]));
    expect(edge.some((i) => i.message.includes('"c"') && i.message.includes('mid-air'))).toBe(true);
    expect(roadGradeIssues(withRoad(road('a', 3), road('b', 4)))).toEqual([]);
  });

  it('reports a raised straight beside a flat tee that meets it', () => {
    const issues = roadGradeIssues(withRoad(road('a', 1, 1, 0), road('t', 2, undefined, undefined, 1, 0, 'tee')));
    expect(issues.some((i) => i.code === 'grade-join' && i.message.includes('different heights'))).toBe(true);
  });

  it('adds no join issue next to a piece already reported as a step problem', () => {
    const issues = roadGradeIssues(withRoad(road('a', 1, undefined, 2), road('b', 2)));
    expect(codes(issues)).toEqual(['grade-step']);
  });

  it('returns each flat reason and null for a free straight', () => {
    const track: TrackPiece = { id: 't', kind: 'straight', col: 3, row: 1, rotation: 1 };
    const layout = makeLayout([track], 8, 4, [], undefined, [road('c', 3), road('curve', 5, undefined, undefined, 1, 0, 'curve'), road('free', 6)]);
    const byId = (id: string): RoadPiece => must(layout.road?.find((r) => r.id === id));
    expect(roadFlatReason(layout, byId('c'))).toBeNull();
    const under = makeLayout([{ ...track, level: 3 }], 8, 4, [], undefined, [road('c', 3)]);
    expect(roadFlatReason(under, must(under.road?.[0]))).toBe('under-bridge');
    expect(roadFlatReason(layout, byId('curve'))).toBe('not-straight');
    expect(roadFlatReason(layout, byId('free'))).toBeNull();
  });

  it("lights each road issue's own square", () => {
    const layout = withRoad(road('a', 1), road('b', 2, 1, 0), road('c', 5, undefined, 2));
    const issues = roadGradeIssues(layout);
    expect(issues.length).toBeGreaterThan(0);
    for (const issue of issues) {
      const piece = must(layout.road?.find((r) => r.id === issue.id));
      expect(issueCells(layout, issue)).toEqual([{ col: piece.col, row: piece.row }]);
    }
  });

  it('tolerates a layout without a road key and finds no road issue on the shipped map or the track grade layouts', () => {
    expect(roadGradeIssues(makeLayout(oval(0, 0, 2)))).toEqual([]);
    for (const layout of [sampleLayout, gradeLine(), gradeOval()]) expect(roadGradeIssues(layout)).toEqual([]);
    expect(gradeIssues(roadHumpLayout())).toEqual([]);
  });
});
