/**
 * The hover preview, pure: what a click with the chosen tool would do on the square under a mouse or pen, worked out
 * with the very functions the click itself calls, so the preview cannot disagree with the click. Nothing is written:
 * no history, no draft, no note. Imports `src/track/` and `src/edit/` only. No three, no DOM, no randomness.
 */
import type { Cell } from '../track/geometry';
import { allPortsOf, headingStep, isTurnout, oppositeHeading, roadPortsOf } from '../track/pieces';
import type { Heading, Layout, SceneryItem } from '../track/types';
import { bulldozeArea } from './bulldoze';
import type { Layer, Tool } from './edit';
import { HILL_NOTE, SCENERY_NOTE, TURN_BOTH_HINT } from './paint';
import { type BrushMode, type BrushSize, previewBrush } from './sceneryBrush';
import { rubOut } from './rubOut';
import { previewSlope, type SlopeMode } from './slope';
import { applyToolThroughTrees, previewThroughTrees } from './kindPreview';
import { changedPieces } from './strokePreview';

/** `act`: the click works here (green). `refused`: the click is refused (red). `idle`: nothing to do here (a faint outline). */
export type HoverMark = 'act' | 'refused' | 'idle';

export interface HoverPreview {
  cell: Cell;
  mark: HoverMark;
  /** Pieces of `layer` the click would add or change, as a ghost layout; `null` when none. */
  ghost: Layout | null;
  /** Scenery the click would plant (Tree, Building, Scenery brush Trees or Buildings). */
  planted: SceneryItem[];
  /** Squares the click would clear or act on, beyond `cell` (a brush's footprint). */
  marked: Cell[];
  /** The tag text: the refusal sentence, or what a click on a junction does; `null` otherwise. */
  note: string | null;
}

export interface HoverOptions {
  slopeMode: SlopeMode;
  brushMode: BrushMode;
  brushSize: BrushSize;
}

const SIDES: readonly Heading[] = ['N', 'E', 'S', 'W'];

const at = (cell: Cell) => (item: { col: number; row: number }): boolean => item.col === cell.col && item.row === cell.row;
const neighbour = (cell: Cell, side: Heading): Cell => {
  const { dcol, drow } = headingStep(side);
  return { col: cell.col + dcol, row: cell.row + drow };
};
const onBoard = (layout: Layout, cell: Cell): boolean => cell.col >= 0 && cell.row >= 0 && cell.col < layout.board.cols && cell.row < layout.board.rows;

/** A note that says there is simply nothing to do (not a rule refusing the click). */
const isIdleNote = (note: string | null): boolean => note === null || /^(Nothing|There is already)\b/.test(note);

const base = (cell: Cell, mark: HoverMark, extra: Partial<HoverPreview> = {}): HoverPreview => ({ cell, mark, ghost: null, planted: [], marked: [], note: null, ...extra });

/** The mark and tag for a click that changed nothing. */
function declined(cell: Cell, note: string | null): HoverPreview {
  if (isIdleNote(note)) return base(cell, 'idle');
  return base(cell, 'refused', { note: note ?? null });
}

const hasPieces = (ghost: Layout, layer: Layer): boolean => (layer === 'track' ? ghost.pieces.length > 0 : (ghost.road ?? []).length > 0);

/** A neighbour of `cell` holding a piece of `layer` with a loose port facing `cell`, first in N, E, S, W order. */
function looseEndBeside(draft: Layout, cell: Cell, layer: Layer): Cell | null {
  for (const side of SIDES) {
    const from = neighbour(cell, side);
    if (!onBoard(draft, from)) continue;
    const facing = oppositeHeading(side);
    const holdsPort = layer === 'track'
      ? draft.pieces.some((p) => at(from)(p) && allPortsOf(p).includes(facing))
      : (draft.road ?? []).some((r) => at(from)(r) && roadPortsOf(r).includes(facing));
    if (!holdsPort) continue;
    const joined = layer === 'track'
      ? draft.pieces.some((p) => at(cell)(p) && allPortsOf(p).includes(side))
      : (draft.road ?? []).some((r) => at(cell)(r) && roadPortsOf(r).includes(side));
    if (!joined) return from;
  }
  return null;
}

