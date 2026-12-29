/**
 * Which play is the long form of which, the night's order, and whether the last night passed one.
 * Built-ins only, through `args.mjs`: the night imports it before any package is installed.
 */
import { DEFAULT_SIZES } from './args.mjs';

/** The short play a card plays, and the long one the night plays in its place. */
export const LONG_PLAYS = { fumble: 'fumble-long' };

export const NIGHT_HOUR = 3;
export const NIGHT_MINUTE = 30;

const sizes = () => DEFAULT_SIZES.map(({ width, height }) => `${width}x${height}`);

/** The key of one play in the night's record. */
export const playName = (name, size) => `${name} at ${size}`;

/** The night a moment belongs to: the day of the last 03:30 before it. */
export function nightOf(now) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate(), NIGHT_HOUR, NIGHT_MINUTE);
  if (now < day) day.setDate(day.getDate() - 1);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/**
 * The night's scripts in the order it plays them: a short play whose long form is there is left out
 * (its whole content is in the long one); the long ones first, then the one that has waited longest at
 * either size (never passed before all), then by name. `plays` is the record's, or nothing.
 */
export function nightNames(scripts, plays) {
  const long = new Set(Object.values(LONG_PLAYS));
  const waited = (name) => sizes().map((size) => plays?.[playName(name, size)]?.passed ?? '').sort()[0];
  const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return scripts
    .filter((name) => !scripts.includes(LONG_PLAYS[name]))
    .sort((a, b) => Number(long.has(b)) - Number(long.has(a)) || byName(waited(a), waited(b)) || byName(a, b));
}

/** True only when the night `now` belongs to passed `name` at both sizes on this very play code. Every doubt is false. */
export function passedLastNight({ plays, name, code, now }) {
  if (!code) return false;
  const night = nightOf(now);
  return sizes().every((size) => {
    const play = plays?.[playName(name, size)];
    return Boolean(play) && play.passed === night && play.code === code && !play.broken;
  });
}

/**
 * At a Review & merge or a merge repair, each short play whose long form the last night did not pass is
 * replaced by the long one, once. Elsewhere the names come back as they were. `code` answers the play
 * code of a script.
 */
export function forMerge(names, { env, plays, code, now }) {
  const stamp = env.BOB_COMPANION_ORIGIN ?? '';
  if (!stamp.startsWith('card-review-merge|') && !stamp.startsWith('card-merge-fix|')) return names;
  return [...new Set(names.map((name) => {
    const long = LONG_PLAYS[name];
    return long && !passedLastNight({ plays, name: long, code: code(long), now }) ? long : name;
  }))];
}
