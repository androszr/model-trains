/**
 * The real look's shadow camera covers what the view sees, not the whole table: fewer things drawn and finer
 * shadows. It is moved in whole shadow pixels and sized in steps, so shadows do not crawl as the view moves.
 */
import { type Camera, type DirectionalLight, Vector3 } from 'three';
import { sunDistance } from '../daylight';

/** Room round the view for what stands outside it and casts into it. */
export const SHADOW_EDGE = 1;
/** The size grows in steps of this factor: a view moving a little keeps the same shadow pixels. */
export const SHADOW_STEP = 2 ** 0.25;

export interface Area {
  x: number;
  z: number;
  radius: number;
}

/** The part of a `width` by `depth` table (centred on the origin) that the view can see, as a circle on the grass. */
export function viewArea(camera: Camera, width: number, depth: number): Area {
  camera.updateMatrixWorld();
  const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld);
  const full = Math.hypot(width, depth) / 2 + SHADOW_EDGE;
  const xs: number[] = [];
  const zs: number[] = [];
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const ray = new Vector3(u, v, 0.5).unproject(camera).sub(eye).normalize();
    // A corner that looks over the horizon sees as far as the table goes.
    const reach = ray.y < -1e-3 ? -eye.y / ray.y : 1000 * full;
    xs.push(eye.x + ray.x * reach);
    zs.push(eye.z + ray.z * reach);
  }
  const clip = (values: number[], half: number): [number, number] => {
    const limit = (value: number): number => Math.min(half, Math.max(-half, value));
    return [limit(Math.min(...values)), limit(Math.max(...values))];
  };
  const [left, right] = clip(xs, width / 2);
  const [north, south] = clip(zs, depth / 2);
  const wanted = Math.hypot(right - left, south - north) / 2 + SHADOW_EDGE;
  const radius = SHADOW_STEP ** Math.ceil(Math.log(wanted) / Math.log(SHADOW_STEP));
  if (radius >= full) return { x: 0, z: 0, radius: full };
  return { x: (left + right) / 2, z: (north + south) / 2, radius };
}

/** Points the sun's shadow camera at what `camera` sees, in the sun's present direction. */
export function fitShadow(sun: DirectionalLight, camera: Camera, size: { width: number; depth: number }): void {
  const area = viewArea(camera, size.width, size.depth);
  const distance = sunDistance(Math.hypot(size.width, size.depth) / 2 + SHADOW_EDGE);
  const toSun = sun.position.clone().sub(sun.target.position).normalize();
  const right = new Vector3(0, 1, 0).cross(toSun).normalize();
  const up = toSun.clone().cross(right);
  const texel = (2 * area.radius) / sun.shadow.mapSize.x;
  const centre = new Vector3(area.x, 0, area.z);
  const snap = (along: number): number => Math.round(along / texel) * texel;
  const target = right
    .clone()
    .multiplyScalar(snap(centre.dot(right)))
    .addScaledVector(up, snap(centre.dot(up)))
    .addScaledVector(toSun, centre.dot(toSun));
  sun.target.position.copy(target);
  sun.target.updateMatrixWorld();
  sun.position.copy(target).addScaledVector(toSun, distance);
  const shadow = sun.shadow.camera;
  shadow.left = -area.radius;
  shadow.right = area.radius;
  shadow.top = area.radius;
  shadow.bottom = -area.radius;
  shadow.far = distance + Math.hypot(size.width, size.depth) + 2 * SHADOW_EDGE;
  shadow.updateProjectionMatrix();
}
