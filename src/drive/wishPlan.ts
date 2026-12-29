/**
 * Which wish a railway gets, pure: a ride round with one station, a journey between two with more, or
 * the few words that say what to build. Also who and what is carried, the card's words, when the load
 * gets aboard, how far a ride has really gone, and the wish kept while the player is building. Where
 * STOP counts is `stopZone.ts`; the card's state is `ask.ts`; who the daily visitor is, `visitor.ts`.
 * No randomness; nothing is stored.
 */
import { describeLoad, type GoodsKind } from '../track/goods';
import type { BuildThing } from './buildAsk';
import { MAX_TICKET_CHARS } from './ticketText';
import { takeLine, type VisitorKind, visitorStation } from './visitor';

export type Ride = 'first' | 'own';
export type WishKind = 'ride' | 'journey';
export type LoadKind = 'people' | GoodsKind;
export type BuildReason = 'no_track' | 'no_station' | 'side_line' | 'short_line' | 'none';

export const MAX_WISH_WORDS = 12;
/** The line a ride to the end needs beyond one end of the platform, in squares. */
export const LINE_BEYOND = 3;
/** A ride round is never less than this share of the lap. */
export const LAP_SHARE = 0.75;
/** The train's end has reached the far end of the rails within this. */
export const END_REACH = 1;
export const PEOPLE_WAITING = 4;
export const NAMES = ['Mia', 'Gran', 'Sam', 'Leo'] as const;
export const CRATE_COUNTS = [3, 4, 2] as const;

export const BUILD_LINES = {
  noTrack: 'Lay some track first.',
  noStation: 'Build a station to get a wish.',
  sideLine: 'Put a station on the main line to get a wish.',
  shortLine: 'Make the line longer to get a wish.',
  buildOwn: 'Now build your own!',
} as const;

/** With one station the cheer says what to build next. */
export const SECOND_STATION_LINE = 'Gran lives far away. Build her a station!';

export interface Span {
  readonly start: number;
  readonly end: number;
}

export interface WishStation {
  readonly id: string;
  readonly name: string;
  /** Where its platform lies along the main route; `undefined` on a side line. */
  readonly along: (Span & { readonly length: number }) | undefined;
}

export interface MainLineStation extends WishStation {
  readonly along: Span & { readonly length: number };
}

export interface Wish {
  readonly type: 'wish';
  readonly kind: WishKind;
  /** The pickup; on a ride the same station as `toId`. Empty when the load is aboard from the start. */
  readonly fromId: string;
  readonly toId: string;
  readonly fromName: string;
  readonly toName: string;
  readonly load: LoadKind;
  /** Goods to carry, or people waiting. */
  readonly units: number;
  readonly who: string;
  /** A ride on a line with two ends: to the end and back. */
  readonly open: boolean;
  /** Aboard from the start: the ready-made railway's first ride. */
  readonly preloaded: boolean;
  /** Wishes finished on this table before this one. */
  readonly count: number;
  /** The daily visitor, aboard from the start. */
  readonly visitor?: VisitorKind;
  /** A visitor bound for another station than the one the train stands at. */
  readonly near?: boolean;
  /** The first wish a newly built thing brings (`buildAsk.ts`). */
  readonly fresh?: BuildThing;
}

export interface Build {
  readonly type: 'build';
  readonly reason: BuildReason;
  readonly line: string;
}

export type Plan = Wish | Build;

export interface WishFacts {
  readonly ride: Ride;
  /** The goods yard carries crates only and comes last in the order. */
  readonly yardId: string | undefined;
  /** The track the train drives has somewhere to start. */
  readonly hasTrack: boolean;
  /** The stations on the track the train drives. */
  readonly stations: readonly WishStation[];
  /** How many stations are drawn, on that track or not. */
  readonly drawnStations: number;
  readonly closed: boolean;
  /** Where the main route begins (behind the start of an open one is negative) and how long it is. */
  readonly routeStart: number;
  readonly length: number;
  /** The station the train stands beside. */
  readonly beside: string | undefined;
  /** The station the last wish ended at. */
  readonly arrivedId: string | undefined;
  /** Wishes finished on this table. */
  readonly count: number;
  /** Goods that building has opened, beside crates. */
  readonly loads?: readonly GoodsKind[];
}

/** The wish kept in the page while the player is building; never stored. */
export interface KeptWish {
  readonly fromId: string;
  readonly toId: string;
  readonly kind: WishKind;
  readonly load: LoadKind;
}

export interface WishMemory {
  readonly count: number;
  readonly arrivedId?: string | undefined;
  readonly wish?: KeptWish | undefined;
  /** The train has set off for the kept wish: there is no choosing any more. */
  readonly started?: boolean | undefined;
  /** The player picked the other card for it. */
  readonly switched?: boolean | undefined;
  /** Where the visitor wants to go, once chosen. */
  readonly visitorTo?: string | undefined;
}

