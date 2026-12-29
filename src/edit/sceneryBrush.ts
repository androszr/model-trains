/**
 * The Scenery brush's rules (plan `goals/2026-12-12-sim-style-editor/plans/14-scenery-brush.md`), pure: which squares a
 * press-and-drag covers, which of them take a tree or a building and which cannot, and the layout that results. The
 * scatter is a hash of the kind and the square, never random, so the same stroke always gives the same wood. Imports
 * `src/track/` and `./resize` only: no three, no DOM.
 */
import { pruneFurniture } from '../track/furniture';
import type { Cell } from '../track/geometry';
import { hashUnit } from '../track/hash';
import { forecourtCells, stationCells, stationsOf } from '../track/stations';
import type { Layout, SceneryItem } from '../track/types';
import { describeRemoval } from './resize';

/** What the brush does: scatter trees, scatter buildings, or take either away. */
export type BrushMode = 'tree' | 'building' | 'erase';
export const BRUSH_MODES: readonly BrushMode[] = ['tree', 'building', 'erase'];

/** How wide the brush is: 1 square, 3 × 3, or 5 × 5 with its corners cut. */
export type BrushSize = 'small' | 'medium' | 'large';
export const BRUSH_SIZES: readonly BrushSize[] = ['small', 'medium', 'large'];

/** The share of a Medium or Large brush's squares that take scenery, and the salt of the hash that picks them. */
export const SCATTER_DENSITY = 0.5;
export const SCATTER_SALT = 14;

export const BRUSH_TRACK_NOTE = 'Track is in the way.';
export const BRUSH_ROAD_NOTE = 'Road is in the way.';
export const BRUSH_PLATFORM_NOTE = 'A platform is in the way.';
export const BRUSH_FORECOURT_NOTE = 'The space in front of a station is kept clear.';
export const BRUSH_HILL_NOTE = 'The hill is in the way.';
export const NOTHING_TO_PLANT_NOTE = 'Nothing new to plant here.';
const NOTHING_TO_CLEAR_NOTE = 'Nothing to clear there.';

/** Why a square cannot take scenery, in the order the rules are checked. */
export type BrushBlock = 'track' | 'road' | 'platform' | 'forecourt' | 'hill';

const BLOCK_NOTES: Record<BrushBlock, string> = {
  track: BRUSH_TRACK_NOTE,
  road: BRUSH_ROAD_NOTE,
  platform: BRUSH_PLATFORM_NOTE,
  forecourt: BRUSH_FORECOURT_NOTE,
  hill: BRUSH_HILL_NOTE,
};

const keyOf = (cell: Cell): string => `${cell.col},${cell.row}`;

/** The squares under the brush centred on `centre`, row by row, those off the board dropped. */
export function brushFootprint(centre: Cell, size: BrushSize, board: Layout['board']): Cell[] {
  const reach = size === 'small' ? 0 : size === 'medium' ? 1 : 2;
  const out: Cell[] = [];
  for (let dr = -reach; dr <= reach; dr++) {
    for (let dc = -reach; dc <= reach; dc++) {
      if (size === 'large' && Math.abs(dc) === 2 && Math.abs(dr) === 2) continue;
      const col = centre.col + dc;
      const row = centre.row + dr;
      if (col < 0 || row < 0 || col >= board.cols || row >= board.rows) continue;
      out.push({ col, row });
    }
  }
  return out;
}

/** The squares from `from` (left out) to `to` (kept) along the straight line, one step at a time; none when they are the same square. */
export function brushLine(from: Cell, to: Cell): Cell[] {
  const dc = to.col - from.col;
  const dr = to.row - from.row;
  const n = Math.max(Math.abs(dc), Math.abs(dr));
  const out: Cell[] = [];
  for (let i = 1; i <= n; i++) out.push({ col: from.col + Math.round((dc * i) / n), row: from.row + Math.round((dr * i) / n) });
  return out;
}

/** The brush's path grown to `cell`: unchanged on a repeat, otherwise the squares in between are filled. It never shrinks. */
export function extendBrush(centres: readonly Cell[], cell: Cell): Cell[] {
  const last = centres[centres.length - 1];
  if (!last) return [{ col: cell.col, row: cell.row }];
  if (last.col === cell.col && last.row === cell.row) return [...centres];
  return [...centres, ...brushLine(last, cell)];
}

/** Every square the brush path covers, each once, in the order it was first covered. */
export function coveredSquares(centres: readonly Cell[], size: BrushSize, board: Layout['board']): Cell[] {
  const seen = new Set<string>();
  const out: Cell[] = [];
  for (const centre of centres) {
    for (const cell of brushFootprint(centre, size, board)) {
      const key = keyOf(cell);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cell);
    }
  }
  return out;
}

type Blocker = (cell: Cell) => BrushBlock | null;

