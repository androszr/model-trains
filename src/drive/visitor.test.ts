import { describe, expect, it } from 'vitest';
import {
  currentVisitor,
  dayKey,
  daysBetween,
  hereLine,
  markVisitorDelivered,
  MAX_VISITOR_WORDS,
  pressDriveLine,
  readDay,
  stampDay,
  stationNeededLine,
  takeLine,
  visitorDue,
  type VisitorPlayer,
  VISITORS,
  visitorStation,
  wantsLine,
  WELCOME_LINE,
  welcomeLine,
} from './visitor';

const fresh: VisitorPlayer = { firstDay: null, lastDay: null, lastVisitorDate: null, visitorsDelivered: 0 };
/** Opens the game on `day`. */
const open = (player: VisitorPlayer, day: string) => stampDay(player, day);
const played = (): VisitorPlayer => open(fresh, '2027-01-04').player;
const brought = (player: VisitorPlayer, day: string): VisitorPlayer => {
  const next = markVisitorDelivered(player, day);
  if (!next) throw new Error('no visitor to bring');
  return next;
};
const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

describe('days', () => {
  it('gives neither a welcome nor a visitor on the first day', () => {
    const first = open(fresh, '2027-01-04');
    expect(first.welcome).toBe(false);
    expect(first.player).toMatchObject({ firstDay: '2027-01-04', lastDay: '2027-01-04' });
    expect(visitorDue(first.player, '2027-01-04')).toBe(false);
  });

  it('gives both on the next day', () => {
    const next = open(played(), '2027-01-05');
    expect(next).toMatchObject({ welcome: true, daysAway: 1 });
    expect(next.player.firstDay).toBe('2027-01-04');
    expect(visitorDue(next.player, '2027-01-05')).toBe(true);
  });

  it('keeps the visitor but says no welcome on a second opening the same day', () => {
    const again = open(open(played(), '2027-01-05').player, '2027-01-05');
    expect(again.welcome).toBe(false);
    expect(visitorDue(again.player, '2027-01-05')).toBe(true);
  });

  it('offers none once delivered that day, and counts a second delivery once', () => {
    const after = brought(open(played(), '2027-01-05').player, '2027-01-05');
    expect(after.visitorsDelivered).toBe(1);
    expect(visitorDue(after, '2027-01-05')).toBe(false);
    expect(markVisitorDelivered(after, '2027-01-05')).toBeNull();
  });

  it('offers the next kind the day after a delivery', () => {
    const after = brought(open(played(), '2027-01-05').player, '2027-01-05');
    expect(visitorDue(after, '2027-01-06')).toBe(true);
    expect(currentVisitor(after)).toBe('pumpkin');
    expect([0, 1, 2, 3].map((n) => currentVisitor({ visitorsDelivered: n }))).toEqual([...VISITORS, 'elephant']);
  });

  it('brings a missed visitor back', () => {
    const missed = open(played(), '2027-01-05').player;
    const later = open(missed, '2027-01-06').player;
    expect(visitorDue(later, '2027-01-06')).toBe(true);
    expect(currentVisitor(later)).toBe(currentVisitor(missed));
  });

  it('gives one visitor after five days away, not five', () => {
    const after = brought(open(played(), '2027-01-05').player, '2027-01-05');
    const back = open(after, '2027-01-10');
    expect(back.daysAway).toBe(5);
    const again = brought(back.player, '2027-01-10');
    expect(again.visitorsDelivered).toBe(2);
    expect(visitorDue(again, '2027-01-10')).toBe(false);
  });

  it('gives nothing with the clock a day or a year back, and keeps the latest day', () => {
    const after = brought(open(played(), '2027-01-05').player, '2027-01-05');
    for (const day of ['2027-01-04', '2026-01-05']) {
      const back = open(after, day);
      expect(back.welcome).toBe(false);
      expect(back.player.lastDay).toBe('2027-01-05');
      expect(visitorDue(back.player, day)).toBe(false);
      expect(markVisitorDelivered(back.player, day)).toBeNull();
    }
  });

  it('still brings a visitor when the first opening was on a clock running ahead', () => {
    const right = open(open(fresh, '2099-01-01').player, '2027-01-04').player;
    expect(visitorDue(right, '2027-01-04')).toBe(false);
    const next = open(right, '2027-01-05').player;
    expect(visitorDue(next, '2027-01-05')).toBe(true);
    expect(next.firstDay).toBe('2027-01-04');
  });

  it('reads a damaged day string as none', () => {
    for (const bad of ['', 'zzzz', '2027-1-5', '2027-13-01', '2027-02-30', '9999-99-99', 20270105, null, undefined]) expect(readDay(bad)).toBeNull();
    expect(readDay('2028-02-29')).toBe('2028-02-29');
  });

  it('writes the local day padded and counts days over month, year and clock changes', () => {
    expect(dayKey(new Date(2027, 0, 4, 23, 59))).toBe('2027-01-04');
    expect(daysBetween('2027-01-31', '2027-02-01')).toBe(1);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(daysBetween('2027-10-30', '2027-11-01')).toBe(2);
  });
});

