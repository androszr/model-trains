import { BoxGeometry, CylinderGeometry, Group, Mesh, type Material, MeshStandardMaterial, type Object3D } from 'three';
import { CELL_SIZE, TRACK_GAUGE } from '../track/constants';
import type { Pose } from '../track/path';
import { markGlow } from './daylight';
import { CAB_GLOW, CAB_PANE_NAME_PREFIX, FIREBOX_GLOW, FIREBOX_NAME } from './engineGlow';
import { buildLamp, LAMP_PROUD } from './lamps';
import type { Vec3 } from '../track/smoke';
import { PALETTE } from './palette';
import { RAIL_TOP } from './track';
import { crankOffset, QUARTER_TURN } from '../track/wheels';
import { addWheelMark, WHEEL_MARK_OFFSET, WHEEL_MARK_PROUD } from './wheels';

export const LOCOMOTIVE_NAME = 'locomotive';

// Model dimensions, sized from the gauge and the cell. The model is built
// nose along local +x, centred on x = 0 and z = 0, wheel bottoms at y = 0.
const LENGTH = 0.5 * CELL_SIZE;
/** Buffer to buffer, along the track; the model is centred on its pose, so its rear is half this behind. */
export const LOCOMOTIVE_LENGTH = LENGTH;
// Narrower than the wheels' outer faces so the side rods pass clear of the plate.
const FRAME_WIDTH = 1.1 * TRACK_GAUGE;
const FRAME_HEIGHT = 0.03;
const WHEEL_RADIUS = 0.2 * TRACK_GAUGE;
/** The engine's wheel radius; the wheels turn by distance over this. */
export const LOCOMOTIVE_WHEEL_RADIUS = WHEEL_RADIUS;
const WHEEL_WIDTH = 0.03;
const FRAME_BOTTOM = WHEEL_RADIUS + 0.01;
const FRAME_TOP = FRAME_BOTTOM + FRAME_HEIGHT;
const BOILER_RADIUS = TRACK_GAUGE / 2;
const BOILER_LENGTH = 0.6 * LENGTH;
const BOILER_TOP = FRAME_TOP + 2 * BOILER_RADIUS;
const CAB_LENGTH = 0.35 * LENGTH;
const CAB_WIDTH = 1.2 * TRACK_GAUGE;
const CAB_HEIGHT = 2 * BOILER_RADIUS + 0.08;
const CHIMNEY_RADIUS = 0.035;
const CHIMNEY_HEIGHT = 0.07;
const CAP_HEIGHT = 0.02;
const DOME_RADIUS = 0.04;
/** Where the chimney stands along the nose (the model is centred on x = 0). */
const CHIMNEY_X = LENGTH / 2 - 0.06;
/** The top of the chimney cap in the model's own frame: `x` along the nose, `y` up from the wheel bottoms. */
export const CHIMNEY_TOP: { readonly x: number; readonly y: number } = {
  x: CHIMNEY_X,
  y: BOILER_TOP - 0.01 + CHIMNEY_HEIGHT + CAP_HEIGHT,
};
/** Wheel centres along the length, three per side. */
const WHEEL_X = [-0.34 * LENGTH, 0, 0.34 * LENGTH];

// The cab's glowing window panes, one proud of each side wall so they never z-fight it.
const PANE_WIDTH = 0.45 * CAB_LENGTH;
const PANE_HEIGHT = 0.3 * CAB_HEIGHT;
const PANE_DEPTH = 0.006;
const PANE_Y = FRAME_TOP + 0.68 * CAB_HEIGHT;
// The firebox fills the gap between the boiler's rear and the cab's front, low on the frame.
const CAB_FRONT_X = -LENGTH / 2 + CAB_LENGTH;
const BOILER_REAR_X = LENGTH / 2 - BOILER_LENGTH;
const FIREBOX_LENGTH = BOILER_REAR_X - CAB_FRONT_X;
const FIREBOX_WIDTH = 0.8 * TRACK_GAUGE;
const FIREBOX_HEIGHT = 0.6 * BOILER_RADIUS;

/** Pin radius from the axle; equals the mark's offset so rod and marks coincide. */
export const CRANK_RADIUS = WHEEL_MARK_OFFSET * WHEEL_RADIUS;
const ROD_THICKNESS = 0.006;
const ROD_DEPTH = 0.012;
const ROD_END = 0.012;
const ROD_LENGTH = (WHEEL_X[2] ?? 0) - (WHEEL_X[0] ?? 0) + 2 * ROD_END;
const ROD_Z = TRACK_GAUGE / 2 + WHEEL_WIDTH / 2 + WHEEL_MARK_PROUD + ROD_THICKNESS / 2;
/** Brass crank-pin bosses on each rod's outer face, one per wheel, so the rod reads as pinned to the marks. */
export const PIN_NAME_PREFIX = 'pin-';
const PIN_RADIUS = 0.006;
const PIN_HEIGHT = 0.006;
const PIN_PROUD = 0.002;
/** Rods are `rod-right` (z > 0, phase 0) and `rod-left` (z < 0, a quarter-turn ahead). */
export const ROD_NAME_PREFIX = 'rod-';

