/**
 * The people at a station, as pure arithmetic: who stands where on the
 * platform, who sits on which bench and which walkers pace which line on the
 * forecourt, plus the walkers' and the standing figures' motion. Positions are
 * in the station's local frame (+x along the track, +z away from it). Every
 * variation is a hash of an id, never a random source, so a reload puts the
 * same figures in the same places. Renderer-free.
 */
import { CELL_SIZE, ROAD_WIDTH, SIDEWALK_WIDTH } from './constants';
import { hashUnit } from './hash';

export type PersonRole = 'standing' | 'sitting' | 'walking';

/** A spot to keep clear of: a circle in the station's local frame. */
export interface Obstacle {
  x: number;
  z: number;
  radius: number;
}

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** A walker's line: out from `from` to `to` and back, pausing at each end. */
export interface WalkRoute {
  from: { x: number; z: number };
  to: { x: number; z: number };
  speed: number;
  pause: number;
  /** A fraction of the full period the walker is already through at time 0. */
  phase: number;
}

export interface PersonPlacement {
  id: string;
  role: PersonRole;
  /** The rest pose; for a walker, `route.from`. */
  x: number;
  z: number;
  /** The figure's rotation about +y at rest, the same convention for every role (figures face local +z at 0). */
  yaw: number;
  /** An index into the renderer's coat list, `0 .. COAT_COUNT - 1`. */
  coat: number;
  /** An index into the renderer's trousers list, `0 .. 1`. */
  trousers: number;
  idlePhase: number;
  route?: WalkRoute;
}

export interface StationFurniture {
  length: number;
  nearEdge: number;
  farEdge: number;
  benches: { x: number; z: number; length: number; depth: number }[];
  obstacles: Obstacle[];
  /** Where walkers may pace; `undefined` when the forecourt is not clear. */
  forecourt: Rect | undefined;
}

/** How far a walker keeps in from the edges of the pavement strip. */
const PAVEMENT_INSET = 0.02;

/**
 * Where walkers may pace when a street with sidewalks runs along the
 * forecourt: only the station-side pavement strip, never the roadway. The
 * street runs down the middle of the forecourt row, two rows from the track's
 * own row (the platform is between), so its centreline is `CELL_SIZE * 2` from the track's own
 * centreline. In the station's local frame the platform's far edge is at
 * `farEdge` and lies `trackToFarEdge` from the track's centreline.
 */
export function pavementForecourt(length: number, farEdge: number, trackToFarEdge: number): Rect {
  const street = farEdge + CELL_SIZE * 2 - trackToFarEdge;
  return {
    minX: -length / 2 + 0.2,
    maxX: length / 2 - 0.2,
    minZ: street - ROAD_WIDTH / 2 - SIDEWALK_WIDTH + PAVEMENT_INSET,
    maxZ: street - ROAD_WIDTH / 2 - PAVEMENT_INSET,
  };
}

export const STANDING_COUNT = 6;
export const SITTING_COUNT = 4;
export const WALKING_COUNT = 5;
export const SEATS_PER_BENCH = 2;
/** Shoulder width plus a gap. */
export const PERSON_SPACING = 0.09;
/** Offsets from the near edge: toes never over the edge strip, and clear of the bench fronts. */
export const STANDING_BAND = { near: 0.1, far: 0.3 };
export const END_MARGIN = 0.15;
export const WALK_SPEED = 0.12;
export const WALK_PAUSE = 1.5;
export const IDLE_SWAY = 0.08;
export const IDLE_PERIOD = 6;
export const MAX_TRIES = 40;
export const COAT_COUNT = 5;
/** The shortest line a walker paces. */
export const MIN_WALK = 0.4;
/** Two body widths (a figure is 0.06 wide): the least any two walkers' lines come to each other. */
export const WALK_CLEARANCE = 2 * PERSON_SPACING;

/**
 * A heading (the yaw that turns +x onto the direction of travel, as `walkerPose`
 * returns) as the rotation about +y of a figure that faces local +z.
 */
