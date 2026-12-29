/** Board-space dimensions shared by the track logic and the renderer. */

/** Side of one grid square, in board units. */
export const CELL_SIZE = 1;
/** Radius of a quarter-turn curve's centreline: it joins two edge midpoints of one cell. */
export const CURVE_RADIUS = CELL_SIZE / 2;
/** Straight segments used to approximate one curve's centreline and rails. */
export const CURVE_SEGMENTS = 16;
/** Distance between the two rails. */
export const TRACK_GAUGE = 0.2;
/** Target distance between neighbouring sleepers along the centreline. */
export const SLEEPER_SPACING = 0.1;
/** Length of one sleeper, measured across the track. */
export const SLEEPER_LENGTH = 0.34;
/**
 * Distance from the track centreline to a platform's near edge. A train body
 * stays inside ±0.25 of the centreline, so it passes the platform clear.
 */
export const PLATFORM_EDGE_OFFSET = 0.3;

/** Width of the road's surface, measured across it. */
export const ROAD_WIDTH = 0.5;
/** Width of the painted line along the road's centre. */
export const ROAD_LINE_WIDTH = 0.03;
/** Width of the kerb strip outside each edge of a road that has sidewalks. */
export const SIDEWALK_WIDTH = 0.1;
/** How far inside its square's edge a garden fence runs. */
export const FENCE_INSET = 0.03;
/** How far short of each corner of its edge a garden fence stops. */
export const FENCE_END_MARGIN = 0.05;
/** The gap between two fence posts, before it is stretched to fit the edge evenly. */
export const FENCE_POST_SPACING = 0.12;
/** How tall a garden fence's posts stand. */
export const FENCE_HEIGHT = 0.06;
/** How far a lamp post stands from the road's centreline: the middle of a pavement strip. */
export const LAMP_ACROSS = ROAD_WIDTH / 2 + SIDEWALK_WIDTH / 2;
/** Fraction of a cell, on each axis, within which a tree's trunk may wander from the cell centre. */
export const TREE_SCATTER = 0.6;
/** The current version of the stored `Layout` shape. */
export const LAYOUT_VERSION = 1;
/** The lowest a hill may be: keeps the top of each tunnel mouth (0.7 × height) above `ARCH_TOP`. */
export const MIN_HILL_HEIGHT = 0.8;
/** The tallest a hill may be. */
export const MAX_HILL_HEIGHT = 2;
/** The narrowest a hill may be across its tunnel, in cells: narrower and the mound's outline at a tunnel mouth dips into the arch at MIN_HILL_HEIGHT. */
export const MIN_HILL_WIDTH_CELLS = 3;
/** How high a hill stands at its two tunnel ends, as a fraction of its peak. */
export const HILL_END_FACTOR = 0.7;
/** How far above a hill's peak the camera is always held. */
export const HILL_CAMERA_MARGIN = 0.15;
/** Width of a tunnel mouth's opening, across the track. */
export const ARCH_WIDTH = 0.5;
/** Height of a tunnel mouth's straight sides, below its semicircular top. */
export const ARCH_WALL = 0.28;
/** Height of the top of a tunnel mouth above the grass. */
export const ARCH_TOP = ARCH_WALL + ARCH_WIDTH / 2;

/**
 * How far ahead of the train's leading end the level-crossing barriers are asked for, in cells.
 * The lamps lead by 1 s and the arms take 2 s, so at the 2 cells/s top speed the engine covers
 * 6 cells first; the last cell is margin for the road's half width and a coarse frame.
 */
export const CROSSING_APPROACH = 7;
/** How far behind the train's trailing end the barriers stay down before they may lift, in cells. */
export const CROSSING_CLEARANCE = 0.5;
/** Distance from the track centreline to a barrier, measured along the road: clears the ballast and sleeper ends. */
export const BARRIER_SETBACK = 0.45;

/** Distance from a level crossing's centre to a car's stop line, along the road: a hand's width short of the barrier. */
export const STOP_LINE_SETBACK = BARRIER_SETBACK + 0.15;
/** How far a car keeps left of the road's centre line, measured across the road (left-hand traffic). */
export const LANE_OFFSET = ROAD_WIDTH / 4;

/** How many parking bays a car park paints along its back edge. */
export const CAR_PARK_BAYS = 4;
/** Width of one parking bay, across the car park: the bays tile the square, so side-by-side squares share their outer dividers. */
export const CAR_PARK_BAY_WIDTH = CELL_SIZE / CAR_PARK_BAYS;
/** Depth of one parking bay, from its front line to its back line: holds a 0.3 car. */
export const CAR_PARK_BAY_DEPTH = 0.4;
/** How far inside the far edge of the square the bays' back line stands. */
export const CAR_PARK_BAY_SETBACK = 0.05;

/** How far in from the end of the rails a buffer stop's beam face stands, measured along the centreline. */
export const BUFFER_STOP_DEPTH = 0.2;
/** How far in from the end of the rails the train's leading end comes to rest: a tenth of a square clear of the beam. */
export const BUFFER_STOP_STAND_OFF = 0.3;

/** One step of track height, in board units: a grade of one step per square is 1 in 20. */
export const LEVEL_HEIGHT = 0.05;
/** The highest a track end may stand, in steps. */
export const MAX_TRACK_LEVEL = 12;
/** The steepest a piece may climb or fall: one step per square. */
export const MAX_RISE = 1;
/** Steps a bridge deck over track must stand: the engine's chimney top is 0.435 above the grass, so a deck underside at 10 steps (0.46) clears it and one at 9 (0.41) would not. */
export const CLEARANCE_OVER_TRACK = 10;
/** Steps a bridge deck over a road must stand: cars are at most 0.14 high, so an underside at 5 steps (0.21) clears them. */
export const CLEARANCE_OVER_ROAD = 5;
/** Thickness of a bridge deck slab, in board units, hung below the top of the deck's line. */
export const BRIDGE_DECK_DEPTH = 0.04;
/** Width of a bridge deck across the line, in board units. */
export const BRIDGE_DECK_WIDTH = 0.62;
/** Height of the low wall along each side of a bridge deck. */
export const PARAPET_HEIGHT = 0.06;
/** Thickness of a parapet wall. */
export const PARAPET_THICKNESS = 0.04;
/** Width of a road bridge deck across the road, in board units: the road, a pavement each side and a parapet outside each pavement, so the parapets' inner faces clear a car in its lane. */
export const ROAD_BRIDGE_DECK_WIDTH = ROAD_WIDTH + 2 * SIDEWALK_WIDTH + 2 * PARAPET_THICKNESS;
/** How far in from a deck's end edge its stone end wall stands, thickness along the line. */
export const ABUTMENT_THICKNESS = 0.08;
/** How far ahead of the train the route window looks for the end of the rails, in cells: the worst downhill stop plus a frame. */
export const STOP_LOOKAHEAD = 16;
/** Horizontal reach of an embankment's side per unit of height (45 degrees). */
export const BANK_RUN = 1;
