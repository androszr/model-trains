import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { TRACK_GAUGE } from '../track/constants';
import { isGoodsKind, type GoodsKind, type Load } from '../track/goods';
import { BOGIE_SPAN, consistKinds, WAGON_COUNT, WAGON_LENGTH, WAGON_WIDTH, type WagonKind, type WagonPose } from '../track/wagons';
import { buildLamp, LAMP_PROUD } from './lamps';
import { PALETTE } from './palette';
import { WAGON_PAINT } from './trainPaint';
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
  sack: BoxGeometry;
  log: CylinderGeometry;
  churn: CylinderGeometry;
  sackMat: MeshStandardMaterial;
  timberMat: MeshStandardMaterial;
  churnMat: MeshStandardMaterial;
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

/** One marked wheel lying across the track, added to `parent`. */
function addWheel(parent: Group, name: string, parts: UnderframeParts, x: number, y: number, z: number): void {
  const wheel = mesh(name, parts.wheel, parts.iron, x, y, z);
  // A cylinder's axis is +y; turn it to lie across the track (along z).
  wheel.rotation.x = Math.PI / 2;
  addWheelMark(wheel, WHEEL_RADIUS, WHEEL_WIDTH, parts.mark);
  parent.add(wheel);
}

/** The chassis and four marked wheels every wagon and coach runs on. */
export function addUnderframe(vehicle: Group, parts: UnderframeParts, bogieSpan = BOGIE_SPAN): void {
  vehicle.add(mesh('chassis', parts.chassis, parts.iron, 0, CHASSIS_Y, 0));
  for (const [end, x] of [['front', bogieSpan / 2], ['rear', -bogieSpan / 2]] as const) {
    for (const [side, z] of [['left', -TRACK_GAUGE / 2], ['right', TRACK_GAUGE / 2]] as const) {
      addWheel(vehicle, `wheel-${end}-${side}`, parts, x, WHEEL_RADIUS, z);
    }
  }
}

const FRAME_HEIGHT = 0.025;
const FRAME_THICKNESS = 0.01;
const BOLSTER_WIDTH = 0.024;
const BOLSTER_HEIGHT = 0.02;
const FRAME_Z = TRACK_GAUGE / 2 + WHEEL_WIDTH / 2 + FRAME_THICKNESS;

/** What a bogie's frame is made of, beside the underframe's own parts. */
export interface BogieParts extends UnderframeParts {
  sideFrame: BoxGeometry;
  bolster: BoxGeometry;
}

/** The side frame and bolster of one bogie of the given axle-to-axle wheelbase. */
export function bogieGeometry(wheelbase: number): Pick<BogieParts, 'sideFrame' | 'bolster'> {
  return {
    sideFrame: new BoxGeometry(wheelbase + 2 * WHEEL_RADIUS + 0.02, FRAME_HEIGHT, FRAME_THICKNESS),
    bolster: new BoxGeometry(BOLSTER_WIDTH, BOLSTER_HEIGHT, 2 * FRAME_Z),
  };
}

/**
 * The chassis and two turning bogies, each two axles of marked wheels between
 * a pair of side frames and a bolster. `placeWagons` yaws each bogie group.
 */
