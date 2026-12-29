import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { applyDaylight, daylightAt } from '../daylight';
import { createLights } from '../lights';
import { DirectionalLight, Group, Scene } from 'three';
import { fitShadow, viewArea } from './shadowFit';

const SIZE = { width: 40, depth: 24 };
const look = (height: number, x = 0): PerspectiveCamera => {
  const camera = new PerspectiveCamera(45, 16 / 9, 0.05, 200);
  camera.position.set(x, height, height);
  camera.lookAt(x, 0, 0);
  return camera;
};

describe('the shadow camera of the real look', () => {
  it('covers only what a close view sees, and the whole table from far off', () => {
    expect(viewArea(look(3, 8), SIZE.width, SIZE.depth).radius).toBeLessThan(10);
    expect(viewArea(look(150), SIZE.width, SIZE.depth)).toEqual({ x: 0, z: 0, radius: Math.hypot(40, 24) / 2 + 1 });
  });

  it('moves in whole shadow pixels and keeps its size while the view slides a little', () => {
    const sun = createLights(SIZE)[1] as DirectionalLight;
    const where = (x: number): { x: number; texel: number } => {
      fitShadow(sun, look(3, x), SIZE);
      const toSun = sun.position.clone().sub(sun.target.position).normalize();
      const right = toSun.clone().set(0, 1, 0).cross(toSun).normalize();
      return { x: sun.target.position.dot(right), texel: (2 * sun.shadow.camera.right) / sun.shadow.mapSize.x };
    };
    const first = where(2);
    const second = where(2.013);
    expect(second.texel).toBeCloseTo(first.texel, 12);
    const steps = (second.x - first.x) / first.texel;
    expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
  });

  it('keeps the moved sun at its distance through a change of light', () => {
    const scene = new Scene();
    const lights = createLights(SIZE);
    scene.add(...lights);
    const sun = lights[1] as DirectionalLight;
    fitShadow(sun, look(3, 8), SIZE);
    const distance = sun.position.distanceTo(sun.target.position);
    applyDaylight(scene, new Group(), 1, [], [], [], 'real');
    expect(sun.position.distanceTo(sun.target.position)).toBeCloseTo(distance, 8);
    expect(sun.intensity).toBeCloseTo(daylightAt(1, 'real').sun.intensity, 8);
  });

  it('leaves the flat lights exactly as they were', () => {
    for (const position of [0, 0.5, 1, 2]) {
      const plain = daylightAt(position);
      expect([plain.environment, plain.exposure]).toEqual([0, 1]);
    }
    expect(daylightAt(0).sun.intensity).toBe(2.4);
    expect(daylightAt(0).skyIntensity).toBe(1.2);
    expect(daylightAt(0, 'real').skyIntensity).toBeCloseTo(0.42, 8);
    expect(daylightAt(0, 'real').environment).toBe(0.47);
  });
});