export function headingToRotation(heading: number): number {
  return heading + Math.PI / 2;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Up to `count` points in `rect`, each at least `spacing` from the others and
 * outside every obstacle. A point with no acceptable candidate in `MAX_TRIES`
 * tries is dropped, never placed on top of someone.
 */
export function scatterClear(
  count: number,
  rect: Rect,
  obstacles: readonly Obstacle[],
  spacing: number,
  idPrefix: string,
): { id: string; x: number; z: number }[] {
  const accepted: { id: string; x: number; z: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const id = `${idPrefix}-${i + 1}`;
    for (let t = 0; t < MAX_TRIES; t += 1) {
      const x = lerp(rect.minX, rect.maxX, hashUnit(id, 10 + 3 * t));
      const z = lerp(rect.minZ, rect.maxZ, hashUnit(id, 11 + 3 * t));
      const crowded = accepted.some((p) => Math.hypot(p.x - x, p.z - z) < spacing);
      const blocked = obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.radius);
      if (crowded || blocked) continue;
      accepted.push({ id, x, z });
      break;
    }
  }
  return accepted;
}

function look(id: string): Pick<PersonPlacement, 'coat' | 'trousers' | 'idlePhase'> {
  return {
    coat: Math.min(COAT_COUNT - 1, Math.floor(hashUnit(id, 40) * COAT_COUNT)),
    trousers: Math.min(1, Math.floor(hashUnit(id, 41) * 2)),
    idlePhase: hashUnit(id, 42) * 2 * Math.PI,
  };
}

function planStanding(stationId: string, f: StationFurniture): PersonPlacement[] {
  const rect: Rect = {
    minX: -f.length / 2 + END_MARGIN,
    maxX: f.length / 2 - END_MARGIN,
    minZ: f.nearEdge + STANDING_BAND.near,
    maxZ: f.nearEdge + STANDING_BAND.far,
  };
  return scatterClear(STANDING_COUNT, rect, f.obstacles, PERSON_SPACING, `${stationId}-waiting`).map((p) => ({
    id: p.id,
    role: 'standing',
    x: p.x,
    z: p.z,
    // Facing the track (-z), give or take 17 degrees.
    yaw: Math.PI + (hashUnit(p.id, 20) - 0.5) * 0.6,
    ...look(p.id),
  }));
}

function planSitting(stationId: string, f: StationFurniture): PersonPlacement[] {
  const seats: { key: number; x: number; z: number }[] = [];
  f.benches.forEach((bench, b) => {
    for (let s = 0; s < SEATS_PER_BENCH; s += 1) {
      seats.push({
        key: hashUnit(`${stationId}-seat-${b}-${s}`, 21),
        x: bench.x + (s - 0.5) * (bench.length / 2),
        z: bench.z,
      });
    }
  });
  seats.sort((a, b) => a.key - b.key);
  return seats.slice(0, SITTING_COUNT).map((seat, k) => {
    const id = `${stationId}-sitting-${k + 1}`;
    return { id, role: 'sitting', x: seat.x, z: seat.z, yaw: Math.PI, ...look(id) };
  });
}

type Point = { x: number; z: number };

function pointToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

const cross = (o: Point, a: Point, b: Point): number => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);

/** The shortest distance between segments `ab` and `cd`; a proper crossing is 0. */
export function segmentDistance(a: Point, b: Point, c: Point, d: Point): number {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(pointToSegment(a, c, d), pointToSegment(b, c, d), pointToSegment(c, a, b), pointToSegment(d, a, b));
}

/**
 * One stretch of `rect` per walker, split along its length (x), `gap` apart and
 * each at least `minWalk` wide. Fewer than `count` when the rect is too short.
 */
export function walkerBays(rect: Rect, count: number, minWalk: number, gap: number): Rect[] {
  const length = rect.maxX - rect.minX;
  const n = Math.min(count, Math.floor((length + gap) / (minWalk + gap)));
  if (n <= 0) return [];
  const w = (length - (n - 1) * gap) / n;
  return Array.from({ length: n }, (_, k) => {
    const minX = rect.minX + k * (w + gap);
    return { minX, maxX: minX + w, minZ: rect.minZ, maxZ: rect.maxZ };
  });
}

