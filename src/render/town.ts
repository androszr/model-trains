/**
 * The towns, drawn from their plans in one `town` group that no edit of the layout touches: the scenery's
 * buildings and trees and the furniture's fences and lamps (lit at night), all of one shape drawn together, the station's figures, the road's
 * cars, a windmill and a Big Town's banner. Mobile and desktop share this one tree.
 */
import { BoxGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import type { TownItem, TownPlan } from '../track/town';
import { buildCars } from './cars';
import { namedCrowd } from './crowd';
import { FURNITURE_PARTS, fenceThing, lampThing } from './furniture';
import { hashUnit } from './hash';
import { PALETTE } from './palette';
import { buildPart, COATS, FIGURE, partMatrix, TROUSERS } from './people';
import { SCENERY_PARTS, sceneryThing } from './scenery';

export const TOWN_NAME = 'town';
export const SAILS_NAME = 'sails';
/** The houses, trees, fences and lamps of every town, drawn together. */
export const TOWN_CROWD_NAME = 'town-crowd';
export const POP_SECONDS = 0.6;
/** The sails' turn, in radians a second. */
const SAIL_SPEED = 0.8;
const WINDMILL = { height: 0.62, foot: 0.17, top: 0.1, cap: 0.16, sail: 0.32, sailWidth: 0.08, hubAt: 0.14 };

export interface TownRig {
  readonly group: Group;
  /** What `step` brought to `stationId`: each thing on its own, so it can pop up where it stands. */
  brought(stationId: string, step: number): Object3D[];
  /** The pop is over: what `brought` stood on its own joins the rest. */
  settle(): void;
  /** Turns the sails for `seconds` since the page opened. */
  place(seconds: number): void;
}

/** A new thing's size as it pops up: from nothing, a little past full, then 1. */
export function popScale(seconds: number): number {
  if (!(seconds > 0)) return 0;
  if (seconds >= POP_SECONDS) return 1;
  const back = 1.7;
  const t = seconds / POP_SECONDS - 1;
  return 1 + (back + 1) * t ** 3 + back * t ** 2;
}

function shadowed(name: string, mesh: Mesh): Mesh {
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function paint(color: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness: 0.85 });
}

function buildWindmill(): { parts: Object3D[]; sails: Group } {
  const tower = shadowed('tower', new Mesh(new CylinderGeometry(WINDMILL.top, WINDMILL.foot, WINDMILL.height, 10), paint(PALETTE.wall)));
  tower.position.y = WINDMILL.height / 2;
  const cap = shadowed('cap', new Mesh(new ConeGeometry(WINDMILL.top * 1.3, WINDMILL.cap, 10), paint(PALETTE.roof)));
  cap.position.y = WINDMILL.height + WINDMILL.cap / 2;
  const sails = new Group();
  sails.name = SAILS_NAME;
  sails.position.set(0, WINDMILL.height - 0.04, WINDMILL.hubAt);
  const cloth = paint(PALETTE.signBoard);
  const timber = paint(PALETTE.fenceTimber);
  for (let i = 0; i < 4; i += 1) {
    const arm = new Group();
    arm.rotation.z = (i * Math.PI) / 2;
    const sail = shadowed(`sail-${i + 1}`, new Mesh(new BoxGeometry(WINDMILL.sailWidth, WINDMILL.sail, 0.008), cloth));
    sail.position.set(WINDMILL.sailWidth / 2, WINDMILL.sail / 2 + 0.02, 0);
    const spar = shadowed('spar', new Mesh(new BoxGeometry(0.014, WINDMILL.sail + 0.02, 0.012), timber));
    spar.position.y = (WINDMILL.sail + 0.02) / 2;
    arm.add(sail, spar);
    sails.add(arm);
  }
  const hub = shadowed('hub', new Mesh(new BoxGeometry(0.05, 0.05, 0.05), timber));
  sails.add(hub);
  return { parts: [tower, cap, sails], sails };
}

/** A pole with a board in the station sign's colours. */
function buildBanner(): Object3D[] {
  const ink = paint(PALETTE.signLetter);
  const pole = shadowed('pole', new Mesh(new CylinderGeometry(0.01, 0.01, 0.5, 6), ink));
  pole.position.y = 0.25;
  const board = shadowed('board', new Mesh(new BoxGeometry(0.2, 0.12, 0.012), paint(PALETTE.signBoard)));
  board.position.set(-0.11, 0.43, 0);
  const stripe = shadowed('stripe', new Mesh(new BoxGeometry(0.15, 0.03, 0.016), ink));
  stripe.position.set(-0.11, 0.43, 0);
  return [pole, board, stripe];
}

