import { describe, expect, it } from 'vitest';
import { createRideHold } from './rideHold';

describe('createRideHold', () => {
  it('gives the view back to the ride after the cheer borrowed it', () => {
    const hold = createRideHold();
    hold.lend();
    expect(hold.on).toBe(false);
    hold.lend();
    hold.giveBack();
    expect(hold.on).toBe(true);
  });

  it('leaves the view with the person who took it, before or during the cheer', () => {
    const before = createRideHold();
    before.take();
    before.lend();
    before.giveBack();
    expect(before.on).toBe(false);
    const during = createRideHold();
    during.lend();
    during.take();
    during.giveBack();
    expect(during.on).toBe(false);
  });
});
