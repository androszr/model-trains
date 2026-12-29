// Keeps the camera inside the room (plan `plans/2026-11-28-pixel-art-room-around-board.md`).
// Pure maths, no `three`: the walls, the floor and the ceiling are a box, and
// the clamp slides an orbit offset back inside it.

export interface RoomBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** How far the table's legs reach: the floor is this far below the grass. */
export const TABLE_HEIGHT = 19;
export const CEILING_HEIGHT = 65;
/** Free floor between the board's frame and each wall, in board units: the table stands near the north-west corner (a cell is about 4 cm). */
export const WEST_GAP = 17;
export const EAST_GAP = 73;
export const NORTH_GAP = 17;
export const SOUTH_GAP = 69;
/** Where the desk, the person and the window sit along the east wall (world z), and how far the person's hips are from that wall. */
export const DESK_Z = 30;
export const PERSON_FROM_EAST_WALL = 21.5;
/** The east wall's window opening: its size and how high its sill stands above the floor. */
export const WINDOW_SIZE = 30;
export const WINDOW_SILL = 22;
/** The laptop's centre, ahead of the person's hips, and how high above the floor its keyboard is. */
export const LAPTOP_AHEAD = 10.5;
export const LAPTOP_HEIGHT = 20;

/** The orbit controls' own polar limit (`MAX_POLAR_ANGLE` in `viewport.ts`), repeated here so this module stays free of imports. */
const MAX_POLAR = Math.PI / 2 - 0.08;

/** How close the camera may come to a wall, the floor or the ceiling. */
export const CAMERA_MARGIN = 2;

/** The room's inside, in world space, for a board of `size` centred on the origin. */
export function roomBox(size: { width: number; depth: number }): RoomBox {
  return {
    minX: -size.width / 2 - WEST_GAP,
    maxX: size.width / 2 + EAST_GAP,
    minY: -TABLE_HEIGHT,
    maxY: -TABLE_HEIGHT + CEILING_HEIGHT,
    minZ: -size.depth / 2 - NORTH_GAP,
    maxZ: size.depth / 2 + SOUTH_GAP,
  };
}

/** Whether `point` is inside `room` by at least `margin` from every face. */
export function insideRoom(point: Vec3, room: RoomBox, margin: number): boolean {
  return (
    point.x >= room.minX + margin &&
    point.x <= room.maxX - margin &&
    point.y >= room.minY + margin &&
    point.y <= room.maxY - margin &&
    point.z >= room.minZ + margin &&
    point.z <= room.maxZ - margin
  );
}

/** The longest distance between two points of the room. */
export function roomReach(room: RoomBox): number {
  return Math.hypot(room.maxX - room.minX, room.maxY - room.minY, room.maxZ - room.minZ);
}

/** How far a ray leaving `from` along `direction` runs before `limit` (on the side `direction` points to). */
function rayRun(from: number, direction: number, low: number, high: number): number {
  if (direction > 0) return (high - from) / direction;
  if (direction < 0) return (low - from) / direction;
  return Number.POSITIVE_INFINITY;
}

/**
 * Brings the camera's offset from `target` back inside `room` and returns it
 * as a new object. Against the ceiling or floor it keeps its distance and
 * slides out along the compass direction it was looking from; against a wall
 * it comes in along that direction. The polar limit `maxPolar` (from straight
 * up) still holds, so the orbit controls never undo the result.
 */
