/**
 * The track-grades real-screen check (manual-check/2026-12-13-track-grades), made in code on the shipped map the
 * app opens with. Step 1: the shipped map is what the page opens on (and what Back to the shipped layout brings
 * back), with its hump intact through a save. Step 2: from the opening camera (`startOffset` at the fitted distance,
 * as `src/app.ts` frames it) the hump's squares are on screen and its earth bank faces outward and up, towards that
 * camera, so neither face is culled; rails and sleepers follow the slope. Step 3: Faster pressed five times from the
 * train's starting place, the frame loop as `src/app.ts` runs it, until the train has crossed the hump: the drawn
 * engine's nose rises on the climb and drops on the descent, it runs slower up and faster down than on the flat, and
 * every drawn wagon tilts the same way while on the slope. Step 4 (a phone's frame rate) and how it all looks are
 * left for a person.
 */
import { BufferAttribute, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { frameConfig, stepTrain } from './drive/driveStep';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from './drive/throttle';
import { sampleLayout, southRise } from './layouts/sample';
import { startOffset } from './render/cameraInput';
import { buildLocomotive, LOCOMOTIVE_LENGTH, placeLocomotive } from './render/locomotive';
import { buildTrack, RAIL_TOP } from './render/track';
import { fitDistance } from './render/viewport';
import { buildWagons, placeWagons } from './render/wagons';
import { boardSize, sleeperPlacements } from './track/geometry';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart } from './track/route';
import { decodeSavedLayout, encodeSavedLayout } from './track/savedLayout';
import { must } from './track/testLayouts';
import { defaultSettings } from './track/turnouts';
import { consistKinds, trainSpan, WAGON_COUNT, wagonPoses } from './track/wagons';
import { validateLayout } from './track/validate';

const hump = new Set(southRise.pieceIds);
const humpPieces = sampleLayout.pieces.filter((p) => hump.has(p.id));
const { width, depth } = boardSize(sampleLayout);
/** Board space to the world the app draws in: `buildWorld` centres the board on the origin. */
const toWorld = (x: number, y: number, z: number): Vector3 => new Vector3(x - width / 2, y, z - depth / 2);

/** The app's opening camera on a 16:9 desktop window: target at the board's centre, `startOffset` at the fitted distance. */
function openingCamera(aspect = 16 / 9): PerspectiveCamera {
  const camera = new PerspectiveCamera(45, aspect, 0.1, 500);
  const o = startOffset(fitDistance(width, depth, 45, aspect) * 1.1);
  camera.position.set(o.x, o.y, o.z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return camera;
}

describe('step 1: the page opens on the shipped map with the hump', () => {
  it('the shipped map is valid, carries the six-square hump, and keeps it through a save and reload', () => {
    expect(validateLayout(sampleLayout)).toEqual([]);
    expect(humpPieces.map((p) => p.id)).toEqual([...southRise.pieceIds]);
    const reloaded = decodeSavedLayout(encodeSavedLayout(sampleLayout));
    if (reloaded.kind !== 'layout') throw new Error(`the saved shipped map did not reload: ${reloaded.kind}`);
    const again = new Map(reloaded.layout.pieces.map((p) => [p.id, p]));
    for (const piece of humpPieces) {
      expect(must(again.get(piece.id)).level).toBe(piece.level);
      expect(must(again.get(piece.id)).rise).toBe(piece.rise);
    }
    expect(validateLayout(reloaded.layout)).toEqual([]);
  });
});

describe('step 2: the hump on its bank, from the usual view', () => {
  const track = buildTrack(sampleLayout);
  const camera = openingCamera();

  it('puts every hump square on screen from the opening camera', () => {
    for (const piece of humpPieces) {
      const ndc = toWorld(piece.col + 0.5, 0.1, piece.row + 0.5).project(camera);
      expect(Math.abs(ndc.x)).toBeLessThan(1);
      expect(Math.abs(ndc.y)).toBeLessThan(1);
      expect(ndc.z).toBeLessThan(1);
    }
  });

  it('draws the bank with every face pointing outward and up, and at least one side facing the opening camera', () => {
    const bank = must(track.getObjectByName('embankment')) as Mesh;
    const pos = bank.geometry.getAttribute('position') as BufferAttribute;
    const centreZ = 22.5;
    let facingCamera = 0;
    for (let i = 0; i < pos.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(pos, i + k)) as [Vector3, Vector3, Vector3];
      const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
      if (normal.lengthSq() < 1e-12) continue;
      normal.normalize();
      const mid = new Vector3().add(a).add(b).add(c).divideScalar(3);
      expect(normal.y).toBeGreaterThan(0);
      // The hump runs east-west along row 22: a face south of the centreline faces south (+z), one north faces north.
      expect(Math.sign(normal.z)).toBe(Math.sign(mid.z - centreZ));
      const eye = new Vector3().subVectors(camera.position, toWorld(mid.x, mid.y, mid.z));
      if (normal.dot(eye) > 0) facingCamera += 1;
    }
    expect(facingCamera).toBeGreaterThan(0);
  });

  it('lifts the sleepers on the hump to follow the slope: up to the crest, then down', () => {
    const crestOf = (id: string): number[] =>
      sleeperPlacements(must(humpPieces.find((p) => p.id === id))).map((s) => s.y ?? 0);
    const [up, , , , , down] = southRise.pieceIds;
    const rising = crestOf(must(up));
    const falling = crestOf(must(down));
    for (let i = 1; i < rising.length; i += 1) expect(must(rising[i])).toBeGreaterThan(must(rising[i - 1]));
    for (let i = 1; i < falling.length; i += 1) expect(must(falling[i])).toBeLessThan(must(falling[i - 1]));
  });
});

