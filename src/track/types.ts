/**
 * The layout's data shape. This is the shape a later card will store, so it
 * only ever grows: a new key gets a default on read, a removed key is still
 * tolerated on load, and `version` says which shape a stored layout has.
 */

/** A compass direction in board space: north is −z, east is +x. */
export type Heading = 'N' | 'E' | 'S' | 'W';

/** Quarter-turns clockwise, seen from above. */
export type Rotation = 0 | 1 | 2 | 3;

/**
 * The kinds of track piece. A turnout at rotation 0 has its toe (the narrow
 * end) on W, its through route leaving E, and a quarter-curve branch leaving
 * N (the left-hand kind) or S (the right-hand kind); each rotation step turns all
 * three clockwise.
 */
export type PieceKind = 'straight' | 'curve' | 'turnout-left' | 'turnout-right';

export interface TrackPiece {
  id: string;
  kind: PieceKind;
  col: number;
  row: number;
  rotation: Rotation;
  /** Optional, additive: whole steps (`LEVEL_HEIGHT` board units each) above the grass at the first port, `portsOf(piece)[0]`. Absent = 0. */
  level?: number;
  /** Optional, additive: steps gained from the first port to the second (−1, 0 or 1). Absent = 0. */
  rise?: number;
}

export type SceneryKind = 'tree' | 'building';

export interface SceneryItem {
  id: string;
  kind: SceneryKind;
  col: number;
  row: number;
}

export type StructureKind = 'station';

/** A station: a platform beside a straight run of track, with its building, shelter and fittings. */
export interface Station {
  id: string;
  kind: 'station';
  /** Lettered on both faces of the station's sign (`src/render/station.ts`); upper-cased, unknown characters drawn blank. */
  name: string;
  /** The straight pieces the platform serves, any order; the checker insists they form one line. */
  pieceIds: string[];
  /** Which side of those pieces the platform lies on; must be across the run, not along it. */
  side: Heading;
}

export type Structure = Station;

/**
 * The kinds a road may be made of: the track's two, plus the road-only T-junction, car park and car-park annex.
 * `'car-park'` and `'car-park-annex'` were added without a `version` bump: an older build reports `unknown-kind` for them.
 */
export type RoadPieceKind = 'straight' | 'curve' | 'tee' | 'car-park' | 'car-park-annex';

/**
 * A piece of road: the same grid semantics as a `TrackPiece` (a straight or a
 * quarter curve on one cell, ports on cell-edge midpoints), drawn as road.
 * A `tee` has three ports: at rotation 0 it runs through W and E with its stem
 * to the S; each rotation step turns all three clockwise. A `car-park` is a
 * whole square of tarmac with one port, its entrance (W at rotation 0, turning
 * clockwise with the rotation), and painted bays at the back; its `sidewalks`
 * mark is ignored. A `car-park-annex` is a whole square of tarmac with bays
 * along the same edge as its car park (its `rotation` is read exactly as a car
 * park's) and no port of its own: it is joined to the car park, or another
 * annex, that it stands beside across the entrance axis with the same
 * rotation. Its `sidewalks` mark is ignored. `sidewalks` is
 * optional: absent (or anything but `true`) means a plain road with no
 * sidewalks.
 */
export interface RoadPiece {
  id: string;
  kind: RoadPieceKind;
  col: number;
  row: number;
  rotation: Rotation;
  sidewalks?: boolean;
  /** Optional, additive: whole steps (`LEVEL_HEIGHT` board units each) above the grass at the first port, `roadPortsOf(piece)[0]`. Absent = 0. Only a plain straight may be raised (`roadGradeIssues`). */
  level?: number;
  /** Optional, additive: steps gained from the first port to the second (−1, 0 or 1). Absent = 0. */
  rise?: number;
}

/** What a piece of street furniture is: a garden fence or a lamp post. */
export type FurnitureKind = 'fence' | 'lamp';

/**
 * A small street detail. A fence runs along the `side` edge of the house
 * square it stands on; a lamp stands on the pavement of the road square on its
 * `side`.
 */
export interface FurnitureItem {
  id: string;
  kind: FurnitureKind;
  col: number;
  row: number;
  side: Heading;
}

export interface Layout {
  version: 1;
  name: string;
  board: { cols: number; rows: number };
  pieces: TrackPiece[];
  scenery: SceneryItem[];
  /** Optional and additive: a layout without the key has no structures. */
  structures?: Structure[];
  /** Street furniture, optional and additive: a layout without the key has none. */
  furniture?: FurnitureItem[];
  /**
   * The road, optional: a layout stored before roads existed has no `road`
   * key, and every reader treats a missing key as `[]`.
   */
  road?: RoadPiece[];
  /** Optional; absent means no hill — an older build ignores it, this build draws nothing without it. */
  hill?: Hill;
}

/** A rectangle of whole cells, `cols` × `rows` of them, its top-left cell at `col,row`. */
export interface CellRect {
  col: number;
  row: number;
  cols: number;
  rows: number;
}

/**
 * A hill with a straight tunnel through it. `height` is the peak above the
 * grass, in board units. `tunnel.pieceIds` is the run of track under the hill
 * in travel order — later cards read it to hide or darken a train inside.
 */
export interface Hill {
  id: string;
  footprint: CellRect;
  height: number;
  tunnel: { pieceIds: readonly string[] };
}

/** A point on the board's surface: `x` grows east, `z` grows south. */
export interface Point2 {
  x: number;
  z: number;
}

/**
 * Where one sleeper sits. `angle` is the rotation about the vertical (+y)
 * axis, right-handed as three.js applies it, that turns a sleeper lying along
 * +x so that it lies across the track.
 */
export interface SleeperPlacement {
  x: number;
  z: number;
  angle: number;
  /** Lift above the grass, in board units; absent = 0. */
  y?: number;
}

/** Where a tunnel mouth stands, and the direction it faces (outward, away from the hill). */
export interface PortalPlacement {
  x: number;
  z: number;
  heading: Heading;
}

export type IssueCode =
  | 'board-size'
  | 'duplicate-id'
  | 'unknown-kind'
  | 'bad-rotation'
  | 'out-of-bounds'
  | 'overlap'
  | 'dangling-port'
  | 'scenery-out-of-bounds'
  | 'scenery-on-track'
  | 'station-piece'
  | 'station-run'
  | 'station-out-of-bounds'
  | 'station-on-track'
  | 'station-on-scenery'
  | 'road-out-of-bounds'
  | 'road-overlap'
  | 'road-on-track'
  | 'road-disconnected'
  | 'road-on-platform'
  | 'scenery-on-road'
  | 'hill-footprint'
  | 'hill-height'
  | 'tunnel-span'
  | 'scenery-under-hill'
  | 'road-under-hill'
  | 'station-under-hill'
  | 'station-overlap'
  | 'stray-piece'
  | 'grade-step'
  | 'grade-piece'
  | 'grade-join'
  | 'bridge'
  | 'furniture-out-of-bounds'
  | 'fence-off-plot'
  | 'lamp-off-pavement'
  | 'furniture-overlap';

export interface LayoutIssue {
  code: IssueCode;
  message: string;
  id?: string;
}