/** The quartering phase of a side: the right (+z) is the reference, the left leads it by a quarter-turn. */
export function rodPhase(side: 1 | -1): number {
  return side === 1 ? 0 : QUARTER_TURN;
}

function part(name: string, geometry: BoxGeometry | CylinderGeometry, material: Material): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * One simple engine: frame, boiler, cab, chimney with a brass cap, a dome and
 * six wheels, each with a brass mark, two side rods, a nose lamp, two glowing
 * cab panes and a firebox. One fixed model — no hashed variation, nothing random.
 */
export function buildLocomotive(): Group {
  const body = new MeshStandardMaterial({ color: PALETTE.locoBody, roughness: 0.6 });
  const cabPaint = new MeshStandardMaterial({ color: PALETTE.locoCab, roughness: 0.6 });
  const black = new MeshStandardMaterial({ color: PALETTE.locoBoiler, roughness: 0.7 });
  const wheelMetal = new MeshStandardMaterial({ color: PALETTE.locoWheel, roughness: 0.5, metalness: 0.4 });
  const brass = new MeshStandardMaterial({ color: PALETTE.locoBrass, roughness: 0.4, metalness: 0.6 });
  const steel = new MeshStandardMaterial({ color: PALETTE.railSteel, roughness: 0.35, metalness: 0.7 });

  const loco = new Group();
  loco.name = LOCOMOTIVE_NAME;

  const frame = part('frame', new BoxGeometry(LENGTH, FRAME_HEIGHT, FRAME_WIDTH), black);
  frame.position.set(0, FRAME_BOTTOM + FRAME_HEIGHT / 2, 0);

  const frontX = LENGTH / 2;
  const boiler = part('boiler', new CylinderGeometry(BOILER_RADIUS, BOILER_RADIUS, BOILER_LENGTH, 16), body);
  boiler.rotation.z = Math.PI / 2;
  boiler.position.set(frontX - BOILER_LENGTH / 2, FRAME_TOP + BOILER_RADIUS, 0);

  const cab = part('cab', new BoxGeometry(CAB_LENGTH, CAB_HEIGHT, CAB_WIDTH), cabPaint);
  cab.position.set(-LENGTH / 2 + CAB_LENGTH / 2, FRAME_TOP + CAB_HEIGHT / 2, 0);

  const chimney = part('chimney', new CylinderGeometry(CHIMNEY_RADIUS, CHIMNEY_RADIUS * 0.85, CHIMNEY_HEIGHT, 12), black);
  chimney.position.set(CHIMNEY_X, BOILER_TOP - 0.01 + CHIMNEY_HEIGHT / 2, 0);
  const cap = part('chimney-cap', new CylinderGeometry(CHIMNEY_RADIUS * 1.25, CHIMNEY_RADIUS * 1.25, CAP_HEIGHT, 12), brass);
  cap.position.set(CHIMNEY_X, BOILER_TOP - 0.01 + CHIMNEY_HEIGHT + CAP_HEIGHT / 2, 0);

  const dome = part('dome', new CylinderGeometry(DOME_RADIUS * 0.8, DOME_RADIUS, 0.04, 12), brass);
  dome.position.set(frontX - BOILER_LENGTH * 0.6, BOILER_TOP + 0.01, 0);

  loco.add(frame, boiler, cab, chimney, cap, dome);

  // The headlamp (or red tail lamp when reversing) on the smokebox front, clear of the chimney.
  const noseLamp = buildLamp('nose', 1);
  noseLamp.position.set(frontX + LAMP_PROUD, FRAME_TOP + 1.6 * BOILER_RADIUS, 0);
  loco.add(noseLamp);
  // A lamp on the cab's back, lit only when no wagon or coach is coupled behind (a light engine).
  const rearLamp = buildLamp('rear', -1);
  rearLamp.position.set(-LENGTH / 2 - LAMP_PROUD, FRAME_TOP + CAB_HEIGHT / 2, 0);
  loco.add(rearLamp);

  // Two warm cab panes that follow the dusk fade like the station windows.
  const paneGlass = new MeshStandardMaterial({
    color: PALETTE.cabGlass,
    emissive: PALETTE.cabGlow,
    emissiveIntensity: CAB_GLOW.day,
    roughness: 0.3,
  });
  const paneGeometry = new BoxGeometry(PANE_WIDTH, PANE_HEIGHT, PANE_DEPTH);
  for (const side of [1, -1] as const) {
    const pane = part(`${CAB_PANE_NAME_PREFIX}${side === 1 ? 'right' : 'left'}`, paneGeometry, paneGlass);
    pane.position.set(cab.position.x, PANE_Y, side * (CAB_WIDTH / 2 + PANE_DEPTH / 2));
    markGlow(pane, CAB_GLOW);
    loco.add(pane);
  }

  // The firebox glow under the cab front. Not marked: `flickerFirebox` owns its intensity every frame.
  const firebox = part(
    FIREBOX_NAME,
    new BoxGeometry(FIREBOX_LENGTH, FIREBOX_HEIGHT, FIREBOX_WIDTH),
    new MeshStandardMaterial({ color: PALETTE.locoBoiler, emissive: PALETTE.fireGlow, emissiveIntensity: FIREBOX_GLOW.day, roughness: 0.8 }),
  );
  firebox.position.set((CAB_FRONT_X + BOILER_REAR_X) / 2, FRAME_TOP + FIREBOX_HEIGHT / 2, 0);
  loco.add(firebox);

  let n = 0;
  for (const side of [1, -1] as const) {
    for (const x of WHEEL_X) {
      const wheel = part(`wheel-${n}`, new CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 16), wheelMetal);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, WHEEL_RADIUS, (side * TRACK_GAUGE) / 2);
      addWheelMark(wheel, WHEEL_RADIUS, WHEEL_WIDTH, brass, rodPhase(side));
      loco.add(wheel);
      n += 1;
    }
  }

  const rodGeometry = new BoxGeometry(ROD_LENGTH, ROD_DEPTH, ROD_THICKNESS);
  for (const side of [1, -1] as const) {
    const rod = part(`${ROD_NAME_PREFIX}${side === 1 ? 'right' : 'left'}`, rodGeometry, steel);
    rod.position.z = side * ROD_Z;
    rod.userData.phase = rodPhase(side);
    const pinGeometry = new CylinderGeometry(PIN_RADIUS, PIN_RADIUS, PIN_HEIGHT, 12);
    WHEEL_X.forEach((x, i) => {
      const boss = part(`${PIN_NAME_PREFIX}${i}`, pinGeometry, brass);
      boss.rotation.x = Math.PI / 2;
      boss.position.set(x, 0, side * (ROD_THICKNESS / 2 + PIN_PROUD - PIN_HEIGHT / 2));
      rod.add(boss);
    });
    loco.add(rod);
  }
  placeRods(loco, 0);
  return loco;
}

