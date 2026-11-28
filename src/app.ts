import { Color, PCFShadowMap, PerspectiveCamera, Scene, Timer, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { attachThrottleControls } from './drive/controls';
import { applyCameraInput, blendOffset, ease, type Offset, RESET_SECONDS, startOffset } from './render/cameraInput';
import { loadedConfig, type TrainLoad, travelGradient } from './drive/load';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG, stepThrottle } from './drive/throttle';
import {
  carryCamera,
  clampToBoard,
  engineWorldPoint,
  followKeyPressed,
  followReleased,
  followStarted,
  gestureEnded,
  gestureStarted,
  NO_GESTURE,
  releaseRadius,
  rideTarget,
} from './render/follow';
import { createLights } from './render/lights';
import { findLocomotive, LOCOMOTIVE_LENGTH, LOCOMOTIVE_WHEEL_RADIUS, placeLocomotive, placeRods } from './render/locomotive';
import { PALETTE } from './render/palette';
import { RAIL_TOP } from './render/track';
import { closeLimits, computeViewport, farPlane, fitDistance, liftOffset, MAX_POLAR_ANGLE, panLimit, polarLimit } from './render/viewport';
import { buildWagons, placeWagons, WAGON_WHEEL_RADIUS } from './render/wagons';
import { spinWheels } from './render/wheels';
import { buildWorld } from './render/world';
import { boardSize } from './track/geometry';
import { hillClearance } from './track/hill';
import { advanceDistance, signedStep } from './track/motion';
import { buildLoopPath } from './track/path';
import { createSlack, stepSlack, wagonSteps } from './track/slack';
import type { Layout } from './track/types';
import { WAGON_COUNT, wagonPoses } from './track/wagons';
import { advanceWheelAngle } from './track/wheels';

const FOV_DEGREES = 45;
/** Room left around the board when framing it. */
const FRAME_PADDING = 1.1;

/**
 * Draws `layout` on `canvas` and keeps it interactive. Mobile and desktop
 * share this one canvas and scene tree; they differ only in input (drag to
 * slide the table, right-drag or Shift-drag to turn it, wheel to zoom toward
 * the pointer; or one finger to slide, two to turn and pinch — the gesture
 * map is `cameraInput.ts`) and in viewport, both handled here. A double-click
 * or the Reset view button glides back to the starting view.
 * Follow train (button or F) keeps the orbit target on the engine; a pan,
 * Reset view or a double-click lets go. Only a gesture begun after following
 * started, or one still held when it started, counts as a pan: the damped
 * tail of one already let go is ridden out.
 * Both shells also share the throttle panel; they differ only in whether a
 * tap or a click presses its buttons. The orbit controls never listen to the
 * keyboard: the keys drive the engine, never the view.
 * Throws when the browser cannot create a WebGL context. Returns `dispose`.
 */
