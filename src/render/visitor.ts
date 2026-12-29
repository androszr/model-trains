/**
 * The three daily visitors, low-poly: an elephant, a giant pumpkin and a rocket, each with its origin in
 * the middle of its base and facing +x, small enough to sit in an open wagon. And the hop from the wagon
 * to the platform, where the visitor stays.
 */
import { BoxGeometry, type BufferGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, SphereGeometry, Vector3 } from 'three';
import type { VisitorKind } from '../drive/visitor';
import { HOP_HEIGHT, HOP_SECONDS } from './cheer';
import { PALETTE } from './palette';

export const VISITOR_NAME = 'visitor';
/** The largest a visitor may be, along, high and across: inside an open wagon and under a bridge. */
export const VISITOR_MAX = { length: 0.42, height: 0.26, width: 0.22 } as const;

type Part = (name: string, geometry: BufferGeometry, colour: number, x: number, y: number, z: number) => Mesh;

function elephant(part: Part): void {
  const hide = PALETTE.elephantHide;
  for (const [i, x, z] of [[1, 0.06, 0.05], [2, 0.06, -0.05], [3, -0.08, 0.05], [4, -0.08, -0.05]] as const) {
    part(`leg-${i}`, new CylinderGeometry(0.025, 0.028, 0.07, 8), hide, x, 0.035, z);
  }
  part('body', new BoxGeometry(0.21, 0.11, 0.15), hide, -0.015, 0.12, 0);
  part('head', new BoxGeometry(0.09, 0.1, 0.11), hide, 0.115, 0.17, 0);
  for (const [side, z] of [['left', -0.078], ['right', 0.078]] as const) {
    part(`ear-${side}`, new BoxGeometry(0.02, 0.1, 0.055), PALETTE.elephantEar, 0.085, 0.185, z);
    part(`eye-${side}`, new BoxGeometry(0.008, 0.016, 0.016), PALETTE.visitorEye, 0.161, 0.19, z * 0.45);
    const tusk = part(`tusk-${side}`, new ConeGeometry(0.009, 0.05, 6), PALETTE.elephantTusk, 0.175, 0.12, z * 0.4);
    tusk.rotation.z = -2.2;
  }
  const trunk = part('trunk', new CylinderGeometry(0.022, 0.016, 0.12, 8), hide, 0.18, 0.12, 0);
  trunk.rotation.z = 0.35;
}

function pumpkin(part: Part): void {
  const round = new SphereGeometry(0.1, 12, 8);
  part('skin', round, PALETTE.pumpkinSkin, 0, 0.09, 0).scale.set(1.05, 0.9, 1.05);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i * Math.PI) / 6;
    const rib = part(`rib-${i + 1}`, new SphereGeometry(0.1, 8, 8), PALETTE.pumpkinRib, 0, 0.09, 0);
    rib.scale.set(1.08, 0.91, 0.12);
    rib.rotation.y = angle;
  }
  part('stalk', new CylinderGeometry(0.014, 0.022, 0.05, 6), PALETTE.pumpkinStalk, 0, 0.2, 0).rotation.z = -0.25;
  part('leaf', new BoxGeometry(0.05, 0.008, 0.03), PALETTE.pumpkinStalk, 0.035, 0.185, 0);
}

function rocket(part: Part): void {
  part('tube', new CylinderGeometry(0.055, 0.055, 0.15, 12), PALETTE.rocketBody, 0, 0.115, 0);
  part('nose', new ConeGeometry(0.055, 0.068, 12), PALETTE.rocketTrim, 0, 0.223, 0);
  part('nozzle', new CylinderGeometry(0.035, 0.045, 0.03, 10), PALETTE.visitorEye, 0, 0.025, 0);
  part('window-ring', new BoxGeometry(0.114, 0.046, 0.046), PALETTE.rocketTrim, 0, 0.13, 0);
  part('window', new BoxGeometry(0.12, 0.028, 0.028), PALETTE.rocketGlass, 0, 0.13, 0);
  for (const [i, x, z] of [[1, 0.072, 0], [2, -0.072, 0], [3, 0, 0.072], [4, 0, -0.072]] as const) {
    part(`fin-${i}`, new BoxGeometry(x === 0 ? 0.012 : 0.045, 0.085, z === 0 ? 0.012 : 0.045), PALETTE.rocketTrim, x, 0.0425, z);
  }
}

const MODELS: Record<VisitorKind, (part: Part) => void> = { elephant, pumpkin, rocket };

export function buildVisitor(kind: VisitorKind): Group {
  const group = new Group();
  group.name = VISITOR_NAME;
  group.userData.visitor = kind;
  const materials = new Map<number, MeshStandardMaterial>();
  MODELS[kind]((name, geometry, colour, x, y, z) => {
    const material = materials.get(colour) ?? new MeshStandardMaterial({ color: colour, roughness: 0.85 });
    materials.set(colour, material);
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  });
  return group;
}

export interface VisitorHop {
  /** Poses the visitor for `seconds` since the delivery; past the hop it stands where it landed. */
  place(seconds: number): void;
}

/** `model` arcing from `from` to `to`, both in the frame of its parent. */
export function hopVisitor(model: Object3D, from: Vector3, to: Vector3): VisitorHop {
  const start = from.clone();
  const end = to.clone();
  const place = (seconds: number): void => {
    const t = Math.min(1, Math.max(0, seconds / HOP_SECONDS));
    model.position.lerpVectors(start, end, t);
    model.position.y += t < 1 ? Math.sin(Math.PI * t) * HOP_HEIGHT : 0;
  };
  place(0);
  return { place };
}
