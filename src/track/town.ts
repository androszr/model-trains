/**
 * The towns, pure: what each delivery to a station adds beside it, which squares are its own, where each
 * thing stands and what the cheer says. Only the count of deliveries is stored; everything here is worked
 * out again from the drawing and that count, so anything built on a town moves it and no count is lost.
 */
import { cellCenter, type Cell } from './geometry';
import { cellKey, headingStep } from './pieces';
import { squareRung } from './tableLadder';
import { forecourtCells, stationCells, stationRun, stationsOf } from './stations';
import type { Heading, Layout, Station } from './types';

/** What the first ten deliveries to a station bring, in order. */
export const TOWN_STEPS = ['house', 'house', 'windmill', 'lamps', 'garden', 'people', 'trees', 'cars', 'second_row', 'big_town'] as const;
export type TownStep = (typeof TOWN_STEPS)[number];
export const MAX_TOWN_COUNT = 1000;
/** How far from its platform a town reaches, in squares. */
export const TOWN_REACH = 4;

/** New squares each step takes; a step that takes none dresses what already stands. */
const SQUARES: Record<TownStep, number> = {
  house: 1,
  windmill: 1,
  lamps: 0,
  garden: 0,
  people: 0,
  trees: 1,
  cars: 0,
  second_row: 2,
  big_town: 0,
};

export type TownItemKind = 'house' | 'windmill' | 'lamp' | 'fence' | 'person' | 'tree' | 'car' | 'banner';

export interface TownItem extends Cell {
  readonly id: string;
  /** The step that brought it, 1 to 10. */
  readonly step: number;
  readonly kind: TownItemKind;
  /** Where it stands, in board units. */
  readonly x: number;
  readonly z: number;
  /** Turn about +y that faces its front (+z) to the station; a car's turns its length (+x) that way. */
  readonly yaw: number;
  /** A fence's edge of its square. */
  readonly side?: Heading;
}

export interface TownPlan {
  readonly stationId: string;
  /** Deliveries to the station. */
  readonly count: number;
  /** How many of the ten steps stand. */
  readonly drawn: number;
  /** A step is earned and has no room yet. */
  readonly waiting: boolean;
  readonly items: readonly TownItem[];
}

function stationNumber(id: string): number {
  const digits = /^station-(\d+)$/.exec(id)?.[1];
  return digits === undefined ? Number.POSITIVE_INFINITY : Number(digits);
}

/** Which of two equally near stations a square belongs to. */
function ranksBefore(a: Station, b: Station): boolean {
  const [m, n] = [stationNumber(a.id), stationNumber(b.id)];
  return m === n ? String(a.id) < String(b.id) : m < n;
}

const nearness = (cells: readonly Cell[], col: number, row: number): number => Math.min(...cells.map((c) => (c.col - col) ** 2 + (c.row - row) ** 2));

/**
 * The squares `station`'s town may use, in the order it uses them: grass added by a bigger table after
 * everything the station's own table held (so a town never moves when the table grows), then the
 * platform's side of the track first, then by distance from the platform, then along from its middle.
 * `[]` for a broken run.
 */
