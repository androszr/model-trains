/**
 * Build to get a new wish, pure: the things the game asks to have built, what stands on a table already,
 * when to ask and for which, the words, and the wish a newly built thing brings. No tool is locked and
 * nothing here stops the train. No three, no DOM, no randomness.
 */
import { bridgesOf } from '../track/bridges';
import { levelCrossings } from '../track/crossings';
import type { GoodsKind } from '../track/goods';
import { stationCells, stationsOf } from '../track/stations';
import { TOWN_REACH } from '../track/town';
import type { Layout } from '../track/types';
import { SECOND_STATION_LINE, type Wish } from './wishPlan';

/** In the order they are asked, easiest first. */
export const BUILD_THINGS = ['station2', 'station3', 'crossing', 'trees', 'bridge'] as const;
export type BuildThing = (typeof BUILD_THINGS)[number];

/** Deliveries on a railway before the first request, and between one request and the next. */
export const ASK_AFTER = 2;
/** The bridge needs about eleven free straight squares. */
export const BRIDGE_MIN_COLS = 20;

export const ASK_LINES: Readonly<Record<BuildThing, string>> = {
  station2: SECOND_STATION_LINE,
  station3: 'Build one more station for a new wish!',
  crossing: 'Draw a road across your track for milk!',
  trees: 'Plant trees by a station to get logs!',
  bridge: 'Build a bridge over a road for sacks!',
};

/** Which buttons to press, said while building. */
export const HOW_LINES: Readonly<Record<BuildThing, string>> = {
  station2: 'Press Station, then click your track.',
  station3: 'Press Station, then click your track.',
  crossing: 'Press More, then Road. Draw across your track.',
  trees: 'Press Trees. Click beside a station.',
  bridge: 'Draw a road. Then use Slope on the track.',
};

const UNLOCKS: Readonly<Partial<Record<BuildThing, GoodsKind>>> = { crossing: 'milk', trees: 'timber', bridge: 'sacks' };

/** What is kept with a railway. */
export interface Builder {
  /** Everything ever built here; it never shrinks, so Undo and building again earn nothing twice. */
  readonly seen: readonly BuildThing[];
  /** The deliveries there were when the last new thing was seen. */
  readonly since: number;
  /** A new thing whose first wish has not been delivered yet. */
  readonly fresh: BuildThing | null;
}

const isThing = (value: unknown): value is BuildThing => (BUILD_THINGS as readonly unknown[]).includes(value);

/** The stored note; a wrong shape reads as absent and unknown codes are dropped. */
export function readBuilder(value: unknown): Builder | null {
  if (typeof value !== 'object' || value === null) return null;
  const { seen, since, fresh } = value as Record<string, unknown>;
  if (!Array.isArray(seen) || typeof since !== 'number' || !Number.isFinite(since) || since < 0) return null;
  return { seen: [...new Set(seen.filter(isThing))], since: Math.floor(since), fresh: isThing(fresh) ? fresh : null };
}

const near = (a: { col: number; row: number }, b: { col: number; row: number }): boolean =>
  Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row)) <= TOWN_REACH;

/** The ids of the stations with a tree near their platform. */
export function treedStations(drawing: Layout): string[] {
  const trees = drawing.scenery.filter((item) => item.kind === 'tree');
  if (trees.length === 0) return [];
  return stationsOf(drawing)
    .filter((station) => stationCells(drawing, station).some((cell) => trees.some((tree) => near(cell, tree))))
    .map((station) => station.id);
}

/** What is built on this drawing. `mainStations`: the stations the train's main line passes. */
export function builtThings(drawing: Layout, mainStations: number): BuildThing[] {
  const built: Record<BuildThing, boolean> = {
    station2: mainStations >= 2,
    station3: mainStations >= 3,
    crossing: levelCrossings(drawing).length > 0,
    trees: treedStations(drawing).length > 0,
    bridge: bridgesOf(drawing).length > 0,
  };
  return BUILD_THINGS.filter((thing) => built[thing]);
}

export interface Look {
  readonly builder: Builder;
  /** What has just been seen for the first time. */
  readonly added: readonly BuildThing[];
  /** The note has to be written. */
  readonly changed: boolean;
}

