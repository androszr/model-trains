import { describe, expect, it } from 'vitest';
import { START_ELEVATION, startOffset } from './cameraInput';
import { carryCamera } from './follow';
import { boxInView, CAMERA_MARGIN, clampInsideRoom, clampViewTarget, deskView, insideRoom, laptopPoint, NORTH_GAP, refitOffset, roomBox, roomReach, seatedGroupBox } from './roomCamera';
import { farPlane, fitDistance, MAX_CLOSEST_ZOOM, MAX_POLAR_ANGLE } from './viewport';

const size = { width: 40, depth: 24 };
const room = roomBox(size);
const origin = { x: 0, y: 0, z: 0 };
const polar = (v: { x: number; y: number; z: number }): number => Math.acos(v.y / Math.hypot(v.x, v.y, v.z));
const length = (v: { x: number; y: number; z: number }): number => Math.hypot(v.x, v.y, v.z);

describe('roomBox', () => {
  it('is 130 by 110 on the floor and 65 high around the 40 by 24 board', () => {
    expect(room).toEqual({ minX: -37, maxX: 93, minY: -19, maxY: 46, minZ: -29, maxZ: 81 });
  });
});

describe('insideRoom', () => {
  it('is true inside and false just past each face', () => {
    expect(insideRoom(origin, room, 0.75)).toBe(true);
    expect(insideRoom({ x: room.minX, y: 0, z: 0 }, room, 0.75)).toBe(false);
    expect(insideRoom({ x: room.maxX, y: 0, z: 0 }, room, 0.75)).toBe(false);
    expect(insideRoom({ x: 0, y: room.minY, z: 0 }, room, 0.75)).toBe(false);
    expect(insideRoom({ x: 0, y: room.maxY, z: 0 }, room, 0.75)).toBe(false);
    expect(insideRoom({ x: 0, y: 0, z: room.minZ }, room, 0.75)).toBe(false);
    expect(insideRoom({ x: 0, y: 0, z: room.maxZ }, room, 0.75)).toBe(false);
  });
});

describe('clampInsideRoom', () => {
  it('leaves an offset that is already inside untouched', () => {
    expect(clampInsideRoom(origin, { x: 3, y: 5, z: 7 }, room, MAX_POLAR_ANGLE, CAMERA_MARGIN)).toEqual({ x: 3, y: 5, z: 7 });
  });

  it('slides along the ceiling, keeping its distance, when only the ceiling is in the way', () => {
    const offset = { x: 0, y: 60, z: 10 };
    const kept = clampInsideRoom(origin, offset, room, MAX_POLAR_ANGLE, CAMERA_MARGIN);
    expect(kept.y).toBeCloseTo(room.maxY - CAMERA_MARGIN, 9);
    expect(length(kept)).toBeCloseTo(length(offset), 9);
    expect(kept.x).toBeCloseTo(0, 9);
  });

  it('comes in along the wall when a wall is in the way', () => {
    const offset = { x: 0, y: 10, z: 120 };
    const kept = clampInsideRoom(origin, offset, room, MAX_POLAR_ANGLE, CAMERA_MARGIN);
    expect(kept.z).toBeCloseTo(room.maxZ - CAMERA_MARGIN, 9);
    expect(length(kept)).toBeLessThan(length(offset));
  });

  it('never goes below the floor', () => {
    const kept = clampInsideRoom(origin, { x: 0, y: -50, z: 10 }, room, MAX_POLAR_ANGLE, CAMERA_MARGIN);
    expect(kept.y).toBeGreaterThanOrEqual(room.minY + CAMERA_MARGIN);
  });

  it('slides the start view along the ceiling, keeping the board framed at the same distance', () => {
    const fit = fitDistance(size.width, size.depth, 45, 16 / 9) * 1.1;
    const kept = clampInsideRoom(origin, startOffset(fit), room, MAX_POLAR_ANGLE, CAMERA_MARGIN);
    expect(kept.y).toBeCloseTo(room.maxY - CAMERA_MARGIN, 9);
    expect(length(kept)).toBeCloseTo(fit, 9);
    expect(kept.z).toBeLessThan(room.maxZ - CAMERA_MARGIN);
  });

  it.each([0.5, 1, 16 / 9])('keeps the start view inside the room at aspect %f', (aspect) => {
    const fit = fitDistance(size.width, size.depth, 45, aspect) * 1.1;
    const kept = clampInsideRoom(origin, startOffset(fit), room, MAX_POLAR_ANGLE, CAMERA_MARGIN);
    expect(insideRoom(kept, room, CAMERA_MARGIN - 1e-9)).toBe(true);
    expect(polar(kept)).toBeLessThanOrEqual(MAX_POLAR_ANGLE + 1e-9);
    expect(START_ELEVATION).toBeGreaterThan(0);
  });

  it('stays inside from every point on the table, in every direction', () => {
    const targets = [
      { x: 12, y: 0, z: 0 },
      { x: -12, y: 0, z: 0 },
      { x: 0, y: 0, z: 12 },
      { x: 0, y: 0, z: -12 },
    ];
    for (const target of targets) {
      for (let k = 0; k < 200; k += 1) {
        const az = (k % 20) * ((2 * Math.PI) / 20);
        const pol = ((Math.floor(k / 20) + 1) / 10) * MAX_POLAR_ANGLE;
        for (const len of [1, 300]) {
          const offset = { x: len * Math.sin(pol) * Math.sin(az), y: len * Math.cos(pol), z: len * Math.sin(pol) * Math.cos(az) };
          const kept = clampInsideRoom(target, offset, room, MAX_POLAR_ANGLE, CAMERA_MARGIN);
          const at = { x: target.x + kept.x, y: target.y + kept.y, z: target.z + kept.z };
          expect(insideRoom(at, room, CAMERA_MARGIN - 1e-9)).toBe(true);
          expect(polar(kept)).toBeLessThanOrEqual(MAX_POLAR_ANGLE + 1e-9);
        }
      }
    }
  });

  it('does not change its inputs', () => {
    const target = { x: 1, y: 0, z: 2 };
    const offset = { x: 0, y: 90, z: 90 };
    clampInsideRoom(target, offset, room, MAX_POLAR_ANGLE, CAMERA_MARGIN);
    expect(target).toEqual({ x: 1, y: 0, z: 2 });
    expect(offset).toEqual({ x: 0, y: 90, z: 90 });
  });

  it('returns a copy for a zero offset', () => {
    const offset = { x: 0, y: 0, z: 0 };
    const kept = clampInsideRoom({ x: 0, y: 100, z: 0 }, offset, room, MAX_POLAR_ANGLE, CAMERA_MARGIN);
    expect(kept).toEqual(offset);
    expect(kept).not.toBe(offset);
  });
});

