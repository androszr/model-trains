import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { TRACK_GAUGE } from '../track/constants';
import { BOGIE_SPAN, consistKinds, WAGON_COUNT, WAGON_LENGTH, WAGON_WIDTH, type WagonKind, type WagonPose } from '../track/wagons';
import { buildLamp, LAMP_PROUD } from './lamps';
import { PALETTE } from './palette';
import { addWheelMark } from './wheels';

// Model dimensions of one goods wagon, in its own frame: modelled along +x,
// origin at the midpoint between its bogie points at wheel-contact height.
// Every position along the track comes from `src/track/wagons.ts`.
const WHEEL_RADIUS = 0.035;
/** A wagon's wheel radius; the wheels turn by distance over this. */
export const WAGON_WHEEL_RADIUS = WHEEL_RADIUS;
const WHEEL_WIDTH = 0.02;
const CHASSIS_HEIGHT = 0.02;
const FLOOR_HEIGHT = 0.02;
const WALL_HEIGHT = 0.12;
const WALL_THICKNESS = 0.02;
const CHASSIS_Y = 2 * WHEEL_RADIUS + CHASSIS_HEIGHT / 2;
const FLOOR_Y = 2 * WHEEL_RADIUS + CHASSIS_HEIGHT + FLOOR_HEIGHT / 2;
const WALL_Y = FLOOR_Y + FLOOR_HEIGHT / 2 + WALL_HEIGHT / 2;
const INNER_LENGTH = WAGON_LENGTH - 0.04;
const INNER_WIDTH = WAGON_WIDTH - 0.04;
const TANK_RADIUS = 0.11;
const CABIN_HEIGHT = 0.14;

/** The top of the chassis, where a wagon's or a coach's floor begins. */
export const WAGON_CHASSIS_TOP = 2 * WHEEL_RADIUS + CHASSIS_HEIGHT;

interface Parts extends UnderframeParts {
  body: MeshStandardMaterial;
  floor: BoxGeometry;
  sideWall: BoxGeometry;
  endWall: BoxGeometry;
  coal: MeshStandardMaterial;
  tankMat: MeshStandardMaterial;
  van: MeshStandardMaterial;
  vanRoof: MeshStandardMaterial;
  load: BoxGeometry;
  heap: BoxGeometry;
  saddle: BoxGeometry;
  tank: CylinderGeometry;
  filler: CylinderGeometry;
  cabin: BoxGeometry;
  roof: BoxGeometry;
  vanRail: BoxGeometry;
  stovepipe: CylinderGeometry;
  crate: BoxGeometry;
  crateBed: BoxGeometry;
  crateMat: MeshStandardMaterial;
}

/** A named mesh at a position, casting and receiving shadows. */
export function shadowedMesh(
  name: string,
  geometry: BoxGeometry | CylinderGeometry,
  material: MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
): Mesh {
  const m = new Mesh(geometry, material);
  m.castShadow = true;
  m.receiveShadow = true;
  m.name = name;
  m.position.set(x, y, z);
  return m;
}
const mesh = shadowedMesh;

/** What the underframe is made of; built once per train and shared. */
export interface UnderframeParts {
  iron: MeshStandardMaterial;
  mark: MeshStandardMaterial;
  chassis: BoxGeometry;
  wheel: CylinderGeometry;
}

/** The chassis and four marked wheels every wagon and coach runs on. */
export function addUnderframe(vehicle: Group, parts: UnderframeParts, bogieSpan = BOGIE_SPAN): void {
  vehicle.add(mesh('chassis', parts.chassis, parts.iron, 0, CHASSIS_Y, 0));
  for (const [end, x] of [['front', bogieSpan / 2], ['rear', -bogieSpan / 2]] as const) {
    for (const [side, z] of [['left', -TRACK_GAUGE / 2], ['right', TRACK_GAUGE / 2]] as const) {
      const wheel = mesh(`wheel-${end}-${side}`, parts.wheel, parts.iron, x, WHEEL_RADIUS, z);
      // A cylinder's axis is +y; turn it to lie across the track (along z).
      wheel.rotation.x = Math.PI / 2;
      addWheelMark(wheel, WHEEL_RADIUS, WHEEL_WIDTH, parts.mark);
      vehicle.add(wheel);
    }
  }
}

function openBody(parts: Parts): Group {
  const body = new Group();
  body.name = 'body';
  const sideZ = INNER_WIDTH / 2 - WALL_THICKNESS / 2;
  const endX = INNER_LENGTH / 2 - WALL_THICKNESS / 2;
  body.add(
    mesh('floor', parts.floor, parts.body, 0, FLOOR_Y, 0),
    mesh('wall-left', parts.sideWall, parts.body, 0, WALL_Y, -sideZ),
    mesh('wall-right', parts.sideWall, parts.body, 0, WALL_Y, sideZ),
    mesh('wall-front', parts.endWall, parts.body, endX, WALL_Y, 0),
    mesh('wall-rear', parts.endWall, parts.body, -endX, WALL_Y, 0),
  );
  return body;
}

