import { describe, expect, it, vi } from 'vitest';
import { keepTones } from './tones';

function tone() {
  let ended: () => void = () => undefined;
  return { stop: vi.fn(), addEventListener: (_type: 'ended', listener: () => void) => void (ended = listener), end: () => ended() };
}

describe('keepTones', () => {
  it('lets go of a tone that has ended and stops the rest', () => {
    const tones = keepTones();
    const done = tones.keep(tone());
    const running = tones.keep(tone());
    done.end();
    expect(tones.size()).toBe(1);
    tones.stopAll();
    expect(done.stop).not.toHaveBeenCalled();
    expect(running.stop).toHaveBeenCalledTimes(1);
    expect(tones.size()).toBe(0);
  });
});