/** Builds the square sets once; the returned function answers for any square. */
function blockerFor(layout: Layout): Blocker {
  const track = new Set(layout.pieces.map(keyOf));
  const road = new Set((layout.road ?? []).map(keyOf));
  const platform = new Set<string>();
  const forecourt = new Set<string>();
  for (const station of stationsOf(layout)) {
    for (const cell of stationCells(layout, station)) platform.add(keyOf(cell));
    for (const cell of forecourtCells(layout, station)) forecourt.add(keyOf(cell));
  }
  const hill = layout.hill?.footprint;
  return (cell) => {
    const key = keyOf(cell);
    if (track.has(key)) return 'track';
    if (road.has(key)) return 'road';
    if (platform.has(key)) return 'platform';
    if (forecourt.has(key)) return 'forecourt';
    if (hill && cell.col >= hill.col && cell.col < hill.col + hill.cols && cell.row >= hill.row && cell.row < hill.row + hill.rows) return 'hill';
    return null;
  };
}

/** Why `cell` cannot take scenery, or `null` on free grass. */
export function sceneryBlock(layout: Layout, cell: Cell): BrushBlock | null {
  return blockerFor(layout)(cell);
}

/** Whether the brush plants on `cell`: every square for Small, a fixed half of them for Medium and Large. */
export function wantsScenery(cell: Cell, kind: 'tree' | 'building', size: BrushSize): boolean {
  if (size === 'small') return true;
  return hashUnit(`${kind}:${cell.col},${cell.row}`, SCATTER_SALT) < SCATTER_DENSITY;
}

/** What a held brush stroke would do: the layout it gives, the items it adds or takes, the squares it wanted but could not use. */
export interface BrushPreview {
  /** `start` itself when nothing is planted or removed. */
  result: Layout;
  planted: SceneryItem[];
  removed: SceneryItem[];
  refused: Cell[];
  /** The first refused square's reason, in words. */
  reason: string | null;
  covered: Cell[];
}

/** Works the whole stroke out again from the layout it began on. Pure; `start` is never changed. */
export function previewBrush(start: Layout, centres: readonly Cell[], mode: BrushMode, size: BrushSize): BrushPreview {
  const covered = coveredSquares(centres, size, start.board);
  if (mode === 'erase') {
    const under = new Set(covered.map(keyOf));
    const removed = start.scenery.filter((item) => under.has(keyOf(item)));
    const result = removed.length === 0 ? start : pruneFurniture({ ...start, scenery: start.scenery.filter((item) => !under.has(keyOf(item))) });
    return { result, planted: [], removed, refused: [], reason: null, covered };
  }
  const blocker = blockerFor(start);
  const held = new Set(start.scenery.map(keyOf));
  const taken = new Set<string>();
  for (const piece of start.pieces) taken.add(piece.id);
  for (const item of start.scenery) taken.add(item.id);
  for (const piece of start.road ?? []) taken.add(piece.id);
  for (const structure of start.structures ?? []) taken.add(structure.id);
  if (start.hill) taken.add(start.hill.id);
  let n = 1;
  const planted: SceneryItem[] = [];
  const refused: Cell[] = [];
  let reason: string | null = null;
  for (const cell of covered) {
    if (held.has(keyOf(cell))) continue;
    if (!wantsScenery(cell, mode, size)) continue;
    const block = blocker(cell);
    if (block) {
      refused.push(cell);
      reason ??= BLOCK_NOTES[block];
      continue;
    }
    while (taken.has(`${mode}-${n}`)) n++;
    const id = `${mode}-${n}`;
    taken.add(id);
    planted.push({ id, kind: mode, col: cell.col, row: cell.row });
  }
  const result = planted.length === 0 ? start : { ...start, scenery: [...start.scenery, ...planted] };
  return { result, planted, removed: [], refused, reason, covered };
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The line under the tools while the brush is held. */
export function describeBrushPreview(preview: BrushPreview, mode: BrushMode): string {
  if (mode === 'erase') {
    if (preview.removed.length === 0) return NOTHING_TO_CLEAR_NOTE;
    const trees = preview.removed.filter((item) => item.kind === 'tree').length;
    return describeRemoval({ track: 0, trees, buildings: preview.removed.length - trees, road: 0, stations: 0, hill: 0 });
  }
  const head =
    preview.planted.length === 0
      ? NOTHING_TO_PLANT_NOTE.replace(/\.$/, '')
      : mode === 'tree'
        ? `Planting ${count(preview.planted.length, 'tree', 'trees')}`
        : `Placing ${count(preview.planted.length, 'building', 'buildings')}`;
  if (preview.refused.length === 0) return `${head}.`;
  return `${head} — ${count(preview.refused.length, "square can't take one", "squares can't take one")}: ${preview.reason ?? BRUSH_TRACK_NOTE}`;
}
