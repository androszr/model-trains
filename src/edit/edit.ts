/**
 * Pure layout editing: a tool applied to one square gives a new `Layout` of
 * the unchanged stored shape (or the same object back, with a one-line note,
 * when the tap did nothing). The input is never mutated. Imports `src/track/`
 * only — no three, no DOM.
 */
import { pruneFurniture } from '../track/furniture';
import type { Cell } from '../track/geometry';
import { isRaised } from '../track/grade';
import { isTurnout } from '../track/pieces';
import { routeStart } from '../track/route';
import type { Layout, LayoutIssue, RoadPiece, Rotation, SceneryItem, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';
import { bulldozeArea } from './bulldoze';
import { healJunctions } from './junction';
import { BRIDGE_SQUARE_NOTE, eraseStroke, RAISED_NOTE, RAISED_ROAD_NOTE, RAISED_ROAD_PIECE_NOTE, TRACK_ON_RAISED_ROAD_NOTE, upperPiece } from './paint';
import { ROAD_SLOPE_HINT, SLOPE_HINT } from './slope';

export type Tool = 'straight' | 'curve' | 'tree' | 'building' | 'rotate' | 'remove' | 'paint' | 'erase' | 'bulldoze' | 'slope' | 'scenery' | 'station';

/** Which list the straight, curve, turn and remove tools act on. Trees and buildings are the same on both. */
export type Layer = 'track' | 'road';

export const LAYERS: readonly Layer[] = ['track', 'road'];

/** The tap tools in the order of the strip; keys 1 to 6 follow it. */
export const TOOLS: readonly Tool[] = ['straight', 'curve', 'tree', 'building', 'rotate', 'remove'];

/** The stroke tools, after the tap tools in the strip: a press-and-drag paints or erases a line (keys P and X). */
export const STROKE_TOOLS: readonly Tool[] = ['paint', 'erase'];

/** The area tool, after the stroke tools in the strip (key D): a press-and-drag draws a box and letting go clears everything inside it. */
export const AREA_TOOLS: readonly Tool[] = ['bulldoze'];

/** The Slope tool, after Bulldoze in the strip (key G): a press-and-drag along a straight stretch of track raises or lowers it. */
export const SLOPE_TOOLS: readonly Tool[] = ['slope'];

/** The Scenery brush, after the Slope tool in the strip (key C): a press-and-drag scatters trees or buildings (plan 14, `sceneryBrush.ts`). */
export const SCENERY_TOOLS: readonly Tool[] = ['scenery'];

/** The Station tool, after the Slope tool in the strip (key N): the app routes its taps to `station.ts`, not to `applyTool`. */
export const STATION_TOOLS: readonly Tool[] = ['station'];

export interface EditResult {
  /** The input object itself when nothing changed, a new object otherwise. */
  layout: Layout;
  /** A one-line plain sentence when the tap did nothing; `null` otherwise. */
  note: string | null;
}

/**
 * The note line after a tap with `tool`. A Scenery brush press that planted nothing ends as a tap, and its release already
 * said why ("Nothing new to plant here."): that line survives, as does what a Paint click said on release, where every other tool shows the tap's own note.
 */
export function tapNote(tool: Tool, held: string | null, result: EditResult): string | null {
  return tool === 'scenery' || tool === 'paint' ? held : result.note;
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
  const stack = roadList.filter(here);
  const roadHere = upperPiece(stack);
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

  // A square where two roads cross: the turning tools refuse, Remove lifts the upper road.
  if (stack.length > 1) {
    if (tool === 'straight' || tool === 'curve' || tool === 'rotate') return unchanged(layout, BRIDGE_SQUARE_NOTE);
    if (tool === 'remove') {
      return changed(layout, {
        road: roadList.filter((r) => r !== roadHere),
        ...(item ? { scenery: layout.scenery.filter((s) => s !== item) } : {}),
      });
    }
  }

  // A raised road piece is never turned or swapped: that would flip what its heights mean or drop them.
  if (roadHere && isRaised(roadHere) && (tool === 'straight' || tool === 'curve' || tool === 'rotate')) return unchanged(layout, RAISED_ROAD_PIECE_NOTE);
  if ((tool === 'straight' || tool === 'curve') && track && isRaised(track)) return unchanged(layout, RAISED_ROAD_NOTE);
  if (tool === 'rotate' && roadHere && track && isRaised(track)) return unchanged(layout, RAISED_ROAD_NOTE);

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

/** Applies `tool` to `cell` on `layer`. Rules: see the editor plans; stations are edited by `station.ts` and the hill is never touched, and a layer leaves the other's list alone. */
export function applyTool(layout: Layout, tool: Tool, cell: Cell, origin?: Layout, layer: Layer = 'track'): EditResult {
  const result = applyToolHere(layout, tool, cell, origin, layer);
  // A fence or a lamp post whose house or pavement this tap took away goes with it.
  return result.layout === layout ? result : { ...result, layout: pruneFurniture(result.layout) };
}

function applyToolHere(layout: Layout, tool: Tool, cell: Cell, origin?: Layout, layer: Layer = 'track'): EditResult {
  // A Station tap is routed by the app to `stationTap` (station.ts); this line keeps the tool from
  // falling through to Remove below, which would lift whatever track is on the square.
  if (tool === 'station') return unchanged(layout, null);
  // The stroke tools first, on both layers, so neither can fall through to Remove below:
  // a tap with Paint lays nothing, and a tap with Erase lifts the one piece tapped.
  if (tool === 'paint') return unchanged(layout, null);
  if (tool === 'erase') {
    const erased = eraseStroke(layout, [cell], layer);
    return { layout: erased.layout, note: erased.note };
  }
  // A tap with Bulldoze clears the one square, both layers and its scenery, whichever layer is chosen.
  if (tool === 'bulldoze') {
    const cleared = bulldozeArea(layout, { col: cell.col, row: cell.row, cols: 1, rows: 1 });
    return { layout: cleared.layout, note: cleared.note };
  }
  // A tap with Slope changes nothing: the drag does the work, and the tap must not fall through to Remove.
  if (tool === 'slope') return unchanged(layout, layer === 'road' ? ROAD_SLOPE_HINT : SLOPE_HINT);
  // A tap with the Scenery brush changes nothing: the drag does the work, and the tap must not fall through to Remove.
  if (tool === 'scenery') return unchanged(layout, null);
  const here = (item: { col: number; row: number }): boolean => item.col === cell.col && item.row === cell.row;
  const track = layout.pieces.find(here);
  const item = layout.scenery.find(here);
  if (layer === 'road') {
    const r = applyRoad(layout, tool, cell, track, item, origin);
    return tool === 'remove' && r.layout !== layout ? { layout: healJunctions(layout, r.layout), note: r.note } : r;
  }
  const roadHere = (layout.road ?? []).some(here);
  const raisedRoadHere = (layout.road ?? []).some((r) => here(r) && isRaised(r));
  // A bridge square holds two lines: the turning tools refuse, Remove lifts the upper one.
  const stack = layout.pieces.filter(here);
  if (stack.length > 1) {
    if (tool === 'straight' || tool === 'curve' || tool === 'rotate') return unchanged(layout, BRIDGE_SQUARE_NOTE);
    if (tool === 'remove') {
      const upper = upperPiece(stack);
      return changed(layout, { pieces: layout.pieces.filter((p) => p !== upper), ...(item ? { scenery: layout.scenery.filter((s) => s !== item) } : {}) });
    }
  }
  // The line under a raised road is a bridge square too: Turn would swing it out from under the deck.
  if (tool === 'rotate' && track && raisedRoadHere) return unchanged(layout, BRIDGE_SQUARE_NOTE);
  if (track && isTurnout(track.kind)) {
    // Turn flips which side the branch leaves, keeping the toe: points the painter made can be put right.
    if (tool !== 'rotate') return unchanged(layout, TURNOUT_NOTE);
    const flipped: TrackPiece = { ...track, kind: track.kind === 'turnout-left' ? 'turnout-right' : 'turnout-left' };
    return changed(layout, { pieces: layout.pieces.map((p) => (p === track ? flipped : p)) });
  }

  if (raisedRoadHere && (tool === 'straight' || tool === 'curve')) return unchanged(layout, TRACK_ON_RAISED_ROAD_NOTE);

  // A raised piece is never turned or swapped: that would flip what its heights mean or drop them.
  if (track && isRaised(track) && (tool === 'straight' || tool === 'curve' || tool === 'rotate')) return unchanged(layout, RAISED_NOTE);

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
  /** The train has a starting place (`routeStart(layout) !== null`). */
  startable: boolean;
  /** How many track pieces there are; 0 reads as an empty table. */
  pieceCount: number;
}

/** The checker's verdict plus the editor's own question: has the train somewhere to start? */
export function checkLayout(layout: Layout): LayoutCheck {
  return {
    issues: validateLayout(layout),
    startable: routeStart(layout) !== null,
    pieceCount: Array.isArray(layout.pieces) ? layout.pieces.length : 0,
  };
}

/** The train may come back only when the checker has no complaint and there is somewhere to start. */
export function canLeaveEditing(check: LayoutCheck): boolean {
  return check.issues.length === 0 && check.startable;
}

export const EMPTY_BOARD_LINE = 'The table is empty — lay some track for the train to run on.';
export const NO_START_LINE = 'There is no track the train can stand on yet.';

/** Why the train is not back: `null` when it has somewhere to start; the empty-table wording on a bare table. */
export function startLine(check: LayoutCheck): string | null {
  if (check.startable) return null;
  return check.pieceCount === 0 ? EMPTY_BOARD_LINE : NO_START_LINE;
}

/** The note shown when Done editing is refused: `''` when it may be left; the start's own reason when that is all that is wrong. */
export function leaveRefusal(check: LayoutCheck): string {
  if (canLeaveEditing(check)) return '';
  if (check.issues.length > 0) return 'Fix these before the train can come back.';
  return startLine(check) ?? '';
}

/** `''` when the layout may be left; otherwise a count line, then one `- ` line per problem, the start line last. */
export function describeProblems(check: LayoutCheck): string {
  if (canLeaveEditing(check)) return '';
  const lines = check.issues.map((issue) => `- ${issue.message}`);
  const start = startLine(check);
  if (start) lines.push(`- ${start}`);
  return [lines.length === 1 ? '1 problem:' : `${lines.length} problems:`, ...lines].join('\n');
}
