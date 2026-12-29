import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { boardSize } from '../track/geometry';
import { createRoute, placeTrain, routeStart } from '../track/route';
import { defaultSettings } from '../track/turnouts';
import { trainSpan, WAGON_COUNT } from '../track/wagons';
import { startOffset } from './cameraInput';
import { approachOffset, OPENING_DISTANCE, openingOffset } from './openingView';
import { LOCOMOTIVE_LENGTH } from './locomotive';

const SIZES = [
  [1280, 720],
  [1440, 900],
] as const;
const FOV_DEGREES = 45;

/** The train as the game first stands it: its ends and middle, in world space. */
function startingTrain(): { rear: Vector3; front: Vector3; middle: Vector3; length: number } {
  const settings = defaultSettings(sampleLayout);
  const route = createRoute(sampleLayout, settings, { start: routeStart(sampleLayout) ?? undefined });
  if (!route) throw new Error('the sample layout has nowhere for the train');
  const first = trainSpan(0, LOCOMOTIVE_LENGTH, WAGON_COUNT);
  const distance = placeTrain(route, settings, -first.rear, first.front);
  const span = trainSpan(distance, LOCOMOTIVE_LENGTH, WAGON_COUNT);
  const size = boardSize(sampleLayout);
  const at = (d: number): Vector3 => {
    const { point } = route.poseAt(d);
    return new Vector3(point.x - size.width / 2, 0, point.z - size.depth / 2);
  };
  return { rear: at(span.rear), front: at(span.front), middle: at((span.rear + span.front) / 2), length: span.front - span.rear };
}

/** How far apart two world points are drawn, in pixels, from the opening view over `target`. */
function onScreen(a: Vector3, b: Vector3, target: Vector3, width: number, height: number): number {
  const camera = new PerspectiveCamera(FOV_DEGREES, width / height, 0.1, 500);
  const offset = openingOffset(1, 200);
  camera.position.set(target.x + offset.x, offset.y, target.z + offset.z);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const p = a.clone().project(camera);
  const q = b.clone().project(camera);
  return Math.hypot(((p.x - q.x) * width) / 2, ((p.y - q.y) * height) / 2);
}

describe('train on screen', () => {
  const train = startingTrain();

  it.each(SIZES)('is at least 150 px long at %dx%d', (width, height) => {
    expect(onScreen(train.rear, train.front, train.middle, width, height)).toBeGreaterThanOrEqual(150);
  });

  it.each(SIZES)('is still at least 150 px long running away from the camera at %dx%d', (width, height) => {
    const half = new Vector3(0, 0, train.length / 2);
    const rear = train.middle.clone().add(half);
    const front = train.middle.clone().sub(half);
    expect(onScreen(rear, front, train.middle, width, height)).toBeGreaterThanOrEqual(150);
  });
});

describe('openingOffset', () => {
  it('stands the opening distance away', () => {
    expect(openingOffset(1, 200)).toEqual(startOffset(OPENING_DISTANCE));
  });

  it('honours the close and the far limit', () => {
    expect(openingOffset(12, 200)).toEqual(startOffset(12));
    expect(openingOffset(1, 5)).toEqual(startOffset(5));
  });
});

describe('approachOffset', () => {
  const far = { x: 12, y: 30, z: -24 };
  const length = (o: { x: number; y: number; z: number }): number => Math.hypot(o.x, o.y, o.z);

  it('shrinks toward the goal, keeps its direction and arrives within 2 seconds', () => {
    let offset = far;
    let done = false;
    for (let i = 0; i < 120 && !done; i++) {
      const next = approachOffset(offset, OPENING_DISTANCE, 1 / 60);
      expect(length(next.offset)).toBeLessThan(length(offset));
      expect(length(next.offset)).toBeGreaterThanOrEqual(OPENING_DISTANCE - 1e-9);
      expect(next.offset.y / next.offset.x).toBeCloseTo(far.y / far.x);
      expect(next.offset.z / next.offset.x).toBeCloseTo(far.z / far.x);
      ({ offset, done } = next);
    }
    expect(done).toBe(true);
    expect(length(offset)).toBeCloseTo(OPENING_DISTANCE);
  });

  it('leaves a closer offset untouched', () => {
    const near = { x: 0, y: 3, z: 3 };
    expect(approachOffset(near, OPENING_DISTANCE, 1 / 60)).toEqual({ offset: near, done: true });
  });
});
