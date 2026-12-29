import { describe, expect, it } from 'vitest';
import { BUFFER_STOP_STAND_OFF } from '../track/constants';
import { COACH_SIZE, trainSpan } from '../track/wagons';
import { fittingWagons, ROOM_TO_MOVE } from './fitTrain';

const ENGINE = 0.8;
const needed = (n: number): number => {
  const span = trainSpan(0, ENGINE, n);
  return span.front - span.rear + 2 * BUFFER_STOP_STAND_OFF + ROOM_TO_MOVE;
};

describe('fittingWagons', () => {
  it('keeps the whole train where there is room', () => {
    expect(fittingWagons(50, 3, ENGINE)).toBe(3);
  });

  it('leaves off the wagons that would not fit', () => {
    for (const n of [1, 2, 3]) {
      expect(fittingWagons(needed(n) + 1e-9, 3, ENGINE)).toBe(n);
      expect(fittingWagons(needed(n) - 0.01, 3, ENGINE)).toBe(n - 1);
    }
  });

  it('fits coaches by their own size: two of them need more line than two wagons', () => {
    const run = needed(2) + 1e-9;
    expect(fittingWagons(run, 2, ENGINE)).toBe(2);
    expect(fittingWagons(run, 2, ENGINE, [COACH_SIZE, COACH_SIZE])).toBe(1);
  });

  it('is the engine alone on the shortest line', () => {
    expect(fittingWagons(1, 3, ENGINE)).toBe(0);
  });
});
