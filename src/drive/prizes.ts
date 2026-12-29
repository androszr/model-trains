/**
 * Star prizes, pure: the fixed list, which are open, which is next, what a player's chosen colour is and
 * every line the game says about them. Stars are collected, never spent; a prize once stored as opened
 * stays open whatever the star count says. No DOM, no storage.
 */
export type PrizeKind = 'table' | 'engine' | 'wagons';
export type Part = 'engine' | 'wagons';

export interface Prize {
  /** Stored in the player record: never rename one. */
  readonly id: string;
  readonly stars: number;
  readonly kind: PrizeKind;
  /** The table size a table prize opens: 1 is the second size. */
  readonly step?: number;
  /** A colour prize's colour; the numbers live in the render palette. */
  readonly colour?: string;
}

const table = (step: number, stars: number): Prize => ({ id: `table-${step}`, stars, kind: 'table', step });
const paint = (kind: Part, colour: string, stars: number): Prize => ({ id: `${kind}-${colour}`, stars, kind, colour });

/** After the biggest table, one colour every `LATER_STEP` stars, in this order. */
export const LATER_STEP = 80;
const LATER_START = 180;

const LATER: readonly (readonly [Part, string])[] = [
  ['wagons', 'yellow'],
  ['engine', 'purple'],
  ['wagons', 'green'],
  ['engine', 'orange'],
  ['wagons', 'blue'],
  ['engine', 'pink'],
  ['wagons', 'red'],
  ['engine', 'white'],
  ['wagons', 'orange'],
  ['engine', 'black'],
  ['wagons', 'purple'],
  ['engine', 'gold'],
];

export const PRIZES: readonly Prize[] = [
  table(1, 10),
  paint('engine', 'blue', 25),
  table(2, 50),
  paint('engine', 'red', 90),
  table(3, 140),
  ...LATER.map(([kind, colour], i) => paint(kind, colour, LATER_START + LATER_STEP * i)),
];

/** The choice that means the colour the train came in. */
export const DEFAULT_CHOICE = 'default';

/** Open: reached by the stars, or stored as opened once. Unknown stored ids are ignored. */
export function openedPrizes(stars: number, stored: readonly unknown[]): Prize[] {
  return PRIZES.filter((prize) => prize.stars <= stars || stored.includes(prize.id));
}

/** Reached by the stars and not yet said, in order. */
export function newPrizes(stars: number, stored: readonly unknown[]): Prize[] {
  return PRIZES.filter((prize) => prize.stars <= stars && !stored.includes(prize.id));
}

export function nextPrize(stars: number, stored: readonly unknown[]): Prize | null {
  return PRIZES.find((prize) => prize.stars > stars && !stored.includes(prize.id)) ?? null;
}

/** Where the later colours started when they came every 40 stars, as players may have won them. */
const firstSpacing = (index: number): number => {
  const later = index - (PRIZES.length - LATER.length);
  return later < 0 ? (PRIZES[index]?.stars ?? 0) : LATER_START + 40 * later;
};

/**
 * How full the bar is, 0 to 1, from the threshold before `prize` to its own. A player who kept the prize
 * before without the stars it needs now (won at the closer spacing) fills from where it was won then.
 */
export function barFill(stars: number, prize: Prize): number {
  const index = PRIZES.indexOf(prize) - 1;
  const now = PRIZES[index]?.stars ?? 0;
  const before = stars < now ? firstSpacing(index) : now;
  return Math.min(1, Math.max(0, (stars - before) / (prize.stars - before)));
}

/** The table size the prizes have opened, 0 (the first) to 3. */
export function tableStep(opened: readonly Prize[]): number {
  return opened.reduce((most, prize) => Math.max(most, prize.step ?? 0), 0);
}

export interface Chosen {
  readonly engine: Prize | null;
  readonly wagons: Prize | null;
}

/** The colour prizes the train wears; `null` (an unknown or unopened choice too) is the colour it came in. */
export function chosenPaint(opened: readonly Prize[], chosen: Readonly<Record<string, unknown>>): Chosen {
  const of = (part: Part): Prize | null => opened.find((prize) => prize.kind === part && prize.id === chosen[part]) ?? null;
  return { engine: of('engine'), wagons: of('wagons') };
}

export const SHELF_TITLE = 'My prizes';
export const ALL_WON_LINE = 'Every prize is yours!';
export const HOORAY = 'Hooray!';
export const CLOSE = 'Close';
export const PART_WORDS: Readonly<Record<Part, string>> = { engine: 'Engine', wagons: 'Wagons' };

const NEXT_LINES: Readonly<Record<PrizeKind, string>> = {
  table: 'Next prize: a bigger table',
  engine: 'Next prize: a new engine colour',
  wagons: 'Next prize: a new wagon colour',
};

const WON_LINES: Readonly<Record<PrizeKind, { title: string; line: string | null }>> = {
  table: { title: 'Bigger table!', line: 'Your railways got a bigger table!' },
  engine: { title: 'New engine colour!', line: null },
  wagons: { title: 'New wagon colour!', line: null },
};

export const nextLine = (prize: Prize | null): string => (prize ? NEXT_LINES[prize.kind] : ALL_WON_LINE);

export function toGoLine(stars: number, prize: Prize | null): string {
  if (!prize) return '';
  const left = Math.max(1, prize.stars - stars);
  return left === 1 ? '1 star to go' : `${left} stars to go`;
}

export const wonLines = (prize: Prize): { title: string; line: string | null } => WON_LINES[prize.kind];

/** What a swatch is called: "blue engine", "first engine colour", or with the stars it still needs. */
export function swatchName(part: Part, prize: Prize | null): string {
  if (!prize) return `First ${part === 'engine' ? 'engine' : 'wagon'} colour`;
  return `${prize.colour} ${part}`;
}

export const lockedName = (part: Part, prize: Prize): string => `${swatchName(part, prize)}, at ${prize.stars} stars`;

/** Every line the prizes can say. */
export function allPrizeLines(): string[] {
  const lines = [SHELF_TITLE, ALL_WON_LINE, HOORAY, CLOSE, ...Object.values(PART_WORDS)];
  for (const part of ['engine', 'wagons'] as const) lines.push(swatchName(part, null));
  for (const prize of PRIZES) {
    const won = wonLines(prize);
    lines.push(nextLine(prize), won.title, toGoLine(0, prize), toGoLine(prize.stars - 1, prize));
    if (won.line) lines.push(won.line);
    if (prize.kind !== 'table') lines.push(swatchName(prize.kind, prize), lockedName(prize.kind, prize));
  }
  return lines;
}
