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
/** Fraction of a cell, on each axis, within which a tree's trunk may wander from the cell centre. */
export const TREE_SCATTER = 0.6;
/** The current version of the stored `Layout` shape. */
export const LAYOUT_VERSION = 1;
