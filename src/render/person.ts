import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { idlePose } from './idle';
import { PALETTE } from './palette';

export const PERSON_NAME = 'person';
/** Heights are measured from the floor under the chair, in the room's units (about 4 cm). */
export const HEAD_REST_Y = 29.75;
export const HAND_REST_Y = 21;
/** Where the hips rest: the top of the chair seat. */
export const SEAT_TOP = 11.5;

type Vec = [number, number, number];

function part(name: string, size: Vec, color: number, at: Vec): Mesh {
  const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({ color, roughness: 1 }));
  mesh.name = name;
  mesh.position.set(...at);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/** The shoulder, the elbow and the hand, measured from the hips' centre: the elbow hangs 4 units under the shoulder, level with the torso's front. */
export const SHOULDER = { x: 0.5, y: 25.5, z: 5.4 } as const;
export const ELBOW = { x: 2.5, y: 21.3, z: 5.4 } as const;

/**
 * Both arms in a typing pose: each upper arm hangs from the shoulder along the
 * side of the torso, angled forward to the elbow; the forearm runs forward
 * from the elbow, drawing in toward the keyboard, to the hand.
 */
function arms(): Mesh[] {
  const meshes: Mesh[] = [];
  const upLength = Math.hypot(ELBOW.x - SHOULDER.x, SHOULDER.y - ELBOW.y);
  const handX = 10.5;
  const handZ = 2.6;
  const foreRun = handX - ELBOW.x;
  const foreIn = ELBOW.z - handZ;
  const foreLength = Math.hypot(foreRun, foreIn);
  for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
    const upper = part(`arm-${side}`, [2.5, upLength + 1, 2.5], PALETTE.shirt, [(SHOULDER.x + ELBOW.x) / 2, (SHOULDER.y + ELBOW.y) / 2, sign * SHOULDER.z]);
    // The top leans back toward the shoulder, so the elbow is ahead of it.
    upper.rotation.z = Math.atan2(ELBOW.x - SHOULDER.x, SHOULDER.y - ELBOW.y);
    const elbow = part(`elbow-${side}`, [2.6, 2.6, 2.6], PALETTE.shirt, [ELBOW.x, ELBOW.y, sign * ELBOW.z]);
    const fore = part(`forearm-${side}`, [foreLength + 1, 2.4, 2.4], PALETTE.shirt, [(ELBOW.x + handX) / 2, 21.15, sign * ((ELBOW.z + handZ) / 2)]);
    fore.rotation.y = sign * Math.atan2(foreIn, foreRun);
    meshes.push(upper, elbow, fore);
  }
  return meshes;
}

/**
 * An adult sitting at a desk, at the room's toy scale (a unit is about 4 cm),
 * in its own space: origin on the floor under the hips, facing +x, so its left
 * is −z. The hips rest on a seat 11.5 up; the thighs run forward flat on it
 * (and pass under a desk top 19 up), the shins drop to shoes on the floor, the
 * torso is upright, the head on a neck, and the forearms reach forward so the
 * hands rest just above the desk top, 21 up, ahead of the chest.
 */
export function buildPerson(): Group {
  const group = new Group();
  group.name = PERSON_NAME;
  const head = part('head', [5.5, 5.5, 5.5], PALETTE.skin, [0.5, HEAD_REST_Y, 0]);
  head.add(
    part('hair', [5.9, 1.3, 5.9], PALETTE.hair, [0, 3.1, 0]),
    part('hair-back', [1, 4.6, 5.9], PALETTE.hair, [-2.45, 0.45, 0]),
    part('eye-left', [0.2, 0.8, 0.8], PALETTE.eye, [2.8, 0.4, -1.3]),
    part('eye-right', [0.2, 0.8, 0.8], PALETTE.eye, [2.8, 0.4, 1.3]),
    part('nose', [0.5, 0.9, 0.7], PALETTE.skinShade, [2.9, -0.5, 0]),
    part('mouth', [0.2, 0.35, 1.7], PALETTE.mouth, [2.8, -1.5, 0]),
  );
  group.add(
    part('hips', [5.2, 3, 9], PALETTE.trousers, [0, SEAT_TOP + 1.5, 0]),
    part('torso', [5, 11, 9], PALETTE.shirt, [0, SEAT_TOP + 3 + 5.5, 0]),
    part('neck', [2.2, 1.7, 2.2], PALETTE.skin, [0.2, 26.3, 0]),
    head,
    part('thigh-left', [11, 3.5, 3.5], PALETTE.trousers, [3.5, SEAT_TOP + 1.75, -2.4]),
    part('thigh-right', [11, 3.5, 3.5], PALETTE.trousers, [3.5, SEAT_TOP + 1.75, 2.4]),
    part('leg-left', [3.2, 11, 3.2], PALETTE.trousers, [7.4, 7, -2.4]),
    part('leg-right', [3.2, 11, 3.2], PALETTE.trousers, [7.4, 7, 2.4]),
    part('shoe-left', [6, 1.5, 3.6], PALETTE.shoe, [8.6, 0.75, -2.4]),
    part('shoe-right', [6, 1.5, 3.6], PALETTE.shoe, [8.6, 0.75, 2.4]),
    ...arms(),
    part('hand-left', [2.5, 2, 2.5], PALETTE.skin, [10.5, HAND_REST_Y, -2.6]),
    part('hand-right', [2.5, 2, 2.5], PALETTE.skin, [10.5, HAND_REST_Y, 2.6]),
  );
  return group;
}

/** Writes the idle pose at `seconds`: the head's and both hands' heights. A person without those parts is left alone. */
export function animatePerson(person: Group, seconds: number): void {
  const head = person.getObjectByName('head');
  const left = person.getObjectByName('hand-left');
  const right = person.getObjectByName('hand-right');
  if (!head || !left || !right) return;
  const pose = idlePose(seconds);
  head.position.y = HEAD_REST_Y + pose.headBob;
  left.position.y = HAND_REST_Y + pose.leftHand;
  right.position.y = HAND_REST_Y + pose.rightHand;
}
