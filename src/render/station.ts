import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  Quaternion,
  Shape,
  Vector3,
} from 'three';
import { PLATFORM_EDGE_OFFSET } from '../track/constants';
import { platformFootprint } from '../track/geometry';
import { stopMark } from '../drive/stopScore';
import { runAlong, walkMainRoute } from '../track/mainRoute';
import { besidePath, buildRunPath, type SidePlacement } from '../track/path';
import { routeStart } from '../track/route';
import { stationRun, stationsOf } from '../track/stations';
import type { Layout } from '../track/types';
import { markGlow } from './daylight';
import { layoutText } from './glyphs';
import { stuff } from './look/stuff';
import { PALETTE } from './palette';

// Model dimensions of a station, in its local frame: +x runs along the track,
// +z points away from it, the origin is the platform's centre on the grass.
// Where the platform sits beside the track comes from `src/track/geometry.ts`.
export const PLATFORM_DEPTH = 1.1;
export const PLATFORM_TOP = 0.12;
const EDGE_STRIP_WIDTH = 0.04;
const EDGE_STRIP_HEIGHT = 0.005;
const BUILDING_LENGTH = 1.8;
export const BUILDING_DEPTH = 0.5;
const WALL_HEIGHT = 0.35;
const ROOF_HEIGHT = 0.18;
const ROOF_OVERHANG = 0.02;
const DOOR = { width: 0.12, height: 0.2, depth: 0.02 };
export const CANOPY = { length: 3.0, depth: 0.4, thickness: 0.03, height: 0.42, postRadius: 0.015, postInset: 0.05 };
/** The canopy's track-side edge, measured from the platform's near edge. */
export const CANOPY_NEAR = 0.13;
export const SIGN = { width: 0.5, height: 0.16, thickness: 0.02, raise: 0.3, legRadius: 0.01, fromEnd: 1.5, across: 0.5 };
/** The lettering on the sign: the margin kept clear round the word, and how far each dot stands proud of the face. */
export const LETTER = { margin: 0.02, depth: 0.004 };
export const BENCH = { length: 0.3, height: 0.08, depth: 0.1, across: 0.4, spacing: 0.9 };
/** The stop board beside each of a station's two marks; `across` is how far past the platform's near edge it stands. */
export const STOP_BOARD = { width: 0.12, height: 0.08, thickness: 0.012, raise: 0.22, postRadius: 0.008, across: 0.12 };
const WINDOW = { width: 0.12, height: 0.1, depth: 0.01 };
/** The goods yard's crane: a mast with a jib running along the platform, a cable and a hook. */
export const CRANE = { mastRadius: 0.02, mastHeight: 0.5, jibLength: 0.45, jibThickness: 0.025, cableRadius: 0.004, hookDrop: 0.16, hookSize: 0.03, fromEnd: 0.9, across: 0.3 };
/** The goods yard's stacks: `at` are their x positions, `across` how far past the near edge they stand. */
export const GOODS = { crate: 0.09, sackLength: 0.1, sackHeight: 0.045, sackWidth: 0.06, across: 0.3, at: [-0.75, 0, 1.1] as const };
/** The small light under each lamp head: lit only at dusk and after, short reach, no shadow (a shadow-casting point light is six extra render passes). */
export const LAMP_LIGHT = { intensity: 0.6, distance: 1.5, decay: 2 } as const;
export const LAMP = { radius: 0.012, height: 0.4, head: 0.06, headHeight: 0.04, fromEnd: 0.6, across: 0.4 };

/** The three bench centres in the station's local frame; the benches and the people on them share this. */
export function benchPositions(nearEdge: number): { x: number; z: number }[] {
  return [-1, 0, 1].map((k) => ({ x: k * BENCH.spacing, z: nearEdge + BENCH.across }));
}

/** Which stations are goods yards (by id): no canopy, no benches, a crane and stacked goods. */
export interface StationOptions {
  yardIds?: readonly string[];
}

