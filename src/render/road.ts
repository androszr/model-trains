import { Group, Mesh, MeshStandardMaterial } from 'three';
import { ROAD_LINE_WIDTH } from '../track/constants';
import { roadEdges } from '../track/geometry';
import type { Layout, RoadPiece } from '../track/types';
import { PALETTE } from './palette';
import { Soup, sweepBox } from './sweep';

// Heights of the rendered road. Model dimensions, not road maths: every
// position along the road comes from `src/track/geometry.ts`. The surface sits
// below the ballast top (0.02 in `track.ts`) so that where the road meets the
// track, the ballast, sleepers and rails stay on top without z-fighting.
export const ROAD_TOP = 0.015;
const LINE_THICKNESS = 0.002;

/** The road surface and its centre line for every road piece, in board space. */
export function buildRoad(layout: Layout): Group {
  const group = new Group();
  group.name = 'road';
  // Optional key: a layout stored before roads existed has none, and nothing
  // about a stored layout is trusted, so anything but an array reads as `[]`
  // — the same rule `validateLayout` applies.
  const stored: unknown = (layout as { road?: unknown }).road;
  const pieces = Array.isArray(stored) ? (stored as RoadPiece[]) : [];
  if (pieces.length === 0) return group;

  const asphalt = new Soup();
  const line = new Soup();
  for (const piece of pieces) {
    const [left, right] = roadEdges(piece);
    sweepBox(asphalt, left, right, 0, ROAD_TOP);
    const [lineLeft, lineRight] = roadEdges(piece, ROAD_LINE_WIDTH);
    sweepBox(line, lineLeft, lineRight, ROAD_TOP, ROAD_TOP + LINE_THICKNESS);
  }

  const asphaltMesh = new Mesh(asphalt.toGeometry(), new MeshStandardMaterial({ color: PALETTE.asphalt, roughness: 0.95 }));
  asphaltMesh.name = 'asphalt';
  asphaltMesh.receiveShadow = true;
  asphaltMesh.castShadow = false;

  const lineMesh = new Mesh(line.toGeometry(), new MeshStandardMaterial({ color: PALETTE.roadLine, roughness: 0.8 }));
  lineMesh.name = 'road-line';
  lineMesh.receiveShadow = true;
  lineMesh.castShadow = false;

  group.add(asphaltMesh, lineMesh);
  return group;
}
