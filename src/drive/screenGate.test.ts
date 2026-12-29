import { describe, expect, it } from 'vitest';
import { GATE_NOTE_SECONDS, screenGate, STOP_FIRST_LINE } from './screenGate';

describe('the whole-picture screens', () => {
  it('open while the train stands', () => {
    expect(screenGate(false)).toEqual({ open: true });
  });
  it('are refused while it moves, with what to do', () => {
    expect(screenGate(true)).toEqual({ open: false, say: STOP_FIRST_LINE });
    expect(STOP_FIRST_LINE).toBe('Press STOP first.');
    expect(GATE_NOTE_SECONDS).toBe(3);
  });
});
