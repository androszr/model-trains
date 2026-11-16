import { describe, expect, it } from 'vitest';
import { hashUnit as viaRender } from '../render/hash';
import { hashUnit } from './hash';

describe('hashUnit', () => {
  it('stays in [0, 1)', () => {
    const value = hashUnit('tree-1');
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(1);
  });

  it('is deterministic', () => {
    expect(hashUnit('tree-1')).toBe(hashUnit('tree-1'));
  });

  it('differs by salt and by text', () => {
    expect(hashUnit('tree-1', 1)).not.toBe(hashUnit('tree-1', 2));
    expect(hashUnit('a')).not.toBe(hashUnit('b'));
  });

  it('is the same function the render path re-exports', () => {
    expect(viaRender).toBe(hashUnit);
  });
});
