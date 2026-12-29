import { describe, expect, it } from 'vitest';
import { MAX_TRACK_LEVEL } from '../track/constants';
import type { Cell } from '../track/geometry';
import { endLevels, gradeIssues, portLevel, withEndLevels } from '../track/grade';
import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import { gradeLine, gradedSiding, makeLayout, must, westHill, westLoop } from '../track/testLayouts';
import type { Heading, Layout, Rotation, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';
import { isWholeSwap } from './empty';
import {
  BOTTOM_NOTE,
  bridgeShortNote,
  describeSlopePreview,
  ENDS_APART_NOTE,
  NO_TRACK_NOTE,
  NOT_STRAIGHT_NOTE,
  PLATFORM_FLAT_NOTE,
  previewSlope,
  SLOPE_HINT,
  SLOPE_MODES,
  slopeRun,
  slopeSpan,
  TOP_NOTE,
  TUNNEL_FLAT_NOTE,
  type SlopeMode,
} from './slope';

/** `n` straights along row 1 from column 1 (rotation 0 or 2), or down column 1 from row 1 (rotation 1 or 3). */
function line(n: number, rotation: Rotation = 0): Layout {
  const across = rotation % 2 === 0;
  const pieces: TrackPiece[] = Array.from({ length: n }, (_, i) => ({
    id: `p-${i}`,
    kind: 'straight',
    col: across ? i + 1 : 1,
    row: across ? 1 : i + 1,
    rotation,
  }));
  return across ? makeLayout(pieces, n + 2, 3) : makeLayout(pieces, 3, n + 2);
}

const cellsOf = (layout: Layout): Cell[] => layout.pieces.map((p) => ({ col: p.col, row: p.row }));
const sloper = (layout: Layout) => (mode: SlopeMode, from: Cell = cellsOf(layout)[0] as Cell, to: Cell = must(cellsOf(layout).at(-1))) => previewSlope(layout, from, to, mode);

/** The heights at each joint, west to east (or north to south): both ends of every piece, in order. */
function joints(layout: Layout): number[] {
  const ordered = [...layout.pieces].sort((a, b) => a.col - b.col || a.row - b.row);
  const [low, high]: [Heading, Heading] = must(ordered[0]).rotation % 2 === 0 ? ['W', 'E'] : ['N', 'S'];
  return [...ordered.map((p) => must(portLevel(p, low))), must(portLevel(must(ordered.at(-1)), high))];
}

/** Applies `mode` over the whole line, `times` times, each from the last result. */
function repeat(start: Layout, mode: SlopeMode, times: number): Layout {
  let layout = start;
  for (let i = 0; i < times; i += 1) {
    const cells = cellsOf(layout);
    const span = slopeSpan(layout, must(cells[0]), must(cells.at(-1)));
    layout = slopeRun(layout, span.cells, span.axis, mode).layout;
  }
  return layout;
}

const issuesOf = (layout: Layout): string[] => gradeIssues(layout).map((i) => i.code);

describe('slopeSpan', () => {
  it('orders the squares west to east whichever way the drag went, along the straight', () => {
    const layout = line(6);
    const forward = slopeSpan(layout, { col: 2, row: 1 }, { col: 5, row: 1 });
    const back = slopeSpan(layout, { col: 5, row: 1 }, { col: 2, row: 1 });
    expect(forward.axis).toBe('row');
    expect(forward.cells.map((c) => c.col)).toEqual([2, 3, 4, 5]);
    expect(back.cells).toEqual(forward.cells);
  });

  it('orders a column north to south and projects drift onto the straight', () => {
    const layout = line(6, 1);
    const span = slopeSpan(layout, { col: 1, row: 5 }, { col: 2, row: 2 });
    expect(span.axis).toBe('col');
    expect(span.cells).toEqual([2, 3, 4, 5].map((row) => ({ col: 1, row })));
  });

  it('on grass the larger change wins, and the squares stay on the table', () => {
    const layout = line(6);
    expect(slopeSpan(layout, { col: 3, row: 0 }, { col: 4, row: 2 }).axis).toBe('col');
    expect(slopeSpan(layout, { col: 3, row: 0 }, { col: 5, row: 1 }).axis).toBe('row');
    const wide = slopeSpan(layout, { col: 5, row: 1 }, { col: 99, row: 1 });
    expect(wide.cells.map((c) => c.col)).toEqual([5, 6, 7]);
  });
});

describe('slopeRun: the heights', () => {
  it('a first Raise on a flat line gives a ramp, a level top and a ramp, and validates', () => {
    const before = line(6);
    const preview = sloper(before)('raise');
    expect(joints(preview.result.layout)).toEqual([0, 1, 1, 1, 1, 1, 0]);
    expect(validateLayout(preview.result.layout)).toEqual([]);
    expect(preview.result.refused).toEqual([]);
  });

  it('each Raise lifts the top a step, and a fourth on six pieces is refused as the top', () => {
    let layout = line(6);
    const tops: number[][] = [];
    for (let i = 0; i < 3; i += 1) {
      layout = repeat(layout, 'raise', 1);
      tops.push(joints(layout));
    }
    expect(tops).toEqual([[0, 1, 1, 1, 1, 1, 0], [0, 1, 2, 2, 2, 1, 0], [0, 1, 2, 3, 2, 1, 0]]);
    const again = sloper(layout)('raise').result;
    expect(again.layout).toBe(layout);
    expect(again.note).toBe(TOP_NOTE);
  });

  it('each Lower brings the top down a step until flat, with no height keys left, then says it is as low as it goes', () => {
    let layout = repeat(line(6), 'raise', 3);
    const seen: number[][] = [];
    for (let i = 0; i < 3; i += 1) {
      layout = repeat(layout, 'lower', 1);
      seen.push(joints(layout));
    }
    expect(seen).toEqual([[0, 1, 2, 2, 2, 1, 0], [0, 1, 1, 1, 1, 1, 0], [0, 0, 0, 0, 0, 0, 0]]);
    for (const piece of layout.pieces) {
      expect('level' in piece).toBe(false);
      expect('rise' in piece).toBe(false);
    }
    const flat = sloper(layout)('lower').result;
    expect(flat.layout).toBe(layout);
    expect(flat.note).toBe(BOTTOM_NOTE);
  });

  it('a long line stops climbing at the highest level', () => {
    const layout = repeat(line(30), 'raise', 20);
    expect(Math.max(...joints(layout))).toBe(MAX_TRACK_LEVEL);
    expect(issuesOf(layout)).toEqual([]);
  });

  it('keeps both outer ends at the height of what joins them: a stretch between 2 and 0 ramps down', () => {
    const base = line(6);
    const ends: Record<string, [number, number]> = { 'p-0': [0, 1], 'p-1': [1, 2] };
    const layout: Layout = { ...base, pieces: base.pieces.map((p) => (ends[p.id] ? withEndLevels(p, ...(ends[p.id] as [number, number])) : p)) };
    const out = previewSlope(layout, { col: 3, row: 1 }, { col: 5, row: 1 }, 'raise').result.layout;
    expect(joints(out)).toEqual([0, 1, 2, 1, 1, 0, 0]);
    expect(issuesOf(out)).toEqual([]);
    expect(validateLayout(out)).toEqual([]);
  });

  it('refuses a stretch whose two ends are too far apart in height', () => {
    const base = line(5);
    const pieces = base.pieces.map((p, i) => (i === 0 ? withEndLevels(p, 4, 4) : p));
    const layout = { ...base, pieces };
    const out = previewSlope(layout, { col: 2, row: 1 }, { col: 4, row: 1 }, 'raise');
    expect(out.result.layout).toBe(layout);
    expect(out.result.note).toBe(ENDS_APART_NOTE);
    expect(out.refused).toHaveLength(3);
  });

  it('gives the same heights whichever way the pieces face', () => {
    const results = ([0, 2] as const).map((rotation) => repeat(line(6, rotation), 'raise', 2));
    const [a, b] = results.map((r) => joints(r));
    expect(a).toEqual(b);
    const cols = ([1, 3] as const).map((rotation) => repeat(line(6, rotation), 'raise', 2));
    expect(joints(must(cols[0]))).toEqual(joints(must(cols[1])));
    expect(joints(must(cols[0]))).toEqual(a);
    for (const layout of [...results, ...cols]) expect(validateLayout(layout)).toEqual([]);
  });

  it('one square: the hint when its ends already match, a ramp between unequal neighbours', () => {
    const flat = line(3);
    const hint = previewSlope(flat, { col: 2, row: 1 }, { col: 2, row: 1 }, 'raise').result;
    expect(hint.layout).toBe(flat);
    expect(hint.note).toBe(SLOPE_HINT);
    const base = line(3);
    const pieces = base.pieces.map((p, i) => (i === 0 ? withEndLevels(p, 1, 1) : p));
    const stepped = { ...base, pieces };
    const out = previewSlope(stepped, { col: 2, row: 1 }, { col: 2, row: 1 }, 'raise').result.layout;
    expect(endLevels(must(out.pieces[1]))).toEqual([1, 0]);
  });

  it('works only on the first piece when two share a square', () => {
    const base = line(4);
    const extra: TrackPiece = { id: 'hidden', kind: 'curve', col: 2, row: 1, rotation: 0 };
    const layout = { ...base, pieces: [...base.pieces, extra] };
    const out = previewSlope(layout, { col: 1, row: 1 }, { col: 4, row: 1 }, 'raise').result.layout;
    expect(out.pieces.find((p) => p.id === 'hidden')).toBe(extra);
    expect(endLevels(must(out.pieces[1]))[0]).toBe(1);
  });
});

describe('slopeRun: the squares that cannot slope', () => {
  it('refuses a curve, a straight across the line, grass and points', () => {
    const base = line(6);
    const curved: Layout = { ...base, pieces: base.pieces.map((p, i) => (i === 2 ? { ...p, kind: 'curve' as const } : p)) };
    const curve = slopeRun(curved, cellsOf(curved), 'row', 'raise');
    expect(curve.layout).toBe(curved);
    expect(curve.note).toBe(NOT_STRAIGHT_NOTE);
    expect(curve.refused).toEqual([{ col: 3, row: 1 }]);

    const across: Layout = { ...base, pieces: base.pieces.map((p, i) => (i === 2 ? { ...p, rotation: 1 as const } : p)) };
    expect(slopeRun(across, cellsOf(across), 'row', 'raise').note).toBe(NOT_STRAIGHT_NOTE);

    const grass = slopeRun(base, [{ col: 5, row: 1 }, { col: 6, row: 1 }, { col: 7, row: 1 }], 'row', 'raise');
    expect(grass.note).toBe(NO_TRACK_NOTE);
    expect(grass.refused).toEqual([{ col: 7, row: 1 }]);

    const points: Layout = { ...base, pieces: base.pieces.map((p, i) => (i === 3 ? { ...p, kind: 'turnout-left' as const } : p)) };
    expect(slopeRun(points, cellsOf(points), 'row', 'raise').note).toBe(NOT_STRAIGHT_NOTE);
  });

  it("refuses a station's straights, a level crossing and the tunnel", () => {
    const base = line(6);
    const station: Layout = { ...base, structures: [{ id: 'st', kind: 'station', name: 'S', pieceIds: ['p-2', 'p-3'], side: 'S' }] };
    const platform = slopeRun(station, cellsOf(station), 'row', 'raise');
    expect(platform.note).toBe(PLATFORM_FLAT_NOTE);
    expect(platform.refused).toHaveLength(2);

    // A road under the line is a bridge square (plan 12): six squares are too short to clear it.
    const crossing: Layout = { ...base, road: [{ id: 'r-1', kind: 'straight', col: 3, row: 1, rotation: 1 }] };
    const short = slopeRun(crossing, cellsOf(crossing), 'row', 'raise');
    expect(short.note).toBe(bridgeShortNote(5));
    expect(short.refused).toEqual([{ col: 3, row: 1 }]);
    const longer = line(12);
    const bridge: Layout = { ...longer, road: [{ id: 'r-1', kind: 'straight', col: 6, row: 1, rotation: 1 }] };
    const raised = slopeRun(bridge, cellsOf(bridge), 'row', 'raise');
    expect(raised.refused).toEqual([]);
    expect(endLevels(must(raised.layout.pieces[5]))).toEqual([5, 5]);

    const loop = makeLayout(westLoop(), 6, 11);
    const tunnel: Layout = { ...loop, hill: westHill() };
    const bore = slopeRun(tunnel, [5, 6, 7, 8].map((row) => ({ col: 1, row })), 'col', 'raise');
    expect(bore.note).toBe(TUNNEL_FLAT_NOTE);
    expect(bore.refused).toHaveLength(4);
  });
});

describe('slopeRun: what it hands back', () => {
  it('returns the very input when refused or unchanged, and only changed pieces are new when it builds', () => {
    const layout = line(6);
    const snapshot = JSON.parse(JSON.stringify(layout)) as Layout;
    const road = [] as NonNullable<Layout['road']>;
    const full: Layout = { ...layout, road, structures: [] };
    const after = sloper(full)('raise').result.layout;
    expect(full).toEqual({ ...snapshot, road, structures: [] });
    expect(after).not.toBe(full);
    expect(after.structures).toBe(full.structures);
    expect(after.road).toBe(full.road);
    expect(after.scenery).toBe(full.scenery);
    expect(isWholeSwap(full, after)).toBe(false);
    const changed = after.pieces.filter((p, i) => p !== full.pieces[i]);
    expect(changed.length).toBe(6);
    expect(after.pieces.map((p) => p.id)).toEqual(full.pieces.map((p) => p.id));
    const partial = previewSlope(full, { col: 1, row: 1 }, { col: 3, row: 1 }, 'raise').result.layout;
    expect(partial.pieces.slice(3).every((p, i) => p === full.pieces[i + 3])).toBe(true);
  });

  it('a hump broken by Erase is repaired on one side by one Lower over what is left', () => {
    const full = gradeLine();
    const broken: Layout = { ...full, pieces: full.pieces.filter((p) => p.id !== 'gl-14') };
    expect(gradeIssues(broken).some((i) => i.id === 'gl-13' && i.message.includes('mid-air'))).toBe(true);
    // The pieces west of the gap: gl-10 … gl-13 stand at columns 11 to 14.
    const west = previewSlope(broken, { col: 11, row: 1 }, { col: 14, row: 1 }, 'lower').result.layout;
    expect(gradeIssues(west).some((i) => i.id === 'gl-13')).toBe(false);
    expect(gradeIssues(west).every((i) => i.id === 'gl-15')).toBe(true);
  });
});

describe('previewSlope and describeSlopePreview', () => {
  it('previews exactly what slopeRun gives, with the changed pieces see-through', () => {
    const layout = line(6);
    const preview = sloper(layout)('raise');
    const span = slopeSpan(layout, { col: 1, row: 1 }, { col: 6, row: 1 });
    expect(preview.result).toEqual(slopeRun(layout, span.cells, span.axis, 'raise'));
    const changed = preview.result.layout.pieces.filter((p, i) => p !== layout.pieces[i]);
    expect(preview.ghost.pieces).toEqual(changed);
    expect(preview.replaced).toEqual(changed.map((p) => p.id).sort());
    expect(preview.under.pieces).toEqual([]);
    expect(preview.laid).toBe(changed.length);
    expect(preview.ghost.scenery).toEqual([]);
    expect(sloper(layout)('raise', { col: 1, row: 1 }, { col: 1, row: 1 }).under).toBe(layout);
  });

  it('says what changes, flattens, and why a square cannot slope', () => {
    const layout = line(6);
    expect(describeSlopePreview(sloper(layout)('raise'), 'raise')).toBe('Raising 6 pieces — the top will be 1 step up.');
    const hump = repeat(layout, 'raise', 3);
    expect(describeSlopePreview(sloper(hump)('lower'), 'lower')).toBe('Lowering 2 pieces — the top will be 2 steps up.');
    const low = repeat(layout, 'raise', 1);
    expect(describeSlopePreview(sloper(low)('lower'), 'lower')).toBe('Flattening 6 pieces.');
    const curved: Layout = { ...layout, pieces: layout.pieces.map((p, i) => (i < 2 ? { ...p, kind: 'curve' as const } : p)) };
    expect(describeSlopePreview(sloper(curved)('raise'), 'raise')).toBe(`2 squares can't slope: ${NOT_STRAIGHT_NOTE}`);
    expect(describeSlopePreview(sloper(hump)('raise'), 'raise')).toBe(TOP_NOTE);
  });

  it('a result survives the save codec unchanged', () => {
    const after = repeat(line(6), 'raise', 2);
    const decoded = decodeSavedLayout(encodeSavedLayout(after));
    expect(decoded.kind).toBe('layout');
    const back = decoded.kind === 'layout' ? decoded.layout : null;
    expect(back).toEqual(after);
    expect(joints(must(back))).toEqual(joints(after));
  });

  it('every result passes the grade checks, over a table of stretches on a layout with a siding', () => {
    const base = gradedSiding();
    const stretches: [Cell, Cell][] = [
      [{ col: 1, row: 1 }, { col: 4, row: 1 }],
      [{ col: 6, row: 1 }, { col: 12, row: 1 }],
      [{ col: 7, row: 1 }, { col: 10, row: 1 }],
      [{ col: 8, row: 1 }, { col: 9, row: 1 }],
      [{ col: 11, row: 1 }, { col: 12, row: 1 }],
      [{ col: 5, row: 2 }, { col: 5, row: 4 }],
    ];
    for (const [from, to] of stretches) {
      for (const mode of SLOPE_MODES) {
        const out = previewSlope(base, from, to, mode).result;
        if (out.refused.length > 0 || out.layout === base) continue;
        expect(issuesOf(out.layout).filter((c) => c === 'grade-step' || c === 'grade-piece')).toEqual([]);
        expect(gradeIssues(out.layout).filter((i) => i.code === 'grade-join' && i.message.includes('different heights'))).toEqual([]);
      }
    }
  });
});
