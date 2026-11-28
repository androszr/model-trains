import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { TRACK_GAUGE } from '../track/constants';
import { BOGIE_SPAN, WAGON_COUNT, WAGON_LENGTH, WAGON_WIDTH, type WagonPose } from '../track/wagons';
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
/** The chassis's height, so a coach can build a chassis of its own length. */
export const WAGON_CHASSIS_HEIGHT = CHASSIS_HEIGHT;
const FLOOR_HEIGHT = 0.02;
const WALL_HEIGHT = 0.12;
const WALL_THICKNESS = 0.02;
const CHASSIS_Y = 2 * WHEEL_RADIUS + CHASSIS_HEIGHT / 2;
const FLOOR_Y = 2 * WHEEL_RADIUS + CHASSIS_HEIGHT + FLOOR_HEIGHT / 2;
const WALL_Y = FLOOR_Y + FLOOR_HEIGHT / 2 + WALL_HEIGHT / 2;
const INNER_LENGTH = WAGON_LENGTH - 0.04;
const INNER_WIDTH = WAGON_WIDTH - 0.04;

/** The top of the chassis, where a wagon's or a coach's floor begins. */
export const WAGON_CHASSIS_TOP = 2 * WHEEL_RADIUS + CHASSIS_HEIGHT;

interface Parts extends UnderframeParts {
  body: MeshStandardMaterial;
  floor: BoxGeometry;
  sideWall: BoxGeometry;
  endWall: BoxGeometry;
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

function buildWagon(index: number, parts: Parts): Group {
  const wagon = new Group();
  wagon.name = `wagon-${index}`;

  addUnderframe(wagon, parts);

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
  wagon.add(body);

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

/** A group named `wagons` holding `count` identical goods wagons, `wagon-1 … wagon-N`, each with a rear `lamp-tail` (lit only on the last visible one). */
export function buildWagons(count = WAGON_COUNT): Group {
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
  };
  for (let i = 1; i <= count; i += 1) group.add(buildWagon(i, parts));
  return group;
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
