/**
 * The Ideas book, pure: eight things to try, shown one at a time, each paying two stars once when it is
 * driven. An earned idea is its code in `player.stickers`; codes this build does not know are left alone.
 * What counts as done is `ideaWatch.ts`.
 */
import { addStars } from './progress';
import type { RailwayRecord } from './railwayRecord';

export type IdeaCode = 'loop' | 'two_stations' | 'three_stations' | 'side_line' | 'level_crossing' | 'bridge' | 'night_ride' | 'windmill';

export interface Idea {
  /** Stored in the player record: never rename one. */
  readonly code: IdeaCode;
  readonly text: string;
  readonly hint: string;
  /** What its sticker says. */
  readonly short: string;
}

export const IDEA_STARS = 2;

export const IDEAS: readonly Idea[] = [
  { code: 'loop', text: 'Drive all the way round a loop.', hint: 'Join both ends of your track.', short: 'Loop' },
  { code: 'two_stations', text: 'Stop at two stations.', hint: 'Build another station on a long straight.', short: '2 stops' },
  { code: 'three_stations', text: 'Stop at three stations.', hint: 'Build one more station.', short: '3 stops' },
  { code: 'side_line', text: 'Drive down a side line.', hint: 'Draw a branch, then click its points.', short: 'Side line' },
  { code: 'level_crossing', text: 'Drive across a road.', hint: 'Draw a road across your track.', short: 'Crossing' },
  { code: 'bridge', text: 'Drive over a bridge.', hint: 'Draw a road, then raise the track over it.', short: 'Bridge' },
  { code: 'night_ride', text: 'Drive a train at night.', hint: 'Press Day until it says Night.', short: 'Night' },
  { code: 'windmill', text: 'Give a town a windmill.', hint: 'Keep delivering to the same town.', short: 'Windmill' },
];

export const READY_LINE = 'Build your own railway to earn stickers.';
export const ALL_DONE_LINE = 'You did every idea!';

/** What a new sticker's message says, naming the stickers and the stars they brought. */
export function stickerLine(codes: readonly IdeaCode[]): string {
  const names = codes.map((code) => IDEAS.find((idea) => idea.code === code)?.short ?? code);
  const stars = `+${codes.length * IDEA_STARS} stars.`;
  if (names.length === 1) return `${names[0]} sticker! ${stars}`;
  if (names.length === 2) return `${names[0]} and ${names[1]} stickers! ${stars}`;
  return `${names.length} new stickers! ${stars}`;
}

export const toggleLabel = (earned: number): string => `Ideas ${earned} of ${IDEAS.length}`;

const unearned = (stickers: readonly unknown[]): Idea[] => IDEAS.filter((idea) => !stickers.includes(idea.code));

/** How many of the eight are in the book. */
export const earnedCount = (stickers: readonly unknown[]): number => IDEAS.length - unearned(stickers).length;

/** The first unearned idea after passing over `skip` of the unearned ones, wrapping; `null` when all are earned. */
export function nextIdea(stickers: readonly unknown[], skip: number): Idea | null {
  const left = unearned(stickers);
  return left[((skip % left.length) + left.length) % left.length] ?? null;
}

/** Where `code` stands among the unearned ideas, so a shown idea stays shown; `-1` once earned. */
export const skipFor = (stickers: readonly unknown[], code: IdeaCode): number => unearned(stickers).findIndex((idea) => idea.code === code);

/** The sticker and its stars, once: the same record when the sticker is already there. */
export function earnIdea(record: RailwayRecord, code: IdeaCode): RailwayRecord {
  if (record.player.stickers.includes(code)) return record;
  const paid = addStars(record, IDEA_STARS);
  return { ...paid, player: { ...paid.player, stickers: [...paid.player.stickers, code] } };
}