function paintHover(draft: Layout, cell: Cell, layer: Layer, origin: Layout | undefined): HoverPreview {
  // On a one-way junction a click widens it: the same stroke of one square the click makes.
  if (layer === 'track' && draft.pieces.some((p) => at(cell)(p) && isTurnout(p.kind))) {
    const click = previewThroughTrees(draft, [cell], layer, origin);
    if (click.result.layout !== draft) return base(cell, 'act', { ghost: hasPieces(click.ghost, layer) ? click.ghost : null, note: TURN_BOTH_HINT });
    if (click.result.junction) return base(cell, 'refused', { note: click.result.note });
  }
  const from = looseEndBeside(draft, cell, layer);
  // A click lays nothing by itself, so away from a loose end only what blocks the square itself is worth saying.
  if (!from) {
    const note = blockedSquare(draft, cell, layer);
    return note === null ? base(cell, 'idle') : base(cell, 'refused', { note });
  }
  const preview = previewThroughTrees(draft, [from, cell], layer, origin);
  if (preview.refused.some(at(cell))) return base(cell, 'refused', { note: preview.result.note });
  if (preview.result.layout === draft) return base(cell, 'idle');
  return base(cell, 'act', { ghost: hasPieces(preview.ghost, layer) ? preview.ghost : null });
}

/** Why nothing of `layer` could be drawn on an empty `cell`: a building (road only, track replaces it) or the hill; `null` otherwise. */
function blockedSquare(draft: Layout, cell: Cell, layer: Layer): string | null {
  if ((layer === 'track' ? draft.pieces : (draft.road ?? [])).some(at(cell))) return null;
  if (layer === 'road' && draft.scenery.some((s) => s.kind !== 'tree' && at(cell)(s))) return SCENERY_NOTE;
  const fp = draft.hill?.footprint;
  const underHill = !!fp && cell.col >= fp.col && cell.col < fp.col + fp.cols && cell.row >= fp.row && cell.row < fp.row + fp.rows;
  return underHill ? HILL_NOTE : null;
}

/**
 * What a click on `cell` would do with `tool` on `layer`. `null` for the Station tool (it keeps its own pick glow) and for a
 * square off the table. `draft` is never changed.
 */
export function previewHover(draft: Layout, tool: Tool, cell: Cell, layer: Layer, origin: Layout | undefined, opts: HoverOptions): HoverPreview | null {
  if (tool === 'station' || !onBoard(draft, cell)) return null;
  switch (tool) {
    case 'paint':
      return paintHover(draft, cell, layer, origin);
    case 'erase': {
      const out = rubOut(draft, [cell]);
      return out.layout !== draft ? base(cell, 'act') : declined(cell, out.note);
    }
    case 'bulldoze': {
      const out = bulldozeArea(draft, { col: cell.col, row: cell.row, cols: 1, rows: 1 });
      return out.layout !== draft ? base(cell, 'act') : declined(cell, out.note);
    }
    case 'slope': {
      const preview = previewSlope(draft, cell, cell, opts.slopeMode, layer);
      if (preview.result.layout !== draft) return base(cell, 'act', { ghost: preview.ghost });
      return preview.refused.length > 0 ? base(cell, 'refused', { note: preview.result.note }) : base(cell, 'idle');
    }
    case 'scenery': {
      const preview = previewBrush(draft, [cell], opts.brushMode, opts.brushSize);
      if (preview.planted.length > 0 || preview.removed.length > 0) {
        const marked = preview.removed.filter((item) => !at(cell)(item)).map((item) => ({ col: item.col, row: item.row }));
        return base(cell, 'act', { planted: preview.planted, marked });
      }
      return preview.refused.length > 0 ? base(cell, 'refused', { note: preview.reason }) : base(cell, 'idle');
    }
    default: {
      const result = applyToolThroughTrees(draft, tool, cell, origin, layer);
      if (result.layout !== draft) {
        if (tool === 'tree' || tool === 'building') return base(cell, 'act', { planted: result.layout.scenery.filter((s) => !draft.scenery.includes(s)) });
        if (tool === 'straight' || tool === 'curve' || tool === 'rotate') {
          const ghost = changedPieces(draft, result.layout, layer);
          return base(cell, 'act', { ghost: hasPieces(ghost, layer) ? ghost : null });
        }
        return base(cell, 'act');
      }
      // A rule's own refusal is red (the tap tools' tree-or-building sentence has no analytics code, so the code is not the test); "nothing here" is only an outline.
      return declined(cell, result.note);
    }
  }
}