describe('step 3: Faster five times, round to the hump', () => {
  it('tilts the drawn engine nose-up and slows it on the climb, nose-down and quicker on the descent, wagons following', () => {
    const settings = defaultSettings(sampleLayout);
    const route = must(createRoute(sampleLayout, settings, { start: must(routeStart(sampleLayout)), margin: ROUTE_LOOKAHEAD }));
    const count = WAGON_COUNT;
    const kinds = consistKinds(count);
    const first = trainSpan(0, LOCOMOTIVE_LENGTH, count);
    let distance = placeTrain(route, settings, -first.rear, first.front);
    let throttle = createThrottle();
    for (let i = 0; i < 5; i += 1) throttle = applyAction(throttle, 'notch-up', DEFAULT_THROTTLE_CONFIG);

    const loco = buildLocomotive();
    const wagons = buildWagons(count, kinds);
    const noseRise = (object: { localToWorld(v: Vector3): Vector3; updateMatrixWorld(force?: boolean): void }): number => {
      object.updateMatrixWorld(true);
      return object.localToWorld(new Vector3(0.2, 0, 0)).y - object.localToWorld(new Vector3(-0.2, 0, 0)).y;
    };
    const climb: { speed: number; tilt: number; wagonTilts: number[] }[] = [];
    const fall: { speed: number; tilt: number; wagonTilts: number[] }[] = [];
    const flat: number[] = [];
    let seenHump = false;
    const dt = 1 / 60;
    for (let i = 0; i < 60 * 600; i += 1) {
      const reach = trainSpan(distance, LOCOMOTIVE_LENGTH, count);
      const frame = frameConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: count, kinds }, route, distance, throttle.direction);
      const ran = stepTrain({
        throttle,
        route,
        distance,
        dt,
        config: frame.config,
        settings,
        behind: distance - reach.rear,
        ahead: reach.front - distance,
        approachBraking: frame.approachBraking,
      });
      throttle = ran.throttle;
      distance = ran.distance;
      const pose = route.poseAt(distance);
      placeLocomotive(loco, pose);
      placeWagons(wagons, wagonPoses(route, distance - LOCOMOTIVE_LENGTH / 2, count, undefined, undefined), RAIL_TOP);
      const piece = route.pieceAt(distance);
      const index = southRise.pieceIds.indexOf(piece);
      const wagonTilts = wagons.children.map((w) => noseRise(w));
      if (index === 1 || index === 2) climb.push({ speed: Math.abs(throttle.speed), tilt: noseRise(loco), wagonTilts });
      if (index === 4 || index === 5) fall.push({ speed: Math.abs(throttle.speed), tilt: noseRise(loco), wagonTilts });
      if (index >= 0) seenHump = true;
      else if (!seenHump && piece === 's-south-13') flat.push(Math.abs(throttle.speed));
      if (seenHump && index < 0) break;
    }

    expect(climb.length).toBeGreaterThan(0);
    expect(fall.length).toBeGreaterThan(0);
    const flatTop = Math.max(...flat);
    expect(flatTop).toBeGreaterThan(0);
    for (const f of climb) expect(f.tilt).toBeGreaterThan(0);
    for (const f of fall) expect(f.tilt).toBeLessThan(0);
    // Visibly slower up, visibly quicker down: at least a tenth of the flat speed either way.
    expect(Math.min(...climb.map((f) => f.speed))).toBeLessThan(flatTop * 0.9);
    expect(Math.max(...fall.map((f) => f.speed))).toBeGreaterThan(flatTop * 1.1);
    // The wagons follow: some frame on the climb has every wagon nose-up, and some on the descent every wagon nose-down.
    expect(climb.some((f) => f.wagonTilts.length === count && f.wagonTilts.every((t) => t > 0))).toBe(true);
    expect(fall.some((f) => f.wagonTilts.length === count && f.wagonTilts.every((t) => t < 0))).toBe(true);
  });
});
