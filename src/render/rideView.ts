/**
 * The view while there is somewhere to go, pure maths: what to look at and from how far so that the
 * train and the flag both stand inside the part of the screen no panel covers. Never nearer than the
 * opening view. The caller writes the result into the camera.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import type { Offset } from './cameraInput';
import { OPENING_DISTANCE } from './openingView';

export interface ViewPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The free part of the canvas in normalised device coordinates, `y` up. */
export interface SafeArea {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}

export interface RideViewInput {
  /** Points of the train to keep in sight. */
  readonly train: readonly ViewPoint[];
  /** The flag's foot and top. */
  readonly flag: readonly ViewPoint[];
  /** Which way the camera stands from what it looks at; only its direction counts. */
  readonly direction: Offset;
  /** Vertical field of view in degrees. */
  readonly fov: number;
  readonly aspect: number;
  readonly safe: SafeArea;
  readonly minDistance?: number;
  readonly maxDistance?: number;
}

export interface RideView {
  /** On the table, `y` 0. */
  readonly target: { readonly x: number; readonly z: number };
  readonly distance: number;
}

const camera = new PerspectiveCamera();

function aim(target: Vector3, direction: Vector3, distance: number): void {
  camera.position.copy(target).addScaledVector(direction, distance);
  camera.lookAt(target);
  camera.updateMatrixWorld();
}

/** Where the ray through a screen point meets the table. */
function onTable(x: number, y: number): Vector3 {
  const far = new Vector3(x, y, 0.5).unproject(camera);
  const ray = far.sub(camera.position);
  const t = ray.y < -1e-9 ? -camera.position.y / ray.y : 0;
  return camera.position.clone().addScaledVector(ray, t);
}

function bounds(points: readonly ViewPoint[]): SafeArea {
  const seen = points.map((p) => new Vector3(p.x, p.y, p.z).project(camera));
  return {
    left: Math.min(...seen.map((p) => p.x)),
    right: Math.max(...seen.map((p) => p.x)),
    bottom: Math.min(...seen.map((p) => p.y)),
    top: Math.max(...seen.map((p) => p.y)),
  };
}

export function rideView(input: RideViewInput): RideView {
  const { safe } = input;
  const points = [...input.train, ...input.flag];
  const direction = new Vector3(input.direction.x, input.direction.y, input.direction.z).normalize();
  camera.fov = input.fov;
  camera.aspect = input.aspect;
  camera.near = 0.05;
  camera.far = 1000;
  camera.updateProjectionMatrix();

  const middle = new Vector3();
  for (const p of points) middle.add(new Vector3(p.x, 0, p.z));
  middle.divideScalar(Math.max(1, points.length));

  // The best target at `distance`: slid until the points sit in the middle of the free area.
  const framed = (distance: number): { target: Vector3; fits: boolean } => {
    const target = middle.clone();
    for (let i = 0; i < 8; i += 1) {
      aim(target, direction, distance);
      const box = bounds(points);
      const have = onTable((box.left + box.right) / 2, (box.bottom + box.top) / 2);
      const want = onTable((safe.left + safe.right) / 2, (safe.bottom + safe.top) / 2);
      target.x += have.x - want.x;
      target.z += have.z - want.z;
    }
    aim(target, direction, distance);
    const box = bounds(points);
    // A point behind the camera projects to nonsense that can look inside the area.
    const ahead = points.every((p) => new Vector3(p.x, p.y, p.z).applyMatrix4(camera.matrixWorldInverse).z < -camera.near);
    const fits = ahead && box.left >= safe.left && box.right <= safe.right && box.bottom >= safe.bottom && box.top <= safe.top;
    return { target, fits };
  };

  let near = Math.max(OPENING_DISTANCE, input.minDistance ?? 0);
  let far = Math.max(near, input.maxDistance ?? 200);
  let best = framed(near);
  if (!best.fits) {
    for (let i = 0; i < 14; i += 1) {
      const half = (near + far) / 2;
      if (framed(half).fits) far = half;
      else near = half;
    }
    near = far;
    best = framed(far);
  }
  return { target: { x: best.target.x, z: best.target.z }, distance: near };
}