export function startApp(
  canvas: HTMLCanvasElement,
  layout: Layout,
  ui: { throttle: HTMLElement | null; readout: HTMLElement | null; resetView?: HTMLElement | null; followTrain?: HTMLElement | null } = { throttle: null, readout: null },
): () => void {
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
  applyCameraInput(controls);
  controls.target.set(0, 0, 0);
  // Just under a quarter turn from straight down: never under the table.
  // Tightened every frame near a hill (see the animation loop).
  controls.maxPolarAngle = MAX_POLAR_ANGLE;
  // Pans slide the target across the table plane (never up or down), and the
  // target stays inside the circle that fits within the board, measured from
  // `controls.cursor` — the origin, the board's centre. The centre of the
  // screen is therefore always over the table: right-drag or a two-finger pan
  // can neither lose the board nor drop the view under the table.
  controls.cursor.set(0, 0, 0);
  controls.maxTargetRadius = panLimit(size.width, size.depth);

  const boardRadius = Math.hypot(size.width, size.depth) / 2;
  // Just over the hill's peak, or 0. The camera's own floor (`clearance`,
  // set in `resize`) adds the near clip's reach on top, which depends on the
  // window's aspect.
  const hillTop = hillClearance(layout);
  let clearance = 0;
  let framed = 0;

  const resize = (): void => {
    const view = computeViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    renderer.setPixelRatio(view.pixelRatio);
    renderer.setSize(view.width, view.height, false);

    const fit = fitDistance(size.width, size.depth, FOV_DEGREES, view.aspect) * FRAME_PADDING;
    controls.maxDistance = fit * 2;
    // Never closer than the floor, so `polarLimit` can always hold the height,
    // and the floor high enough that the near clip never cuts into the hill.
    const close = closeLimits(Math.max(0.6, boardRadius * 0.25), hillTop, FOV_DEGREES, view.aspect, controls.maxDistance);
    controls.minDistance = close.minDistance;
    clearance = close.clearance;
    camera.aspect = view.aspect;
    // Both clips follow the board: full zoom-out never cuts its far edge, and
    // the near clip is pushed out as far as the closest zoom allows so the
    // depth buffer can still separate the thin layers of the table far away.
    camera.near = close.near;
    camera.far = farPlane(controls.maxDistance, boardRadius);
    camera.updateProjectionMatrix();
    const offset = camera.position.clone().sub(controls.target);
    if (framed === 0 || offset.lengthSq() === 0) {
      // First frame: from the south and above, the whole board in view.
      const start = startOffset(fit);
      offset.set(start.x, start.y, start.z);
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

  // Back to the starting view, gliding rather than jumping so the person can
  // see where they were. Any new drag, pinch or wheel cancels the glide.
  let glide: { fromTarget: Vector3; fromOffset: Offset; elapsed: number } | null = null;
  // Follow train: while on, the target rides the engine; the camera keeps its
  // offset so turning and zooming still work. Zoom-to-cursor is off (it moves
  // the target, which would read as a pan) and the target radius is lifted so
  // the controls do not pull the target off the engine at the loop's corners.
  let following = false;
  let followedTarget: Vector3 | null = null;
  // Where the engine was last followed frame; null on the first, so joining adds no jump.
  let previousEngine: Vector3 | null = null;
  // Whether a drag, pinch or wheel is under way, and whether one began (or was
  // still held) since following started; only then can a target that moved
  // mean the person took over.
  let gesture = NO_GESTURE;
  const setFollowing = (on: boolean): void => {
    following = on;
    ui.followTrain?.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) {
      glide = null;
      previousEngine = null;
      gesture = followStarted(gesture);
      controls.zoomToCursor = false;
      controls.maxTargetRadius = boardRadius;
    } else {
      followedTarget = null;
      controls.zoomToCursor = true;
      controls.maxTargetRadius = releaseRadius(controls.maxTargetRadius, panLimit(size.width, size.depth), controls.target.distanceTo(controls.cursor));
    }
  };
  const resetView = (): void => {
    setFollowing(false);
    const offset = camera.position.clone().sub(controls.target);
    glide = { fromTarget: controls.target.clone(), fromOffset: { x: offset.x, y: offset.y, z: offset.z }, elapsed: 0 };
  };
  const cancelGlide = (): void => {
    glide = null;
  };
  controls.addEventListener('start', cancelGlide);
  const noteGestureStart = (): void => {
    gesture = gestureStarted();
  };
  const noteGestureEnd = (): void => {
    gesture = gestureEnded(gesture);
  };
  controls.addEventListener('start', noteGestureStart);
  controls.addEventListener('end', noteGestureEnd);
  canvas.addEventListener('dblclick', resetView);
  // A mouse click must not leave the button focused: Space stops the engine,
  // and with the button focused it would press the button instead. A
  // keyboard press (detail 0) keeps focus where the person put it.
  const onResetClick = (event: MouseEvent): void => {
    resetView();
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  ui.resetView?.addEventListener('click', onResetClick);
  const onFollowClick = (event: MouseEvent): void => {
    setFollowing(!following);
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  ui.followTrain?.addEventListener('click', onFollowClick);
  const onViewKeyDown = (event: KeyboardEvent): void => {
    if (!followKeyPressed(event)) return;
    event.preventDefault();
    setFollowing(!following);
  };
  window.addEventListener('keydown', onViewKeyDown);

  // The throttle starts stopped and facing forward on every visit; nothing is
  // saved. Its one output is the signed speed, in cells per second.
  let throttle = createThrottle();
  const throttleUi = attachThrottleControls(ui.throttle, ui.readout, (action) => {
    throttle = applyAction(throttle, action);
    throttleUi.render(throttle);
  });
  throttleUi.render(throttle);

  // Each frame steps the throttle, moves the engine by its speed, turns every
  // wheel by the distance it rolled (and moves the engine's side rods on its
  // wheel angle) and steps the coupling slack, then places
  // the wagons on the stretched gaps. The browser suspends the animation loop
  // while the tab is hidden; on the way back `stepThrottle`, `advanceDistance`
  // and `stepSlack` each cap the long gap, so the engine neither lurches to a
  // new speed nor jumps round the loop.
  const timer = new Timer();
  let distance = 0;
  let locoWheelAngle = 0;
  // One angle per wagon: while a coupling stretches, the wagons behind it roll
  // less than the engine, and their wheels turn only by what they rolled.
  let wagonWheelAngles = new Array<number>(WAGON_COUNT).fill(0);
  let slack = createSlack();
  // The track is level everywhere today, so the slope under the engine is 0. The "climbing stretch" follow-up card replaces this constant with a lookup along the path at the engine's distance.
  const slopeUnderEngine = 0;
  renderer.setAnimationLoop((time) => {
    // three.js hands the frame time in milliseconds; the timer turns it into
    // seconds since the previous frame.
    const dt = timer.update(time).getDelta();
    const load: TrainLoad = { wagonCount: WAGON_COUNT, gradient: travelGradient(slopeUnderEngine, throttle.direction) };
    throttle = stepThrottle(throttle, dt, loadedConfig(DEFAULT_THROTTLE_CONFIG, load));
    if (path && locomotive) {
      const previous = distance;
      distance = advanceDistance(distance, throttle.speed, dt, path.length);
      // The distance wraps once a lap; the signed step is what was really moved.
      const step = signedStep(previous, distance, path.length);
      locoWheelAngle = advanceWheelAngle(locoWheelAngle, step, LOCOMOTIVE_WHEEL_RADIUS);
      // Uncapped on purpose: `stepSlack` caps it as `advanceDistance` does.
      const nextSlack = stepSlack(slack, step, dt);
      const rolled = wagonSteps(step, slack.extraGaps, nextSlack.extraGaps);
      wagonWheelAngles = rolled.map((moved, k) => advanceWheelAngle(wagonWheelAngles[k] ?? 0, moved, WAGON_WHEEL_RADIUS));
      slack = nextSlack;
      placeLocomotive(locomotive, path.poseAt(distance));
      spinWheels(locomotive, locoWheelAngle);
      placeRods(locomotive, locoWheelAngle);
      // The engine is placed by its centre; the first coupling hangs off its
      // rear buffer. `wagonPoses` wraps the distance round the loop itself.
      const locoRearDistance = distance - LOCOMOTIVE_LENGTH / 2;
      placeWagons(wagons, wagonPoses(path, locoRearDistance, WAGON_COUNT, slack.extraGaps), RAIL_TOP);
      wagons.children.forEach((wagon, k) => spinWheels(wagon, wagonWheelAngles[k] ?? 0));
    }
    throttleUi.render(throttle);
    if (following && path && locomotive) {
      const engine = engineWorldPoint(locomotive.position, world.position);
      const before = controls.target.clone();
      const engineNow = new Vector3(engine.x, engine.y, engine.z);
      const after = rideTarget(before, previousEngine ?? engineNow, engineNow, dt);
      previousEngine = engineNow;
      controls.target.set(after.x, after.y, after.z);
      const cam = carryCamera(camera.position, before, after);
      camera.position.set(cam.x, cam.y, cam.z);
      followedTarget = controls.target.clone();
    }
    if (glide) {
      glide.elapsed += dt;
      const t = ease(glide.elapsed / RESET_SECONDS);
      const offset = blendOffset(glide.fromOffset, startOffset(framed), t);
      controls.target.copy(glide.fromTarget).multiplyScalar(1 - t);
      camera.position.set(controls.target.x + offset.x, controls.target.y + offset.y, controls.target.z + offset.z);
      if (t >= 1) glide = null;
    }
    // The controls clamp the polar angle to this limit, but before they apply
    // the frame's zoom, so the limit set here is for last frame's distance.
    // Far out it is the plain limit.
    // After following lets go the radius shrinks back to the pan limit as the
    // target comes inside it, so the controls never snap the target inward.
    if (!following) {
      controls.maxTargetRadius = releaseRadius(controls.maxTargetRadius, panLimit(size.width, size.depth), controls.target.distanceTo(controls.cursor));
    }
    controls.maxPolarAngle = polarLimit(camera.position.distanceTo(controls.target), clearance);
    controls.update();
    // With zoom-to-cursor off, only a pan moves the target: a gesture begun
    // while following that moved it means the person took over.
    if (following && followedTarget && followReleased(gesture.sinceFollow, followedTarget, controls.target)) setFollowing(false);
    // Once following lets go the radius limit may still be wider than the
    // board's short side: keep the centre of the screen over the table.
    if (!following) {
      const inside = clampToBoard(controls.target, size.width / 2, size.depth / 2);
      if (inside.x !== controls.target.x || inside.z !== controls.target.z) {
        const cam = carryCamera(camera.position, controls.target, inside);
        camera.position.set(cam.x, cam.y, cam.z);
        controls.target.set(inside.x, inside.y, inside.z);
      }
    }
    // A zoom-in this frame may have brought the camera under the limit for
    // its new distance: lift it back before drawing, so no frame is rendered
    // inside the hill. The controls read the position afresh next update.
    const offset = camera.position.clone().sub(controls.target);
    const lifted = liftOffset(offset, clearance);
    if (lifted.y !== offset.y) {
      camera.position.set(controls.target.x + lifted.x, controls.target.y + lifted.y, controls.target.z + lifted.z);
      camera.lookAt(controls.target);
    }
    renderer.render(scene, camera);
  });

  return () => {
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', resize);
    controls.removeEventListener('start', cancelGlide);
    controls.removeEventListener('start', noteGestureStart);
    controls.removeEventListener('end', noteGestureEnd);
    canvas.removeEventListener('dblclick', resetView);
    ui.resetView?.removeEventListener('click', onResetClick);
    ui.followTrain?.removeEventListener('click', onFollowClick);
    window.removeEventListener('keydown', onViewKeyDown);
    throttleUi.dispose();
    timer.dispose();
    controls.dispose();
    renderer.dispose();
  };
}
