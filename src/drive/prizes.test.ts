import { describe, expect, it } from 'vitest';
import { allPrizeLines, barFill, chosenPaint, newPrizes, nextPrize, openedPrizes, PRIZES, tableStep, toGoLine } from './prizes';

const ids = (stars: number, stored: readonly unknown[] = []): string[] => openedPrizes(stars, stored).map((p) => p.id);

describe('the prize list', () => {
  it('runs table, blue engine, table, red engine, table, then twelve colours 80 apart', () => {
    expect(PRIZES.slice(0, 5).map((p) => [p.id, p.stars])).toEqual([
      ['table-1', 10],
      ['engine-blue', 25],
      ['table-2', 50],
      ['engine-red', 90],
      ['table-3', 140],
    ]);
    const later = PRIZES.slice(5);
    expect(later.map((p) => p.stars)).toEqual(Array.from({ length: 12 }, (_, i) => 180 + 80 * i));
    expect(later.map((p) => p.id)).toEqual(['wagons-yellow', 'engine-purple', 'wagons-green', 'engine-orange', 'wagons-blue', 'engine-pink', 'wagons-red', 'engine-white', 'wagons-orange', 'engine-black', 'wagons-purple', 'engine-gold']);
    expect(new Set(PRIZES.map((p) => p.id)).size).toBe(PRIZES.length);
  });

  it.each(PRIZES.map((p) => [p.id, p.stars] as const))('opens %s at %i stars and not one under', (id, stars) => {
    expect(ids(stars - 1)).not.toContain(id);
    expect(ids(stars)).toContain(id);
    expect(nextPrize(stars - 1, [])?.id).toBe(id);
  });

  it('never goes downwards: a stored prize stays with no stars, and unknown ids are ignored', () => {
    expect(ids(0, ['engine-red', 'table-1', 'nothing', 7])).toEqual(['table-1', 'engine-red']);
    expect(nextPrize(0, ['table-1'])?.id).toBe('engine-blue');
    expect(newPrizes(50, ['table-1']).map((p) => p.id)).toEqual(['engine-blue', 'table-2']);
  });

  it('still has a next prize after an hour of 3 stars every 11 seconds', () => {
    const stars = Math.floor((60 * 60) / 11) * 3;
    expect(stars).toBe(981);
    expect(nextPrize(stars, ids(stars))).not.toBeNull();
    expect(nextPrize(1060, [])).toBeNull();
    expect(PRIZES.slice(0, 5).map((p) => p.stars)).toEqual([10, 25, 50, 90, 140]);
  });

  it('fills the bar from the prize before to the next', () => {
    const [first, second] = PRIZES;
    if (!first || !second) throw new Error('no prizes');
    expect(barFill(0, first)).toBe(0);
    expect(barFill(10, first)).toBe(1);
    expect(barFill(10, second)).toBe(0);
    expect(barFill(25, second)).toBe(1);
    expect(toGoLine(6, first)).toBe('4 stars to go');
    expect(toGoLine(9, first)).toBe('1 star to go');
  });

  it('starts the bar again just after a later colour is won', () => {
    for (let i = 5; i < PRIZES.length - 1; i += 1) {
      const won = PRIZES[i];
      if (!won) throw new Error('no prize');
      const next = nextPrize(won.stars, []);
      if (!next) throw new Error('no prize');
      expect(barFill(won.stars, next), won.id).toBe(0);
    }
  });

  it('shows progress to a player who won later colours at the closer spacing', () => {
    const stored = PRIZES.slice(0, 9).map((p) => p.id);
    expect(stored.at(-1)).toBe('engine-orange');
    const next = nextPrize(310, stored);
    if (!next) throw new Error('no prize');
    expect(next.id).toBe('wagons-blue');
    const fills = [310, 340, 380, 419].map((stars) => barFill(stars, next));
    expect(fills[0]).toBeGreaterThan(0);
    expect(fills).toEqual([...fills].sort((a, b) => a - b));
    expect(new Set(fills).size).toBe(fills.length);
    // From the threshold before, at today's spacing, it is measured as everyone's is.
    expect(barFill(460, next)).toBe(0.5);
  });

  it('gives the table size and the chosen colours, a wrong choice being the colour it came in', () => {
    expect([0, 10, 50, 140, 999].map((s) => tableStep(openedPrizes(s, [])))).toEqual([0, 1, 2, 3, 3]);
    const opened = openedPrizes(90, []);
    expect(chosenPaint(opened, { engine: 'engine-blue', wagons: 'wagons-yellow' })).toMatchObject({ engine: { id: 'engine-blue' }, wagons: null });
    expect(chosenPaint(opened, { engine: 'wagons-yellow' }).engine).toBeNull();
    expect(chosenPaint(opened, { engine: 'default' }).engine).toBeNull();
    expect(chosenPaint(opened, { engine: 4 }).engine).toBeNull();
  });

  it('says nothing longer than twelve words', () => {
    for (const line of allPrizeLines()) expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(12);
  });
});
