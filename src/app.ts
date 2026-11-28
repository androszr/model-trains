import { Color, PCFShadowMap, PerspectiveCamera, Scene, Timer, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { canChangeWagons, changeWagons } from './drive/consist';
import { attachThrottleControls, attachTrainControls, attachWagonControls } from './drive/controls';
import {
  anyCameraKeyHeld,
  applyCameraKeyStep,
  cameraActionForKey,
  cameraKeyStep,
  createHeldCameraKeys,
  pressCameraKey,
  releaseAllCameraKeys,
  releaseCameraKeyForEvent,
  releasesAllHeldKeys,
} from './render/cameraKeys';
import { applyCameraInput, blendOffset, ease, type Offset, RESET_SECONDS, startOffset } from './render/cameraInput';
import { createSoundCues, stepSoundCues } from './sound/cues';
import { attachSoundControls } from './sound/controls';
import { createSoundPlayer } from './sound/player';
import { cameraPoseSlot, type CameraPose, createSaveTimer, readSetting, trackPose, stepSaveTimer, writeSetting } from './drive/session';
import { type KeyValueStore, safeStore } from './drive/storage';
import { loadedConfig, type TrainLoad, travelGradient } from './drive/load';
import { DEFAULT_TIMETABLE_CONFIG, createTimetable, stepTimetable } from './drive/timetable';
import { attachTimetablePanel, NO_TIMETABLE_ELEMENTS, type TimetableElements } from './drive/timetablePanel';
import { DEFAULT_TRAIN_KIND, type TrainKind } from './drive/train';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG, stepThrottle, throttleEffort, throttlePhase } from './drive/throttle';
import { findCrossings, placeCrossing } from './render/crossing';
import {
  applyDaylight,
  collectGlow,
  createDaylight,
  cycleTimeOfDay,
  paintDaylightButtons,
  shownTimeOfDay,
  startCycle,
  stepDaylight,
  stopCycle,
  type TimeOfDay,
  unlitBrightness,
} from './render/daylight';
import { flickerFirebox } from './render/engineGlow';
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
import { setTrainLamps } from './render/lamps';
import { chimneyTop, findLocomotive, LOCOMOTIVE_LENGTH, LOCOMOTIVE_WHEEL_RADIUS, placeLocomotive, placeRods } from './render/locomotive';
import { PALETTE } from './render/palette';
import { buildSmoke, placeSmoke } from './render/smoke';
import { buildPeople } from './render/people';
import { buildWaiting } from './render/waiting';
import { RAIL_TOP } from './render/track';
import { clampCameraPose, closeLimits, closestZoom, computeViewport, farPlane, fitDistance, liftOffset, MAX_POLAR_ANGLE, panLimit, polarLimit } from './render/viewport';
import { buildCoaches } from './render/coaches';
import { buildWagons, placeWagons, WAGON_WHEEL_RADIUS } from './render/wagons';
import { spinWheels } from './render/wheels';
import { buildWorld } from './render/world';
import { barriersWanted, createCrossingState, crossingSpan, levelCrossings, stepCrossing, trainExtent } from './track/crossings';
import { boardSize } from './track/geometry';
import { stationSpan, stationsOf, trainAtPlatform } from './track/stations';
import { hillClearance } from './track/hill';
import { advanceDistance, signedStep } from './track/motion';
import { buildLoopPath } from './track/path';
import { createSlack, SLACK_MAX, stepSlack, wagonSteps } from './track/slack';
import { createSmoke, stepSmoke } from './track/smoke';
import type { Layout } from './track/types';
import { COUPLING_GAP, MAX_WAGON_COUNT, WAGON_COUNT, WAGON_LENGTH, wagonPoses } from './track/wagons';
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
 * Both shells also share the throttle panel and its wagon row; they differ only in whether a
 * tap or a click presses its buttons. The orbit controls never listen to the
 * keyboard; the camera keys (`cameraKeys.ts`: + - zoom, Q E turn, I J K L
 * slide, 0 reset) are applied here by writing target and position, and the
 * throttle's keys drive the engine — the two sets are disjoint.
 * The Whistle button (in the throttle panel) and the Mute button (in the view
 * row) are the same elements for tap and click; sound stays silent until the
 * first click, tap or key press anywhere on the page.
 * Throws when the browser cannot create a WebGL context. Returns `dispose`.
 */
