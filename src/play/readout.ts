/**
 * The development-only read-out behind `pnpm play`: what is on the table and where each square sits
 * on screen. It exists only in a build made with Vite mode `play`, it copies and never changes
 * anything, and the one-action play session never shows it.
 */
import { Box3, type Camera, Mesh, type Object3D, Raycaster, Vector3 } from 'three';
import { cellCenter } from '../track/geometry';
import { stationsOf } from '../track/stations';
import type { TownPlan } from '../track/town';
import type { Layout } from '../track/types';

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ScreenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TrainNow {
  /** True when the train has somewhere on the track to stand. */
  placed: boolean;
  distance: number;
  speed: number;
  direction: string;
  /** Squares moved since the app started. */
  travelled: number;
  /** Standing where the rails end. */
  atEnd: boolean;
  /** What is coupled behind the engine: goods wagons (`freight`) or coaches (`passenger`), and how many. */
  kind: string;
  vehicles: number;
}

/** The wish on the card: which stations, what is carried, and whether it is aboard. */
interface WishNow {
  kind: string;
  from: string;
  to: string;
  load: string;
  aboard: boolean;
  phase: string;
  text: string;
}

interface AskNow {
  kind: string;
  phase: string;
  line: string;
  stopNow: boolean;
}

/** The daily visitor: who is waiting, where the one on the card wants to go, and what the card says. */
interface VisitorNow {
  due: string | null;
  to: string | null;
  riding: string | null;
  standing: string | null;
  card: string;
}

/** The dashes on the track: the front of the engine, the platform's ends and how many are gold. */
interface StopNow {
  nose: number;
  start: number;
  end: number;
  dashes: number;
  gold: number;
}

/** A place to take a colour from and the place beside it to compare with, in client pixels. */
export interface ColourPair {
  thing: { x: number; y: number };
  beside: { x: number; y: number };
}

/** The look drawn and the places the colour check reads the picture at. Hidden things have no places. */
export interface LookNow {
  rung: string;
  /** Each straight piece of track, and the grass beside it. */
  track: ColourPair[];
  /** The engine's body, and the grass beside it. */
  engine: ColourPair[];
  /** The flag's cloth, and what is behind it. */
  flag: ColourPair[];
  /** Each gold stopping mark, and what it lies on. */
  gold: ColourPair[];
}

export interface PlaySnapshot {
  look: LookNow;
  editing: boolean;
  tool: string;
  layer: string;
  board: { cols: number; rows: number };
  pieces: { id: string; kind: string; col: number; row: number }[];
  stations: { id: string; name: string; pieceIds: string[] }[];
  /** `screenBox` is the box round the engine and the visible wagons, `null` while they are put away. */
  train: TrainNow & { screenBox: ScreenBox | null };
  /** Each station's platform, building and canopy as one box on screen. */
  stationBoxes: { id: string; box: ScreenBox }[];
  /** The ids of the stations seen through because they stand in front of the train. */
  fadedStations: string[];
  /** The ids of the stations whose "join me" bubble is shown. */
  bubbles: string[];
  /** The thing asked while driving, `null` while building. `stopNow` is the STOP-now mark. */
  ask: AskNow | null;
  /** `null` while building, and when the card only says what to build. */
  wish: WishNow | null;
  /** The box round the flag, `null` while it is put away. */
  flag: ScreenBox | null;
  visitor: VisitorNow;
  /** The stars kept so far. */
  stars: number;
  /** The idea stickers earned. */
  stickers: string[];
  /** One entry per station's town: its deliveries, the steps standing and the squares they take. */
  towns: {
    stationId: string;
    count: number;
    drawn: number;
    waiting: boolean;
    squares: { col: number; row: number; kind: string; x: number; y: number }[];
  }[];
  /** Where the cheer is, `null` when none plays. */
  cheer: string | null;
  /** `null` while no dashes are shown; `goldBox` is the box round the gold ones. */
  stop: (StopNow & { goldBox: ScreenBox | null }) | null;
  /** One entry per square: its centre in client pixels, and whether something other than the canvas is there. */
  squares: { col: number; row: number; x: number; y: number; covered: boolean }[];
}

export interface PlaySource {
  rung?: string;
  editing: boolean;
  tool: string;
  layer: string;
  layout: Layout;
  camera: Camera;
  worldOffset: { x: number; z: number };
  rect: Rect;
  coveredAt: (x: number, y: number) => boolean;
  train: TrainNow;
  bubbles: readonly string[];
  ask: AskNow | null;
  wish: WishNow | null;
  flag: Object3D | null;
  stationGroup: Object3D | null;
  /** What lies under or behind it is not in sight, so no colour is read there. */
  hill?: Object3D | null;
  fadedStations: readonly string[];
  visitor: VisitorNow;
  engine: Object3D | null;
  consist: Object3D | null;
  stars: number;
  stickers?: readonly unknown[];
  towns: readonly TownPlan[];
  cheer: string | null;
  stop: (StopNow & { goldTiles: readonly Object3D[] }) | null;
}

