import { BoxGeometry, CylinderGeometry, Group, Mesh, type Material, MeshStandardMaterial, type Object3D } from 'three';
import { CELL_SIZE, TRACK_GAUGE } from '../track/constants';
import type { Pose } from '../track/path';
import { markGlow } from './daylight';
import { CAB_GLOW, CAB_PANE_NAME_PREFIX, FIREBOX_GLOW, FIREBOX_NAME } from './engineGlow';
import { buildLamp, LAMP_PROUD } from './lamps';
import { keepPaint } from './look/exactColour';
import type { Vec3 } from '../track/smoke';
import { PALETTE } from './palette';
import { ENGINE_PAINT } from './trainPaint';
import { RAIL_TOP } from './track';
import { mainRodPose } from '../track/mainRod';
import { returnCrankLength, valveGearPose, type ValveGearGeometry } from '../track/valveGear';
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

/** Gap between the side rod's boss face and the new motion parts. */
const MOTION_CLEAR = 0.001;
/** Main rod centre across the track; its inner face is `MOTION_INNER`. */
const MAIN_ROD_Z = ROD_Z + ROD_THICKNESS / 2 + PIN_PROUD + MOTION_CLEAR + ROD_THICKNESS / 2;
const MOTION_INNER = MAIN_ROD_Z - ROD_THICKNESS / 2;
const MOTION_WIDTH = 0.028;
const MOTION_Z = MOTION_INNER + MOTION_WIDTH / 2;
/** Main rod: middle pin centre to crosshead centre. */
export const MAIN_ROD_LENGTH = 0.15;
const MAIN_ROD_END = 0.008;
const MAIN_PIN_X = WHEEL_X[1] ?? 0;
const CROSSHEAD_LENGTH = 0.02;
const CROSSHEAD_HEIGHT = 0.02;
const PISTON_RADIUS = 0.003;
export const PISTON_LENGTH = 0.07;
const CYLINDER_RADIUS = MOTION_WIDTH / 2;
const CYLINDER_LENGTH = 0.06;
const CYLINDER_REAR = LENGTH / 2 - CYLINDER_LENGTH;
const GUIDE_HEIGHT = 0.006;
const GUIDE_INNER = MAIN_ROD_Z + ROD_THICKNESS / 2 + 0.002;
const GUIDE_WIDTH = MOTION_INNER + MOTION_WIDTH - GUIDE_INNER;
const GUIDE_Z = GUIDE_INNER + GUIDE_WIDTH / 2;
const GUIDE_LENGTH = CYLINDER_REAR - (MAIN_PIN_X + MAIN_ROD_LENGTH - CRANK_RADIUS - CROSSHEAD_LENGTH / 2);
const GUIDE_X = CYLINDER_REAR - GUIDE_LENGTH / 2;
/** Names are followed by `right` (z > 0) or `left` (z < 0); none starts with `rod-`. */
export const MAIN_ROD_NAME_PREFIX = 'main-rod-';
export const CROSSHEAD_NAME_PREFIX = 'crosshead-';
export const CYLINDER_NAME_PREFIX = 'cylinder-';
export const GUIDE_NAME_PREFIX = 'guide-';

/** The valve gear, outboard of the main rod: three layers across the track, each `MOTION_CLEAR` from the last. */
export const RETURN_CRANK_NAME_PREFIX = 'return-crank-';
export const ECCENTRIC_ROD_NAME_PREFIX = 'eccentric-rod-';
export const LINK_NAME_PREFIX = 'expansion-link-';
export const TRUNNION_NAME_PREFIX = 'trunnion-';
/** The eccentric pin's radius about the axle, and its lead over the crank pin. */
export const ECCENTRIC_RADIUS = 0.008;
export const ECCENTRIC_LEAD = QUARTER_TURN;
const RETURN_CRANK_END = 0.005;
const RETURN_CRANK_Z = MAIN_ROD_Z + ROD_THICKNESS + MOTION_CLEAR;
const ECCENTRIC_ROD_Z = RETURN_CRANK_Z + ROD_THICKNESS + MOTION_CLEAR;
const LINK_Z = ECCENTRIC_ROD_Z + ROD_THICKNESS + MOTION_CLEAR;
/** The trunnion, fixed to the engine above the slide bar, in the model's frame. */
export const LINK_PIVOT_X = 0.13;
export const LINK_PIVOT_Y = 0.1;
/** Pivot to the link's foot; the link is twice this long and `LINK_WIDTH` across. */
export const LINK_ARM = 0.024;
const LINK_LENGTH = 2 * LINK_ARM;
const LINK_WIDTH = 0.008;
/** Eccentric pin centre to the link's foot centre. */
export const ECCENTRIC_ROD_LENGTH = 0.135;
const ECCENTRIC_ROD_END = 0.006;
const TRUNNION_RADIUS = 0.004;
const TRUNNION_HEIGHT = ROD_THICKNESS + 2 * PIN_PROUD;
/** The one geometry handed to `valveGearPose`; the pivot is given relative to the middle axle. */
export const VALVE_GEAR: ValveGearGeometry = {
  crankRadius: CRANK_RADIUS,
  eccentricRadius: ECCENTRIC_RADIUS,
  eccentricLead: ECCENTRIC_LEAD,
  pivotAlong: LINK_PIVOT_X - MAIN_PIN_X,
  pivotUp: LINK_PIVOT_Y - WHEEL_RADIUS,
  linkArm: LINK_ARM,
  rodLength: ECCENTRIC_ROD_LENGTH,
};
const RETURN_CRANK_LENGTH = returnCrankLength(VALVE_GEAR);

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
 * six wheels, each with a brass mark, two side rods, two cylinders with their slide bars, crossheads and tilting main rods and, above each slide bar, a return crank, eccentric rod and rocking expansion link on a brass trunnion, a nose lamp, two glowing
 * cab panes and a firebox. One fixed model — no hashed variation, nothing random.
 */