describe('the room against the camera limits', () => {
  it('leaves the closest zoom clear of the nearest wall', () => {
    expect(NORTH_GAP - CAMERA_MARGIN).toBeGreaterThan(MAX_CLOSEST_ZOOM);
  });

  it('is never clipped by the far plane', () => {
    const boardRadius = Math.hypot(size.width, size.depth) / 2;
    const fit = fitDistance(size.width, size.depth, 45, 1) * 1.1;
    // The app lets the camera pull back at least the room's reach.
    expect(roomReach(room)).toBeLessThan(farPlane(Math.max(fit * 2, roomReach(room)), boardRadius));
  });
});

describe('the wanted offset', () => {
  const fitFor = (aspect: number): number => fitDistance(size.width, size.depth, 45, aspect) * 1.1;
  const drawn = (target: { x: number; y: number; z: number }, wanted: { x: number; y: number; z: number }) =>
    clampInsideRoom(target, wanted, room, MAX_POLAR_ANGLE, CAMERA_MARGIN);

  it('returns to the starting distance after landscape, portrait and landscape again', () => {
    const land = fitFor(2.1);
    const port = fitFor(0.47);
    let wanted = startOffset(land);
    const before = length(drawn(origin, wanted));
    wanted = refitOffset(wanted, port, land, 1, port * 2);
    wanted = refitOffset(wanted, land, port, 1, land * 2);
    expect(length(drawn(origin, wanted))).toBeCloseTo(before, 6);
    expect(length(wanted)).toBeCloseTo(land, 6);
  });

  it('holds a refitted offset within the zoom range', () => {
    const kept = refitOffset({ x: 0, y: 10, z: 10 }, 4, 1, 1, 30);
    expect(length(kept)).toBeCloseTo(30, 9);
  });

  it('returns to the starting distance after a follow lap past the south wall and back', () => {
    const wanted = startOffset(fitFor(0.47));
    const start = length(drawn(origin, wanted));
    // The engine rides the target south and back; each frame starts from the wanted offset and carries it.
    const lap = [0, 4, 8, 12, 8, 4, 0].map((z) => ({ x: 0, y: 0, z }));
    let target = lap[0] ?? origin;
    let seen = 0;
    for (const next of lap) {
      const camera = { x: target.x + wanted.x, y: target.y + wanted.y, z: target.z + wanted.z };
      const carried = carryCamera(camera, target, next);
      const offset = { x: carried.x - next.x, y: carried.y - next.y, z: carried.z - next.z };
      expect(offset.z).toBeCloseTo(wanted.z, 9);
      seen = Math.max(seen, length(drawn(next, offset)));
      target = next;
    }
    expect(length(drawn(target, wanted))).toBeCloseTo(start, 9);
    expect(length(drawn({ x: 0, y: 0, z: 12 }, wanted))).toBeLessThan(start);
    expect(seen).toBeGreaterThan(0);
  });
});