/** With nothing stored, what stands already counts as seen: nothing about it is new. */
export function lookAt(stored: Builder | null, built: readonly BuildThing[], deliveries: number): Look {
  if (!stored) return { builder: { seen: [...built], since: 0, fresh: null }, added: [], changed: true };
  const added = built.filter((thing) => !stored.seen.includes(thing));
  const last = added.at(-1);
  if (last === undefined) {
    // Removed before its first wish was delivered: there is no news to tell any more.
    const gone = stored.fresh !== null && !built.includes(stored.fresh);
    return { builder: gone ? { ...stored, fresh: null } : stored, added, changed: gone };
  }
  return { builder: { seen: [...stored.seen, ...added], since: deliveries, fresh: last }, added, changed: true };
}

export interface AskNow {
  readonly deliveries: number;
  readonly mainStations: number;
  readonly cols: number;
}

/** The thing to ask for, or `null`. A request left alone moves on after `ASK_AFTER` more deliveries. */
export function asking(builder: Builder | null, now: AskNow): BuildThing | null {
  if (!builder) return null;
  const waited = now.deliveries - builder.since - ASK_AFTER;
  if (waited < 0) return null;
  const candidates = BUILD_THINGS.filter(
    (thing) => !builder.seen.includes(thing) && (now.mainStations >= 2 || thing === 'station2') && (thing !== 'bridge' || now.cols >= BRIDGE_MIN_COLS),
  );
  return candidates[Math.floor(waited / ASK_AFTER) % Math.max(1, candidates.length)] ?? null;
}

/** Whether `thing`, just built, was the one being asked for before it stood. */
export function wasAsked(before: Builder | null, thing: BuildThing, now: AskNow): boolean {
  // A station's request was made with one station fewer than stand now.
  const mainStations = thing === 'station2' ? 1 : thing === 'station3' ? 2 : now.mainStations;
  return asking(before, { ...now, mainStations }) === thing;
}

/** What stands on the card besides the wish. */
export interface Card {
  /** A wish waits for the train to set off, and no cheer plays. */
  readonly waiting: boolean;
  /** "Welcome back!" is on the card. */
  readonly welcome: boolean;
  /** The card says why building changed the wish. */
  readonly reason: boolean;
}

/** The request shown above the wish. It never stands over the welcome or the reason, which it would hide. */
export function cardRequest(builder: Builder | null, now: AskNow, card: Card): BuildThing | null {
  return card.waiting && !card.welcome && !card.reason ? asking(builder, now) : null;
}

export function unlockedLoads(built: readonly BuildThing[]): GoodsKind[] {
  return built.flatMap((thing) => UNLOCKS[thing] ?? []);
}

const numberOf = (id: string): number => Number(/(\d+)$/.exec(id)?.[1] ?? 0);

/** The station with the highest number: the last one built. */
export function newestStation(ids: readonly string[]): string | undefined {
  return [...ids].sort((a, b) => numberOf(b) - numberOf(a))[0];
}

/**
 * The first wish a new thing brings, out of those that can be asked now; `null` when none fits (one
 * station, or the train stands at the new one), and the thing stays new for later.
 */
export function freshWish(possible: readonly Wish[], fresh: BuildThing, newestStationId: string | undefined, treedStationId: string | undefined): Wish | null {
  const journeys = possible.filter((wish) => wish.kind === 'journey' && !wish.visitor);
  const load = UNLOCKS[fresh];
  const carrying = load ? journeys.filter((wish) => wish.load === load) : journeys.filter((wish) => wish.toId === newestStationId);
  const found = (fresh === 'trees' ? carrying.find((wish) => wish.toId === treedStationId) : undefined) ?? carrying[0];
  return found ? { ...found, fresh } : null;
}

/**
 * Whether delivering `wish` was the first wish of `fresh`, news on it or not: a wish kept over building
 * comes back without the news.
 */
export function delivers(wish: Wish, fresh: BuildThing, newestStationId: string | undefined): boolean {
  return freshWish([wish], fresh, newestStationId, undefined) !== null;
}