function buildFigure(item: TownItem): Object3D[] {
  const pick = <T>(list: readonly T[], salt: number): T => list[Math.floor(hashUnit(item.id, salt) * list.length)] as T;
  const origin = new Vector3();
  const part = (name: string, colour: number, y: number, size: Vector3): Object3D => {
    const mesh = buildPart(name, [colour]);
    mesh.setMatrixAt(0, partMatrix(origin, 0, new Vector3(0, y, 0), size));
    mesh.computeBoundingSphere();
    return mesh;
  };
  const f = FIGURE;
  return [
    part('legs', pick(TROUSERS, 1), f.legHeight / 2, new Vector3(f.legWidth, f.legHeight, f.legDepth)),
    part('torsos', pick(COATS, 2), f.legHeight + f.torsoHeight / 2, new Vector3(f.torsoWidth, f.torsoHeight, f.torsoDepth)),
    part('heads', PALETTE.skin, f.legHeight + f.torsoHeight + f.headSize / 2, new Vector3(f.headSize, f.headSize, f.headSize)),
  ];
}

export function buildTown(plans: readonly TownPlan[]): TownRig {
  const group = new Group();
  group.name = TOWN_NAME;
  const items = plans.flatMap((plan) => plan.items.map((item) => ({ stationId: plan.stationId, item })));
  // Houses, trees, fences and lamps are drawn together; everything else stands in a group of its own.
  const crowd = namedCrowd(TOWN_CROWD_NAME, { ...SCENERY_PARTS, ...FURNITURE_PARTS });
  const cars = [...buildCars(items.filter((e) => e.item.kind === 'car').length).children];
  const sails: Group[] = [];
  const things: { stationId: string; step: number; id: string; holder: Object3D | null }[] = [];
  const popping = new Map<string, Group>();

  for (const { stationId, item } of items) {
    const entry = { stationId, step: item.step, id: item.id, holder: null as Object3D | null };
    things.push(entry);
    if (item.kind === 'house' || item.kind === 'tree') {
      const { id, col, row } = item;
      const { place, pieces } = sceneryThing({ id, kind: item.kind === 'tree' ? 'tree' : 'building', col, row });
      // A house faces the station; a tree keeps the turn the scenery gave it.
      crowd.add(id, { place: { x: item.x, y: 0, z: item.z, yaw: item.kind === 'house' ? item.yaw : place.yaw }, pieces });
      continue;
    }
    if (item.kind === 'fence') {
      // Placed at its square's middle, so it pops up there.
      crowd.add(item.id, fenceThing({ id: item.id, kind: 'fence', col: item.col, row: item.row, side: item.side ?? 'N' }));
      continue;
    }
    if (item.kind === 'lamp') {
      crowd.add(item.id, lampThing(item.x, item.z, 0, item.yaw));
      continue;
    }
    const holder = new Group();
    holder.position.set(item.x, 0, item.z);
    holder.rotation.y = item.yaw;
    if (item.kind === 'car') {
      const car = cars.shift();
      if (car) holder.add(car);
    } else if (item.kind === 'person') {
      holder.add(...buildFigure(item));
    } else if (item.kind === 'windmill') {
      const windmill = buildWindmill();
      sails.push(windmill.sails);
      holder.add(...windmill.parts);
    } else {
      holder.add(...buildBanner());
    }
    holder.name = item.id;
    group.add(holder);
    entry.holder = holder;
  }
  if (crowd.ids().length > 0) group.add(crowd.group);

  return {
    group,
    brought: (stationId, step) =>
      things.flatMap((thing) => {
        if (thing.stationId !== stationId || thing.step !== step) return [];
        if (thing.holder) return [thing.holder];
        let copy = popping.get(thing.id);
        if (!copy) {
          const made = crowd.objectOf(thing.id);
          if (!made) return [];
          crowd.hide(thing.id, true);
          group.add(made);
          popping.set(thing.id, (copy = made));
        }
        return [copy];
      }),
    settle() {
      for (const [id, copy] of popping) {
        crowd.release(copy);
        crowd.hide(id, false);
      }
      popping.clear();
    },
    place(seconds) {
      for (const sail of sails) sail.rotation.z = -seconds * SAIL_SPEED;
    },
  };
}
