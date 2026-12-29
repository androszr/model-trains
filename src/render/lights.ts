import { DirectionalLight, HemisphereLight, type Object3D } from 'three';
import { DAY_SUN_DIRECTION, SKY_LIGHT_NAME, SUN_NAME, sunDistance } from './daylight';
import { PALETTE } from './palette';

export { SKY_LIGHT_NAME, SUN_NAME };

/** Extra room around the board inside the sun's shadow camera. */
const SHADOW_MARGIN = 1;

/**
 * Fits the sun to a board of `size`: it moves along its current direction to the distance the
 * board needs and its shadow camera covers the board's half-diagonal. The direction is kept, so a
 * sun already moved to dusk or night stays where it is.
 */
export function fitSun(sun: DirectionalLight, size: { width: number; depth: number }): void {
  const reach = Math.hypot(size.width, size.depth) / 2 + SHADOW_MARGIN;
  sun.position.sub(sun.target.position).setLength(sunDistance(reach));
  sun.target.position.set(0, 0, 0);
  sun.target.updateMatrixWorld();
  const camera = sun.shadow.camera;
  camera.left = -reach;
  camera.right = reach;
  camera.top = reach;
  camera.bottom = -reach;
  camera.far = sun.position.length() + reach * 2;
  camera.updateProjectionMatrix();
}

/**
 * Soft sky light plus one shadow-casting sun, its shadow camera fitted to a
 * board of `size` centred on the world origin.
 */
export function createLights(size: { width: number; depth: number }): Object3D[] {
  const hemisphere = new HemisphereLight(PALETTE.sky, PALETTE.grass, 1.2);
  hemisphere.name = SKY_LIGHT_NAME;

  const sun = new DirectionalLight(PALETTE.sun, 2.4);
  sun.name = SUN_NAME;
  sun.position.copy(DAY_SUN_DIRECTION);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 0.1;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  fitSun(sun, size);

  return [hemisphere, sun];
}