function planWalking(stationId: string, f: StationFurniture): PersonPlacement[] {
  const rect = f.forecourt;
  if (!rect) return [];
  const walkers: PersonPlacement[] = [];
  const bays = walkerBays(rect, WALKING_COUNT, MIN_WALK, WALK_CLEARANCE);
  for (const [k, bay] of bays.entries()) {
    const id = `${stationId}-walker-${k + 1}`;
    for (let t = 0; t < MAX_TRIES; t += 1) {
      const salt = (j: number): number => 30 + j + 100 * t;
      const from = { x: lerp(bay.minX, bay.maxX, hashUnit(id, salt(0))), z: lerp(rect.minZ, rect.maxZ, hashUnit(id, salt(1))) };
      const to = { x: lerp(bay.minX, bay.maxX, hashUnit(id, salt(2))), z: lerp(rect.minZ, rect.maxZ, hashUnit(id, salt(3))) };
      if (Math.hypot(to.x - from.x, to.z - from.z) < MIN_WALK) continue;
      if (walkers.some((w) => w.route && segmentDistance(from, to, w.route.from, w.route.to) < WALK_CLEARANCE)) continue;
      const route: WalkRoute = {
        from,
        to,
        speed: WALK_SPEED * (0.8 + 0.4 * hashUnit(id, 34)),
        pause: WALK_PAUSE,
        phase: hashUnit(id, 35),
      };
      walkers.push({
        id,
        role: 'walking',
        x: from.x,
        z: from.z,
        yaw: headingToRotation(Math.atan2(-(to.z - from.z), to.x - from.x)),
        ...look(id),
        route,
      });
      break;
    }
  }
  return walkers;
}

/** Everyone at a station: those waiting, those seated, then the walkers. The same list every time. */
export function planPeople(stationId: string, furniture: StationFurniture): PersonPlacement[] {
  return [...planStanding(stationId, furniture), ...planSitting(stationId, furniture), ...planWalking(stationId, furniture)];
}

/** Where a walker is `seconds` into the page: dwell, walk out, dwell, walk back, round and round. */
export function walkerPose(route: WalkRoute, seconds: number): { x: number; z: number; yaw: number } {
  const dx = route.to.x - route.from.x;
  const dz = route.to.z - route.from.z;
  const len = Math.hypot(dx, dz);
  const travel = len / route.speed;
  const half = route.pause + travel;
  const period = 2 * half;
  const raw = (seconds + route.phase * period) % period;
  const u = raw < 0 ? raw + period : raw;
  const outward = u < half;
  const into = outward ? u : u - half;
  const t = Math.min(1, Math.max(0, (into - route.pause) / travel));
  const progress = outward ? t : 1 - t;
  // The project's heading rule: the yaw that turns +x onto the direction of travel.
  const yaw = outward ? Math.atan2(-dz, dx) : Math.atan2(dz, -dx);
  return { x: route.from.x + dx * progress, z: route.from.z + dz * progress, yaw };
}

/** A standing figure's weight-shift: its base yaw swaying a few degrees. */
export function idleYaw(baseYaw: number, phase: number, seconds: number): number {
  return baseYaw + IDLE_SWAY * Math.sin((2 * Math.PI * seconds) / IDLE_PERIOD + phase);
}

/**
 * The pool of people who may be waiting on the platform: up to `capacity`
 * standing figures spread over the whole platform, clear of the furniture and
 * of `taken` (the people who always stand there). The same list every time;
 * the first `n` of it are the `n` who are waiting.
 */
export function planWaiting(
  stationId: string,
  f: StationFurniture,
  capacity: number,
  taken: readonly { x: number; z: number }[],
): PersonPlacement[] {
  const rect: Rect = {
    minX: -f.length / 2 + END_MARGIN,
    maxX: f.length / 2 - END_MARGIN,
    minZ: f.nearEdge + STANDING_BAND.near,
    maxZ: f.farEdge - STANDING_BAND.near,
  };
  const obstacles: Obstacle[] = [...f.obstacles, ...taken.map((p) => ({ x: p.x, z: p.z, radius: PERSON_SPACING }))];
  return scatterClear(capacity, rect, obstacles, PERSON_SPACING, `${stationId}-queue`).map((p) => ({
    id: p.id,
    role: 'standing',
    x: p.x,
    z: p.z,
    yaw: Math.PI + (hashUnit(p.id, 20) - 0.5) * 0.6,
    ...look(p.id),
  }));
}