interface Materials {
  stone: MeshStandardMaterial;
  edge: MeshStandardMaterial;
  wall: MeshStandardMaterial;
  roof: MeshStandardMaterial;
  canopy: MeshStandardMaterial;
  sign: MeshStandardMaterial;
  letters: MeshStandardMaterial;
  bench: MeshStandardMaterial;
  crate: MeshStandardMaterial;
  sack: MeshStandardMaterial;
  stopBoard: MeshStandardMaterial;
  lamp: MeshStandardMaterial;
  lampHead: MeshStandardMaterial;
  window: MeshStandardMaterial;
}

function shadowed(mesh: Mesh): Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function part(name: string, geometry: BoxGeometry | CylinderGeometry | ExtrudeGeometry, material: MeshStandardMaterial): Mesh {
  const mesh = shadowed(new Mesh(geometry, material));
  mesh.name = name;
  return mesh;
}

function group(name: string, ...children: (Mesh | Group | PointLight)[]): Group {
  const holder = new Group();
  holder.name = name;
  holder.add(...children);
  return holder;
}

/** A vertical post standing on the platform, its foot at `PLATFORM_TOP`. */
function post(name: string, radius: number, height: number, x: number, z: number, material: MeshStandardMaterial): Mesh {
  const mesh = part(name, new CylinderGeometry(radius, radius, height, 8), material);
  mesh.position.set(x, PLATFORM_TOP + height / 2, z);
  return mesh;
}

function buildBuilding(farEdge: number, materials: Materials): Group {
  const z = farEdge - BUILDING_DEPTH / 2;
  const walls = part('walls', new BoxGeometry(BUILDING_LENGTH, WALL_HEIGHT, BUILDING_DEPTH), materials.wall);
  walls.position.set(0, PLATFORM_TOP + WALL_HEIGHT / 2, z);

  // A triangular prism, as the scenery buildings are: the gable across the depth, run along the length.
  const gable = new Shape();
  gable.moveTo(-BUILDING_DEPTH / 2 - ROOF_OVERHANG, 0);
  gable.lineTo(BUILDING_DEPTH / 2 + ROOF_OVERHANG, 0);
  gable.lineTo(0, ROOF_HEIGHT);
  gable.closePath();
  const roofLength = BUILDING_LENGTH + 2 * ROOF_OVERHANG;
  const roofGeometry = new ExtrudeGeometry(gable, { depth: roofLength, bevelEnabled: false });
  roofGeometry.translate(0, 0, -roofLength / 2);
  roofGeometry.rotateY(Math.PI / 2);
  const roof = part('roof', roofGeometry, materials.roof);
  roof.position.set(0, PLATFORM_TOP + WALL_HEIGHT, z);

  // The street door, on the face away from the track.
  const door = new Mesh(new BoxGeometry(DOOR.width, DOOR.height, DOOR.depth), materials.roof);
  door.name = 'door';
  shadowed(door);
  door.position.set(0, PLATFORM_TOP + DOOR.height / 2, farEdge + DOOR.depth / 2);

  // Two windows on the street face, either side of the door; dark by day, lit at dusk.
  const windows = [-1, 1].map((side, i) => {
    const window = part('window-' + (i + 1), new BoxGeometry(WINDOW.width, WINDOW.height, WINDOW.depth), materials.window);
    window.position.set((side * BUILDING_LENGTH) / 4, PLATFORM_TOP + WALL_HEIGHT / 2, farEdge + WINDOW.depth / 2);
    markGlow(window, { day: 0, dusk: 1 });
    return window;
  });

  const building = new Group();
  building.name = 'building';
  building.add(walls, roof, door, ...windows);
  return building;
}

function buildCanopy(nearEdge: number, materials: Materials): Group {
  const near = nearEdge + CANOPY_NEAR;
  const z = near + CANOPY.depth / 2;
  const roof = part('canopy-roof', new BoxGeometry(CANOPY.length, CANOPY.thickness, CANOPY.depth), materials.canopy);
  roof.position.set(0, PLATFORM_TOP + CANOPY.height + CANOPY.thickness / 2, z);
  const dx = CANOPY.length / 2 - CANOPY.postInset;
  const dz = CANOPY.depth / 2 - CANOPY.postInset;
  const posts = [
    [-dx, -dz],
    [dx, -dz],
    [dx, dz],
    [-dx, dz],
  ].map(([x = 0, offset = 0], i) => post(`post-${i + 1}`, CANOPY.postRadius, CANOPY.height, x, z + offset, materials.lamp));
  const canopy = new Group();
  canopy.name = 'canopy';
  canopy.add(roof, ...posts);
  return canopy;
}

