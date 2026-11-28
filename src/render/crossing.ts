import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { BARRIER_SETBACK, ROAD_WIDTH, SLEEPER_LENGTH, TRACK_GAUGE } from '../track/constants';
import { levelCrossings, lampLit as isLampLit, type CrossingState } from '../track/crossings';
import { crossingPlacement } from '../track/geometry';
import type { Layout } from '../track/types';
import { PALETTE } from './palette';
import { RAIL_TOP } from './track';

// Model dimensions of a level crossing in its local frame: +x runs along the
// track, +z along the road, the origin is the middle of the crossing on the
// grass. Where the crossing sits comes from `src/track/geometry.ts`.
/** The ballast's top: the same 0.02 as `BALLAST_TOP` in `track.ts`, which keeps it private. */
const DECK_BOTTOM = 0.02;
/** Between the sleeper tops and the rail heads, so the rails stay proud of the deck. */
export const DECK_TOP = RAIL_TOP - 0.012;
const POST_HEIGHT = 0.32;
const POST_RADIUS = 0.015;
const POST_OFF_KERB = 0.06;
const ARM_PIVOT_DROP = 0.04;
const ARM_THICKNESS = 0.025;
const ARM_STRIPES = 4;
const ARM_LENGTH = ROAD_WIDTH + 0.1;
/** Boom nearly vertical when up; 0 when down across the road. */
const ARM_UP = Math.PI / 2 - 0.1;
const BOARD = { width: 0.09, height: 0.05, depth: 0.02 };
const LAMP = { radius: 0.016, thickness: 0.01, spacing: 0.03 };
const RAIL_CLEARANCE = 0.025;

export { POST_HEIGHT };

interface CrossingMaterials {
  lit: MeshStandardMaterial;
  off: MeshStandardMaterial;
}

