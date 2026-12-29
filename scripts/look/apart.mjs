/** No dot of the two games may be further apart than this, of 255. */
export const APART = 2;

/**
 * How far the two pictures are apart: the greatest step of any dot, how many dots are over the limit, and where the
 * first three of those are (enough to tell the known difference from any other).
 */
export function apart(a, b) {
  if (a.width !== b.width || a.height !== b.height) return { most: 255, over: a.width * a.height, where: [] };
  let most = 0;
  let over = 0;
  const where = [];
  for (let y = 0; y < a.height; y++)
    for (let x = 0; x < a.width; x++) {
      let worst = 0;
      for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(a.data[(y * a.width + x) * a.channels + k] - b.data[(y * b.width + x) * b.channels + k]));
      if (worst > most) most = worst;
      if (worst > APART) {
        over += 1;
        if (where.length < 3) where.push([x, y]);
      }
    }
  return { most, over, where };
}