export const NO_MEMORY: WishMemory = { count: 0 };

/** The stations the main route passes, in the order it reaches them; the yard comes last. */
export function mainLineStations(stations: readonly WishStation[], yardId?: string): MainLineStation[] {
  return stations
    .filter((s): s is MainLineStation => s.along !== undefined)
    .sort((a, b) => Number(a.id === yardId) - Number(b.id === yardId) || a.along.start - b.along.start);
}

/** The stations on the driven track that the train's main line does not pass. */
export function sideLine(stations: readonly WishStation[]): string[] {
  return stations.filter((s) => !s.along).map((s) => s.id);
}

/** The far end of an open line from a platform, or `null` when neither side has line enough. */
export function farEnd(platform: Span, routeStart: number, length: number): number | null {
  const before = platform.start - routeStart;
  const after = routeStart + length - platform.end;
  if (Math.max(before, after) < LINE_BEYOND - 1e-9) return null;
  return after >= before ? routeStart + length : routeStart;
}

const build = (reason: BuildReason, line: string): Build => ({ type: 'build', reason, line });

const nameAt = (count: number): string => NAMES[count % NAMES.length] ?? NAMES[0];

/** A station's name as the card says it: the ready-made railway's yard is "the Goods Yard". */
function called(facts: WishFacts, station: WishStation): string {
  return facts.ride === 'first' && station.id === facts.yardId ? `the ${station.name}` : station.name;
}

function wish(facts: WishFacts, kind: WishKind, from: MainLineStation, to: MainLineStation, load: LoadKind, count: number): Wish {
  return {
    type: 'wish',
    kind,
    fromId: from.id,
    toId: to.id,
    fromName: called(facts, from),
    toName: called(facts, to),
    load,
    units: load === 'people' ? PEOPLE_WAITING : (CRATE_COUNTS[count % CRATE_COUNTS.length] ?? CRATE_COUNTS[0]),
    who: nameAt(count),
    open: !facts.closed,
    preloaded: false,
    count,
  };
}

/** Crates, and what building has opened. */
const goodsFor = (facts: WishFacts): GoodsKind[] => ['crates', ...(facts.loads ?? []).filter((load) => load !== 'crates')];

/** The next thing for this railway. */
export function nextWish(facts: WishFacts): Plan {
  if (facts.ride === 'first') {
    if (facts.count > 0) return build('none', BUILD_LINES.buildOwn);
    const yard = mainLineStations(facts.stations).find((s) => s.id === facts.yardId);
    if (yard) return { ...wish(facts, 'journey', yard, yard, 'crates', 0), fromId: '', fromName: '', preloaded: true };
  }
  if (!facts.hasTrack) return build('no_track', BUILD_LINES.noTrack);
  if (facts.drawnStations === 0) return build('no_station', BUILD_LINES.noStation);
  const reached = mainLineStations(facts.stations, facts.yardId);
  const only = reached[0];
  if (!only) return build('side_line', BUILD_LINES.sideLine);
  if (reached.length === 1) {
    if (!facts.closed && farEnd(only.along, facts.routeStart, facts.length) === null) return build('short_line', BUILD_LINES.shortLine);
    return wish(facts, 'ride', only, only, 'people', facts.count);
  }
  const found = (id: string | undefined): number => reached.findIndex((s) => s.id === id);
  const at = Math.max(0, found(facts.arrivedId) >= 0 ? found(facts.arrivedId) : found(facts.beside));
  const from = reached[at] ?? only;
  const to = reached[(at + 1) % reached.length] ?? only;
  const yard = from.id === facts.yardId || to.id === facts.yardId;
  if (yard || facts.count % 2 === 0) return wish(facts, 'journey', from, to, yard ? 'crates' : 'people', facts.count);
  // Every other wish is goods, and the goods take turns.
  const goods = goodsFor(facts);
  return wish(facts, 'journey', from, to, goods[Math.floor(facts.count / 2) % goods.length] ?? 'crates', facts.count);
}

/**
 * Everything this railway could be asked now, `nextWish`'s own first: from the same pickup, people or
 * each kind of goods to each other main-line station (crates only to or from the yard). Empty when it can only be
 * told what to build.
 */
