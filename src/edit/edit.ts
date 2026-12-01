/**
 * Pure layout editing: a tool applied to one square gives a new `Layout` of
 * the unchanged stored shape (or the same object back, with a one-line note,
 * when the tap did nothing). The input is never mutated. Imports `src/track/`
 * only — no three, no DOM.
 */
import { isSingleClosedLoop, traceLoops } from '../track/connectivity';
import type { Cell } from '../track/geometry';
import { isTurnout } from '../track/pieces';
import type { Layout, LayoutIssue, Rotation, SceneryItem, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';

export type Tool = 'straight' | 'curve' | 'tree' | 'building' | 'rotate' | 'remove';

/** The tools in the order of the strip; keys 1 to 6 follow it. */
export const TOOLS: readonly Tool[] = ['straight', 'curve', 'tree', 'building', 'rotate', 'remove'];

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
function trackIdAt(layout: Layout, kind: string, cell: Cell, origin: Layout | undefined, replacing?: TrackPiece): string {
  const old = origin?.pieces.find((p) => p.col === cell.col && p.row === cell.row);
  if (old) {
    const held = layout.pieces.some((p) => p !== replacing && p.id === old.id) || layout.scenery.some((s) => s.id === old.id);
    const named = (layout.road ?? []).some((r) => r.id === old.id) || (layout.structures ?? []).some((s) => s.id === old.id) || layout.hill?.id === old.id;
    if (!held && !named) return old.id;
  }
  return nextId(layout, kind);
}

const unchanged = (layout: Layout, note: string): EditResult => ({ layout, note });
const changed = (layout: Layout, patch: Partial<Pick<Layout, 'pieces' | 'scenery'>>): EditResult => ({ layout: { ...layout, ...patch }, note: null });
const turned = (rotation: Rotation): Rotation => ((rotation + 1) % 4) as Rotation;

const TURNOUT_NOTE = "Turnouts can't be edited yet.";

/** Applies `tool` to `cell`. Rules: see the editor plan; the road, stations and hill are never touched. */
export function applyTool(layout: Layout, tool: Tool, cell: Cell, origin?: Layout): EditResult {
  const here = (item: { col: number; row: number }): boolean => item.col === cell.col && item.row === cell.row;
  const track = layout.pieces.find(here);
  const item = layout.scenery.find(here);
  const roadHere = (layout.road ?? []).some(here);
  if (track && isTurnout(track.kind)) return unchanged(layout, TURNOUT_NOTE);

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

  if (tool === 'tree' || tool === 'building') {
    if (track) return unchanged(layout, 'That square has track on it — remove it first.');
    if (!item) {
      const added: SceneryItem = { id: nextId(layout, tool), kind: tool, col: cell.col, row: cell.row };
      return changed(layout, { scenery: [...layout.scenery, added] });
    }
    if (item.kind === tool) return unchanged(layout, `There is already a ${tool} here.`);
    const swapped: SceneryItem = { id: nextId(layout, tool), kind: tool, col: cell.col, row: cell.row };
    return changed(layout, { scenery: layout.scenery.map((s) => (s === item ? swapped : s)) });
  }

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
  return unchanged(layout, roadHere ? "The road can't be edited yet." : 'Nothing on that square.');
}

export interface LayoutCheck {
  issues: LayoutIssue[];
  singleLoop: boolean;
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
  return { issues: validateLayout(layout), singleLoop: oneLoop(layout) };
}

/** The train may come back only when the checker has no complaint and the track is one closed loop. */
export function canLeaveEditing(check: LayoutCheck): boolean {
  return check.issues.length === 0 && check.singleLoop;
}

const LOOP_LINE = 'The track is not one closed loop, so the train has nowhere to run.';

/** `''` when the layout may be left; otherwise a count line, then one `- ` line per problem, the loop line last. */
export function describeProblems(check: LayoutCheck): string {
  if (canLeaveEditing(check)) return '';
  const lines = check.issues.map((issue) => `- ${issue.message}`);
  if (!check.singleLoop) lines.push(`- ${LOOP_LINE}`);
  return [lines.length === 1 ? '1 problem:' : `${lines.length} problems:`, ...lines].join('\n');
}