describe('where it wants to go', () => {
  it('is the same all day', () => {
    const ids = ['a', 'b', 'c'];
    const first = visitorStation('elephant', '2027-01-05', ids);
    expect(ids).toContain(first);
    expect(visitorStation('elephant', '2027-01-05', ids)).toBe(first);
  });

  it('never picks where the train stands while there is another', () => {
    for (let day = 1; day <= 28; day += 1) {
      const key = `2027-02-${String(day).padStart(2, '0')}`;
      expect(visitorStation('rocket', key, ['a', 'b'], 'a')).toBe('b');
    }
    expect(visitorStation('rocket', '2027-02-01', ['a'], 'a')).toBe('a');
  });

  it('is nowhere with no station', () => {
    expect(visitorStation('pumpkin', '2027-01-05', [])).toBeNull();
  });
});

describe('the lines', () => {
  it('says what the plan says', () => {
    expect(wantsLine('elephant', 'Mill Street')).toBe('Welcome back! An elephant wants to see Mill Street.');
    expect(wantsLine('pumpkin', 'Mill Street')).toBe('Welcome back! A giant pumpkin wants to see Mill Street.');
    expect(takeLine('rocket', 'Mill Street')).toBe('Take the rocket to Mill Street!');
    expect(stationNeededLine('elephant')).toBe('Welcome back! Build a station for the elephant.');
    expect(pressDriveLine('elephant')).toBe('Welcome back! Press DRIVE to meet the elephant.');
    expect(hereLine('elephant')).toBe('The elephant is here!');
    expect(WELCOME_LINE).toBe('Welcome back!');
  });

  it('keeps every line to twelve words with a sixteen-character name', () => {
    const names = ['Abcdefghijklmnop', 'A B C D E F G H', 'Old Mill St Park'];
    for (const kind of VISITORS) {
      for (const name of names) {
        const lines = [wantsLine(kind, name), takeLine(kind, name), stationNeededLine(kind), pressDriveLine(kind), hereLine(kind), WELCOME_LINE];
        for (const line of lines) expect(words(line), line).toBeLessThanOrEqual(MAX_VISITOR_WORDS);
      }
    }
  });
});

describe('the welcome on the driving card', () => {
  const card = { due: 'elephant' as const, visitor: undefined, passedOver: false, build: false, own: 'Take 3 crates to the Goods Yard!' };

  it('still says what to do when the visitor waits behind the first ride', () => {
    const line = welcomeLine(card);
    expect(line).toBe('Welcome back! Take 3 crates to the Goods Yard!');
    expect(words(line ?? '')).toBeLessThanOrEqual(MAX_VISITOR_WORDS);
  });

  it('keeps the card\'s own words, with no welcome, when both do not fit', () => {
    expect(welcomeLine({ ...card, own: 'one two three four five six seven eight nine ten eleven' })).toBeNull();
  });

  it('stands alone only with no visitor due', () => {
    expect(welcomeLine({ ...card, due: null })).toBe(WELCOME_LINE);
  });

  it('names the visitor, or the station it needs, and leaves the other card alone', () => {
    expect(welcomeLine({ ...card, visitor: { kind: 'rocket', to: 'Oak Hill' } })).toBe(wantsLine('rocket', 'Oak Hill'));
    expect(welcomeLine({ ...card, build: true })).toBe(stationNeededLine('elephant'));
    expect(welcomeLine({ ...card, passedOver: true })).toBeNull();
  });
});