/**
 * Moves each side rod (a direct child named `rod-…`) to `angle`, the wheel's
 * forward roll. The rod's centre is the midpoint between its first and last
 * pin; because the pins are all at the same radius and the same phase, a
 * single translation by the pin offset moves every pin at once. Only `x` and
 * `y` are written, so the rod never tilts and the same angle always gives the
 * same place.
 */
export function placeRods(loco: Object3D, angle: number): void {
  for (const rod of loco.children) {
    if (!rod.name.startsWith(ROD_NAME_PREFIX)) continue;
    const phase: unknown = rod.userData.phase;
    const pin = crankOffset(angle, CRANK_RADIUS, typeof phase === 'number' ? phase : 0);
    rod.position.x = pin.along;
    rod.position.y = WHEEL_RADIUS + pin.up;
  }
}

/** Stands `loco` on the rails at `pose`, nose along the direction of travel; no roll, no pitch. */
export function placeLocomotive(loco: Object3D, pose: Pose): Object3D {
  loco.position.set(pose.point.x, RAIL_TOP, pose.point.z);
  loco.rotation.set(0, pose.heading, 0);
  return loco;
}

/**
 * The engine among `root`'s direct children — where `buildWorld` puts it.
 * Only direct children: scenery groups are named by layout id, so a deep
 * search would find a tree whose id happens to be 'locomotive' first.
 */
export function findLocomotive(root: Object3D): Object3D | null {
  return root.children.find((c) => c.name === LOCOMOTIVE_NAME) ?? null;
}

/** The chimney's top in the engine's parent frame, for a locomotive standing at `pose`. */
export function chimneyTop(pose: Pose): Vec3 {
  return {
    x: pose.point.x + CHIMNEY_TOP.x * Math.cos(pose.heading),
    y: RAIL_TOP + CHIMNEY_TOP.y,
    z: pose.point.z - CHIMNEY_TOP.x * Math.sin(pose.heading),
  };
}
