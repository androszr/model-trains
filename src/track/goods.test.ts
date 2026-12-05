import { describe, expect, it } from 'vitest';
import { GOODS, GOODS_KINDS, describeLoad, isGoodsKind } from './goods';

describe('goods table', () => {
  it('has four distinct kinds, each with a table row', () => {
    expect(GOODS_KINDS).toEqual(['crates', 'sacks', 'timber', 'milk']);
    expect(new Set(GOODS_KINDS).size).toBe(4);
    for (const kind of GOODS_KINDS) expect(GOODS[kind].unit.length).toBeGreaterThan(0);
  });

  it('describes a load in the singular and the plural for every kind', () => {
    expect(describeLoad('crates', 3)).toBe('3 crates');
    expect(describeLoad('crates', 1)).toBe('1 crate');
    expect(describeLoad('sacks', 4)).toBe('4 sacks');
    expect(describeLoad('sacks', 1)).toBe('1 sack');
    expect(describeLoad('timber', 1)).toBe('1 log');
    expect(describeLoad('timber', 2)).toBe('2 logs');
    expect(describeLoad('milk', 1)).toBe('1 churn');
    expect(describeLoad('milk', 3)).toBe('3 churns');
  });

  it('names a distinct singular and plural for every kind', () => {
    for (const kind of GOODS_KINDS) {
      expect(GOODS[kind].units, kind).not.toBe(GOODS[kind].unit);
      expect(describeLoad(kind, 2)).toBe(`2 ${GOODS[kind].units}`);
    }
    expect(new Set(GOODS_KINDS.map((k) => GOODS[k].units)).size).toBe(4);
  });

  it('accepts the four kinds', () => {
    for (const kind of GOODS_KINDS) expect(isGoodsKind(kind)).toBe(true);
  });

  it('refuses anything else', () => {
    for (const bad of ['coal', '', 3, undefined, null]) expect(isGoodsKind(bad)).toBe(false);
  });
});