export function clampInsideRoom(target: Vec3, offset: Vec3, room: RoomBox, maxPolar: number, margin: number): Vec3 {
  const at = { x: target.x + offset.x, y: target.y + offset.y, z: target.z + offset.z };
  if (insideRoom(at, room, margin)) return { x: offset.x, y: offset.y, z: offset.z };
  let d = Math.hypot(offset.x, offset.y, offset.z);
  if (d === 0) return { x: offset.x, y: offset.y, z: offset.z };

  const yTop = room.maxY - margin - target.y;
  const yBottom = room.minY + margin - target.y;
  let y = Math.min(yTop, Math.max(yBottom, offset.y));
  const lowest = d * Math.cos(maxPolar);
  if (y < lowest) {
    y = lowest;
    if (y > yTop) {
      d = yTop / Math.cos(maxPolar);
      y = yTop;
    }
  }
  const az = Math.atan2(offset.x, offset.z);
  const sx = Math.sin(az);
  const cz = Math.cos(az);
  let h = Math.sqrt(Math.max(d * d - y * y, 0));
  const hWalls = Math.min(
    rayRun(target.x, sx, room.minX + margin, room.maxX - margin),
    rayRun(target.z, cz, room.minZ + margin, room.maxZ - margin),
  );
  h = Math.max(0, Math.min(h, hWalls));
  return { x: h * sx, y, z: h * cz };
}

/**
 * The offset the person chose, carried to a new framing: scaled by
 * `fit / framed` so a phone turning to portrait still shows the whole board,
 * then held within the zoom range. Always scale the chosen offset, never the
 * drawn (clamped) one, or the room's walls would shrink the view for good.
 */
export function refitOffset(wanted: Vec3, fit: number, framed: number, minDistance: number, maxDistance: number): Vec3 {
  const scale = fit / framed;
  const x = wanted.x * scale;
  const y = wanted.y * scale;
  const z = wanted.z * scale;
  const d = Math.hypot(x, y, z);
  if (d === 0) return { x, y, z };
  const kept = Math.min(maxDistance, Math.max(minDistance, d)) / d;
  return { x: x * kept, y: y * kept, z: z * kept };
}

/** The laptop's centre in world space: what the desk view looks at. */
export function laptopPoint(room: RoomBox): Vec3 {
  return { x: room.maxX - PERSON_FROM_EAST_WALL + LAPTOP_AHEAD, y: room.minY + LAPTOP_HEIGHT, z: DESK_Z };
}

/** The desk view keeps everything this far above the floor and higher in frame (the shoes and the chair's base, under it, may be cut off on a wide screen). */
export const GROUP_FLOOR = 12;

/** The box round the seated group (person, chair, laptop), in world space: what the desk view must keep in frame. */
export function seatedGroupBox(room: RoomBox): RoomBox {
  const personX = room.maxX - PERSON_FROM_EAST_WALL;
  return { minX: personX - 5, maxX: personX + 15, minY: room.minY + GROUP_FLOOR, maxY: room.minY + 34.5, minZ: DESK_Z - 8, maxZ: DESK_Z + 8 };
}

/**
 * Whether every corner of `box` lies inside the view of a camera at `camera`
 * looking at `target` (world up is +y), with a vertical field of view of
 * `fovDegrees` and the width-to-height `aspect`. Pure angles: each corner's
 * offset along the camera's right and up axes over its depth, against the
 * half-fov tangents.
 */
export function boxInView(box: RoomBox, camera: Vec3, target: Vec3, aspect: number, fovDegrees: number): boolean {
  const f = { x: target.x - camera.x, y: target.y - camera.y, z: target.z - camera.z };
  const fl = Math.hypot(f.x, f.y, f.z);
  if (fl === 0) return false;
  f.x /= fl;
  f.y /= fl;
  f.z /= fl;
  // right = f × up(0,1,0)
  const rl = Math.hypot(f.z, f.x);
  if (rl === 0) return false;
  const r = { x: f.z / rl, y: 0, z: -f.x / rl };
  // up = r × f
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const tanV = Math.tan((fovDegrees * Math.PI) / 360);
  const tanH = tanV * aspect;
  for (const x of [box.minX, box.maxX]) {
    for (const y of [box.minY, box.maxY]) {
      for (const z of [box.minZ, box.maxZ]) {
        const v = { x: x - camera.x, y: y - camera.y, z: z - camera.z };
        const depth = v.x * f.x + v.y * f.y + v.z * f.z;
        if (depth <= 0) return false;
        const across = Math.abs(v.x * r.x + v.y * r.y + v.z * r.z) / depth;
        const down = Math.abs(v.x * u.x + v.y * u.y + v.z * u.z) / depth;
        if (across > tanH || down > tanV) return false;
      }
    }
  }
  return true;
}