function toClient(point: Vector3, camera: Camera, rect: Rect): { x: number; y: number; behind: boolean } {
  const behind = point.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0;
  const projected = point.clone().project(camera);
  return { x: rect.left + ((projected.x + 1) / 2) * rect.width, y: rect.top + ((1 - projected.y) / 2) * rect.height, behind };
}

function squareCentre(worldOffset: { x: number; z: number }, col: number, row: number): Vector3 {
  const centre = cellCenter(col, row);
  return new Vector3(centre.x + worldOffset.x, 0, centre.z + worldOffset.z);
}

/** Where the middle of a square, on the grass, is drawn on screen, in client pixels. */
export function squareOnScreen(
  camera: Camera,
  _board: Layout['board'],
  worldOffset: { x: number; z: number },
  rect: Rect,
  col: number,
  row: number,
): { x: number; y: number } {
  camera.updateMatrixWorld();
  const { x, y } = toClient(squareCentre(worldOffset, col, row), camera, rect);
  return { x, y };
}

function shown(node: Object3D): boolean {
  for (let at: Object3D | null = node; at; at = at.parent) if (!at.visible) return false;
  return true;
}

/** A drawn, opaque part of a vehicle: not a lamp's see-through beam, which reaches far ahead of the engine. */
function solid(node: Object3D): node is Mesh {
  return node instanceof Mesh && shown(node) && ![node.material].flat().every((material) => material.transparent);
}

const isMesh = (node: Object3D): node is Mesh => node instanceof Mesh && shown(node);

function screenBoxOf(objects: readonly Object3D[], camera: Camera, rect: Rect, counts: (node: Object3D) => boolean = solid): ScreenBox | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const object of objects) {
    if (!shown(object)) continue;
    object.updateWorldMatrix(true, true);
    const box = new Box3();
    object.traverse((node) => {
      if (counts(node)) box.expandByObject(node);
    });
    if (box.isEmpty()) continue;
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const at = toClient(new Vector3(x, y, z), camera, rect);
          if (at.behind) continue;
          xs.push(at.x);
          ys.push(at.y);
        }
  }
  if (xs.length === 0) return null;
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

