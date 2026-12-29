/** A point of the world as page pixels, through the camera: where a bubble over a station goes. */
import { type Camera, Vector3 } from 'three';
import { cellCenter } from '../track/geometry';
import { stationCells } from '../track/stations';
import type { Layout, Station } from '../track/types';

/** How high above the grass a station's bubble points, clear of its name sign. */
export const BUBBLE_HEIGHT = 0.75;

/** The point over the middle platform square, in board space; `null` for a station with no platform. */
export function abovePlatform(layout: Layout, station: Station): { x: number; y: number; z: number } | null {
  const cells = stationCells(layout, station);
  const middle = cells[Math.floor(cells.length / 2)];
  if (!middle) return null;
  const centre = cellCenter(middle.col, middle.row);
  return { x: centre.x, y: BUBBLE_HEIGHT, z: centre.z };
}

/** `point` (world space) in page pixels for a picture drawn at `rect`; `null` when it is behind the camera. */
export function screenPoint(
  point: { x: number; y: number; z: number },
  camera: Camera,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } | null {
  const world = new Vector3(point.x, point.y, point.z);
  if (world.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0) return null;
  const projected = world.project(camera);
  return { x: rect.left + ((projected.x + 1) / 2) * rect.width, y: rect.top + ((1 - projected.y) / 2) * rect.height };
}
