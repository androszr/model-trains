import { describe, expect, it } from 'vitest';
import { TOWN_NAMES } from '../edit/buildStation';
import { MAX_STATION_NAME_LENGTH } from '../edit/station';
import { sampleLayout } from '../layouts/sample';
import { GOODS_KINDS } from '../track/goods';
import { stationsOf } from '../track/stations';
import { LINES } from './ask';
import { ASK_LINES, BUILD_THINGS } from './buildAsk';
import { ALONE_WIDTH, BESIDE_WIDTH, fitTicket, MAX_BESIDE_WORDS, MAX_NAME_CHARS, MAX_TICKET_CHARS, MAX_TICKET_WORDS } from './ticketText';
import { hereLine, pressDriveLine, stationNeededLine, takeLine, VISITORS, wantsLine, welcomeLine } from './visitor';
import { changeLine } from './wishChange';
import { BUILD_LINES, carryingText, CRATE_COUNTS, NAMES, PEOPLE_WAITING, waitingText, type Wish, type WishKind } from './wishPlan';

const names = [...new Set([...TOWN_NAMES, ...stationsOf(sampleLayout).map((s) => String(s.name))])];
const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

const wish = (from: string, to: string, extra: Partial<Wish> = {}): Wish => ({
  type: 'wish',
  kind: 'journey',
  fromId: 'a',
  toId: 'b',
  fromName: from,
  toName: to,
  load: 'people',
  units: PEOPLE_WAITING,
  who: 'Gran',
  open: false,
  preloaded: false,
  count: 0,
  ...extra,
});

function wishes(): Wish[] {
  const out: Wish[] = [];
  for (const from of names) {
    for (const to of names) {
      if (from === to) continue;
      for (const who of NAMES) out.push(wish(from, to, { who }));
      for (const load of GOODS_KINDS) for (const units of CRATE_COUNTS) out.push(wish(from, to, { load, units }));
    }
    for (const who of NAMES) for (const open of [false, true]) out.push(wish(from, from, { kind: 'ride', who, open }));
  }
  return out;
}

/** Every line the ticket can say with the game's own station names. */
function ticketLines(): string[] {
  const lines: string[] = [...Object.values(LINES), ...Object.values(BUILD_LINES), ...BUILD_THINGS.map((thing) => ASK_LINES[thing])];
  for (const plan of wishes()) lines.push(waitingText(plan), carryingText(plan));
  for (const thing of BUILD_THINGS) for (const plan of wishes().filter((_, i) => i % 7 === 0)) lines.push(waitingText({ ...plan, fresh: thing }));
  for (const kind of VISITORS) {
    for (const to of names) lines.push(wantsLine(kind, to), takeLine(kind, to));
    lines.push(stationNeededLine(kind), pressDriveLine(kind), hereLine(kind));
  }
  for (const plan of wishes()) {
    for (const own of [waitingText(plan), carryingText(plan)]) {
      const line = welcomeLine({ due: 'elephant', visitor: undefined, passedOver: false, build: false, own });
      if (line) lines.push(line);
    }
  }
  const kinds: readonly WishKind[] = ['journey', 'ride'];
  for (const to of names) {
    for (const before of kinds) {
      for (const after of kinds) {
        for (const load of ['people', ...GOODS_KINDS] as const) {
          for (const aboard of [false, true]) {
            for (const drawn of [['a', 'b'], []]) {
              const line = changeLine({ fromId: 'x', toId: 'y', kind: before, load }, wish(to, to, { kind: after, load }), aboard, drawn);
              if (line) lines.push(line);
            }
          }
        }
      }
    }
  }
  return [...new Set(lines)];
}

describe('the ticket', () => {
  it('says nothing longer than 56 letters or 12 words', () => {
    const long = ticketLines().filter((line) => line.length > MAX_TICKET_CHARS || words(line) > MAX_TICKET_WORDS);
    expect(long).toEqual([]);
  });

  it('beside a second ticket a wish is at most 10 words', () => {
    const long = wishes()
      .flatMap((plan) => [waitingText(plan), carryingText(plan)])
      .filter((line) => words(line) > MAX_BESIDE_WORDS);
    expect([...new Set(long)]).toEqual([]);
  });

  it('writes a short line at 22 px on one row, a longer one at 18 px on two, narrower beside a second ticket', () => {
    expect(fitTicket('Press STOP now!', false)).toMatchObject({ size: 22, rows: 1, maxWidth: ALONE_WIDTH });
    expect(fitTicket('Gran at River Bridge wants to go to Church Lane.', false)).toMatchObject({ size: 18, rows: 2 });
    expect(fitTicket('Take Mia to Oak Hill!', true)).toMatchObject({ maxWidth: BESIDE_WIDTH, smallWords: true });
  });

  it('keeps the small ticket in words for the game’s names, and drops them for a 20-letter one', () => {
    for (const plan of wishes()) expect(fitTicket(waitingText(plan), true).smallWords, waitingText(plan)).toBe(true);
    const long = 'A'.repeat(20);
    expect(long.length).toBeGreaterThan(MAX_NAME_CHARS);
    expect(MAX_NAME_CHARS).toBeGreaterThanOrEqual(MAX_STATION_NAME_LENGTH);
    expect(fitTicket(waitingText(wish(long, 'Oak Hill')), true).smallWords).toBe(false);
    expect(fitTicket(waitingText(wish(long, 'Oak Hill', { load: 'crates', units: 3 })), true).smallWords).toBe(false);
  });
});
