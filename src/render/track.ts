import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { SLEEPER_LENGTH, TRACK_GAUGE } from '../track/constants';
import { legsOf, offsetCenterline, sleeperPlacements } from '../track/geometry';
import type { Layout } from '../track/types';
import { PALETTE } from './palette';
import { Soup, sweepBox } from './sweep';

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

/** Rails, sleepers and ballast for every piece of the layout, in board space. */
export function buildTrack(layout: Layout): Group {
  const group = new Group();
  group.name = 'track';

  const rails = new Soup();
  const ballast = new Soup();
  const placements = layout.pieces.flatMap((piece) => sleeperPlacements(piece));

  for (const leg of layout.pieces.flatMap((piece) => legsOf(piece))) {
    const half = TRACK_GAUGE / 2;
    for (const side of [half, -half]) {
      sweepBox(
        rails,
        offsetCenterline(leg, side + RAIL_WIDTH / 2),
        offsetCenterline(leg, side - RAIL_WIDTH / 2),
        SLEEPER_TOP,
        SLEEPER_TOP + RAIL_HEIGHT,
      );
    }
    sweepBox(ballast, offsetCenterline(leg, BALLAST_WIDTH / 2), offsetCenterline(leg, -BALLAST_WIDTH / 2), 0, BALLAST_TOP);
  }

  const ballastMesh = new Mesh(ballast.toGeometry(), new MeshStandardMaterial({ color: PALETTE.ballast, roughness: 1 }));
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
    matrix.compose(new Vector3(placement.x, BALLAST_TOP + SLEEPER_HEIGHT / 2, placement.z), rotation, scale);
    sleepers.setMatrixAt(index, matrix);
  });
  sleepers.instanceMatrix.needsUpdate = true;
  sleepers.computeBoundingSphere();

  group.add(ballastMesh, sleepers, railMesh);
  return group;
}
