import { roadPortsOf } from './pieces';
import type { FurnitureItem, Layout } from './types';

/**
 * Whether a piece of street furniture still has what it stands on: a fence needs a building on its square, a
 * lamp a sidewalked straight or tee on its square with its side across the pavement (not where the road leaves).
 * The same rule the checker's `fence-off-plot` and `lamp-off-pavement` apply.
 */
export function furnitureHasGround(item: FurnitureItem, layout: Pick<Layout, 'scenery' | 'road'>): boolean {
  const here = (p: { col: number; row: number }): boolean => p.col === item.col && p.row === item.row;
  if (item.kind === 'fence') return layout.scenery.some((s) => here(s) && s.kind === 'building');
  return (layout.road ?? []).some((p) => here(p) && (p.kind === 'straight' || p.kind === 'tee') && p.sidewalks === true && !roadPortsOf(p).includes(item.side));
}

/**
 * The layout without any furniture that has lost its ground (a house or a pavement an edit took away). Pure:
 * a layout with no `furniture` key, or whose furniture all stands, is returned as the very same object, and a
 * list that lost nothing keeps its array, so the editor's whole-swap test stays quiet.
 */
export function pruneFurniture<T extends Layout>(layout: T): T {
  const list = layout.furniture;
  if (!Array.isArray(list)) return layout;
  const kept = list.filter((item) => furnitureHasGround(item, layout));
  return kept.length === list.length ? layout : { ...layout, furniture: kept };
}
