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
const FLOOR_HEIGHT = 0.02;
const WALL_HEIGHT = 0.12;
const WALL_THICKNESS = 0.02;
const CHASSIS_Y = 2 * WHEEL_RADIUS + CHASSIS_HEIGHT / 2;
const FLOOR_Y = 2 * WHEEL_RADIUS + CHASSIS_HEIGHT + FLOOR_HEIGHT / 2;
const WALL_Y = FLOOR_Y + FLOOR_HEIGHT / 2 + WALL_HEIGHT / 2;
const INNER_LENGTH = WAGON_LENGTH - 0.04;
const INNER_WIDTH = WAGON_WIDTH - 0.04;

function shadowed(mesh: Mesh): Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

interface Parts {
  body: MeshStandardMaterial;
  iron: MeshStandardMaterial;
  mark: MeshStandardMaterial;
  chassis: BoxGeometry;
  floor: BoxGeometry;
  sideWall: BoxGeometry;
  endWall: BoxGeometry;
  wheel: CylinderGeometry;
}

function mesh(name: string, geometry: BoxGeometry | CylinderGeometry, material: MeshStandardMaterial, x: number, y: number, z: number): Mesh {
  const m = shadowed(new Mesh(geometry, material));
  m.name = name;
  m.position.set(x, y, z);
  return m;
}

function buildWagon(index: number, parts: Parts): Group {
  const wagon = new Group();
  wagon.name = `wagon-${index}`;

  wagon.add(mesh('chassis', parts.chassis, parts.iron, 0, CHASSIS_Y, 0));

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

  // A tail lamp at chassis level (not in `body`), lit only on the last visible wagon.
  const tailLamp = buildLamp('tail', -1);
  tailLamp.position.set(-WAGON_LENGTH / 2 - LAMP_PROUD, WALL_Y, 0);
  wagon.add(tailLamp);

  for (const [end, x] of [['front', BOGIE_SPAN / 2], ['rear', -BOGIE_SPAN / 2]] as const) {
    for (const [side, z] of [['left', -TRACK_GAUGE / 2], ['right', TRACK_GAUGE / 2]] as const) {
      const wheel = mesh(`wheel-${end}-${side}`, parts.wheel, parts.iron, x, WHEEL_RADIUS, z);
      // A cylinder's axis is +y; turn it to lie across the track (along z).
      wheel.rotation.x = Math.PI / 2;
      addWheelMark(wheel, WHEEL_RADIUS, WHEEL_WIDTH, parts.mark);
      wagon.add(wheel);
    }
  }
  return wagon;
}

/** A group named `wagons` holding `count` identical goods wagons, `wagon-1 … wagon-N`, each with a rear `lamp-tail` (lit only on the last visible one). */
export function buildWagons(count = WAGON_COUNT): Group {
  const group = new Group();
  group.name = 'wagons';
  const parts: Parts = {
    body: new MeshStandardMaterial({ color: PALETTE.wagonBody, roughness: 0.9 }),
    iron: new MeshStandardMaterial({ color: PALETTE.wheelIron, roughness: 0.7 }),
    mark: new MeshStandardMaterial({ color: PALETTE.wheelMark, roughness: 0.6 }),
    chassis: new BoxGeometry(WAGON_LENGTH, CHASSIS_HEIGHT, WAGON_WIDTH * 0.8),
    floor: new BoxGeometry(INNER_LENGTH, FLOOR_HEIGHT, INNER_WIDTH),
    sideWall: new BoxGeometry(INNER_LENGTH, WALL_HEIGHT, WALL_THICKNESS),
    endWall: new BoxGeometry(WALL_THICKNESS, WALL_HEIGHT, INNER_WIDTH),
    wheel: new CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 12),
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
