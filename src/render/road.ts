import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { roadBridgeDeckIds } from '../track/bridges';
import { ROAD_LINE_WIDTH } from '../track/constants';
import { carParkBays, roadEmbankmentSides, roadLifts, roadSurface, sidewalkStrips } from '../track/geometry';
import { isCarParkKind, isRoadKind, isRotation } from '../track/pieces';
import type { Layout, RoadPiece } from '../track/types';
import { buildBridges } from './bridge';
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

const bankPoint = (p: { x: number; y: number; z: number }): Vector3 => new Vector3(p.x, p.y, p.z);

/** The road surface and its centre line for every road piece, in board space; a raised straight standing over a line or road in `context` is a bridge deck, not a bank. */
export function buildRoad(layout: Layout, context: Layout = layout): Group {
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

  const decks = roadBridgeDeckIds(context);
  const asphalt = new Soup();
  const line = new Soup();
  const sidewalk = new Soup();
  const bank = new Soup();
  let raised = false;
  let anySidewalk = false;
  for (const piece of pieces) {
    // A raised straight's strips are two points in port order; everything else passes no lift and draws flat.
    const lift = roadLifts(piece);
    const sides = decks.has(piece.id) ? null : roadEmbankmentSides(piece);
    if (sides) {
      raised = true;
      const [left, right] = sides;
      // Each side faces outward and up: the left side's top edge first, the right side's foot edge first.
      bank.quad(bankPoint(left.top[0]), bankPoint(left.top[1]), bankPoint(left.foot[1]), bankPoint(left.foot[0]));
      bank.quad(bankPoint(right.top[0]), bankPoint(right.foot[0]), bankPoint(right.foot[1]), bankPoint(right.top[1]));
    }
    for (const [left, right] of roadSurface(piece)) sweepBox(asphalt, left, right, 0, ROAD_TOP, lift);
    // A car park's markings are its bay lines, not a centre line; an annex has bay lines and no kerb, like its car park.
    const marks = isCarParkKind(piece.kind) ? carParkBays(piece) : roadSurface(piece, ROAD_LINE_WIDTH);
    for (const [left, right] of marks) sweepBox(line, left, right, ROAD_TOP, ROAD_TOP + LINE_THICKNESS, lift);
    // Anything but `true` reads as a plain road, as the checker does; a car park has no kerb.
    if (piece.sidewalks === true && !isCarParkKind(piece.kind)) {
      anySidewalk = true;
      for (const [left, right] of sidewalkStrips(piece)) sweepBox(sidewalk, left, right, 0, SIDEWALK_TOP, lift);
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

  if (raised) {
    const bankMesh = new Mesh(bank.toGeometry(), new MeshStandardMaterial({ color: PALETTE.embankment, roughness: 1 }));
    bankMesh.name = 'road-embankment';
    bankMesh.receiveShadow = true;
    group.add(bankMesh);
  }
  group.add(asphaltMesh, lineMesh);
  const bridges = buildBridges(layout, context, 'road');
  if (bridges.children.length > 0) group.add(bridges);

  if (anySidewalk) {
    const sidewalkMesh = new Mesh(sidewalk.toGeometry(), new MeshStandardMaterial({ color: PALETTE.pavement, roughness: 0.9 }));
    sidewalkMesh.name = 'sidewalk';
    sidewalkMesh.receiveShadow = true;
    sidewalkMesh.castShadow = false;
    group.add(sidewalkMesh);
  }
  return group;
}
