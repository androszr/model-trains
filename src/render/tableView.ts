/**
 * Where the camera stands while building: nearly straight above the middle of the table, far enough that
 * the whole table is in the picture. Pure maths, no `three`.
 */
import { CELL_SIZE } from '../track/constants';
import type { Layout } from '../track/types';

/** How far from straight down the camera leans, so trees and houses still read as standing up. */
export const TABLE_TILT = 0.2;
/** Half a square of table edge stays in the picture round the grid. */
const EDGE = 0.5 * CELL_SIZE;

export function tableViewOffset(board: Layout['board'], aspect: number, fov: number): { x: number; y: number; z: number } {
  const halfWidth = (board.cols * CELL_SIZE) / 2 + EDGE;
  const halfDepth = (board.rows * CELL_SIZE) / 2 + EDGE;
  const tanUp = Math.tan((fov * Math.PI) / 360);
  const tanAcross = tanUp * aspect;
  const sin = Math.sin(TABLE_TILT);
  const cos = Math.cos(TABLE_TILT);
  let distance = 0;
  for (const x of [-halfWidth, halfWidth]) {
    for (const z of [-halfDepth, halfDepth]) {
      // The corner's distance toward the camera, and across the picture from its middle.
      const toward = z * sin;
      const up = -z * cos;
      distance = Math.max(distance, toward + Math.abs(x) / tanAcross, toward + Math.abs(up) / tanUp);
    }
  }
  return { x: 0, y: distance * cos, z: distance * sin };
}
