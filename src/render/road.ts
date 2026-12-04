import { Group, Mesh, MeshStandardMaterial } from 'three';
import { ROAD_LINE_WIDTH } from '../track/constants';
import { carParkBays, roadSurface, sidewalkStrips } from '../track/geometry';
import { isCarParkKind, isRoadKind, isRotation } from '../track/pieces';
import type { Layout, RoadPiece } from '../track/types';
import { PALETTE } from './palette';
import { Soup, sweepBox } from './sweep';

// Heights of the rendered road. Model dimensions, not road maths: every
// position along the road comes from `src/track/geometry.ts`. The surface sits
// below the ballast top (0.02 in `track.ts`) so that where the road meets the
// track, the ballast, sleepers and rails stay on top without z-fighting.
export const ROAD_TOP = 0.015;
const LINE_THICKNESS = 0.002;
// The sidewalk's top: a little proud of the asphalt (and of the ballast's 0.02), so the kerb reads as raised.
export const SIDEWALK_TOP = 0.025;

/** The road surface and its centre line for every road piece, in board space. */
export function buildRoad(layout: Layout): Group {
  const group = new Group();
  group.name = 'road';
  // Optional key: a layout stored before roads existed has none, and nothing
  // about a stored layout is trusted, so anything but an array reads as `[]`
  // — the same rule `validateLayout` applies.
  const stored: unknown = (layout as { road?: unknown }).road;
  const pieces = Array.isArray(stored)
    ? (stored as RoadPiece[]).filter((p) => typeof p === 'object' && p !== null && isRoadKind(p.kind) && isRotation(p.rotation))
    : [];
  if (pieces.length === 0) return group;

  const asphalt = new Soup();
  const line = new Soup();
  const sidewalk = new Soup();
  let anySidewalk = false;
  for (const piece of pieces) {
    for (const [left, right] of roadSurface(piece)) sweepBox(asphalt, left, right, 0, ROAD_TOP);
    // A car park's markings are its bay lines, not a centre line; an annex has bay lines and no kerb, like its car park.
    const marks = isCarParkKind(piece.kind) ? carParkBays(piece) : roadSurface(piece, ROAD_LINE_WIDTH);
    for (const [left, right] of marks) sweepBox(line, left, right, ROAD_TOP, ROAD_TOP + LINE_THICKNESS);
    // Anything but `true` reads as a plain road, as the checker does; a car park has no kerb.
    if (piece.sidewalks === true && !isCarParkKind(piece.kind)) {
      anySidewalk = true;
      for (const [left, right] of sidewalkStrips(piece)) sweepBox(sidewalk, left, right, 0, SIDEWALK_TOP);
    }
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

  if (anySidewalk) {
    const sidewalkMesh = new Mesh(sidewalk.toGeometry(), new MeshStandardMaterial({ color: PALETTE.pavement, roughness: 0.9 }));
    sidewalkMesh.name = 'sidewalk';
    sidewalkMesh.receiveShadow = true;
    sidewalkMesh.castShadow = false;
    group.add(sidewalkMesh);
  }
  return group;
}