export function addBogieUnderframe(vehicle: Group, parts: BogieParts, bogieSpan: number, wheelbase: number): void {
  vehicle.add(mesh('chassis', parts.chassis, parts.iron, 0, CHASSIS_Y, 0));
  for (const [end, x] of [['front', bogieSpan / 2], ['rear', -bogieSpan / 2]] as const) {
    const bogie = new Group();
    bogie.name = `bogie-${end}`;
    bogie.position.set(x, 0, 0);
    bogie.add(
      mesh('frame-left', parts.sideFrame, parts.iron, 0, WHEEL_RADIUS, -FRAME_Z),
      mesh('frame-right', parts.sideFrame, parts.iron, 0, WHEEL_RADIUS, FRAME_Z),
      mesh('bolster', parts.bolster, parts.iron, 0, 2 * WHEEL_RADIUS - BOLSTER_HEIGHT / 2, 0),
    );
    for (const [axle, ax] of [['lead', wheelbase / 2], ['trail', -wheelbase / 2]] as const) {
      for (const [side, z] of [['left', -TRACK_GAUGE / 2], ['right', TRACK_GAUGE / 2]] as const) {
        addWheel(bogie, `wheel-${end}-${axle}-${side}`, parts, ax, WHEEL_RADIUS, z);
      }
    }
    vehicle.add(bogie);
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
/** The top of an open wagon's floor, in the wagon's own frame. */
export const FLOOR_TOP = FLOOR_Y + FLOOR_HEIGHT / 2;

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

/** The most pieces one job carries, of any kind; matches the largest of the delivery's unit cycle. */
export const MAX_UNITS = 4;
/** A crate's edge, the gap between crates in the row, and how far the packed bed stops short of the wall tops. */
export const CRATE = { size: 0.08, gap: 0.015, bedDrop: 0.02 };
/** A sack's box, a log's radius and the gap-free pitch of logs across, a churn's radius and height, and the row pitch of sacks and churns. */
export const SACK = { length: 0.07, height: 0.05, width: 0.1, pitch: 0.085 };
export const LOG = { radius: 0.03, pitch: 0.065, shorten: 0.08 };
export const CHURN = { radius: 0.028, height: 0.1, pitch: 0.085 };

/** An open wagon with a packed bed and `units` pieces of `kind` standing proud of the walls. */
function loadBody(parts: Parts, kind: GoodsKind, units: number): Group {
  const body = openBody(parts);
  const bedTop = WALL_TOP - CRATE.bedDrop;
  body.add(mesh('load-bed', parts.crateBed, parts.body, 0, FLOOR_TOP + (bedTop - FLOOR_TOP) / 2, 0));
  const rowX = (i: number, pitch: number): number => (i - (units - 1) / 2) * pitch;
  for (let i = 0; i < units; i += 1) {
    switch (kind) {
      case 'crates':
        body.add(mesh(`crate-${i + 1}`, parts.crate, parts.crateMat, rowX(i, CRATE.size + CRATE.gap), bedTop + CRATE.size / 2, 0));
        break;
      case 'sacks':
        body.add(mesh(`sack-${i + 1}`, parts.sack, parts.sackMat, rowX(i, SACK.pitch), bedTop + SACK.height / 2, 0));
        break;
      case 'timber': {
        // The first three lie side by side across the wagon; a fourth rests on the middle one.
        const onTop = i === 3;
        const z = onTop ? 0 : (i - (Math.min(units, 3) - 1) / 2) * LOG.pitch;
        const y = bedTop + LOG.radius + (onTop ? 2 * LOG.radius : 0);
        const log = mesh(`log-${i + 1}`, parts.log, parts.timberMat, 0, y, z);
        log.rotation.z = Math.PI / 2;
        body.add(log);
        break;
      }
      case 'milk':
        body.add(mesh(`churn-${i + 1}`, parts.churn, parts.churnMat, rowX(i, CHURN.pitch), bedTop + CHURN.height / 2, 0));
        break;
    }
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
    sack: new BoxGeometry(SACK.length, SACK.height, SACK.width),
    log: new CylinderGeometry(LOG.radius, LOG.radius, INNER_LENGTH - LOG.shorten, 10),
    churn: new CylinderGeometry(CHURN.radius, CHURN.radius, CHURN.height, 10),
    sackMat: new MeshStandardMaterial({ color: PALETTE.sack, roughness: 1 }),
    timberMat: new MeshStandardMaterial({ color: PALETTE.timber, roughness: 0.95 }),
    churnMat: new MeshStandardMaterial({ color: PALETTE.churn, roughness: 0.4, metalness: 0.4 }),
  };
  // What a prize colour repaints (`trainPaint.ts`).
  for (const painted of [parts.body, parts.tankMat, parts.van]) painted.name = WAGON_PAINT;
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

const clampUnits = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.min(MAX_UNITS, Math.max(0, Math.floor(n))) : 0);

/** Gives each wagon the body it should wear: the first shows the load while any is aboard; a body is swapped only when what it wears changes. */
function dress(group: Group): void {
  const parts = group.userData.parts as Parts | undefined;
  if (!parts) return;
  const load = group.userData.load as Load | null | undefined;
  group.children.forEach((wagon, i) => {
    const kind = wagon.userData.kind as WagonKind;
    const loaded = i === 0 && !!load && load.units > 0;
    const open = i === 0 && group.userData.open === true;
    const wanted = loaded ? `${load.kind}:${load.units}` : open ? 'open' : kind;
    if (wagon.userData.dressed === wanted) return;
    const old = wagon.getObjectByName('body');
    if (old) wagon.remove(old);
    wagon.add(loaded ? loadBody(parts, load.kind, load.units) : open ? openBody(parts) : bodyFor(kind, parts));
    wagon.userData.dressed = wanted;
  });
}

/** Shows the load (up to `MAX_UNITS` pieces of a goods kind) in the first wagon, an open wagon while any is aboard; `null` or none puts its usual body back. Freight wagons only. `open` keeps the first wagon open and empty, for a rider put there by the caller. */
export function showLoad(group: Group, load: Load | null, open = false): void {
  group.userData.open = open;
  group.userData.load = load && isGoodsKind(load.kind) ? { kind: load.kind, units: clampUnits(load.units) } : null;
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
    wagon.position.set(pose.position.x, railTop + pose.y, pose.position.z);
    wagon.rotation.set(0, pose.yaw, pose.pitch, 'YZX');
    for (const bogie of wagon.children) {
      if (bogie.name === 'bogie-front') bogie.rotation.y = pose.frontBogieTurn;
      else if (bogie.name === 'bogie-rear') bogie.rotation.y = pose.rearBogieTurn;
    }
  });
}
