import { Color, DirectionalLight, Group, Matrix4, PCFShadowMap, type Object3D, PerspectiveCamera, Scene, Timer, Vector2, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { sampleFrame, track } from './analytics';
import { playSnapshot, type PlaySnapshot } from './play/readout';
import { attachThrottleControls } from './drive/controls';
import { type DriveButton, driveFace, GO_NOTCH, pressDriveButton } from './drive/driveBar';
import { type AskFrame, type AskState, type AskStep, delivering, flagStation, markedStretch, newAsk, pressAsk, slowFor, stepAsk, thereAndBack } from './drive/ask';
import { aheadOfStop, beforeBuffer, hurryCrossing, NOTHING_AHEAD, type Paced, pacedConfig, pacedPar, pacedParAndBack, hurryTraffic, shortOfFlag, crossingSpeed } from './drive/pace';
import {
  besideAtRest,
  boards,
  keepWish,
  keptWish,
  type KeptWish,
  possibleWishes,
  visitorWish,
  mainLineStations,
  NO_MEMORY,
  nextWish,
  onwardDirection,
  PEOPLE_WAITING,
  plannedDistance,
  type Plan,
  type Ride,
  SECOND_STATION_LINE,
  sideLine,
  type Wish,
  type WishFacts,
  type WishMemory,
  waitingText,
} from './drive/wishPlan';
import { coupleGap, COUPLE_SECONDS } from './drive/couple';
import { fitTicket, loadPicture } from './drive/ticketText';
import { attachWishCards, NO_CARDS } from './drive/wishCards';
import {
  ASK_LINES,
  asking as requestFor,
  type Builder,
  builtThings,
  type BuildThing,
  cardRequest,
  delivers,
  freshWish,
  HOW_LINES,
  lookAt,
  newestStation,
  treedStations,
  unlockedLoads,
  wasAsked,
} from './drive/buildAsk';
import { COACH_COUNT, dressFor, keptOffer, loadName, newOffer, offerWishes, pickWish, wishKey, type WishOffer } from './drive/wishOffer';
import { noseAt, type StopZone } from './drive/stopZone';
import { hereLine, pressDriveLine, stationNeededLine, type VisitorKind, WELCOME_LINE, welcomeLine } from './drive/visitor';
import { buildVisitor, hopVisitor, type VisitorHop } from './render/visitor';
import { HOP_SECONDS } from './render/cheer';
import { besideStations, clearOfBranches, mainAt, mainRouteStart, readWish, stationZone, type TrainOnRoute } from './drive/wishTrack';
import type { IdeaFrame, ScreenRect } from './drive/ideaCard';
import type { IdeaCode } from './drive/ideas';
import { NEW_IDEA_WATCH, stepIdeaWatch, trackFacts } from './drive/ideaWatch';
import { CHEER_TITLE, type CheerState, cheerLine, cheerPhase, createCheer, nextNearThing, cheerSentence, sinceHouse, stepCheer } from './drive/cheer';
import { flagDistance, NEW_RIDE_CLOCK, parSeconds, quick, type RideClock, type Stars, starsFor, stepRideClock } from './drive/stars';
import { playerCameToRest, STOP_MARK_INSET } from './drive/stopScore';
import { loadedConfig } from './drive/load';
import { buildHop, type HopRig } from './render/cheer';
import { PLATFORM_DEPTH, PLATFORM_TOP } from './render/station';
import { buildTown, POP_SECONDS, popScale, type TownRig } from './render/town';
import { PLATFORM_EDGE_OFFSET } from './track/constants';
import { planTowns, TOWN_STEPS, townCount, townNews, townNext, type TownItem, type TownPlan } from './track/town';
import { buildCoaches } from './render/coaches';
import { buildFlag, FLAG, flagSpot, placeFlag } from './render/flag';
import { buildStopMarks, placeStopMarks } from './render/stopMarks';
import { starReasons, stopDashes, type StopDash, type StopVerdict } from './drive/starReasons';
import { buildWaiting } from './render/waiting';
import { setHillSeeThrough } from './render/hill';
import { createRideHold } from './render/rideHold';
import { type SafeArea } from './render/rideView';
import { keepClear, stationPoints } from './render/keepClear';
import { hiddenStations, setStationSeeThrough } from './render/stationSeeThrough';
import { attachEditControls, type EditElements, type EditHandlers } from './edit/controls';
import { attachDrag, type DragEnd } from './edit/dragListener';
import { attachBuildControls, createDrawHint, type BuildElements } from './edit/buildControls';
import { driveState, isBigTable, keyAllowed, rowMessage, shortMessage, STATION_LINE, tapActs } from './edit/buildRow';
import { hereSpot } from './edit/hereSpot';
import { changeLine, changeReason } from './drive/wishChange';
import { buildStationTap, stationSpotSearch } from './edit/buildStation';
import { rubOut } from './edit/rubOut';
import { areaRect, bulldozeArea, clampedCellAt, describeArea, previewArea, type AreaPreview } from './edit/bulldoze';
import { handCells } from './edit/handLine';
import { extendStroke, type StrokeResult, strokeCellAt } from './edit/paint';
import { previewHover } from './edit/hoverPreview';
import { applyToolThroughTrees, previewKindStroke } from './edit/kindPreview';
import { deadEnds } from './track/connectivity';
import { LOOP_MESSAGE, loopMessage, NEARLY_MESSAGE } from './edit/loopCheck';
import { refusalCode } from './edit/noteCodes';
import { type BrushMode, type BrushPreview, type BrushSize, describeBrushPreview, extendBrush, previewBrush } from './edit/sceneryBrush';
import { describeSlopePreview, previewSlope, type SlopeMode } from './edit/slope';
import { describeStrokePreview, type StrokePreview } from './edit/strokePreview';
import { dragHill, HILL_HEIGHT_STEP, type HillDrag, sameHill, setHillHeight, shapeHill, startHillDrag } from './edit/hill';
import { createHistory, type EditHistory, resumeHistory, pushEdit, undo, redo, canUndo, canRedo } from './edit/history';
import { growHistory, grownLayout } from './edit/growTable';
import { checkLayout, describeProblems, type Layer, type LayoutCheck, tapNote, type Tool } from './edit/edit';
import { type BoardSize, clampBoardSize, sameBoardSize, stepBoardSize } from './edit/boardSize';
import { sameDrawing } from './track/savedLayout';
import { emptyLayout, isBare, isWholeSwap, onlyStationsChanged } from './edit/empty';
import { describeRemoval, NO_TRIM, resizeLayout, sameStationSquares, stepTrim, type Trim, trimmedBoard } from './edit/resize';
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
import { type AudioContextLike, createSoundPlayer } from './sound/player';
import { keepTones } from './sound/tones';
import { echoStarted, tunnelEcho } from './sound/echo';
import { type CarSoundCues, createCarSounds, stepCarSounds } from './sound/cars';
import { type SoundPlacement, soundPlacement } from './sound/spatial';
import { frameConfig, stepTrain } from './drive/driveStep';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG, stepThrottle, throttleEffort, throttlePhase } from './drive/throttle';
import { buildCars, placeCars } from './render/cars';
import { DECK_TOP, findCrossings, placeCrossing } from './render/crossing';
import {
  applyDaylight,
  collectGlow,
  collectRoomSurfaces,
  collectSkyPanes,
  createDaylight,
  paintDaylightButtons,
  shownTimeOfDay,
  stepDaylight,
  toggleDayNight,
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
import { resumeRung, rungFromAddress } from './render/look/rungs';
import { createLook } from './render/look/stage';
import { dropRoomLight } from './render/look/roomLight';
import { buildWarmSet } from './render/warm';
import { freeStuff, useRung } from './render/look/stuff';
import { setTrainLamps } from './render/lamps';
import { chimneyTop, findLocomotive, LOCOMOTIVE_LENGTH, LOCOMOTIVE_WHEEL_RADIUS, placeLocomotive, placeMainRods, placeRods, placeValveGear } from './render/locomotive';
import { approachOffset, OPENING_DISTANCE, openingOffset } from './render/openingView';
import { PALETTE } from './render/palette';
import { buildSmoke, placeSmoke } from './render/smoke';
import { buildPeople } from './render/people';
import { animatePerson, PERSON_NAME } from './render/person';
import { buildRoom } from './render/room';
import { reflectionStrength } from './render/reflection';
import { collectStationLampHeads, engineLampOf, placeReflections, stationReflector, WINDOW_GLASS_NAME } from './render/windowGlass';
import { CAMERA_MARGIN, clampInsideRoom, clampViewTarget, refitOffset, roomBox, roomReach } from './render/roomCamera';
import { ROAD_TOP } from './render/road';
import { pickBoardPoint, pickCell, pickHill, pickStation, pickTurnout } from './render/pick';
import { placeTag } from './render/stationTag';
import { createSceneryGhost } from './render/sceneryGhost';
import { createStrokeGhost } from './render/strokeGhost';
import { createStrokePlatforms } from './render/strokePlatforms';
import { buildHoverPreview } from './render/hoverPreview';
import { buildGrid, GRID_NAME } from './render/grid';
import { buildLooseEnds, glowOpacity, setGlow } from './render/looseEnds';
import { buildBulldozePreview, buildHighlights, buildSelection, buildStationSpots, hillLift } from './render/highlight';
import { tableViewOffset } from './render/tableView';
import { RAIL_TOP } from './render/track';
import { findTurnout, setTurnoutIndicator } from './render/turnout';
import { closeLimits, closestZoom, computeViewport, farPlane, fitDistance, liftOffset, MAX_POLAR_ANGLE, panLimit, pointerToNdc, polarLimit } from './render/viewport';
import { paintTrain } from './render/trainPaint';
import { buildWagons, FLOOR_TOP, placeWagons, setConsistLength, showLoad, WAGON_WHEEL_RADIUS } from './render/wagons';
import { spinWheels } from './render/wheels';
import { buildWorld, disposeTree, rebuildAll, rebuildEditable, rebuildStations, rebuildTable } from './render/world';
import { barriersWanted, createCrossingState, levelCrossings, stepCrossing, trainExtent } from './track/crossings';
import { boardSize, type Cell, cellAt, cellCenter, platformFootprint } from './track/geometry';
import { issueCells } from './track/issues';
import { cellKey } from './track/pieces';
import { stationAt, stationCells, stationRun, stationsOf } from './track/stations';
import { planStationStops } from './drive/stationStops';
import { fittingWagons } from './drive/fitTrain';
import { SELF_DRIVE_OFF, type SelfDriveState, stepSelfDrive } from './drive/selfDrive';
import { attachStationBubbles, JOIN_NOTE, MAIN_LINE_NOTE } from './drive/stationBubbles';
import { abovePlatform, screenPoint } from './render/screenPoint';
import { roomToBuffer } from './track/bufferStops';
import { NO_TRACK_NOTE, tidyCopy } from './track/tidyCopy';
import { changePlatformLength, describeSelection, flipStation, keepSelection, MOVE_HINT, moveStation, moveTap, platformLength, removeStation, renameStation, selectedStation, stationAnchor, type StationEdit, type StationSelection } from './edit/station';
import { hillClearance } from './track/hill';
import { walkMainRoute } from './track/mainRoute';
import { ROUTE_LOOKAHEAD, createRoute, placeTrain, routeStart, runLength, spansOnRoute, type TrainRoute } from './track/route';
import { defaultSettings, settingOf, toggleTurnout } from './track/turnouts';
import { CAR_COUNT, createTraffic, stopLines, type Traffic, trafficPoses, trafficStops } from './track/cars';
import { buildRoadPath } from './track/roadPath';
import { createSlack, SLACK_MAX, stepSlack, wagonSteps } from './track/slack';
import { createSmoke, stepSmoke } from './track/smoke';
import { insideBore, tunnelBore } from './track/tunnelBore';
import { tunnelConfiner } from './track/tunnelSmoke';
import type { Layout, Point2 } from './track/types';
import {
  COACH_LENGTH,
  COACH_SIZE,
  consistKinds,
  COUPLING_GAP,
  MAX_WAGON_COUNT,
  WAGON_COUNT,
  WAGON_LENGTH,
  trainSpan,
  vehicleCentres,
  wagonPoses,
  type VehicleSize,
} from './track/wagons';
import { advanceWheelAngle } from './track/wheels';

const FOV_DEGREES = 45;
/** Scratch for the engine's position in camera space, one per page. */
const enginePosition = new Vector3();
/** Room left around the board when framing it. */
const FRAME_PADDING = 1.1;
/** A bigger table: how long the old view stands, and how long the pull back takes. */
const GROWTH_WAIT_SECONDS = 0.5;
const GROWTH_SECONDS = 1.5;
/** How fast the view follows the train and the flag: the time constant, in seconds. */
const RIDE_EASE_SECONDS = 0.5;
/** Kept clear inside the free part of the screen, in normalised device coordinates. */
const SAFE_MARGIN = 0.12;
/** Kept clear round each panel, in normalised device coordinates. */
const PANEL_MARGIN = 0.02;
/** A station fitted to the free band's edge must not also count as touching the panel there. */
const PANEL_TOUCH = 0.004;
/** The heights of a vehicle looked at for a station in front of it, and how far towards the camera its near side is. */
const SIGHT_HEIGHTS = [0.1, 0.25, 0.4] as const;
const SIGHT_REACH = 0.15;
/** A ride's people travel in at most this many coaches. */
const MAX_COACHES = COACH_COUNT;
/** A pointer that moved this far with a button held has taken the view. */
const DRAG_PIXELS = 6;

/** Pixels between the gold on the track and its tag. */
const STOP_TAG_GAP = 22;

// One renderer for each canvas, for as long as the page: the game is started again for Drive, a new railway or a
// bigger table, and the shaders, the room's light and the stuffs stay made.
const renderers = new WeakMap<HTMLCanvasElement, WebGLRenderer>();

function rendererFor(canvas: HTMLCanvasElement): WebGLRenderer {
  let renderer = renderers.get(canvas);
  if (!renderer) {
    renderer = new WebGLRenderer({ canvas, antialias: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderers.set(canvas, renderer);
  }
  return renderer;
}

// One audio context for the page, made before the first press: making one takes a long moment (85 ms measured), which
// would otherwise fall on the first press of every start of the game. The browser keeps it silent until a gesture.
let audio: AudioContext | null = null;

function makeAudio(): AudioContext | null {
  try {
    audio ??= new AudioContext();
  } catch {
    // No Web Audio: the player finds that out for itself.
  }
  return audio;
}

/**
 * The page's context as one start of the game's own: it plays into an outlet that closing disconnects, after
 * stopping every tone that start had running.
 */
function soundContext(): AudioContextLike {
  const context = makeAudio() ?? new AudioContext();
  const outlet = context.createGain();
  outlet.connect(context.destination);
  const tones = keepTones();
  return {
    get currentTime() {
      return context.currentTime;
    },
    get sampleRate() {
      return context.sampleRate;
    },
    get state() {
      return context.state;
    },
    destination: outlet,
    createOscillator: () => {
      return tones.keep(context.createOscillator());
    },
    createGain: () => context.createGain(),
    createBiquadFilter: () => context.createBiquadFilter(),
    createBuffer: (channels: number, length: number, rate: number) => context.createBuffer(channels, length, rate),
    createBufferSource: () => context.createBufferSource(),
    // Left out where the browser has none: the player looks for it, and goes without.
    ...('createStereoPanner' in context ? { createStereoPanner: () => context.createStereoPanner() } : {}),
    createDelay: (seconds: number) => context.createDelay(seconds),
    resume: () => context.resume(),
    suspend: () => context.suspend(),
    close: () => {
      tones.stopAll();
      outlet.disconnect();
      return Promise.resolve();
    },
  } as unknown as AudioContextLike;
}

/** How long the search for station squares may take between two pictures, in ms. */
const SPOT_SEARCH_MS = 4;

/**
 * Draws `layout` on `canvas` and keeps it interactive. Mobile and desktop
 * share this one canvas and scene tree; they differ only in input (drag to
 * slide the table, right-drag or Shift-drag to turn it, wheel to zoom toward
 * the pointer; or one finger to slide, two to turn and pinch — the gesture
 * map is `cameraInput.ts`) and in viewport, both handled here. A double-click
 * or the Whole table button glides back to the board. The board stands on a
 * table in a pixel-art room (`room.ts`); the camera never leaves it.
 * Follow train (button or F) keeps the orbit target on the engine; a pan,
 * Whole table or a double-click lets go. Only a gesture begun after following
 * started, or one still held when it started, counts as a pan: the damped
 * tail of one already let go is ridden out.
 * Both shells also share the driving bar (GO / STOP and its small buttons) and the one card
 * that says what to do; they differ only in whether a tap or a click presses the buttons. The orbit controls never listen to the
 * keyboard; the camera keys (`cameraKeys.ts`: + - zoom, Q E turn, I J K L
 * slide, 0 focus board) are applied here by writing target and position, and the
 * throttle's keys drive the engine — the two sets are disjoint. The touchpad
 * works alongside them with no keys (`trackpad.ts`): two-finger scroll
 * slides, pinch zooms, and a Safari twist turns (Shift or Option with a
 * scroll also turns, for Chrome and Firefox, which never send the twist).
 * On a touch screen two fingers pinch, twist and slide, as on a phone. Both
 * go through the same per-frame step as the keys.
 * The Whistle and Sound buttons (in the driving bar) are the same elements for tap and click; sound stays silent until the
 * first click, tap or key press anywhere on the page. The engine's sounds are
 * panned and quietened by where it sits relative to the camera, and each car
 * hums, and now and then toots at a closed crossing, from where it sits. The
 * engine's sounds pick up a short echo while it is inside the tunnel.
 * Throws when the browser cannot create a WebGL context. Returns `dispose`, which
 * keeps the renderer for the next start on this canvas unless called with `true`.
 */
export function startApp(
  canvas: HTMLCanvasElement,
  layout: Layout,
  ui: {
    throttle: HTMLElement | null;
    /** The speed bar over the buttons; none means nothing is painted. */
    gauge?: HTMLElement | null;
    /** The card's line: the one thing to do. */
    wish?: HTMLElement | null;
    /** The card itself, where the two wishes to pick from go; none means the first is simply taken. */
    wishCard?: HTMLElement | null;
    /** `first` is the ready-made railway as it came; anything else is the player's `own`. */
    ride?: Ride;
    /** The stars and towns as they are kept; none means a delivery is cheered and nothing is counted. */
    progress?: {
      stars(): number;
      /** The open railway's towns: deliveries counted at each station. */
      towns(): Record<string, number>;
      award(stationId: string, stars: number): void;
      /** A cheer began; `followed` is the first GO or Build after it. */
      cheered(): void;
      followed(next: 'go' | 'build'): void;
    };
    /** The Ideas book, kept and shown by the page; none means nothing is watched. */
    ideas?: {
      /** The railway on the table is the player's own. */
      own(): boolean;
      /** The idea was driven: false when its sticker is already there. */
      earn(idea: IdeaCode): boolean;
      /** Once a frame; true when a new sticker's message appears. */
      frame(dt: number, now: Omit<IdeaFrame, 'blocked'>): boolean;
      stickers(): readonly unknown[];
    };
    /** The star count on the card. */
    wishStars?: HTMLElement | null;
    /** The daily visitor and the welcome, kept by the page; none means neither happens. */
    visitor?: {
      /** `YYYY-MM-DD`. */
      readonly today: string;
      /** Who is waiting to be brought today. */
      due(): VisitorKind | null;
      /** "Welcome back!" has not been answered yet: until the first GO or a restart. */
      welcome(): boolean;
      seen(): void;
      /** A welcome line is on the screen. */
      welcomed(hasStation: boolean): void;
      /** The visitor's wish is on the card. */
      offered(kind: VisitorKind): void;
      /** The visitor has arrived: its stars and town are kept here instead of by `progress.award`. */
      delivered(stationId: string, stars: number): void;
    };
    /** The cheer: its line and three stars, shown over the picture. */
    cheerBox?: HTMLElement | null;
    /** The star prizes, kept and shown by the page; none means nothing is painted or grown. */
    prizes?: {
      /** The colours the train wears; `null` is the colour it came in. */
      paint(): { engine: number | null; wagons: number | null };
      /** The table size the prizes said so far have opened, 0 to 3. */
      tableStep(): number;
      /** Once a frame: whether the train stands with nothing playing, and whether it has set off on a ride not yet delivered. */
      frame(standing: boolean, underWay: boolean, dt: number): void;
      /** A bigger table is reached and not yet said. */
      tableDue(): boolean;
      /** The train set off, or building opened: a prize's banner goes. */
      left?(how: 'go' | 'build'): void;
    };
    /** The table has just grown from this size: open on its view, then pull back to the whole new table. */
    grownFrom?: Layout['board'] | undefined;
    /** The wish kept while the player is building, held by the page; none means this app keeps its own. */
    wishMemory?: { read(): WishMemory; write(memory: WishMemory): void };
    /** What the railway on the table has built, kept by the page; none means nothing is asked to be built. */
    builder?: { read(): Builder | null; write(builder: Builder): void };
    /** "Build my railway": lit gold when building is the thing to do. */
    buildMine?: HTMLElement | null;
    /** Told when the train sets off and when it stands again. */
    moving?: (moving: boolean) => void;
    /** The few words by the gold dashes; none means only the dashes are drawn. */
    stopTag?: HTMLElement | null;
    /** Panels over the top of the picture; the ride view keeps the train and flag below them. */
    covers?: readonly (HTMLElement | null)[];
    /** Everything that lies over the picture while driving: no station or train is left under one. */
    panels?: readonly HTMLElement[];
    /** Which two stations the delivery jobs run between, and which is the yard. */
    goods?: { stopIds: readonly string[]; yardId: string };
    resetView?: HTMLElement | null;
    timeOfDay?: HTMLElement | null;
    followTrain?: HTMLElement | null;
    mute?: HTMLElement | null;
    /**
     * The editor's page elements and its way out: `onLayout` is called once, when DRIVE is
     * pressed on a changed layout, problems and all. The page disposes this app and starts a fresh one on it, so
     * every derived thing (route, stations, crossings, people) is rebuilt from the new track.
     * None means there is no editor, and the B key does nothing.
     */
    edit?: EditElements & {
      onLayout: (layout: Layout, history: EditHistory) => void;
      /** A prize has made the table bigger: the page starts a fresh app on `layout`. */
      onGrown?: (layout: Layout, history: EditHistory, from: Layout['board']) => void;
      /** The undo history handed over by the app this one replaces; used only when it ends on `layout`. */
      history?: EditHistory;
      /**
       * A drawing that cannot be driven yet: the app opens already editing it. `layout` is then the
       * bare table of the same size, which is sound, and Undo never goes back to it.
       */
      openDraft?: Layout;
      /** Station ids a new station may never take, besides the goods run's. */
      reservedIds?: () => readonly string[];
      /** The railway as it was last driven, and the button that puts it back (one undo step). */
      lastRide?: () => Layout | null;
      lastRideButton?: HTMLButtonElement | null;
      /** Open this (drivable) layout already in the building screen. */
      openBuilding?: boolean;
      /** Go back to the last ride as soon as building is open: the card's button on My railways. */
      restoreOnOpen?: boolean;
      /** The building screen's row, station card and hint; the saving note moves into the row while building. */
      build?: BuildElements & { hint: HTMLElement | SVGElement | null; saveNote: HTMLElement | null };
    };
    /** Called after every change to the layout in the editor, undo and redo included; never for a held drag's preview. */
    onDrawing?: (layout: Layout) => void;
    /** Called when DRIVE takes the player to the train, changed or not, just before it comes back. */
    onDrive?: (layout: Layout) => void;
    /** Handed a reader of the current state once, in a `play` build only; the reader only copies. */
    inspect?: (read: () => PlaySnapshot) => void;
  } = { throttle: null },
): (forGood?: boolean) => void {
  const renderer = rendererFor(canvas);
  makeAudio();

  const scene = new Scene();
  scene.background = new Color(PALETTE.sky);
  let size = boardSize(layout);
  // The train drives a tidy copy of the drawing (one joined-up piece of it), so a messy bit never stops it;
  // everything on the table is still drawn, and tapped, from the drawing itself.
  const drive = tidyCopy(layout);
  const driven = drive?.layout ?? layout;
  // Where the train starts, and the main route walked from there: stations and the goods jobs are placed along it.
  const trainStart = drive ? routeStart(driven) : null;
  const mainRoute = trainStart ? walkMainRoute(driven, trainStart) : null;
  // A short line gets a shorter train, so it still has room to move.
  const openingWagons = trainStart ? fittingWagons(runLength(driven, trainStart), WAGON_COUNT, LOCOMOTIVE_LENGTH) : WAGON_COUNT;
  // A fresh app started on an edited layout finds the driving bar put away by the last one.
  if (ui.throttle) ui.throttle.hidden = false;
  // The goods yard is told apart by id: no canopy or benches, a crane and stacked goods, and nobody idling there.
  const yardIds: readonly string[] = ui.goods ? [ui.goods.yardId] : [];
  // The look the address asks for, chosen before anything is built from its stuffs.
  const lookChoice = resumeRung(rungFromAddress(window.location.search, import.meta.env.MODE));
  useRung(lookChoice.rung);
  const world = buildWorld(layout, { yardIds });
  // The tunnel's bore is constant for a layout, so the smoke's confiner is built once.
  const bore = tunnelBore(layout);
  const confine = bore ? tunnelConfiner(bore) : undefined;
  const locomotive = findLocomotive(world);
  // The wagons share the engine's parent, so their board-space poses line up.
  // No place to start the train means no engine, and then no wagons either.
  // Built at the longest train; the first `wagonCount` are shown.
  const wagons = buildWagons(MAX_WAGON_COUNT);
  setConsistLength(wagons, openingWagons);
  // The chimney's puffs live in the same frame, so they stay where they were born.
  const smoke = buildSmoke();
  // Coaches carry the people: the consist on screen matches the load of the wish.
  const coaches = buildCoaches(MAX_COACHES);
  coaches.visible = false;
  if (trainStart && locomotive) world.add(wagons, coaches, smoke);
  // The prize colours go on the train that is there, and again whenever the choice changes.
  let painted = '';
  const paintPrizes = (): void => {
    const paint = ui.prizes?.paint();
    if (!paint) return;
    const key = `${paint.engine}|${paint.wagons}`;
    if (key === painted) return;
    painted = key;
    for (const vehicle of [locomotive, wagons, coaches]) if (vehicle) paintTrain(vehicle, paint.engine, paint.wagons);
  };
  paintPrizes();
  const COACH_SIZES: readonly VehicleSize[] = new Array<VehicleSize>(MAX_COACHES).fill(COACH_SIZE);
  let coachTrain = false;
  // How many vehicles are behind the engine: the goods wagons, or the coaches.
  let wagonCount = openingWagons;
  const consist = (): Group => (coachTrain ? coaches : wagons);
  const sizes = (): readonly VehicleSize[] => (coachTrain ? COACH_SIZES : []);
  // Coaches weigh as open wagons.
  const kindsNow = (): ReturnType<typeof consistKinds> => (coachTrain ? [] : consistKinds(wagonCount));
  // Each level crossing keeps its own barrier state; the track piece it stands on is found in the route window each frame.
  const crossingInfo = levelCrossings(layout);
  const crossings = findCrossings(world).flatMap((group) => {
    const info = crossingInfo.find((c) => c.id === group.name);
    return info ? [{ group, info, state: createCrossingState() }] : [];
  });
  // The cars drive the road and stop at each crossing's stop line while its barriers are down;
  // they run whether or not the train has a place to start. A crossing the road does not reach holds nobody.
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
  // Those waiting for a ride stand on the platform until they get on.
  const waiting = buildWaiting(layout, PEOPLE_WAITING, { yardIds });
  world.add(waiting.group);
  // The people at the stations share the world's board space; they are posed each frame from the page's age.
  const people = buildPeople(layout, { yardIds });
  world.add(people.group);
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
  let windowGlass = room.getObjectByName(WINDOW_GLASS_NAME);
  let lampHeads = collectStationLampHeads(world);
  let bounds = roomBox(size);

  const camera = new PerspectiveCamera(FOV_DEGREES, 1, 0.05, 200);
  const sunLight = lights.find((light) => light.name === SUN_NAME) as DirectionalLight;
  const look = createLook(renderer, scene, camera, sunLight, lookChoice, buildWarmSet);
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
  // The offset from the target the person chose (orbit, zoom, pan, the start
  // view, Whole table). Everything works on it: resize scales it, follow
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
  // The close limit, the camera's floor and the near clip all follow the hill's height; the
  // editor calls this again when the height changes, so a taller hill is cleared on the next frame.
  const refitClearance = (): void => {
    const close = closeLimits(closestZoom(boardRadius, controls.maxDistance), hillTop, FOV_DEGREES, camera.aspect, controls.maxDistance);
    controls.minDistance = close.minDistance;
    clearance = close.clearance;
    camera.near = close.near;
    camera.updateProjectionMatrix();
  };

  let sizing: ReturnType<typeof computeViewport> | null = null;
  const takeSize = (): void => {
    if (!sizing) return;
    const { width, height, pixelRatio } = sizing;
    sizing = null;
    const now = renderer.getSize(new Vector2());
    if (now.x === width && now.y === height && renderer.getPixelRatio() === pixelRatio) return;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
  };

  const resize = (): void => {
    // The canvas is shorter than the window while building: the row stands under it.
    const view = computeViewport(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
    // Taken just before the next picture: a canvas given a new size goes blank until it is drawn.
    sizing = view;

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
    // First frame: from the south and above with the whole board in view (the close view is set
    // once the train stands on its track). After that, keep the person's zoom relative to the new
    // framing, so a phone turning to portrait still shows the whole board.
    const first = framed === 0 || wanted.lengthSq() === 0;
    const next = refitOffset(first ? startOffset(fit) : wanted, fit, first ? fit : framed, controls.minDistance, controls.maxDistance);
    wanted.set(next.x, next.y, next.z);
    camera.position.copy(controls.target).add(wanted);
    framed = fit;
    controls.update();
    takeWanted();
    keepInsideRoom();
  };

  resize();
  window.addEventListener('resize', resize);
  // The controls zoom inside the wheel event itself, and the next frame draws from `wanted`: keep the zoom.
  // Added after the controls' own listener, so it runs once they have moved the camera. A touchpad's
  // scroll never gets here (`onWheel` takes it first).
  canvas.addEventListener('wheel', takeWanted, { passive: true });
  // A drag or the wheel is the person taking the view from the ride; a plain click is not.
  let pressedAt: { x: number; y: number } | null = null;
  const onViewPress = (event: PointerEvent): void => {
    pressedAt = { x: event.clientX, y: event.clientY };
  };
  // Where the view is easing to so the new house and its station are both seen; dropped as soon as the person moves it.
  let houseView: { target: { x: number; z: number }; distance: number } | null = null;
  const onViewDrag = (event: PointerEvent): void => {
    if (event.buttons !== 0 && pressedAt && Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) > DRAG_PIXELS) {
      rideHold.take();
      houseView = null;
    }
  };
  const onViewWheel = (): void => {
    rideHold.take();
    houseView = null;
  };
  canvas.addEventListener('pointerdown', onViewPress);
  canvas.addEventListener('pointermove', onViewDrag);
  canvas.addEventListener('wheel', onViewWheel, { passive: true });

  // Back to the whole-table view, gliding rather than jumping so the person can
  // see where they were. Any new drag, pinch or wheel cancels the glide.
  let glide: { fromTarget: Vector3; fromOffset: Offset; elapsed: number; seconds: number } | null = null;
  // Follow train: while on, the target rides the engine; the camera keeps its
  // offset so turning and zooming still work. Zoom-to-cursor is off (it moves
  // the target, which would read as a pan) and the target radius is lifted so
  // the controls do not pull the target off the engine at the loop's corners.
  let following = false;
  // While on, following is still coming in close; the person's own zoom ends it.
  let closing = false;
  let followedTarget: Vector3 | null = null;
  // Where the engine was last followed frame; null on the first, so joining adds no jump.
  let previousEngine: Vector3 | null = null;
  // Whether a drag, pinch or wheel is under way, and whether one began (or was
  // still held) since following started; only then can a target that moved
  // mean the person took over.
  let gesture = NO_GESTURE;
  // While there is somewhere to go the view holds the train and the flag, until the person takes it.
  const rideHold = createRideHold();
  // The stations pulled into the ride view so that no panel covers them: the set only grows until the
  // ride takes the view afresh, so the view does not breathe.
  let heldStations: ReadonlySet<string> = new Set();
  const resumeRide = (): void => {
    rideHold.resume();
    heldStations = new Set();
  };
  // What the current wish needed to stay in sight, for `wish_delivered`.
  let viewWidened = false;
  let stationFaded = false;
  let fadedStations: readonly string[] = [];
  const setFollowing = (on: boolean): void => {
    if (on) rideHold.take();
    houseView = null;
    following = on;
    closing = on;
    ui.followTrain?.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) {
      glide = null;
      previousEngine = null;
      gesture = followStarted(gesture);
      controls.zoomToCursor = false;
      // The limit starts wide enough for where the target is and shrinks each frame as the
      // target rides in, so the controls never snap it inward.
      controls.maxTargetRadius = Math.max(boardRadius, controls.target.distanceTo(controls.cursor));
    } else {
      followedTarget = null;
      controls.zoomToCursor = true;
      controls.maxTargetRadius = releaseRadius(controls.maxTargetRadius, panLimit(size.width, size.depth), controls.target.distanceTo(controls.cursor));
    }
  };
  const heldKeys = createHeldCameraKeys();
  const resetView = (): void => {
    rideHold.take();
    houseView = null;
    // A reset stops any held movement, or it would resume when the glide ends.
    releaseAllCameraKeys(heldKeys);
    setFollowing(false);
    glide = { fromTarget: controls.target.clone(), fromOffset: { x: wanted.x, y: wanted.y, z: wanted.z }, elapsed: 0, seconds: RESET_SECONDS };
  };
  const cancelGlide = (): void => {
    glide = null;
  };
  controls.addEventListener('start', cancelGlide);
  let viewHeld = false;
  const noteGestureStart = (): void => {
    viewHeld = true;
    closing = false;
    gesture = gestureStarted();
  };
  const noteGestureEnd = (): void => {
    viewHeld = false;
    settleWanted = true;
    gesture = gestureEnded(gesture);
  };
  controls.addEventListener('start', noteGestureStart);
  controls.addEventListener('end', noteGestureEnd);
  // Two quick taps while editing are two edits, not a reset.
  const onDoubleClick = (): void => {
    if (editing) return;
    resetView();
    track('view_reset', { source: 'double_click' });
  };
  canvas.addEventListener('dblclick', onDoubleClick);
  // A mouse click must not leave the button focused: Space stops the engine,
  // and with the button focused it would press the button instead. A
  // keyboard press (detail 0) keeps focus where the person put it.
  const onResetClick = (event: MouseEvent): void => {
    resetView();
    track('view_reset', { source: 'button' });
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  ui.resetView?.addEventListener('click', onResetClick);
  const onFollowClick = (event: MouseEvent): void => {
    if (editing) return;
    setFollowing(!following);
    track('follow_train_toggled', { following, source: 'button' });
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  ui.followTrain?.addEventListener('click', onFollowClick);
  const onViewKeyDown = (event: KeyboardEvent): void => {
    if (!followKeyPressed(event) || editing) return;
    event.preventDefault();
    setFollowing(!following);
    track('follow_train_toggled', { following, source: 'key' });
  };
  window.addEventListener('keydown', onViewKeyDown);

  // Camera keys: a held key moves the view steadily every frame. A press
  // cancels a glide, like a drag does; 0 is the Whole table button's glide.
  const onCameraKeyDown = (event: KeyboardEvent): void => {
    if (releasesAllHeldKeys(event, 'keydown')) releaseAllCameraKeys(heldKeys);
    const action = cameraActionForKey(event);
    if (!action) return;
    event.preventDefault();
    // The desk button left the screen, so its key does nothing.
    if (action === 'look-desk') return;
    // Building has one view to come back to, the whole table: 0 must not leave it with no way back.
    if (editing && action === 'reset') {
      releaseAllCameraKeys(heldKeys);
      showTable();
      return;
    }
    if (action === 'reset') {
      resetView();
      track('view_reset', { source: 'key' });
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
  const stationTag = document.createElement('p');
  stationTag.id = 'station-tag';
  stationTag.hidden = true;
  stationTag.setAttribute('aria-hidden', 'true');
  document.body.append(stationTag);
  let hoverAt: { x: number; y: number } | null = null;
  // A table that has just grown: the view starts where the old table filled it, waits, and pulls back.
  const showGrowth = (from: Layout['board']): void => {
    resetView();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      glide = null;
      camera.position.copy(controls.target.set(0, 0, 0)).add(wanted.copy(startOffset(framed)));
    } else {
      const old = boardSize({ ...layout, board: from });
      const fit = fitDistance(old.width, old.depth, FOV_DEGREES, camera.aspect) * FRAME_PADDING;
      controls.target.set(0, 0, 0);
      wanted.copy(startOffset(fit));
      camera.position.copy(wanted);
      glide = { fromTarget: controls.target.clone(), fromOffset: { x: wanted.x, y: wanted.y, z: wanted.z }, elapsed: -GROWTH_WAIT_SECONDS, seconds: GROWTH_SECONDS };
    }
    controls.update();
    takeWanted();
    keepInsideRoom();
  };
  let hoverFrame = 0;
  const hideStationTag = (): void => {
    hoverAt = null;
    stationTag.hidden = true;
  };
  const showStationTag = (): void => {
    hoverFrame = 0;
    if (!hoverAt) return;
    // The editor's own hover tag, when it has something to say, takes the place of the station name.
    if (editHoverNote) {
      stationTag.hidden = true;
      return;
    }
    const id = pickStation(camera, pointerToNdc(hoverAt.x, hoverAt.y, canvas.getBoundingClientRect()), world);
    const name = id === null ? undefined : stationsOf(draft).find((s) => s.id === id)?.name;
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

  // Day or night, fading over DUSK_SECONDS a step. Nothing is remembered between visits. The first frame
  // is drawn at day, which is the picture the scene is built with.
  let daylight = createDaylight();
  let shownBlend = Number.NaN;
  let paintedTimeOfDay: TimeOfDay | null = null;
  // The label always comes from the state, so it cannot disagree with it.
  const paintTimeOfDay = (): void => {
    paintedTimeOfDay = paintDaylightButtons(daylight, ui.timeOfDay);
  };
  const onTimeOfDayClick = (event: MouseEvent): void => {
    daylight = toggleDayNight(daylight);
    paintTimeOfDay();
    track('time_of_day_changed', { time_of_day: shownTimeOfDay(daylight) });
    // As with Whole table: a mouse click hands focus back so Space still stops the engine.
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  // A hot reload re-runs this on the same page; the view starts unfollowed.
  ui.followTrain?.setAttribute('aria-pressed', 'false');
  // The page survives a hot reload; the scene starts at day, so the buttons must too.
  paintTimeOfDay();
  ui.timeOfDay?.addEventListener('click', onTimeOfDayClick);

  // The throttle starts stopped and facing forward on every visit; nothing is
  // saved. Its one output is the signed speed, in cells per second.
  let throttle = createThrottle();
  // Edit layout: the train is put away and the throttle ignored while true (see the editor block below).
  let editing = false;
  // Keeping going after GO, until STOP. Every start of the app is standing still.
  let selfDrive: SelfDriveState = SELF_DRIVE_OFF;
  let toldMoving = false;
  const paintDriveBar = (): void => {
    const face = driveFace(throttle, selfDrive);
    throttleUi.render(throttle, face);
    const moving = !editing && (face === 'stop' || throttle.speed !== 0);
    if (moving === toldMoving) return;
    toldMoving = moving;
    ui.moving?.(moving);
  };
  const onDrivePress = (button: DriveButton): void => {
    if (editing) return;
    // The first ride goes gently: no faster than GO sets off (the button is greyed; the key stops there).
    if (button === 'faster' && rideFirst && delivering(asked) && !visiting() && throttle.notch >= GO_NOTCH) return;
    // Setting off during the cheer ends it at once, the next wish ready. Back keeps the way the train faces.
    const setsOff = button === 'back' || button === 'faster' || (button === 'go-stop' && driveFace(throttle, selfDrive) === 'go');
    if (setsOff && asked?.phase === 'delivered') {
      endCheer();
      // A bigger table is owed: this press only ends the cheer, so its message and the table get their moment.
      const held = ui.prizes?.tableDue() === true;
      // A held Back does not run, so the new ask turns the train as it would for a standing one.
      startAsk(button !== 'back' || held);
      if (held) {
        if (goStop) goStop.dataset.lit = 'true';
        return;
      }
    }
    if (setsOff) {
      ui.visitor?.seen();
      changeText = null;
    }
    if (goStop) delete goStop.dataset.lit;
    const press = pressDriveButton({ button, throttle, selfDrive, atEnd: atEndOfTrack() });
    if (asked?.plan.type === 'wish') {
      const beside = clearNow() && besideNow([asked.aboard ? asked.plan.toId : asked.plan.fromId]).length > 0;
      asked = pressAsk(asked, press.event, zoneNow(), noseAt(distance, LOCOMOTIVE_LENGTH), beside);
    }
    // GO hands the view back to the ride.
    if (press.event === 'go') {
      resumeRide();
      ui.progress?.followed('go');
    }
    for (const action of press.actions) throttle = applyAction(throttle, action);
    selfDrive = press.selfDrive;
    if (setsOff && (throttle.notch > 0 || throttle.speed !== 0)) setOff();
    track('throttle_changed', { action: press.event }, { oncePerMs: 60_000 });
    paintDriveBar();
  };
  const throttleUi = attachThrottleControls(ui.throttle, onDrivePress, ui.gauge ?? null);
  paintDriveBar();

  // Synthesized in the browser, silent until the first gesture. The mute flag
  // lives in memory only and starts unmuted.
  const player = createSoundPlayer(soundContext);
  let muted = false;
  // The echo level of the last frame, so `tunnel_echo_heard` fires on entering the tunnel only.
  let lastEchoLevel = 0;
  let cueState = createSoundCues();
  // The whistle is held: `hold.ts` decides when it starts and ends from the
  // presses, releases and the frame tick, on one clock read only here.
  let hold = createWhistleHold();
  const clock = (): number => performance.now() / 1000;
  const applyHold = (event: WhistleHoldEvent): void => {
    if (event.type === 'press') track('whistle_blown', { source: event.source }, { oncePerMs: 60_000 });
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
      track('sound_muted_toggled', { muted });
      soundUi.render(muted);
    },
    onUnlock: () => player.unlock(),
    // A browser with no Web Audio counts as settled, so the unlock listeners go.
    isRunning: () => player.running || player.unavailable,
    onHidden: () => player.suspend(),
    onVisible: () => player.resume(),
  });
  soundUi.render(muted);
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
  // The window reaches far enough past the train for a level crossing within its approach distance to be in view.
  const route = trainStart ? createRoute(driven, settings, { start: trainStart, margin: ROUTE_LOOKAHEAD }) : null;
  let distance = 0;
  // Squares the train has moved since this app started, for the `pnpm play` read-out.
  let travelled = 0;
  let locoWheelAngle = 0;
  // One angle per wagon: while a coupling stretches, the wagons behind it roll
  // less than the engine, and their wheels turn only by what they rolled.
  let wagonWheelAngles = new Array<number>(wagonCount).fill(0);
  let slack = createSlack(wagonCount);
  const trainSpanNow = (): { rear: number; front: number } =>
    trainSpan(distance, LOCOMOTIVE_LENGTH, wagonCount, slack.extraGaps, sizes());
  if (route) {
    // The window starts at the engine's first piece; this extends it behind so the wagons have track to stand on,
    // rolled forward when the rails end behind the train.
    const first = trainSpanNow();
    distance = placeTrain(route, settings, distance - first.rear, first.front - distance);
    // The game opens close on the train. `framed` stays the whole board's fit, so resizes scale as before.
    if (locomotive) {
      const span = trainSpanNow();
      const { point } = route.poseAt((span.rear + span.front) / 2);
      controls.target.set(point.x + world.position.x, 0, point.z + world.position.z);
      const open = openingOffset(controls.minDistance, controls.maxDistance);
      wanted.set(open.x, open.y, open.z);
      camera.position.copy(controls.target).add(wanted);
      controls.update();
      takeWanted();
      keepInsideRoom();
    }
  }
  // A tap or click on a turnout's pad flips it, unless the engine or a wagon is on it. The listeners sit beside
  // the orbit controls and never stop their events, so a drag or a pinch still moves the view.
  const detachTap = route
    ? attachTap(canvas, (clientX, clientY) => {
        if (editing) return;
        const id = pickTurnout(camera, pointerToNdc(clientX, clientY, canvas.getBoundingClientRect()), world);
        if (id === null) return;
        const train = trainSpanNow();
        if (route.occupiedPieceIds(train.rear, train.front).includes(id)) return track('turnout_switch_refused', { reason: 'occupied' });
        const next = toggleTurnout(settings, id);
        if (next === settings) return;
        settings = next;
        track('turnout_switched');
        const piece = layout.pieces.find((candidate) => candidate.id === id);
        const marker = world.getObjectByName('turnouts');
        const group = marker ? findTurnout(marker, id) : null;
        if (piece && group) setTurnoutIndicator(group, piece, settingOf(settings, id));
      })
    : () => {};
  let smokeState = createSmoke();
  let smokeBrightness = 1;
  // The one thing asked: a ride, a journey, or what to build to get one (`drive/wishPlan.ts`, `drive/ask.ts`).
  const { stops, stopById } = planStationStops(driven, mainRoute);
  const askStations = stops.map((s) => ({ id: s.station.id, name: s.station.name, along: s.along }));
  const rideFirst = ui.ride === 'first';
  const railwayKind = rideFirst ? 'ready' : 'own';
  let ownMemory = NO_MEMORY;
  const memory = ui.wishMemory ?? { read: () => ownMemory, write: (next: WishMemory) => (ownMemory = next) };
  let asked: AskState | null = null;
  let asking: AskStep | null = null;
  let wishDone = false;
  // The station the last wish ended at, while the train has not moved since: the next load is waiting there.
  let restingAt: string | undefined;
  const flag = buildFlag();
  world.add(flag);
  // The flag has a place to stand, shown or not: the view holds it with the train.
  let flagPlaced = false;
  const stopMarks = buildStopMarks();
  world.add(stopMarks.group);
  // What is marked on the track this frame, for the read-out.
  let marked: { start: number; end: number; dashes: readonly StopDash[] } | null = null;
  // The star places the cheer's stars light, in the order they come.
  let earnedPlaces: number[] = [];
  let shownLoad = '';
  let shownWish = '';
  // Why building changed what is asked, on the card until the train sets off.
  let changeText: string | null = null;
  const drawnIds = (): string[] => stationsOf(layout).map((s) => s.id);
  // The daily visitor: the model riding the lead wagon, and the one standing on its platform until a restart.
  let rider: Group | null = null;
  let standing: Group | null = null;
  const visiting = (): boolean => asked?.plan.type === 'wish' && asked.plan.visitor !== undefined;
  const seatVisitor = (kind: VisitorKind | null): void => {
    if ((rider?.userData.visitor ?? null) === kind) return;
    if (rider) {
      rider.removeFromParent();
      disposeTree(rider);
      rider = null;
    }
    const lead = wagons.children[0];
    if (!kind || !lead) return;
    rider = buildVisitor(kind);
    rider.position.set(0, FLOOR_TOP, 0);
    lead.add(rider);
  };
  const goStop = ui.throttle?.querySelector<HTMLElement>('[data-action="stop"]') ?? null;
  const faster = ui.throttle?.querySelector<HTMLButtonElement>('[data-action="notch-up"]') ?? null;
  const trainOnRoute = (on: TrainRoute): TrainOnRoute => ({ route: on, distance, engineLength: LOCOMOTIVE_LENGTH, count: wagonCount, gaps: slack.extraGaps, sizes: sizes() });
  const besideNow = (ids: readonly string[]): string[] => (route ? besideStations(trainOnRoute(route), stopById, ids) : []);
  const clearNow = (): boolean => route !== null && clearOfBranches(trainOnRoute(route));
  const tunnelIds = layout.hill?.tunnel.pieceIds ?? [];
  // Where STOP counts right now: the destination's platform as the route window holds it.
  const zoneNow = (): StopZone | null =>
    route && asked?.plan.type === 'wish' ? stationZone(trainOnRoute(route), stopById, asked.plan.toId, tunnelIds) : null;
  const routeStartNow = mainRoute ? mainRouteStart(mainRoute) : 0;
  const nosePosition = (): number =>
    (route && mainRoute ? mainAt(route, mainRoute, noseAt(distance, LOCOMOTIVE_LENGTH)) : null) ?? 0;
  const frameNow = (dt: number, moved: number): AskFrame => {
    const wish = asked?.plan.type === 'wish' ? asked.plan : null;
    const read =
      wish && route && mainRoute
        ? readWish(trainOnRoute(route), mainRoute, stopById, wish, tunnelIds)
        : { besideIds: [], clear: false, toFarEnd: Number.POSITIVE_INFINITY, reach: 0, zone: null };
    return {
      ...read,
      pickup: route && wish && asked?.aboard === false ? stationZone(trainOnRoute(route), stopById, wish.fromId, tunnelIds) : null,
      dt,
      moved,
      closed: mainRoute?.closed ?? false,
      lap: mainRoute?.length ?? 0,
      nose: noseAt(distance, LOCOMOTIVE_LENGTH),
      speed: throttle.speed,
      notch: throttle.notch,
      direction: throttle.direction,
      selfDriving: selfDrive.on,
    };
  };
  // Seconds since the wagons began to roll up, `null` once coupled.
  let coupling: number | null = null;
  // The coaches or the wagons, whichever the wish's load travels in; only ever swapped while standing.
  const dressTrain = (plan: Plan): void => {
    if (plan.type !== 'wish' || throttle.speed !== 0) return;
    const dress = dressFor(plan);
    const people = dress.train === 'passenger';
    if (people === coachTrain) return;
    coachTrain = people;
    wagonCount = trainStart
      ? fittingWagons(runLength(driven, trainStart), dress.vehicles, LOCOMOTIVE_LENGTH, people ? COACH_SIZES : [])
      : dress.vehicles;
    coupling = route && wagonCount > 0 ? 0 : null;
    wagons.visible = !people && !editing;
    coaches.visible = people && !editing;
    slack = createSlack(wagonCount);
    wagonWheelAngles = new Array<number>(wagonCount).fill(0);
    // A longer train near the end of an open line rolls forward just far enough to stand on the rails.
    if (route) {
      const span = trainSpanNow();
      distance = placeTrain(route, settings, distance - span.rear, span.front - distance, distance);
    }
  };
  // What the ask changes on screen besides its line: the load, the people waiting, the flag, the buttons.
  const dressAsk = (): void => {
    const open = delivering(asked);
    const wish = asked?.plan.type === 'wish' ? asked.plan : null;
    const aboard = asked?.aboard === true;
    const carried = open && aboard && wish && !coachTrain ? dressFor(wish).load : null;
    const guest = open && aboard && wish?.visitor && !coachTrain ? wish.visitor : null;
    const load = guest ? 'visitor' : carried ? `${carried.kind}:${carried.units}` : '';
    if (load !== shownLoad) {
      showLoad(wagons, carried, guest !== null);
      shownLoad = load;
    }
    seatVisitor(guest);
    if (open && !aboard && wish?.load === 'people') waiting.setCount(PEOPLE_WAITING, wish.fromId);
    else waiting.setCount(0);
    const at = flagStation(asked);
    const spot = at && mainRoute ? flagSpot(driven, mainRoute, at.id) : null;
    flagPlaced = spot !== null;
    flag.visible = spot !== null && at?.shown === true;
    if (spot) placeFlag(flag, spot);
    if (faster) faster.disabled = rideFirst && open && !wish?.visitor;
    if (goStop && !open) delete goStop.dataset.now;
    paintRequest();
  };
  // Deliveries on this railway: what its towns have been brought, which only goes up. Reading it parses
  // the stored record, so it is counted at the start and after a delivery, never per frame.
  const countDeliveries = (): number => Object.values(ui.progress?.towns() ?? {}).reduce((sum, count) => sum + count, 0);
  let delivered = rideFirst ? 0 : countDeliveries();
  const deliveries = (): number => delivered;
  const mainStationCount = mainLineStations(askStations).length;
  const askNow = () => ({ deliveries: deliveries(), mainStations: mainStationCount, cols: layout.board.cols });
  let builder: Builder | null = rideFirst ? null : (ui.builder?.read() ?? null);
  const keepBuilder = (next: Builder): void => {
    builder = next;
    ui.builder?.write(next);
  };
  const toldAsked = new Set<BuildThing>();
  const noteAsked = (thing: BuildThing): void => {
    if (toldAsked.has(thing)) return;
    toldAsked.add(thing);
    track('build_asked', { thing, deliveries: deliveries() });
  };
  // A table opened to build is not on the screen yet: it is looked at once DRIVE has started the game on it.
  if (!rideFirst && ui.builder && !ui.edit?.openDraft) {
    const before = builder;
    const look = lookAt(before, builtThings(layout, mainStationCount), deliveries());
    if (look.changed) keepBuilder(look.builder);
    for (const thing of look.added) track('build_answered', { thing, was_asked: wasAsked(before, thing, askNow()), deliveries: deliveries() });
  }
  const askLine = ui.wishCard?.querySelector<HTMLElement>('#build-ask') ?? null;
  let requestShown = false;
  // The request on the card: only while a wish waits for the train to set off, and never over the welcome.
  const paintRequest = (): void => {
    const waits = builder !== null && askLine !== null && asked?.plan.type === 'wish' && delivering(asked) && !offerStarted && !cheer && throttle.speed === 0;
    const thing = cardRequest(builder, askNow(), { waiting: waits, welcome: waits && welcomeText() !== null, reason: changeText !== null });
    requestShown = thing !== null;
    if (askLine) {
      askLine.hidden = thing === null;
      const text = thing ? ASK_LINES[thing] : '';
      if (askLine.textContent !== text) askLine.textContent = text;
    }
    if (thing) {
      noteAsked(thing);
      // Building is the thing to do; GO still works, only unlit.
      if (goStop) delete goStop.dataset.lit;
    }
    // Building is the biggest thing whenever there is nothing to carry, or something is asked to be built.
    if (asked?.plan.type === 'build' || thing) ui.buildMine?.setAttribute('data-next', thing ? 'request' : 'true');
    else ui.buildMine?.removeAttribute('data-next');
  };
  // "Welcome back!" goes on the card until the player sets off.
  const welcomeText = (): string | null => {
    if (!ui.visitor?.welcome() || !asked || !asking || asked.started || asked.phase !== 'open') return null;
    const { plan } = asked;
    return welcomeLine({
      due: ui.visitor.due(),
      visitor: plan.type === 'wish' && plan.visitor ? { kind: plan.visitor, to: plan.toName } : undefined,
      passedOver: offer?.wishes.some((w) => w.visitor) === true,
      build: plan.type === 'build',
      own: asking.line,
    });
  };
  const paintAsk = (): void => {
    if (goStop && delivering(asked)) goStop.dataset.now = String(asking?.stopNow === true);
    paintRequest();
    const welcome = welcomeText();
    // News of something just built is said before GO, even when the load is aboard at once: the big ticket
    // is the only place the chosen wish is said.
    const news = !offerStarted && asked?.plan.type === 'wish' && asked.plan.fresh && delivering(asked) ? waitingText(asked.plan) : undefined;
    const line = welcome ?? changeText ?? news ?? asking?.line;
    if (!ui.wish || !line) return dressTicket();
    if (welcome) ui.visitor?.welcomed(stationsOf(layout).length > 0);
    if (line !== shownWish) {
      shownWish = line;
      ui.wish.textContent = line;
    }
    dressTicket();
  };
  // The ticket follows its line and the request; the small ticket is painted with it.
  let dressedTicket = '';
  const dressTicket = (): void => {
    const key = `${requestShown}|${shownWish}`;
    if (key === dressedTicket) return;
    dressedTicket = key;
    paintCards();
  };
  // The load has just got on.
  const onBoarded = (): void => {
    rideClock = NEW_RIDE_CLOCK;
    // A wish set while the train was still rolling gets its coaches or wagons now that it stands.
    if (asked) dressTrain(asked.plan);
    dressAsk();
    if (goStop && throttle.speed === 0 && !requestShown) goStop.dataset.lit = 'true';
  };
  const wishFacts = (): WishFacts => ({
    ride: rideFirst ? 'first' : 'own',
    yardId: ui.goods?.yardId,
    hasTrack: route !== null,
    stations: askStations,
    drawnStations: stationsOf(layout).length,
    closed: mainRoute?.closed ?? false,
    routeStart: routeStartNow,
    length: mainRoute?.length ?? 0,
    beside: besideNow(stops.map((s) => s.station.id))[0],
    arrivedId: memory.read().arrivedId,
    count: rideFirst ? (wishDone ? 1 : 0) : memory.read().count,
    loads: builder ? unlockedLoads(builder.seen) : [],
  });
  // The one or two wishes on offer, and whether the train has set off for the chosen one.
  let offer: WishOffer<Wish> | null = null;
  let offerStarted = false;
  // The wish finished last, passed over in the next offer.
  let lastDone: string | undefined;
  const cards = ui.wishCard ? attachWishCards(ui.wishCard, (index) => onPick(index)) : null;
  const picture = ui.wishCard?.querySelector('#wish-picture') ?? null;
  const paintCards = (): void => {
    // What the big ticket says: the request to build, else the wish's line.
    const line = (requestShown ? askLine?.textContent : ui.wish?.textContent) ?? '';
    const open = offer !== null && delivering(asked);
    const beside = open && !offerStarted && (requestShown || (offer?.wishes.length ?? 0) > 1);
    const fit = fitTicket(line, beside, requestShown);
    if (ui.wishCard?.style) {
      ui.wishCard.style.maxWidth = `${fit.maxWidth}px`;
      ui.wishCard.dataset.size = String(fit.size);
    }
    const plan = asked?.plan;
    picture?.setAttribute('href', `#p-${requestShown || plan?.type !== 'wish' ? 'hammer' : loadPicture(plan)}`);
    if (!offer || !open) return cards?.render(NO_CARDS);
    const wishes = offer.wishes.map((w) => {
      const name = loadName(w);
      return { text: waitingText(w), load: name.charAt(0).toUpperCase() + name.slice(1), icon: loadPicture(w) };
    });
    cards?.render({ wishes, chosen: offer.chosen, started: offerStarted, request: requestShown, words: fit.smallWords });
  };
  // Takes up `plan`: dresses the train for it, turns it the way to go, and asks.
  const takeUp = (plan: Plan, facts: WishFacts, turnToIt: boolean, before?: KeptWish): void => {
    changeText = null;
    viewWidened = false;
    stationFaded = false;
    rideClock = NEW_RIDE_CLOCK;
    dressTrain(plan);
    // A train left facing back after Back is turned the way it has to go.
    if (plan.type === 'wish' && (!plan.preloaded || plan.visitor) && turnToIt) {
      const aboard = plan.preloaded || boards(0, besideAtRest(besideNow([plan.fromId]), restingAt), plan.fromId, clearNow());
      const way = onwardDirection(plan, askStations, { closed: facts.closed, start: facts.routeStart, length: facts.length }, nosePosition(), aboard);
      if (way !== throttle.direction) throttle = applyAction(throttle, 'reverse');
    }
    if (plan.type === 'wish' && plan.visitor) {
      const kept = memory.read();
      memory.write({ count: kept.count, arrivedId: kept.arrivedId, visitorTo: plan.toId, started: offerStarted, switched: offer?.switched });
    } else if (plan.type === 'wish' && !rideFirst) {
      const kept = memory.read();
      memory.write({ count: kept.count, arrivedId: kept.arrivedId, visitorTo: kept.visitorTo, wish: keepWish(plan), started: offerStarted, switched: offer?.switched });
    }
    asked = newAsk(plan);
    // A train that has just arrived may rest a little short of the platform: it is still there.
    const frame = frameNow(0, 0);
    asking = stepAsk(asked, { ...frame, besideIds: besideAtRest(frame.besideIds, restingAt) });
    asked = asking.state;
    changeText = changeLine(before, plan, asked.aboard, drawnIds());
    if (asking.event?.type === 'boarded') onBoarded();
    else dressAsk();
    paintAsk();
    paintCards();
    dressedTicket = `${requestShown}|${shownWish}`;
  };
  const startAsk = (standing = throttle.speed === 0): void => {
    const facts = wishFacts();
    const remembered = memory.read();
    const kept = keptWish(facts, remembered);
    const stars = ui.progress?.stars() ?? 0;
    // The offer is made from where the kept wish starts, so building does not change the other card.
    const possible = possibleWishes(kept ? { ...facts, arrivedId: kept.fromId } : facts);
    const made = offerWishes(possible, stars, lastDone, stars > 0 || facts.count > 0);
    // A waiting visitor is the first card. A wish the train has set off for is finished first, and so is
    // the ready-made railway's first ride until the player has won a star.
    const kind = ui.visitor?.due() ?? null;
    const underWay = kept !== null && remembered.started === true;
    const guest = ui.visitor && kind && !underWay && (!rideFirst || stars > 0) ? visitorWish(facts, kind, ui.visitor.today, remembered.visitorTo, restingAt) : null;
    // What was just built brings the first card, behind a visitor and a wish already under way.
    const treed = treedStations(layout).find((id) => id !== possible[0]?.fromId);
    const built = !guest && !underWay && builder?.fresh ? freshWish(possible, builder.fresh, newestStation(mainLineStations(askStations).map((s) => s.id)), treed) : null;
    if (built) {
      const other = [kept, ...made].find((w) => w && wishKey(w) !== wishKey(built));
      const switched = remembered.switched === true;
      offer = other ? { wishes: [built, other], chosen: kept && switched && wishKey(kept) === wishKey(other) ? 1 : 0, switched } : newOffer([built]);
    } else if (guest) {
      const two = !rideFirst && (stars > 0 || facts.count > 0);
      const other = two ? (kept ?? made.find((w) => w.toId !== guest.toId) ?? made[0]) : undefined;
      const switched = remembered.switched === true;
      offer = other ? { wishes: [guest, other], chosen: kept && switched ? 1 : 0, switched } : newOffer([guest]);
    } else if (kept) offer = keptOffer(made, kept, remembered.started === true, remembered.switched === true);
    else offer = made.length > 0 ? newOffer(made) : null;
    offerStarted = offer !== null && (kept && !guest ? remembered.started === true : throttle.speed !== 0);
    const plan = offer?.wishes[offer.chosen] ?? nextWish(facts);
    // Only when building left nothing to keep: what was asked before, read before `takeUp` writes over it.
    const before = !kept && !guest ? remembered.wish : undefined;
    // Turned on a first wish too: the card chosen for this railway may lie behind the train.
    takeUp(plan, facts, standing, before);
    // A welcome line outranks the reason, which is then never read.
    if (changeText && !welcomeText()) track('wish_change_explained', { reason: changeReason(before, plan, drawnIds()), railway: railwayKind });
    track('wish_shown', {
      kind: plan.type === 'wish' ? plan.kind : 'build',
      load: plan.type === 'wish' ? (plan.visitor ? 'visitor' : plan.load) : 'none',
      stations: facts.drawnStations,
      reason: plan.type === 'build' ? plan.reason : 'none',
      railway: railwayKind,
    });
    if (guest?.visitor) ui.visitor?.offered(guest.visitor);
    if (offer && (!kept || guest || built)) track('wish_offered', { choices: offer.wishes.length, loads: offer.wishes.map(loadName) });
  };
  // A click on a card; only while the train has not set off.
  const onPick = (index: number): void => {
    if (editing || !offer || !delivering(asked) || throttle.speed !== 0) return;
    const next = pickWish(offer, index, offerStarted);
    const plan = next.wishes[next.chosen];
    if (next === offer || !plan) return;
    offer = next;
    takeUp(plan, wishFacts(), true);
  };
  // The train sets off for the chosen wish: the choice is made.
  const setOff = (): void => {
    changeText = null;
    const plan = offer?.wishes[offer.chosen];
    if (!offer || !plan || offerStarted || !delivering(asked)) return;
    offerStarted = true;
    track('wish_picked', { load: loadName(plan), choice: offer.chosen === 0 ? 'first' : 'second', switched: offer.switched, choices: offer.wishes.length });
    if (!rideFirst) memory.write({ ...memory.read(), started: true });
    paintCards();
  };
  // Building puts the ask away; DRIVE brings the kept one back or starts a new one.
  const dropAsk = (): void => {
    asked = null;
    asking = null;
    changeText = null;
    wishDone = false;
    resumeRide();
    rideClock = NEW_RIDE_CLOCK;
    endCheer();
    if (goStop) delete goStop.dataset.lit;
    offer = null;
    dressAsk();
    paintCards();
  };
  // The towns: worked out from the drawing and the counts, drawn in their own group, never in the layout.
  let town: TownRig | null = null;
  let townPlans: TownPlan[] = [];
  let townShown = '';
  let townsFor: Layout | null = null;
  let townsKept: Layout | null = null;
  const refreshTown = (of: Layout): void => {
    townsFor = of;
    townPlans = planTowns(of, ui.progress?.towns() ?? {});
    const shown = JSON.stringify(townPlans);
    if (shown === townShown) return;
    townShown = shown;
    if (town) {
      world.remove(town.group);
      disposeTree(town.group);
    }
    town = buildTown(townPlans);
    world.add(town.group);
    // New windows are new materials: gather the glow parts again and relight once.
    glow = collectGlow(scene);
    shownBlend = Number.NaN;
  };
  refreshTown(layout);
  const paintStars = (): void => {
    const count = ui.wishStars?.querySelector<HTMLElement>('#star-count');
    if (!ui.wishStars || !count) return;
    const stars = ui.progress?.stars() ?? 0;
    count.textContent = String(stars);
    ui.wishStars.setAttribute('aria-label', stars === 1 ? '1 star' : `${stars} stars`);
  };
  paintStars();

  // The ride watched for the Ideas book; a fresh app and building both start it again.
  let ideaWatch = NEW_IDEA_WATCH;
  let rideRound = false;
  // Where a delivery was made this frame: a stop by the flag counts there even short of the platform.
  let deliveredTo: string | null = null;
  // From the whole drawing: a bridge may carry the train over track it is not joined to.
  const ideaFacts = trackFacts(layout);
  const watchRide = (moved: number, rested: boolean, beside: readonly string[]): void => {
    const rode = rideRound;
    const haltedAt = !rested ? [] : deliveredTo === null ? beside : [...new Set([...beside, deliveredTo])];
    rideRound = false;
    deliveredTo = null;
    if (!ui.ideas || !route) return;
    const step = stepIdeaWatch(ideaWatch, {
      ...ideaFacts,
      own: ui.ideas.own(),
      editing,
      moved,
      loopLength: mainRoute?.closed ? mainRoute.length : null,
      rideRound: rode,
      haltedAt,
      onDivergingLeg: !clearNow(),
      enginePieceId: route.pieceAt(distance),
      night: daylight.blend >= 1.5,
      // A town's windmill stands, not only earned: with no room for it there is none to see.
      windmillStationIds: townPlans.filter((plan) => plan.items.some((item) => item.kind === 'windmill')).map((plan) => plan.stationId),
    });
    ideaWatch = step.state;
    for (const idea of step.done) if (ui.ideas.earn(idea)) paintStars();
  };
  // Where the train is drawn, in client pixels, so the open Ideas card can keep off it.
  const trainOnScreen = (): ScreenRect | null => {
    if (!route || !locomotive) return null;
    const box = canvas.getBoundingClientRect();
    const { rear, front } = trainSpanNow();
    const xs: number[] = [];
    const ys: number[] = [];
    for (let d = rear; d < front + 0.25; d += 0.25) {
      const { point, y: lift = 0 } = route.poseAt(Math.min(d, front));
      for (const x of [-0.35, 0.35])
        for (const y of [lift, lift + 0.75])
          for (const z of [-0.35, 0.35]) {
            const at = new Vector3(point.x + world.position.x + x, y, point.z + world.position.z + z).project(camera);
            if (at.z >= 1) continue;
            xs.push(box.left + ((at.x + 1) / 2) * box.width);
            ys.push(box.top + ((1 - at.y) / 2) * box.height);
          }
    }
    return xs.length > 0 ? { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) } : null;
  };

  // The ride's clock and the cheer after a delivery, both on the frame time.
  let rideClock: RideClock = NEW_RIDE_CLOCK;
  let cheer: CheerState | null = null;
  let hop: HopRig | null = null;
  let visitorHop: VisitorHop | null = null;
  let popping: Object3D[] = [];
  let newThing: { item: TownItem; stationId: string } | null = null;
  // The way the stars' clock is measured against: the first ride's way to the flag, else the wish's planned leg.
  const distanceToFlag = (): number => {
    const plan = asked?.plan.type === 'wish' ? asked.plan : null;
    const along = plan ? stopById.get(plan.toId)?.along : undefined;
    if (!plan || !along || !mainRoute) return Number.POSITIVE_INFINITY;
    if (!plan.preloaded) return plannedDistance(plan, askStations, { closed: mainRoute.closed, start: routeStartNow, length: mainRoute.length });
    return flagDistance({
      nose: nosePosition(),
      mark: along.end - STOP_MARK_INSET,
      direction: throttle.direction,
      platform: along,
      routeStart: routeStartNow,
      length: mainRoute.length,
      closed: mainRoute.closed,
    });
  };
  // Legs hurry along the open track; the first ride stays gentle.
  const hurries = (): boolean => !rideFirst || visiting();
  // The frame's config with the hurrying over it, slowing for the station and for the end of the rails.
  const paceNow = (on: TrainRoute, frame: Paced, behind: number, ahead: number): Paced => {
    const pacing = delivering(asked) && hurries();
    let coming = NOTHING_AHEAD;
    if (pacing && asked && asking) {
      const id = slowFor(asked, asking.stopAt);
      const stop = id === null ? undefined : stopById.get(id);
      if (id !== null && stop) {
        const tunnels = tunnelIds.length > 0 ? spansOnRoute(on, tunnelIds) : [];
        coming = aheadOfStop(spansOnRoute(on, stop.ids), tunnels, noseAt(distance, LOCOMOTIVE_LENGTH), throttle.direction, besideNow([id]).length > 0, asked.stop.entered);
      }
      const room = roomToBuffer(on, distance, behind, ahead, throttle.direction === 'forward' ? 1 : -1);
      coming = beforeBuffer(coming, room, throttle.notch, frame);
    }
    return pacedConfig(frame, { on: pacing, notch: throttle.notch, speed: throttle.speed, ahead: coming });
  };
  // One clean run on the flat (two when it `turns` at the end of a line): a hurrying leg is timed with its
  // speeds, the gentle first ride at GO's.
  const parFor = (distance: number, paced: boolean, turns: boolean, platformLength: number, short: number): number => {
    const loaded = loadedConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount, kinds: kindsNow(), gradient: 0 });
    if (paced) return (turns ? pacedParAndBack : pacedPar)(distance, loaded, platformLength, short);
    return parSeconds(distance, { ...loaded, topSpeed: (loaded.topSpeed * GO_NOTCH) / loaded.notchCount });
  };
  const platformOf = (stationId: string): { centre: { x: number; z: number }; length: number; angle: number } | null => {
    const station = stationsOf(layout).find((s) => s.id === stationId);
    const run = station ? stationRun(layout, station) : undefined;
    return station && run ? platformFootprint(run, station.side, PLATFORM_EDGE_OFFSET, PLATFORM_EDGE_OFFSET + PLATFORM_DEPTH) : null;
  };
  const startHop = (stationId: string, plan: Wish): void => {
    const platform = platformOf(stationId);
    if (!platform) return;
    const spacing = Math.min(0.3, platform.length / 7);
    const to = Array.from({ length: plan.units * 2 }, (_, i) => {
      const along = (i - plan.units + 0.5) * spacing;
      return new Vector3(platform.centre.x + Math.cos(platform.angle) * along, PLATFORM_TOP, platform.centre.z - Math.sin(platform.angle) * along);
    });
    const from = consist().children.filter((car) => car.visible).map((car) => car.position.clone().setY(car.position.y + 0.2));
    hop = buildHop({ kind: plan.load === 'people' ? 'people' : 'crates', units: plan.units, from, to });
    world.add(hop.group);
  };
  // The visitor hops from the lead wagon to its platform and stands there until the game starts again.
  const startVisitorHop = (stationId: string, model: Group): void => {
    const platform = platformOf(stationId);
    const lead = wagons.children[0];
    if (!platform || !lead) return disposeTree(model);
    const from = lead.position.clone();
    from.y += FLOOR_TOP;
    const along = platform.length * 0.3;
    const to = new Vector3(platform.centre.x + Math.cos(platform.angle) * along, PLATFORM_TOP, platform.centre.z - Math.sin(platform.angle) * along);
    model.rotation.set(0, platform.angle, 0);
    world.add(model);
    standing = model;
    visitorHop = hopVisitor(model, from, to);
  };
  // The pop is over: what the town just got is full size and drawn with the rest.
  const settleTown = (): void => {
    for (const thing of popping) thing.scale.setScalar(1);
    popping = [];
    town?.settle();
  };
  const endCheer = (): void => {
    visitorHop?.place(HOP_SECONDS);
    visitorHop = null;
    cheer = null;
    houseView = null;
    rideHold.giveBack();
    settleTown();
    newThing = null;
    if (hop) {
      world.remove(hop.group);
      disposeTree(hop.group);
      hop = null;
    }
    if (ui.cheerBox) ui.cheerBox.hidden = true;
  };
  // Looks at what the town just got, its station and the train, unless all of them are already in sight
  // and clear of the cheer's card and every other control.
  const lookAtHouse = (): void => {
    if (following || editing || glide || viewHeld || !route) return;
    const platform = newThing ? platformOf(newThing.stationId) : null;
    const centre = newThing ? cellCenter(newThing.item.col, newThing.item.row) : null;
    const house = centre ? [0, 0.5].map((y) => ({ x: centre.x + world.position.x, y, z: centre.z + world.position.z })) : [];
    const station = platform ? [{ x: platform.centre.x + world.position.x, y: PLATFORM_TOP, z: platform.centre.z + world.position.z }] : [];
    const train = trainDistances().map((d) => {
      const { point } = route.poseAt(d);
      return { x: point.x + world.position.x, y: 0.3, z: point.z + world.position.z };
    });
    const stations = stationsOf(layout).flatMap((one) => {
      const beside = platformOf(one.id);
      return beside ? [stationPoints(one.id, { ...beside, width: PLATFORM_DEPTH }, world.position)] : [];
    });
    const panels = panelRects();
    const safe = safeArea();
    camera.updateMatrixWorld();
    const projected = (point: { x: number; y: number; z: number }): Vector3 => new Vector3(point.x, point.y, point.z).project(camera);
    const clear = (points: readonly { x: number; y: number; z: number }[]): boolean => {
      const at = points.map(projected);
      const left = Math.min(...at.map((p) => p.x));
      const right = Math.max(...at.map((p) => p.x));
      const bottom = Math.min(...at.map((p) => p.y));
      const top = Math.max(...at.map((p) => p.y));
      return !panels.some((p) => left < p.right && p.left < right && bottom < p.top && p.bottom < top);
    };
    const seen = [...house, ...station].every((point) => {
      const at = projected(point);
      return at.z < 1 && at.x >= safe.left && at.x <= safe.right && at.y >= safe.bottom && at.y <= safe.top;
    });
    if (seen && [house, ...train.map((p) => [p]), ...stations.map((s) => s.points)].every((points) => points.length === 0 || clear(points))) return;
    rideHold.lend();
    houseView = keepClear({
      train,
      flag: [...house, ...station],
      stations,
      panels,
      held: heldStations,
      direction: startOffset(1),
      fov: FOV_DEGREES,
      aspect: camera.aspect,
      safe,
      heldSafe: safeArea(PANEL_MARGIN + PANEL_TOUCH),
      minDistance: controls.minDistance,
      maxDistance: controls.maxDistance,
    });
  };
  const stepTheCheer = (dt: number): void => {
    if (!cheer) return;
    const step = stepCheer(cheer, dt);
    cheer = step.state;
    hop?.place(cheer.elapsed);
    visitorHop?.place(cheer.elapsed);
    for (const thing of popping) thing.scale.setScalar(popScale(sinceHouse(cheer)));
    if (popping.length > 0 && sinceHouse(cheer) >= POP_SECONDS) settleTown();
    for (const event of step.events) {
      if (event.type === 'chime') {
        player.chime();
        lookAtHouse();
      }
      else if (event.type === 'toot') player.toot();
      else if (event.type === 'star') ui.cheerBox?.querySelector(`[data-star="${earnedPlaces[event.star - 1]}"]`)?.setAttribute('data-got', 'true');
      else if (event.type === 'house') lookAtHouse();
      else if (event.type === 'next') {
        endCheer();
        startAsk();
        const next = nextNearThing({ firstRide: rideFirst, wishLine: asking?.line ?? '' });
        // Building is lit by the ask itself; the next wish lights GO.
        if (next.action === 'go' && goStop && !requestShown) goStop.dataset.lit = 'true';
      }
    }
  };
  // A delivery: the stars and the town are kept first, then the show.
  const startCheer = (plan: Wish, stars: Stars, ride: { verdict: StopVerdict; quick: boolean; seconds: number }, guest: Group | null): void => {
    const stationId = plan.toId;
    endCheer();
    const counted = (): number => townCount(ui.progress?.towns() ?? {}, stationId);
    const before = counted();
    if (plan.visitor && ui.visitor) ui.visitor.delivered(stationId, stars);
    else ui.progress?.award(stationId, stars);
    refreshTown(layout);
    const count = counted();
    const grown = townPlans.find((p) => p.stationId === stationId);
    // The step this delivery brought, when it stands: with no room it waits, and nothing pops.
    const brought = count > before && grown && count <= grown.drawn ? grown.items.filter((item) => item.step === count) : [];
    const first = brought[0];
    if (first) {
      newThing = { item: first, stationId };
      popping = town?.brought(stationId, count) ?? [];
      for (const thing of popping) thing.scale.setScalar(0);
    }
    if (count > before && count <= TOWN_STEPS.length) {
      track('town_grew', { step: count, waiting: grown?.waiting === true, railway: rideFirst ? 'ready_made' : 'own' });
    }
    paintStars();
    if (plan.visitor) {
      if (guest) startVisitorHop(stationId, guest);
    } else startHop(stationId, plan);
    cheer = createCheer(stars);
    const reasons = starReasons(ride);
    earnedPlaces = reasons.flatMap((reason, i) => (reason.got ? [i + 1] : []));
    const box = ui.cheerBox;
    if (box) {
      const line = box.querySelector<HTMLElement>('#cheer-line');
      if (line) {
        line.textContent = plan.visitor ? hereLine(plan.visitor) : CHEER_TITLE;
        line.dataset.visitor = String(Boolean(plan.visitor));
        // The headline on the card is short; a reader is told where the train stopped too.
        line.setAttribute('aria-hidden', String(!plan.visitor));
      }
      const headline = box.querySelector<HTMLElement>('#cheer-said');
      if (headline) headline.textContent = plan.visitor ? '' : cheerLine(stars, ride.verdict);
      for (const star of box.querySelectorAll('[data-star]')) star.removeAttribute('data-got');
      box.querySelectorAll<HTMLElement>('.cheer-star').forEach((place, i) => {
        const reason = reasons[i];
        const why = place.querySelector<HTMLElement>('.why');
        if (why) why.textContent = reason?.words ?? '';
        place.dataset.earned = String(reason?.got === true);
      });
      const name = stationsOf(layout).find((s) => s.id === stationId)?.name ?? '';
      const news = count > before ? townNews(name, count, grown?.waiting === true) : null;
      const said = box.querySelector<HTMLElement>('#cheer-town');
      if (said) said.textContent = news ?? '';
      // The town's next thing; on the ready-made railway's first ride the next thing is building one's own.
      const coming = !rideFirst && count > before && grown?.waiting !== true ? townNext(count) : null;
      const second = !rideFirst && mainLineStations(askStations).length === 1 ? SECOND_STATION_LINE : null;
      // A request to build takes their place once it is due.
      if (!rideFirst) delivered = countDeliveries();
      const due = rideFirst ? null : requestFor(builder, askNow());
      const nextLine = due ? ASK_LINES[due] : (coming ?? second);
      const nearly = box.querySelector<HTMLElement>('#cheer-next');
      if (nearly) nearly.textContent = nextLine ?? '';
      // One sentence shows: what comes next, or the town's news.
      const step = TOWN_STEPS[count - 1];
      const special = count > before && grown?.waiting !== true && (step === 'windmill' || step === 'big_town');
      const sentence = cheerSentence(news, nextLine, special);
      if (due && sentence === nextLine) noteAsked(due);
      if (nearly) nearly.hidden = sentence === null || sentence !== nextLine;
      if (said) said.hidden = sentence === null || sentence === nextLine;
      box.hidden = false;
    }
    ui.progress?.cheered();
    track('delivery_cheered', {
      stars,
      by_flag: ride.verdict === 'by_flag',
      stop: ride.verdict,
      quick: ride.quick,
      seconds: Math.round(ride.seconds),
      first_ride: rideFirst,
      own_railway: !rideFirst,
      house_shown: brought.some((item) => item.kind === 'house'),
    });
    stepTheCheer(0);
  };
  // One frame of the ask, after the train has moved `moved` squares.
  const stepTheAsk = (dt: number, moved: number): void => {
    if (!asked) return;
    const before = asking?.stopNow === true;
    if (delivering(asked) && asked.aboard) rideClock = stepRideClock(rideClock, dt, throttle.speed, distanceToFlag);
    asking = stepAsk(asked, frameNow(dt, moved));
    asked = asking.state;
    const event = asking.event;
    const plan = asked.plan;
    if (moved !== 0) {
      restingAt = undefined;
      setOff();
    }
    if (event?.type === 'boarded') onBoarded();
    else if (event?.type === 'delivered' && plan.type === 'wish') {
      wishDone = true;
      lastDone = wishKey(plan);
      offer = null;
      paintCards();
      restingAt = plan.toId;
      selfDrive = SELF_DRIVE_OFF;
      if (!rideFirst) memory.write({ count: memory.read().count + 1, arrivedId: plan.toId });
      rideRound = plan.kind === 'ride' && mainRoute?.closed === true;
      deliveredTo = plan.toId;
      if (builder?.fresh && delivers(plan, builder.fresh, newestStation(mainLineStations(askStations).map((s) => s.id)))) {
        keepBuilder({ ...builder, fresh: null });
      }
      const byFlag = event.verdict === 'by_flag';
      // Off the wagon before the load is taken away: it is about to hop.
      const guest = rider;
      guest?.removeFromParent();
      rider = null;
      track('wish_delivered', { railway: railwayKind, kind: plan.kind, load: plan.visitor ? 'visitor' : plan.load, seconds: Math.round(event.seconds), used_back: event.usedBack, near_flag: byFlag, view_widened: viewWidened, station_faded: stationFaded, paced: !rideFirst || Boolean(plan.visitor) });
      dressAsk();
      const along = stopById.get(plan.toId)?.along;
      // How far before the flag it came to rest: the time to beat stops there too.
      const short = shortOfFlag(event.offsetFromMark, throttle.direction);
      const turns = thereAndBack(plan) && mainRoute?.closed === false;
      const par = parFor(rideClock.distance ?? Number.POSITIVE_INFINITY, !rideFirst || Boolean(plan.visitor), turns, along ? along.end - along.start : 0, short);
      const ride = { byFlag, seconds: rideClock.seconds, par };
      startCheer(plan, starsFor(ride), { verdict: event.verdict, quick: quick(ride.seconds, par), seconds: ride.seconds }, guest);
    } else if (event?.type === 'overshot') {
      track('wish_overshot', { railway: railwayKind });
    }
    // A ride's flag comes back once the train has left the station.
    const at = flagStation(asked);
    if (flagPlaced && at && flag.visible !== at.shown) dressAsk();
    // While the cheer plays it says when the next thing is asked.
    if (asking.next && !cheer) startAsk();
    else paintAsk();
    // The moment to press STOP must be seen: the view comes back if the engine has left the screen.
    if (!before && asking.stopNow && !rideHold.on && locomotive) {
      const where = locomotive.position.clone().add(world.position).project(camera);
      if (Math.abs(where.x) > 1 || Math.abs(where.y) > 1 || where.z > 1) resumeRide();
    }
  };
  // Where a stop counts, drawn between the rails while a wish is being carried out. The route window
  // moves, so the stretch is worked out afresh each frame.
  const markTheStop = (): void => {
    const at = flagStation(asked);
    const zone =
      !editing && !cheer && route && delivering(asked) && at?.shown ? stationZone(trainOnRoute(route), stopById, at.id, tunnelIds) : null;
    const stretch = zone && asked ? markedStretch(asked, zone) : null;
    const dashes = stretch ? stopDashes(stretch, undefined, undefined, stretch.gold) : [];
    marked = zone ? { start: zone.start, end: zone.to, dashes } : null;
    if (route) placeStopMarks(stopMarks, dashes, (d) => route.poseAt(d), RAIL_TOP);
    placeStopTag(dashes.filter((dash) => dash.gold));
  };
  /** Where each control lies now. The small ticket is made again whenever it changes, so it is looked up. */
  const pieceBoxes = (): DOMRect[] => {
    const small = ui.wishCard?.querySelector<HTMLElement>('.wish-choice');
    return [...(ui.panels ?? []), ...(small ? [small] : [])].flatMap((el) => (el.getClientRects().length > 0 ? [el.getBoundingClientRect()] : []));
  };
  // Below the gold, or above it where that would cover a control; hidden where neither is free.
  const placeStopTag = (gold: readonly StopDash[]): void => {
    const tag = ui.stopTag;
    if (!tag) return;
    const middle = gold[Math.floor(gold.length / 2)];
    const rect = canvas.getBoundingClientRect();
    const pose = middle && route ? route.poseAt(middle.distance) : null;
    const at = pose
      ? screenPoint({ x: pose.point.x + world.position.x, y: RAIL_TOP + (pose.y ?? 0), z: pose.point.z + world.position.z }, camera, rect)
      : null;
    // Gold in the window and under no piece is in plain sight, between the groups of the row too.
    const pieces = pieceBoxes();
    const under = (point: { x: number; y: number }): boolean => pieces.some((box) => point.x > box.left && point.x < box.right && point.y > box.top && point.y < box.bottom);
    if (!at || at.x < rect.left || at.x > rect.right || at.y < rect.top || at.y > rect.bottom || under(at)) {
      tag.hidden = true;
      return;
    }
    tag.hidden = false;
    const { offsetWidth: width, offsetHeight: height } = tag;
    const left = Math.min(Math.max(at.x - width / 2, 4), window.innerWidth - width - 4);
    const free = (top: number): boolean =>
      top >= 0 &&
      top + height <= window.innerHeight &&
      !pieces.some((box) => left < box.right && box.left < left + width && top < box.bottom && box.top < top + height);
    const top = [at.y + STOP_TAG_GAP, at.y - STOP_TAG_GAP - height].find(free);
    if (top === undefined) tag.hidden = true;
    else tag.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };
  // The part of the picture no panel covers.
  const safeArea = (margin = SAFE_MARGIN): SafeArea => {
    const box = canvas.getBoundingClientRect();
    const shown = (el: HTMLElement | null | undefined): DOMRect | null => (el && el.getClientRects().length > 0 ? el.getBoundingClientRect() : null);
    // The cheer's card stands where the ticket does, at the top.
    const top = Math.max(box.top, ...[...(ui.covers ?? []), ui.cheerBox].map((el) => shown(el)?.bottom ?? box.top));
    const bottom = shown(ui.throttle)?.top ?? box.bottom;
    const up = (y: number): number => 1 - (2 * (y - box.top)) / Math.max(1, box.height);
    return { left: -1 + margin, right: 1 - margin, bottom: up(bottom) + margin, top: up(top) - margin };
  };
  // What lies over the picture, as it is laid out now.
  const panelRects = (): SafeArea[] => {
    const box = canvas.getBoundingClientRect();
    const across = (x: number): number => (2 * (x - box.left)) / Math.max(1, box.width) - 1;
    const up = (y: number): number => 1 - (2 * (y - box.top)) / Math.max(1, box.height);
    // The small ticket is made again whenever it changes, so it is looked up here.
    const small = ui.wishCard?.querySelector<HTMLElement>('.wish-choice');
    return [...(ui.panels ?? []), ...(small ? [small] : [])].flatMap((el) => {
      if (el.getClientRects().length === 0) return [];
      const r = el.getBoundingClientRect();
      return [{ left: across(r.left) - PANEL_MARGIN, right: across(r.right) + PANEL_MARGIN, bottom: up(r.bottom) - PANEL_MARGIN, top: up(r.top) + PANEL_MARGIN }];
    });
  };
  // The train's two ends and every vehicle's middle, as distances along the route.
  const trainDistances = (): number[] => {
    const span = trainSpanNow();
    return [span.rear, ...vehicleCentres(distance, LOCOMOTIVE_LENGTH, wagonCount, slack.extraGaps, sizes()), span.front];
  };
  // Holds the train, the flag and the stations clear of the panels: at once on opening, gliding while driving.
  const frameRide = (dt: number | null): void => {
    if (editing || cheer || !rideHold.on || following || glide || !route) return;
    const at = (d: number): { x: number; y: number; z: number } => {
      const { point } = route.poseAt(d);
      return { x: point.x + world.position.x, y: 0.3, z: point.z + world.position.z };
    };
    const foot = { x: flag.position.x + world.position.x, y: 0, z: flag.position.z + world.position.z };
    const view = keepClear({
      train: trainDistances().map(at),
      flag: flagPlaced && flag.visible && delivering(asked) ? [foot, { ...foot, y: FLAG.base + FLAG.pole }] : [],
      stations: stationsOf(layout).flatMap((station) => {
        const platform = platformOf(station.id);
        return platform ? [stationPoints(station.id, { ...platform, width: PLATFORM_DEPTH }, world.position)] : [];
      }),
      panels: panelRects(),
      held: heldStations,
      direction: startOffset(1),
      fov: FOV_DEGREES,
      aspect: camera.aspect,
      safe: safeArea(),
      heldSafe: safeArea(PANEL_MARGIN + PANEL_TOUCH),
      minDistance: controls.minDistance,
      maxDistance: controls.maxDistance,
    });
    heldStations = view.held;
    if (view.held.size > 0) viewWidened = true;
    easeView(view, dt);
  };
  // A station roof between the camera and the train turns see-through, from the camera the frame is drawn from.
  const fadeStations = (): void => {
    const stations = world.getObjectByName('stations');
    if (!stations || !route || !locomotive) return;
    stations.updateWorldMatrix(true, true);
    const points = trainDistances().flatMap((d) => {
      const { point, y = 0 } = route.poseAt(d);
      const x = point.x + world.position.x;
      const z = point.z + world.position.z;
      const toward = Math.hypot(camera.position.x - x, camera.position.z - z) || 1;
      const nearX = x + (SIGHT_REACH * (camera.position.x - x)) / toward;
      const nearZ = z + (SIGHT_REACH * (camera.position.z - z)) / toward;
      return SIGHT_HEIGHTS.flatMap((height) => [new Vector3(x, y + height, z), new Vector3(nearX, y + height, nearZ)]);
    });
    const hidden = hiddenStations(camera.position, points, stations);
    for (const station of stations.children) setStationSeeThrough(station, hidden.has(station.name));
    if (hidden.size > 0) stationFaded = true;
    fadedStations = [...hidden];
  };
  const solidStations = (): void => {
    for (const station of world.getObjectByName('stations')?.children ?? []) setStationSeeThrough(station, false);
    fadedStations = [];
  };
  const easeView = (view: { target: { x: number; z: number }; distance: number }, dt: number | null): void => {
    const goal = startOffset(view.distance);
    const share = dt === null ? 1 : 1 - Math.exp(-Math.max(0, dt) / RIDE_EASE_SECONDS);
    const offset = camera.position.clone().sub(controls.target);
    offset.lerp(new Vector3(goal.x, goal.y, goal.z), share);
    controls.target.lerp(new Vector3(view.target.x, 0, view.target.z), share);
    camera.position.copy(controls.target).add(offset);
  };
  // Added after `resize`'s listener, so the picture already has its new shape: the panels have moved.
  const onRideResize = (): void => {
    if (editing || !rideHold.on) return;
    heldStations = new Set();
    frameRide(null);
    controls.update();
    takeWanted();
    keepInsideRoom();
  };
  window.addEventListener('resize', onRideResize);
  // Edit layout: the layout held in memory for this visit, changed one square at a time by a tap.
  // The track and scenery are redrawn in place and the checker runs after every change. DRIVE on a table
  // with track hands the layout to the page (`ui.edit.onLayout`), which starts a fresh app on it.
  let draft: Layout = layout;
  // Undo and redo: layout snapshots by reference, in memory for the visit, kept across leaving and re-entering.
  let history = resumeHistory(layout, ui.edit?.history);
  // Paint is the tool chosen whenever editing opens, so the first press draws.
  let tool: Tool = 'paint';
  let layer: Layer = 'track';
  // The station the Station tool has picked: its id, in memory only, never in the layout or the undo history,
  // and none until a tap picks or places one (never "the first station"). Re-checked after every change.
  let selectedStationId: StationSelection = null;
  // Move is armed: the next tap on a straight moves the picked station there. Closure state like the selection, never an edit.
  let stationMoving = false;
  // The ids a new station may never take: the goods run's, so it is not drawn as the yard or slotted into a goods job.
  const reservedStationIds = ui.goods ? [...ui.goods.stopIds, ui.goods.yardId] : [];
  let note: string | null = null;
  // The Clear board question is open: taps, tools and Done editing wait for the answer.
  let confirming = false;
  // The size the open Clear board question will make the bare table; reset from the draft each time it opens.
  let pendingSize: BoardSize = layout.board;
  // The Resize table question is open; one question at a time, and while either is open the editor waits.
  let resizing = false;
  const prompting = (): boolean => confirming || resizing;
  // The editor's hover preview: the last pointer position, the one scheduled frame, what is drawn and the inputs it was drawn from.
  let editHoverPointer: { x: number; y: number } | null = null;
  let editHoverFrame = 0;
  let editHoverGroup: Group | null = null;
  let editHoverKey = '';
  let editHoverDraft: Layout | null = null;
  let editHoverNote = false;
  // The camera the hover was last looked at from: the keys move it under a still pointer.
  const editHoverView = new Matrix4();
  const scheduleEditHover = (): void => {
    if (editHoverFrame === 0 && editHoverPointer) editHoverFrame = requestAnimationFrame(() => showEditHover());
  };
  // The trim the open Resize table question has so far, and the layout it would give (recomputed on every press, so the removal sentence is live).
  let pendingTrim: Trim = NO_TRIM;
  let pendingResize = resizeLayout(draft, NO_TRIM);
  // Set once a whole layout has been swapped in place (clear, or its undo): the crossings, turnouts and people this app holds are then stale, so leaving restarts the app even when the layout is the original one again.
  let rebuiltWhole = false;
  let highlights: Group | null = null;
  let looseEnds: Group | null = null;
  // The amber pads on the picked station's platform, shown only while the Station tool is chosen.
  let selection: Group | null = null;
  // True while the last undo step is a run of height changes, so a slider drag is one step.
  let heightRun = false;
  // The hill drag in progress, if any: the press began on the drawn mound.
  let hillDrag: HillDrag | null = null;
  // Set when a hill drag or a paint stroke really changed the layout: the press's tap, if it is classified as one, is then not a tool use.
  let dragChangedLayout = false;
  // The paint or erase stroke in progress, if any: the layout it began from, the squares so far, and what they give.
  let stroke: { start: Layout; cells: readonly Cell[]; tool: Tool; layer: Layer; result: Layout; note: string | null; trees: number; scenery?: number; straightened?: number; joined?: number; junction?: StrokeResult['junction']; rubbed?: { stations: number; roadOnly: boolean };
    // Paint on the Track layer only: the pointer's board points, which `handCells` reads the squares from, the squares holding track to join, and whether that reading changed them.
    points?: Point2[]; held?: (cell: Cell) => boolean; steadied?: boolean } | null = null;
  // The squares the stroke in progress could not lay; lit red until it ends.
  let strokeRefused: Cell[] = [];
  // The see-through pieces a Paint stroke will lay, while it is held, and what it took out of the solid drawing under them.
  const strokeGhost = createStrokeGhost(world);
  // The station drag in progress, if any: the layout it began from (every preview is worked out from it), the station, which
  // piece of its platform was grabbed, and the layout the pointer has so far given.
  let stationDrag: { start: Layout; id: string; anchor: number | undefined; result: Layout } | null = null;
  // The Bulldoze box in progress, if any: the layout it began on, its two corner squares, and what it would clear.
  // Nothing is lifted from the drawn railway until release; the drag only draws the preview group.
  let areaDrag: { start: Layout; from: Cell; to: Cell; preview: AreaPreview } | null = null;
  let areaPreview: Group | null = null;
  // The Slope tool's way (Raise or Lower), kept while the page lives, and the slope drag in progress, if any: the layout it began on,
  // its two squares and the preview they give. The draft is never changed while it is held; the see-through stretch is the stroke ghost's.
  let slopeMode: SlopeMode = 'raise';
  let slopeDrag: { start: Layout; from: Cell; to: Cell; layer: Layer; preview: StrokePreview } | null = null;
  // The Scenery brush's settings (kept while the page lives, never stored), the brush stroke in progress, if any: the layout it began
  // on, the squares its centre has walked and the preview they give; and the see-through scenery a held stroke shows.
  let brushMode: BrushMode = 'tree';
  // One square: the row's Trees and Houses plant exactly where the pointer goes.
  let brushSize: BrushSize = 'small';
  let brushDrag: { start: Layout; centres: Cell[]; preview: BrushPreview } | null = null;
  const sceneryGhost = createSceneryGhost(world);
  // The problems text last shown, so the box can change the note line without running the checker per square.
  let lastProblems = '';
  // The layout last handed to the page to keep; the opening one is already kept.
  let reported: Layout = layout;
  const lastRideButton = ui.edit?.lastRideButton ?? null;
  // Offered only while editing, and only when the last ride differs from what is on the table.
  const showLastRide = (): void => {
    if (!lastRideButton) return;
    const ride = editing ? ui.edit?.lastRide?.() : null;
    lastRideButton.hidden = !ride || sameDrawing(ride, draft);
  };
  // The squares a click would build a station on, lit while Station is chosen; worked out again only when the layout changes.
  let spots: Group | null = null;
  let spotCells: Cell[] = [];
  let spotsFor: Layout | null = null;
  let spotSearch: ReturnType<typeof stationSpotSearch> | null = null;
  const dropHighlights = (): void => {
    if (looseEnds) {
      world.remove(looseEnds);
      disposeTree(looseEnds);
      looseEnds = null;
    }
    if (spots) {
      world.remove(spots);
      disposeTree(spots);
      spots = null;
    }
    if (selection) {
      world.remove(selection);
      disposeTree(selection);
      selection = null;
    }
    if (!highlights) return;
    world.remove(highlights);
    disposeTree(highlights);
    highlights = null;
  };
  const setTrainShown = (shown: boolean): void => {
    if (locomotive) locomotive.visible = shown;
    smoke.visible = shown;
    wagons.visible = shown && !coachTrain;
    coaches.visible = shown && coachTrain;
    waiting.group.visible = shown;
    if (ui.throttle) ui.throttle.hidden = !shown;
  };
  let lastCheck: LayoutCheck = checkLayout(layout);
  // Stations the train cannot reach ask to be joined, in a bubble over each, while driving and while building.
  // The layer sits right after the canvas, so it is over the picture and under every panel.
  const bubbleLayer = document.createElement('div');
  bubbleLayer.className = 'station-bubbles';
  canvas.after(bubbleLayer);
  const bubbles = attachStationBubbles(bubbleLayer);
  let leftOut: readonly string[] = drive?.leftOut ?? [];
  // Stations joined to the track but not passed by the main line, worked out again after every change.
  let sideIds: readonly string[] = sideLine(askStations);
  const sideLineIds = (copy: Layout): string[] => {
    const start = routeStart(copy);
    return start ? sideLine(planStationStops(copy, walkMainRoute(copy, start)).stops.map((s) => ({ id: s.station.id, name: s.station.name, along: s.along }))) : [];
  };
  let bubblesShown: string[] = [];
  const placeBubbles = (): void => {
    const drawn = editing ? draft : layout;
    const rect = canvas.getBoundingClientRect();
    const items = stationsOf(drawn).flatMap((station) => {
      const text = leftOut.includes(station.id) ? JOIN_NOTE : sideIds.includes(station.id) ? MAIN_LINE_NOTE : null;
      if (text === null) return [];
      const above = abovePlatform(drawn, station);
      const at = above ? screenPoint({ x: above.x + world.position.x, y: above.y, z: above.z + world.position.z }, camera, rect) : null;
      return at ? [{ id: station.id, text, ...at }] : [];
    });
    const signs = items.filter((item) => item.text === MAIN_LINE_NOTE).length;
    if (signs > 0) track('side_line_sign_shown', { stations: signs }, { oncePerMs: Number.POSITIVE_INFINITY, onceKey: 'app' });
    bubblesShown = items.map((item) => item.id);
    const here = editing && !stationDrag && !spotSearch && rowLine === STATION_LINE && stationsOf(draft).length === 0 ? hereSpot(spotCells, draft.board) : null;
    if (!here) return bubbles.show(items);
    const centre = cellCenter(here.col, here.row);
    const at = screenPoint({ x: centre.x + world.position.x, y: 0, z: centre.z + world.position.z }, camera, rect);
    bubbles.show(at ? [...items, { id: 'build-here', text: 'Click here', className: 'build-here', ...at }] : items);
  };
  // "Welcome back!" on the building screen, until the first change.
  const buildWelcome = (): string | null => {
    if (!ui.visitor?.welcome() || note || canUndo(history)) return null;
    const kind = ui.visitor.due();
    const hasStation = stationsOf(draft).length > 0;
    ui.visitor.welcomed(hasStation);
    if (!kind) return WELCOME_LINE;
    return hasStation && driveState(draft) !== 'blocked' ? pressDriveLine(kind) : stationNeededLine(kind);
  };
  // The line under the table as last shown.
  let rowLine = '';
  // Which buttons build what was asked for, until it stands on the drawing.
  const howToBuild = (): string | undefined => {
    const thing = requestFor(builder, { ...askNow(), cols: draft.board.cols });
    return thing && !builtThings(draft, stationsOf(draft).length).includes(thing) ? HOW_LINES[thing] : undefined;
  };
  const renderRow = (): void => {
    rowLine = editing ? (buildWelcome() ?? rowMessage({ note, tool, hasTrack: draft.pieces.length > 0, spots: spotSearch ? null : spotCells.length, hasStation: stationsOf(draft).length > 0, hasIssues: lastCheck.issues.length > 0, ask: howToBuild() })) : '';
    buildUi?.render({
      editing,
      tool,
      layer,
      brushMode,
      slopeMode,
      message: rowLine,
      canUndo: canUndo(history),
      canRedo: canRedo(history),
      drive: driveState(draft),
      bigTable: isBigTable(draft.board),
      station: editing && tool === 'station' ? (selectedStation(draft, selectedStationId)?.name ?? null) : null,
    });
  };
  const renderEdit = (problems: string): void => {
    lastProblems = problems;
    showLastRide();
    renderRow();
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
      slopeMode: editing && tool === 'slope' ? slopeMode : null,
      brush: editing && tool === 'scenery' ? { mode: brushMode, size: brushSize } : null,
      stationName: selectedStation(draft, selectedStationId)?.name ?? null,
      stationLabel: describeSelection(draft, selectedStationId),
      stationMoving: editing && tool === 'station' && stationMoving,
      platform: editing && tool === 'station' ? platformLength(draft, selectedStationId) : null,
      resize: resizing ? { trim: pendingTrim, board: draft.board, size: trimmedBoard(draft.board, pendingTrim), removal: describeRemoval(pendingResize.removed) } : null,
    });
  };
  // The squares are searched for a few milliseconds at a time, between pictures; until the search ends the last ones stay lit.
  const showSpots = (): void => {
    spots = buildStationSpots(spotCells, hillLift(draft));
    world.add(spots);
  };
  const searchSpots = (): boolean => {
    if (!spotSearch) return false;
    const until = performance.now() + SPOT_SEARCH_MS;
    do {
      const step = spotSearch.next();
      if (step.done) {
        spotCells = step.value;
        spotSearch = null;
        return true;
      }
    } while (performance.now() < until);
    return false;
  };
  const stepSpots = (): void => {
    if (!searchSpots() || !spots) return;
    world.remove(spots);
    disposeTree(spots);
    showSpots();
    // The row's line counts the squares too.
    renderEdit(describeProblems(lastCheck));
  };
  const refreshProblems = (): LayoutCheck => {
    selectedStationId = keepSelection(draft, selectedStationId);
    if (selectedStationId === null || tool !== 'station' || !editing) stationMoving = false;
    const check = checkLayout(draft);
    lastCheck = check;
    const copy = tidyCopy(draft);
    leftOut = copy?.leftOut ?? [];
    sideIds = copy ? sideLineIds(copy.layout) : [];
    const lit = new Map<string, Cell>();
    for (const issue of check.issues) for (const cell of issueCells(draft, issue)) lit.set(cellKey(cell.col, cell.row), cell);
    dropHighlights();
    highlights = buildHighlights([...lit.values()], hillLift(draft), strokeRefused); // the hill stands over its squares: a pad there clears the mound
    world.add(highlights);
    if (editing) {
      // Where the line can be carried on from: of the held stroke's result, so a join shows before letting go.
      const ends = stroke?.result ?? draft;
      looseEnds = buildLooseEnds(ends, hillLift(ends));
      world.add(looseEnds);
    }
    const picked = editing && tool === 'station' ? selectedStation(draft, selectedStationId) : undefined;
    if (picked) {
      selection = buildSelection(stationCells(draft, picked), hillLift(draft));
      world.add(selection);
    }
    // Not while a station is carried: every square passed is a new layout, and nothing is built until it is let go.
    if (editing && tool === 'station' && !stationDrag) {
      if (spotsFor !== draft) {
        spotsFor = draft;
        spotSearch = stationSpotSearch(draft);
        searchSpots();
      }
      showSpots();
    }
    renderEdit(describeProblems(check));
    scheduleEditHover();
    if (history.present !== reported) {
      reported = history.present;
      ui.onDrawing?.(reported);
    }
    // Towns move out of the way of whatever was just built. After the drawing is reported: a first change to
    // the ready-made railway starts the player's own, with towns of its own.
    const of = editing ? draft : layout;
    if (of !== townsFor || history.present !== townsKept) {
      townsKept = history.present;
      refreshTown(of);
    }
    return check;
  };
  // The building screen: a shorter picture with the row under it, the table seen from above with faint squares.
  const saveNote = ui.edit?.build?.saveNote ?? null;
  const saveNoteHome = saveNote?.parentElement ?? null;
  const drawHint = createDrawHint(ui.edit?.build?.hint ?? null);
  let heldView: { target: Vector3; offset: Vector3 } | null = null;
  const dropGrid = (): void => {
    const old = world.getObjectByName(GRID_NAME);
    if (!old) return;
    world.remove(old);
    disposeTree(old);
  };
  const showGrid = (): void => {
    dropGrid();
    world.add(buildGrid(draft.board));
  };
  const placeView = (target: Vector3, offset: { x: number; y: number; z: number }): void => {
    glide = null;
    controls.maxTargetRadius = panLimit(size.width, size.depth);
    controls.target.copy(target);
    wanted.set(offset.x, offset.y, offset.z);
    camera.position.copy(controls.target).add(wanted);
    controls.update();
    takeWanted();
    keepInsideRoom();
  };
  const showTable = (): void => placeView(new Vector3(0, 0, 0), tableViewOffset(draft.board, camera.aspect, FOV_DEGREES));
  // One arrow press moves the view a quarter of what is in the picture, never off the table.
  const moveView = (dx: -1 | 0 | 1, dz: -1 | 0 | 1): void => {
    const half = camera.position.distanceTo(controls.target) * Math.tan((FOV_DEGREES * Math.PI) / 360);
    const turn = controls.getAzimuthalAngle();
    const across = (dx * half * camera.aspect) / 2;
    const down = (dz * half) / 2;
    const to = clampViewTarget(
      { x: controls.target.x + across * Math.cos(turn) + down * Math.sin(turn), y: controls.target.y, z: controls.target.z - across * Math.sin(turn) + down * Math.cos(turn) },
      false,
      size.width / 2,
      size.depth / 2,
      bounds,
      CAMERA_MARGIN,
    );
    placeView(new Vector3(to.x, to.y, to.z), wanted.clone());
  };
  // Added after `resize`'s listener, so the picture already has its new shape: every square stays on the screen.
  const onBuildResize = (): void => {
    if (editing) showTable();
  };
  window.addEventListener('resize', onBuildResize);
  const openBuildingView = (): void => {
    heldView = { target: controls.target.clone(), offset: wanted.clone() };
    releaseAllCameraKeys(heldKeys);
    document.body.classList.add('building');
    if (saveNote) ui.edit?.build?.bar?.append(saveNote);
    resize();
    showTable();
    showGrid();
  };
  const closeBuildingView = (): void => {
    drawHint.hide();
    dropGrid();
    document.body.classList.remove('building');
    if (saveNote) saveNoteHome?.append(saveNote);
  };
  // The drawn hand, once each time a table with no track is opened for building.
  const showHintIfBare = (): void => {
    if (!editing || !ui.edit?.build?.hint || draft.pieces.length > 0) return;
    drawHint.show();
    track('draw_hint_shown');
  };
  const hideHint = (): void => drawHint.hide();
  canvas.addEventListener('pointerdown', hideHint);
  const enterEditing = (): void => {
    editing = true;
    confirming = false;
    resizing = false;
    tool = 'paint';
    layer = 'track';
    setFollowing(false);
    dropAsk();
    if (standing) standing.visible = false;
    ideaWatch = NEW_IDEA_WATCH;
    rideRound = false;
    deliveredTo = null;
    const hill = world.getObjectByName('hill');
    if (hill) setHillSeeThrough(hill, false);
    solidStations();
    selfDrive = SELF_DRIVE_OFF;
    throttle = createThrottle();
    paintDriveBar();
    // Silence the engine's sounds: `play` only runs while a train does, so a squeal would hold its last level.
    cueState = createSoundCues();
    player.play(SILENT_CUES);
    player.setEcho(0);
    lastEchoLevel = 0;
    setTrainShown(false);
    carsGroup.visible = false;
    note = null;
    openBuildingView();
    refreshProblems();
    track('editor_opened');
  };
  const leaveEditing = (): void => {
    // A hill drag or stroke still in progress is finished first, so its step is in the history before the layout is handed on.
    finishHillDrag();
    finishStroke('release');
    finishStationDrag('release');
    finishAreaDrag('cancel');
    finishSlopeDrag('cancel');
    finishBrushDrag('cancel');
    const check = refreshProblems();
    // The only time DRIVE waits: a table with no track. Red squares do not stop it.
    const copy = tidyCopy(draft);
    if (!copy) {
      note = NO_TRACK_NOTE;
      renderEdit(describeProblems(check));
      track('editor_close_refused', { issue_codes: [...new Set(check.issues.map((issue) => issue.code))].slice(0, 20), startable: check.startable });
      return;
    }
    track('editor_closed', { changed: draft !== layout || rebuiltWhole, piece_count: draft.pieces.length, station_count: stationsOf(draft).length });
    track('drive_pressed', { shape: copy.closed ? 'loop' : 'line', left_out_stations: copy.leftOut.length, had_problems: check.issues.length > 0 });
    ui.onDrive?.(draft);
    if ((draft !== layout || rebuiltWhole) && ui.edit) {
      ui.edit.onLayout(draft, history);
      return;
    }
    editing = false;
    confirming = false;
    resizing = false;
    dropEditHover();
    note = null;
    dropHighlights();
    setTrainShown(true);
    carsGroup.visible = true;
    if (standing) standing.visible = true;
    renderEdit('');
    closeBuildingView();
    resize();
    if (heldView) placeView(heldView.target, heldView.offset);
    // A drag or the wheel while building moved the building view, not the ride's.
    resumeRide();
    startAsk();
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
    windowGlass = room.getObjectByName(WINDOW_GLASS_NAME);
    bounds = roomBox(size);
    boardRadius = Math.hypot(size.width, size.depth) / 2;
    const sun = lights.find((light) => light.name === SUN_NAME);
    if (sun instanceof DirectionalLight) fitSun(sun, size);
    controls.maxTargetRadius = panLimit(size.width, size.depth);
    resize();
    if (editing) {
      showGrid();
      showTable();
    }
  };
  // New windows are new materials: gather the glow parts again and relight once.
  const gatherLights = (): void => {
    glow = collectGlow(scene);
    lampHeads = collectStationLampHeads(world);
    shownBlend = Number.NaN;
  };
  const strokePlatforms = createStrokePlatforms(world, yardIds, gatherLights);
  const showDraft = (next: Layout): void => {
    // A station moved, flipped or renamed: only the drawn stations are swapped, not the whole table.
    const stationsOnly = onlyStationsChanged(draft, next);
    const whole = isWholeSwap(draft, next);
    const resized = !sameBoardSize(draft.board, next.board);
    draft = next;
    if (resized) retable();
    heightRun = false;
    if (hillClearance(draft) !== hillTop) {
      hillTop = hillClearance(draft);
      refitClearance();
    }
    if (stationsOnly) {
      rebuildStations(world, draft, { yardIds });
      rebuiltWhole = true;
      people.group.visible = stationsOf(draft).length > 0 && sameStationSquares(layout, draft);
    } else if (whole) {
      // Nothing of the old layout stays drawn.
      rebuildAll(world, draft, { yardIds });
      rebuiltWhole = true;
      // The people drawn at start-up belong to the start-up stations: shown only while those stand where they did
      // (a resize can shift or drop them), and none on a table without any.
      people.group.visible = stationsOf(draft).length > 0 && sameStationSquares(layout, draft);
    } else rebuildEditable(world, draft);
    gatherLights();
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
      if (draft.hill && settled.hill && (draft.hill.footprint.cols !== settled.hill.footprint.cols || draft.hill.footprint.rows !== settled.hill.footprint.rows)) track('hill_resized');
      else track('hill_moved');
    }
    refreshProblems();
  };
  // Analytics for a committed stroke and a refused edit (analytics/events.md); a hint or preview note sends nothing.
  const trackStroke = (strokeTool: Tool, strokeLayer: Layer, props: { cells: number; refused_cells: number; steadied?: boolean }): void => {
    if (strokeTool === 'erase' && strokeLayer === 'road') track('road_erased', props);
    else if (strokeTool === 'erase') track('track_erased', props);
    else if (strokeLayer === 'road') track('road_painted', props);
    else track('track_painted', props);
  };
  const trackRefusal = (refusedTool: Tool, refusal: string | null): void => {
    const reason = refusalCode(refusal);
    if (reason) track('edit_refused', { tool: refusedTool, reason });
  };
  // Ends the paint or erase stroke: let go, the whole stroke is one undo step (none when it changed
  // nothing); broken off by a second finger or a cancelled press, the layout goes back to where it began.
  const finishStroke = (how: DragEnd): void => {
    if (!stroke) return;
    const { start, result, note: strokeNote, cells: strokeCells, tool: strokeTool, layer: strokeLayer, trees: strokeTreeCount, scenery: strokeSceneryCount = 0, straightened = 0, joined = 0, junction, rubbed, steadied } = stroke;
    const strokeProps = { cells: strokeCells.length, refused_cells: strokeRefused.length, ...(steadied === undefined ? {} : { steadied }) };
    stroke = null;
    controls.enabled = true;
    strokeRefused = [];
    const disturbed = strokeGhost.drop();
    strokePlatforms.drop(start);
    if (how === 'release' && result !== start) {
      dragChangedLayout = true;
      heightRun = false;
      history = pushEdit(history, result);
      note = strokeNote;
      // A new loop outranks a refusal; the nudge to join the ends does not.
      if (strokeTool === 'paint' && strokeLayer === 'track') {
        const said = loopMessage(start, result);
        if (said === LOOP_MESSAGE) {
          note = said;
          player.chime();
          track('loop_closed', { joined_squares: joined, jogs_straightened: straightened, steadied: steadied ?? false });
        } else if (said === NEARLY_MESSAGE && strokeNote === null && junction?.how !== 'click') {
          // A click that finished a junction drew no line, so it is not told to join the ends.
          note = said;
          track('loop_nearly_shown', { loose_ends: deadEnds(result).length });
        }
      }
      if (strokeSceneryCount > 0) track('track_replaced_scenery', { count: strokeSceneryCount });
      // Rub out clears both layers: it counts as road only when road was all the track or road that went.
      trackStroke(strokeTool, rubbed ? (rubbed.roadOnly ? 'road' : 'track') : strokeLayer, strokeProps);
      for (let i = 0; i < (rubbed?.stations ?? 0); i += 1) track('station_removed');
      if (junction) track('two_way_junction_laid', { two_way: junction.twoWay, upgrade: junction.upgrade, room: junction.room, reason: junction.reason, how: junction.how });
      if (strokeTreeCount > 0) track('trees_replaced', { trees: strokeTreeCount, source: 'stroke', layer: strokeLayer });
      if (draft !== result) showDraft(result);
      else refreshProblems();
      return;
    }
    note = how === 'release' ? strokeNote : null;
    if (how === 'release') trackRefusal(strokeTool, strokeNote);
    else track('stroke_cancelled', { tool: strokeTool, layer: strokeLayer });
    if (draft !== start) showDraft(start);
    else {
      // A Paint stroke never changed the draft: put back whatever it took out of the solid drawing.
      if (disturbed) rebuildEditable(world, start, [disturbed]);
      refreshProblems();
    }
  };
  // Ends the station drag: the whole drag is one undo step (none when the station is back where it began);
  // a second finger or a cancelled press puts it back where it started.
  const finishStationDrag = (how: DragEnd): void => {
    if (!stationDrag) return;
    const { start, result } = stationDrag;
    stationDrag = null;
    controls.enabled = true;
    if (how === 'release' && result !== start) {
      dragChangedLayout = true;
      heightRun = false;
      history = pushEdit(history, result);
      note = null;
      track('station_moved', { method: 'drag' });
      if (draft !== result) showDraft(result);
      else refreshProblems();
      return;
    }
    if (draft !== start) showDraft(start);
    else refreshProblems();
  };
  const dropAreaPreview = (): void => {
    if (!areaPreview) return;
    world.remove(areaPreview);
    disposeTree(areaPreview);
    areaPreview = null;
  };
  // Draws the box and the squares that will go, and says what will be removed; the drawn railway is not touched.
  const showArea = (current: NonNullable<typeof areaDrag>): void => {
    dropAreaPreview();
    areaPreview = buildBulldozePreview(current.preview.rect, current.preview.marked, hillLift(draft));
    world.add(areaPreview);
    note = describeArea(current.preview);
    renderEdit(lastProblems);
  };
  // Ends the Bulldoze box: let go, everything lit goes as one undo step (none when nothing was lit); broken off by a
  // second finger, a cancelled press, Escape or leaving the editor, nothing changes.
  const finishAreaDrag = (how: DragEnd): void => {
    if (!areaDrag) return;
    const { start, preview } = areaDrag;
    areaDrag = null;
    controls.enabled = true;
    dropAreaPreview();
    if (how === 'release') {
      const out = bulldozeArea(start, preview.rect);
      if (out.layout !== start) {
        dragChangedLayout = true;
        heightRun = false;
        history = pushEdit(history, out.layout);
        note = null;
        track('area_bulldozed', { pieces: out.removed.track + out.removed.road, scenery: out.removed.trees + out.removed.buildings, stations: out.removed.stations });
        showDraft(out.layout);
        return;
      }
      note = out.note;
      trackRefusal('bulldoze', out.note);
      refreshProblems();
      return;
    }
    track('stroke_cancelled', { tool: 'bulldoze', layer });
    note = null;
    refreshProblems();
  };
  // Draws the see-through stretch at its new heights, lights the squares that cannot slope and says what changes; the draft is not touched.
  const showSlope = (current: NonNullable<typeof slopeDrag>): void => {
    strokeRefused = [...current.preview.refused];
    strokeGhost.show(current.preview, current.layer);
    note = describeSlopePreview(current.preview, slopeMode);
    refreshProblems();
  };
  // Ends the slope drag: let go, the stretch takes the heights that were shown, as one undo step (none when nothing changes); broken
  // off by a second finger, a cancelled press, Escape or leaving the editor, nothing changes.
  const finishSlopeDrag = (how: DragEnd): void => {
    if (!slopeDrag) return;
    const { start, preview, layer: slopeLayer } = slopeDrag;
    slopeDrag = null;
    strokeRefused = [];
    controls.enabled = true;
    const disturbed = strokeGhost.drop();
    if (how === 'release' && preview.result.layout !== start) {
      dragChangedLayout = true;
      heightRun = false;
      history = pushEdit(history, preview.result.layout);
      note = null;
      if (slopeLayer === 'road') track('road_sloped', { mode: slopeMode, refused_cells: preview.refused.length });
      else track('track_sloped', { mode: slopeMode, refused_cells: preview.refused.length });
      showDraft(preview.result.layout);
      return;
    }
    note = how === 'release' ? preview.result.note : null;
    if (how === 'release') trackRefusal('slope', preview.result.note);
    else track('stroke_cancelled', { tool: 'slope', layer: slopeLayer });
    // The draft never moved: put back whatever the ghost took out of the solid drawing.
    if (disturbed) rebuildEditable(world, start, [disturbed]);
    refreshProblems();
  };
  // Draws the see-through scenery the held brush would plant (or the solid ones it would take away), lights the squares it wanted
  // but could not use and says what happens; the draft is not touched.
  const showBrush = (current: NonNullable<typeof brushDrag>): void => {
    strokeRefused = [...current.preview.refused];
    sceneryGhost.show(current.preview, current.start);
    note = describeBrushPreview(current.preview, brushMode);
    refreshProblems();
  };
  // Squares the last brush stroke could not use stay lit, with their line, until the next press.
  let refusedHeld = false;
  const keepRefused = (preview: BrushPreview | null): void => {
    refusedHeld = preview !== null && preview.refused.length > 0;
    strokeRefused = preview ? [...preview.refused] : [];
  };
  const clearRefused = (): void => {
    if (!refusedHeld) return;
    refusedHeld = false;
    strokeRefused = [];
    note = null;
    if (editing) refreshProblems();
  };
  window.addEventListener('pointerdown', clearRefused, { capture: true });
  window.addEventListener('keydown', clearRefused, { capture: true });
  // Ends the brush stroke: let go, the scenery that was shown becomes real as one undo step (none when nothing changes); broken
  // off by a second finger, a cancelled press, Escape or leaving the editor, nothing changes.
  const finishBrushDrag = (how: DragEnd): void => {
    if (!brushDrag) return;
    const { start, preview } = brushDrag;
    brushDrag = null;
    strokeRefused = [];
    controls.enabled = true;
    const disturbed = sceneryGhost.drop();
    if (how === 'release' && preview.result !== start) {
      dragChangedLayout = true;
      heightRun = false;
      history = pushEdit(history, preview.result);
      note = null;
      track('scenery_brushed', { mode: brushMode, size: brushSize, planted: preview.planted.length, removed: preview.removed.length, refused_cells: preview.refused.length });
      if (preview.refused.length > 0) {
        note = describeBrushPreview(preview, brushMode);
        keepRefused(preview);
      }
      showDraft(preview.result);
      return;
    }
    note = how === 'release' ? describeBrushPreview(preview, brushMode) : null;
    keepRefused(how === 'release' ? preview : null);
    if (how === 'cancel') track('stroke_cancelled', { tool: 'scenery', layer });
    // The draft never moved: put back whatever the ghost took out of the solid drawing.
    if (disturbed) rebuildEditable(world, start, [disturbed]);
    refreshProblems();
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
    if (hillDrag || stroke || stationDrag || areaDrag || slopeDrag || brushDrag || prompting()) return;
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
    // A run of height changes is one undo step, and one event.
    if (!heightRun) track('hill_height_changed', { height: next.hill?.height ?? null });
    history = heightRun ? { ...history, present: next, future: [] } : pushEdit(history, next);
    heightRun = true;
    note = null;
    redrawHill(next);
  };
  // Station actions wait for a drag, a stroke or a question; the row's own buttons are the only callers.
  const stationFree = (): boolean => editing && !prompting() && !hillDrag && !stroke && !stationDrag && !areaDrag && !slopeDrag && !brushDrag && tool === 'station';
  // A station edit is one undo step; a refused one (a note, the same layout) changes nothing.
  const applyStationEdit = (result: StationEdit): void => {
    selectedStationId = result.selected;
    note = result.note;
    if (result.layout !== draft) {
      heightRun = false;
      history = pushEdit(history, result.layout);
      showDraft(history.present);
      return;
    }
    trackRefusal('station', result.note);
    refreshProblems();
  };
  // One set of handlers for the old panel's adapter (keys) and the building row's.
  const editHandlers: EditHandlers = {
        keyTool: (key) => !editing || keyAllowed(key),
        onToggle: () => {
          if (prompting()) return;
          if (editing) leaveEditing();
          else {
            ui.progress?.followed('build');
            enterEditing();
            showHintIfBare();
          }
        },
        onClear: () => {
          if (!editing || prompting() || hillDrag || stroke || stationDrag || areaDrag || slopeDrag || brushDrag) return;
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
          track('board_cleared', { cols: pendingSize.cols, rows: pendingSize.rows });
          showDraft(history.present);
        },
        onResize: () => {
          if (!editing || prompting() || hillDrag || stroke || stationDrag || areaDrag || slopeDrag || brushDrag) return;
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
        onRemoveStation: () => {
          if (!editing || prompting() || stroke || hillDrag || stationDrag || areaDrag || slopeDrag || brushDrag) return;
          const result = removeStation(draft, selectedStationId);
          selectedStationId = result.selected;
          note = null;
          if (result.layout !== draft) {
            track('station_removed');
            heightRun = false;
            history = pushEdit(history, result.layout);
            showDraft(history.present);
          } else refreshProblems();
        },
        onMoveStation: () => {
          if (!stationFree() || !selectedStation(draft, selectedStationId)) return;
          stationMoving = !stationMoving;
          note = stationMoving ? MOVE_HINT : null;
          refreshProblems();
        },
        onFlipStation: () => {
          if (!stationFree()) return;
          const flipped = flipStation(draft, selectedStationId);
          if (flipped.layout !== draft) track('station_flipped');
          applyStationEdit(flipped);
        },
        onPlatformLength: (delta) => {
          if (!stationFree()) return;
          const lengthened = changePlatformLength(draft, selectedStationId, delta);
          if (lengthened.layout !== draft) track('platform_length_changed', { delta });
          applyStationEdit(lengthened);
        },
        onRenameStation: (raw) => {
          if (!stationFree()) return;
          const renamed = renameStation(draft, selectedStationId, raw);
          if (renamed.layout !== draft) track('station_renamed', { name_length: raw.trim().length });
          applyStationEdit(renamed);
        },
        onSlopeMode: (mode) => {
          if (prompting() || slopeDrag || brushDrag) return;
          slopeMode = mode;
          note = null;
          if (editing) refreshProblems();
          else renderEdit('');
        },
        onBrushMode: (mode) => {
          if (prompting() || brushDrag) return;
          brushMode = mode;
          note = null;
          if (editing) refreshProblems();
          else renderEdit('');
        },
        onBrushSize: (size) => {
          if (prompting() || brushDrag) return;
          brushSize = size;
          note = null;
          if (editing) refreshProblems();
          else renderEdit('');
        },
        onCancelDrag: () => {
          if (!areaDrag && !slopeDrag && !brushDrag) return;
          finishAreaDrag('cancel');
          finishSlopeDrag('cancel');
          finishBrushDrag('cancel');
          // The press is still down: its release must not count as a tap that clears the square under it.
          dragChangedLayout = true;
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
            track('board_resized', { cols: next.board.cols, rows: next.board.rows });
          }
          showDraft(history.present);
        },
        onHistory: (action) => {
          // Ignored while a hill drag is held, as the height is: undoing under a live drag would let the
          // drag's next move lay its stale starting hill over the undone layout and drop the redo steps.
          // The Clear board question waits for its answer too.
          if (!editing || hillDrag || stroke || stationDrag || areaDrag || slopeDrag || brushDrag || prompting()) return;
          const next = action === 'undo' ? undo(history) : redo(history);
          if (next === history) return;
          history = next;
          note = null;
          if (action === 'undo') track('edit_undone');
          else track('edit_redone');
          showDraft(history.present);
        },
        onTool: (next) => {
          if (prompting() || stroke || stationDrag || areaDrag || slopeDrag || brushDrag) return;
          if (next !== tool) track('editor_tool_selected', { tool: next, previous_tool: tool });
          tool = next;
          note = null;
          if (editing) refreshProblems();
          else renderEdit('');
        },
        onLayer: (next) => {
          // A stroke is laid on the layer it began on.
          if (prompting() || stroke || stationDrag || areaDrag || slopeDrag || brushDrag) return;
          if (next !== layer) track('editor_layer_switched', { layer: next });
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
  };
  const editUi = ui.edit ? attachEditControls(ui.edit, editHandlers) : null;
  const buildUi = ui.edit ? attachBuildControls(ui.edit.build, { ...editHandlers, onWholeTable: showTable, onMoveView: moveView }) : null;
  renderEdit('');
  const detachEditTap = attachTap(canvas, (clientX, clientY) => {
    if (!editing || prompting()) return;
    // A press that grabbed the hill and really moved it is a drag, not a tool use; one that moved nothing is a tap.
    if (dragChangedLayout) {
      dragChangedLayout = false;
      return;
    }
    const ndc = pointerToNdc(clientX, clientY, canvas.getBoundingClientRect());
    const cell = pickCell(camera, ndc, draft, world.position);
    if (tool === 'station') {
      // The raycast hit on a drawn station wins over the grass square under the finger, and a null square must not end the tap when it hit.
      const pickedId = pickStation(camera, ndc, world);
      if (stationMoving) {
        // Move is armed: a tap on a straight carries the picked station there; another station is picked instead.
        const moved = moveTap(draft, cell, selectedStationId, { pickedId });
        if (moved.layout !== draft) track('station_moved', { method: 'tap' });
        stationMoving = moved.moving;
        applyStationEdit(moved);
      } else {
        const reserved = [...reservedStationIds, ...(ui.edit?.reservedIds?.() ?? [])];
        const tapped = buildStationTap(draft, cell, selectedStationId, { pickedId, reserved });
        if (stationsOf(tapped.layout).length > stationsOf(draft).length) {
          track('station_placed');
          const trees = draft.scenery.length - tapped.layout.scenery.length;
          if (trees > 0) track('trees_replaced', { trees, source: 'tap', layer: 'track' });
        }
        applyStationEdit(tapped);
      }
      return;
    }
    if (!cell || !tapActs(tool)) return;
    const result = applyToolThroughTrees(draft, tool, cell, layout, layer);
    note = tapNote(tool, note, result);
    if (result.layout === draft) trackRefusal(tool, result.note);
    if (result.layout !== draft) {
      track('tile_tool_applied', { tool, layer });
      if (result.trees > 0) track('trees_replaced', { trees: result.trees, source: 'tap', layer });
      heightRun = false;
      history = pushEdit(history, result.layout);
      showDraft(history.present);
    } else refreshProblems();
  }, undefined, (event) => {
    dragChangedLayout = false;
    return isPrimaryPress(event);
  });
  // With a mouse or pen, the square under the pointer shows what the chosen tool will do there before the click: a green box
  // where it acts, red where it is refused (with the reason in a tag), a faint outline
  // where there is nothing to do, and a see-through version of what will be built. A finger has no hover, and any drag, any
  // question and a pointer off the table hide it. `previewHover` runs only when the square, tool, layer, mode or draft changes.
  const editHoverTag = document.createElement('p');
  editHoverTag.id = 'edit-hover-tag';
  editHoverTag.hidden = true;
  editHoverTag.setAttribute('aria-hidden', 'true');
  document.body.append(editHoverTag);
  const dropEditHover = (): void => {
    if (editHoverGroup) {
      world.remove(editHoverGroup);
      disposeTree(editHoverGroup);
      editHoverGroup = null;
    }
    editHoverKey = '';
    editHoverDraft = null;
    editHoverNote = false;
    editHoverTag.hidden = true;
  };
  const showEditHover = (): void => {
    editHoverFrame = 0;
    const at = editHoverPointer;
    const held = hillDrag || stroke || stationDrag || areaDrag || slopeDrag || brushDrag;
    if (!at || !editing || prompting() || held || tool === 'station') {
      dropEditHover();
      return;
    }
    const cell = pickCell(camera, pointerToNdc(at.x, at.y, canvas.getBoundingClientRect()), draft, world.position);
    if (!cell) {
      dropEditHover();
      return;
    }
    const key = `${cell.col},${cell.row}|${tool}|${layer}|${slopeMode}|${brushMode}|${brushSize}`;
    if (key !== editHoverKey || draft !== editHoverDraft) {
      dropEditHover();
      editHoverKey = key;
      editHoverDraft = draft;
      const preview = previewHover(draft, tool, cell, layer, layout, { slopeMode, brushMode, brushSize });
      if (!preview) return;
      editHoverGroup = buildHoverPreview(preview, draft);
      world.add(editHoverGroup);
      editHoverNote = preview.note !== null;
      if (preview.note !== null) editHoverTag.textContent = shortMessage(preview.note);
      track('edit_hover_previewed', { tool, mark: preview.mark }, { oncePerMs: 300_000, onceKey: tool });
    }
    editHoverTag.hidden = !editHoverNote;
    if (editHoverNote) {
      const place = placeTag(at.x, at.y, editHoverTag.offsetWidth, editHoverTag.offsetHeight, window.innerWidth, window.innerHeight);
      editHoverTag.style.transform = `translate(${place.left}px, ${place.top}px)`;
      // The station name's frame may have run first, before this reason was known.
      stationTag.hidden = true;
    }
  };
  const hideEditHover = (): void => {
    editHoverPointer = null;
    dropEditHover();
  };
  const onEditHoverMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' || event.buttons !== 0) {
      hideEditHover();
      return;
    }
    editHoverPointer = { x: event.clientX, y: event.clientY };
    if (editing) scheduleEditHover();
  };
  canvas.addEventListener('pointermove', onEditHoverMove);
  canvas.addEventListener('pointerleave', hideEditHover);
  canvas.addEventListener('pointerdown', hideEditHover);
  canvas.addEventListener('wheel', hideEditHover, { passive: true });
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
    if (current.tool === 'erase') {
      const outcome = rubOut(current.start, cells);
      stroke = { ...current, cells, result: outcome.layout, note: outcome.note, trees: 0, rubbed: { stations: outcome.stations, roadOnly: outcome.roadOnly } };
      note = null;
      strokeRefused = [];
      if (outcome.layout !== draft) showDraft(outcome.layout);
      else refreshProblems();
      return;
    }
    // Paint: the table underneath stays as the stroke found it and the pieces it will lay are drawn see-through.
    // The raw squares stay in `stroke.cells`: the tidied line is only ever drawn and committed.
    const preview = previewKindStroke(current.start, cells, current.layer, layout);
    stroke = { ...current, cells, result: preview.result.layout, note: preview.result.note, trees: preview.treesReplaced, scenery: preview.replacedScenery, straightened: preview.straightened, joined: preview.joined, junction: preview.result.junction };
    strokeRefused = [...preview.refused];
    strokeGhost.show(preview, current.layer);
    strokePlatforms.show(current.start, preview.result.layout);
    note = describeStrokePreview(preview);
    refreshProblems();
  };
  const detachStrokeDrag = attachDrag(canvas, {
    grab(event) {
      if (!editing || prompting() || hillDrag || areaDrag || slopeDrag || brushDrag || (tool !== 'paint' && tool !== 'erase') || !isPrimaryPress(event)) return false;
      // Shift, Control or Command with the left button turns the view, as without a stroke tool.
      if (event.shiftKey || event.metaKey || event.ctrlKey) return false;
      const point = strokePoint(event);
      const cell = point ? strokeCellAt(point, undefined, draft.board) : null;
      if (!cell) return false;
      controls.enabled = false;
      let current: NonNullable<typeof stroke> = { start: draft, cells: [cell], tool, layer, result: draft, note: null, trees: 0 };
      if (point && tool === 'paint' && layer === 'track') {
        const standing = new Set(draft.pieces.map((p) => cellKey(p.col, p.row)));
        current = { ...current, points: [{ x: point.x, z: point.z }], held: (c) => standing.has(cellKey(c.col, c.row)), steadied: false };
      }
      stroke = current;
      applyStroke(current, current.cells);
      return true;
    },
    move(event) {
      if (!editing || !stroke) return;
      const point = strokePoint(event);
      if (stroke.points && stroke.held) {
        const last = stroke.points[stroke.points.length - 1] as Point2;
        if (!point || !cellAt(point, draft.board) || Math.hypot(point.x - last.x, point.z - last.z) < 0.05) return;
        stroke.points.push({ x: point.x, z: point.z });
        const read = handCells(stroke.points, draft.board, stroke.held);
        stroke.steadied = read.steadied;
        const changed = read.cells.length !== stroke.cells.length || read.cells.some((c, i) => c.col !== stroke?.cells[i]?.col || c.row !== stroke?.cells[i]?.row);
        if (changed) applyStroke(stroke, read.cells);
        return;
      }
      const cell = point ? strokeCellAt(point, stroke.cells[stroke.cells.length - 1], draft.board) : null;
      if (!cell) return;
      const cells = extendStroke(stroke.cells, cell, stroke.tool === 'erase');
      if (cells !== stroke.cells) applyStroke(stroke, cells);
    },
    end: (how) => finishStroke(how),
  });
  // With Bulldoze chosen, a one-finger or left-button press on the table draws a box; the squares that will go light up
  // and letting go clears them as one undo step. Registered after the stroke's, so Paint and Erase are the stroke's; a
  // press on the mound is still the hill's. A press off the table, a second finger, a right or Shift press move the view.
  const detachAreaDrag = attachDrag(canvas, {
    grab(event) {
      if (!editing || prompting() || hillDrag || stroke || stationDrag || areaDrag || slopeDrag || brushDrag || tool !== 'bulldoze' || !isPrimaryPress(event)) return false;
      if (event.shiftKey || event.metaKey || event.ctrlKey) return false;
      const from = pickCell(camera, pointerToNdc(event.clientX, event.clientY, canvas.getBoundingClientRect()), draft, world.position);
      if (!from) return false;
      controls.enabled = false;
      const current = { start: draft, from, to: from, preview: previewArea(draft, areaRect(from, from, draft.board)) };
      areaDrag = current;
      showArea(current);
      return true;
    },
    move(event) {
      if (!editing || !areaDrag) return;
      const point = strokePoint(event);
      const to = point ? clampedCellAt(point, draft.board) : null;
      if (!to || (to.col === areaDrag.to.col && to.row === areaDrag.to.row)) return;
      const current = { ...areaDrag, to, preview: previewArea(areaDrag.start, areaRect(areaDrag.from, to, draft.board)) };
      areaDrag = current;
      showArea(current);
    },
    end: (how) => finishAreaDrag(how),
  });
  // With the Station tool and a station picked, a press on that station (its drawn parts, platform square or track) carries it:
  // each new square works the move out again from the layout the press began on, and letting go records it once. A press
  // anywhere else is an ordinary press (a tap picks, a drag turns the view). Registered last, so the hill's and the stroke's grabs come first.
  // With Slope chosen, a one-finger or left-button press on the table starts a stretch along a straight; it follows the pointer and
  // shows see-through at the heights it will take, and letting go builds exactly that as one undo step. Registered after the box's,
  // so Paint, Erase and Bulldoze are theirs; a press on the mound is still the hill's. A press off the table, a second finger, a
  // right or Shift press move the view.
  const detachSlopeDrag = attachDrag(canvas, {
    grab(event) {
      if (!editing || prompting() || hillDrag || stroke || stationDrag || areaDrag || slopeDrag || brushDrag || tool !== 'slope' || !isPrimaryPress(event)) return false;
      if (event.shiftKey || event.metaKey || event.ctrlKey) return false;
      const from = pickCell(camera, pointerToNdc(event.clientX, event.clientY, canvas.getBoundingClientRect()), draft, world.position);
      if (!from) return false;
      controls.enabled = false;
      // The layer is read when the press lands and held for the whole drag.
      const current = { start: draft, from, to: from, layer, preview: previewSlope(draft, from, from, slopeMode, layer) };
      slopeDrag = current;
      showSlope(current);
      return true;
    },
    move(event) {
      if (!editing || !slopeDrag) return;
      const point = strokePoint(event);
      const to = point ? clampedCellAt(point, draft.board) : null;
      if (!to || (to.col === slopeDrag.to.col && to.row === slopeDrag.to.row)) return;
      const current = { ...slopeDrag, to, preview: previewSlope(slopeDrag.start, slopeDrag.from, to, slopeMode, slopeDrag.layer) };
      slopeDrag = current;
      showSlope(current);
    },
    end: (how) => finishSlopeDrag(how),
  });
  // With the Scenery brush chosen, a one-finger or left-button press on the table starts a stroke: the brush's squares follow the
  // pointer (gaps in a quick swipe filled), the scenery it would plant shows see-through and letting go makes exactly that
  // solid as one undo step. Registered after the slope's, so the other drags are theirs; the hill's grab still comes first. A
  // press off the table, a second finger, a right or Shift press move the view.
  const detachBrushDrag = attachDrag(canvas, {
    grab(event) {
      if (!editing || prompting() || hillDrag || stroke || stationDrag || areaDrag || slopeDrag || brushDrag || tool !== 'scenery' || !isPrimaryPress(event)) return false;
      if (event.shiftKey || event.metaKey || event.ctrlKey) return false;
      const cell = pickCell(camera, pointerToNdc(event.clientX, event.clientY, canvas.getBoundingClientRect()), draft, world.position);
      if (!cell) return false;
      controls.enabled = false;
      const centres = [cell];
      const current = { start: draft, centres, preview: previewBrush(draft, centres, brushMode, brushSize) };
      brushDrag = current;
      showBrush(current);
      return true;
    },
    move(event) {
      if (!editing || !brushDrag) return;
      const point = strokePoint(event);
      const cell = point ? clampedCellAt(point, draft.board) : null;
      if (!cell) return;
      const centres = extendBrush(brushDrag.centres, cell);
      if (centres.length === brushDrag.centres.length) return;
      const current = { start: brushDrag.start, centres, preview: previewBrush(brushDrag.start, centres, brushMode, brushSize) };
      brushDrag = current;
      showBrush(current);
    },
    end: (how) => finishBrushDrag(how),
  });
  const detachStationDrag = attachDrag(canvas, {
    grab(event) {
      if (!editing || prompting() || hillDrag || stroke || areaDrag || slopeDrag || brushDrag || tool !== 'station' || !isPrimaryPress(event)) return false;
      if (event.shiftKey || event.metaKey || event.ctrlKey) return false;
      const id = selectedStationId;
      if (id === null || !selectedStation(draft, id)) return false;
      const ndc = pointerToNdc(event.clientX, event.clientY, canvas.getBoundingClientRect());
      const cell = pickCell(camera, ndc, draft, world.position);
      if (pickStation(camera, ndc, world) !== id && (!cell || stationAt(draft, cell)?.id !== id)) return false;
      controls.enabled = false;
      stationMoving = false;
      stationDrag = { start: draft, id, anchor: stationAnchor(draft, id, cell), result: draft };
      return true;
    },
    move(event) {
      if (!editing || !stationDrag) return;
      const cell = pickCell(camera, pointerToNdc(event.clientX, event.clientY, canvas.getBoundingClientRect()), draft, world.position);
      if (!cell) return;
      // Always from the layout the press began on, so crossing a short stretch never shortens the platform for good.
      const out = moveStation(stationDrag.start, stationDrag.id, cell, stationDrag.anchor);
      // A square that cannot take the station leaves the preview at the last straight it could stand on.
      if (out.note !== null || out.layout === stationDrag.result) return;
      stationDrag = { ...stationDrag, result: out.layout };
      showDraft(out.layout);
    },
    end: (how) => finishStationDrag(how),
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
    sampleFrame(dt);
    // Last frame drew the camera inside the room; work from the offset the person chose.
    camera.position.copy(controls.target).add(wanted);
    // Weight follows the same kind-order rule the drawing uses.
    const kinds = kindsNow();
    // The slope under the engine comes from the route; a stop short of a buffer stop is planned with the weakest brakes ahead.
    const frame = frameConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount, kinds }, route, distance, throttle.direction);
    let config = frame.config;
    // The train is asking a crossing to close this frame.
    let crossingClosing = false;
    let crossingsRun = 0;
    if (!route || !locomotive || editing) throttle = stepThrottle(throttle, dt, config);
    if (route && locomotive && !editing) {
      const reach = trainSpanNow();
      const speedBefore = throttle.speed;
      const selfDriving = selfDrive.on;
      // The throttle eases the train to a halt short of a buffer stop; the route never wraps, works out the way
      // ahead (and behind) from the turnouts' settings, and the step is what the engine really moved
      // (less than asked only if its safety clamp at the end of the rails engaged).
      const behind = distance - reach.rear;
      const ahead = reach.front - distance;
      const paced = paceNow(route, frame, behind, ahead);
      config = paced.config;
      const ran = stepTrain({ throttle, route, distance, dt, config, settings, behind, ahead, approachBraking: paced.approachBraking });
      throttle = ran.throttle;
      distance = ran.distance;
      const step = ran.moved;
      travelled += Math.abs(step);
      const self = stepSelfDrive(selfDrive, { dt, throttle });
      selfDrive = self.state;
      for (const action of self.actions) throttle = applyAction(throttle, action);
      stepTheCheer(dt);
      // Only the player's own stop counts, never a rest the train makes while driving itself.
      const rested = playerCameToRest(speedBefore, throttle.speed, selfDriving);
      const beside = rested ? besideNow(stops.map((s) => s.station.id)) : [];
      stepTheAsk(dt, step);
      watchRide(step, rested, beside);
      // The hill turns see-through while any of the train is inside it.
      const hill = bore ? world.getObjectByName('hill') : undefined;
      if (bore && hill) {
        const hidden = vehicleCentres(distance, LOCOMOTIVE_LENGTH, wagonCount, slack.extraGaps, sizes()).some((d) => {
          const { point } = route.poseAt(d);
          return insideBore(bore, point.x, 0.1, point.z);
        });
        setHillSeeThrough(hill, hidden);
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
      const extent = trainExtent(distance, LOCOMOTIVE_LENGTH, wagonCount, coachTrain ? COACH_LENGTH : WAGON_LENGTH, COUPLING_GAP, slack.extraGaps);
      const heading = throttle.direction === 'forward' ? 1 : -1;
      crossingsRun = crossingSpeed(throttle.speed, throttle.notch, config, delivering(asked) && hurries());
      for (const crossing of crossings) {
        const wanted = spansOnRoute(route, [crossing.info.trackPieceId]).some((sp) => barriersWanted(sp, extent, heading));
        crossingClosing ||= wanted;
        crossing.state = hurryCrossing(crossing.state, wanted, dt, crossingsRun);
        placeCrossing(crossing.group, crossing.state);
      }
      const pose = route.poseAt(distance);
      const echoLevel = tunnelEcho(bore, pose.point.x, pose.point.z);
      if (echoStarted(lastEchoLevel, echoLevel) && player.running && !player.muted) {
        track('tunnel_echo_heard', {}, { oncePerMs: 60_000 });
      }
      lastEchoLevel = echoLevel;
      player.setEcho(echoLevel);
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
      // Freshly dressed, the vehicles are drawn a little back and roll up to the engine.
      let drawnGaps = slack.extraGaps;
      if (coupling !== null) {
        coupling += dt;
        const gap = coupleGap(coupling, trainSpanNow().rear - (route.segments[0]?.start ?? 0));
        drawnGaps = drawnGaps.map((extra, k) => (k === 0 ? extra + gap : extra));
        if (coupling >= COUPLE_SECONDS) {
          coupling = null;
          player.couple();
        }
      }
      placeWagons(consist(), wagonPoses(route, locoRearDistance, wagonCount, drawnGaps, sizes()), RAIL_TOP);
      consist().children.forEach((car, k) => spinWheels(car, wagonWheelAngles[k] ?? 0));
      setTrainLamps(locomotive, consist(), throttle.direction);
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
      traffic = hurryTraffic(traffic, dt, stops, roadPath.length, crossingsRun, crossingClosing);
      // Each stream has its own stop lines; car ids never overlap, so one state serves both.
      const forwardSound = stepCarSounds(carSound, { dt, cars: traffic.forward, stops: stops.forward });
      const reverseSound = stepCarSounds(forwardSound.state, { dt, cars: traffic.reverse, stops: stops.reverse });
      carSound = reverseSound.state;
      carCues = [...forwardSound.cues, ...reverseSound.cues];
      placeCars(carsGroup, trafficPoses(roadPath, traffic), ROAD_TOP, decks);
    }
    if (ui.ideas?.frame(dt, { driving: !editing, train: trainOnScreen })) player.chime();
    people.place(timer.getElapsed());
    waiting.place(timer.getElapsed());
    town?.place(timer.getElapsed());
    if (looseEnds) setGlow(looseEnds, glowOpacity(timer.getElapsed()));
    paintDriveBar();
    const keyStep = anyCameraKeyHeld(heldKeys) ? cameraKeyStep(heldKeys, dt) : emptyStep();
    const viewStep = addSteps(keyStep, touchpadPending);
    touchpadPending = emptyStep();
    if (viewStep.zoom !== 1) closing = false;
    if (!isEmptyStep(viewStep)) {
      rideHold.take();
      houseView = null;
    }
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
    if (following && route && locomotive) {
      const engine = engineWorldPoint(locomotive.position, world.position);
      const before = controls.target.clone();
      const engineNow = new Vector3(engine.x, engine.y, engine.z);
      const after = rideTarget(before, previousEngine ?? engineNow, engineNow, dt);
      previousEngine = engineNow;
      controls.target.set(after.x, after.y, after.z);
      const cam = carryCamera(camera.position, before, after);
      camera.position.set(cam.x, cam.y, cam.z);
      followedTarget = controls.target.clone();
      if (closing) {
        const goal = Math.max(controls.minDistance, OPENING_DISTANCE);
        const near = approachOffset(camera.position.clone().sub(controls.target), goal, dt);
        camera.position.set(controls.target.x + near.offset.x, controls.target.y + near.offset.y, controls.target.z + near.offset.z);
        closing = !near.done;
      }
    }
    if (!editing) frameRide(dt);
    if (houseView) easeView(houseView, dt);
    daylight = stepDaylight(daylight, dt);
    // A slow computer steps down to a plainer look; its lights are set again.
    if (look.watch(dt, document.visibilityState === 'visible')) shownBlend = Number.NaN;
    if (daylight.blend !== shownBlend) {
      shownBlend = daylight.blend;
      applyDaylight(scene, world, daylight.blend, glow, skyPanes, roomSurfaces, look.lights);
      smokeBrightness = unlitBrightness(daylight.blend);
    }
    // The firebox is the one glow part written every frame, after the fade so the fade never overwrites it.
    if (locomotive) flickerFirebox(locomotive, timer.getElapsed(), daylight.blend);
    if (person && person instanceof Group) animatePerson(person, timer.getElapsed());
    if (shownTimeOfDay(daylight) !== paintedTimeOfDay) paintTimeOfDay();
    if (glide) {
      glide.elapsed += dt;
      const t = ease(glide.elapsed / glide.seconds);
      const toTarget = { x: 0, y: 0, z: 0 };
      const home = clampInsideRoom(toTarget, startOffset(framed), bounds, MAX_POLAR_ANGLE, CAMERA_MARGIN);
      const offset = blendOffset(glide.fromOffset, home, t);
      controls.target.set(
        glide.fromTarget.x + (toTarget.x - glide.fromTarget.x) * t,
        glide.fromTarget.y + (toTarget.y - glide.fromTarget.y) * t,
        glide.fromTarget.z + (toTarget.z - glide.fromTarget.z) * t,
      );
      camera.position.set(controls.target.x + offset.x, controls.target.y + offset.y, controls.target.z + offset.z);
      if (t >= 1) {
        // The wanted offset is the plain start view; the room slides the drawn camera onto the same spot.
        const start = startOffset(framed);
        glide = null;
        camera.position.set(controls.target.x + start.x, controls.target.y + start.y, controls.target.z + start.z);
      }
    }
    // The controls clamp the polar angle to this limit, but before they apply
    // the frame's zoom, so the limit set here is for last frame's distance.
    // Far out it is the plain limit.
    // After following lets go the radius shrinks back to the pan limit as the
    // target comes inside it, so the controls never snap the target inward.
    if (!following) {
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
      const inside = clampViewTarget(controls.target, false, size.width / 2, size.depth / 2, bounds, CAMERA_MARGIN);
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
    // The camera's final place for the frame is known; where a sound's source sits
    // relative to it decides the stereo pan and loudness.
    camera.updateMatrixWorld();
    if (!editing) fadeStations();
    placeBubbles();
    if (editing && editHoverPointer && !camera.matrixWorld.equals(editHoverView)) {
      editHoverView.copy(camera.matrixWorld);
      scheduleEditHover();
    }
    // The glass mirrors the lit lamps, placed from the camera the frame is drawn from.
    if (windowGlass) {
      placeReflections(
        windowGlass,
        camera.position,
        [...lampHeads.map(stationReflector), ...(locomotive && locomotive.visible ? engineLampOf(locomotive) : [])],
        reflectionStrength(daylight.blend),
      );
    }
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
    markTheStop();
    stepSpots();
    if (look.ready) takeSize();
    look.render(size, daylight.blend);
    // After the picture: a bigger table starts a fresh app.
    stepThePrizes(dt);
  });

  const restoreLastRide = (): void => {
    if (!editing || prompting() || hillDrag || stroke || stationDrag || areaDrag || slopeDrag || brushDrag) return;
    const ride = ui.edit?.lastRide?.();
    if (!ride) return;
    heightRun = false;
    history = pushEdit(history, ride);
    note = null;
    track('last_ride_restored');
    showDraft(history.present);
  };
  const onLastRideClick = (event: MouseEvent): void => {
    // A mouse click leaves the button focused, and a focused button swallows Space, the stop key.
    if (event.detail > 0) lastRideButton?.blur();
    restoreLastRide();
  };
  lastRideButton?.addEventListener('click', onLastRideClick);

  const openDraft = ui.edit?.openDraft;
  if (openDraft) {
    enterEditing();
    history = createHistory(openDraft);
    reported = openDraft;
    showDraft(openDraft);
    rebuiltWhole = true;
    if (ui.edit?.restoreOnOpen) restoreLastRide();
    showHintIfBare();
  } else if (ui.edit?.openBuilding) {
    enterEditing();
    if (ui.edit.restoreOnOpen) restoreLastRide();
    showHintIfBare();
  }

  // On the table from the start: the wish, the crates and the flag, both in view.
  if (!editing) {
    startAsk();
    frameRide(null);
    controls.update();
    takeWanted();
    keepInsideRoom();
    if (ui.grownFrom) showGrowth(ui.grownFrom);
  }

  // A prize's bigger table: the drawing and every Undo step grow, and the page starts again on them.
  let growing = false;
  const stepThePrizes = (dt: number): void => {
    if (!ui.prizes) return;
    const standing = !editing && !cheer && !growing && throttle.speed === 0 && throttle.notch === 0 && !selfDrive.on;
    // A bigger table starts the game again, so it waits for a ride under way to be delivered.
    const underWay = offerStarted && delivering(asked);
    // A banner goes when the train sets off or building opens.
    if (editing) ui.prizes.left?.('build');
    else if (throttle.speed !== 0 || throttle.notch !== 0 || selfDrive.on) ui.prizes.left?.('go');
    ui.prizes.frame(standing, underWay, dt);
    paintPrizes();
    const step = ui.prizes.tableStep();
    if (!standing || underWay || !ui.edit?.onGrown || grownLayout(draft, step) === draft) return;
    growing = true;
    // Not from inside the frame: the fresh app replaces this one.
    const from = draft.board;
    queueMicrotask(() => {
      history = growHistory(resumeHistory(draft, history), step);
      draft = history.present;
      ui.onDrawing?.(draft);
      ui.edit?.onGrown?.(draft, history, from);
    });
  };

  // Standing where the rails end, with no room left the way it faces.
  const atEndOfTrack = (): boolean => {
    if (!route || throttle.speed !== 0) return false;
    const reach = trainSpanNow();
    return roomToBuffer(route, distance, distance - reach.rear, reach.front - distance, throttle.direction === 'forward' ? 1 : -1) <= 1e-3;
  };

  // The test read-out, for `pnpm play`. Guarded by the mode so a normal build drops all of it.
  if (import.meta.env.MODE === 'play') {
    ui.inspect?.(() => {
      const shown = editing ? draft : layout;
      return playSnapshot({
        rung: look.rung,
        editing,
        tool,
        layer,
        layout: shown,
        camera,
        worldOffset: world.position,
        rect: canvas.getBoundingClientRect(),
        coveredAt: (x, y) => document.elementFromPoint(x, y) !== canvas,
        train: { placed: route !== null && locomotive !== null, distance, speed: throttle.speed, direction: throttle.direction, travelled, atEnd: atEndOfTrack(), kind: coachTrain ? 'passenger' : 'freight', vehicles: wagonCount },
        bubbles: bubblesShown,
        ask: asked && asking ? { kind: asked.plan.type === 'wish' ? asked.plan.kind : 'build', phase: asked.phase, line: asking.line, stopNow: asking.stopNow } : null,
        wish: asked?.plan.type === 'wish' && asking ? { kind: asked.plan.kind, from: asked.plan.fromId, to: asked.plan.toId, load: asked.plan.load, aboard: asked.aboard, phase: asked.phase, text: asking.line } : null,
        flag,
        stationGroup: world.getObjectByName('stations') ?? null,
        hill: world.getObjectByName('hill') ?? null,
        fadedStations,
        visitor: {
          due: ui.visitor?.due() ?? null,
          to: asked?.plan.type === 'wish' && asked.plan.visitor ? asked.plan.toId : null,
          riding: (rider?.userData.visitor as string | undefined) ?? null,
          standing: (standing?.userData.visitor as string | undefined) ?? null,
          card: ui.wish?.textContent ?? '',
        },
        engine: locomotive,
        consist: consist(),
        stars: ui.progress?.stars() ?? 0,
        stickers: ui.ideas?.stickers() ?? [],
        towns: townPlans,
        cheer: cheer ? cheerPhase(cheer) : null,
        stop: marked
          ? {
              nose: noseAt(distance, LOCOMOTIVE_LENGTH),
              start: marked.start,
              end: marked.end,
              dashes: marked.dashes.length,
              gold: marked.dashes.filter((dash) => dash.gold).length,
              goldTiles: stopMarks.group.children.filter((_, i) => marked?.dashes[i]?.gold === true),
            }
          : null,
      });
    });
  }

  return (forGood = false) => {
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', resize);
    window.removeEventListener('resize', onBuildResize);
    window.removeEventListener('resize', onRideResize);
    canvas.removeEventListener('wheel', takeWanted);
    canvas.removeEventListener('pointerdown', onViewPress);
    canvas.removeEventListener('pointermove', onViewDrag);
    canvas.removeEventListener('wheel', onViewWheel);
    asked = null;
    endCheer();
    if (ui.stopTag) ui.stopTag.hidden = true;
    // The button outlives this app: the next one starts unlit.
    if (goStop) delete goStop.dataset.lit;
    dressAsk();
    const hill = world.getObjectByName('hill');
    if (hill) setHillSeeThrough(hill, false);
    solidStations();
    window.removeEventListener('keydown', onCameraKeyDown);
    window.removeEventListener('keyup', onCameraKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('wheel', onWheel, { capture: true });
    window.removeEventListener('pointerdown', clearRefused, { capture: true });
    window.removeEventListener('keydown', clearRefused, { capture: true });
    window.removeEventListener('keydown', onControlKey);
    window.removeEventListener('keyup', onControlKey);
    window.removeEventListener('blur', onControlBlur);
    canvas.removeEventListener('gesturestart', onGestureStart);
    canvas.removeEventListener('gesturechange', onGestureChange);
    canvas.removeEventListener('gestureend', onGestureEnd);
    canvas.removeEventListener('pointerdown', onTouchDown);
    canvas.removeEventListener('pointermove', onEditHoverMove);
    canvas.removeEventListener('pointerleave', hideEditHover);
    canvas.removeEventListener('pointerdown', hideEditHover);
    canvas.removeEventListener('wheel', hideEditHover);
    if (editHoverFrame !== 0) cancelAnimationFrame(editHoverFrame);
    dropEditHover();
    editHoverTag.remove();
    canvas.removeEventListener('pointermove', onHoverMove);
    canvas.removeEventListener('pointerleave', hideStationTag);
    canvas.removeEventListener('pointerdown', hideStationTag);
    canvas.removeEventListener('wheel', hideStationTag);
    if (hoverFrame !== 0) cancelAnimationFrame(hoverFrame);
    stationTag.remove();
    bubbles.dispose();
    bubbleLayer.remove();
    canvas.removeEventListener('pointermove', onTouchMove);
    canvas.removeEventListener('pointerup', onTouchUp);
    canvas.removeEventListener('pointercancel', onTouchUp);
    detachTap();
    detachEditTap();
    detachHillDrag();
    detachStrokeDrag();
    detachAreaDrag();
    detachSlopeDrag();
    detachBrushDrag();
    strokeGhost.drop();
    sceneryGhost.drop();
    detachStationDrag();
    editUi?.dispose();
    buildUi?.dispose();
    canvas.removeEventListener('pointerdown', hideHint);
    closeBuildingView();
    lastRideButton?.removeEventListener('click', onLastRideClick);
    if (lastRideButton) lastRideButton.hidden = true;
    controls.removeEventListener('start', cancelGlide);
    controls.removeEventListener('start', noteGestureStart);
    controls.removeEventListener('end', noteGestureEnd);
    canvas.removeEventListener('dblclick', onDoubleClick);
    ui.resetView?.removeEventListener('click', onResetClick);
    ui.timeOfDay?.removeEventListener('click', onTimeOfDayClick);
    ui.followTrain?.removeEventListener('click', onFollowClick);
    window.removeEventListener('keydown', onViewKeyDown);
    throttleUi.dispose();
    cards?.dispose();
    soundUi.dispose();
    applyHold({ type: 'release-all' });
    applyHold({ type: 'tick' });
    player.dispose();
    timer.dispose();
    controls.dispose();
    // Done editing starts a fresh app on this same canvas and its one WebGL context, so
    // everything this scene put on the graphics card is freed here, or each edit would keep it. The renderer, its
    // shaders, the room's light and the stuffs stay for that next app; `forGood` frees them too.
    disposeTree(scene);
    look.dispose();
    if (forGood) {
      freeStuff();
      dropRoomLight(renderer);
      renderer.dispose();
      renderers.delete(canvas);
    }
  };
}
