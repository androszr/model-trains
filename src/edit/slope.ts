/**
 * The Slope tool's rules: which squares a press-and-drag along a straight stretch covers, the heights the
 * stretch takes (a ramp up, a level top and a ramp down, pinned at both ends to whatever joins it), and
 * the preview the ghost draws. Every number comes from `src/track/grade.ts`; this file only decides where
 * the joints go. Pure: the input layout is never mutated, and the same object comes back when nothing
 * changed. Imports `src/track/` and types only — no three, no DOM.
 */
import { CLEARANCE_OVER_ROAD, CLEARANCE_OVER_TRACK, MAX_TRACK_LEVEL } from '../track/constants';
import type { Cell } from '../track/geometry';
import { endLevels, flatReason, portLevel, roadFlatReason, roadPortLevel, withEndLevels } from '../track/grade';
import { allPortsOf, crossAtRightAngles, portsOf, roadPortsOf } from '../track/pieces';
import type { Heading, Layout, RoadPiece, TrackPiece } from '../track/types';
import type { Layer } from './edit';
import type { StrokeResult } from './paint';
import type { StrokePreview } from './strokePreview';

export type SlopeMode = 'raise' | 'lower';

export const SLOPE_MODES: readonly SlopeMode[] = ['raise', 'lower'];

export const SLOPE_HINT = 'Drag along a straight stretch of track to raise or lower it.';
export const NO_TRACK_NOTE = 'There is no track there to slope.';
export const NOT_STRAIGHT_NOTE = 'Only straight track along the drag can slope.';
export const PLATFORM_FLAT_NOTE = "A platform's track must stay flat.";
export const UNDER_BRIDGE_NOTE = 'Track under a bridge must stay flat.';
export const TUNNEL_FLAT_NOTE = 'Track in the tunnel must stay flat.';
export const ENDS_APART_NOTE = 'The two ends are too far apart in height for this stretch — drag a longer one.';
export const TOP_NOTE = 'This stretch is as high as it can climb — drag a longer one to go higher.';
export const BOTTOM_NOTE = 'This stretch is already as low as it can go.';
/** The sentence when a stretch cannot reach the bridge height a square on it needs; `below` names what is underneath. */
export function bridgeShortNote(clearance: number, below: 'track' | 'road' = 'track'): string {
  return `Too short to clear the ${below === 'road' ? 'road' : 'line'} below — a bridge needs ${clearance} squares of ramp on each side.`;
}

export const ROAD_SLOPE_HINT = 'Drag along a straight stretch of road to raise or lower it.';
export const NO_ROAD_NOTE = 'There is no road there to slope.';
export const NOT_STRAIGHT_ROAD_NOTE = 'Only straight road along the drag can slope.';
export const FORECOURT_FLAT_NOTE = "A station's street must stay flat.";
export const ROAD_UNDER_BRIDGE_NOTE = 'A road under a bridge must stay flat.';

export type SlopeAxis = 'row' | 'col';

type Sloped = TrackPiece | RoadPiece;

/** The pieces of one layer, read defensively (a stored layout may lack `road`). */
const listOf = (layout: Layout, layer: Layer): readonly Sloped[] => (layer === 'road' ? (Array.isArray(layout.road) ? layout.road : []) : layout.pieces);

const firstAt = (layout: Layout, cell: Cell, layer: Layer = 'track'): Sloped | undefined => listOf(layout, layer).find((p) => p.col === cell.col && p.row === cell.row);

/** Every piece of the layer on a square; a bridge square holds two track pieces. */
const allAt = (layout: Layout, cell: Cell, layer: Layer): Sloped[] => listOf(layout, layer).filter((p) => p.col === cell.col && p.row === cell.row);

/** The piece on the square whose ports include `port` (the one running along a drag), else the first piece there. */
const alongAt = (layout: Layout, cell: Cell, port: Heading, layer: Layer): Sloped | undefined =>
  allAt(layout, cell, layer).find((p) => portsFor(p, layer).includes(port)) ?? firstAt(layout, cell, layer);

/** The layer's own port list and height reader: one rule, two piece lists. */
const portsFor = (piece: Sloped, layer: Layer): readonly Heading[] => (layer === 'road' ? roadPortsOf(piece as RoadPiece) : allPortsOf(piece as TrackPiece));
const levelFor = (piece: Sloped, heading: Heading, layer: Layer): number | null =>
  layer === 'road' ? roadPortLevel(piece as RoadPiece, heading) : portLevel(piece as TrackPiece, heading);

const clamp = (value: number, max: number): number => Math.max(0, Math.min(value, max));

/**
 * The squares a drag from `from` to `to` covers: the line is the straight's own direction on `from`, else
 * the larger of the column and row change; `to` is projected onto it; ordered west to east or north to
 * south whichever way the drag went, and kept on the table.
 */
