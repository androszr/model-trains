/**
 * The ride view widened until no station, flag or train lies under a panel, pure maths. It starts from
 * `rideView` (train and flag in the free band), pulls into the picture each station that would end up
 * under a panel, and steps back further when a corner panel still covers something. A station wholly
 * off the picture is not covered. The caller keeps `held` and writes the result into the camera.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import { OPENING_DISTANCE } from './openingView';
import { type RideView, rideView, type RideViewInput, type SafeArea, type ViewPoint } from './rideView';

export interface StationPoints {
  readonly id: string;
  /** The corners of the box the station stands in. */
  readonly points: readonly ViewPoint[];
}

export interface KeepClearInput extends RideViewInput {
  readonly stations: readonly StationPoints[];
  /** What covers the picture, in normalised device coordinates, `y` up. */
  readonly panels: readonly SafeArea[];
  /** Stations already pulled into view; they stay until the caller empties the set. */
  readonly held: ReadonlySet<string>;
  /**
   * The free band without the breathing room round it, used once a station is held: two stations and the
   * panels leave little height, and the room would push the view further out than covering needs.
   */
  readonly heldSafe?: SafeArea;
}

export interface KeepClear extends RideView {
  readonly held: ReadonlySet<string>;
}

/** How far a vehicle and the flag reach from the point given for them, and how high a vehicle stands. */
const REACH = 0.3;
const VEHICLE_HEIGHT = 0.55;
const STEP_BACK = 1.05;

/** Taller than a station's roof, its lamps and the yard's crane. */
const STATION_HEIGHT = 0.7;

/** The box a station stands in, from its platform's rectangle and where the table is drawn. */
export function stationPoints(
  id: string,
  platform: { readonly centre: { readonly x: number; readonly z: number }; readonly length: number; readonly width: number; readonly angle: number },
  offset: { readonly x: number; readonly z: number },
): StationPoints {
  const along = { x: Math.cos(platform.angle), z: -Math.sin(platform.angle) };
  const across = { x: Math.sin(platform.angle), z: Math.cos(platform.angle) };
  const half = { along: platform.length / 2, across: platform.width / 2 };
  const points = [-half.along, half.along].flatMap((a) =>
    [-half.across, half.across].flatMap((b) =>
      [0, STATION_HEIGHT].map((y) => ({
        x: platform.centre.x + offset.x + along.x * a + across.x * b,
        y,
        z: platform.centre.z + offset.z + along.z * a + across.z * b,
      })),
    ),
  );
  return { id, points };
}

const camera = new PerspectiveCamera();

function aim(input: KeepClearInput, view: RideView): void {
  camera.fov = input.fov;
  camera.aspect = input.aspect;
  camera.near = 0.05;
  camera.far = 1000;
  camera.updateProjectionMatrix();
  const direction = new Vector3(input.direction.x, input.direction.y, input.direction.z).normalize();
  const target = new Vector3(view.target.x, 0, view.target.z);
  camera.position.copy(target).addScaledVector(direction, view.distance);
  camera.lookAt(target);
  camera.updateMatrixWorld();
}

/** The screen rectangle round the points, the part behind the camera cut off; `null` when all of it is behind. */
function onScreen(points: readonly ViewPoint[]): SafeArea | null {
  const seen = points.map((p) => new Vector3(p.x, p.y, p.z).applyMatrix4(camera.matrixWorldInverse));
  const plane = -camera.near;
  const front = seen.filter((p) => p.z < plane);
  for (const behind of seen.filter((p) => p.z >= plane))
    for (const ahead of front.slice()) front.push(ahead.clone().lerp(behind, (plane - ahead.z) / (behind.z - ahead.z)));
  if (front.length === 0) return null;
  const at = front.map((p) => p.clone().applyMatrix4(camera.projectionMatrix));
  return {
    left: Math.min(...at.map((p) => p.x)),
    right: Math.max(...at.map((p) => p.x)),
    bottom: Math.min(...at.map((p) => p.y)),
    top: Math.max(...at.map((p) => p.y)),
  };
}

function covered(points: readonly ViewPoint[], panels: readonly SafeArea[]): boolean {
  const rect = onScreen(points);
  return rect !== null && panels.some((p) => rect.left < p.right && p.left < rect.right && rect.bottom < p.top && p.bottom < rect.top);
}

/** The box round a point on the track, so that a vehicle or the flag is more than its middle. */
function around(points: readonly ViewPoint[], height: number): ViewPoint[] {
  return points.flatMap((p) =>
    [-REACH, REACH].flatMap((dx) => [-REACH, REACH].flatMap((dz) => [p.y, p.y + height].map((y) => ({ x: p.x + dx, y, z: p.z + dz })))),
  );
}

export function keepClear(input: KeepClearInput): KeepClear {
  const { panels, stations, train, flag } = input;
  const held = new Set(input.held);
  const vehicles = train.map((p) => around([{ x: p.x, y: 0, z: p.z }], VEHICLE_HEIGHT));
  const flagBox = around(flag, 0);
  const furthest = input.maxDistance ?? 200;
  let minDistance = input.minDistance;
  for (;;) {
    const kept = stations.filter((s) => held.has(s.id));
    const safe = kept.length > 0 ? (input.heldSafe ?? input.safe) : input.safe;
    // Once a station is held, the vehicles and the flag are fitted as boxes too, or the tighter fit would
    // leave their edges under a panel and the view would step back for them.
    const boxes = kept.length > 0 ? [...vehicles.flat(), ...flagBox] : [];
    const view = rideView({ ...input, safe, flag: [...flag, ...boxes, ...kept.flatMap((s) => s.points)], minDistance });
    aim(input, view);
    const under = stations.filter((s) => !held.has(s.id) && covered(s.points, panels));
    if (under.length > 0) {
      for (const station of under) held.add(station.id);
      continue;
    }
    const still =
      vehicles.some((box) => covered(box, panels)) ||
      (flagBox.length > 0 && covered(flagBox, panels)) ||
      kept.some((s) => covered(s.points, panels));
    if (!still || view.distance >= furthest) return { ...view, held };
    // Never less than one whole step on, whatever the view's own nearest is.
    minDistance = Math.min(furthest, Math.max(view.distance, OPENING_DISTANCE) * STEP_BACK);
  }
}