function buildSign(name: string, length: number, nearEdge: number, materials: Materials): Group {
  const x = length / 2 - SIGN.fromEnd;
  const z = nearEdge + SIGN.across;
  const board = part('board', new BoxGeometry(SIGN.width, SIGN.height, SIGN.thickness), materials.sign);
  board.position.set(x, PLATFORM_TOP + SIGN.raise, z);
  const legHeight = SIGN.raise - SIGN.height / 2;
  const legs = [-1, 1].map((s, i) =>
    post(`leg-${i + 1}`, SIGN.legRadius, legHeight, x + s * (SIGN.width / 2 - 0.04), z, materials.lamp),
  );
  const sign = new Group();
  sign.name = 'sign';
  sign.add(board, ...legs);
  const text = layoutText(name, { width: SIGN.width, height: SIGN.height, margin: LETTER.margin });
  if (text.cells.length > 0) {
    // The track face looks towards +z with -x on its right, so its text advances along -x; the street face is the mirror.
    const faces = [
      ['letters-track', -1],
      ['letters-street', 1],
    ] as const;
    const geometry = new BoxGeometry(1, 1, 1);
    const identity = new Quaternion();
    for (const [faceName, f] of faces) {
      const dots = new InstancedMesh(geometry, materials.letters, text.cells.length);
      dots.name = faceName;
      const matrix = new Matrix4();
      text.cells.forEach((cell, i) => {
        const at = new Vector3(x + f * cell.x, board.position.y + cell.y, z + f * (SIGN.thickness / 2 + LETTER.depth / 2));
        dots.setMatrixAt(i, matrix.compose(at, identity, new Vector3(text.cell, text.cell, LETTER.depth)));
      });
      dots.instanceMatrix.needsUpdate = true;
      dots.computeBoundingBox();
      dots.computeBoundingSphere();
      shadowed(dots);
      sign.add(dots);
    }
  }
  return sign;
}

/** A small board on a post, in board space, its face square to the direction of travel. */
function buildStopBoard(name: string, at: SidePlacement, materials: Materials): Group {
  const stem = post('post', STOP_BOARD.postRadius, STOP_BOARD.raise - STOP_BOARD.height / 2, 0, 0, materials.lamp);
  const board = part('board', new BoxGeometry(STOP_BOARD.thickness, STOP_BOARD.height, STOP_BOARD.width), materials.stopBoard);
  board.position.set(0, PLATFORM_TOP + STOP_BOARD.raise, 0);
  const holder = group(name, stem, board);
  holder.position.set(at.x, 0, at.z);
  holder.rotation.y = at.heading;
  return holder;
}

function buildCrane(x: number, nearEdge: number, materials: Materials): Group {
  const z = nearEdge + CRANE.across;
  const mast = post('mast', CRANE.mastRadius, CRANE.mastHeight, x, z, materials.lamp);
  const jibY = PLATFORM_TOP + CRANE.mastHeight - CRANE.jibThickness / 2;
  const jib = part('jib', new BoxGeometry(CRANE.jibLength, CRANE.jibThickness, CRANE.jibThickness), materials.lamp);
  jib.position.set(x + CRANE.jibLength / 2, jibY, z);
  const tipX = x + CRANE.jibLength;
  const cableTop = jibY - CRANE.jibThickness / 2;
  const cable = part('cable', new CylinderGeometry(CRANE.cableRadius, CRANE.cableRadius, CRANE.hookDrop, 6), materials.lamp);
  cable.position.set(tipX, cableTop - CRANE.hookDrop / 2, z);
  const hook = part('hook', new BoxGeometry(CRANE.hookSize, CRANE.hookSize, CRANE.hookSize), materials.lamp);
  hook.position.set(tipX, cableTop - CRANE.hookDrop - CRANE.hookSize / 2, z);
  return group('crane', mast, jib, cable, hook);
}