/** The desk view's own direction and length on a wide screen. */
const DESK_OFFSET: Vec3 = { x: -27, y: 19, z: -31 };

/**
 * The "Look at desk" view: a three-quarter view of the person from behind and
 * to their left (the person faces east, so behind is west and their left is
 * north), looking at the laptop. On a wide screen it is the fixed 45-unit
 * view; on a narrower one the offset is lengthened along its own direction
 * until the whole seated group fits the field of view. When the walls or the
 * ceiling forbid the distance, the camera is raised instead. `offset` is
 * already inside the room (the clamp leaves it alone).
 */
export function deskView(room: RoomBox, aspect = 16 / 9, fovDegrees = 45): { target: Vec3; offset: Vec3 } {
  const target = laptopPoint(room);
  const group = seatedGroupBox(room);
  const baseLength = Math.hypot(DESK_OFFSET.x, DESK_OFFSET.y, DESK_OFFSET.z);
  const run = Math.hypot(DESK_OFFSET.x, DESK_OFFSET.z);
  const baseElevation = Math.atan2(DESK_OFFSET.y, run);
  const MAX_LENGTH = 220;
  // First the same direction, longer; then raised; then swung toward straight behind the person.
  for (const swing of [0, 0.25, 0.5, 0.75, 1]) {
    const az = Math.atan2(DESK_OFFSET.z, DESK_OFFSET.x);
    // The shorter way round from the base azimuth to straight behind (−x).
    const delta = (az < 0 ? -Math.PI : Math.PI) - az;
    const heading = az + swing * delta;
    for (let lift = 0; lift <= 60; lift += 4) {
      const elevation = baseElevation + (lift * Math.PI) / 180;
      const dir = { x: Math.cos(heading) * Math.cos(elevation), y: Math.sin(elevation), z: Math.sin(heading) * Math.cos(elevation) };
      for (let length = baseLength; length <= MAX_LENGTH; length *= 1.02) {
        const kept = clampInsideRoom(target, { x: dir.x * length, y: dir.y * length, z: dir.z * length }, room, MAX_POLAR, CAMERA_MARGIN);
        const camera = { x: target.x + kept.x, y: target.y + kept.y, z: target.z + kept.z };
        if (boxInView(group, camera, target, aspect, fovDegrees)) return { target, offset: kept };
      }
    }
  }
  return { target, offset: { ...DESK_OFFSET } };
}

/**
 * Where the centre of the screen may rest. Normally over the board; in desk
 * mode (after Look at desk, until Focus board, 0 or Follow train) anywhere over
 * the room's floor, so the desk can be reached and panned about.
 */
export function clampViewTarget(target: Vec3, deskMode: boolean, halfWidth: number, halfDepth: number, room: RoomBox, margin: number): Vec3 {
  const lowX = deskMode ? room.minX + margin : -halfWidth;
  const highX = deskMode ? room.maxX - margin : halfWidth;
  const lowZ = deskMode ? room.minZ + margin : -halfDepth;
  const highZ = deskMode ? room.maxZ - margin : halfDepth;
  return { x: Math.min(highX, Math.max(lowX, target.x)), y: target.y, z: Math.min(highZ, Math.max(lowZ, target.z)) };
}

/** The window opening in the east wall: the plane `x`, and its extent in `y` and `z`. */
export function windowOpening(room: RoomBox): { x: number; minY: number; maxY: number; minZ: number; maxZ: number } {
  const minY = room.minY + WINDOW_SILL;
  return { x: room.maxX, minY, maxY: minY + WINDOW_SIZE, minZ: DESK_Z - WINDOW_SIZE / 2, maxZ: DESK_Z + WINDOW_SIZE / 2 };
}