export function townSquares(layout: Layout, station: Station): Cell[] {
  const run = stationRun(layout, station);
  const platform = stationCells(layout, station);
  const track = run?.[0];
  if (!track || platform.length === 0) return [];
  const taken = new Set<string>();
  for (const item of [...layout.pieces, ...(layout.road ?? []), ...layout.scenery]) taken.add(cellKey(item.col, item.row));
  const others: { station: Station; cells: Cell[] }[] = [];
  for (const other of stationsOf(layout)) {
    const cells = stationCells(layout, other);
    for (const cell of [...cells, ...forecourtCells(layout, other)]) taken.add(cellKey(cell.col, cell.row));
    if (other !== station && cells.length > 0) others.push({ station: other, cells });
  }
  const hill = layout.hill?.footprint;
  if (hill) {
    for (let col = hill.col; col < hill.col + hill.cols; col += 1) {
      for (let row = hill.row; row < hill.row + hill.rows; row += 1) taken.add(cellKey(col, row));
    }
  }
  const side = headingStep(station.side);
  const middle = {
    col: platform.reduce((sum, c) => sum + c.col, 0) / platform.length,
    row: platform.reduce((sum, c) => sum + c.row, 0) / platform.length,
  };
  // The smallest table the station itself fits on: squares within it are not told apart.
  const own = Math.max(0, ...[...platform, ...run].map((c) => squareRung(layout.board, c.col, c.row)));
  const found: { col: number; row: number; rung: number; away: number; far: number; along: number }[] = [];
  for (let row = 0; row < layout.board.rows; row += 1) {
    for (let col = 0; col < layout.board.cols; col += 1) {
      if (taken.has(cellKey(col, row))) continue;
      const far = Math.min(...platform.map((c) => Math.max(Math.abs(c.col - col), Math.abs(c.row - row))));
      if (far > TOWN_REACH) continue;
      const near = nearness(platform, col, row);
      const theirs = others.some((other) => {
        const theirNear = nearness(other.cells, col, row);
        return theirNear < near || (theirNear === near && ranksBefore(other.station, station));
      });
      if (theirs) continue;
      found.push({
        col,
        row,
        rung: Math.max(own, squareRung(layout.board, col, row)),
        away: onPlatformSide({ col, row }, track, station.side) ? 0 : 1,
        far,
        along: side.dcol === 0 ? Math.abs(col - middle.col) : Math.abs(row - middle.row),
      });
    }
  }
  found.sort((a, b) => a.rung - b.rung || a.away - b.away || a.far - b.far || a.along - b.along || a.row - b.row || a.col - b.col);
  return found.map(({ col, row }) => ({ col, row }));
}

const CLOCKWISE: Record<Heading, Heading> = { N: 'E', E: 'S', S: 'W', W: 'N' };
const OPPOSITE: Record<Heading, Heading> = { N: 'S', E: 'W', S: 'N', W: 'E' };

/** Whether a square lies on the platform's side of the track; one on the track's own line does not. */
function onPlatformSide(square: Cell, track: Cell, side: Heading): boolean {
  const { dcol, drow } = headingStep(side);
  return (square.col - track.col) * dcol + (square.row - track.row) * drow > 0;
}

/** The things of one town, placed: `forward` and `across` are from a square's middle, towards the station and to its side. */
function placer(stationId: string, backOf: (square: Cell) => Heading, items: TownItem[]) {
  let step = 0;
  let k = 0;
  return {
    begin(next: number): void {
      step = next;
      k = 0;
    },
    add(kind: TownItemKind, square: Cell, forward = 0, across = 0, fence?: Heading): void {
      k += 1;
      const centre = cellCenter(square.col, square.row);
      const back = headingStep(backOf(square));
      const lateral = headingStep(CLOCKWISE[backOf(square)]);
      const front = { x: -back.dcol, z: -back.drow };
      items.push({
        id: `town-${stationId}-${step}-${k}`,
        step,
        kind,
        col: square.col,
        row: square.row,
        x: centre.x + front.x * forward + lateral.dcol * across,
        z: centre.z + front.z * forward + lateral.drow * across,
        yaw: kind === 'car' ? Math.atan2(-front.z, front.x) : Math.atan2(front.x, front.z),
        ...(fence ? { side: fence } : {}),
      });
    },
  };
}