export function possibleWishes(facts: WishFacts): Wish[] {
  const plan = nextWish(facts);
  if (plan.type !== 'wish') return [];
  if (plan.kind !== 'journey' || facts.ride === 'first') return [plan];
  const reached = mainLineStations(facts.stations, facts.yardId);
  const from = reached.find((s) => s.id === plan.fromId);
  if (!from) return [plan];
  const others = reached
    .filter((to) => to !== from)
    .flatMap((to) => {
      const yard = from.id === facts.yardId || to.id === facts.yardId;
      const loads: LoadKind[] = yard ? ['crates'] : ['people', ...goodsFor(facts)];
      return loads.map((load) => wish(facts, 'journey', from, to, load, facts.count));
    });
  return [plan, ...others.filter((other) => other.toId !== plan.toId || other.load !== plan.load)];
}

/**
 * The visitor's wish: aboard from the start, to a station a wish could end at (`keptTo` while it still
 * is one). `restingAt` is the station the last wish left the train at, perhaps a little short of its
 * platform: it counts as where the train stands. `null` when this railway has no such station.
 */
export function visitorWish(facts: WishFacts, kind: VisitorKind, today: string, keptTo?: string, restingAt?: string): Wish | null {
  if (!facts.hasTrack || facts.drawnStations === 0) return null;
  const reached = mainLineStations(facts.stations, facts.yardId);
  const only = reached[0];
  if (!only || (reached.length === 1 && !facts.closed && farEnd(only.along, facts.routeStart, facts.length) === null)) return null;
  const ids = reached.map((s) => s.id);
  const toId = keptTo !== undefined && ids.includes(keptTo) ? keptTo : visitorStation(kind, today, ids, restingAt ?? facts.beside);
  const to = reached.find((s) => s.id === toId);
  if (!to) return null;
  return {
    ...wish(facts, 'journey', to, to, 'crates', facts.count),
    fromId: '',
    fromName: '',
    units: 1,
    preloaded: true,
    visitor: kind,
    near: to.id !== facts.beside && to.id !== restingAt,
  };
}

/**
 * The kept wish again, not yet boarded, when its stations are still on the main line and its kind still
 * fits how many there are; else `null`.
 */
export function keptWish(facts: WishFacts, memory: WishMemory): Wish | null {
  const kept = memory.wish;
  if (!kept || facts.ride === 'first' || !facts.hasTrack) return null;
  const reached = mainLineStations(facts.stations, facts.yardId);
  const from = reached.find((s) => s.id === kept.fromId);
  const to = reached.find((s) => s.id === kept.toId);
  if (!from || !to) return null;
  const fits =
    kept.kind === 'ride'
      ? reached.length === 1 && from === to && (facts.closed || farEnd(from.along, facts.routeStart, facts.length) !== null)
      : reached.length > 1 && from !== to;
  return fits ? wish(facts, kept.kind, from, to, kept.load, memory.count) : null;
}

export function keepWish(plan: Wish): KeptWish {
  return { fromId: plan.fromId, toId: plan.toId, kind: plan.kind, load: plan.load };
}

const words = (text: string): number => text.split(/\s+/).filter((word) => word !== '').length;

const FRESH_PREFIX: Readonly<Record<BuildThing, string>> = {
  station2: 'New station! ',
  station3: 'New station! ',
  crossing: 'New road! ',
  trees: 'New trees! ',
  bridge: 'New bridge! ',
};

/** The line fits the ticket: few enough words and letters. */
const fits = (text: string): boolean => words(text) <= MAX_WISH_WORDS && text.length <= MAX_TICKET_CHARS;

/** The line with its station names, or with "the flag" and "the next flag" when they make it too long. */
function short(line: (from: string, to: string) => string, plan: Wish, prefix = ''): string {
  const text = prefix + line(plan.fromName, plan.toName);
  return fits(text) ? text : prefix + line('the flag', plan.kind === 'ride' ? 'the flag' : 'the next flag');
}

/** The card before the load is aboard. */
export function waitingText(plan: Wish): string {
  if (plan.visitor) return takeLine(plan.visitor, plan.toName);
  if (plan.kind === 'ride') return short((from) => `${plan.who} at ${from} wants a ride ${plan.open ? 'to the end' : 'round'}.`, plan);
  const prefix = plan.fresh ? FRESH_PREFIX[plan.fresh] : '';
  const goods = plan.load === 'people' ? null : describeLoad(plan.load, plan.units);
  const text = short((from, to) => (goods === null ? `${plan.who} at ${from} wants to go to ${to}.` : `Take ${goods} from ${from} to ${to}!`), plan, prefix);
  // With the news in front the names can be too long: the pickup goes unsaid, the destination keeps its name.
  const full = prefix + (goods === null ? `${plan.who} at ${plan.fromName} wants to go to ${plan.toName}.` : `Take ${goods} from ${plan.fromName} to ${plan.toName}!`);
  if (prefix !== '' && !fits(full)) {
    const named = prefix + (goods === null ? `${plan.who} wants to go to ${plan.toName}.` : `Take ${goods} to ${plan.toName}!`);
    if (fits(named)) return named;
  }
  if (fits(text)) return text;
  return prefix + (goods === null ? `${plan.who} wants to go to the next flag.` : `Take ${goods} to the next flag!`);
}

