/**
 * The daily visitor and "Welcome back", pure: the days the game has been played, when a visitor is
 * waiting, who it is, where it wants to go and every line said about it. A day is the computer's local
 * `YYYY-MM-DD`; a later string is a later day. A missed visitor comes back, nothing is lost by staying
 * away and a clock set backwards gives no second reward. Imports `src/track/` and types only.
 */
import { hashUnit } from '../track/hash';
import type { Player } from './railwayRecord';
import { MAX_TICKET_CHARS } from './ticketText';

export const VISITORS = ['elephant', 'pumpkin', 'rocket'] as const;
export type VisitorKind = (typeof VISITORS)[number];

export const MAX_VISITOR_WORDS = 12;

/** The part of the player the days and visitors are kept in. */
export type VisitorPlayer = Pick<Player, 'firstDay' | 'lastDay' | 'lastVisitorDate' | 'visitorsDelivered'>;

const two = (n: number): string => String(n).padStart(2, '0');

export function dayKey(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const midnight = (day: string): number => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** A stored day, or `null` for anything that is not a real day written `YYYY-MM-DD`. */
export function readDay(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = new Date(midnight(value));
  return Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === value ? value : null;
}

/** Calendar days from `a` to `b`, over UTC midnights, so daylight saving cannot change it. */
export function daysBetween(a: string, b: string): number {
  return Math.round((midnight(b) - midnight(a)) / 86_400_000);
}

export interface Stamp<P> {
  readonly player: P;
  /** The first opening of a day later than any seen. */
  readonly welcome: boolean;
  readonly daysAway: number;
}

/**
 * The first day only moves back: one stamped while the clock ran ahead would otherwise put every visitor
 * off until that day came.
 */
export function stampDay<P extends VisitorPlayer>(player: P, today: string): Stamp<P> {
  const { firstDay, lastDay } = player;
  const welcome = lastDay !== null && today > lastDay;
  return {
    player: { ...player, firstDay: firstDay !== null && firstDay < today ? firstDay : today, lastDay: lastDay !== null && lastDay > today ? lastDay : today },
    welcome,
    daysAway: welcome ? daysBetween(lastDay, today) : 0,
  };
}

/** Never on the first day of play, and once a day at most. */
export function visitorDue(player: VisitorPlayer, today: string): boolean {
  const { firstDay, lastVisitorDate } = player;
  return firstDay !== null && today > firstDay && (lastVisitorDate === null || today > lastVisitorDate);
}

/** Which visitor is waiting: the count brought so far, so a missed one comes back. */
export function currentVisitor(player: Pick<Player, 'visitorsDelivered'>): VisitorKind {
  return VISITORS[player.visitorsDelivered % VISITORS.length] ?? VISITORS[0];
}

/** The player with today's visitor brought, or `null` when there is none to bring. */
export function markVisitorDelivered<P extends VisitorPlayer>(player: P, today: string): P | null {
  if (!visitorDue(player, today)) return null;
  return { ...player, lastVisitorDate: today, visitorsDelivered: player.visitorsDelivered + 1 };
}

/**
 * Where the visitor wants to go: the same all day, and never the station the train stands at when there
 * is another. `null` when there is no station. Nothing is stored.
 */
export function visitorStation(kind: VisitorKind, today: string, stationIds: readonly string[], standingAt?: string): string | null {
  const others = stationIds.filter((id) => id !== standingAt);
  const pool = others.length > 0 ? others : stationIds;
  return pool[Math.floor(hashUnit(`${today}:${kind}`) * pool.length)] ?? null;
}

const NOUNS: Record<VisitorKind, string> = { elephant: 'elephant', pumpkin: 'pumpkin', rocket: 'rocket' };
const NEWCOMERS: Record<VisitorKind, string> = { elephant: 'An elephant', pumpkin: 'A giant pumpkin', rocket: 'A rocket' };

export const WELCOME_LINE = 'Welcome back!';

const words = (text: string): number => text.split(/\s+/).filter((word) => word !== '').length;

/** The line with the station's name, or with "the flag" when the name makes it too long. */
function named(line: (name: string) => string, name: string): string {
  const text = line(name);
  return words(text) <= MAX_VISITOR_WORDS ? text : line('the flag');
}

export function wantsLine(kind: VisitorKind, to: string): string {
  return named((name) => `${WELCOME_LINE} ${NEWCOMERS[kind]} wants to see ${name}.`, to);
}

export function takeLine(kind: VisitorKind, to: string): string {
  return named((name) => `Take the ${NOUNS[kind]} to ${name}!`, to);
}

export function stationNeededLine(kind: VisitorKind): string {
  return `${WELCOME_LINE} Build a station for the ${NOUNS[kind]}.`;
}

export function pressDriveLine(kind: VisitorKind): string {
  return `${WELCOME_LINE} Press DRIVE to meet the ${NOUNS[kind]}.`;
}

export interface WelcomeCard {
  /** Who is waiting to be brought today. */
  readonly due: VisitorKind | null;
  /** The visitor's wish, when it is the one chosen. */
  readonly visitor: { readonly kind: VisitorKind; readonly to: string } | undefined;
  /** The visitor is on the other card, which was not picked. */
  readonly passedOver: boolean;
  /** The card only says what to build. */
  readonly build: boolean;
  /** What the card says without a welcome. */
  readonly own: string;
}

/**
 * The welcome as the driving card says it, or `null` when the card keeps its own words. "Welcome back!"
 * stands alone only with no visitor due: with one waiting behind another wish it goes in front of that
 * wish's words, and is left out when the two make too long a line.
 */
export function welcomeLine({ due, visitor, passedOver, build, own }: WelcomeCard): string | null {
  if (visitor) return wantsLine(visitor.kind, visitor.to);
  if (passedOver) return null;
  if (!due) return WELCOME_LINE;
  if (build) return stationNeededLine(due);
  const both = `${WELCOME_LINE} ${own}`;
  return words(both) <= MAX_VISITOR_WORDS && both.length <= MAX_TICKET_CHARS ? both : null;
}

export function hereLine(kind: VisitorKind): string {
  return `The ${NOUNS[kind]} is here!`;
}