/** The parts of a station that may not be covered; one seen through still counts. */
function stationBoxes(group: Object3D | null, camera: Camera, rect: Rect): PlaySnapshot['stationBoxes'] {
  return (group?.children ?? []).flatMap((station) => {
    const parts = station.children.filter((part) => ['platform', 'building', 'canopy'].includes(part.name));
    const boxes = parts.map((part) => screenBoxOf([part], camera, rect, isMesh)).filter((box) => box !== null);
    if (boxes.length === 0) return [];
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    const box = { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
    return [{ id: station.name, box }];
  });
}

/** How far from the middle of the track the grass beside it is read. */
const BESIDE_TRACK = 0.4;
const BESIDE_ENGINE = 0.55;
/** Along the track from a gold mark's middle to the gap after it. */
const GOLD_BEHIND = 0.2;

/** Whether the hill stands between the camera and a place. */
function behindHill(hill: Object3D | null | undefined, camera: Camera, place: Vector3): boolean {
  if (!hill) return false;
  hill.updateWorldMatrix(true, true);
  const from = new Vector3().setFromMatrixPosition(camera.matrixWorld);
  const far = from.distanceTo(place);
  const ray = new Raycaster(from, place.clone().sub(from).normalize(), 0, Math.max(0, far - 0.02));
  return ray.intersectObject(hill, true).some((hit) => solid(hit.object));
}

function colourPlaces(source: PlaySource, camera: Camera, rect: Rect): LookNow {
  const { layout, worldOffset, engine, flag } = source;
  const pairs = (list: [Vector3, Vector3][]): ColourPair[] =>
    list.flatMap(([thing, beside]) => {
      const a = toClient(thing, camera, rect);
      const b = toClient(beside, camera, rect);
      const seen = (at: { x: number; y: number; behind: boolean }, place: Vector3): boolean =>
        !at.behind && !source.coveredAt(at.x, at.y) && !behindHill(source.hill, camera, place);
      return seen(a, thing) && seen(b, beside) ? [{ thing: { x: a.x, y: a.y }, beside: { x: b.x, y: b.y } }] : [];
    });
  const track = layout.pieces
    .filter((piece) => piece.kind === 'straight')
    .map((piece): [Vector3, Vector3] => {
      const centre = squareCentre(worldOffset, piece.col, piece.row);
      const across = piece.rotation % 2 === 0 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
      return [centre.clone().setY(0.06), centre.clone().addScaledVector(across, BESIDE_TRACK)];
    });
  const engines: [Vector3, Vector3][] = [];
  if (engine && shown(engine) && !source.editing) {
    engine.updateWorldMatrix(true, true);
    const box = new Box3();
    engine.traverse((node) => {
      if (solid(node)) box.expandByObject(node);
    });
    // Both sides of the engine: the one a house or a platform hides drops out of the middle.
    if (!box.isEmpty()) {
      const at = new Vector3().setFromMatrixPosition(engine.matrixWorld);
      for (const side of [BESIDE_ENGINE, -BESIDE_ENGINE]) {
        const beside = engine.localToWorld(new Vector3(0, 0, side)).setY(0);
        engines.push([box.getCenter(new Vector3()).setY(at.y + 0.2), beside]);
      }
    }
  }
  const flags: [Vector3, Vector3][] = [];
  const cloth = flag && !source.editing && shown(flag) ? flag.getObjectByName('pennant') : null;
  if (cloth) {
    cloth.updateWorldMatrix(true, false);
    const thing = cloth.localToWorld(new Vector3(-0.2, -0.22, 0));
    const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    flags.push([thing, thing.clone().addScaledVector(up, 0.55)]);
  }
  const gold = (source.stop && !source.editing ? source.stop.goldTiles : []).map((tile): [Vector3, Vector3] => {
    tile.updateWorldMatrix(true, false);
    // Behind a mark is the bed in the gap along the track, before the next one.
    return [tile.localToWorld(new Vector3(0, 0.006, 0)), tile.localToWorld(new Vector3(GOLD_BEHIND, 0, 0))];
  });
  return { rung: source.rung ?? 'plain', track: source.editing ? [] : pairs(track), engine: pairs(engines), flag: pairs(flags), gold: pairs(gold) };
}

/** A fresh copy of the state: nothing in it is shared with the game. */
export function playSnapshot(source: PlaySource): PlaySnapshot {
  const { camera, rect, layout, worldOffset } = source;
  camera.updateMatrixWorld();
  const squares: PlaySnapshot['squares'] = [];
  for (let row = 0; row < layout.board.rows; row++) {
    for (let col = 0; col < layout.board.cols; col++) {
      const at = toClient(squareCentre(worldOffset, col, row), camera, rect);
      squares.push({ col, row, x: at.x, y: at.y, covered: at.behind || source.coveredAt(at.x, at.y) });
    }
  }
  const vehicles = source.engine ? [source.engine, ...(source.consist?.children ?? [])] : [];
  return {
    look: colourPlaces(source, camera, rect),
    editing: source.editing,
    tool: source.tool,
    layer: source.layer,
    board: { cols: layout.board.cols, rows: layout.board.rows },
    pieces: layout.pieces.map(({ id, kind, col, row }) => ({ id, kind, col, row })),
    stations: stationsOf(layout).map(({ id, name, pieceIds }) => ({ id, name, pieceIds: [...pieceIds] })),
    train: { ...source.train, screenBox: source.editing ? null : screenBoxOf(vehicles, camera, rect) },
    squares,
    stationBoxes: stationBoxes(source.stationGroup, camera, rect),
    fadedStations: [...source.fadedStations],
    bubbles: [...source.bubbles],
    ask: source.ask ? { ...source.ask } : null,
    wish: source.wish ? { ...source.wish } : null,
    visitor: { ...source.visitor },
    stars: source.stars,
    stickers: (source.stickers ?? []).filter((code): code is string => typeof code === 'string'),
    towns: source.towns.map(({ stationId, count, drawn, waiting, items }) => ({
      stationId,
      count,
      drawn,
      waiting,
      squares: items
        .filter((item) => item.kind === 'house' || item.kind === 'windmill' || item.kind === 'tree')
        .filter((item, i, all) => all.findIndex((other) => other.col === item.col && other.row === item.row) === i)
        .map(({ col, row, kind }) => {
          const at = toClient(squareCentre(worldOffset, col, row), camera, rect);
          return { col, row, kind, x: at.x, y: at.y };
        }),
    })),
    cheer: source.cheer,
    stop: source.stop
      ? {
          nose: source.stop.nose,
          start: source.stop.start,
          end: source.stop.end,
          dashes: source.stop.dashes,
          gold: source.stop.gold,
          goldBox: screenBoxOf(source.stop.goldTiles, camera, rect),
        }
      : null,
    flag: source.flag && !source.editing ? screenBoxOf([source.flag], camera, rect) : null,
  };
}

export function installReadout(read: () => PlaySnapshot): void {
  (window as unknown as { __modelTrainsPlay: { read: () => PlaySnapshot } }).__modelTrainsPlay = { read };
}
