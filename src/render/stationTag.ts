/** How far the hover tag sits from the pointer, in CSS pixels. */
export const TAG_GAP = 14;

/**
 * Where the station-name tag goes for a pointer at (`x`, `y`): above and to
 * the right of it, flipped below or to the left where it would leave the
 * `viewWidth` × `viewHeight` window, and never closer than `TAG_GAP / 2` to
 * an edge. Pure; sizes and positions are CSS pixels.
 */
export function placeTag(
  x: number,
  y: number,
  tagWidth: number,
  tagHeight: number,
  viewWidth: number,
  viewHeight: number,
): { left: number; top: number } {
  const edge = TAG_GAP / 2;
  let left = x + TAG_GAP;
  if (left + tagWidth > viewWidth - edge) left = x - TAG_GAP - tagWidth;
  let top = y - TAG_GAP - tagHeight;
  if (top < edge) top = y + TAG_GAP;
  left = Math.min(Math.max(edge, left), Math.max(edge, viewWidth - edge - tagWidth));
  top = Math.min(Math.max(edge, top), Math.max(edge, viewHeight - edge - tagHeight));
  return { left, top };
}