describe('Look at desk', () => {
  const view = deskView(room);

  it('is a view inside the room that the clamp leaves alone, about 45 units out', () => {
    const kept = clampInsideRoom(view.target, view.offset, room, MAX_POLAR_ANGLE, CAMERA_MARGIN);
    expect(kept).toEqual(view.offset);
    const camera = { x: view.target.x + kept.x, y: view.target.y + kept.y, z: view.target.z + kept.z };
    expect(insideRoom(camera, room, CAMERA_MARGIN)).toBe(true);
    expect(length(view.offset)).toBeGreaterThan(40);
    expect(length(view.offset)).toBeLessThan(50);
    expect(polar(view.offset)).toBeLessThanOrEqual(MAX_POLAR_ANGLE);
  });

  it('looks at the laptop, from behind and to the left of the person, who faces east', () => {
    expect(view.target).toEqual(laptopPoint(room));
    expect(view.offset.x).toBeLessThan(0);
    expect(view.offset.z).toBeLessThan(0);
    expect(view.offset.y).toBeGreaterThan(0);
  });
});

describe('Look at desk on different screens', () => {
  const landscape = 16 / 9;
  const portrait = 390 / 844;
  const group = seatedGroupBox(room);

  it('keeps about 45 units on a wide screen and goes further out on a tall one', () => {
    expect(length(deskView(room, landscape, 45).offset)).toBeLessThan(48);
    expect(length(deskView(room, portrait, 45).offset)).toBeGreaterThan(length(deskView(room, landscape, 45).offset) + 20);
  });

  it.each([landscape, 1, portrait, 0.3])('keeps the whole seated group in frame and the camera inside the room at aspect %f', (aspect) => {
    const view = deskView(room, aspect, 45);
    const camera = { x: view.target.x + view.offset.x, y: view.target.y + view.offset.y, z: view.target.z + view.offset.z };
    expect(boxInView(group, camera, view.target, aspect, 45)).toBe(true);
    expect(insideRoom(camera, room, CAMERA_MARGIN - 1e-9)).toBe(true);
    expect(clampInsideRoom(view.target, view.offset, room, MAX_POLAR_ANGLE, CAMERA_MARGIN)).toEqual(view.offset);
    expect(polar(view.offset)).toBeLessThanOrEqual(MAX_POLAR_ANGLE);
  });

  it('reports a box that is too wide for the field of view as out of frame', () => {
    const view = deskView(room, landscape, 45);
    const camera = { x: view.target.x + view.offset.x, y: view.target.y + view.offset.y, z: view.target.z + view.offset.z };
    expect(boxInView({ ...group, minZ: group.minZ - 60, maxZ: group.maxZ + 60 }, camera, view.target, landscape, 45)).toBe(false);
  });
});

describe('clampViewTarget', () => {
  const desk = laptopPoint(room);

  it('holds the target over the board unless desk mode is on', () => {
    const kept = clampViewTarget(desk, false, size.width / 2, size.depth / 2, room, CAMERA_MARGIN);
    expect(kept.x).toBe(size.width / 2);
    expect(kept.z).toBe(size.depth / 2);
    expect(kept.y).toBe(desk.y);
  });

  it('lets the target rest at the desk in desk mode, and still holds it inside the room', () => {
    expect(clampViewTarget(desk, true, size.width / 2, size.depth / 2, room, CAMERA_MARGIN)).toEqual(desk);
    const out = clampViewTarget({ x: 500, y: 0, z: -500 }, true, size.width / 2, size.depth / 2, room, CAMERA_MARGIN);
    expect(out.x).toBe(room.maxX - CAMERA_MARGIN);
    expect(out.z).toBe(room.minZ + CAMERA_MARGIN);
  });
});