/** One station's town: the steps in order, stopping at the first that has no free square. */
export function planTown(layout: Layout, station: Station, count: number): TownPlan {
  const deliveries = Number.isFinite(count) ? Math.max(0, Math.min(MAX_TOWN_COUNT, Math.floor(count))) : 0;
  const items: TownItem[] = [];
  const squares = deliveries > 0 ? townSquares(layout, station) : [];
  const track = stationRun(layout, station)?.[0];
  if (deliveries === 0 || !track || stationCells(layout, station).length === 0) {
    return { stationId: station.id, count: deliveries, drawn: 0, waiting: false, items };
  }
  // Across the track from the platform a house turns round, so it still faces the station.
  const backOf = (square: Cell): Heading => (onPlatformSide(square, track, station.side) ? station.side : OPPOSITE[station.side]);
  const town = placer(station.id, backOf, items);
  const houses: Cell[] = [];
  let windmill: Cell | undefined;
  let used = 0;
  let drawn = 0;
  const wanted = Math.min(deliveries, TOWN_STEPS.length);
  for (const step of TOWN_STEPS.slice(0, wanted)) {
    const mine = squares.slice(used, used + SQUARES[step]);
    if (mine.length < SQUARES[step]) break;
    used += mine.length;
    drawn += 1;
    town.begin(drawn);
    const first = mine[0];
    if (step === 'house' && first) {
      houses.push(first);
      town.add('house', first);
    } else if (step === 'windmill' && first) {
      windmill = first;
      town.add('windmill', first);
    } else if (step === 'second_row') {
      for (const square of mine) town.add('house', square);
    } else if (step === 'trees' && first) {
      for (const [forward, across] of [[0.2, -0.22], [-0.2, 0], [0.15, 0.24]] as const) town.add('tree', first, forward, across);
    } else if (step === 'lamps') {
      for (const house of houses) for (const forward of [0.44, -0.44]) town.add('lamp', house, forward, -0.44);
    } else if (step === 'garden') {
      for (const house of houses) for (const fence of [backOf(house), CLOCKWISE[backOf(house)]]) town.add('fence', house, 0, 0, fence);
    } else if (step === 'people') {
      // One at the door and one out the back, so somebody is seen whichever way the house is looked at.
      for (const house of houses) for (const [forward, across] of [[0.37, -0.09], [-0.37, 0.12]] as const) town.add('person', house, forward, across);
    } else if (step === 'cars') {
      for (const house of houses) town.add('car', house, -0.05, -0.42);
    } else if (step === 'big_town' && windmill) {
      town.add('banner', windmill, 0.36, 0.36);
    }
  }
  return { stationId: station.id, count: deliveries, drawn, waiting: drawn < wanted, items };
}

/** The deliveries counted for a station, `0` for none. Own keys only: a station id may be any string. */
export function townCount(counts: Readonly<Record<string, number>>, stationId: string): number {
  return Object.hasOwn(counts, stationId) ? (counts[stationId] ?? 0) : 0;
}

/** One town per station on the table. A count for a station that is not there is ignored, and kept by its owner. */
export function planTowns(layout: Layout, counts: Readonly<Record<string, number>>): TownPlan[] {
  return stationsOf(layout).map((station) => planTown(layout, station, townCount(counts, station.id)));
}

const NEWS: readonly ((name: string) => string)[] = [
  (name) => `A new house in ${name}!`,
  (name) => `Another house in ${name}!`,
  (name) => `${name} gets a windmill!`,
  (name) => `${name} gets lamps!`,
  (name) => `${name} gets a garden!`,
  (name) => `More people in ${name}!`,
  (name) => `New trees in ${name}!`,
  (name) => `Cars in ${name}!`,
  (name) => `A second row in ${name}!`,
  (name) => `${name} is a Big Town!`,
];

const NEXT: readonly string[] = [
  '2 more trips for a windmill!',
  '1 more trip for a windmill!',
  'Next: lamps!',
  'Next: a garden!',
  'Next: more people!',
  'Next: trees!',
  'Next: cars!',
  'Next: a second row!',
  '1 more trip for a Big Town!',
];

export const NO_ROOM_LINE = 'No room yet. Clear a space here.';
export const MAX_LINE_WORDS = 12;

/** What the delivery that made the town's count `count` brought, or that it has no room; `null` past a Big Town. */
export function townNews(name: string, count: number, waiting: boolean): string | null {
  if (waiting) return NO_ROOM_LINE;
  const line = NEWS[count - 1];
  if (!line) return null;
  const said = line(name);
  return said.trim().split(/\s+/).length <= MAX_LINE_WORDS ? said : line('This town');
}

/** The next thing the town will get, or `null` when there is nothing left to name. */
export function townNext(count: number): string | null {
  return NEXT[count - 1] ?? null;
}
