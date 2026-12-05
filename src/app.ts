import { Color, DirectionalLight, Group, PCFShadowMap, type Object3D, PerspectiveCamera, Scene, Timer, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { canChangeWagons, changeWagons } from './drive/consist';
import { attachThrottleControls, attachTrainControls, attachWagonControls } from './drive/controls';
import { attachEditControls, type EditElements } from './edit/controls';
import { attachDrag, type DragEnd } from './edit/dragListener';
import { eraseStroke, extendStroke, paintStroke, strokeCellAt } from './edit/paint';
import { dragHill, HILL_HEIGHT_STEP, type HillDrag, sameHill, setHillHeight, shapeHill, startHillDrag } from './edit/hill';
import { type EditHistory, resumeHistory, pushEdit, undo, redo, canUndo, canRedo } from './edit/history';
import { applyTool, canLeaveEditing, checkLayout, describeProblems, type Layer, type LayoutCheck, leaveRefusal, type Tool } from './edit/edit';
import { type BoardSize, clampBoardSize, sameBoardSize, stepBoardSize } from './edit/boardSize';
import { emptyLayout, isBare, isWholeSwap } from './edit/empty';
import { describeRemoval, NO_TRIM, resizeLayout, sameStationSquares, stepTrim, type Trim, trimmedBoard } from './edit/resize';
import { attachPanelControls, type PanelElements } from './drive/panelControls';
import type { PanelId } from './drive/panels';
import { attachTap, isPrimaryPress } from './drive/tapListener';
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
import {
  addSteps,
  classifyWheel,
  createWheelMemory,
  emptyStep,
  gestureStep,
  isEmptyStep,
  rememberWheel,
  type Finger,
  midpoint,
  pinchStep,
  slidPastRelease,
  startGesture,
  touchpadStep,
  twoFingerStep,
} from './render/trackpad';
import { createSoundCues, SILENT_CUES, stepSoundCues } from './sound/cues';
import { attachSoundControls } from './sound/controls';
import { createWhistleHold, stepWhistleHold, type WhistleHoldEvent, whistleNeedsStart } from './sound/hold';
import { createSoundPlayer } from './sound/player';
import { type CarSoundCues, createCarSounds, stepCarSounds } from './sound/cars';
import { type SoundPlacement, soundPlacement } from './sound/spatial';
import { cameraPoseSlot, type CameraPose, createSaveTimer, readSetting, trackPose, stepSaveTimer, writeSetting } from './drive/session';
import { type KeyValueStore, safeStore } from './drive/storage';
import { cameToRest, describeStop, leadingEdge, scoreStop } from './drive/stopScore';
import { createDelivery, loadAboard, stepDelivery } from './drive/delivery';
import { loadedConfig, type TrainLoad, travelGradient } from './drive/load';
import { DEFAULT_TIMETABLE_CONFIG, createTimetable, stepTimetable } from './drive/timetable';
import { attachTimetablePanel, NO_TIMETABLE_ELEMENTS, type TimetableElements } from './drive/timetablePanel';
import { DEFAULT_TRAIN_KIND, type TrainKind } from './drive/train';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG, stepThrottle, throttleEffort, throttlePhase } from './drive/throttle';
import { buildCars, placeCars } from './render/cars';
import { DECK_TOP, findCrossings, placeCrossing } from './render/crossing';
import {
  applyDaylight,
  collectGlow,
  collectRoomSurfaces,
  collectSkyPanes,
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
import { createLights, fitSun, SUN_NAME } from './render/lights';
import { setTrainLamps } from './render/lamps';
import { chimneyTop, findLocomotive, LOCOMOTIVE_LENGTH, LOCOMOTIVE_WHEEL_RADIUS, placeLocomotive, placeMainRods, placeRods, placeValveGear } from './render/locomotive';
import { PALETTE } from './render/palette';
import { buildSmoke, placeSmoke } from './render/smoke';
import { buildPeople } from './render/people';
import { buildWaiting } from './render/waiting';
import { animatePerson, PERSON_NAME } from './render/person';
import { buildRoom } from './render/room';
import { CAMERA_MARGIN, clampInsideRoom, clampViewTarget, deskView, refitOffset, roomBox, roomReach } from './render/roomCamera';
import { ROAD_TOP } from './render/road';
import { pickBoardPoint, pickCell, pickHill, pickStation, pickTurnout } from './render/pick';
import { placeTag } from './render/stationTag';
import { buildHighlights, hillLift } from './render/highlight';
import { RAIL_TOP } from './render/track';
import { findTurnout, setTurnoutIndicator } from './render/turnout';
import { clampCameraPose, closeLimits, closestZoom, computeViewport, farPlane, fitDistance, liftOffset, MAX_POLAR_ANGLE, panLimit, pointerToNdc, polarLimit } from './render/viewport';
import { buildCoaches } from './render/coaches';
import { buildWagons, placeWagons, setConsistLength, showLoad, WAGON_WHEEL_RADIUS } from './render/wagons';
import { spinWheels } from './render/wheels';
import { buildWorld, disposeTree, rebuildAll, rebuildEditable, rebuildTable } from './render/world';
import { barriersWanted, createCrossingState, crossingSpan, levelCrossings, stepCrossing, trainExtent } from './track/crossings';
import { boardSize, type Cell } from './track/geometry';
import { issueCells } from './track/issues';
import { cellKey } from './track/pieces';
import { stationSpan, stationsOf, trainAtPlatform } from './track/stations';
import { advanceTarget, arrivalHeading, firstTarget, routeOrder } from './drive/nextStop';
import { currentObjective } from './drive/objective';
import { hillClearance } from './track/hill';
import { advanceAlong } from './track/motion';
import { buildLoopPath } from './track/path';
import { createRoute, loopDistanceAt, trainOnLoop } from './track/route';
import { defaultSettings, settingOf, toggleTurnout } from './track/turnouts';
import { CAR_COUNT, createTraffic, stepTraffic, stopLines, type Traffic, trafficPoses, trafficStops } from './track/cars';
import { buildRoadPath } from './track/roadPath';
import { createSlack, SLACK_MAX, stepSlack, wagonSteps } from './track/slack';
import { createSmoke, stepSmoke } from './track/smoke';
import { tunnelBore } from './track/tunnelBore';
import { tunnelConfiner } from './track/tunnelSmoke';
import type { Layout } from './track/types';
import {
  COACH_LENGTH,
  COACH_SIZE,
  consistKinds,
  COUPLING_GAP,
  MAX_WAGON_COUNT,
  WAGON_COUNT,
  WAGON_LENGTH,
  trainSpan,
  type VehicleSize,
  wagonPoses,
} from './track/wagons';
import { advanceWheelAngle } from './track/wheels';

const FOV_DEGREES = 45;
/** Scratch for the engine's position in camera space, one per page. */
const enginePosition = new Vector3();
/** Room left around the board when framing it. */
const FRAME_PADDING = 1.1;

/**
 * Draws `layout` on `canvas` and keeps it interactive. Mobile and desktop
 * share this one canvas and scene tree; they differ only in input (drag to
 * slide the table, right-drag or Shift-drag to turn it, wheel to zoom toward
 * the pointer; or one finger to slide, two to turn and pinch — the gesture
 * map is `cameraInput.ts`) and in viewport, both handled here. A double-click
 * or the Focus board button glides back to the board. The board stands on a
 * table in a pixel-art room (`room.ts`); the camera never leaves it.
 * Follow train (button or F) keeps the orbit target on the engine; a pan,
 * Focus board or a double-click lets go. Only a gesture begun after following
 * started, or one still held when it started, counts as a pan: the damped
 * tail of one already let go is ridden out.
 * Both shells also share the throttle panel and its wagon row; they differ only in whether a
 * tap or a click presses its buttons. The orbit controls never listen to the
 * keyboard; the camera keys (`cameraKeys.ts`: + - zoom, Q E turn, I J K L
 * slide, 0 focus board) are applied here by writing target and position, and the
 * throttle's keys drive the engine — the two sets are disjoint. The touchpad
 * works alongside them with no keys (`trackpad.ts`): two-finger scroll
 * slides, pinch zooms, and a Safari twist turns (Shift or Option with a
 * scroll also turns, for Chrome and Firefox, which never send the twist).
 * On a touch screen two fingers pinch, twist and slide, as on a phone. Both
 * go through the same per-frame step as the keys.
 * The Whistle button (in the throttle panel) and the Mute button (in the view
 * row) are the same elements for tap and click; sound stays silent until the
 * first click, tap or key press anywhere on the page. The engine's sounds are
 * panned and quietened by where it sits relative to the camera, and each car
 * hums, and now and then toots at a closed crossing, from where it sits.
 * Throws when the browser cannot create a WebGL context. Returns `dispose`.
 */
export function startApp(
  canvas: HTMLCanvasElement,
  layout: Layout,
  ui: {
    throttle: HTMLElement | null;
    readout: HTMLElement | null;
    /** The notch marks and speed bar under the readout; none means nothing is painted. */
    gauge?: HTMLElement | null;
    /** The line that judges a stop alongside a platform; hidden until the first stop is scored. */
    stopReadout?: HTMLElement | null;
    /** The goods job line; hidden when there is no goods run. */
    deliveryReadout?: HTMLElement | null;
    /** Which two stations the delivery jobs run between; the yard is left out of the passenger timetable. */
    goods?: { stopIds: readonly string[]; yardId: string };
    resetView?: HTMLElement | null;
    timeOfDay?: HTMLElement | null;
    runDay?: HTMLElement | null;
    followTrain?: HTMLElement | null;
    lookDesk?: HTMLElement | null;
    mute?: HTMLElement | null;
    train?: HTMLElement | null;
    wagons?: HTMLElement | null;
    wagonsReadout?: HTMLElement | null;
    timetable?: TimetableElements;
    /** The four panels' fold buttons; none means nothing folds. */
    panels?: Partial<Record<PanelId, PanelElements>>;
    /** True where a hovering pointer exists, so a folded panel peeks on hover; else it opens on a tap. */
    canHover?: boolean;
    /** Where the view is remembered between visits; none means nothing is saved. */
    store?: KeyValueStore;
    /**
     * The editor's page elements and its way out: `onLayout` is called once, on Done editing,
     * with a clean edited layout. The page disposes this app and starts a fresh one on it, so
     * every derived thing (route, platforms, crossings, people) is rebuilt from the new track.
     * None means there is no editor, and the B key does nothing.
     */
    edit?: EditElements & {
      onLayout: (layout: Layout, history: EditHistory) => void;
      /** The undo history handed over by the app this one replaces; used only when it ends on `layout`. */
      history?: EditHistory;
    };
    /**
     * Called once with the edited layout when Done editing passed the checker, just before
     * `edit.onLayout` restarts the app; the page decides whether to keep it between visits.
     */
    onLayoutSettled?: (layout: Layout) => void;
  } = { throttle: null, readout: null },
): () => void {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = new Color(PALETTE.sky);
  let size = boardSize(layout);
  const path = buildLoopPath(layout);
  const platforms = stationsOf(layout)
    .map((s) => stationSpan(layout, s))
    .filter((s) => s !== undefined);
  // The best stop is per visit and in memory; a hot reload re-runs this on the
  // same page, so the line goes back to hidden with the best it was showing.
  let bestStop = 0;
  let lastStopText = '';
  // A fresh app started on an edited layout finds the driving panels put away by the last one.
  if (ui.throttle) ui.throttle.hidden = false;
  if (ui.stopReadout) {
    ui.stopReadout.hidden = true;
    ui.stopReadout.textContent = '';
    delete ui.stopReadout.dataset.grade;
  }
  if (ui.deliveryReadout) {
    ui.deliveryReadout.hidden = true;
    ui.deliveryReadout.textContent = '';
  }
  // The goods yard is told apart by id: no canopy or benches, a crane and stacked goods, and nobody idling there.
  const yardIds: readonly string[] = ui.goods ? [ui.goods.yardId] : [];
  const world = buildWorld(layout, { yardIds });
  // The tunnel's bore is constant for a layout, so the smoke's confiner is built once.
  const bore = tunnelBore(layout);
  const confine = bore ? tunnelConfiner(bore) : undefined;
  const locomotive = findLocomotive(world);
  // The wagons share the engine's parent, so their board-space poses line up.
  // No loop means no engine, and then no wagons either.
  // Built at the longest train; the chosen length shows the first `wagonCount` and hides the rest.
  const wagons = buildWagons(MAX_WAGON_COUNT);
  setConsistLength(wagons, WAGON_COUNT);
  // The chimney's puffs live in the same frame, so they stay where they were born.
  const smoke = buildSmoke();
  const coaches = buildCoaches(MAX_WAGON_COUNT);
  if (path && locomotive) world.add(wagons, coaches, smoke);
  let trainKind: TrainKind = DEFAULT_TRAIN_KIND;
  const consistFor = (kind: TrainKind) => (kind === 'passenger' ? coaches : wagons);
  // Coaches are longer than wagons; `sizesFor` and `consistFor` are keyed on the same kind.
  const COACH_SIZES: readonly VehicleSize[] = new Array<VehicleSize>(MAX_WAGON_COUNT).fill(COACH_SIZE);
  const sizesFor = (kind: TrainKind): readonly VehicleSize[] => (kind === 'passenger' ? COACH_SIZES : []);
  const lengthFor = (kind: TrainKind): number => (kind === 'passenger' ? COACH_LENGTH : WAGON_LENGTH);
  const showConsist = (kind: TrainKind): void => {
    wagons.visible = kind === 'freight';
    coaches.visible = kind === 'passenger';
  };
  showConsist(trainKind);
  // Each level crossing keeps its own barrier state; one the loop does not reach is left alone.
  const crossingInfo = levelCrossings(layout);
  const crossings = findCrossings(world).flatMap((group) => {
    const info = crossingInfo.find((c) => c.id === group.name);
    const span = info ? crossingSpan(layout, info) : undefined;
    return span ? [{ group, span, state: createCrossingState() }] : [];
  });
  // The cars drive the road and stop at each crossing's stop line while its barriers are down;
  // they run whether or not the layout has a loop. A crossing the road does not reach holds nobody.
  const roadPath = buildRoadPath(layout);
  const carsGroup = buildCars(2 * CAR_COUNT);
  if (roadPath) world.add(carsGroup);
  const crossingsOnRoad = crossings.flatMap((entry) => {
    const info = crossingInfo.find((c) => c.id === entry.group.name);
    const stop = roadPath && info ? stopLines(roadPath, info.roadPieceId) : undefined;
    return stop ? [{ crossing: entry, stop }] : [];
  });
  const decks = crossingsOnRoad.map((c) => ({ centre: (c.stop.forward + c.stop.reverse) / 2, top: DECK_TOP }));
  let carSound = createCarSounds();
  let traffic: Traffic = roadPath ? createTraffic(roadPath.length) : { forward: [], reverse: [] };
  // The people at the stations share the world's board space; they are posed each frame from the page's age.
  const people = buildPeople(layout, { yardIds });
  world.add(people.group);
  // The people the timetable says are waiting: a pool per station of which the first `waiting` show.
  const waitingFigures = buildWaiting(layout, DEFAULT_TIMETABLE_CONFIG.platformCapacity, { yardIds });
  world.add(waitingFigures.group);
  // The room is a sibling of the world, in world space: the board keeps its place on the table.
  let room = buildRoom(size);
  const lights = createLights(size);
  scene.add(world, room, ...lights);
  // Every glow part (the room's laptop screen and lamp included) and sky pane, found once:
  // the running day relights them every frame without searching the scene.
  let glow = collectGlow(scene);
  let skyPanes = collectSkyPanes(room);
  let roomSurfaces = collectRoomSurfaces(room);
  let person = room.getObjectByName(PERSON_NAME);
  let bounds = roomBox(size);

  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.05, 200);
  const controls = new OrbitControls(camera, canvas);
  applyCameraInput(controls);
  controls.target.set(0, 0, 0);
  // Just under a quarter turn from straight down: never under the table.
  // Tightened every frame near a hill (see the animation loop).
  controls.maxPolarAngle = MAX_POLAR_ANGLE;
  // Pans slide the target across the table plane (never up or down), and the
  // target stays inside the circle through the board's corners, measured from
  // `controls.cursor` — the origin, the board's centre — so a close-up can
  // reach every edge and corner. The per-frame `clampViewTarget` then holds it
  // to the board's rectangle: the centre of the screen is always over the
  // table, and right-drag or a two-finger pan can neither lose the board nor
  // drop the view under the table.
  controls.cursor.set(0, 0, 0);
  controls.maxTargetRadius = panLimit(size.width, size.depth);

  let boardRadius = Math.hypot(size.width, size.depth) / 2;
  // Just over the hill's peak, or 0. The camera's own floor (`clearance`,
  // set in `resize`) adds the near clip's reach on top, which depends on the
  // window's aspect.
  // A `let`: editing the hill's height changes it, and `refitClearance` follows.
  let hillTop = hillClearance(layout);
  let clearance = 0;
  let framed = 0;
  // After Look at desk, until Focus board, 0 or Follow train: the screen's centre may rest anywhere over the room's floor.
  let deskMode = false;
  // True from the end of the desk glide until the person moves the view: only then does a resize refit the desk view.
  let deskPristine = false;

  // The offset from the target the person chose (orbit, zoom, pan, the start
  // view, Focus board). Everything works on it: resize scales it, follow
  // carries it. Only the drawn camera is slid inside the room's walls, floor
  // and ceiling (`keepInsideRoom`), and that never writes back into it, so a
  // wall can neither shrink the view for good nor lose where the person was.
  const wanted = new Vector3();
  // A gesture ended: the next frame pulls `wanted` back inside the room, so
  // zooming back in responds at once instead of first undoing the overshoot.
  let settleWanted = false;
  const takeWanted = (): void => {
    wanted.copy(camera.position).sub(controls.target);
  };
  // The last word on the camera: draws it at the wanted offset, slid back inside the room.
  const keepInsideRoom = (): void => {
    const kept = clampInsideRoom(controls.target, wanted, bounds, MAX_POLAR_ANGLE, CAMERA_MARGIN);
    camera.position.set(controls.target.x + kept.x, controls.target.y + kept.y, controls.target.z + kept.z);
    camera.lookAt(controls.target);
  };
  // The view left last visit, or undefined; applied once, on the first frame, inside today's limits.
  const store = ui.store ?? safeStore(null);
  const panelsUi = attachPanelControls(ui.panels ?? {}, store, { canHover: ui.canHover ?? false });
  const remembered = readSetting(store, cameraPoseSlot);

  // The close limit, the camera's floor and the near clip all follow the hill's height; the
  // editor calls this again when the height changes, so a taller hill is cleared on the next frame.
  const refitClearance = (): void => {
    const close = closeLimits(closestZoom(boardRadius, controls.maxDistance), hillTop, FOV_DEGREES, camera.aspect, controls.maxDistance);
    controls.minDistance = close.minDistance;
    clearance = close.clearance;
    camera.near = close.near;
    camera.updateProjectionMatrix();
  };

  const resize = (): void => {
    const view = computeViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    renderer.setPixelRatio(view.pixelRatio);
    renderer.setSize(view.width, view.height, false);

    const fit = fitDistance(size.width, size.depth, FOV_DEGREES, view.aspect) * FRAME_PADDING;
    // The board's own framing, or far enough to pull back and see most of the room.
    controls.maxDistance = Math.max(fit * 2, roomReach(bounds));
    // Never closer than the floor, so `polarLimit` can always hold the height,
    // and the floor high enough that the near clip never cuts into the hill.
    camera.aspect = view.aspect;
    // Both clips follow the board: full zoom-out never cuts its far edge, and
    // the near clip is pushed out as far as the closest zoom allows so the
    // depth buffer can still separate the thin layers of the table far away.
    camera.far = farPlane(controls.maxDistance, boardRadius);
    refitClearance();
    // First frame: the view left last visit, pulled back inside the limits
    // just computed, or else from the south and above with the whole board in
    // view. After that, keep the person's zoom relative to the new framing, so
    // a phone turning to portrait still shows the whole board.
    if (framed === 0 && remembered) {
      const pose = clampCameraPose(remembered, {
        panLimit: controls.maxTargetRadius,
        minDistance: controls.minDistance,
        maxDistance: controls.maxDistance,
        clearance,
      });
      controls.target.set(pose.target.x, pose.target.y, pose.target.z);
      wanted.set(pose.offset.x, pose.offset.y, pose.offset.z);
    } else {
      const first = framed === 0 || wanted.lengthSq() === 0;
      const next = refitOffset(first ? startOffset(fit) : wanted, fit, first ? fit : framed, controls.minDistance, controls.maxDistance);
      wanted.set(next.x, next.y, next.z);
    }
    // The desk view is fitted to the screen's shape, so turning a phone refits it, unless the person has moved the view.
    if (deskMode && deskPristine) {
      const desk = deskView(bounds, view.aspect, FOV_DEGREES).offset;
      wanted.set(desk.x, desk.y, desk.z);
    }
    camera.position.copy(controls.target).add(wanted);
    framed = fit;
    controls.update();
    takeWanted();
    keepInsideRoom();
  };

  resize();
  window.addEventListener('resize', resize);

  // Back to the starting view, gliding rather than jumping so the person can
  // see where they were. Any new drag, pinch or wheel cancels the glide.
  // `to` is where it ends: the board's start view or the desk view.
  let glide: { fromTarget: Vector3; fromOffset: Offset; elapsed: number; to: 'board' | 'desk' } | null = null;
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
      deskMode = false;
      previousEngine = null;
      gesture = followStarted(gesture);
      controls.zoomToCursor = false;
      // From the desk the target starts far off the board: the limit starts wide and shrinks
      // each frame as the target rides in, so the controls never snap it inward.
      controls.maxTargetRadius = Math.max(boardRadius, controls.target.distanceTo(controls.cursor));
    } else {
      followedTarget = null;
      controls.zoomToCursor = true;
      if (!deskMode) controls.maxTargetRadius = releaseRadius(controls.maxTargetRadius, panLimit(size.width, size.depth), controls.target.distanceTo(controls.cursor));
    }
  };
  const heldKeys = createHeldCameraKeys();
  const resetView = (): void => {
    // A reset stops any held movement, or it would resume when the glide ends.
    releaseAllCameraKeys(heldKeys);
    setFollowing(false);
    // Desk mode (its wide radius and room-wide target clamp) stays on until the glide lands
    // on the board, or the board-only clamp would yank the target home on the first frame.
    glide = { fromTarget: controls.target.clone(), fromOffset: { x: wanted.x, y: wanted.y, z: wanted.z }, elapsed: 0, to: 'board' };
  };
  // Look at desk: the same glide, to a fixed three-quarter view of the person at the laptop.
  const lookAtDesk = (): void => {
    releaseAllCameraKeys(heldKeys);
    setFollowing(false);
    deskMode = true;
    deskPristine = false;
    controls.maxTargetRadius = roomReach(bounds);
    glide = { fromTarget: controls.target.clone(), fromOffset: { x: wanted.x, y: wanted.y, z: wanted.z }, elapsed: 0, to: 'desk' };
  };
  const cancelGlide = (): void => {
    glide = null;
  };
  controls.addEventListener('start', cancelGlide);
  const noteGestureStart = (): void => {
    deskPristine = false;
    gesture = gestureStarted();
  };
  const noteGestureEnd = (): void => {
    settleWanted = true;
    gesture = gestureEnded(gesture);
  };
  controls.addEventListener('start', noteGestureStart);
  controls.addEventListener('end', noteGestureEnd);
  // Two quick taps while editing are two edits, not a reset.
  const onDoubleClick = (): void => {
    if (!editing) resetView();
  };
  canvas.addEventListener('dblclick', onDoubleClick);
  // A mouse click must not leave the button focused: Space stops the engine,
  // and with the button focused it would press the button instead. A
  // keyboard press (detail 0) keeps focus where the person put it.
  const onResetClick = (event: MouseEvent): void => {
    resetView();
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  ui.resetView?.addEventListener('click', onResetClick);
  const onLookDeskClick = (event: MouseEvent): void => {
    lookAtDesk();
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  ui.lookDesk?.addEventListener('click', onLookDeskClick);
  const onFollowClick = (event: MouseEvent): void => {
    if (editing) return;
    setFollowing(!following);
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  ui.followTrain?.addEventListener('click', onFollowClick);
  const onViewKeyDown = (event: KeyboardEvent): void => {
    if (!followKeyPressed(event) || editing) return;
    event.preventDefault();
    setFollowing(!following);
  };
  window.addEventListener('keydown', onViewKeyDown);

  // Camera keys: a held key moves the view steadily every frame. A press
  // cancels a glide, like a drag does; 0 is the Focus board button's glide.
  const onCameraKeyDown = (event: KeyboardEvent): void => {
    if (releasesAllHeldKeys(event, 'keydown')) releaseAllCameraKeys(heldKeys);
    const action = cameraActionForKey(event);
    if (!action) return;
    event.preventDefault();
    if (action === 'reset') {
      resetView();
      return;
    }
    if (action === 'look-desk') {
      lookAtDesk();
      return;
    }
    cancelGlide();
    deskPristine = false;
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

  // Touchpad: what it asked for since the last frame, applied in the frame
  // loop through the camera keys' step. Listened for on the window in the
  // capture phase, so a touchpad scroll is taken before the orbit controls
  // (which would zoom on it) and before the browser (whose sideways swipe
  // goes back a page). A mouse wheel and a Chrome or Firefox pinch are left
  // to the orbit controls, which zoom toward the pointer.
  let touchpadPending = emptyStep();
  let wheelMemory = createWheelMemory();
  let safariGesture: ReturnType<typeof startGesture> | null = null;
  // Touch-screen fingers down on the canvas, by pointer id (see the two-finger block below).
  const touchFingers = new Map<number, Finger>();
  const takeTouchpadStep = (step: ReturnType<typeof emptyStep>): void => {
    cancelGlide();
    // A slide is the person taking the view, as with a key pan; turning and zooming keep following.
    if (step.forward !== 0 || step.right !== 0) setFollowing(false);
    // The person moved the view, so a resize no longer refits the desk view over it.
    deskPristine = false;
    // A zoom past a wall settles back inside the room at once, as an orbit-controls zoom does.
    if (step.zoom !== 1) settleWanted = true;
    touchpadPending = addSteps(touchpadPending, step);
  };
  // Whether the Control key itself is down: a pinch arrives as a Control-wheel without it.
  let controlKeyDown = false;
  const onControlKey = (event: KeyboardEvent): void => {
    if (event.key === 'Control') controlKeyDown = event.type === 'keydown';
  };
  const onControlBlur = (): void => {
    controlKeyDown = false;
  };
  const onWheel = (event: WheelEvent): void => {
    if (event.target !== canvas) return;
    const now = performance.now();
    const source = classifyWheel(event, wheelMemory, now);
    wheelMemory = rememberWheel(source, now);
    if (source === 'pinch') {
      // A Control key really held with a mouse wheel is left to the orbit controls' gentle zoom.
      if (controlKeyDown) return;
      event.preventDefault();
      event.stopPropagation();
      // Safari may send a pinch both ways; its gesture events already zoom.
      if (!safariGesture) takeTouchpadStep(pinchStep(event));
      return;
    }
    if (source !== 'touchpad') return;
    event.preventDefault();
    event.stopPropagation();
    takeTouchpadStep(touchpadStep(event, canvas.clientHeight, FOV_DEGREES));
  };
  // Safari's own pinch and twist (non-standard `scale` and `rotation`); the
  // default would zoom the whole page.
  const gestureValues = (event: Event): { scale: number; rotation: number } => {
    const g = event as Event & { scale?: number; rotation?: number };
    return { scale: g.scale ?? 1, rotation: g.rotation ?? 0 };
  };
  const onGestureStart = (event: Event): void => {
    event.preventDefault();
    safariGesture = startGesture();
  };
  const onGestureChange = (event: Event): void => {
    event.preventDefault();
    // On an iPhone or iPad the same pinch also arrives as two touch pointers, which already move the view.
    if (touchFingers.size >= 2) return;
    if (!safariGesture) safariGesture = startGesture();
    const { scale, rotation } = gestureValues(event);
    const next = gestureStep(safariGesture, scale, rotation);
    safariGesture = next.memory;
    takeTouchpadStep(next.step);
  };
  const onGestureEnd = (event: Event): void => {
    event.preventDefault();
    safariGesture = null;
    settleWanted = true;
  };
  window.addEventListener('wheel', onWheel, { capture: true, passive: false });
  window.addEventListener('keydown', onControlKey);
  window.addEventListener('keyup', onControlKey);
  window.addEventListener('blur', onControlBlur);
  canvas.addEventListener('gesturestart', onGestureStart);
  canvas.addEventListener('gesturechange', onGestureChange);
  canvas.addEventListener('gestureend', onGestureEnd);

  // Two fingers on a touch screen, as on a phone: pinch zooms, twist turns,
  // and moving both slides the table under them (`twoFingerStep`). The orbit
  // controls keep one finger (slide) and leave two alone. While following,
  // only a midpoint that ends up FOLLOW_RELEASE_PX from where it started lets
  // go, since a pinch or twist always wobbles it; until then the slide is dropped.
  // Where the two fingers' midpoint started; a slide past FOLLOW_RELEASE_PX from it lets go of Follow train.
  let twoFingerStart: Finger | null = null;
  const fingerAt = (event: PointerEvent): Finger => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const firstTwo = (): [Finger, Finger] | null => {
    const [a, b] = [...touchFingers.values()];
    return a && b ? [a, b] : null;
  };
  const onTouchDown = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') return;
    touchFingers.set(event.pointerId, fingerAt(event));
    const two = firstTwo();
    if (touchFingers.size === 2 && two) {
      twoFingerStart = midpoint(two);
      cancelGlide();
    }
  };
  const onTouchMove = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch' || !touchFingers.has(event.pointerId)) return;
    const before = firstTwo();
    touchFingers.set(event.pointerId, fingerAt(event));
    const after = firstTwo();
    if (!before || !after || touchFingers.size !== 2) return;
    const step = twoFingerStep(before, after, canvas.clientHeight, FOV_DEGREES);
    if (following && twoFingerStart && !slidPastRelease(twoFingerStart, midpoint(after))) {
      takeTouchpadStep({ ...step, forward: 0, right: 0 });
      return;
    }
    takeTouchpadStep(step);
  };
  const onTouchUp = (event: PointerEvent): void => {
    touchFingers.delete(event.pointerId);
  };
  // Hovering a station with a mouse or pen names it in a tag beside the pointer: the sign's raised
  // letters are hard to read from afar. Touch has no hover, so a finger never raises the tag; a drag
  // (any button held) or the pointer leaving the canvas hides it. The pick runs at most once a frame.
  const stationNames = new Map(stationsOf(layout).map((s) => [s.id, s.name]));
  const stationTag = document.createElement('p');
  stationTag.id = 'station-tag';
  stationTag.hidden = true;
  stationTag.setAttribute('aria-hidden', 'true');
  document.body.append(stationTag);
  let hoverAt: { x: number; y: number } | null = null;
  let hoverFrame = 0;
  const hideStationTag = (): void => {
    hoverAt = null;
    stationTag.hidden = true;
  };
  const showStationTag = (): void => {
    hoverFrame = 0;
    if (!hoverAt) return;
    const id = pickStation(camera, pointerToNdc(hoverAt.x, hoverAt.y, canvas.getBoundingClientRect()), world);
    const name = id === null ? undefined : stationNames.get(id);
    if (!name) {
      stationTag.hidden = true;
      return;
    }
    if (stationTag.textContent !== name) stationTag.textContent = name;
    stationTag.hidden = false;
    const at = placeTag(hoverAt.x, hoverAt.y, stationTag.offsetWidth, stationTag.offsetHeight, window.innerWidth, window.innerHeight);
    stationTag.style.transform = `translate(${at.left}px, ${at.top}px)`;
  };
  const onHoverMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' || event.buttons !== 0) {
      hideStationTag();
      return;
    }
    hoverAt = { x: event.clientX, y: event.clientY };
    if (hoverFrame === 0) hoverFrame = requestAnimationFrame(showStationTag);
  };
  canvas.addEventListener('pointermove', onHoverMove);
  canvas.addEventListener('pointerleave', hideStationTag);
  canvas.addEventListener('pointerdown', hideStationTag);
  canvas.addEventListener('wheel', hideStationTag, { passive: true });
  canvas.addEventListener('pointerdown', onTouchDown);
  canvas.addEventListener('pointermove', onTouchMove);
  canvas.addEventListener('pointerup', onTouchUp);
  canvas.addEventListener('pointercancel', onTouchUp);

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
    // As with Focus board: a mouse click hands focus back so Space still stops the engine.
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
  // Edit layout: the train is put away and the throttle ignored while true (see the editor block below).
  let editing = false;
  const throttleUi = attachThrottleControls(ui.throttle, ui.readout, (action) => {
    if (editing) return;
    throttle = applyAction(throttle, action);
    throttleUi.render(throttle);
  }, ui.gauge ?? null);
  throttleUi.render(throttle);

  // Synthesized in the browser, silent until the first gesture. The mute flag
  // lives in memory only and starts unmuted.
  const player = createSoundPlayer(() => new AudioContext());
  let muted = false;
  let cueState = createSoundCues();
  // The whistle is held: `hold.ts` decides when it starts and ends from the
  // presses, releases and the frame tick, on one clock read only here.
  let hold = createWhistleHold();
  const clock = (): number => performance.now() / 1000;
  const applyHold = (event: WhistleHoldEvent): void => {
    const step = stepWhistleHold(hold, event, clock());
    hold = step.state;
    if (step.command === 'start') player.startWhistle();
    else if (step.command === 'stop') player.stopWhistle();
    // A press before the sound unlocked left the hold sounding with no voice: start it once it can.
    else if (event.type === 'tick' && whistleNeedsStart(hold, player.whistling, player.running)) player.startWhistle();
  };
  const soundUi = attachSoundControls(ui.throttle, ui.mute ?? null, {
    onWhistle: applyHold,
    onAction: () => {
      // Mute ends a held whistle now, not on the next frame, and it stays ended on unmute.
      applyHold({ type: 'release-all' });
      applyHold({ type: 'tick' });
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
    setConsistLength(wagons, next);
    // Keep each coupling's gap (and the slack's speed and pull); a new last coupling starts at rest.
    slack = { ...slack, extraGaps: Array.from({ length: next }, (_, k) => slack.extraGaps[k] ?? 0) };
    wagonWheelAngles = Array.from({ length: next }, (_, k) => wagonWheelAngles[k] ?? 0);
  }, ui.throttle);

  // Each frame steps the throttle, moves the engine by its speed, turns every
  // wheel by the distance it rolled (and moves the engine's side rods, main rods and valve gear on its
  // wheel angle) and steps the coupling slack, puffs smoke from the chimney
  // on the wheel's beats (`stepSmoke`, shaped by the tunnel when there is one, then `placeSmoke`), then places
  // the wagons on the stretched gaps. The browser suspends the animation loop
  // while the tab is hidden; on the way back `stepThrottle`, `advanceAlong`
  // and `stepSlack` each cap the long gap, so the engine neither lurches to a
  // new speed nor jumps round the loop.
  const timer = new Timer();
  // Turnout settings live here only: nothing is saved, every visit opens straight ahead.
  let settings = defaultSettings(layout);
  const route = path ? createRoute(layout, settings) : null;
  let distance = 0;
  let loopDistance = 0;
  let locoWheelAngle = 0;
  // One angle per wagon: while a coupling stretches, the wagons behind it roll
  // less than the engine, and their wheels turn only by what they rolled.
  let wagonWheelAngles = new Array<number>(wagonCount).fill(0);
  let slack = createSlack(wagonCount);
  const trainSpanNow = (): { rear: number; front: number } =>
    trainSpan(distance, LOCOMOTIVE_LENGTH, wagonCount, slack.extraGaps, sizesFor(trainKind));
  if (route) {
    // The window starts at the engine's first piece; this extends it behind so the wagons have track to stand on.
    const first = trainSpanNow();
    distance = route.advance(0, 0, settings, distance - first.rear, first.front - distance).distance;
  }
  // A tap or click on a turnout's pad flips it, unless the engine or a wagon is on it. The listeners sit beside
  // the orbit controls and never stop their events, so a drag or a pinch still moves the view.
  const detachTap = route
    ? attachTap(canvas, (clientX, clientY) => {
        if (editing) return;
        const id = pickTurnout(camera, pointerToNdc(clientX, clientY, canvas.getBoundingClientRect()), world);
        if (id === null) return;
        const train = trainSpanNow();
        if (route.occupiedPieceIds(train.rear, train.front).includes(id)) return;
        const next = toggleTurnout(settings, id);
        if (next === settings) return;
        settings = next;
        const piece = layout.pieces.find((candidate) => candidate.id === id);
        const marker = world.getObjectByName('turnouts');
        const group = marker ? findTurnout(marker, id) : null;
        if (piece && group) setTurnoutIndicator(group, piece, settingOf(settings, id));
      })
    : () => {};
  let smokeState = createSmoke();
  let smokeBrightness = 1;
  // The view is written once it has held still for a moment, and when the page is hidden.
  let saveTimer = createSaveTimer();
  // `lastPose` is the view last judged to have moved (so slow drift adds up); `latestPose` is where it is now.
  let lastPose: CameraPose | undefined = remembered;
  let latestPose: CameraPose | undefined;
  const currentPose = (): CameraPose => ({
    target: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
    // The view the person chose, not the camera slid inside the walls, so a wall never shortens it for next visit.
    offset: { x: wanted.x, y: wanted.y, z: wanted.z },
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
  // The timetable waits for one target station at a time, Northfield (first on the map) to begin with;
  // a completed stop moves it on round the loop in the direction the train was heading.
  const stops = stationsOf(layout)
    .map((s) => ({ station: s, span: stationSpan(layout, s) }))
    .filter((s): s is { station: (typeof s)['station']; span: NonNullable<(typeof s)['span']> } => s.span !== undefined);
  // The passenger timetable leaves the goods yard out; the stop score and the delivery still see every station.
  const passengerStops = stops.filter((s) => s.station.id !== ui.goods?.yardId);
  const stopOrder = routeOrder(passengerStops.map((s) => ({ id: s.station.id, start: s.span.start })));
  const stopById = new Map(stops.map((s) => [s.station.id, s]));
  let targetId: string | undefined = firstTarget(passengerStops.map((s) => s.station.id));
  const toStop = (s: (typeof stops)[number] | undefined) =>
    s ? { id: s.station.id, name: s.station.name, start: s.span.start, end: s.span.end, length: s.span.length } : undefined;
  let delivery = ui.goods && path ? createDelivery(ui.goods.stopIds.map((id) => toStop(stopById.get(id))), path.length) : null;
  let lastDeliveryText = '';
  let shownLoad = '';
  let timetable = createTimetable(DEFAULT_TIMETABLE_CONFIG);
  const timetableUi = attachTimetablePanel(ui.timetable ?? NO_TIMETABLE_ELEMENTS);
  let shownWaiting = -1;
  let stopHeading: 'forward' | 'reverse' = 'forward';
  // One objective at a time, by the chosen train: freight works the delivery job, passenger keeps the
  // timetable. The Timetable's "Next stop" and the Driving panel's line both read it, so they always agree;
  // the other game waits (its clock does not run) until that train is chosen.
  const objectiveNow = () => currentObjective(trainKind, delivery, targetId ? stopById.get(targetId)?.station.name : undefined);
  const firstObjective = objectiveNow();
  timetableUi.render(timetable, undefined, firstObjective.stationName, firstObjective.timetablePaused);
  // Edit layout: the layout held in memory for this visit, changed one square at a time by a tap.
  // The track and scenery are redrawn in place and the checker runs after every change. Done editing
  // with no complaints and one closed loop hands the layout to the page (`ui.edit.onLayout`), which
  // starts a fresh app on it; nothing is stored.
  let draft: Layout = layout;
  // Undo and redo: layout snapshots by reference, in memory for the visit, kept across leaving and re-entering.
  let history = resumeHistory(layout, ui.edit?.history);
  // Paint is the tool chosen whenever editing opens, so the first press draws.
  let tool: Tool = 'paint';
  let layer: Layer = 'track';
  let note: string | null = null;
  // The Clear board question is open: taps, tools and Done editing wait for the answer.
  let confirming = false;
  // The size the open Clear board question will make the bare table; reset from the draft each time it opens.
  let pendingSize: BoardSize = layout.board;
  // The Resize table question is open; one question at a time, and while either is open the editor waits.
  let resizing = false;
  const prompting = (): boolean => confirming || resizing;
  // The trim the open Resize table question has so far, and the layout it would give (recomputed on every press, so the removal sentence is live).
  let pendingTrim: Trim = NO_TRIM;
  let pendingResize = resizeLayout(draft, NO_TRIM);
  // Set once a whole layout has been swapped in place (clear, or its undo): the crossings, turnouts and people this app holds are then stale, so leaving restarts the app even when the layout is the original one again.
  let rebuiltWhole = false;
  let highlights: Group | null = null;
  // True while the last undo step is a run of height changes, so a slider drag is one step.
  let heightRun = false;
  // The hill drag in progress, if any: the press began on the drawn mound.
  let hillDrag: HillDrag | null = null;
  // Set when a hill drag or a paint stroke really changed the layout: the press's tap, if it is classified as one, is then not a tool use.
  let dragChangedLayout = false;
  // The paint or erase stroke in progress, if any: the layout it began from, the squares so far, and what they give.
  let stroke: { start: Layout; cells: readonly Cell[]; tool: Tool; layer: Layer; result: Layout; note: string | null } | null = null;
  // The squares the stroke in progress could not lay; lit red until it ends.
  let strokeRefused: Cell[] = [];
  const dropHighlights = (): void => {
    if (!highlights) return;
    world.remove(highlights);
    disposeTree(highlights);
    highlights = null;
  };
  const setTrainShown = (shown: boolean): void => {
    if (locomotive) locomotive.visible = shown;
    smoke.visible = shown;
    if (shown) showConsist(trainKind);
    else wagons.visible = coaches.visible = false;
    if (ui.throttle) ui.throttle.hidden = !shown;
  };
  const renderEdit = (problems: string): void =>
    editUi?.render({
      editing,
      tool,
      layer,
      problems,
      note,
      canUndo: canUndo(history),
      canRedo: canRedo(history),
      hillHeight: editing && draft.hill ? draft.hill.height : null,
      confirming,
      boardSize: confirming ? pendingSize : null,
      resizing,
      resize: resizing ? { trim: pendingTrim, board: draft.board, size: trimmedBoard(draft.board, pendingTrim), removal: describeRemoval(pendingResize.removed) } : null,
    });
  const refreshProblems = (): LayoutCheck => {
    const check = checkLayout(draft);
    const lit = new Map<string, Cell>();
    for (const issue of check.issues) for (const cell of issueCells(draft, issue)) lit.set(cellKey(cell.col, cell.row), cell);
    dropHighlights();
    highlights = buildHighlights([...lit.values()], hillLift(draft), strokeRefused); // the hill stands over its squares: a pad there clears the mound
    world.add(highlights);
    renderEdit(describeProblems(check));
    return check;
  };
  const enterEditing = (): void => {
    editing = true;
    confirming = false;
    resizing = false;
    tool = 'paint';
    setFollowing(false);
    throttle = createThrottle();
    throttleUi.render(throttle);
    // Silence the engine's sounds: `play` only runs while a train does, so a squeal would hold its last level.
    cueState = createSoundCues();
    player.play(SILENT_CUES);
    setTrainShown(false);
    carsGroup.visible = false;
    note = null;
    refreshProblems();
  };
  const leaveEditing = (): void => {
    // A hill drag or stroke still in progress is finished first, so its step is in the history before the layout is handed on.
    finishHillDrag();
    finishStroke('release');
    const check = refreshProblems();
    if (!canLeaveEditing(check)) {
      note = leaveRefusal(check);
      renderEdit(describeProblems(check));
      return;
    }
    if ((draft !== layout || rebuiltWhole) && ui.edit) {
      ui.onLayoutSettled?.(draft);
      ui.edit.onLayout(draft, history);
      return;
    }
    editing = false;
    confirming = false;
    resizing = false;
    note = null;
    dropHighlights();
    setTrainShown(true);
    carsGroup.visible = true;
    renderEdit('');
  };
  // The table changed size: redraw it, rebuild the room around it, refit the sun and the camera's limits.
  const retable = (): void => {
    size = boardSize(draft);
    rebuildTable(world, draft);
    scene.remove(room);
    disposeTree(room);
    room = buildRoom(size);
    scene.add(room);
    skyPanes = collectSkyPanes(room);
    roomSurfaces = collectRoomSurfaces(room);
    person = room.getObjectByName(PERSON_NAME);
    bounds = roomBox(size);
    boardRadius = Math.hypot(size.width, size.depth) / 2;
    const sun = lights.find((light) => light.name === SUN_NAME);
    if (sun instanceof DirectionalLight) fitSun(sun, size);
    controls.maxTargetRadius = deskMode ? roomReach(bounds) : panLimit(size.width, size.depth);
    resize();
  };
  const showDraft = (next: Layout): void => {
    const whole = isWholeSwap(draft, next);
    const resized = !sameBoardSize(draft.board, next.board);
    draft = next;
    if (resized) retable();
    heightRun = false;
    if (hillClearance(draft) !== hillTop) {
      hillTop = hillClearance(draft);
      refitClearance();
    }
    if (whole) {
      // Nothing of the old layout stays drawn.
      rebuildAll(world, draft, { yardIds });
      rebuiltWhole = true;
      // The people drawn at start-up belong to the start-up stations: shown only while those stand where they did
      // (a resize can shift or drop them), and none on a table without any.
      people.group.visible = waitingFigures.group.visible = stationsOf(draft).length > 0 && sameStationSquares(layout, draft);
    } else rebuildEditable(world, draft);
    // New windows are new materials: gather the glow parts again and relight once.
    glow = collectGlow(scene);
    shownBlend = Number.NaN;
    refreshProblems();
  };
  // Ends the drag (the press let go, a second finger landed, or editing is being left): the orbit controls
  // come back, and the whole drag is one undo step — or none, when the hill is back where it began.
  const finishHillDrag = (): void => {
    if (!hillDrag) return;
    hillDrag = null;
    controls.enabled = true;
    const settled = history.present;
    if (draft === settled) return;
    if (sameHill(draft.hill, settled.hill)) {
      draft = settled;
      rebuildEditable(world, draft, ['hill']);
    } else {
      dragChangedLayout = true;
      heightRun = false;
      history = pushEdit(history, draft);
      note = null;
    }
    refreshProblems();
  };
  // Ends the paint or erase stroke: let go, the whole stroke is one undo step (none when it changed
  // nothing); broken off by a second finger or a cancelled press, the layout goes back to where it began.
  const finishStroke = (how: DragEnd): void => {
    if (!stroke) return;
    const { start, result, note: strokeNote } = stroke;
    stroke = null;
    strokeRefused = [];
    controls.enabled = true;
    if (how === 'release' && result !== start) {
      dragChangedLayout = true;
      heightRun = false;
      history = pushEdit(history, result);
      note = strokeNote;
      if (draft !== result) showDraft(result);
      else refreshProblems();
      return;
    }
    note = how === 'release' ? strokeNote : null;
    if (draft !== start) showDraft(start);
    else refreshProblems();
  };
  // Redraws just the hill and runs the checker again: the drag and the height both go through here.
  const redrawHill = (next: Layout): void => {
    if (next === draft) return;
    draft = next;
    rebuildEditable(world, draft, ['hill']);
    refreshProblems();
  };
  const setHeight = (height: number): void => {
    // Ignored while a hill drag is held, so one drag stays one undo step, and while the Clear board question is open.
    if (hillDrag || stroke || prompting()) return;
    const next = setHillHeight(draft, height);
    if (next === draft) return;
    const before = history.past[history.past.length - 1];
    if (heightRun && before && sameHill(before.hill, next.hill)) {
      // Back where the run began: no step at all, and the layout is the one it was.
      history = { past: history.past.slice(0, -1), present: before, future: [] };
      heightRun = false;
      note = null;
      hillTop = hillClearance(before);
      refitClearance();
      redrawHill(before);
      return;
    }
    hillTop = hillClearance(next);
    refitClearance();
    // A run of height changes is one undo step.
    history = heightRun ? { ...history, present: next, future: [] } : pushEdit(history, next);
    heightRun = true;
    note = null;
    redrawHill(next);
  };
  const editUi = ui.edit
    ? attachEditControls(ui.edit, {
        onToggle: () => {
          if (prompting()) return;
          if (editing) leaveEditing();
          else enterEditing();
        },
        onClear: () => {
          if (!editing || prompting() || hillDrag || stroke) return;
          pendingSize = clampBoardSize(draft.board);
          confirming = true;
          note = null;
          refreshProblems();
        },
        onCancelClear: () => {
          confirming = false;
          refreshProblems();
        },
        onSizeStep: (axis, delta) => {
          if (!confirming) return;
          const next = stepBoardSize(pendingSize, axis, delta);
          if (next === pendingSize) return;
          pendingSize = next;
          refreshProblems();
        },
        onConfirmClear: () => {
          if (!confirming) return;
          confirming = false;
          note = null;
          // A clear is one undoable step, like any edit; clearing a bare table changes nothing.
          if (!(isBare(draft) && sameBoardSize(draft.board, pendingSize))) history = pushEdit(history, emptyLayout(draft, pendingSize));
          showDraft(history.present);
        },
        onResize: () => {
          if (!editing || prompting() || hillDrag || stroke) return;
          pendingTrim = NO_TRIM;
          pendingResize = resizeLayout(draft, NO_TRIM);
          resizing = true;
          note = null;
          refreshProblems();
        },
        onResizeStep: (side, delta) => {
          if (!resizing) return;
          const next = stepTrim(draft.board, pendingTrim, side, delta);
          if (next === pendingTrim) return;
          pendingTrim = next;
          pendingResize = resizeLayout(draft, next);
          refreshProblems();
        },
        onCancelResize: () => {
          resizing = false;
          refreshProblems();
        },
        onConfirmResize: () => {
          if (!resizing) return;
          resizing = false;
          note = null;
          // A resize is one undoable step; the redraw of the table, the room and every part follows from the size change.
          const next = pendingResize.layout;
          if (next !== draft) {
            heightRun = false;
            history = pushEdit(history, next);
          }
          showDraft(history.present);
        },
        onHistory: (action) => {
          // Ignored while a hill drag is held, as the height is: undoing under a live drag would let the
          // drag's next move lay its stale starting hill over the undone layout and drop the redo steps.
          // The Clear board question waits for its answer too.
          if (!editing || hillDrag || stroke || prompting()) return;
          const next = action === 'undo' ? undo(history) : redo(history);
          if (next === history) return;
          history = next;
          note = null;
          showDraft(history.present);
        },
        onTool: (next) => {
          if (prompting() || stroke) return;
          tool = next;
          note = null;
          if (editing) refreshProblems();
          else renderEdit('');
        },
        onLayer: (next) => {
          // A stroke is laid on the layer it began on.
          if (prompting() || stroke) return;
          layer = next;
          note = null;
          if (editing) refreshProblems();
          else renderEdit('');
        },
        onHillHeight: (height) => {
          if (editing) setHeight(height);
        },
        onHillStep: (delta) => {
          if (editing && draft.hill) setHeight(draft.hill.height + delta * HILL_HEIGHT_STEP);
        },
      })
    : null;
  renderEdit('');
  const detachEditTap = attachTap(canvas, (clientX, clientY) => {
    if (!editing || prompting()) return;
    // A press that grabbed the hill and really moved it is a drag, not a tool use; one that moved nothing is a tap.
    if (dragChangedLayout) {
      dragChangedLayout = false;
      return;
    }
    const cell = pickCell(camera, pointerToNdc(clientX, clientY, canvas.getBoundingClientRect()), draft, world.position);
    if (!cell) return;
    const result = applyTool(draft, tool, cell, layout, layer);
    note = result.note;
    if (result.layout !== draft) {
      heightRun = false;
      history = pushEdit(history, result.layout);
      showDraft(history.present);
    } else refreshProblems();
  }, undefined, (event) => {
    dragChangedLayout = false;
    return isPrimaryPress(event);
  });
  // Pressing on the drawn hill while editing drags it a whole square at a time. The grab runs in the
  // capture phase, before the orbit controls' own press, and switches them off until the press ends.
  const detachHillDrag = attachDrag(canvas, {
    grab(event) {
      if (!editing || prompting() || !draft.hill || !isPrimaryPress(event)) return false;
      const ndc = pointerToNdc(event.clientX, event.clientY, canvas.getBoundingClientRect());
      // Which part of the hill comes from the mound under the pointer, how far it moved from the grass plane.
      const handleCell = pickHill(camera, ndc, world, draft.board);
      if (!handleCell) return false;
      const from = pickCell(camera, ndc, draft, world.position) ?? handleCell;
      const drag = startHillDrag(draft.hill, handleCell, from);
      if (!drag) return false;
      hillDrag = drag;
      controls.enabled = false;
      return true;
    },
    move(event) {
      if (!editing || !hillDrag || !draft.hill) return;
      const to = pickCell(camera, pointerToNdc(event.clientX, event.clientY, canvas.getBoundingClientRect()), draft, world.position);
      if (to) redrawHill(shapeHill(draft, dragHill(hillDrag, to, draft.board)));
    },
    end: () => finishHillDrag(),
  });
  // With Paint or Erase chosen, a one-finger or left-button press draws a stroke instead of moving the
  // view. Registered after the hill drag, so a press on the mound is the hill's; two fingers, a right
  // or Shift press and the keys still move the view. Each new square works the whole stroke out again
  // from the layout it began on, and redraws; letting go records it once.
  const strokePoint = (event: PointerEvent) => pickBoardPoint(camera, pointerToNdc(event.clientX, event.clientY, canvas.getBoundingClientRect()), world.position);
  const applyStroke = (current: NonNullable<typeof stroke>, cells: readonly Cell[]): void => {
    const outcome = current.tool === 'erase' ? eraseStroke(current.start, cells, current.layer) : paintStroke(current.start, cells, current.layer, layout);
    stroke = { ...current, cells, result: outcome.layout, note: outcome.note };
    strokeRefused = outcome.refused;
    if (outcome.layout !== draft) showDraft(outcome.layout);
    else refreshProblems();
  };
  const detachStrokeDrag = attachDrag(canvas, {
    grab(event) {
      if (!editing || prompting() || hillDrag || (tool !== 'paint' && tool !== 'erase') || !isPrimaryPress(event)) return false;
      // Shift, Control or Command with the left button turns the view, as without a stroke tool.
      if (event.shiftKey || event.metaKey || event.ctrlKey) return false;
      const point = strokePoint(event);
      const cell = point ? strokeCellAt(point, undefined, draft.board) : null;
      if (!cell) return false;
      controls.enabled = false;
      const current = { start: draft, cells: [cell], tool, layer, result: draft, note: null };
      stroke = current;
      applyStroke(current, current.cells);
      return true;
    },
    move(event) {
      if (!editing || !stroke) return;
      const point = strokePoint(event);
      const cell = point ? strokeCellAt(point, stroke.cells[stroke.cells.length - 1], draft.board) : null;
      if (!cell) return;
      const cells = extendStroke(stroke.cells, cell);
      if (cells !== stroke.cells) applyStroke(stroke, cells);
    },
    end: (how) => finishStroke(how),
  });
  const placementOf = (object: Object3D): SoundPlacement => {
    object.getWorldPosition(enginePosition).applyMatrix4(camera.matrixWorldInverse);
    return soundPlacement({
      x: enginePosition.x,
      y: enginePosition.y,
      z: enginePosition.z,
      tanHalfFov: Math.tan((FOV_DEGREES * Math.PI) / 360),
      aspect: camera.aspect,
      closest: controls.minDistance,
      farthest: controls.maxDistance,
    });
  };

  renderer.setAnimationLoop((time) => {
    // The whistle needs no track, so its clock runs every frame.
    applyHold({ type: 'tick' });
    let carCues: CarSoundCues = [];
    // three.js hands the frame time in milliseconds; the timer turns it into
    // seconds since the previous frame.
    const dt = timer.update(time).getDelta();
    // Last frame drew the camera inside the room; work from the offset the person chose.
    camera.position.copy(controls.target).add(wanted);
    // Weight follows the same kind-order rule the drawing uses; coaches are weighed as open wagons.
    const kinds = trainKind === 'freight' ? consistKinds(wagonCount) : undefined;
    const load: TrainLoad = { wagonCount, kinds, gradient: travelGradient(slopeUnderEngine, throttle.direction) };
    const config = loadedConfig(DEFAULT_THROTTLE_CONFIG, load);
    const wasMoving = throttle.speed;
    const headed = throttle.direction;
    throttle = stepThrottle(throttle, dt, config);
    if (path && route && locomotive && !editing) {
      const reach = trainSpanNow();
      // The route never wraps; it works out the way ahead (and behind) from the turnouts' settings,
      // and the step is what the engine really moved (less than asked at the end of the rails).
      const ran = route.advance(distance, advanceAlong(distance, throttle.speed, dt) - distance, settings, distance - reach.rear, reach.front - distance);
      distance = ran.distance;
      const step = ran.moved;
      // Crossings and the station read the main loop: where the engine is on it, or the step added on while it is on a branch.
      loopDistance = loopDistanceAt(route, path, distance) ?? (((loopDistance + step) % path.length) + path.length) % path.length;
      // The stop score and the timetable count a train only while all of it stands on the main loop, where
      // the platforms are; on a branch `loopDistance` is an estimate and would grade a platform it is not beside.
      const reachNow = trainSpanNow();
      const wholeOnLoop = trainOnLoop(route, path, reachNow.rear, reachNow.front);
      if (delivery && trainKind === 'freight') delivery = stepDelivery(delivery, { dt, loopDistance, speed: throttle.speed, onLoop: wholeOnLoop });
      // The first wagon shows the job's goods while they are aboard; dressed only when the kind or number changes.
      const aboard = loadAboard(delivery);
      const aboardKey = aboard ? `${aboard.kind}:${aboard.units}` : '';
      if (aboardKey !== shownLoad) {
        showLoad(wagons, aboard);
        shownLoad = aboardKey;
      }
      if (wholeOnLoop && cameToRest(wasMoving, throttle.speed)) {
        // Judged on the main loop, where the platforms are, against the way the train was going,
        // even if a reverse flips it this frame.
        const leading = leadingEdge(loopDistance, headed, LOCOMOTIVE_LENGTH, wagonCount, lengthFor(trainKind), COUPLING_GAP, slack.extraGaps);
        const result = scoreStop(leading, headed, platforms, path.length);
        if (result) {
          bestStop = Math.max(bestStop, result.points);
          const text = describeStop(result, bestStop);
          if (ui.stopReadout && text !== lastStopText) {
            lastStopText = text;
            ui.stopReadout.textContent = text;
            ui.stopReadout.dataset.grade = result.grade;
            ui.stopReadout.hidden = false;
          }
        }
      }
      const angleBefore = locoWheelAngle;
      locoWheelAngle = advanceWheelAngle(locoWheelAngle, step, LOCOMOTIVE_WHEEL_RADIUS);
      // Uncapped on purpose: `stepSlack` caps it as `advanceAlong` does.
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
      const extent = trainExtent(loopDistance, LOCOMOTIVE_LENGTH, wagonCount, lengthFor(trainKind), COUPLING_GAP, slack.extraGaps);
      const heading = throttle.direction === 'forward' ? 1 : -1;
      for (const crossing of crossings) {
        crossing.state = stepCrossing(crossing.state, barriersWanted(crossing.span, extent, heading, path.length), dt);
        placeCrossing(crossing.group, crossing.state);
      }
      const pose = route.poseAt(distance);
      placeLocomotive(locomotive, pose);
      spinWheels(locomotive, locoWheelAngle);
      placeRods(locomotive, locoWheelAngle);
      placeMainRods(locomotive, locoWheelAngle);
      placeValveGear(locomotive, locoWheelAngle);
      // Beats count from the wheel's angle before it wrapped, plus how far it turned.
      smokeState = stepSmoke(smokeState, {
        source: chimneyTop(pose),
        wheelAngle: angleBefore,
        turned: step / LOCOMOTIVE_WHEEL_RADIUS,
        effort: throttleEffort(throttle, config),
        dt,
        ...(confine ? { confine } : {}),
      });
      placeSmoke(smoke, smokeState, smokeBrightness);
      // The engine is placed by its centre; the first coupling hangs off its
      // rear buffer. The route does not wrap, so `wagonPoses` hands it the distance as it is.
      const locoRearDistance = distance - LOCOMOTIVE_LENGTH / 2;
      const consist = consistFor(trainKind);
      placeWagons(consist, wagonPoses(route, locoRearDistance, wagonCount, slack.extraGaps, sizesFor(trainKind)), RAIL_TOP);
      consist.children.forEach((wagon, k) => spinWheels(wagon, wagonWheelAngles[k] ?? 0));
      setTrainLamps(locomotive, consist, throttle.direction);
      // `extent` is both ends of the train, from the same gap sum the wagons are placed by.
      const target = targetId ? stopById.get(targetId) : undefined;
      const span = target?.span;
      const before = timetable;
      if (trainKind === 'passenger') timetable = stepTimetable(
        timetable,
        dt,
        {
          atPlatform: wholeOnLoop && !!span && trainAtPlatform(span, extent.front, extent.rear, path.length),
          stopped: throttle.speed === 0,
          passengerTrain: trainKind === 'passenger',
          coachCount: wagonCount,
        },
        DEFAULT_TIMETABLE_CONFIG,
      );
      // Only the frame a stop becomes `boarded` counts; it stays `boarded` until the train moves on.
      const shownTarget = targetId;
      stopHeading = arrivalHeading(stopHeading, before.stop, timetable.stop, headed);
      targetId = advanceTarget(stopOrder, targetId, before.stop, timetable.stop, stopHeading);
      const objective = objectiveNow();
      timetableUi.render(timetable, undefined, objective.stationName, objective.timetablePaused);
      if (timetable.waiting !== shownWaiting || targetId !== shownTarget) {
        shownWaiting = timetable.waiting;
        waitingFigures.setCount(targetId ? shownWaiting : 0, targetId);
      }
    }
    // With the train put away the barriers lift: step them with nothing near.
    if (editing) {
      for (const crossing of crossings) {
        crossing.state = stepCrossing(crossing.state, false, dt);
        placeCrossing(crossing.group, crossing.state);
      }
    }
    // After this frame's barriers are stepped, so the cars see what the lamps show.
    // While editing the cars are put away and not stepped; leaving on a changed layout restarts the app, which builds them again.
    if (roadPath && !editing) {
      const stops = trafficStops(crossingsOnRoad, roadPath.length);
      traffic = stepTraffic(traffic, dt, stops, roadPath.length);
      // Each stream has its own stop lines; car ids never overlap, so one state serves both.
      const forwardSound = stepCarSounds(carSound, { dt, cars: traffic.forward, stops: stops.forward });
      const reverseSound = stepCarSounds(forwardSound.state, { dt, cars: traffic.reverse, stops: stops.reverse });
      carSound = reverseSound.state;
      carCues = [...forwardSound.cues, ...reverseSound.cues];
      placeCars(carsGroup, trafficPoses(roadPath, traffic), ROAD_TOP, decks);
    }
    people.place(timer.getElapsed());
    waitingFigures.place(timer.getElapsed());
    throttleUi.render(throttle);
    const deliveryText = objectiveNow().instruction;
    if (ui.deliveryReadout && deliveryText !== lastDeliveryText) {
      ui.deliveryReadout.textContent = deliveryText;
      ui.deliveryReadout.hidden = deliveryText === '';
    }
    lastDeliveryText = deliveryText;
    const keyStep = anyCameraKeyHeld(heldKeys) ? cameraKeyStep(heldKeys, dt) : emptyStep();
    const viewStep = addSteps(keyStep, touchpadPending);
    touchpadPending = emptyStep();
    if (!isEmptyStep(viewStep)) {
      const keyOffset = camera.position.clone().sub(controls.target);
      const next = applyCameraKeyStep(viewStep, controls.target, keyOffset, {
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
      applyDaylight(scene, world, daylight.blend, glow, skyPanes, roomSurfaces);
      smokeBrightness = unlitBrightness(daylight.blend);
    }
    // The firebox is the one glow part written every frame, after the fade so the fade never overwrites it.
    if (locomotive) flickerFirebox(locomotive, timer.getElapsed(), daylight.blend);
    if (person && person instanceof Group) animatePerson(person, timer.getElapsed());
    if (shownTimeOfDay(daylight) !== paintedTimeOfDay) paintTimeOfDay();
    wagonsUi.render(wagonCount, canChangeWagons(throttle), trainKind);
    if (glide) {
      glide.elapsed += dt;
      const t = ease(glide.elapsed / RESET_SECONDS);
      const desk = glide.to === 'desk' ? deskView(bounds, camera.aspect, FOV_DEGREES) : null;
      const toTarget = desk ? desk.target : { x: 0, y: 0, z: 0 };
      const home = desk ? desk.offset : clampInsideRoom(toTarget, startOffset(framed), bounds, MAX_POLAR_ANGLE, CAMERA_MARGIN);
      const offset = blendOffset(glide.fromOffset, home, t);
      controls.target.set(
        glide.fromTarget.x + (toTarget.x - glide.fromTarget.x) * t,
        glide.fromTarget.y + (toTarget.y - glide.fromTarget.y) * t,
        glide.fromTarget.z + (toTarget.z - glide.fromTarget.z) * t,
      );
      camera.position.set(controls.target.x + offset.x, controls.target.y + offset.y, controls.target.z + offset.z);
      if (t >= 1) {
        // The wanted offset is the plain start view (or the desk view); the room slides the drawn camera onto the same spot.
        const start = desk ? desk.offset : startOffset(framed);
        if (desk) deskPristine = true;
        else deskMode = false;
        glide = null;
        camera.position.set(controls.target.x + start.x, controls.target.y + start.y, controls.target.z + start.z);
      }
    }
    // The controls clamp the polar angle to this limit, but before they apply
    // the frame's zoom, so the limit set here is for last frame's distance.
    // Far out it is the plain limit.
    // After following lets go the radius shrinks back to the pan limit as the
    // target comes inside it, so the controls never snap the target inward.
    if (!following && !deskMode) {
      controls.maxTargetRadius = releaseRadius(controls.maxTargetRadius, panLimit(size.width, size.depth), controls.target.distanceTo(controls.cursor));
    } else if (following) {
      controls.maxTargetRadius = releaseRadius(controls.maxTargetRadius, boardRadius, controls.target.distanceTo(controls.cursor));
    }
    controls.maxPolarAngle = polarLimit(camera.position.distanceTo(controls.target), clearance);
    controls.update();
    // With zoom-to-cursor off, only a pan moves the target: a gesture begun
    // while following that moved it means the person took over.
    if (following && followedTarget && followReleased(gesture.sinceFollow, followedTarget, controls.target)) setFollowing(false);
    // Once following lets go the radius limit may still be wider than the
    // board's short side: keep the centre of the screen over the table.
    if (!following) {
      const inside = clampViewTarget(controls.target, deskMode, size.width / 2, size.depth / 2, bounds, CAMERA_MARGIN);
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
    takeWanted();
    if (settleWanted) {
      settleWanted = false;
      const inside = clampInsideRoom(controls.target, wanted, bounds, MAX_POLAR_ANGLE, CAMERA_MARGIN);
      wanted.set(inside.x, inside.y, inside.z);
    }
    keepInsideRoom();
    const viewNow = currentPose();
    // Damping nudges the view by invisible amounts for a while; only a real move restarts the wait.
    const tracked = trackPose(lastPose, viewNow);
    const stepped = stepSaveTimer(saveTimer, tracked.moved, dt);
    saveTimer = stepped.timer;
    lastPose = tracked.anchor;
    latestPose = viewNow;
    if (stepped.save) writeSetting(store, cameraPoseSlot, viewNow);
    // The camera's final place for the frame is known; where a sound's source sits
    // relative to it decides the stereo pan and loudness.
    camera.updateMatrixWorld();
    if (locomotive) player.place(placementOf(locomotive));
    if (roadPath) {
      player.playCars(
        carCues.map((cue) => {
          const child = carsGroup.children[cue.id];
          return {
            ...cue,
            hum: child && child.visible && !editing ? cue.hum : 0,
            placement: child ? placementOf(child) : { pan: 0, gain: 1 },
          };
        }),
      );
    }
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
    window.removeEventListener('wheel', onWheel, { capture: true });
    window.removeEventListener('keydown', onControlKey);
    window.removeEventListener('keyup', onControlKey);
    window.removeEventListener('blur', onControlBlur);
    canvas.removeEventListener('gesturestart', onGestureStart);
    canvas.removeEventListener('gesturechange', onGestureChange);
    canvas.removeEventListener('gestureend', onGestureEnd);
    canvas.removeEventListener('pointerdown', onTouchDown);
    canvas.removeEventListener('pointermove', onHoverMove);
    canvas.removeEventListener('pointerleave', hideStationTag);
    canvas.removeEventListener('pointerdown', hideStationTag);
    canvas.removeEventListener('wheel', hideStationTag);
    if (hoverFrame !== 0) cancelAnimationFrame(hoverFrame);
    stationTag.remove();
    canvas.removeEventListener('pointermove', onTouchMove);
    canvas.removeEventListener('pointerup', onTouchUp);
    canvas.removeEventListener('pointercancel', onTouchUp);
    detachTap();
    detachEditTap();
    detachHillDrag();
    detachStrokeDrag();
    editUi?.dispose();
    // The view is written now, so a fresh app started on an edited layout opens where this one stood.
    onPageHide();
    controls.removeEventListener('start', cancelGlide);
    controls.removeEventListener('start', noteGestureStart);
    controls.removeEventListener('end', noteGestureEnd);
    canvas.removeEventListener('dblclick', onDoubleClick);
    ui.resetView?.removeEventListener('click', onResetClick);
    ui.lookDesk?.removeEventListener('click', onLookDeskClick);
    ui.timeOfDay?.removeEventListener('click', onTimeOfDayClick);
    ui.runDay?.removeEventListener('click', onRunDayClick);
    ui.followTrain?.removeEventListener('click', onFollowClick);
    window.removeEventListener('keydown', onViewKeyDown);
    throttleUi.dispose();
    timetableUi.dispose();
    panelsUi.dispose();
    soundUi.dispose();
    applyHold({ type: 'release-all' });
    applyHold({ type: 'tick' });
    player.dispose();
    trainUi.dispose();
    wagonsUi.dispose();
    timer.dispose();
    controls.dispose();
    // Done editing starts a fresh app on this same canvas and its one WebGL context, so
    // everything this scene put on the graphics card is freed here, or each edit would keep it.
    disposeTree(scene);
    renderer.dispose();
  };
}
