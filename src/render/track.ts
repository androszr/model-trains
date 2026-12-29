import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { bridgeDeckIds } from '../track/bridges';
import { SLEEPER_LENGTH, TRACK_GAUGE } from '../track/constants';
import { centerlineLifts, embankmentSides, legsOf, offsetCenterline, sleeperPlacements } from '../track/geometry';
import type { Layout } from '../track/types';
import { buildBridges } from './bridge';
import { buildBufferStops } from './bufferStop';
import { stuff } from './look/stuff';
import { PALETTE } from './palette';
import { Soup, sweepBox } from './sweep';

const bankPoint = (p: { x: number; y: number; z: number }): Vector3 => new Vector3(p.x, p.y, p.z);

// Heights and cross-sections of the rendered parts. These are model
// dimensions, not track maths: every position along the track comes from
// `src/track/geometry.ts`.
const BALLAST_WIDTH = 0.42;
const BALLAST_TOP = 0.02;
const SLEEPER_HEIGHT = 0.025;
const SLEEPER_WIDTH = 0.04;
const SLEEPER_TOP = BALLAST_TOP + SLEEPER_HEIGHT;
const RAIL_WIDTH = 0.025;
const RAIL_HEIGHT = 0.03;
/** Height of the top of the rails above the grass: where a wheel rests. */
export const RAIL_TOP = SLEEPER_TOP + RAIL_HEIGHT;

/**
 * Rails, sleepers and ballast for every piece of the layout, in board space, and a bridge for every raised
 * straight standing over another piece in `context` (the layout the railway is judged in; a stroke's ghost
 * passes the stroke's result). A bridge deck stands on its own walls, so it has no earth bank under it.
 */
export function buildTrack(layout: Layout, context: Layout = layout): Group {
  const group = new Group();
  group.name = 'track';

  const rails = new Soup();
  const ballast = new Soup();
  const placements = layout.pieces.flatMap((piece) => sleeperPlacements(piece));

  for (const leg of layout.pieces.flatMap((piece) => legsOf(piece))) {
    const half = TRACK_GAUGE / 2;
    const lift = centerlineLifts(leg);
    for (const side of [half, -half]) {
      sweepBox(
        rails,
        offsetCenterline(leg, side + RAIL_WIDTH / 2),
        offsetCenterline(leg, side - RAIL_WIDTH / 2),
        SLEEPER_TOP,
        SLEEPER_TOP + RAIL_HEIGHT,
        lift,
      );
    }
    sweepBox(ballast, offsetCenterline(leg, BALLAST_WIDTH / 2), offsetCenterline(leg, -BALLAST_WIDTH / 2), 0, BALLAST_TOP, lift);
  }

  const ballastMesh = new Mesh(ballast.toGeometry(), stuff('ballast', PALETTE.ballast, { roughness: 1 }));
  ballastMesh.name = 'ballast';
  ballastMesh.receiveShadow = true;

  const railMesh = new Mesh(rails.toGeometry(), new MeshStandardMaterial({ color: PALETTE.railSteel, metalness: 0.6, roughness: 0.4 }));
  railMesh.name = 'rails';
  railMesh.castShadow = true;
  railMesh.receiveShadow = true;

  const sleepers = new InstancedMesh(
    new BoxGeometry(SLEEPER_LENGTH, SLEEPER_HEIGHT, SLEEPER_WIDTH),
    new MeshStandardMaterial({ color: PALETTE.sleeperWood, roughness: 0.9 }),
    placements.length,
  );
  sleepers.name = 'sleepers';
  sleepers.castShadow = true;
  sleepers.receiveShadow = true;
  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const scale = new Vector3(1, 1, 1);
  placements.forEach((placement, index) => {
    rotation.setFromAxisAngle(up, placement.angle);
    matrix.compose(new Vector3(placement.x, BALLAST_TOP + SLEEPER_HEIGHT / 2 + (placement.y ?? 0), placement.z), rotation, scale);
    sleepers.setMatrixAt(index, matrix);
  });
  sleepers.instanceMatrix.needsUpdate = true;
  sleepers.computeBoundingSphere();

  // Raised straights stand on a bank of earth; one mesh, present only when some piece is raised.
  const bank = new Soup();
  let raised = false;
  const decks = bridgeDeckIds(context);
  for (const piece of layout.pieces) {
    if (decks.has(piece.id)) continue;
    const sides = embankmentSides(piece, BALLAST_WIDTH / 2);
    if (!sides) continue;
    raised = true;
    const [left, right] = sides;
    // Each side faces outward and up: the left side's top edge first, the right side's foot edge first.
    bank.quad(bankPoint(left.top[0]), bankPoint(left.top[1]), bankPoint(left.foot[1]), bankPoint(left.foot[0]));
    bank.quad(bankPoint(right.top[0]), bankPoint(right.foot[0]), bankPoint(right.foot[1]), bankPoint(right.top[1]));
  }
  if (raised) {
    const bankMesh = new Mesh(bank.toGeometry(), new MeshStandardMaterial({ color: PALETTE.embankment, roughness: 1 }));
    bankMesh.name = 'embankment';
    bankMesh.receiveShadow = true;
    group.add(bankMesh);
  }

  group.add(ballastMesh, sleepers, railMesh, buildBridges(layout, context), buildBufferStops(layout));
  return group;
}
