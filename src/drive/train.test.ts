import { describe, expect, it } from 'vitest';
import { asTrainKind, DEFAULT_TRAIN_KIND, TRAIN_KINDS } from './train';

describe('asTrainKind', () => {
  it('recognises both names', () => {
    expect(asTrainKind('freight')).toBe('freight');
    expect(asTrainKind('passenger')).toBe('passenger');
  });

  it('falls back to freight for anything else', () => {
    for (const value of [undefined, null, '', 'Passenger', 'express', 7, {}]) {
      expect(asTrainKind(value)).toBe('freight');
    }
  });

  it('lists exactly the two kinds', () => {
    expect([...TRAIN_KINDS]).toEqual(['freight', 'passenger']);
  });

  it('starts on freight', () => {
    expect(DEFAULT_TRAIN_KIND).toBe('freight');
  });
});
