/**
 * Pure layout editing: a tool applied to one square gives a new `Layout` of
 * the unchanged stored shape (or the same object back, with a one-line note,
 * when the tap did nothing). The input is never mutated. Imports `src/track/`
 * only — no three, no DOM.
 */
import { isSingleClosedLoop, traceLoops } from '../track/connectivity';
import type { Cell } from '../track/geometry';
import { isTurnout } from '../track/pieces';
import type { Layout, LayoutIssue, RoadPiece, Rotation, SceneryItem, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';
import { eraseStroke } from './paint';

export type Tool = 'straight' | 'curve' | 'tree' | 'building' | 'rotate' | 'remove' | 'paint' | 'erase';

/** Which list the straight, curve, turn and remove tools act on. Trees and buildings are the same on both. */
export type Layer = 'track' | 'road';

export const LAYERS: readonly Layer[] = ['track', 'road'];

/** The tap tools in the order of the strip; keys 1 to 6 follow it. */
export const TOOLS: readonly Tool[] = ['straight', 'curve', 'tree', 'building', 'rotate', 'remove'];

/** The stroke tools, after the tap tools in the strip: a press-and-drag paints or erases a line (keys P and X). */
export const STROKE_TOOLS: readonly Tool[] = ['paint', 'erase'];

export interface EditResult {
  /** The input object itself when nothing changed, a new object otherwise. */
  layout: Layout;
  /** A one-line plain sentence when the tap did nothing; `null` otherwise. */
  note: string | null;
}

/** The smallest `prefix-n` (n from 1) that is no id anywhere in the layout. Deterministic: never random, never a clock. */
export function nextId(layout: Layout, prefix: string): string {
  const taken = new Set<string>();
  for (const piece of layout.pieces) taken.add(piece.id);
  for (const item of layout.scenery) taken.add(item.id);
  for (const piece of layout.road ?? []) taken.add(piece.id);
  for (const structure of layout.structures ?? []) taken.add(structure.id);
  if (layout.hill) taken.add(layout.hill.id);
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

/**
 * The id a piece laid on `cell` takes: the one the starting layout had on that square when nothing
 * else holds it now (a station or the tunnel names its pieces by id, so putting a piece back must
 * give the old name back), else the next free `<kind>-<n>`. `replacing` is the piece being swapped out.
 */
export function trackIdAt(layout: Layout, kind: string, cell: Cell, origin: Layout | undefined, replacing?: TrackPiece): string {
  const old = origin?.pieces.find((p) => p.col === cell.col && p.row === cell.row);
  if (old) {
    const held = layout.pieces.some((p) => p !== replacing && p.id === old.id) || layout.scenery.some((s) => s.id === old.id);
    const named = (layout.road ?? []).some((r) => r.id === old.id) || (layout.structures ?? []).some((s) => s.id === old.id) || layout.hill?.id === old.id;
    if (!held && !named) return old.id;
  }
  return nextId(layout, kind);
}

const unchanged = (layout: Layout, note: string | null): EditResult => ({ layout, note });
const changed = (layout: Layout, patch: Partial<Pick<Layout, 'pieces' | 'scenery' | 'road'>>): EditResult => ({ layout: { ...layout, ...patch }, note: null });
const turned = (rotation: Rotation): Rotation => ((rotation + 1) % 4) as Rotation;

const TURNOUT_NOTE = "Turnouts can't be edited yet.";

/**
 * The road layer: the same rules as the track's on `layout.road`. Track on the square is never refused
 * (a straight road over a straight track is a level crossing; anything else is the checker's
 * `road-on-track` line, shown live) and never touched, so a crossing loses only the layer chosen.
 */
function applyRoad(layout: Layout, tool: Tool, cell: Cell, track: TrackPiece | undefined, item: SceneryItem | undefined, origin?: Layout): EditResult {
  const here = (piece: { col: number; row: number }): boolean => piece.col === cell.col && piece.row === cell.row;
  const roadList = Array.isArray(layout.road) ? layout.road : [];
  const roadHere = roadList.find(here);
  const withRoad = (road: RoadPiece[]): EditResult => changed(layout, { road });
  /** The piece the starting layout had here, when it is the same kind and its id is free now: lifting and laying it back restores it whole (its sidewalks included). */
  const former = (kind: RoadPiece['kind']): RoadPiece | undefined => {
    const old = (origin?.road ?? []).find((r) => here(r) && r.kind === kind);
    if (!old) return undefined;
    const held = layout.pieces.some((p) => p.id === old.id) || layout.scenery.some((s) => s.id === old.id) || roadList.some((r) => r.id === old.id)
      || (layout.structures ?? []).some((s) => s.id === old.id) || layout.hill?.id === old.id;
    return held ? undefined : old;
  };
  const turnedRoad = (road: RoadPiece): RoadPiece => ({ ...road, rotation: turned(road.rotation) });

  if (tool === 'straight' || tool === 'curve') {
    if (item) return unchanged(layout, 'That square has a tree or building on it — remove it first.');
    if (!roadHere) {
      const old = former(tool);
      return withRoad([...roadList, old ? { ...old, rotation: 0 } : { id: nextId(layout, `road-${tool}`), kind: tool, col: cell.col, row: cell.row, rotation: 0 }]);
    }
    if (roadHere.kind === tool) return withRoad(roadList.map((r) => (r === roadHere ? turnedRoad(r) : r)));
    const swapped: RoadPiece = { ...roadHere, id: nextId(layout, `road-${tool}`), kind: tool };
    return withRoad(roadList.map((r) => (r === roadHere ? swapped : r)));
  }

  if (tool === 'tree' || tool === 'building') return applyScenery(layout, tool, cell, track, item);

  if (tool === 'rotate') {
    if (roadHere) return withRoad(roadList.map((r) => (r === roadHere ? turnedRoad(r) : r)));
    return unchanged(layout, track ? 'Nothing to turn on that square — switch to Track to turn the rails.' : 'Nothing to turn on that square.');
  }

  // remove
  if (roadHere || item) {
    return changed(layout, {
      ...(roadHere ? { road: roadList.filter((r) => r !== roadHere) } : {}),
      ...(item ? { scenery: layout.scenery.filter((s) => s !== item) } : {}),
    });
  }
  return unchanged(layout, track ? 'That square has track on it — switch to Track to lift it.' : 'Nothing on that square.');
}

/** Trees and buildings: the same on either layer, since scenery has none. */
function applyScenery(layout: Layout, tool: 'tree' | 'building', cell: Cell, track: TrackPiece | undefined, item: SceneryItem | undefined): EditResult {
  if (track) return unchanged(layout, 'That square has track on it — remove it first.');
  if (!item) {
    const added: SceneryItem = { id: nextId(layout, tool), kind: tool, col: cell.col, row: cell.row };
    return changed(layout, { scenery: [...layout.scenery, added] });
  }
  if (item.kind === tool) return unchanged(layout, `There is already a ${tool} here.`);
  const swapped: SceneryItem = { id: nextId(layout, tool), kind: tool, col: cell.col, row: cell.row };
  return changed(layout, { scenery: layout.scenery.map((s) => (s === item ? swapped : s)) });
}

/** Applies `tool` to `cell` on `layer`. Rules: see the editor plans; stations and the hill are never touched, and a layer leaves the other's list alone. */
export function applyTool(layout: Layout, tool: Tool, cell: Cell, origin?: Layout, layer: Layer = 'track'): EditResult {
  // The stroke tools first, on both layers, so neither can fall through to Remove below:
  // a tap with Paint lays nothing, and a tap with Erase lifts the one piece tapped.
  if (tool === 'paint') return unchanged(layout, null);
  if (tool === 'erase') {
    const erased = eraseStroke(layout, [cell], layer);
    return { layout: erased.layout, note: erased.note };
  }
  const here = (item: { col: number; row: number }): boolean => item.col === cell.col && item.row === cell.row;
  const track = layout.pieces.find(here);
  const item = layout.scenery.find(here);
  if (layer === 'road') return applyRoad(layout, tool, cell, track, item, origin);
  const roadHere = (layout.road ?? []).some(here);
  if (track && isTurnout(track.kind)) {
    // Turn flips which side the branch leaves, keeping the toe: points the painter made can be put right.
    if (tool !== 'rotate') return unchanged(layout, TURNOUT_NOTE);
    const flipped: TrackPiece = { ...track, kind: track.kind === 'turnout-left' ? 'turnout-right' : 'turnout-left' };
    return changed(layout, { pieces: layout.pieces.map((p) => (p === track ? flipped : p)) });
  }

  if (tool === 'straight' || tool === 'curve') {
    if (item) return unchanged(layout, 'That square has a tree or building on it — remove it first.');
    if (!track) {
      const piece: TrackPiece = { id: trackIdAt(layout, tool, cell, origin), kind: tool, col: cell.col, row: cell.row, rotation: 0 };
      return changed(layout, { pieces: [...layout.pieces, piece] });
    }
    if (track.kind === tool) return changed(layout, { pieces: layout.pieces.map((p) => (p === track ? { ...p, rotation: turned(p.rotation) } : p)) });
    const swapped: TrackPiece = { id: trackIdAt(layout, tool, cell, origin, track), kind: tool, col: cell.col, row: cell.row, rotation: track.rotation };
    return changed(layout, { pieces: layout.pieces.map((p) => (p === track ? swapped : p)) });
  }

  if (tool === 'tree' || tool === 'building') return applyScenery(layout, tool, cell, track, item);

  if (tool === 'rotate') {
    if (!track) return unchanged(layout, 'Nothing to turn on that square — trees and buildings do not turn.');
    return changed(layout, { pieces: layout.pieces.map((p) => (p === track ? { ...p, rotation: turned(p.rotation) } : p)) });
  }

  // remove
  if (track || item) {
    return changed(layout, {
      ...(track ? { pieces: layout.pieces.filter((p) => p !== track) } : {}),
      ...(item ? { scenery: layout.scenery.filter((s) => s !== item) } : {}),
    });
  }
  return unchanged(layout, roadHere ? 'That square has road on it — switch to Road to lift it.' : 'Nothing on that square.');
}

export interface LayoutCheck {
  issues: LayoutIssue[];
  singleLoop: boolean;
  /** How many track pieces there are; 0 reads as an empty table. */
  pieceCount: number;
}

/**
 * Is there exactly one closed loop for the train to run on? Without turnouts that loop must hold
 * every piece; with them the siding's pieces lie off the main loop, and the checker's own
 * `siding` and `stray-piece` rules already account for each one.
 */
function oneLoop(layout: Layout): boolean {
  if (layout.pieces.some((piece) => isTurnout(piece.kind))) return traceLoops(layout).length === 1;
  return isSingleClosedLoop(layout);
}

/** The checker's verdict plus the editor's own question: is the track one closed loop? */
export function checkLayout(layout: Layout): LayoutCheck {
  return { issues: validateLayout(layout), singleLoop: oneLoop(layout), pieceCount: Array.isArray(layout.pieces) ? layout.pieces.length : 0 };
}

/** The train may come back only when the checker has no complaint and the track is one closed loop. */
export function canLeaveEditing(check: LayoutCheck): boolean {
  return check.issues.length === 0 && check.singleLoop;
}

export const EMPTY_BOARD_LINE = 'The table is empty — lay some track; the train waits until it forms one closed loop.';
export const NO_LOOP_LINE = 'No closed loop yet — the train waits until the track forms one loop.';

/** Why the train is not back: `null` when the track is one closed loop; the empty-table wording on a bare table. */
export function loopLine(check: LayoutCheck): string | null {
  if (check.singleLoop) return null;
  return check.pieceCount === 0 ? EMPTY_BOARD_LINE : NO_LOOP_LINE;
}

/** The note shown when Done editing is refused: `''` when it may be left; the loop's own reason when that is all that is wrong. */
export function leaveRefusal(check: LayoutCheck): string {
  if (canLeaveEditing(check)) return '';
  if (check.issues.length > 0) return 'Fix these before the train can come back.';
  return loopLine(check) ?? '';
}

/** `''` when the layout may be left; otherwise a count line, then one `- ` line per problem, the loop line last. */
export function describeProblems(check: LayoutCheck): string {
  if (canLeaveEditing(check)) return '';
  const lines = check.issues.map((issue) => `- ${issue.message}`);
  const loop = loopLine(check);
  if (loop) lines.push(`- ${loop}`);
  return [lines.length === 1 ? '1 problem:' : `${lines.length} problems:`, ...lines].join('\n');
}