export function buildLocomotive(): Group {
  const body = new MeshStandardMaterial({ color: PALETTE.locoBody, roughness: 0.6 });
  const cabPaint = new MeshStandardMaterial({ color: PALETTE.locoCab, roughness: 0.6 });
  // The two a prize colour repaints (`trainPaint.ts`).
  body.name = ENGINE_PAINT;
  cabPaint.name = ENGINE_PAINT;
  keepPaint(body);
  keepPaint(cabPaint);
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
  const cylinderGeometry = new CylinderGeometry(CYLINDER_RADIUS, CYLINDER_RADIUS, CYLINDER_LENGTH, 16);
  const guideGeometry = new BoxGeometry(GUIDE_LENGTH, GUIDE_HEIGHT, GUIDE_WIDTH);
  const crossheadGeometry = new BoxGeometry(CROSSHEAD_LENGTH, CROSSHEAD_HEIGHT, MOTION_WIDTH);
  const pistonGeometry = new CylinderGeometry(PISTON_RADIUS, PISTON_RADIUS, PISTON_LENGTH, 8);
  const mainRodGeometry = new BoxGeometry(MAIN_ROD_LENGTH + 2 * MAIN_ROD_END, ROD_DEPTH, ROD_THICKNESS);
  for (const side of [1, -1] as const) {
    const name = side === 1 ? 'right' : 'left';
    const cylinder = part(`${CYLINDER_NAME_PREFIX}${name}`, cylinderGeometry, black);
    cylinder.rotation.z = Math.PI / 2;
    cylinder.position.set(CYLINDER_REAR + CYLINDER_LENGTH / 2, WHEEL_RADIUS, side * MOTION_Z);
    const guide = part(`${GUIDE_NAME_PREFIX}${name}`, guideGeometry, steel);
    guide.position.set(GUIDE_X, WHEEL_RADIUS + CROSSHEAD_HEIGHT / 2 + GUIDE_HEIGHT / 2, side * GUIDE_Z);
    const crosshead = part(`${CROSSHEAD_NAME_PREFIX}${name}`, crossheadGeometry, steel);
    crosshead.position.set(MAIN_PIN_X + MAIN_ROD_LENGTH, WHEEL_RADIUS, side * MOTION_Z);
    crosshead.userData.phase = rodPhase(side);
    const piston = part('piston-rod', pistonGeometry, steel);
    piston.rotation.z = Math.PI / 2;
    piston.position.set(PISTON_LENGTH / 2, 0, 0);
    crosshead.add(piston);
    const main = part(`${MAIN_ROD_NAME_PREFIX}${name}`, mainRodGeometry, steel);
    main.position.z = side * MAIN_ROD_Z;
    main.userData.phase = rodPhase(side);
    loco.add(cylinder, guide, crosshead, main);
  }
  const linkGeometry = new BoxGeometry(LINK_WIDTH, LINK_LENGTH, ROD_THICKNESS);
  const trunnionGeometry = new CylinderGeometry(TRUNNION_RADIUS, TRUNNION_RADIUS, TRUNNION_HEIGHT, 12);
  const returnCrankGeometry = new BoxGeometry(RETURN_CRANK_LENGTH + 2 * RETURN_CRANK_END, ROD_DEPTH, ROD_THICKNESS);
  const eccentricRodGeometry = new BoxGeometry(ECCENTRIC_ROD_LENGTH + 2 * ECCENTRIC_ROD_END, ROD_DEPTH, ROD_THICKNESS);
  for (const side of [1, -1] as const) {
    const name = side === 1 ? 'right' : 'left';
    const link = part(`${LINK_NAME_PREFIX}${name}`, linkGeometry, steel);
    link.position.set(LINK_PIVOT_X, LINK_PIVOT_Y, side * LINK_Z);
    link.userData.phase = rodPhase(side);
    const trunnion = part(`${TRUNNION_NAME_PREFIX}${name}`, trunnionGeometry, brass);
    trunnion.rotation.x = Math.PI / 2;
    trunnion.position.set(LINK_PIVOT_X, LINK_PIVOT_Y, side * LINK_Z);
    const returnCrank = part(`${RETURN_CRANK_NAME_PREFIX}${name}`, returnCrankGeometry, steel);
    returnCrank.position.z = side * RETURN_CRANK_Z;
    returnCrank.userData.phase = rodPhase(side);
    const eccentricRod = part(`${ECCENTRIC_ROD_NAME_PREFIX}${name}`, eccentricRodGeometry, steel);
    eccentricRod.position.z = side * ECCENTRIC_ROD_Z;
    eccentricRod.userData.phase = rodPhase(side);
    loco.add(link, trunnion, returnCrank, eccentricRod);
  }
  placeRods(loco, 0);
  placeMainRods(loco, 0);
  placeValveGear(loco, 0);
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

/**
 * The first part on the engine that turns as well as moves: each main rod's
 * rear end is the middle wheel's pin (where that side's `pin-1` boss and mark
 * are), its front end the crosshead, which slides on the axle line; both come
 * from `mainRodPose`, so the render code holds no trigonometry. A group with no
 * main rods (a wagon) is left alone.
 */
export function placeMainRods(loco: Object3D, angle: number): void {
  for (const name of ['right', 'left']) {
    const main = loco.children.find((c) => c.name === `${MAIN_ROD_NAME_PREFIX}${name}`);
    const crosshead = loco.children.find((c) => c.name === `${CROSSHEAD_NAME_PREFIX}${name}`);
    if (!main || !crosshead) continue;
    const phase: unknown = main.userData.phase;
    const pose = mainRodPose(angle, CRANK_RADIUS, MAIN_ROD_LENGTH, typeof phase === 'number' ? phase : 0);
    crosshead.position.x = MAIN_PIN_X + pose.crosshead;
    main.position.x = MAIN_PIN_X + pose.along;
    main.position.y = WHEEL_RADIUS + pose.up;
    main.rotation.z = pose.tilt;
  }
}

/**
 * The valve gear: a return crank rigid to the middle wheel's pin (its inner end
 * where that side's `pin-1` boss, mark and main-rod big end are), an eccentric
 * rod from its tip to the foot of the expansion link, and the link itself
 * rocking about its fixed trunnion — the first part on the engine that turns
 * about a point on the frame instead of following a wheel. Every number comes
 * from `valveGearPose`; the render code holds no trigonometry. A group with no
 * gear (a wagon) is left alone.
 */
export function placeValveGear(loco: Object3D, angle: number): void {
  for (const name of ['right', 'left']) {
    const returnCrank = loco.children.find((c) => c.name === `${RETURN_CRANK_NAME_PREFIX}${name}`);
    const eccentricRod = loco.children.find((c) => c.name === `${ECCENTRIC_ROD_NAME_PREFIX}${name}`);
    const link = loco.children.find((c) => c.name === `${LINK_NAME_PREFIX}${name}`);
    if (!returnCrank || !eccentricRod || !link) continue;
    const phase: unknown = link.userData.phase;
    const pose = valveGearPose(angle, VALVE_GEAR, typeof phase === 'number' ? phase : 0);
    returnCrank.position.x = MAIN_PIN_X + pose.returnCrank.along;
    returnCrank.position.y = WHEEL_RADIUS + pose.returnCrank.up;
    returnCrank.rotation.z = pose.returnCrank.tilt;
    eccentricRod.position.x = MAIN_PIN_X + pose.eccentricRod.along;
    eccentricRod.position.y = WHEEL_RADIUS + pose.eccentricRod.up;
    eccentricRod.rotation.z = pose.eccentricRod.tilt;
    link.rotation.z = pose.linkAngle;
  }
}

/** Stands `loco` on the rails at `pose`, nose along the direction of travel and tilted with the grade (yaw first, then pitch, so a curve never rolls the body); no roll. */
export function placeLocomotive(loco: Object3D, pose: Pose): Object3D {
  loco.position.set(pose.point.x, RAIL_TOP + (pose.y ?? 0), pose.point.z);
  loco.rotation.set(0, pose.heading, pose.pitch ?? 0, 'YZX');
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
    y: RAIL_TOP + (pose.y ?? 0) + CHIMNEY_TOP.y,
    z: pose.point.z - CHIMNEY_TOP.x * Math.sin(pose.heading),
  };
}