/** A stack of three crates or three sacks, its centre at (x, z) on the platform. */
function buildGoods(name: string, x: number, z: number, kind: 'crates' | 'sacks', materials: Materials): Group {
  const parts: Mesh[] = [];
  if (kind === 'crates') {
    const c = GOODS.crate;
    for (const [i, dx] of [-c / 2, c / 2].entries()) {
      const crate = part(`crate-${i + 1}`, new BoxGeometry(c, c, c), materials.crate);
      crate.position.set(x + dx, PLATFORM_TOP + c / 2, z);
      parts.push(crate);
    }
    const top = part('crate-3', new BoxGeometry(c, c, c), materials.crate);
    top.position.set(x, PLATFORM_TOP + c + c / 2, z);
    parts.push(top);
  } else {
    const { sackLength: l, sackHeight: h, sackWidth: w } = GOODS;
    for (const [i, dx] of [-l / 2, l / 2].entries()) {
      const sack = part(`sack-${i + 1}`, new BoxGeometry(l, h, w), materials.sack);
      sack.position.set(x + dx, PLATFORM_TOP + h / 2, z);
      parts.push(sack);
    }
    const top = part('sack-3', new BoxGeometry(w, h, l), materials.sack);
    top.position.set(x, PLATFORM_TOP + h + h / 2, z);
    parts.push(top);
  }
  return group(name, ...parts);
}

function buildLamp(name: string, x: number, z: number, materials: Materials): Group {
  const stem = post('post', LAMP.radius, LAMP.height, x, z, materials.lamp);
  const head = part('head', new BoxGeometry(LAMP.head, LAMP.headHeight, LAMP.head), materials.lampHead);
  markGlow(head, { day: 0, dusk: 1 });
  head.position.set(x, PLATFORM_TOP + LAMP.height + LAMP.headHeight / 2, z);
  const light = new PointLight(PALETTE.lampGlow, 0, LAMP_LIGHT.distance, LAMP_LIGHT.decay);
  light.name = 'light';
  light.castShadow = false;
  light.position.set(x, PLATFORM_TOP + LAMP.height, z);
  markGlow(light, { day: 0, dusk: LAMP_LIGHT.intensity });
  return group(name, stem, head, light);
}

