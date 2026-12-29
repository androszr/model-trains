/**
 * Track geometry in board space — the one source of every rail, sleeper,
 * scenery and street-furniture position. Origin at the board's north-west corner, `x` grows east
 * with `col`, `z` grows south with `row`; north is −z. No rendering types.
 */
import { ABUTMENT_THICKNESS, BANK_RUN, BRIDGE_DECK_DEPTH, BRIDGE_DECK_WIDTH, BUFFER_STOP_DEPTH, CAR_PARK_BAY_DEPTH, CAR_PARK_BAY_SETBACK, CAR_PARK_BAY_WIDTH, CAR_PARK_BAYS, CELL_SIZE, CURVE_RADIUS, CURVE_SEGMENTS, FENCE_END_MARGIN, FENCE_INSET, FENCE_POST_SPACING, LAMP_ACROSS, PARAPET_HEIGHT, PARAPET_THICKNESS, ROAD_LINE_WIDTH, ROAD_WIDTH, SIDEWALK_WIDTH, SLEEPER_SPACING, TRACK_GAUGE, TREE_SCATTER } from './constants';
import { heightAlong, isRaised } from './grade';
import { allPortsOf, carParkEntrance, carParkSides, divergingPort, headingStep, isCarParkKind, isTurnout, portsOf, rotateHeading, teeStem } from './pieces';
import type { TurnoutRoute } from './turnouts';
import type { FurnitureItem, Heading, Layout, PieceKind, Point2, PortalPlacement, SleeperPlacement, TrackPiece } from './types';

type PieceShape = Pick<TrackPiece, 'kind' | 'col' | 'row' | 'rotation' | 'level' | 'rise'>;

export function boardSize(layout: Pick<Layout, 'board'>): { width: number; depth: number } {
  return { width: layout.board.cols * CELL_SIZE, depth: layout.board.rows * CELL_SIZE };
}

export function cellCenter(col: number, row: number): Point2 {
  return { x: (col + 0.5) * CELL_SIZE, z: (row + 0.5) * CELL_SIZE };
}

/** One square of the board, by column and row. */
export interface Cell {
  col: number;
  row: number;
}

/** The cell a board-space point lies in, or `null` off the board (the east and south edges are off it). */
export function cellAt(point: Point2, board: Layout['board']): Cell | null {
  const col = Math.floor(point.x / CELL_SIZE);
  const row = Math.floor(point.z / CELL_SIZE);
  if (!Number.isFinite(col) || !Number.isFinite(row)) return null;
  if (col < 0 || row < 0 || col >= board.cols || row >= board.rows) return null;
  return { col, row };
}

/** The midpoint of the cell edge on the `heading` side. */
export function portPoint(col: number, row: number, heading: Heading): Point2 {
  const centre = cellCenter(col, row);
  const step = headingStep(heading);
  return { x: centre.x + (step.dcol * CELL_SIZE) / 2, z: centre.z + (step.drow * CELL_SIZE) / 2 };
}

/**
 * The shapes a piece is drawn as: a straight or curve is itself; a turnout is
 * its through leg (a straight from toe to through port) followed by its
 * branch leg (the quarter curve from toe to branch port). A curve's ports are
 * always in clockwise order, so the branch leg of a `turnout-right` runs from
 * its branch port to the toe; both legs share the toe port point.
 */
export function legsOf(piece: PieceShape): PieceShape[] {
  if (!isTurnout(piece.kind)) return [piece];
  const through: PieceShape = { kind: 'straight', col: piece.col, row: piece.row, rotation: piece.rotation };
  const branch = divergingPort(piece);
  const [toe] = portsOf(piece);
  // Rotation of the curve whose clockwise port pair is {toe, branch}: its first port is the earlier one.
  const clockwiseFirst = branch !== undefined && rotateHeading(toe, 1) === branch ? toe : (branch ?? toe);
  const diverging: PieceShape = {
    kind: 'curve',
    col: piece.col,
    row: piece.row,
    rotation: (((['N', 'E', 'S', 'W'].indexOf(clockwiseFirst) % 4) + 4) % 4) as PieceShape['rotation'],
  };
  return [through, diverging];
}

