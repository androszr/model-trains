/**
 * The preview of a Paint stroke: which pieces it will add or change, which squares it cannot build
 * and how many pieces that is. Everything comes from one call to `bridgeStroke` (`paintStroke`, then a same-layer
 * crossing lifted onto a bridge), so the preview and what letting go builds cannot differ; `kindPreview.ts` wraps it
 * to tidy the line and let scenery give way. Pure: the input is never mutated. No three, no DOM.
 */
import type { Cell } from '../track/geometry';
import { endLevels, pieceLevel, pieceRise } from '../track/grade';
import type { Layout, RoadPiece, TrackPiece } from '../track/types';
import { bridgeStroke } from './bridgeStroke';
import type { Layer } from './edit';
import type { StrokeResult } from './paint';

export interface StrokePreview {
  /** The layout the stroke builds: what release commits. */
  result: StrokeResult;
  /** Start's version, name and board with only the added or changed pieces of `layer`; nothing else. */
  ghost: Layout;
  /** Start with the replaced pieces of `layer` taken out. */
  under: Layout;
  /** Ids of start's pieces of `layer` the result no longer holds unchanged, sorted. */
  replaced: readonly string[];
  /** The ghost's piece count. */
  laid: number;
  /** The squares the stroke cannot build. */
  refused: readonly Cell[];
}

type Piece = TrackPiece | RoadPiece;

const piecesOf = (layout: Layout, layer: Layer): Piece[] => (layer === 'track' ? layout.pieces : Array.isArray(layout.road) ? layout.road : []);

/** Everything that makes one piece the same piece as another. */
const identity = (piece: Piece): string => {
  const sidewalks = (piece as RoadPiece).sidewalks === true ? 'w' : '';
  return `${piece.id}|${piece.kind}|${piece.col}|${piece.row}|${piece.rotation}|${sidewalks}|${pieceLevel(piece)}|${pieceRise(piece)}`;
};

/**
 * Start's version, name and board with only the pieces of `layer` that `result` adds or changes; nothing else. The one
 * definition of "what changed" that the stroke ghost and the hover preview share.
 */
export function changedPieces(start: Layout, result: Layout, layer: Layer): Layout {
  const beforeKeys = new Set(piecesOf(start, layer).map(identity));
  const added = piecesOf(result, layer).filter((p) => !beforeKeys.has(identity(p)));
  return {
    version: start.version,
    name: start.name,
    board: start.board,
    pieces: layer === 'track' ? (added as TrackPiece[]) : [],
    scenery: [],
    ...(layer === 'road' ? { road: added as RoadPiece[] } : {}),
  };
}

/** Works out the stroke's preview from the layout the stroke began on. */
export function previewPaintStroke(start: Layout, cells: readonly Cell[], layer: Layer, origin?: Layout): StrokePreview {
  return previewOf(start, bridgeStroke(start, cells, layer, origin), layer);
}

/** How `result` differs from `start` on `layer`, as a preview. */
export function previewOf(start: Layout, result: StrokeResult, layer: Layer): StrokePreview {
  const before = piecesOf(start, layer);
  const after = piecesOf(result.layout, layer);
  const afterKeys = new Set(after.map(identity));
  const ghost = changedPieces(start, result.layout, layer);
  const laid = piecesOf(ghost, layer).length;
  const replaced = before.filter((p) => !afterKeys.has(identity(p))).map((p) => p.id).sort();
  const gone = new Set(replaced);
  const under: Layout =
    result.layout === start || gone.size === 0
      ? start
      : layer === 'track'
        ? { ...start, pieces: start.pieces.filter((p) => !gone.has(p.id)) }
        : { ...start, road: before.filter((p) => !gone.has(p.id)) as RoadPiece[] };
  return { result, ghost, under, replaced, laid, refused: result.refused };
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The message line while a stroke is held: the running count, and the first reason a square cannot be built. */
export function describeStrokePreview(preview: StrokePreview): string {
  const { laid, refused, result } = preview;
  const top = Math.max(0, ...[...preview.ghost.pieces, ...(preview.ghost.road ?? [])].flatMap((p) => endLevels(p)));
  // A click on a junction, or a platform that just made room, is said at once, while the button is still held.
  if (result.junction && result.note && (result.junction.how === 'click' || (refused.length === 0 && result.junction.room !== 'none'))) return result.note;
  const head = laid === 0 ? 'Nothing new to lay here.' : `Laying ${plural(laid, 'piece', 'pieces')}${top > 0 ? `, rising to a bridge ${plural(top, 'step', 'steps')} up` : ''}.`;
  if (refused.length === 0) return head;
  const blocked = `${plural(refused.length, 'square', 'squares')} can't be built`;
  const reason = result.note ? `: ${result.note}` : '.';
  return laid === 0 ? `${blocked}${reason}` : `${head.slice(0, -1)} — ${blocked}${reason}`;
}
