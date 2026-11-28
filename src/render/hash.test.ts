import { describe, expect, it } from 'vitest';
import { hashUnit as viaTrack } from '../track/hash';
import { hashUnit } from './hash';

describe('render hashUnit', () => {
  it('is the same function the track module exports', () => {
    expect(hashUnit).toBe(viaTrack);
  });
});