/** A turnout travels as its through leg everywhere that follows the main route. */
function routeShape(piece: PieceShape): PieceShape {
  return isTurnout(piece.kind) ? { kind: 'straight', col: piece.col, row: piece.row, rotation: piece.rotation } : piece;
}

interface Arc {
  centre: Point2;
  startAngle: number;
  /** Signed sweep, ±π/2: positive turns from +x towards +z. */
  sweep: number;
}

/** A curve's arc: centred on the cell corner shared by its two port edges. */
function curveArc(piece: PieceShape): Arc {
  const [from, to] = portsOf(piece);
  const centre = cellCenter(piece.col, piece.row);
  const a = headingStep(from);
  const b = headingStep(to);
  const corner: Point2 = {
    x: centre.x + ((a.dcol + b.dcol) * CELL_SIZE) / 2,
    z: centre.z + ((a.drow + b.drow) * CELL_SIZE) / 2,
  };
  const start = portPoint(piece.col, piece.row, from);
  const end = portPoint(piece.col, piece.row, to);
  const startAngle = Math.atan2(start.z - corner.z, start.x - corner.x);
  const endAngle = Math.atan2(end.z - corner.z, end.x - corner.x);
  let sweep = endAngle - startAngle;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep <= -Math.PI) sweep += 2 * Math.PI;
  return { centre: corner, startAngle, sweep };
}

/**
 * The point at fraction `t` (0…1) of the way along a piece from its first
 * port to its second, with the unit tangent in the direction of travel.
 */
export function pointAlong(shape: PieceShape, t: number): { point: Point2; tangent: Point2 } {
  const piece = routeShape(shape);
  if (piece.kind === 'straight') {
    const [from, to] = portsOf(piece);
    const a = portPoint(piece.col, piece.row, from);
    const b = portPoint(piece.col, piece.row, to);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    return {
      point: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t },
      tangent: { x: (b.x - a.x) / len, z: (b.z - a.z) / len },
    };
  }
  const arc = curveArc(piece);
  const angle = arc.startAngle + arc.sweep * t;
  const turn = Math.sign(arc.sweep);
  return {
    point: { x: arc.centre.x + CURVE_RADIUS * Math.cos(angle), z: arc.centre.z + CURVE_RADIUS * Math.sin(angle) },
    tangent: { x: -Math.sin(angle) * turn, z: Math.cos(angle) * turn },
  };
}

/**
 * The point at fraction `t` of the way along one route of a piece, and the
 * unit tangent in the direction of travel. A straight or curve (`route`
 * `null`) runs from its first port to its second, or the other way when
 * `reversed`. A turnout's `'through'` or `'diverging'` route runs from its toe
 * to that leg's far port, or from the far port to the toe when `reversed`.
 */
export function pointAlongRoute(
  piece: PieceShape,
  route: TurnoutRoute | null,
  reversed: boolean,
  t: number,
): { point: Point2; tangent: Point2 } {
  let shape: PieceShape = piece;
  let flip = reversed;
  if (route !== null && isTurnout(piece.kind)) {
    shape = legsOf(piece)[route === 'diverging' ? 1 : 0] as PieceShape;
    const [toe] = portsOf(piece);
    const nativeFromToe = portsOf(shape)[0] === toe;
    flip = nativeFromToe === reversed;
  }
  const along = pointAlong(shape, flip ? 1 - t : t);
  const tangent = flip ? { x: -along.tangent.x, z: -along.tangent.z } : along.tangent;
  return { point: along.point, tangent };
}

/**
 * Where a buffer stop's beam stands on the loose end `port` of a piece: the
 * centreline point `BUFFER_STOP_DEPTH` in from the port, with the unit tangent
 * pointing out of the piece through `port` (the way a train would run into
 * it). A turnout's branch port is measured along its diverging leg, any other
 * port along the straight route. `null` when the piece has no such port.
 */