/** The card with the load aboard. */
export function carryingText(plan: Wish): string {
  if (plan.visitor) return takeLine(plan.visitor, plan.toName);
  if (plan.kind === 'ride') return plan.open ? `Take ${plan.who} to the end and back!` : `Take ${plan.who} all the way round!`;
  const { load } = plan;
  if (load === 'people') return short((_, to) => `Take ${plan.who} to ${to}!`, plan);
  return short((_, to) => `Take ${describeLoad(load, plan.units)} to ${to}!`, plan);
}

/** People and crates get aboard on the first frame the train stands with any vehicle beside their station. */
export function boards(speed: number, beside: readonly string[], fromId: string, clear: boolean): boolean {
  return clear && speed === 0 && beside.includes(fromId);
}

/**
 * The stations a standing train counts as beside: those with a vehicle at their platform, and the one it
 * has just arrived at, though STOP may have rested it a little short.
 */
export function besideAtRest(beside: readonly string[], restingAt: string | undefined): readonly string[] {
  return restingAt === undefined || beside.includes(restingAt) ? beside : [...beside, restingAt];
}

export interface RideProgress {
  /** Signed squares moved since boarding: going back takes away. */
  readonly net: number;
  /** No vehicle has been beside the platform at some moment since boarding. */
  readonly away: boolean;
  /** The train has reached the far end of an open line while away. */
  readonly farSeen: boolean;
}

export const NO_PROGRESS: RideProgress = { net: 0, away: false, farSeen: false };

export interface RideFrame {
  /** Signed squares moved this frame. */
  readonly moved: number;
  /** Any vehicle is beside the station's platform. */
  readonly beside: boolean;
  /** Squares from the train's nearer end to the far end of an open line; `Infinity` when unknown. */
  readonly toFarEnd: number;
}

export function stepRide(progress: RideProgress, frame: RideFrame): RideProgress {
  const away = progress.away || !frame.beside;
  return {
    net: progress.net + (Number.isFinite(frame.moved) ? frame.moved : 0),
    away,
    farSeen: progress.farSeen || (away && frame.toFarEnd <= END_REACH),
  };
}

export interface RideRules {
  readonly closed: boolean;
  readonly lap: number;
  /** Platform length plus train length: how far a train can move and stay beside the platform. */
  readonly reach: number;
}

/** True once a stop beside the platform would finish the ride. */
export function rideDone(progress: RideProgress, rules: RideRules): boolean {
  if (!progress.away) return false;
  if (!rules.closed) return progress.farSeen;
  return Math.abs(progress.net) >= Math.max(rules.lap - rules.reach, LAP_SHARE * rules.lap) - 1e-9;
}

/** The way the wish is meant to take, for the stars: a lap, out and back, or the shortest way between the two. */
export function plannedDistance(
  plan: Wish,
  stations: readonly WishStation[],
  route: { closed: boolean; start: number; length: number },
): number {
  const from = stations.find((s) => s.id === plan.fromId)?.along;
  const to = stations.find((s) => s.id === plan.toId)?.along;
  if (!from || !to) return Number.POSITIVE_INFINITY;
  if (plan.kind === 'ride') {
    if (route.closed) return route.length;
    const end = farEnd(to, route.start, route.length);
    return end === null ? Number.POSITIVE_INFINITY : 2 * Math.abs(end - to.end);
  }
  const gap = Math.abs(to.end - from.end);
  return route.closed && route.length > 0 ? Math.min(gap % route.length, route.length - (gap % route.length)) : gap;
}

/**
 * Which way a standing train should face for a new wish: forward round a loop, and on a line toward where
 * it has to get to next (on a ride, the far end).
 */
export function onwardDirection(
  plan: Wish,
  stations: readonly WishStation[],
  route: { closed: boolean; start: number; length: number },
  nose: number,
  aboard: boolean,
): 'forward' | 'reverse' {
  if (route.closed) return 'forward';
  const next = stations.find((s) => s.id === (aboard ? plan.toId : plan.fromId))?.along;
  if (!next) return 'forward';
  // The visitor's only station may be the one the train stands at: then it goes the long way, as a ride does.
  if ((plan.kind === 'ride' && aboard) || (plan.visitor && !plan.near)) {
    const end = farEnd(next, route.start, route.length);
    return end !== null && end < next.start ? 'reverse' : 'forward';
  }
  return next.end < nose ? 'reverse' : 'forward';
}