export function slopeSpan(layout: Layout, from: Cell, to: Cell, layer: Layer = 'track'): { cells: Cell[]; axis: SlopeAxis } {
  const first = firstAt(layout, from, layer);
  const onDrag: SlopeAxis = Math.abs(to.col - from.col) >= Math.abs(to.row - from.row) ? 'row' : 'col';
  const axis: SlopeAxis =
    first && first.kind === 'straight' && allAt(layout, from, layer).length === 1
      ? first.rotation % 2 === 0
        ? 'row'
        : 'col'
      : onDrag;
  const cells: Cell[] = [];
  if (axis === 'row') {
    const a = clamp(from.col, layout.board.cols - 1);
    const b = clamp(to.col, layout.board.cols - 1);
    for (let col = Math.min(a, b); col <= Math.max(a, b); col += 1) cells.push({ col, row: from.row });
  } else {
    const a = clamp(from.row, layout.board.rows - 1);
    const b = clamp(to.row, layout.board.rows - 1);
    for (let row = Math.min(a, b); row <= Math.max(a, b); row += 1) cells.push({ col: from.col, row });
  }
  return { cells, axis };
}

function refusal(layout: Layout, cells: readonly Cell[], note: string): StrokeResult {
  return { layout, refused: [...cells], note };
}

/** The height of whatever joins the stretch from outside on `cell`, which must list `facing` among its ports; ground otherwise. */
function neighbourLevel(layout: Layout, cell: Cell, facing: Heading, layer: Layer): number {
  const piece = alongAt(layout, cell, facing, layer);
  if (!piece || !portsFor(piece, layer).includes(facing)) return 0;
  return Math.max(0, Math.min(MAX_TRACK_LEVEL, levelFor(piece, facing, layer) ?? 0));
}

/**
 * Raises or lowers the straights on `cells` (west to east or north to south along `axis`): the two outer
 * ends stay at the height of what joins them, the inner joints take a ramp up, a level top and a ramp down,
 * the top one step higher (Raise) or lower (Lower) than now. A square that cannot slope refuses the whole
 * stretch. `refused` lists the squares at fault; `layout` is the input object when refused or unchanged.
 */
export function slopeRun(layout: Layout, cells: readonly Cell[], axis: SlopeAxis, mode: SlopeMode, layer: Layer = 'track'): StrokeResult {
  const n = cells.length;
  const first = cells[0];
  const last = cells[n - 1];
  const hint = layer === 'road' ? ROAD_SLOPE_HINT : SLOPE_HINT;
  if (!first || !last) return { layout, refused: [], note: hint };
  const low: Heading = axis === 'row' ? 'W' : 'N';
  const high: Heading = axis === 'row' ? 'E' : 'S';
  const along = (cell: Cell, by: number): Cell => (axis === 'row' ? { col: cell.col + by, row: cell.row } : { col: cell.col, row: cell.row + by });

  const pieces: (Sloped | undefined)[] = cells.map((c) => alongAt(layout, c, low, layer));
  const refused: Cell[] = [];
  let note: string | null = null;
  cells.forEach((cell, i) => {
    const piece = pieces[i];
    let why: string | null = null;
    if (!piece) why = layer === 'road' ? NO_ROAD_NOTE : NO_TRACK_NOTE;
    else if (piece.kind !== 'straight' || !(portsOf(piece as TrackPiece) as readonly Heading[]).includes(low)) why = layer === 'road' ? NOT_STRAIGHT_ROAD_NOTE : NOT_STRAIGHT_NOTE;
    else if (layer === 'road') {
      const flat = roadFlatReason(layout, piece as RoadPiece);
      if (flat === 'under-bridge') why = ROAD_UNDER_BRIDGE_NOTE;
      else if (flat === 'forecourt') why = FORECOURT_FLAT_NOTE;
      else if (flat) why = NOT_STRAIGHT_ROAD_NOTE;
    } else {
      const flat = flatReason(layout, piece as TrackPiece);
      if (flat === 'platform') why = PLATFORM_FLAT_NOTE;
      else if (flat === 'under-bridge') why = UNDER_BRIDGE_NOTE;
      else if (flat === 'tunnel') why = TUNNEL_FLAT_NOTE;
      else if (flat) why = NOT_STRAIGHT_NOTE;
    }
    if (why) {
      refused.push(cell);
      note ??= why;
    }
  });
  if (refused.length > 0) return { layout, refused, note };
  const run = pieces as Sloped[];

  const e0 = neighbourLevel(layout, along(first, -1), high, layer);
  const en = neighbourLevel(layout, along(last, 1), low, layer);
  if (Math.abs(e0 - en) > n) return refusal(layout, cells, ENDS_APART_NOTE);

  const joint: number[] = new Array<number>(n + 1).fill(0);
  joint[0] = e0;
  joint[n] = en;
  const current: number[] = [];
  for (let j = 1; j < n; j += 1) {
    current.push(Math.max(levelFor(run[j - 1] as Sloped, high, layer) ?? 0, levelFor(run[j] as Sloped, low, layer) ?? 0));
  }
  const top = current.length > 0 ? Math.max(...current) : 0;
  // A square that holds another piece is a bridge square: the deck must stand clear of what is under it.
  const need = cells.map((cell, i): number => {
    const piece = run[i];
    if (layer === 'road') {
      if (allAt(layout, cell, 'track').length > 0) return CLEARANCE_OVER_TRACK;
      return allAt(layout, cell, 'road').some((p) => p !== piece) ? CLEARANCE_OVER_ROAD : 0;
    }
    if (allAt(layout, cell, 'track').some((p) => p !== piece && crossAtRightAngles(p as TrackPiece, piece as TrackPiece))) return CLEARANCE_OVER_TRACK;
    return allAt(layout, cell, 'road').length > 0 ? CLEARANCE_OVER_ROAD : 0;
  });
  const maxNeed = Math.max(0, ...need);
  const crest = mode === 'raise' ? Math.min(MAX_TRACK_LEVEL, Math.max(top + 1, maxNeed)) : maxNeed > 0 && top - 1 < maxNeed ? 0 : top - 1;
  for (let j = 1; j < n; j += 1) {
    const hi = Math.min(MAX_TRACK_LEVEL, e0 + j, en + n - j);
    const lo = Math.max(0, e0 - j, en - (n - j));
    joint[j] = Math.max(lo, Math.min(crest, hi));
  }

  if (mode === 'raise') {
    const short = cells.map((cell, i) => ({ cell, i })).filter(({ i }) => (need[i] as number) > 0 && ((joint[i] as number) < (need[i] as number) || (joint[i + 1] as number) < (need[i] as number)));
    const worst = short.length > 0 ? Math.max(...short.map(({ i }) => need[i] as number)) : 0;
    const below = layer === 'road' && worst === CLEARANCE_OVER_ROAD ? 'road' : 'track';
    if (short.length > 0) return refusal(layout, short.map(({ cell }) => cell), bridgeShortNote(worst, below));
  }

  const swaps = new Map<Sloped, Sloped>();
  run.forEach((piece, i) => {
    const near = joint[i] as number;
    const far = joint[i + 1] as number;
    const [a, b] = portsOf(piece as TrackPiece)[0] === low ? [near, far] : [far, near];
    const [haveA, haveB] = endLevels(piece);
    if (haveA !== a || haveB !== b) swaps.set(piece, withEndLevels(piece, a, b));
  });
  if (swaps.size === 0) return { layout, refused: [], note: n === 1 ? hint : mode === 'raise' ? TOP_NOTE : BOTTOM_NOTE };
  if (layer === 'road') return { layout: { ...layout, road: listOf(layout, 'road').map((p) => (swaps.get(p) ?? p) as RoadPiece) }, refused: [], note: null };
  return { layout: { ...layout, pieces: layout.pieces.map((p) => (swaps.get(p) ?? p) as TrackPiece) }, refused: [], note: null };
}

