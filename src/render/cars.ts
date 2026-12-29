import { BoxGeometry, CylinderGeometry, Group, type Material, type Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { BARRIER_SETBACK, SLEEPER_LENGTH } from '../track/constants';
import { CAR_COUNT, CAR_LENGTH, CAR_WIDTH, type CarPose } from '../track/cars';
import { PALETTE } from './palette';
import { shadowedMesh } from './wagons';

// Model dimensions of the small cars, in their own frame: modelled along +x,
// origin at the car's centre at wheel-contact height. Every position along
// the road comes from `src/track/roadPath.ts`.
const WHEEL_RADIUS = 0.025;
const WHEEL_WIDTH = 0.02;
const BODY_FLOOR = 2 * WHEEL_RADIUS - 0.01;
/** No car stands taller than this. */
export const CAR_HEIGHT_MAX = 0.14;

export type CarShape = 'hatchback' | 'van' | 'pickup';
const SHAPES: readonly CarShape[] = ['hatchback', 'van', 'pickup'];

interface Parts {
  bodies: MeshStandardMaterial[];
  glass: MeshStandardMaterial;
  iron: MeshStandardMaterial;
  wheel: CylinderGeometry;
}

/** A box part resting on `y0`, centred at `(x, z)`. */
function box(name: string, material: Material, length: number, height: number, width: number, x: number, y0: number, z = 0): Mesh {
  return shadowedMesh(name, new BoxGeometry(length, height, width), material as MeshStandardMaterial, x, y0 + height / 2, z);
}

function buildCar(index: number, parts: Parts): Group {
  const car = new Group();
  car.name = `car-${index}`;
  const shape = SHAPES[(index - 1) % SHAPES.length] as CarShape;
  car.userData.shape = shape;
  const paint = parts.bodies[(index - 1) % parts.bodies.length] as MeshStandardMaterial;

  const body = new Group();
  body.name = 'body';
  const w = CAR_WIDTH;
  if (shape === 'hatchback') {
    body.add(box('shell', paint, CAR_LENGTH, 0.05, w, 0, BODY_FLOOR));
    body.add(box('cabin', parts.glass, 0.16, 0.045, w * 0.9, -0.02, BODY_FLOOR + 0.05));
  } else if (shape === 'van') {
    body.add(box('shell', paint, 0.26, 0.05, w, 0, BODY_FLOOR));
    body.add(box('box', paint, 0.2, 0.045, w, -0.03, BODY_FLOOR + 0.05));
    body.add(box('windscreen', parts.glass, 0.04, 0.03, w * 0.9, 0.1, BODY_FLOOR + 0.05));
  } else {
    body.add(box('shell', paint, 0.12, 0.05, w, 0.07, BODY_FLOOR));
    body.add(box('cab', parts.glass, 0.1, 0.04, w * 0.9, 0.06, BODY_FLOOR + 0.05));
    body.add(box('bed', paint, 0.16, 0.02, w, -0.07, BODY_FLOOR + 0.03));
  }
  car.add(body);

  for (const [end, x] of [['front', 0.1], ['rear', -0.1]] as const) {
    for (const [side, z] of [['left', -CAR_WIDTH / 2], ['right', CAR_WIDTH / 2]] as const) {
      const wheel = shadowedMesh(`wheel-${end}-${side}`, parts.wheel, parts.iron, x, WHEEL_RADIUS, z);
      wheel.rotation.x = Math.PI / 2;
      car.add(wheel);
    }
  }
  return car;
}

/** A group named `cars` holding `count` small cars, `car-1 … car-N`, shapes and colours cycling by index. */
export function buildCars(count = CAR_COUNT): Group {
  const group = new Group();
  group.name = 'cars';
  const parts: Parts = {
    bodies: [PALETTE.carRed, PALETTE.carBlue, PALETTE.carYellow].map((color) => new MeshStandardMaterial({ color, roughness: 0.6 })),
    glass: new MeshStandardMaterial({ color: PALETTE.carGlass, roughness: 0.2 }),
    iron: new MeshStandardMaterial({ color: PALETTE.wheelIron, roughness: 0.7 }),
    wheel: new CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 12),
  };
  for (let i = 1; i <= count; i += 1) group.add(buildCar(i, parts));
  return group;
}

export interface Deck {
  /** Distance along the drive of the crossing's centre. */
  centre: number;
  /** Height of the deck's top. */
  top: number;
}

/** The height a car rides at: the deck's top over a crossing, the road's surface clear of it, a ramp between. */
export function carHeightAt(distance: number, roadTop: number, decks: readonly Deck[]): number {
  let nearest: Deck | undefined;
  for (const deck of decks) {
    if (!nearest || Math.abs(distance - deck.centre) < Math.abs(distance - nearest.centre)) nearest = deck;
  }
  if (!nearest) return roadTop;
  const s = Math.abs(distance - nearest.centre);
  const flat = SLEEPER_LENGTH / 2;
  if (s <= flat) return nearest.top;
  if (s >= BARRIER_SETBACK) return roadTop;
  const u = (s - flat) / (BARRIER_SETBACK - flat);
  return nearest.top + (roadTop - nearest.top) * u;
}

/**
 * Child `i` takes the pose whose `id` is `i` (or, without ids, `poses[i]`), riding the road (or a deck),
 * so a car keeps its body and colour when it wraps round to the back of the queue; a car without a pose is hidden.
 */
export function placeCars(group: Group, poses: CarPose[], roadTop: number, decks: readonly Deck[]): void {
  const byChild = new Map<number, CarPose>();
  poses.forEach((pose, i) => byChild.set(pose.id ?? i, pose));
  group.children.forEach((car, i) => {
    const pose = byChild.get(i);
    if (!pose) {
      car.visible = false;
      return;
    }
    car.visible = true;
    car.position.set(pose.position.x, carHeightAt(pose.distance, roadTop, decks) + (pose.y ?? 0), pose.position.z);
    // Yaw first, then pitch, as the engine: nothing rolls.
    car.rotation.set(0, pose.yaw, pose.pitch ?? 0, 'YZX');
  });
}

/** The direct child named `cars`. */
export function findCars(root: Object3D): Group | null {
  const found = root.children.find((child) => child.name === 'cars');
  return found instanceof Group ? found : null;
}
