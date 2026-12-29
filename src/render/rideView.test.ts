import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { goodsRun, sampleLayout } from '../layouts/sample';
import { walkMainRoute } from '../track/mainRoute';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart } from '../track/route';
import { must } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import { trainSpan, WAGON_COUNT } from '../track/wagons';
import { boardSize } from '../track/geometry';
import { startOffset } from './cameraInput';
import { FLAG, flagSpot } from './flag';
import { LOCOMOTIVE_LENGTH } from './locomotive';
import { OPENING_DISTANCE } from './openingView';
import { type RideViewInput, rideView, type SafeArea, type ViewPoint } from './rideView';

const FOV = 45;
/** The free part of the game's screen: under the card and Build row, over the driving bar. */
const SAFE: SafeArea = { left: -0.88, right: 0.88, bottom: -0.45, top: 0.5 };

/** The ready-made train `along` squares from its start, and the flag, in world space. */
function scene(along: number): { train: ViewPoint[]; flag: ViewPoint[] } {
  const start = must(routeStart(sampleLayout));
  const settings = defaultSettings(sampleLayout);
  const route = must(createRoute(sampleLayout, settings, { start, margin: ROUTE_LOOKAHEAD }));
  const first = trainSpan(0, LOCOMOTIVE_LENGTH, WAGON_COUNT);
  const distance = placeTrain(route, settings, -first.rear, first.front) + along;
  const size = boardSize(sampleLayout);
  const span = trainSpan(distance, LOCOMOTIVE_LENGTH, WAGON_COUNT);
  const train = [span.rear, distance, span.front].map((d) => {
    const { point } = route.poseAt(d);
    return { x: point.x - size.width / 2, y: 0.3, z: point.z - size.depth / 2 };
  });
  const spot = must(flagSpot(sampleLayout, walkMainRoute(sampleLayout, start), goodsRun.yardId));
  const foot = { x: spot.x - size.width / 2, y: 0, z: spot.z - size.depth / 2 };
  return { train, flag: [foot, { ...foot, y: FLAG.base + FLAG.pole }] };
}

describe('rideView', () => {
  for (const [width, height] of [
    [1280, 720],
    [1440, 900],
  ] as const) {
    for (const [name, along] of [
      ['at the start', 0],
      ['halfway', 6],
      ['on arrival', 13],
    ] as const) {
      it(`keeps the train and the flag clear of the panels ${name} at ${width}x${height}`, () => {
        const points = scene(along);
        const input: RideViewInput = { ...points, direction: startOffset(1), fov: FOV, aspect: width / height, safe: SAFE, maxDistance: 120 };
        const view = rideView(input);
        expect(view.distance).toBeGreaterThanOrEqual(OPENING_DISTANCE);
        const camera = new PerspectiveCamera(FOV, width / height, 0.05, 1000);
        const offset = startOffset(view.distance);
        const target = new Vector3(view.target.x, 0, view.target.z);
        camera.position.copy(target).add(new Vector3(offset.x, offset.y, offset.z));
        camera.lookAt(target);
        camera.updateMatrixWorld();
        for (const p of [...points.train, ...points.flag]) {
          const seen = new Vector3(p.x, p.y, p.z).project(camera);
          expect(seen.x).toBeGreaterThanOrEqual(SAFE.left);
          expect(seen.x).toBeLessThanOrEqual(SAFE.right);
          expect(seen.y).toBeGreaterThanOrEqual(SAFE.bottom);
          expect(seen.y).toBeLessThanOrEqual(SAFE.top);
        }
      });
    }
  }

  it('comes closer as the train nears the flag, never nearer than the opening view', () => {
    const at = (along: number): number => rideView({ ...scene(along), direction: startOffset(1), fov: FOV, aspect: 1.6, safe: SAFE }).distance;
    expect(at(10)).toBeLessThan(at(0));
    expect(at(13)).toBeGreaterThanOrEqual(OPENING_DISTANCE);
  });
});