const WALL_TOP = WALL_Y + WALL_HEIGHT / 2;
const FLOOR_TOP = FLOOR_Y + FLOOR_HEIGHT / 2;

function coalBody(parts: Parts): Group {
  const body = openBody(parts);
  body.add(
    mesh('load', parts.load, parts.coal, 0, FLOOR_TOP + (WALL_TOP - FLOOR_TOP) / 2, 0),
    mesh('load-heap', parts.heap, parts.coal, 0, WALL_TOP, 0),
  );
  return body;
}

function tankerBody(parts: Parts): Group {
  const body = new Group();
  body.name = 'body';
  const tankY = FLOOR_TOP + TANK_RADIUS;
  const saddleX = INNER_LENGTH / 2 - 0.1;
  body.add(
    mesh('floor', parts.floor, parts.body, 0, FLOOR_Y, 0),
    mesh('saddle-front', parts.saddle, parts.iron, saddleX, FLOOR_TOP + 0.01, 0),
    mesh('saddle-rear', parts.saddle, parts.iron, -saddleX, FLOOR_TOP + 0.01, 0),
  );
  const tank = mesh('tank', parts.tank, parts.tankMat, 0, tankY, 0);
  tank.rotation.z = Math.PI / 2;
  body.add(tank, mesh('filler', parts.filler, parts.iron, 0, tankY + TANK_RADIUS + 0.01, 0));
  return body;
}

function brakeVanBody(parts: Parts): Group {
  const body = new Group();
  body.name = 'body';
  const railX = INNER_LENGTH / 2 - 0.01;
  body.add(
    mesh('floor', parts.floor, parts.body, 0, FLOOR_Y, 0),
    mesh('cabin', parts.cabin, parts.van, 0, FLOOR_TOP + CABIN_HEIGHT / 2, 0),
    mesh('roof', parts.roof, parts.vanRoof, 0, FLOOR_TOP + CABIN_HEIGHT + 0.01, 0),
    mesh('rail-front', parts.vanRail, parts.iron, railX, FLOOR_TOP + 0.025, 0),
    mesh('rail-rear', parts.vanRail, parts.iron, -railX, FLOOR_TOP + 0.025, 0),
    mesh('stovepipe', parts.stovepipe, parts.iron, -0.05, FLOOR_TOP + CABIN_HEIGHT + 0.02 + 0.03, 0.04),
  );
  return body;
}

/** The most crates one job carries; matches the largest of the delivery's crate cycle. */
export const MAX_CRATES = 4;
/** A crate's edge, the gap between crates in the row, and how far the packed bed stops short of the wall tops. */
export const CRATE = { size: 0.08, gap: 0.015, bedDrop: 0.02 };

/** An open wagon with a packed bed and `crates` crates standing proud of the walls. */
function cratesBody(parts: Parts, crates: number): Group {
  const body = openBody(parts);
  body.add(mesh('crate-bed', parts.crateBed, parts.body, 0, FLOOR_TOP + (WALL_TOP - CRATE.bedDrop - FLOOR_TOP) / 2, 0));
  for (let i = 0; i < crates; i += 1) {
    body.add(
      mesh(`crate-${i + 1}`, parts.crate, parts.crateMat, (i - (crates - 1) / 2) * (CRATE.size + CRATE.gap), WALL_TOP - CRATE.bedDrop + CRATE.size / 2, 0),
    );
  }
  return body;
}

function bodyFor(kind: WagonKind, parts: Parts): Group {
  switch (kind) {
    case 'coal': return coalBody(parts);
    case 'tanker': return tankerBody(parts);
    case 'brake': return brakeVanBody(parts);
    default: return openBody(parts);
  }
}

function buildWagon(index: number, kind: WagonKind, parts: Parts): Group {
  const wagon = new Group();
  wagon.name = `wagon-${index}`;
  wagon.userData.kind = kind;
  wagon.userData.dressed = kind;

  addUnderframe(wagon, parts);
  wagon.add(bodyFor(kind, parts));

  addTailLamp(wagon);
  return wagon;
}

/** The chassis box and wheel every wagon and coach shares, so the two cannot drift apart. */
export function underframeGeometry(length = WAGON_LENGTH): Pick<UnderframeParts, 'chassis' | 'wheel'> {
  return {
    chassis: new BoxGeometry(length, CHASSIS_HEIGHT, WAGON_WIDTH * 0.8),
    wheel: new CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 12),
  };
}

/** A rear `lamp-tail` at the wagon's wall height (not in `body`); lit only on the last visible vehicle. */
export function addTailLamp(vehicle: Group, length = WAGON_LENGTH): void {
  const tailLamp = buildLamp('tail', -1);
  tailLamp.position.set(-length / 2 - LAMP_PROUD, WALL_Y, 0);
  vehicle.add(tailLamp);
}

