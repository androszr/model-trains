import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments } from 'three';
import { CELL_SIZE } from '../track/constants';
import type { Layout } from '../track/types';
import { PALETTE } from './palette';

/** The world child's name; the app finds it by this to show, hide and rebuild it. */
export const GRID_NAME = 'grid';

/** Just above the grass, under the ballast. */
export const GRID_Y = 0.004;

/** Faint lines round every square of the table, in board space. */
export function buildGrid(board: Layout['board']): LineSegments {
  const width = board.cols * CELL_SIZE;
  const depth = board.rows * CELL_SIZE;
  const points: number[] = [];
  for (let col = 0; col <= board.cols; col += 1) points.push(col * CELL_SIZE, GRID_Y, 0, col * CELL_SIZE, GRID_Y, depth);
  for (let row = 0; row <= board.rows; row += 1) points.push(0, GRID_Y, row * CELL_SIZE, width, GRID_Y, row * CELL_SIZE);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  const grid = new LineSegments(geometry, new LineBasicMaterial({ color: PALETTE.gridLine, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }));
  grid.name = GRID_NAME;
  return grid;
}