export function bufferStopPlacement(piece: PieceShape, port: Heading): { point: Point2; tangent: Point2 } | null {
  if (!allPortsOf(piece).includes(port)) return null;
  const route: TurnoutRoute | null = isTurnout(piece.kind) ? (port === divergingPort(piece) ? 'diverging' : 'through') : null;
  const t = Math.min(1, BUFFER_STOP_DEPTH / routeLength(piece, route));
  if (port === portsOf(piece)[0]) {
    const at = pointAlongRoute(piece, route, false, t);
    return { point: at.point, tangent: { x: -at.tangent.x, z: -at.tangent.z } };
  }
  return pointAlongRoute(piece, route, false, 1 - t);
}

/** The length of one route of a piece (a turnout's branch is a quarter circle, its through route a straight). */
export function routeLength(piece: PieceShape, route: TurnoutRoute | null): number {
  if (route === null || !isTurnout(piece.kind)) return pieceLength(piece);
  return pieceLength(legsOf(piece)[route === 'diverging' ? 1 : 0] as PieceShape);
}

/**
 * Where a level crossing sits: the centre of the track piece it lies on and
 * the yaw that turns local +x onto the track's direction (local +z then runs
 * along the road). `road` is accepted so a later card can orient one-way
 * furniture; today only the shared cell matters.
 */
export function crossingPlacement(track: PieceShape, road: RoadShape): { centre: Point2; angle: number } {
  void road;
  const { point, tangent } = pointAlong(track, 0.5);
  return { centre: point, angle: Math.atan2(-tangent.z, tangent.x) };
}

/**
 * A line running alongside the centreline at a signed sideways `offset`:
 * positive is to the left of the direction of travel (first port to second).
 * On a curve it is a true arc of radius `CURVE_RADIUS ∓ offset`; it has the
 * centreline's point count, so index `i` faces centreline index `i`.
 */
export function offsetCenterline(piece: PieceShape, offset: number): Point2[] {
  const segments = piece.kind === 'curve' ? CURVE_SEGMENTS : 1;
  const points: Point2[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const { point, tangent } = pointAlong(piece, i / segments);
    // Left of travel, seen from above with x east and z south.
    const left = { x: tangent.z, z: -tangent.x };
    points.push({ x: point.x + left.x * offset, z: point.z + left.z * offset });
  }
  return points;
}

/**
 * How far above the grass each `offsetCenterline` point stands, in board units: a straight's two ends at their heights,
 * anything else (a curve, a turnout's legs) level. Index `i` faces the same index of `offsetCenterline`.
 */
export function centerlineLifts(piece: PieceShape): number[] {
  const segments = piece.kind === 'curve' ? CURVE_SEGMENTS : 1;
  return Array.from({ length: segments + 1 }, (_, i) => (piece.kind === 'straight' ? heightAlong(piece, i / segments) : 0));
}