/** One group, `'stations'`, with a child per station that stands beside one straight run, named by id. */
export function buildStations(layout: Layout, options: StationOptions = {}): Group {
  const stations = new Group();
  stations.name = 'stations';
  const materials: Materials = {
    stone: stuff('concrete', PALETTE.platformStone, { roughness: 1 }),
    edge: new MeshStandardMaterial({ color: PALETTE.platformEdge, roughness: 0.9 }),
    wall: stuff('brick', PALETTE.stationWall, { roughness: 0.9 }),
    roof: new MeshStandardMaterial({ color: PALETTE.stationRoof, roughness: 0.8 }),
    canopy: new MeshStandardMaterial({ color: PALETTE.canopy, roughness: 0.7 }),
    sign: new MeshStandardMaterial({ color: PALETTE.signBoard, roughness: 0.8 }),
    letters: new MeshStandardMaterial({ color: PALETTE.signLetter, roughness: 0.9 }),
    bench: new MeshStandardMaterial({ color: PALETTE.bench, roughness: 0.9 }),
    crate: new MeshStandardMaterial({ color: PALETTE.crate, roughness: 0.9 }),
    sack: new MeshStandardMaterial({ color: PALETTE.sack, roughness: 0.9 }),
    stopBoard: new MeshStandardMaterial({ color: PALETTE.stopBoard, roughness: 0.8 }),
    lamp: new MeshStandardMaterial({ color: PALETTE.lampPost, roughness: 0.6, metalness: 0.3 }),
    lampHead: new MeshStandardMaterial({ color: PALETTE.lampGlass, emissive: PALETTE.stationLampGlow, emissiveIntensity: 0, roughness: 0.4 }),
    window: new MeshStandardMaterial({ color: PALETTE.windowGlass, emissive: PALETTE.windowGlow, emissiveIntensity: 0, roughness: 0.3 }),
  };

  // The boards stand at the platform's two ends as the train comes to them: in the order of the main route walked from the train's start, plain run order when there is none.
  const start = routeStart(layout);
  const main = start ? walkMainRoute(layout, start) : null;
  for (const station of stationsOf(layout)) {
    const run = stationRun(layout, station);
    if (!run) continue;
    const footprint = platformFootprint(run, station.side, PLATFORM_EDGE_OFFSET, PLATFORM_EDGE_OFFSET + PLATFORM_DEPTH);
    const { length, width } = footprint;
    const nearEdge = -width / 2;
    const farEdge = width / 2;

    const platform = new Mesh(new BoxGeometry(length, PLATFORM_TOP, width), materials.stone);
    platform.name = 'platform';
    shadowed(platform);
    platform.position.y = PLATFORM_TOP / 2;
    const edge = part('platform-edge', new BoxGeometry(length, EDGE_STRIP_HEIGHT, EDGE_STRIP_WIDTH), materials.edge);
    edge.position.set(0, PLATFORM_TOP + EDGE_STRIP_HEIGHT / 2, nearEdge + EDGE_STRIP_WIDTH / 2);

    const benches = benchPositions(nearEdge).map((spot, i) => {
      const bench = part(`bench-${i + 1}`, new BoxGeometry(BENCH.length, BENCH.height, BENCH.depth), materials.bench);
      bench.position.set(spot.x, PLATFORM_TOP + BENCH.height / 2, spot.z);
      return bench;
    });
    const lampX = length / 2 - LAMP.fromEnd;
    const lamps = [-lampX, lampX].map((x, i) => buildLamp(`lamp-${i + 1}`, x, nearEdge + LAMP.across, materials));

    const isYard = (options.yardIds ?? []).includes(station.id);
    const goodsZ = nearEdge + GOODS.across;
    const holder = isYard
      ? group(
          station.id,
          platform,
          edge,
          buildBuilding(farEdge, materials),
          buildSign(station.name, length, nearEdge, materials),
          buildCrane(-length / 2 + CRANE.fromEnd, nearEdge, materials),
          buildGoods('goods-1', GOODS.at[0], goodsZ, 'crates', materials),
          buildGoods('goods-2', GOODS.at[1], goodsZ, 'sacks', materials),
          buildGoods('goods-3', GOODS.at[2], goodsZ, 'crates', materials),
          ...lamps,
        )
      : group(
          station.id,
          platform,
          edge,
          buildBuilding(farEdge, materials),
          buildCanopy(nearEdge, materials),
          buildSign(station.name, length, nearEdge, materials),
          ...benches,
          ...lamps,
        );
    holder.position.set(footprint.centre.x, 0, footprint.centre.z);
    holder.rotation.y = footprint.angle;
    // The boards are placed in board space from the judge's mark; `attach` keeps that spot.
    const ids = main ? runAlong(main, layout, run.map((p) => p.id))?.pieceIds : undefined;
    const forward = ids ? ids.flatMap((id) => run.filter((p) => p.id === id)) : run;
    // A one-piece platform has no second piece to say which way it runs: the main route's entry edge does.
    const path = buildRunPath(forward, main?.entries.get(forward[0]?.id ?? ''));
    if (path) {
      const span = { start: 0, end: path.length, length: path.length };
      for (const [direction, boardName] of [
        ['forward', 'stop-board-forward'],
        ['reverse', 'stop-board-reverse'],
      ] as const) {
        const at = besidePath(path, stopMark(span, direction), station.side, PLATFORM_EDGE_OFFSET + STOP_BOARD.across);
        holder.attach(buildStopBoard(boardName, at, materials));
      }
    }
    stations.add(holder);
  }
  return stations;
}
