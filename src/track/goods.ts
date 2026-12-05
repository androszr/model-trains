/**
 * The goods table, pure: the four kinds of goods a job can carry, how each is
 * named, singular and plural. The rules (`src/drive/delivery.ts`) and the
 * wagon dresser (`src/render/wagons.ts`) both read it, so the words on screen
 * and the shapes on the wagon cannot disagree. Pay is a game rule and lives in
 * the rules, not here.
 */
export type GoodsKind = 'crates' | 'sacks' | 'timber' | 'milk';

/** The kinds in job order: job `i` carries `GOODS_KINDS[i % 4]`. */
export const GOODS_KINDS: readonly GoodsKind[] = ['crates', 'sacks', 'timber', 'milk'];

export const GOODS: Readonly<Record<GoodsKind, { unit: string; units: string }>> = {
  crates: { unit: 'crate', units: 'crates' },
  sacks: { unit: 'sack', units: 'sacks' },
  timber: { unit: 'log', units: 'logs' },
  milk: { unit: 'churn', units: 'churns' },
};

export interface Load {
  kind: GoodsKind;
  units: number;
}

export function isGoodsKind(x: unknown): x is GoodsKind {
  return typeof x === 'string' && (GOODS_KINDS as readonly string[]).includes(x);
}

/** "3 crates", "1 log". */
export function describeLoad(kind: GoodsKind, units: number): string {
  const words = GOODS[kind];
  return `${units} ${units === 1 ? words.unit : words.units}`;
}
