import { BoxGeometry, type CylinderGeometry, Group, MeshStandardMaterial } from 'three';
import { COACH_BOGIE_SPAN, COACH_BOGIE_WHEELBASE, COACH_LENGTH, WAGON_COUNT, WAGON_WIDTH } from '../track/wagons';
import { PALETTE } from './palette';
import { WAGON_PAINT } from './trainPaint';
import { addBogieUnderframe, addTailLamp, bogieGeometry, shadowedMesh, underframeGeometry, WAGON_CHASSIS_TOP } from './wagons';

// A passenger coach in its own frame, like a goods wagon: along +x, origin
// midway between its bogie points at wheel-contact height. It is longer than a
// wagon (`COACH_LENGTH`) on two turning bogies, two axles each; `placeWagons` places it unchanged.
const FLOOR_HEIGHT = 0.02;
const COACH_WALL_HEIGHT = 0.16;
const WALL_THICKNESS = 0.02;
const ROOF_HEIGHT = 0.02;
const WINDOWS_PER_SIDE = 6;
const FITTING_DEPTH = 0.006;

const INNER_LENGTH = COACH_LENGTH - 0.04;
const INNER_WIDTH = WAGON_WIDTH - 0.04;
const FLOOR_Y = WAGON_CHASSIS_TOP + FLOOR_HEIGHT / 2;
const WALL_BOTTOM = WAGON_CHASSIS_TOP + FLOOR_HEIGHT;
const WALL_Y = WALL_BOTTOM + COACH_WALL_HEIGHT / 2;
const ROOF_Y = WALL_BOTTOM + COACH_WALL_HEIGHT + ROOF_HEIGHT / 2;
const FITTING_Y = WALL_BOTTOM + COACH_WALL_HEIGHT * 0.62;
const DOOR_Y = WALL_BOTTOM + 0.11 / 2 + 0.005;
const DOOR_X = INNER_LENGTH / 2 - 0.05;
const DOOR_WIDTH = 0.04;
const DOOR_HEIGHT = 0.11;
const WINDOW_WIDTH = 0.055;
const WINDOW_HEIGHT = 0.06;
// A fitting is centred on the wall's outer face, so half its depth stands proud.
// The six windows and the doors' inner edges share seven equal gaps.
const DOOR_INNER = DOOR_X - DOOR_WIDTH / 2;
const WINDOW_GAP = (2 * DOOR_INNER - WINDOWS_PER_SIDE * WINDOW_WIDTH) / (WINDOWS_PER_SIDE + 1);

interface Parts {
  body: MeshStandardMaterial;
  roof: MeshStandardMaterial;
  glass: MeshStandardMaterial;
  door: MeshStandardMaterial;
  iron: MeshStandardMaterial;
  mark: MeshStandardMaterial;
  chassis: BoxGeometry;
  floor: BoxGeometry;
  sideWall: BoxGeometry;
  endWall: BoxGeometry;
  roofBox: BoxGeometry;
  window: BoxGeometry;
  doorBox: BoxGeometry;
  wheel: CylinderGeometry;
  sideFrame: BoxGeometry;
  bolster: BoxGeometry;
}

function buildCoach(index: number, parts: Parts): Group {
  const coach = new Group();
  coach.name = `coach-${index}`;
  addBogieUnderframe(coach, parts, COACH_BOGIE_SPAN, COACH_BOGIE_WHEELBASE);

  const sideZ = INNER_WIDTH / 2 - WALL_THICKNESS / 2;
  const endX = INNER_LENGTH / 2 - WALL_THICKNESS / 2;
  const outerZ = INNER_WIDTH / 2;
  const body = new Group();
  body.name = 'body';
  body.add(
    shadowedMesh('floor', parts.floor, parts.body, 0, FLOOR_Y, 0),
    shadowedMesh('wall-left', parts.sideWall, parts.body, 0, WALL_Y, -sideZ),
    shadowedMesh('wall-right', parts.sideWall, parts.body, 0, WALL_Y, sideZ),
    shadowedMesh('wall-front', parts.endWall, parts.body, endX, WALL_Y, 0),
    shadowedMesh('wall-rear', parts.endWall, parts.body, -endX, WALL_Y, 0),
    shadowedMesh('roof', parts.roofBox, parts.roof, 0, ROOF_Y, 0),
  );
  for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
    const z = sign * outerZ;
    for (let k = 0; k < WINDOWS_PER_SIDE; k += 1) {
      const x = -DOOR_INNER + WINDOW_GAP * (k + 1) + WINDOW_WIDTH * (k + 0.5);
      body.add(shadowedMesh(`window-${side}-${k + 1}`, parts.window, parts.glass, x, FITTING_Y, z));
    }
    body.add(
      shadowedMesh(`door-${side}-front`, parts.doorBox, parts.door, DOOR_X, DOOR_Y, z),
      shadowedMesh(`door-${side}-rear`, parts.doorBox, parts.door, -DOOR_X, DOOR_Y, z),
    );
  }
  coach.add(body);
  addTailLamp(coach, COACH_LENGTH);
  return coach;
}

/** A group named `coaches` holding `count` identical passenger coaches, `coach-1 … coach-N`, each with a rear `lamp-tail`. */
export function buildCoaches(count = WAGON_COUNT): Group {
  const group = new Group();
  group.name = 'coaches';
  const parts: Parts = {
    body: new MeshStandardMaterial({ color: PALETTE.coachBody, roughness: 0.8 }),
    roof: new MeshStandardMaterial({ color: PALETTE.coachRoof, roughness: 0.9 }),
    glass: new MeshStandardMaterial({ color: PALETTE.coachWindow, roughness: 0.3 }),
    door: new MeshStandardMaterial({ color: PALETTE.coachDoor, roughness: 0.8 }),
    iron: new MeshStandardMaterial({ color: PALETTE.wheelIron, roughness: 0.7 }),
    mark: new MeshStandardMaterial({ color: PALETTE.wheelMark, roughness: 0.6 }),
    ...underframeGeometry(COACH_LENGTH),
    ...bogieGeometry(COACH_BOGIE_WHEELBASE),
    floor: new BoxGeometry(INNER_LENGTH, FLOOR_HEIGHT, INNER_WIDTH),
    sideWall: new BoxGeometry(INNER_LENGTH, COACH_WALL_HEIGHT, WALL_THICKNESS),
    endWall: new BoxGeometry(WALL_THICKNESS, COACH_WALL_HEIGHT, INNER_WIDTH),
    roofBox: new BoxGeometry(COACH_LENGTH - 0.02, ROOF_HEIGHT, WAGON_WIDTH - 0.02),
    window: new BoxGeometry(WINDOW_WIDTH, WINDOW_HEIGHT, FITTING_DEPTH),
    doorBox: new BoxGeometry(DOOR_WIDTH, DOOR_HEIGHT, FITTING_DEPTH),
  };
  // What a prize colour repaints (`trainPaint.ts`).
  parts.body.name = WAGON_PAINT;
  for (let i = 1; i <= count; i += 1) group.add(buildCoach(i, parts));
  return group;
}
