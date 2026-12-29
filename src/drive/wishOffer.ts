/**
 * The choice between two wishes, pure: which one or two are offered, which is chosen, and the train each
 * one needs. Every offered wish comes from `possibleWishes` (`wishPlan.ts`), so each can be finished. No
 * randomness: the same stars and the same railway offer the same two. Nothing is stored.
 */
import type { GoodsKind, Load } from '../track/goods';
import { WAGON_COUNT } from '../track/wagons';
import type { TrainKind } from './train';
import type { VisitorKind } from './visitor';
import type { WishKind } from './wishPlan';

/** The coaches a load of people pulls; goods pull `WAGON_COUNT` wagons. */
export const COACH_COUNT = 2;

export interface Offerable {
  readonly kind: WishKind;
  readonly fromId: string;
  readonly toId: string;
  readonly load: string;
  readonly visitor?: VisitorKind;
}

export interface WishOffer<W extends Offerable> {
  /** One or two, never two alike. */
  readonly wishes: readonly W[];
  readonly chosen: number;
  /** The player has clicked the other card at some time. */
  readonly switched: boolean;
}

export function wishKey(wish: Offerable): string {
  return `${wish.kind}|${wish.fromId}|${wish.toId}|${wish.load}`;
}

/**
 * At most two of `possible`. `turn` (the stars) rotates through them. Before the first finished wish
 * there is one, the first of the list. The wish just finished is passed over while two others remain.
 */
export function offerWishes<W extends Offerable>(possible: readonly W[], turn: number, justDone: string | undefined, anyFinished: boolean): W[] {
  const unique = possible.filter((wish, i) => possible.findIndex((other) => wishKey(other) === wishKey(wish)) === i);
  const only = unique[0];
  if (!only) return [];
  if (!anyFinished || unique.length === 1) return [only];
  const others = unique.filter((wish) => wishKey(wish) !== justDone);
  const pool = others.length >= 2 ? others : unique;
  const n = Number.isFinite(turn) ? Math.max(0, Math.floor(turn)) : 0;
  const first = pool[n % pool.length] ?? only;
  const rest = pool.filter((wish) => wish !== first);
  const both = rest.filter((wish) => wish.load !== first.load && wish.toId !== first.toId);
  const either = rest.filter((wish) => wish.load !== first.load || wish.toId !== first.toId);
  const from = both.length > 0 ? both : either.length > 0 ? either : rest;
  const second = from[n % from.length];
  return second ? [first, second] : [first];
}

/** A new offer: the first card is chosen. */
export function newOffer<W extends Offerable>(wishes: readonly W[]): WishOffer<W> {
  return { wishes, chosen: 0, switched: false };
}

/**
 * The offer again around a wish kept over building: alone once the train has set off for it, else with
 * it chosen, in the place it had when the same two are offered.
 */
export function keptOffer<W extends Offerable>(wishes: readonly W[], kept: W, started: boolean, switched: boolean): WishOffer<W> {
  if (started || wishes.length < 2) return { wishes: [kept], chosen: 0, switched };
  const at = wishes.findIndex((wish) => wishKey(wish) === wishKey(kept));
  if (at >= 0) return { wishes, chosen: at, switched };
  const other = wishes.find((wish) => wishKey(wish) !== wishKey(kept));
  return { wishes: other ? [kept, other] : [kept], chosen: 0, switched };
}

/** The same offer when the train has set off, or there is no other card there. */
export function pickWish<W extends Offerable>(offer: WishOffer<W>, index: number, started: boolean): WishOffer<W> {
  if (started || index === offer.chosen || !offer.wishes[index]) return offer;
  return { ...offer, chosen: index, switched: true };
}

export interface Dress {
  readonly train: TrainKind;
  /** How many vehicles, before a short line leaves some off. */
  readonly vehicles: number;
  /** What the goods wagons show once it is aboard. */
  readonly load: Load | null;
}

export function dressFor(wish: { kind: WishKind; load: 'people' | GoodsKind; units: number; visitor?: VisitorKind }): Dress {
  if (wish.visitor) return { train: 'freight', vehicles: WAGON_COUNT, load: null };
  if (wish.kind === 'ride' || wish.load === 'people') return { train: 'passenger', vehicles: COACH_COUNT, load: null };
  return { train: 'freight', vehicles: WAGON_COUNT, load: { kind: wish.load, units: wish.units } };
}

export type LoadName = 'people' | 'goods' | 'ride' | 'visitor';

export function loadName(wish: Offerable): LoadName {
  if (wish.visitor) return 'visitor';
  if (wish.kind === 'ride') return 'ride';
  return wish.load === 'people' ? 'people' : 'goods';
}