function named<T extends Mesh>(mesh: T, name: string): T {
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function box(name: string, x: number, y: number, z: number, material: MeshStandardMaterial): Mesh {
  return named(new Mesh(new BoxGeometry(x, y, z), material), name);
}

function holder(name: string): Group {
  const group = new Group();
  group.name = name;
  return group;
}

/** One barrier: a post at the kerb, lamps on top, and an arm hinged near the top. `side` −1 stands on −x. */
function buildBarrier(
  name: string,
  alongRoad: 1 | -1,
  side: 1 | -1,
  materials: { white: MeshStandardMaterial; red: MeshStandardMaterial; post: MeshStandardMaterial; board: MeshStandardMaterial } & CrossingMaterials,
): Group {
  const barrier = holder(name);
  barrier.position.set(side * (ROAD_WIDTH / 2 + POST_OFF_KERB), 0, alongRoad * BARRIER_SETBACK);

  const post = named(new Mesh(new CylinderGeometry(POST_RADIUS, POST_RADIUS, POST_HEIGHT, 8), materials.post), 'post');
  post.position.y = POST_HEIGHT / 2;

  const lamps = holder('lamps');
  lamps.position.set(0, POST_HEIGHT + BOARD.height / 2, 0);
  lamps.add(box('backboard', BOARD.width, BOARD.height, BOARD.depth, materials.board));
  for (const k of [0, 1] as const) {
    const lamp = named(new Mesh(new CylinderGeometry(LAMP.radius, LAMP.radius, LAMP.thickness, 12), materials.off), `lamp-${k}`);
    // Cylinder axes point along the road, the discs facing away from the track.
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set((k === 0 ? -1 : 1) * LAMP.spacing, 0, alongRoad * (BOARD.depth / 2 + LAMP.thickness / 2));
    lamps.add(lamp);
  }

  const arm = holder('arm');
  // Hinged on the track side of the post, so the raised boom clears the lamp board and lamps.
  arm.position.set(0, POST_HEIGHT - ARM_PIVOT_DROP, -alongRoad * (POST_RADIUS + ARM_THICKNESS / 2 + 0.005));
  const stripeLength = ARM_LENGTH / ARM_STRIPES;
  for (let k = 0; k < ARM_STRIPES; k += 1) {
    const stripe = box(`stripe-${k + 1}`, stripeLength, ARM_THICKNESS, ARM_THICKNESS, k % 2 === 0 ? materials.white : materials.red);
    // The boom reaches from the post across the road.
    stripe.position.x = -side * (stripeLength * (k + 0.5));
    arm.add(stripe);
  }
  arm.rotation.z = armRotation(side, 1);

  barrier.add(post, lamps, arm);
  return barrier;
}

/** The arm's hinge rotation for a barrier on `side`: `lift` 1 is up, 0 is down across the road. */
function armRotation(side: 1 | -1, lift: number): number {
  // Left of the road the boom points +x and a positive turn raises it; right of it, the mirror.
  return -side * ARM_UP * lift;
}

/** Every level crossing of the layout: the deck, two barriers, their lamps. Empty without a road. */
export function buildCrossings(layout: Layout): Group {
  const crossings = holder('crossings');
  const found = levelCrossings(layout);
  if (found.length === 0) return crossings;

  const materials = {
    white: new MeshStandardMaterial({ color: PALETTE.barrierWhite, roughness: 0.6 }),
    red: new MeshStandardMaterial({ color: PALETTE.barrierRed, roughness: 0.6 }),
    post: new MeshStandardMaterial({ color: PALETTE.lampPost, roughness: 0.7 }),
    board: new MeshStandardMaterial({ color: PALETTE.lampPost, roughness: 0.7 }),
    deck: new MeshStandardMaterial({ color: PALETTE.crossingDeck, roughness: 0.9 }),
    lit: new MeshStandardMaterial({ color: PALETTE.lampLit, emissive: PALETTE.lampLit, emissiveIntensity: 1 }),
    off: new MeshStandardMaterial({ color: PALETTE.lampOff, roughness: 0.5 }),
  };

  const deckHeight = DECK_TOP - DECK_BOTTOM;
  const outerStart = TRACK_GAUGE / 2 + RAIL_CLEARANCE;
  const outerWidth = SLEEPER_LENGTH / 2 - outerStart;
  for (const crossing of found) {
    const track = layoutPiece(layout.pieces, crossing.trackPieceId);
    const road = layoutPiece(layout.road ?? [], crossing.roadPieceId);
    if (!track || !road) continue;
    const { centre, angle } = crossingPlacement(track, road);
    const group = holder(crossing.id);
    group.position.set(centre.x, 0, centre.z);
    group.rotation.y = angle;

    // Local +x runs along the track, so the road's width lies along x and the planks
    // sit side by side across the track in z: one between the rails, one outside each.
    const centreDeck = box('deck-centre', ROAD_WIDTH, deckHeight, TRACK_GAUGE - 0.05, materials.deck);
    centreDeck.position.y = DECK_BOTTOM + deckHeight / 2;
    const left = box('deck-left', ROAD_WIDTH, deckHeight, outerWidth, materials.deck);
    left.position.set(0, DECK_BOTTOM + deckHeight / 2, -(outerStart + outerWidth / 2));
    const right = box('deck-right', ROAD_WIDTH, deckHeight, outerWidth, materials.deck);
    right.position.set(0, DECK_BOTTOM + deckHeight / 2, outerStart + outerWidth / 2);
    group.add(centreDeck, left, right, buildBarrier('barrier-near', -1, -1, materials), buildBarrier('barrier-far', 1, 1, materials));
    group.userData.materials = { lit: materials.lit, off: materials.off };
    crossings.add(group);
  }
  return crossings;
}

function layoutPiece<T extends { id: string }>(pieces: readonly T[], id: string): T | undefined {
  return pieces.find((p) => p.id === id);
}

/** Moves one crossing's arms and lamps to match `state`. Allocates nothing. */
export function placeCrossing(group: Object3D, state: CrossingState): void {
  const materials = group.userData.materials as CrossingMaterials | undefined;
  for (const [name, side] of [['barrier-near', -1], ['barrier-far', 1]] as const) {
    const barrier = group.getObjectByName(name);
    const arm = barrier?.getObjectByName('arm');
    if (arm) arm.rotation.z = armRotation(side, state.barrier);
    if (!materials) continue;
    for (const k of [0, 1] as const) {
      const lamp = barrier?.getObjectByName(`lamp-${k}`);
      if (lamp instanceof Mesh) lamp.material = isLampLit(state, k) ? materials.lit : materials.off;
    }
  }
}

/** The crossing holders under the world's `'crossings'` group. */
export function findCrossings(root: Object3D): Object3D[] {
  return root.children.find((child) => child.name === 'crossings')?.children ?? [];
}
