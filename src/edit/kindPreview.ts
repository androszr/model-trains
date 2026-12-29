/**
 * What a Paint stroke or a tap will build, pure: the drawn line tidied (`kindStroke`, track only) and the scenery
 * in its way giving way. Track replaces trees and buildings, road replaces trees; what goes and what is built are
 * one layout, so it is one Undo step. Scenery goes only where something is then built, and every other refusal
 * stays as it was. The input is never mutated. No three, no DOM.
 */
import { pruneFurniture } from '../track/furniture';
import type { Cell } from '../track/geometry';
import { cellKey } from '../track/pieces';
import type { Layout, SceneryItem } from '../track/types';
import { applyTool, type EditResult, type Layer, type Tool } from './edit';
import { kindStroke } from './kindStroke';
import { previewOf, previewPaintStroke, type StrokePreview } from './strokePreview';

export type ThroughPreview = StrokePreview & {
  /** How many of start's trees the result no longer has. */
  treesReplaced: number;
  /** How many of start's trees and buildings the result no longer has. */
  replacedScenery: number;
};

export type KindPreview = ThroughPreview & { straightened: number; joined: number };

const piecesOn = (layout: Layout, layer: Layer): readonly { col: number; row: number }[] => (layer === 'track' ? layout.pieces : (layout.road ?? []));
const squaresOf = (layout: Layout, layer: Layer): Set<string> => new Set(piecesOn(layout, layer).map((p) => cellKey(p.col, p.row)));

/** `previewPaintStroke` with the scenery in the way giving way: worked out without it, then what was not built on is put back. */
export function previewThroughTrees(start: Layout, cells: readonly Cell[], layer: Layer, origin?: Layout): ThroughPreview {
  const removable = new Set<SceneryItem>(layer === 'track' ? start.scenery : start.scenery.filter((s) => s.kind === 'tree'));
  if (removable.size === 0) return { ...previewPaintStroke(start, cells, layer, origin), treesReplaced: 0, replacedScenery: 0 };
  // Only what stands on the stroke's own squares is taken away to work it out: a house beside the line stays in the way
  // of anything the stroke lays without being drawn there (a junction's curve, a platform sliding along).
  const drawn = new Set(cells.map((c) => cellKey(c.col, c.row)));
  const bare: Layout = { ...start, scenery: start.scenery.filter((s) => !(removable.has(s) && drawn.has(cellKey(s.col, s.row)))) };
  const painted = previewPaintStroke(bare, cells, layer, origin).result;
  const unchanged = { ...previewOf(start, { ...painted, layout: start }, layer), treesReplaced: 0, replacedScenery: 0 };
  if (painted.layout === bare) return unchanged;
  const before = squaresOf(start, layer);
  const built = new Set([...squaresOf(painted.layout, layer)].filter((square) => !before.has(square)));
  const scenery = start.scenery.filter((s) => !(removable.has(s) && built.has(cellKey(s.col, s.row))));
  const gone = start.scenery.length - scenery.length;
  let layout: Layout = { ...painted.layout, scenery: gone === 0 ? start.scenery : scenery };
  if (start.furniture !== undefined) layout = pruneFurniture({ ...layout, furniture: start.furniture });
  // Taking the scenery away may have pruned a fence and nothing else: that is no change.
  const same = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((item, i) => item === b[i]);
  if (gone === 0 && same(layout.pieces, start.pieces) && same(layout.road ?? [], start.road ?? [])) return unchanged;
  const kept = new Set(scenery.map((s) => s.id));
  const treesReplaced = start.scenery.filter((s) => s.kind === 'tree' && !kept.has(s.id)).length;
  return { ...previewOf(start, { ...painted, layout }, layer), treesReplaced, replacedScenery: gone };
}

/** The preview a held Paint stroke shows and release commits. Only the track layer is tidied. */
export function previewKindStroke(start: Layout, cells: readonly Cell[], layer: Layer, origin?: Layout): KindPreview {
  const kind = layer === 'track' ? kindStroke(start, cells) : { cells, straightened: 0, joined: 0 };
  return { ...previewThroughTrees(start, kind.cells, layer, origin), straightened: kind.straightened, joined: kind.joined };
}

/** `applyTool`, except that a Straight or Curve blocked only by a tree takes the tree away and lays the piece. */
export function applyToolThroughTrees(layout: Layout, tool: Tool, cell: Cell, origin?: Layout, layer: Layer = 'track'): EditResult & { trees: number } {
  const plain = applyTool(layout, tool, cell, origin, layer);
  const kept = { ...plain, trees: 0 };
  if (plain.layout !== layout || (tool !== 'straight' && tool !== 'curve')) return kept;
  const tree = layout.scenery.find((s) => s.kind === 'tree' && s.col === cell.col && s.row === cell.row);
  if (!tree) return kept;
  const bare: Layout = { ...layout, scenery: layout.scenery.filter((s) => s !== tree) };
  const cleared = applyTool(bare, tool, cell, origin, layer);
  return cleared.layout === bare ? kept : { ...cleared, trees: 1 };
}