/** One side of an embankment: the top edge along the ballast's edge and the foot on the grass, each as two 3-D points in board space. */
export interface BankSide {
  top: [Point3, Point3];
  foot: [Point3, Point3];
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/**
 * The two sloping sides of the earth bank under a raised straight (left, then right of travel), or `null` when the piece
 * is flat or not a straight. The top edge runs along the ballast's edge (`topHalfWidth` either side of the centreline) at
 * the track's height; the foot lies on the grass, `BANK_RUN` per unit of height further out (45 degrees), never past the
 * square's own edge, so the bank stays inside its square.
 */
export function embankmentSides(piece: PieceShape, topHalfWidth: number): [BankSide, BankSide] | null {
  if (piece.kind !== 'straight' || !isRaised(piece)) return null;
  const heights = [heightAlong(piece, 0), heightAlong(piece, 1)] as const;
  const side = (sign: 1 | -1): BankSide => {
    const top = offsetCenterline(piece, sign * topHalfWidth);
    const foot = [0, 1].map((i) =>
      offsetCenterline(piece, sign * Math.min(CELL_SIZE / 2, topHalfWidth + BANK_RUN * (heights[i] ?? 0))),
    );
    const at = (line: Point2[], i: number, y: number): Point3 => ({ x: (line[i] as Point2).x, y, z: (line[i] as Point2).z });
    return {
      top: [at(top, 0, heights[0]), at(top, 1, heights[1])],
      foot: [at(foot[0] as Point2[], 0, 0), at(foot[1] as Point2[], 1, 0)],
    };
  };
  return [side(1), side(-1)];
}

/** One box of a bridge, in board space: centred on `(x, y, z)`, `length` along the line, `width` across it, `angle` its yaw about +y. */
export interface BridgePart {
  part: 'deck' | 'parapet-left' | 'parapet-right' | 'abutment-near' | 'abutment-far';
  x: number;
  y: number;
  z: number;
  length: number;
  width: number;
  height: number;
  angle: number;
}

/**
 * The boxes a bridge deck is built of — the slab, a low wall along each side and a stone end wall at each end —
 * for a raised straight; `null` for anything else. The slab's top is the track's height; the end walls reach the
 * grass, stand on the square's end edges and span its full width, so they close off the earth banks of the ramps
 * either side and stay clear of the line that passes under the middle of the square.
 */
export function bridgeParts(piece: PieceShape | (RoadShape & { level?: number; rise?: number }), width: number = BRIDGE_DECK_WIDTH): BridgePart[] | null {
  if (piece.kind !== 'straight' || !isRaised(piece)) return null;
  const top = heightAlong(piece, 0);
  const centre = cellCenter(piece.col, piece.row);
  const alongX = piece.rotation % 2 === 0;
  const angle = alongX ? 0 : Math.PI / 2;
  const place = (part: BridgePart['part'], along: number, across: number, length: number, width: number, bottom: number, height: number): BridgePart => ({
    part,
    x: centre.x + (alongX ? along : across),
    y: bottom + height / 2,
    z: centre.z + (alongX ? across : along),
    length,
    width,
    height,
    angle,
  });
  const edge = width / 2 - PARAPET_THICKNESS / 2;
  const reach = CELL_SIZE / 2 - ABUTMENT_THICKNESS / 2;
  const wall = Math.max(0, top - BRIDGE_DECK_DEPTH);
  return [
    place('deck', 0, 0, CELL_SIZE, width, top - BRIDGE_DECK_DEPTH, BRIDGE_DECK_DEPTH),
    place('parapet-left', 0, -edge, CELL_SIZE, PARAPET_THICKNESS, top, PARAPET_HEIGHT),
    place('parapet-right', 0, edge, CELL_SIZE, PARAPET_THICKNESS, top, PARAPET_HEIGHT),
    place('abutment-near', -reach, 0, ABUTMENT_THICKNESS, CELL_SIZE, 0, wall),
    place('abutment-far', reach, 0, ABUTMENT_THICKNESS, CELL_SIZE, 0, wall),
  ];
}

/** Per-point lifts for a road piece's strips: a raised straight's two end heights, `undefined` for anything else (its strips are not two points in port order). */
export function roadLifts(piece: RoadShape & { level?: number; rise?: number }): number[] | undefined {
  return piece.kind === 'straight' && isRaised(piece) ? centerlineLifts(piece as PieceShape) : undefined;
}

/** The two bank sides under a raised road straight, from the road's (or its sidewalk's) outer edge to the grass; `null` for anything else. */
export function roadEmbankmentSides(piece: RoadShape & { level?: number; rise?: number; sidewalks?: boolean }): [BankSide, BankSide] | null {
  if (piece.kind !== 'straight' || !isRaised(piece)) return null;
  return embankmentSides(piece as PieceShape, ROAD_WIDTH / 2 + (piece.sidewalks === true ? SIDEWALK_WIDTH : 0));
}

/**
 * The piece's centreline from `portsOf(piece)[0]` to `[1]`: a straight's two
 * port points, or `CURVE_SEGMENTS + 1` points on a quarter circle.
 */
export function pieceCenterline(piece: PieceShape): Point2[] {
  return offsetCenterline(piece, 0);
}

export function pieceLength(piece: Pick<TrackPiece, 'kind'>): number {
  return piece.kind === 'curve' ? (Math.PI / 2) * CURVE_RADIUS : CELL_SIZE;
}

/** The two rails, each `TRACK_GAUGE / 2` either side of the centreline. */
export function railLines(piece: PieceShape): [Point2[], Point2[]] {
  return [offsetCenterline(piece, TRACK_GAUGE / 2), offsetCenterline(piece, -TRACK_GAUGE / 2)];
}

/** What the road geometry needs of a road piece. */
export type RoadShape = Pick<TrackPiece, 'col' | 'row' | 'rotation'> & { kind: PieceKind | 'tee' | 'car-park' | 'car-park-annex' };

/**
 * A tee as its parts: the through leg (a straight with the tee's rotation, run
 * in `roadPortsOf` order) and the heading of the stem. Only meaningful for a
 * `tee`; any other kind is its own through leg and its stem is its second port.
 */
export function teeLegs(piece: RoadShape): { through: PieceShape; stem: Heading } {
  return {
    through: { kind: 'straight', col: piece.col, row: piece.row, rotation: piece.rotation },
    stem: teeStem(piece),
  };
}

/** The shape a road piece is walked and offset as: a tee is its through leg, a car park (or annex) a straight along its entrance axis. */
function roadLeg(piece: RoadShape): PieceShape {
  if (piece.kind === 'tee') return teeLegs(piece).through;
  if (isCarParkKind(piece.kind)) return { kind: 'straight', col: piece.col, row: piece.row, rotation: piece.rotation };
  return piece as PieceShape;
}

/**
 * A road piece's centreline, first port to second — the line a car follows.
 * Same points as `pieceCenterline`, since a road piece shares the track's grid
 * semantics. A tee gives its through leg.
 */
export function roadCenterline(piece: RoadShape): Point2[] {
  if (piece.kind === 'car-park-annex') {
    // The aisle running across the annex, from one side to the other.
    const [first, second] = carParkSides(piece);
    return [portPoint(piece.col, piece.row, first), portPoint(piece.col, piece.row, second)];
  }
  if (piece.kind === 'car-park') {
    // The aisle: from the entrance port to the middle of the square.
    return [portPoint(piece.col, piece.row, carParkEntrance(piece)), cellCenter(piece.col, piece.row)];
  }
  return offsetCenterline(roadLeg(piece), 0);
}

/**
 * The two edges of a road strip `width` wide, left then right of the direction
 * of travel — what the renderer sweeps for the road surface and its markings.
 * A tee gives its through leg.
 */
export function roadEdges(piece: RoadShape, width = ROAD_WIDTH): [Point2[], Point2[]] {
  const leg = roadLeg(piece);
  return [offsetCenterline(leg, width / 2), offsetCenterline(leg, -width / 2)];
}

type Strip = [Point2[], Point2[]];

/**
 * A strip given in a piece's local frame (rotation 0: a tee's through W→E, stem S, a car park's entrance W;
 * origin the cell centre; x east, z south), as `[left, right]` of its travel
 * direction, turned into board space for the piece's rotation.
 */
function localStrip(piece: RoadShape, left: [number, number][], right: [number, number][]): Strip {
  return [left.map((point) => localPoint(piece, point)), right.map((point) => localPoint(piece, point))];
}

/** A point in a piece's local frame (origin the cell centre, x east, z south at rotation 0) turned into board space. */
function localPoint(piece: RoadShape, [x, z]: [number, number]): Point2 {
  const centre = cellCenter(piece.col, piece.row);
  let dx = x;
  let dz = z;
  for (let turn = 0; turn < piece.rotation; turn += 1) [dx, dz] = [-dz, dx];
  return { x: centre.x + dx * CELL_SIZE, z: centre.z + dz * CELL_SIZE };
}

/**
 * The strips that make a road piece's surface, each as `[left, right]` side
 * lines. A straight or curve is one strip, `roadEdges(piece, width)`. A tee is
 * its through leg's full strip plus a stem strip that starts at the through
 * road's edge (`ROAD_WIDTH / 2` off-centre, whatever `width`) and ends on the
 * stem's port, so no two strips cover the same ground.
 */
export function roadSurface(piece: RoadShape, width = ROAD_WIDTH): Strip[] {
  if (isCarParkKind(piece.kind)) {
    // A car park is tarmac wall to wall; `width` does not apply.
    const edge = CELL_SIZE / 2;
    return [localStrip(piece, [[-edge, -edge], [edge, -edge]], [[-edge, edge], [edge, edge]])];
  }
  if (piece.kind !== 'tee') return [roadEdges(piece, width)];
  const half = width / 2;
  const start = ROAD_WIDTH / 2;
  const edge = CELL_SIZE / 2;
  return [
    roadEdges(piece, width),
    localStrip(
      piece,
      [
        [half, start],
        [half, edge],
      ],
      [
        [-half, start],
        [-half, edge],
      ],
    ),
  ];
}

/**
 * A car park's painted bay lines: `CAR_PARK_BAYS + 1` divider strips, each
 * `width` wide, standing nose-in against the far edge from the entrance (back
 * line `CAR_PARK_BAY_SETBACK` inside the edge, running `CAR_PARK_BAY_DEPTH`
 * towards the entrance), centred across the square.
 */
export function carParkBays(piece: RoadShape, width = ROAD_LINE_WIDTH): Strip[] {
  const back = CELL_SIZE / 2 - CAR_PARK_BAY_SETBACK;
  const front = back - CAR_PARK_BAY_DEPTH;
  const strips: Strip[] = [];
  for (let k = 0; k <= CAR_PARK_BAYS; k += 1) {
    const z = (k - CAR_PARK_BAYS / 2) * CAR_PARK_BAY_WIDTH;
    strips.push(localStrip(piece, [[front, z - width / 2], [back, z - width / 2]], [[front, z + width / 2], [back, z + width / 2]]));
  }
  return strips;
}

/**
 * The centre of each of a car park square's `CAR_PARK_BAYS` bays in board
 * space, in divider order: the parking logic's list of bay positions. An annex
 * has the same bays as a car park at the same rotation.
 */
export function carParkBayCentres(piece: RoadShape): Point2[] {
  const back = CELL_SIZE / 2 - CAR_PARK_BAY_SETBACK;
  const front = back - CAR_PARK_BAY_DEPTH;
  const x = (front + back) / 2;
  const centres: Point2[] = [];
  for (let k = 0; k < CAR_PARK_BAYS; k += 1) {
    const z = (k - CAR_PARK_BAYS / 2 + 0.5) * CAR_PARK_BAY_WIDTH;
    centres.push(localPoint(piece, [x, z]));
  }
  return centres;
}

/**
 * The sidewalk strips of a road piece, each `[left, right]` side lines, each
 * `width` wide and just outside the road's edges. A straight or curve has two.
 * A tee has five: one full strip on the side away from the stem, two short
 * strips on the stem side from each through port to the stem's outer kerb, and
 * two stem strips from the through road's edge to the stem port, none overlapping.
 */
export function sidewalkStrips(piece: RoadShape, width = SIDEWALK_WIDTH): Strip[] {
  if (isCarParkKind(piece.kind)) return [];
  const half = ROAD_WIDTH / 2;
  const outer = half + width;
  const edge = CELL_SIZE / 2;
  if (piece.kind !== 'tee') {
    const leg = roadLeg(piece);
    return [
      [offsetCenterline(leg, outer), offsetCenterline(leg, half)],
      [offsetCenterline(leg, -half), offsetCenterline(leg, -outer)],
    ];
  }
  return [
    localStrip(piece, [[-edge, -outer], [edge, -outer]], [[-edge, -half], [edge, -half]]),
    localStrip(piece, [[-edge, half], [-outer, half]], [[-edge, outer], [-outer, outer]]),
    localStrip(piece, [[outer, half], [edge, half]], [[outer, outer], [edge, outer]]),
    localStrip(piece, [[outer, half], [outer, edge]], [[half, half], [half, edge]]),
    localStrip(piece, [[-half, half], [-half, edge]], [[-outer, half], [-outer, edge]]),
  ];
}

/**
 * A point inside cell (`col`, `row`): the cell centre shifted by up to
 * `TREE_SCATTER / 2` of a cell on each axis. `u` and `v` in [0, 1) pick the
 * offset (0.5 is the centre); callers pass hash fractions so the scatter is
 * deterministic.
 */
export function scatterInCell(col: number, row: number, u: number, v: number): Point2 {
  const centre = cellCenter(col, row);
  return {
    x: centre.x + (u - 0.5) * TREE_SCATTER * CELL_SIZE,
    z: centre.z + (v - 0.5) * TREE_SCATTER * CELL_SIZE,
  };
}

/**
 * Sleepers evenly spaced along the centreline, `Math.round(length /
 * SLEEPER_SPACING)` of them, inset half a spacing from each end so two
 * neighbouring pieces never stack a sleeper on their joint.
 */
export function sleeperPlacements(piece: PieceShape): SleeperPlacement[] {
  if (isTurnout(piece.kind)) {
    const [through, branch] = legsOf(piece) as [PieceShape, PieceShape];
    const [toe] = portsOf(piece);
    const startsAtToe = portsOf(branch)[0] === toe;
    // Only the half of the branch furthest from the toe: nearer, it would stack on the through leg's sleepers.
    const far = sleeperPlacements(branch).filter((_, i, all) => {
      const t = (i + 0.5) / all.length;
      return (startsAtToe ? t : 1 - t) >= 0.5;
    });
    return [...sleeperPlacements(through), ...far];
  }
  const count = Math.max(1, Math.round(pieceLength(piece) / SLEEPER_SPACING));
  const placements: SleeperPlacement[] = [];
  for (let i = 0; i < count; i += 1) {
    const { point, tangent } = pointAlong(piece, (i + 0.5) / count);
    // Rotating +x about +y by `angle` gives (cos angle, −sin angle); choose it
    // to equal the sideways direction (−tangent.z, tangent.x).
    const placement: SleeperPlacement = { x: point.x, z: point.z, angle: Math.atan2(-tangent.x, -tangent.z) };
    const y = piece.kind === 'straight' ? heightAlong(piece, (i + 0.5) / count) : 0;
    if (y > 0) placement.y = y;
    placements.push(placement);
  }
  return placements;
}

/**
 * `+1` when `side` lies to the left of the piece's direction of travel (first
 * port to second), `-1` otherwise — the sign `offsetCenterline` needs to put
 * a line on that side. Left is `(tangent.z, −tangent.x)`, as there.
 */
export function sideSign(piece: PieceShape, side: Heading): 1 | -1 {
  const [from, to] = portsOf(piece);
  const a = portPoint(piece.col, piece.row, from);
  const b = portPoint(piece.col, piece.row, to);
  const tangent = { x: b.x - a.x, z: b.z - a.z };
  const left = { x: tangent.z, z: -tangent.x };
  const step = headingStep(side);
  return left.x * step.dcol + left.z * step.drow > 0 ? 1 : -1;
}

/**
 * The rectangle beside a straight run between the lines `near` and `far`
 * from its centreline on the `side` side. `angle` is the rotation about +y
 * that lays a box's +x along the run and turns its +z towards `side`, away
 * from the track: 0 for a run with the platform to the south, π/2 to the east.
 */
export function platformFootprint(
  run: PieceShape[],
  side: Heading,
  near: number,
  far: number,
): { centre: Point2; length: number; width: number; angle: number } {
  const ends: Point2[] = [];
  let length = 0;
  for (const piece of run) {
    const sign = sideSign(piece, side);
    const inner = offsetCenterline(piece, sign * near);
    const outer = offsetCenterline(piece, sign * far);
    for (const line of [inner, outer]) {
      const first = line[0];
      const last = line[line.length - 1];
      if (first && last) ends.push(first, last);
    }
    length += pieceLength(piece);
  }
  // Every piece contributes both ends of both lines, so their mean is the rectangle's centre.
  const count = Math.max(1, ends.length);
  const centre = {
    x: ends.reduce((sum, p) => sum + p.x, 0) / count,
    z: ends.reduce((sum, p) => sum + p.z, 0) / count,
  };
  const away = headingStep(side);
  // Rotating +z about +y by `angle` gives (sin angle, cos angle); make it point away.
  const angle = Math.atan2(away.dcol, away.drow);
  return { centre, length, width: far - near, angle };
}

/** The port of `piece` that does not lead into `neighbour`'s cell. */
function outerPort(piece: PieceShape, neighbour: PieceShape): Heading {
  const [a, b] = portsOf(piece);
  const step = headingStep(a);
  const intoNeighbour = piece.col + step.dcol === neighbour.col && piece.row + step.drow === neighbour.row;
  return intoNeighbour ? b : a;
}

/**
 * Where the two tunnel mouths stand for a span in travel order: the outer
 * port of its first piece and of its last, each facing outward. A one-piece
 * span gives its two ports in `portsOf` order.
 */
export function portalPlacements(span: readonly PieceShape[]): [PortalPlacement, PortalPlacement] {
  const first = span[0];
  const last = span[span.length - 1];
  if (!first || !last) throw new Error('portalPlacements needs at least one piece');
  let headings: [Heading, Heading];
  if (span.length === 1) {
    headings = portsOf(first);
  } else {
    const second = span[1] as PieceShape;
    const beforeLast = span[span.length - 2] as PieceShape;
    headings = [outerPort(first, second), outerPort(last, beforeLast)];
  }
  const place = (piece: PieceShape, heading: Heading): PortalPlacement => ({ ...portPoint(piece.col, piece.row, heading), heading });
  return [place(first, headings[0]), place(last, headings[1])];
}

/**
 * The two side walls of a tunnel lining through a straight `span` in travel
 * order: lines `halfWidth` left and right of the track from one mouth to the
 * other, each shortened by `inset` at both ends (so the lining can start
 * behind a facade rather than share its faces). Left is left of travel, as in
 * `offsetCenterline`.
 */
export function tunnelLiningLines(span: readonly PieceShape[], halfWidth: number, inset: number): [Point2[], Point2[]] {
  const [a, b] = portalPlacements(span);
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const d = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  const left = { x: d.z, z: -d.x };
  const start = { x: a.x + d.x * inset, z: a.z + d.z * inset };
  const end = { x: b.x - d.x * inset, z: b.z - d.z * inset };
  const side = (offset: number): Point2[] => [
    { x: start.x + left.x * offset, z: start.z + left.z * offset },
    { x: end.x + left.x * offset, z: end.z + left.z * offset },
  ];
  return [side(halfWidth), side(-halfWidth)];
}

/** Where a garden fence runs: along the inside of the `side` edge of its square, short of both corners. */
export function fenceLine(item: Pick<FurnitureItem, 'col' | 'row' | 'side'>): { from: Point2; to: Point2 } {
  const x0 = item.col * CELL_SIZE;
  const z0 = item.row * CELL_SIZE;
  const near = FENCE_INSET;
  const far = CELL_SIZE - FENCE_INSET;
  const a = FENCE_END_MARGIN;
  const b = CELL_SIZE - FENCE_END_MARGIN;
  switch (item.side) {
    case 'N':
      return { from: { x: x0 + a, z: z0 + near }, to: { x: x0 + b, z: z0 + near } };
    case 'S':
      return { from: { x: x0 + a, z: z0 + far }, to: { x: x0 + b, z: z0 + far } };
    case 'W':
      return { from: { x: x0 + near, z: z0 + a }, to: { x: x0 + near, z: z0 + b } };
    case 'E':
      return { from: { x: x0 + far, z: z0 + a }, to: { x: x0 + far, z: z0 + b } };
  }
}

/** The fence posts, evenly spaced from one end of `fenceLine` to the other, both ends included. */
export function fencePosts(item: Pick<FurnitureItem, 'col' | 'row' | 'side'>): Point2[] {
  const { from, to } = fenceLine(item);
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  // 0.9 / 0.12 is a tie at 7.5 that floating point lands just under; the nudge settles it upwards, to nine posts.
  const gaps = Math.max(1, Math.round(length / FENCE_POST_SPACING + 1e-9));
  const points: Point2[] = [];
  for (let n = 0; n <= gaps; n += 1) {
    const t = n / gaps;
    points.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t });
  }
  return points;
}

/** Where a lamp post stands: the middle of the pavement strip on the `side` of a road square. */
export function lampSpot(piece: RoadShape, side: Heading): Point2 {
  const centre = cellCenter(piece.col, piece.row);
  const step = headingStep(side);
  return { x: centre.x + step.dcol * LAMP_ACROSS, z: centre.z + step.drow * LAMP_ACROSS };
}