/** A group named `wagons` holding `count` goods wagons, `wagon-1 … wagon-N`, of the given kinds (default `consistKinds(count)`), each with a rear `lamp-tail` (lit only on the last visible one). */
export function buildWagons(count = WAGON_COUNT, kinds: readonly WagonKind[] = consistKinds(count)): Group {
  const group = new Group();
  group.name = 'wagons';
  const parts: Parts = {
    body: new MeshStandardMaterial({ color: PALETTE.wagonBody, roughness: 0.9 }),
    iron: new MeshStandardMaterial({ color: PALETTE.wheelIron, roughness: 0.7 }),
    mark: new MeshStandardMaterial({ color: PALETTE.wheelMark, roughness: 0.6 }),
    ...underframeGeometry(),
    floor: new BoxGeometry(INNER_LENGTH, FLOOR_HEIGHT, INNER_WIDTH),
    sideWall: new BoxGeometry(INNER_LENGTH, WALL_HEIGHT, WALL_THICKNESS),
    endWall: new BoxGeometry(WALL_THICKNESS, WALL_HEIGHT, INNER_WIDTH),
    coal: new MeshStandardMaterial({ color: PALETTE.wagonCoal, roughness: 1 }),
    tankMat: new MeshStandardMaterial({ color: PALETTE.wagonTank, roughness: 0.5, metalness: 0.3 }),
    van: new MeshStandardMaterial({ color: PALETTE.wagonVan, roughness: 0.9 }),
    vanRoof: new MeshStandardMaterial({ color: PALETTE.wagonVanRoof, roughness: 0.8 }),
    load: new BoxGeometry(INNER_LENGTH - 0.04, WALL_TOP - FLOOR_TOP, INNER_WIDTH - 0.04),
    heap: new BoxGeometry(INNER_LENGTH - 0.12, 0.06, INNER_WIDTH - 0.08),
    saddle: new BoxGeometry(0.04, 0.02, INNER_WIDTH * 0.6),
    tank: new CylinderGeometry(TANK_RADIUS, TANK_RADIUS, INNER_LENGTH - 0.04, 16),
    filler: new CylinderGeometry(0.025, 0.025, 0.02, 10),
    cabin: new BoxGeometry(INNER_LENGTH * 0.55, CABIN_HEIGHT, INNER_WIDTH),
    roof: new BoxGeometry(INNER_LENGTH * 0.55 + 0.04, 0.02, INNER_WIDTH + 0.02),
    vanRail: new BoxGeometry(0.01, 0.05, INNER_WIDTH),
    stovepipe: new CylinderGeometry(0.012, 0.012, 0.06, 8),
    crate: new BoxGeometry(CRATE.size, CRATE.size, CRATE.size),
    crateBed: new BoxGeometry(INNER_LENGTH - 0.04, WALL_TOP - FLOOR_TOP - CRATE.bedDrop, INNER_WIDTH - 0.04),
    crateMat: new MeshStandardMaterial({ color: PALETTE.crate, roughness: 0.9 }),
  };
  for (let i = 1; i <= count; i += 1) group.add(buildWagon(i, kinds[i - 1] ?? 'open', parts));
  group.userData.parts = parts;
  return group;
}

/**
 * Re-dresses the first `count` wagons of a pool as `consistKinds(count)`, so
 * the brake van is always the last wagon shown; wagons past `count` keep
 * their kind. Bodies share the pool's geometry; only the body group swaps.
 */
export function setConsistLength(group: Group, count: number): void {
  consistKinds(count).forEach((kind, i) => {
    const wagon = group.children[i];
    if (wagon) wagon.userData.kind = kind;
  });
  dress(group);
}

const clampCrates = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.min(MAX_CRATES, Math.max(0, Math.floor(n))) : 0);

/** Gives each wagon the body it should wear: the first shows crates while any are aboard; a body is swapped only when what it wears changes. */
function dress(group: Group): void {
  const parts = group.userData.parts as Parts | undefined;
  if (!parts) return;
  const crates = clampCrates(group.userData.crates);
  group.children.forEach((wagon, i) => {
    const kind = wagon.userData.kind as WagonKind;
    const loaded = i === 0 && crates > 0;
    const wanted = loaded ? `crates:${crates}` : kind;
    if (wagon.userData.dressed === wanted) return;
    const old = wagon.getObjectByName('body');
    if (old) wagon.remove(old);
    wagon.add(loaded ? cratesBody(parts, crates) : bodyFor(kind, parts));
    wagon.userData.dressed = wanted;
  });
}

/** Shows `crates` (0 to `MAX_CRATES`) crates in the first wagon, an open wagon while any are aboard; 0 puts its usual body back. Freight wagons only. */
export function showCrates(group: Group, crates: number): void {
  group.userData.crates = clampCrates(crates);
  dress(group);
}

/**
 * Applies board-space poses to the wagons: child `i` takes `poses[i]`, its
 * wheels resting at `railTop`; any wagon without a pose is hidden.
 */
export function placeWagons(group: Group, poses: WagonPose[], railTop: number): void {
  group.children.forEach((wagon, i) => {
    const pose = poses[i];
    if (!pose) {
      wagon.visible = false;
      return;
    }
    wagon.visible = true;
    wagon.position.set(pose.position.x, railTop, pose.position.z);
    wagon.rotation.y = pose.yaw;
  });
}
