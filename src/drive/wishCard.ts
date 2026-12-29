/**
 * The one card while driving, pure: the one thing to do, in a few simple words. With a delivery job it
 * follows the job; without one it sends the train to a station, and on a table with none asks for one.
 * Never empty, never coins, never more than `MAX_WISH_WORDS` words.
 */
import { describeLoad } from '../track/goods';
import type { DeliveryState } from './delivery';

export type WishKind = 'pick_up' | 'loading' | 'take' | 'unloading' | 'build_station' | 'drive_to' | 'arrived';

export interface Wish {
  readonly kind: WishKind;
  readonly text: string;
}

export interface WishInput {
  readonly delivery: DeliveryState | null;
  /** The goods yard is "the Goods Yard"; every other station goes by its name alone. */
  readonly yardId: string | undefined;
  /** The station to drive to when there is no job; `undefined` on a table with no station. */
  readonly firstName: string | undefined;
  /** The station the standing train is beside. */
  readonly besideName: string | undefined;
}

export const MAX_WISH_WORDS = 12;

const words = (text: string): number => text.split(/\s+/).filter((word) => word !== '').length;

/** The line with the station's name, or with "the station" when the name makes it too long to read. */
function named(line: (place: string) => string, place: string): string {
  const text = line(place);
  return words(text) <= MAX_WISH_WORDS ? text : line('the station');
}

export function wishLine({ delivery, yardId, firstName, besideName }: WishInput): Wish {
  if (delivery) {
    const { job, run, phase } = delivery;
    const load = describeLoad(job.kind, job.units);
    const place = (id: string): string => {
      const name = run.stops.find((stop) => stop.id === id)?.name || 'the station';
      return id === yardId ? `the ${name}` : name;
    };
    switch (phase) {
      case 'awaiting-pickup':
        return { kind: 'pick_up', text: named((at) => `Get ${load} at ${at}!`, place(job.fromId)) };
      case 'loading':
        return { kind: 'loading', text: `Loading ${load}…` };
      case 'carrying':
        return { kind: 'take', text: named((to) => `Take ${load} to ${to}!`, place(job.toId)) };
      case 'unloading':
        return { kind: 'unloading', text: `Unloading ${load}…` };
    }
  }
  if (besideName) return { kind: 'arrived', text: named((at) => `You are at ${at}!`, besideName) };
  if (firstName) return { kind: 'drive_to', text: named((to) => `Press GO and drive to ${to}!`, firstName) };
  return { kind: 'build_station', text: 'Build a station!' };
}
