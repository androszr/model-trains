import type { Heading, PieceKind, RoadPiece, RoadPieceKind, Rotation, TrackPiece } from './types';

const CLOCKWISE: readonly Heading[] = ['N', 'E', 'S', 'W'];

const STEPS: Record<Heading, { dcol: number; drow: number }> = {
  N: { dcol: 0, drow: -1 },
  E: { dcol: 1, drow: 0 },
  S: { dcol: 0, drow: 1 },
  W: { dcol: -1, drow: 0 },
};

/** The ports of each kind at rotation 0. */
const BASE_PORTS: Record<PieceKind, [Heading, Heading]> = {
  straight: ['W', 'E'],
  curve: ['N', 'E'],
  'turnout-left': ['W', 'E'],
  'turnout-right': ['W', 'E'],
};

/** A turnout's branch port at rotation 0. */
const BASE_DIVERGING: Partial<Record<PieceKind, Heading>> = {
  'turnout-left': 'N',
  'turnout-right': 'S',
};

/** Turns a heading clockwise by `quarterTurns` (any integer, negative allowed). */
export function rotateHeading(h: Heading, quarterTurns: number): Heading {
  const index = CLOCKWISE.indexOf(h);
  const turned = (((index + quarterTurns) % 4) + 4) % 4;
  return CLOCKWISE[turned] ?? h;
}

export function oppositeHeading(h: Heading): Heading {
  return rotateHeading(h, 2);
}

/** The grid step that leaves a cell through its `h` edge. North is `drow = -1`. */
export function headingStep(h: Heading): { dcol: number; drow: number } {
  return { ...STEPS[h] };
}

export function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

export function isPieceKind(kind: unknown): kind is PieceKind {
  return kind === 'straight' || kind === 'curve' || kind === 'turnout-left' || kind === 'turnout-right';
}

/** True for the kinds a road may be made of: straight, curve and the road-only tee, car park and car-park annex. */
export function isRoadKind(kind: unknown): kind is RoadPieceKind {
  return kind === 'straight' || kind === 'curve' || kind === 'tee' || kind === 'car-park' || kind === 'car-park-annex';
}

/** True for the two kinds of tarmac that make up a car park: the car park itself and its annex. */
export function isCarParkKind(kind: unknown): kind is 'car-park' | 'car-park-annex' {
  return kind === 'car-park' || kind === 'car-park-annex';
}

/** A tee's ports at rotation 0: the through pair, then the stem. */
const TEE_PORTS: readonly [Heading, Heading, Heading] = ['W', 'E', 'S'];

/** A tee's stem heading: `'S'` at rotation 0, turning clockwise with the rotation. */
export function teeStem(piece: Pick<RoadPiece, 'rotation'>): Heading {
  return rotateHeading(TEE_PORTS[2], piece.rotation);
}

/**
 * A car park's entrance heading: `'W'` at rotation 0, turning clockwise with the rotation.
 * For an annex this is the bay axis it shares with its car park (it has no port there).
 */
export function carParkEntrance(piece: Pick<RoadPiece, 'rotation'>): Heading {
  return rotateHeading('W', piece.rotation);
}

/**
 * The two headings across a car park's entrance axis, `N` and `S` at rotation 0
 * turning clockwise: the sides an annex may stand on.
 */
export function carParkSides(piece: Pick<RoadPiece, 'rotation'>): [Heading, Heading] {
  return [rotateHeading('N', piece.rotation), rotateHeading('S', piece.rotation)];
}

/**
 * Every port of a road piece: the two ports of a straight or curve, a
 * tee's through pair followed by its stem, or a car park's one entrance.
 * A car-park annex has none.
 */
export function roadPortsOf(piece: Pick<RoadPiece, 'kind' | 'rotation'>): Heading[] {
  if (piece.kind === 'car-park-annex') return [];
  if (piece.kind === 'car-park') return [carParkEntrance(piece)];
  if (piece.kind === 'tee') return TEE_PORTS.map((h) => rotateHeading(h, piece.rotation));
  return [...portsOf({ kind: piece.kind, rotation: piece.rotation })];
}

export function isTurnout(kind: unknown): kind is 'turnout-left' | 'turnout-right' {
  return kind === 'turnout-left' || kind === 'turnout-right';
}

export function isRotation(rotation: unknown): rotation is Rotation {
  return rotation === 0 || rotation === 1 || rotation === 2 || rotation === 3;
}

/**
 * The two edges a piece connects (for a turnout, its toe and through port), each the midpoint of that cell edge. A
 * straight at rotation 0 runs W→E, a curve at rotation 0 joins N and E, and
 * each rotation step turns both ports clockwise.
 */
export function portsOf(piece: Pick<TrackPiece, 'kind' | 'rotation'>): [Heading, Heading] {
  const [a, b] = BASE_PORTS[piece.kind];
  return [rotateHeading(a, piece.rotation), rotateHeading(b, piece.rotation)];
}

/** A turnout's branch port, or `undefined` for a piece that has none. */
export function divergingPort(piece: Pick<TrackPiece, 'kind' | 'rotation'>): Heading | undefined {
  const base = BASE_DIVERGING[piece.kind];
  return base === undefined ? undefined : rotateHeading(base, piece.rotation);
}

/** Every edge a piece joins: its two through-route ports, plus a turnout's branch port. */
export function allPortsOf(piece: Pick<TrackPiece, 'kind' | 'rotation'>): Heading[] {
  const ports: Heading[] = [...portsOf(piece)];
  const branch = divergingPort(piece);
  if (branch !== undefined) ports.push(branch);
  return ports;
}

/** True when both are plain straights at right angles to each other: the pair a bridge is made of. */
export function crossAtRightAngles(a: Pick<TrackPiece | RoadPiece, 'kind' | 'rotation'>, b: Pick<TrackPiece | RoadPiece, 'kind' | 'rotation'>): boolean {
  return a.kind === 'straight' && b.kind === 'straight' && (a.rotation - b.rotation) % 2 !== 0;
}