/** The preview of a Slope drag from `from` to `to`, worked out from the layout the drag began on. Release commits `result.layout` itself. */
export function previewSlope(start: Layout, from: Cell, to: Cell, mode: SlopeMode, layer: Layer = 'track'): StrokePreview {
  const { cells, axis } = slopeSpan(start, from, to, layer);
  const result = slopeRun(start, cells, axis, mode, layer);
  const before = listOf(start, layer);
  const after = listOf(result.layout, layer);
  const changed: Sloped[] = [];
  if (result.layout !== start) {
    after.forEach((piece, i) => {
      if (piece !== before[i]) changed.push(piece);
    });
  }
  const replaced = before.filter((p, i) => after[i] !== p).map((p) => p.id).sort();
  const gone = new Set(replaced);
  if (layer === 'road') {
    const ghost: Layout = { version: start.version, name: start.name, board: start.board, pieces: [], scenery: [], road: changed as RoadPiece[] };
    const under: Layout = gone.size === 0 ? start : { ...start, road: listOf(start, 'road').filter((p) => !gone.has(p.id)) as RoadPiece[] };
    return { result, ghost, under, replaced, laid: changed.length, refused: result.refused };
  }
  const ghost: Layout = { version: start.version, name: start.name, board: start.board, pieces: changed as TrackPiece[], scenery: [] };
  const under: Layout = gone.size === 0 ? start : { ...start, pieces: start.pieces.filter((p) => !gone.has(p.id)) };
  return { result, ghost, under, replaced, laid: changed.length, refused: result.refused };
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The message line while a slope is held: what changes and how high the top will be, or why a square cannot slope. */
export function describeSlopePreview(preview: StrokePreview, mode: SlopeMode): string {
  const { refused, laid, result } = preview;
  if (refused.length > 0) return `${plural(refused.length, 'square', 'squares')} can't slope: ${result.note ?? NOT_STRAIGHT_NOTE}`;
  if (laid === 0) return result.note ?? SLOPE_HINT;
  const top = Math.max(0, ...preview.ghost.pieces.map((p) => Math.max(...endLevels(p))), ...(preview.ghost.road ?? []).map((p) => Math.max(...endLevels(p))));
  if (top === 0) return `Flattening ${plural(laid, 'piece', 'pieces')}.`;
  return `${mode === 'raise' ? 'Raising' : 'Lowering'} ${plural(laid, 'piece', 'pieces')} — the top will be ${plural(top, 'step', 'steps')} up.`;
}