export function startApp(
  canvas: HTMLCanvasElement,
  layout: Layout,
  ui: {
    throttle: HTMLElement | null;
    readout: HTMLElement | null;
    resetView?: HTMLElement | null;
    timeOfDay?: HTMLElement | null;
    runDay?: HTMLElement | null;
    followTrain?: HTMLElement | null;
    mute?: HTMLElement | null;
    train?: HTMLElement | null;
    wagons?: HTMLElement | null;
    wagonsReadout?: HTMLElement | null;
    timetable?: TimetableElements;
    /** Where the view is remembered between visits; none means nothing is saved. */
    store?: KeyValueStore;
  } = { throttle: null, readout: null },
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
  // Built at the longest train; the chosen length shows the first `wagonCount` and hides the rest.
  const wagons = buildWagons(MAX_WAGON_COUNT);
  // The chimney's puffs live in the same frame, so they stay where they were born.
  const smoke = buildSmoke();
  const coaches = buildCoaches(MAX_WAGON_COUNT);
  if (path && locomotive) world.add(wagons, coaches, smoke);
  let trainKind: TrainKind = DEFAULT_TRAIN_KIND;
  const consistFor = (kind: TrainKind) => (kind === 'passenger' ? coaches : wagons);
  const showConsist = (kind: TrainKind): void => {
    wagons.visible = kind === 'freight';
    coaches.visible = kind === 'passenger';
  };
  showConsist(trainKind);
  // Every glow part, found once: the running day relights them every frame without searching the scene.
  const glow = collectGlow(world);
  // Each level crossing keeps its own barrier state; one the loop does not reach is left alone.
  const crossingInfo = levelCrossings(layout);
  const crossings = findCrossings(world).flatMap((group) => {
    const info = crossingInfo.find((c) => c.id === group.name);
    const span = info ? crossingSpan(layout, info) : undefined;
    return span ? [{ group, span, state: createCrossingState() }] : [];
  });
  // The people at the stations share the world's board space; they are posed each frame from the page's age.
  const people = buildPeople(layout);
  world.add(people.group);
  // The people the timetable says are waiting: a pool per station of which the first `waiting` show.
  const waitingFigures = buildWaiting(layout, DEFAULT_TIMETABLE_CONFIG.platformCapacity);
  world.add(waitingFigures.group);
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
  // The view left last visit, or undefined; applied once, on the first frame, inside today's limits.
  const store = ui.store ?? safeStore(null);
  const remembered = readSetting(store, cameraPoseSlot);

  const resize = (): void => {
    const view = computeViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    renderer.setPixelRatio(view.pixelRatio);
    renderer.setSize(view.width, view.height, false);

    const fit = fitDistance(size.width, size.depth, FOV_DEGREES, view.aspect) * FRAME_PADDING;
    controls.maxDistance = fit * 2;
    // Never closer than the floor, so `polarLimit` can always hold the height,
    // and the floor high enough that the near clip never cuts into the hill.
    const close = closeLimits(closestZoom(boardRadius, controls.maxDistance), hillTop, FOV_DEGREES, view.aspect, controls.maxDistance);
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
    if (framed === 0 && remembered) {
      // A remembered view, pulled back inside the limits just computed.
      const pose = clampCameraPose(remembered, {
        panLimit: controls.maxTargetRadius,
        minDistance: controls.minDistance,
        maxDistance: controls.maxDistance,
        clearance,
      });
      controls.target.set(pose.target.x, pose.target.y, pose.target.z);
      offset.set(pose.offset.x, pose.offset.y, pose.offset.z);
    } else if (framed === 0 || offset.lengthSq() === 0) {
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
  const heldKeys = createHeldCameraKeys();
  const resetView = (): void => {
    // A reset stops any held movement, or it would resume when the glide ends.
    releaseAllCameraKeys(heldKeys);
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

  // Camera keys: a held key moves the view steadily every frame. A press
  // cancels a glide, like a drag does; 0 is the Reset view button's glide.
  const onCameraKeyDown = (event: KeyboardEvent): void => {
    if (releasesAllHeldKeys(event, 'keydown')) releaseAllCameraKeys(heldKeys);
    const action = cameraActionForKey(event);
    if (!action) return;
    event.preventDefault();
    if (action === 'reset') {
      resetView();
      return;
    }
    cancelGlide();
    // A key pan is the person taking the view, the same as a drag; turning and zooming keep following.
    if (action.startsWith('pan-')) setFollowing(false);
    pressCameraKey(heldKeys, action, event.code);
  };
  // No filters on release: a Shift let go before = must still release zoom-in.
  const onCameraKeyUp = (event: KeyboardEvent): void => {
    if (releasesAllHeldKeys(event, 'keyup')) releaseAllCameraKeys(heldKeys);
    else releaseCameraKeyForEvent(heldKeys, event);
  };
  const onWindowBlur = (): void => releaseAllCameraKeys(heldKeys);
  window.addEventListener('keydown', onCameraKeyDown);
  window.addEventListener('keyup', onCameraKeyUp);
  window.addEventListener('blur', onWindowBlur);

  // Day, dusk or night, each step fading over DUSK_SECONDS; Run the day moves
  // the light by itself. Nothing is remembered between visits. The first frame
  // is drawn at day, which is the picture the scene is built with.
  let daylight = createDaylight();
  let shownBlend = Number.NaN;
  let paintedTimeOfDay: TimeOfDay | null = null;
  // The label always comes from the state, so it cannot disagree with it.
  const paintTimeOfDay = (): void => {
    paintedTimeOfDay = paintDaylightButtons(daylight, ui.timeOfDay, ui.runDay);
  };
  const onTimeOfDayClick = (event: MouseEvent): void => {
    daylight = cycleTimeOfDay(daylight);
    paintTimeOfDay();
    // As with Reset view: a mouse click hands focus back so Space still stops the engine.
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  const onRunDayClick = (event: MouseEvent): void => {
    daylight = daylight.running ? stopCycle(daylight) : startCycle(daylight);
    paintTimeOfDay();
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  // A hot reload re-runs this on the same page; the view starts unfollowed.
  ui.followTrain?.setAttribute('aria-pressed', 'false');
  // The page survives a hot reload; the scene starts at day, so the buttons must too.
  paintTimeOfDay();
  ui.timeOfDay?.addEventListener('click', onTimeOfDayClick);
  ui.runDay?.addEventListener('click', onRunDayClick);

  // The throttle starts stopped and facing forward on every visit; nothing is
  // saved. Its one output is the signed speed, in cells per second.
  let throttle = createThrottle();
  const throttleUi = attachThrottleControls(ui.throttle, ui.readout, (action) => {
    throttle = applyAction(throttle, action);
    throttleUi.render(throttle);
  });
  throttleUi.render(throttle);

  // Synthesized in the browser, silent until the first gesture. The mute flag
  // lives in memory only and starts unmuted.
  const player = createSoundPlayer(() => new AudioContext());
  let muted = false;
  let cueState = createSoundCues();
  const soundUi = attachSoundControls(ui.throttle, ui.mute ?? null, {
    onAction: (action) => {
      if (action === 'whistle') {
        player.whistle();
        return;
      }
      muted = !muted;
      player.setMuted(muted);
      soundUi.render(muted);
    },
    onUnlock: () => player.unlock(),
    // A browser with no Web Audio counts as settled, so the unlock listeners go.
    isRunning: () => player.running || player.unavailable,
    onHidden: () => player.suspend(),
    onVisible: () => player.resume(),
  });
  soundUi.render(muted);
  // Only the chosen consist is placed and spun; a switch keeps distance,
  // speed, wheel angles and slack, so it is seamless.
  const trainUi = attachTrainControls(ui.train ?? null, (kind) => {
    trainKind = kind;
    showConsist(kind);
    trainUi.render(kind);
  });
  trainUi.render(trainKind);
  // The train's length, chosen on screen and changed only while stopped, so
  // every coupling is at rest. The wheel
  // angles of wagons that stay are kept.
  let wagonCount = WAGON_COUNT;
  const wagonsUi = attachWagonControls(ui.wagons ?? null, ui.wagonsReadout ?? null, (change) => {
    const next = changeWagons(wagonCount, change, throttle);
    if (next === wagonCount) return;
    wagonCount = next;
    // Keep each coupling's gap (and the slack's speed and pull); a new last coupling starts at rest.
    slack = { ...slack, extraGaps: Array.from({ length: next }, (_, k) => slack.extraGaps[k] ?? 0) };
    wagonWheelAngles = Array.from({ length: next }, (_, k) => wagonWheelAngles[k] ?? 0);
  }, ui.throttle);

  // Each frame steps the throttle, moves the engine by its speed, turns every
  // wheel by the distance it rolled (and moves the engine's side rods on its
  // wheel angle) and steps the coupling slack, puffs smoke from the chimney
  // on the wheel's beats (`stepSmoke`, then `placeSmoke`), then places
  // the wagons on the stretched gaps. The browser suspends the animation loop
  // while the tab is hidden; on the way back `stepThrottle`, `advanceDistance`
  // and `stepSlack` each cap the long gap, so the engine neither lurches to a
  // new speed nor jumps round the loop.
  const timer = new Timer();
  let distance = 0;
  let locoWheelAngle = 0;
  // One angle per wagon: while a coupling stretches, the wagons behind it roll
  // less than the engine, and their wheels turn only by what they rolled.
  let wagonWheelAngles = new Array<number>(wagonCount).fill(0);
  let slack = createSlack(wagonCount);
  let smokeState = createSmoke();
  let smokeBrightness = 1;
  // The view is written once it has held still for a moment, and when the page is hidden.
  let saveTimer = createSaveTimer();
  // `lastPose` is the view last judged to have moved (so slow drift adds up); `latestPose` is where it is now.
  let lastPose: CameraPose | undefined = remembered;
  let latestPose: CameraPose | undefined;
  const currentPose = (): CameraPose => ({
    target: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
    offset: { x: camera.position.x - controls.target.x, y: camera.position.y - controls.target.y, z: camera.position.z - controls.target.z },
  });
  const onPageHide = (): void => {
    if (!saveTimer.dirty || !latestPose) return;
    writeSetting(store, cameraPoseSlot, latestPose);
    saveTimer = { ...saveTimer, dirty: false };
  };
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') onPageHide();
  };
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibility);
  // The track is level everywhere today, so the slope under the engine is 0. The "climbing stretch" follow-up card replaces this constant with a lookup along the path at the engine's distance.
  const slopeUnderEngine = 0;
  // The timetable starts fresh on every visit; nothing is saved.
  const station = stationsOf(layout)[0];
  const span = station ? stationSpan(layout, station) : undefined;
  let timetable = createTimetable(DEFAULT_TIMETABLE_CONFIG);
  const timetableUi = attachTimetablePanel(ui.timetable ?? NO_TIMETABLE_ELEMENTS);
  let shownWaiting = -1;
  timetableUi.render(timetable);
  renderer.setAnimationLoop((time) => {
    // three.js hands the frame time in milliseconds; the timer turns it into
    // seconds since the previous frame.
    const dt = timer.update(time).getDelta();
    const load: TrainLoad = { wagonCount, gradient: travelGradient(slopeUnderEngine, throttle.direction) };
    const config = loadedConfig(DEFAULT_THROTTLE_CONFIG, load);
    throttle = stepThrottle(throttle, dt, config);
    if (path && locomotive) {
      const previous = distance;
      distance = advanceDistance(distance, throttle.speed, dt, path.length);
      // The distance wraps once a lap; the signed step is what was really moved.
      const step = signedStep(previous, distance, path.length);
      const angleBefore = locoWheelAngle;
      locoWheelAngle = advanceWheelAngle(locoWheelAngle, step, LOCOMOTIVE_WHEEL_RADIUS);
      // Uncapped on purpose: `stepSlack` caps it as `advanceDistance` does.
      const nextSlack = stepSlack(slack, step, dt);
      const rolled = wagonSteps(step, slack.extraGaps, nextSlack.extraGaps);
      wagonWheelAngles = rolled.map((moved, k) => advanceWheelAngle(wagonWheelAngles[k] ?? 0, moved, WAGON_WHEEL_RADIUS));
      // Cues read the previous slack and the new one, so this runs before the swap.
      const sound = stepSoundCues(cueState, {
        step,
        dt,
        speed: throttle.speed,
        topSpeed: DEFAULT_THROTTLE_CONFIG.topSpeed,
        phase: throttlePhase(throttle),
        wheelRadius: LOCOMOTIVE_WHEEL_RADIUS,
        gapsBefore: slack.extraGaps,
        gapsAfter: nextSlack.extraGaps,
        slackMax: SLACK_MAX,
      });
      cueState = sound.state;
      player.play(sound.cues);
      slack = nextSlack;
      // Barriers follow the train's whole length and its direction of travel (not the signed
      // step, which is 0 while stopped: a train standing on the crossing keeps the arms down).
      const extent = trainExtent(distance, LOCOMOTIVE_LENGTH, wagonCount, WAGON_LENGTH, COUPLING_GAP, slack.extraGaps);
      const heading = throttle.direction === 'forward' ? 1 : -1;
      for (const crossing of crossings) {
        crossing.state = stepCrossing(crossing.state, barriersWanted(crossing.span, extent, heading, path.length), dt);
        placeCrossing(crossing.group, crossing.state);
      }
      const pose = path.poseAt(distance);
      placeLocomotive(locomotive, pose);
      spinWheels(locomotive, locoWheelAngle);
      placeRods(locomotive, locoWheelAngle);
      // Beats count from the wheel's angle before it wrapped, plus how far it turned.
      smokeState = stepSmoke(smokeState, {
        source: chimneyTop(pose),
        wheelAngle: angleBefore,
        turned: step / LOCOMOTIVE_WHEEL_RADIUS,
        effort: throttleEffort(throttle, config),
        dt,
      });
      placeSmoke(smoke, smokeState, smokeBrightness);
      // The engine is placed by its centre; the first coupling hangs off its
      // rear buffer. `wagonPoses` wraps the distance round the loop itself.
      const locoRearDistance = distance - LOCOMOTIVE_LENGTH / 2;
      const consist = consistFor(trainKind);
      placeWagons(consist, wagonPoses(path, locoRearDistance, wagonCount, slack.extraGaps), RAIL_TOP);
      consist.children.forEach((wagon, k) => spinWheels(wagon, wagonWheelAngles[k] ?? 0));
      setTrainLamps(locomotive, consist, throttle.direction);
      // `extent` is both ends of the train, from the same gap sum the wagons are placed by.
      timetable = stepTimetable(
        timetable,
        dt,
        {
          atPlatform: !!span && trainAtPlatform(span, extent.front, extent.rear, path.length),
          stopped: throttle.speed === 0,
          passengerTrain: trainKind === 'passenger',
          coachCount: wagonCount,
        },
        DEFAULT_TIMETABLE_CONFIG,
      );
      timetableUi.render(timetable);
      if (timetable.waiting !== shownWaiting) {
        shownWaiting = timetable.waiting;
        waitingFigures.setCount(shownWaiting);
      }
    }
    people.place(timer.getElapsed());
    waitingFigures.place(timer.getElapsed());
    throttleUi.render(throttle);
    if (anyCameraKeyHeld(heldKeys)) {
      const step = cameraKeyStep(heldKeys, dt);
      const keyOffset = camera.position.clone().sub(controls.target);
      const next = applyCameraKeyStep(step, controls.target, keyOffset, {
        minDistance: controls.minDistance,
        maxDistance: controls.maxDistance,
        targetRadius: controls.maxTargetRadius,
      });
      controls.target.set(next.target.x, controls.target.y, next.target.z);
      camera.position.set(
        controls.target.x + next.offset.x,
        controls.target.y + next.offset.y,
        controls.target.z + next.offset.z,
      );
    }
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
    daylight = stepDaylight(daylight, dt);
    if (daylight.blend !== shownBlend) {
      shownBlend = daylight.blend;
      applyDaylight(scene, world, daylight.blend, glow);
      smokeBrightness = unlitBrightness(daylight.blend);
    }
    // The firebox is the one glow part written every frame, after the fade so the fade never overwrites it.
    if (locomotive) flickerFirebox(locomotive, timer.getElapsed(), daylight.blend);
    if (shownTimeOfDay(daylight) !== paintedTimeOfDay) paintTimeOfDay();
    wagonsUi.render(wagonCount, canChangeWagons(throttle), trainKind);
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
    const viewNow = currentPose();
    // Damping nudges the view by invisible amounts for a while; only a real move restarts the wait.
    const tracked = trackPose(lastPose, viewNow);
    const stepped = stepSaveTimer(saveTimer, tracked.moved, dt);
    saveTimer = stepped.timer;
    lastPose = tracked.anchor;
    latestPose = viewNow;
    if (stepped.save) writeSetting(store, cameraPoseSlot, viewNow);
    renderer.render(scene, camera);
  });

  return () => {
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('keydown', onCameraKeyDown);
    window.removeEventListener('keyup', onCameraKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    controls.removeEventListener('start', cancelGlide);
    controls.removeEventListener('start', noteGestureStart);
    controls.removeEventListener('end', noteGestureEnd);
    canvas.removeEventListener('dblclick', resetView);
    ui.resetView?.removeEventListener('click', onResetClick);
    ui.timeOfDay?.removeEventListener('click', onTimeOfDayClick);
    ui.runDay?.removeEventListener('click', onRunDayClick);
    ui.followTrain?.removeEventListener('click', onFollowClick);
    window.removeEventListener('keydown', onViewKeyDown);
    throttleUi.dispose();
    timetableUi.dispose();
    soundUi.dispose();
    player.dispose();
    trainUi.dispose();
    wagonsUi.dispose();
    timer.dispose();
    controls.dispose();
    renderer.dispose();
  };
}
