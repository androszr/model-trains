/** How long a train a short line can take: wagons that would leave it no room to move are left off. Pure. */
import { BUFFER_STOP_STAND_OFF } from '../track/constants';
import { trainSpan, type VehicleSize } from '../track/wagons';

/** The room, in squares, the train still has to move in once it stands on the line. */
export const ROOM_TO_MOVE = 1;

/** The most wagons, at most `wanted`, that leave room on `run` squares of track; 0 when none does. */
export function fittingWagons(run: number, wanted: number, engineLength: number, sizes: readonly VehicleSize[] = []): number {
  for (let n = wanted; n > 0; n -= 1) {
    const span = trainSpan(0, engineLength, n, [], sizes);
    if (span.front - span.rear + 2 * BUFFER_STOP_STAND_OFF + ROOM_TO_MOVE <= run) return n;
  }
  return 0;
}
