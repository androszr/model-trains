/**
 * The one difference from the old game the person has taken: "record the 2 dots as a known difference around the
 * moving car". The ready-made railway, the whole table by day: a car on the road's lower run, between the two houses,
 * is caught a step apart. At most 2 dots, inside that place (in points, from the window's top left); anything else
 * that is more than 2 of 255 apart is a difference.
 */
export const KNOWN = { railway: 'ready', view: 'whole table', dots: 2, left: 550, right: 800, top: 575, bottom: 610 };

/** `over` is the list of dots too far apart, `[x, y]` in the picture's own dots; `scale` is dots a point. */
export function isKnown(railway, view, scale, over) {
  if (railway !== KNOWN.railway || view !== KNOWN.view) return false;
  if (over.length === 0 || over.length > KNOWN.dots) return false;
  return over.every(([x, y]) => x >= KNOWN.left * scale && x < KNOWN.right * scale && y >= KNOWN.top * scale && y < KNOWN.bottom * scale);
}
