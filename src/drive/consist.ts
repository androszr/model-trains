/**
 * The train's length: pure rules, no DOM. The length changes only while the
 * train stands still, so every coupling is at rest when it does.
 */
import { MAX_WAGON_COUNT, WAGON_COUNT } from '../track/wagons';
import { throttlePhase, type ThrottleState } from './throttle';

export type WagonChange = 'add-wagon' | 'remove-wagon';

export const WAGON_CHANGES: readonly WagonChange[] = ['add-wagon', 'remove-wagon'];

export function asWagonChange(value: unknown): WagonChange | null {
  return WAGON_CHANGES.find((change) => change === value) ?? null;
}

/** The tolerant reader: anything unreadable is the opening length. */
export function clampWagonCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return WAGON_COUNT;
  return Math.min(MAX_WAGON_COUNT, Math.max(0, Math.floor(value)));
}

export function canChangeWagons(throttle: ThrottleState): boolean {
  return throttlePhase(throttle) === 'stopped';
}

export function changeWagons(count: number, change: WagonChange, throttle: ThrottleState): number {
  const current = clampWagonCount(count);
  if (!canChangeWagons(throttle)) return current;
  return clampWagonCount(current + (change === 'add-wagon' ? 1 : -1));
}

export function describeWagons(count: number): string {
  const n = clampWagonCount(count);
  if (n === 0) return 'No wagons';
  return n === 1 ? '1 wagon' : `${n} wagons`;
}
