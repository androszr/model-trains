import { describe, expect, it } from 'vitest';
import type { Cell } from '../track/geometry';
import { endLevels, gradeIssues, roadGradeIssues, roadPortLevel, withEndLevels } from '../track/grade';
import { makeLayout, must, roadHumpLayout } from '../track/testLayouts';
import type { Heading, Layout, RoadPiece, Rotation, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';
import { applyTool } from './edit';
import { isWholeSwap } from './empty';
import {
  BOTTOM_NOTE,
  bridgeShortNote,
  FORECOURT_FLAT_NOTE,
  NO_ROAD_NOTE,
  NOT_STRAIGHT_ROAD_NOTE,
  previewSlope,
  ROAD_SLOPE_HINT,
  SLOPE_HINT,
  slopeRun,
  slopeSpan,
  TOP_NOTE,
  describeSlopePreview,
  type SlopeMode,
} from './slope';

/** `n` road straights along row 1 from column 1 (rotation 0 or 2), or down column 1 from row 1 (1 or 3). */
function roadLine(n: number, rotation: Rotation = 0, extra: Partial<RoadPiece> = {}): Layout {
  const across = rotation % 2 === 0;
  const road: RoadPiece[] = Array.from({ length: n }, (_, i) => ({
    id: `q-${i}`,
    kind: 'straight',
    col: across ? i + 1 : 1,
    row: across ? 1 : i + 1,
    rotation,
    ...extra,
  }));
  return across ? makeLayout([], n + 2, 3, [], undefined, road) : makeLayout([], 3, n + 2, [], undefined, road);
}

const cellsOf = (layout: Layout): Cell[] => (layout.road ?? []).map((p) => ({ col: p.col, row: p.row }));

/** The heights at each joint, west to east (or north to south): both ends of every road piece, in order. */
function joints(layout: Layout): number[] {
  const ordered = [...(layout.road ?? [])].sort((a, b) => a.col - b.col || a.row - b.row);
  const [low, high]: [Heading, Heading] = must(ordered[0]).rotation % 2 === 0 ? ['W', 'E'] : ['N', 'S'];
  return [...ordered.map((p) => must(roadPortLevel(p, low))), must(roadPortLevel(must(ordered.at(-1)), high))];
}

/** Applies `mode` over the whole road line, `times` times, each from the last result. */
function repeat(start: Layout, mode: SlopeMode, times: number): Layout {
  let layout = start;
  for (let i = 0; i < times; i += 1) {
    const cells = cellsOf(layout);
    const span = slopeSpan(layout, must(cells[0]), must(cells.at(-1)), 'road');
    layout = slopeRun(layout, span.cells, span.axis, mode, 'road').layout;
  }
  return layout;
}

describe('the Slope rule on the road layer', () => {
  it('takes its axis from the road straight on the press square, not from track', () => {
    const track: TrackPiece = { id: 't', kind: 'straight', col: 2, row: 2, rotation: 1 };
    const layout = makeLayout([track], 8, 5, [], undefined, [{ id: 'q', kind: 'straight', col: 2, row: 2, rotation: 0 }]);
    expect(slopeSpan(layout, { col: 2, row: 2 }, { col: 2, row: 4 }, 'road').axis).toBe('row');
    expect(slopeSpan(layout, { col: 2, row: 2 }, { col: 2, row: 4 }, 'track').axis).toBe('col');
  });

  it('raises a flat six-piece road as a ramp, a top and a ramp, three more raises build the hump, a fourth is refused', () => {
    const flat = roadLine(6);
    const once = repeat(flat, 'raise', 1);
    expect(joints(once)).toEqual([0, 1, 1, 1, 1, 1, 0]);
    expect(validateLayout(once)).toEqual([]);
    const thrice = repeat(flat, 'raise', 3);
    expect(joints(thrice)).toEqual([0, 1, 2, 3, 2, 1, 0]);
    expect(validateLayout(thrice)).toEqual([]);
    const span = slopeSpan(thrice, must(cellsOf(thrice)[0]), must(cellsOf(thrice).at(-1)), 'road');
    const fourth = slopeRun(thrice, span.cells, span.axis, 'raise', 'road');
    expect(fourth.layout).toBe(thrice);
    expect(fourth.note).toBe(TOP_NOTE);
  });

  it('lowers back to flat with no keys left, and a further lower is refused', () => {
    const flat = roadLine(6);
    const down = repeat(repeat(flat, 'raise', 3), 'lower', 3);
    expect(joints(down)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    for (const piece of down.road ?? []) {
      expect(piece).not.toHaveProperty('level');
      expect(piece).not.toHaveProperty('rise');
    }
    const span = slopeSpan(down, must(cellsOf(down)[0]), must(cellsOf(down).at(-1)), 'road');
    const again = slopeRun(down, span.cells, span.axis, 'lower', 'road');
    expect(again.layout).toBe(down);
    expect(again.note).toBe(BOTTOM_NOTE);
  });

  it('gives the same joints for rotations 0 and 2 and the same as track on an equal stretch', () => {
    const a = repeat(roadLine(6, 0), 'raise', 2);
    const b = repeat(roadLine(6, 2), 'raise', 2);
    expect(joints(a)).toEqual(joints(b));
    expect(joints(a)).toEqual([0, 1, 2, 2, 2, 1, 0]);
    const across = repeat(roadLine(6, 1), 'raise', 2);
    expect(joints(across)).toEqual(joints(a));
    // The track rule on the same squares.
    const trackPieces: TrackPiece[] = (roadLine(6).road ?? []).map((p) => ({ id: p.id, kind: 'straight', col: p.col, row: p.row, rotation: 0 }));
    let track = makeLayout(trackPieces, 8, 3);
    for (let i = 0; i < 2; i += 1) {
      const span = slopeSpan(track, must(cellsOf(roadLine(6))[0]), must(cellsOf(roadLine(6)).at(-1)));
      track = slopeRun(track, span.cells, span.axis, 'raise').layout;
    }
    expect(track.pieces.map((p) => endLevels(p)[0])).toEqual(joints(a).slice(0, 6));
  });

  it('pins an end to a raised road neighbour so the ramp down to ground meets it without a join issue', () => {
    const base = roadHumpLayout();
    // Slope the three flat pieces rh-7 .. rh-9 down from the raised end of rh-6? rh-6 ends at 0, so raise first.
    const raisedNeighbour = { ...base, road: (base.road ?? []).map((p) => (p.id === 'rh-6' ? withEndLevels(p, 1, 2) : p.id === 'rh-7' ? withEndLevels(p, 2, 2) : p)) };
    const span = slopeSpan(raisedNeighbour, { col: 9, row: 4 }, { col: 10, row: 4 }, 'road');
    const out = slopeRun(raisedNeighbour, span.cells, span.axis, 'lower', 'road');
    // rh-8 and rh-9 take a ramp from rh-7's height (2) down to the ground at the loose end.
    const eight = must(out.layout.road?.find((p) => p.id === 'rh-8'));
    expect(roadPortLevel(eight, 'W')).toBe(2);
    expect(out.refused).toEqual([]);
    expect(roadGradeIssues(out.layout).filter((i) => i.code === 'grade-join' && i.message.includes('different'))).toEqual([]);
  });

  it('refuses a too-short bridge over a line, a forecourt street, a bend, a tee, a car park, a cross straight and grass, naming each', () => {
    const track: TrackPiece = { id: 't', kind: 'straight', col: 3, row: 1, rotation: 1 };
    const base = roadLine(5);
    const withTrack = { ...base, pieces: [track] };
    const crossing = slopeRun(withTrack, cellsOf(withTrack), 'row', 'raise', 'road');
    expect(crossing.layout).toBe(withTrack);
    expect(crossing.note).toBe(bridgeShortNote(10, 'track'));
    expect(crossing.refused).toEqual([{ col: 3, row: 1 }]);

    const platform: TrackPiece[] = [2, 3, 4].map((c) => ({ id: `p${c}`, kind: 'straight', col: c, row: 0, rotation: 0 }));
    const station = { id: 'st', kind: 'station' as const, name: 'S', pieceIds: ['p2', 'p3', 'p4'], side: 'S' as const };
    const street = makeLayout(platform, 8, 5, [], [station], roadLine(5).road?.map((p) => ({ ...p, row: 2 })));
    const forecourt = slopeRun(street, cellsOf(street), 'row', 'raise', 'road');
    expect(forecourt.layout).toBe(street);
    expect(forecourt.note).toBe(FORECOURT_FLAT_NOTE);

    for (const kind of ['curve', 'tee', 'car-park'] as const) {
      const bad = { ...base, road: (base.road ?? []).map((p, i) => (i === 2 ? { ...p, kind } : p)) };
      const out = slopeRun(bad, cellsOf(bad), 'row', 'raise', 'road');
      expect(out.layout).toBe(bad);
      expect(out.note).toBe(NOT_STRAIGHT_ROAD_NOTE);
      expect(out.refused).toEqual([{ col: 3, row: 1 }]);
    }
    const across = { ...base, road: (base.road ?? []).map((p, i) => (i === 2 ? { ...p, rotation: 1 as Rotation } : p)) };
    expect(slopeRun(across, cellsOf(across), 'row', 'raise', 'road').note).toBe(NOT_STRAIGHT_ROAD_NOTE);

    const grass = slopeRun(base, [{ col: 1, row: 2 }], 'row', 'raise', 'road');
    expect(grass.layout).toBe(base);
    expect(grass.note).toBe(NO_ROAD_NOTE);
  });

  it('keeps track, structures, scenery and hill by reference and replaces only changed road pieces, never mutating', () => {
    const start = roadLine(6);
    const snapshot = structuredClone(start);
    const span = slopeSpan(start, { col: 1, row: 1 }, { col: 6, row: 1 }, 'road');
    const out = slopeRun(start, [...span.cells].slice(1, 5), span.axis, 'raise', 'road');
    expect(out.layout).not.toBe(start);
    expect(out.layout.pieces).toBe(start.pieces);
    expect(out.layout.scenery).toBe(start.scenery);
    expect(out.layout.structures).toBe(start.structures);
    expect(out.layout.hill).toBe(start.hill);
    expect(out.layout.road?.[0]).toBe(start.road?.[0]);
    expect(out.layout.road?.[5]).toBe(start.road?.[5]);
    expect(start).toEqual(snapshot);
    expect(isWholeSwap(start, out.layout)).toBe(false);
  });

  it('never touches track heights on the road layer, nor road heights on the track layer', () => {
    const track: TrackPiece[] = [1, 2, 3, 4].map((c) => ({ id: `t${c}`, kind: 'straight', col: c, row: 3, rotation: 0 }));
    const layout = makeLayout(track, 8, 5, [], undefined, roadLine(4).road);
    const roadOut = slopeRun(layout, cellsOf(layout), 'row', 'raise', 'road');
    expect(roadOut.layout.pieces).toBe(layout.pieces);
    expect(gradeIssues(roadOut.layout)).toEqual([]);
    const trackCells = track.map((p) => ({ col: p.col, row: p.row }));
    const trackOut = slopeRun(layout, trackCells, 'row', 'raise', 'track');
    expect(trackOut.layout.road).toBe(layout.road);
    expect(trackOut.layout.pieces).not.toBe(layout.pieces);
  });

  it('previews the changed road pieces as the ghost, takes them out of what is under it and counts them', () => {
    const start = roadLine(6);
    const preview = previewSlope(start, { col: 1, row: 1 }, { col: 6, row: 1 }, 'raise', 'road');
    expect(preview.laid).toBe(6);
    expect(preview.ghost.road).toHaveLength(6);
    expect(preview.ghost.pieces).toEqual([]);
    expect(preview.under.road).toEqual([]);
    expect(preview.replaced).toEqual(['q-0', 'q-1', 'q-2', 'q-3', 'q-4', 'q-5']);
    expect(preview.result.layout.road).toEqual([...(preview.under.road ?? []), ...(preview.ghost.road ?? [])].sort((a, b) => a.id.localeCompare(b.id)));
    expect(describeSlopePreview(preview, 'raise')).toBe('Raising 6 pieces — the top will be 1 step up.');
  });

  it('describes a six-piece raise as in the plan', () => {
    const start = roadLine(8);
    const preview = previewSlope(start, { col: 2, row: 1 }, { col: 7, row: 1 }, 'raise', 'road');
    expect(describeSlopePreview(preview, 'raise')).toBe('Raising 6 pieces — the top will be 1 step up.');
  });

  it('a tap with Slope on the road layer gives the road hint, on the track layer the track hint', () => {
    const layout = roadLine(3);
    const road = applyTool(layout, 'slope', { col: 2, row: 1 }, undefined, 'road');
    expect(road.layout).toBe(layout);
    expect(road.note).toBe(ROAD_SLOPE_HINT);
    expect(applyTool(layout, 'slope', { col: 2, row: 1 }, undefined, 'track').note).toBe(SLOPE_HINT);
  });
});
