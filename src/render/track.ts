import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { SLEEPER_LENGTH, TRACK_GAUGE } from '../track/constants';
import { offsetCenterline, sleeperPlacements } from '../track/geometry';
import type { Layout, Point2 } from '../track/types';
import { PALETTE } from './palette';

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

/** Accumulates quads into one non-indexed triangle soup. */
class Soup {
  readonly positions: number[] = [];

  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3): void {
    // Two triangles a-b-c and a-c-d, wound counter-clockwise seen from the front.
    for (const v of [a, b, c, a, c, d]) this.positions.push(v.x, v.y, v.z);
  }

  toGeometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

const at = (p: Point2, y: number): Vector3 => new Vector3(p.x, y, p.z);

/**
 * Sweeps a rectangular profile between two side lines (`left` and `right`
 * of the direction of travel, same point count): a top face from `bottom` to
 * `top` with both sides, open at the ends and underneath.
 */
function sweepBox(soup: Soup, left: Point2[], right: Point2[], bottom: number, top: number): void {
  for (let i = 0; i + 1 < left.length; i += 1) {
    const l0 = left[i];
    const l1 = left[i + 1];
    const r0 = right[i];
    const r1 = right[i + 1];
    if (!l0 || !l1 || !r0 || !r1) continue;
    soup.quad(at(l0, top), at(r0, top), at(r1, top), at(l1, top));
    soup.quad(at(r0, bottom), at(r1, bottom), at(r1, top), at(r0, top));
    soup.quad(at(l1, bottom), at(l0, bottom), at(l0, top), at(l1, top));
  }
}

/** Rails, sleepers and ballast for every piece of the layout, in board space. */
export function buildTrack(layout: Layout): Group {
  const group = new Group();
  group.name = 'track';

  const rails = new Soup();
  const ballast = new Soup();
  const placements = layout.pieces.flatMap((piece) => sleeperPlacements(piece));

  for (const piece of layout.pieces) {
    const half = TRACK_GAUGE / 2;
    for (const side of [half, -half]) {
      sweepBox(
        rails,
        offsetCenterline(piece, side + RAIL_WIDTH / 2),
        offsetCenterline(piece, side - RAIL_WIDTH / 2),
        SLEEPER_TOP,
        SLEEPER_TOP + RAIL_HEIGHT,
      );
    }
    sweepBox(ballast, offsetCenterline(piece, BALLAST_WIDTH / 2), offsetCenterline(piece, -BALLAST_WIDTH / 2), 0, BALLAST_TOP);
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
