import { Color, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createLights } from './render/lights';
import { findLocomotive, LOCOMOTIVE_LENGTH, LOCOMOTIVE_WHEEL_RADIUS, placeLocomotive } from './render/locomotive';
import { PALETTE } from './render/palette';
import { RAIL_TOP } from './render/track';
import { computeViewport, farPlane, fitDistance, nearPlane, panLimit } from './render/viewport';
import { buildWagons, placeWagons, WAGON_WHEEL_RADIUS } from './render/wagons';
import { spinWheels } from './render/wheels';
import { buildWorld } from './render/world';
import { boardSize } from './track/geometry';
import { advanceDistance, LOCOMOTIVE_SPEED, signedStep } from './track/motion';
import { buildLoopPath } from './track/path';
import { createSlack, stepSlack, wagonSteps } from './track/slack';
import type { Layout } from './track/types';
import { WAGON_COUNT, wagonPoses } from './track/wagons';
import { advanceWheelAngle } from './track/wheels';

const FOV_DEGREES = 45;
/** The camera's starting elevation above the table, looking from the south. */
const START_ELEVATION = (50 * Math.PI) / 180;
/** Room left around the board when framing it. */
const FRAME_PADDING = 1.1;

/**
 * Draws `layout` on `canvas` and keeps it interactive. Mobile and desktop
 * share this one canvas and scene tree; they differ only in input (mouse
 * drag, wheel and right-drag pan, or one-finger orbit and two-finger pinch
 * and pan — the controls' own handling) and in viewport, both handled here.
 * Throws when the browser cannot create a WebGL context. Returns `dispose`.
 */
export function startApp(canvas: HTMLCanvasElement, layout: Layout): () => void {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = new Color(PALETTE.sky);
  const size = boardSize(layout);
  const path = buildLoopPath(layout);
  const world = buildWorld(layout);
  const locomotive = findLocomotive(world);
  // The wagons share the engine's parent, so their board-space poses line up.
  // No loop means no engine, and then no wagons either.
  const wagons = buildWagons();
  if (path && locomotive) world.add(wagons);
  scene.add(world, ...createLights(size));

  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.05, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.target.set(0, 0, 0);
  // Just under a quarter turn from straight down: never under the table.
  controls.maxPolarAngle = Math.PI / 2 - 0.08;
  // Pans slide the target across the table plane (never up or down), and the
  // target stays inside the circle that fits within the board, measured from
  // `controls.cursor` — the origin, the board's centre. The centre of the
  // screen is therefore always over the table: right-drag or a two-finger pan
  // can neither lose the board nor drop the view under the table.
  controls.screenSpacePanning = false;
  controls.cursor.set(0, 0, 0);
  controls.maxTargetRadius = panLimit(size.width, size.depth);

  const boardRadius = Math.hypot(size.width, size.depth) / 2;
  let framed = 0;

  const resize = (): void => {
    const view = computeViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    renderer.setPixelRatio(view.pixelRatio);
    renderer.setSize(view.width, view.height, false);

    const fit = fitDistance(size.width, size.depth, FOV_DEGREES, view.aspect) * FRAME_PADDING;
    controls.minDistance = Math.max(0.6, boardRadius * 0.25);
    controls.maxDistance = fit * 2;
    camera.aspect = view.aspect;
    // Both clips follow the board: full zoom-out never cuts its far edge, and
    // the near clip is pushed out as far as the closest zoom allows so the
    // depth buffer can still separate the thin layers of the table far away.
    camera.near = nearPlane(controls.minDistance);
    camera.far = farPlane(controls.maxDistance, boardRadius);
    camera.updateProjectionMatrix();
    const offset = camera.position.clone().sub(controls.target);
    if (framed === 0 || offset.lengthSq() === 0) {
      // First frame: from the south and above, the whole board in view.
      offset.copy(new Vector3(0, Math.sin(START_ELEVATION), Math.cos(START_ELEVATION))).multiplyScalar(fit);
    } else {
      // Keep the person's zoom relative to the new framing, so a phone
      // turning to portrait still shows the whole board.
      offset.multiplyScalar(fit / framed);
    }
    const distance = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length()));
    camera.position.copy(controls.target).add(offset.setLength(distance));
    framed = fit;
    controls.update();
  };

  resize();
  window.addEventListener('resize', resize);
  // Each frame moves the engine, turns every wheel by the distance it rolled
  // and steps the coupling slack, then places the wagons on the stretched
  // gaps. The browser suspends the animation loop while the tab is hidden; on
  // the way back `advanceDistance` and `stepSlack` both cap the long gap at
  // `MAX_STEP_SECONDS`, so the train resumes where it was instead of jumping
  // round the loop.
  let lastTime: number | undefined;
  let distance = 0;
  let locoWheelAngle = 0;
  // One angle per wagon: while a coupling stretches, the wagons behind it roll
  // less than the engine, and their wheels turn only by what they rolled.
  let wagonWheelAngles = new Array<number>(WAGON_COUNT).fill(0);
  let slack = createSlack();
  renderer.setAnimationLoop((time) => {
    if (path && locomotive) {
      // three.js hands the frame time in milliseconds; the first frame has no
      // previous one, so it counts as no time at all.
      const elapsed = lastTime === undefined ? 0 : (time - lastTime) / 1000;
      const previous = distance;
      distance = advanceDistance(distance, LOCOMOTIVE_SPEED, elapsed, path.length);
      // The distance wraps once a lap; the signed step is what was really moved.
      const step = signedStep(previous, distance, path.length);
      locoWheelAngle = advanceWheelAngle(locoWheelAngle, step, LOCOMOTIVE_WHEEL_RADIUS);
      // Uncapped on purpose: `stepSlack` caps it as `advanceDistance` does.
      const nextSlack = stepSlack(slack, step, elapsed);
      const rolled = wagonSteps(step, slack.extraGaps, nextSlack.extraGaps);
      wagonWheelAngles = rolled.map((moved, k) => advanceWheelAngle(wagonWheelAngles[k] ?? 0, moved, WAGON_WHEEL_RADIUS));
      slack = nextSlack;
      placeLocomotive(locomotive, path.poseAt(distance));
      spinWheels(locomotive, locoWheelAngle);
      // The engine is placed by its centre; the first coupling hangs off its
      // rear buffer. `wagonPoses` wraps the distance round the loop itself.
      const locoRearDistance = distance - LOCOMOTIVE_LENGTH / 2;
      placeWagons(wagons, wagonPoses(path, locoRearDistance, WAGON_COUNT, slack.extraGaps), RAIL_TOP);
      wagons.children.forEach((wagon, k) => spinWheels(wagon, wagonWheelAngles[k] ?? 0));
    }
    lastTime = time;
    controls.update();
    renderer.render(scene, camera);
  });

  return () => {
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', resize);
    controls.dispose();
    renderer.dispose();
  };
}
