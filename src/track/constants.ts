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
