/** The pure half of `pnpm play`: sizes, dates, flags, session actions and key names. */

export const DEFAULT_SIZES = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
];
export const MAX_WAIT_SECONDS = 60;
const PROFILE_NAME = /^[A-Za-z0-9_-]{1,40}$/;

export function parseSize(text) {
  const match = /^([1-9]\d{1,3})x([1-9]\d{1,3})$/.exec(text ?? '');
  if (!match) throw new Error(`bad size "${text ?? ''}": write it as WIDTHxHEIGHT, for example 1280x720`);
  return { width: Number(match[1]), height: Number(match[2]) };
}

/** `YYYY-MM-DD` to the moment the game's clock starts: 10:00 local on that day, in seconds since 1970. */
export function parseDate(text) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? '');
  const [year, month, day] = match ? match.slice(1).map(Number) : [];
  const at = match ? new Date(year, month - 1, day, 10) : null;
  if (!at || at.getFullYear() !== year || at.getMonth() !== month - 1 || at.getDate() !== day) {
    throw new Error(`bad date "${text ?? ''}": write a real day as YYYY-MM-DD`);
  }
  return at.getTime() / 1000;
}

export function parseFlags(argv) {
  const flags = { sizes: [], date: undefined, profile: undefined, clear: false, build: true, look: undefined };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--size') flags.sizes.push(parseSize(argv[++i]));
    else if (flag === '--date') {
      flags.date = argv[++i];
      parseDate(flags.date);
    } else if (flag === '--profile') {
      flags.profile = argv[++i];
      if (!PROFILE_NAME.test(flags.profile ?? '')) throw new Error('bad profile name: letters, digits, - and _ only');
    } else if (flag === '--look') {
      flags.look = argv[++i];
      if (!['full', 'laptop', 'plain', 'auto'].includes(flags.look)) throw new Error('bad look: full, laptop, plain or auto');
    } else if (flag === '--clear') flags.clear = true;
    else if (flag === '--no-build') flags.build = false;
    else throw new Error(`unknown flag "${flag}"`);
  }
  return flags;
}

/** Plays at once on the whole Mac, across every folder, and while Dark Army tests a merge. */
export const SHARED_PLACES = 6;
export const MERGE_PLACES = 3;
export const DEFAULT_JOBS = SHARED_PLACES;
export const MAX_JOBS = 16;

/** `pnpm play all`: which scripts (none named: every one), how many at a time, the sizes, and whether to skip. */
export function parseAll(argv) {
  const plan = { names: [], sizes: [], jobs: DEFAULT_JOBS, build: true, skipPassed: false };
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i];
    if (word === '--jobs') {
      plan.jobs = Number(argv[++i]);
      if (!Number.isInteger(plan.jobs) || plan.jobs < 1 || plan.jobs > MAX_JOBS) throw new Error(`--jobs takes a whole number from 1 to ${MAX_JOBS}`);
    } else if (word === '--size') plan.sizes.push(parseSize(argv[++i]));
    else if (word === '--no-build') plan.build = false;
    else if (word === '--skip-passed') plan.skipPassed = true;
    else if (/^[a-z0-9][a-z0-9-]*$/.test(word)) plan.names.push(word);
    else throw new Error(`unknown flag "${word}"`);
  }
  // `--jobs` only lowers: a run never gets more than the shared places.
  plan.jobs = Math.min(plan.jobs, SHARED_PLACES);
  return plan;
}

/** Runs `work` over `items`, at most `jobs` at a time; the answers keep the items' order. */
export async function pool(items, jobs, work) {
  const answers = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      answers[i] = await work(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, worker));
  return answers;
}

const NAMED_KEYS = {
  Space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
  Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  Tab: { key: 'Tab', code: 'Tab', vk: 9 },
  Backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
  Delete: { key: 'Delete', code: 'Delete', vk: 46 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  '+': { key: '+', code: 'Equal', vk: 187, text: '+' },
  '=': { key: '=', code: 'Equal', vk: 187, text: '=' },
  '-': { key: '-', code: 'Minus', vk: 189, text: '-' },
  '[': { key: '[', code: 'BracketLeft', vk: 219, text: '[' },
  ']': { key: ']', code: 'BracketRight', vk: 221, text: ']' },
};

/** What a key called by name sends: `key`, `code`, the Windows key code and the text it types. */
export function keyEvent(name) {
  if (Object.hasOwn(NAMED_KEYS, name ?? '')) return NAMED_KEYS[name];
  if (/^[a-z]$/i.test(name ?? '')) {
    const upper = name.toUpperCase();
    return { key: name, code: `Key${upper}`, vk: upper.charCodeAt(0), text: name };
  }
  if (/^[0-9]$/.test(name ?? '')) return { key: name, code: `Digit${name}`, vk: name.charCodeAt(0), text: name };
  throw new Error(`unknown key "${name ?? ''}"`);
}

function numbers(verb, args, count) {
  if (args.length !== count) throw new Error(`${verb} takes ${count} numbers`);
  return args.map((arg) => {
    const value = typeof arg === 'string' && arg.trim() === '' ? NaN : Number(arg);
    if (!Number.isFinite(value)) throw new Error(`${verb}: "${arg}" is not a number`);
    return value;
  });
}

/** One move of the session. Anything not listed here is refused. */
export function parseAction(words) {
  const [verb, ...args] = words;
  switch (verb) {
    case 'look':
      numbers(verb, args, 0);
      return { verb };
    case 'click':
    case 'rightclick':
    case 'move': {
      const [x, y] = numbers(verb, args, 2);
      return { verb, x, y };
    }
    case 'drag':
    case 'rightdrag': {
      if (args.length < 4 || args.length % 2 !== 0) throw new Error(`${verb} takes two or more points: x1 y1 x2 y2 …`);
      const flat = numbers(verb, args, args.length);
      return { verb, points: Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i], flat[2 * i + 1]]) };
    }
    case 'wheel': {
      const [x, y, amount] = numbers(verb, args, 3);
      return { verb, x, y, amount };
    }
    case 'key':
      if (args.length !== 1) throw new Error('key takes one name');
      keyEvent(args[0]);
      return { verb, name: args[0] };
    case 'wait': {
      const [seconds] = numbers(verb, args, 1);
      if (seconds <= 0 || seconds > MAX_WAIT_SECONDS) throw new Error(`wait takes more than 0 and at most ${MAX_WAIT_SECONDS} seconds`);
      return { verb, seconds };
    }
    default:
      throw new Error(`unknown action "${verb ?? ''}"`);
  }
}

export function gameTime(milliseconds) {
  // Rounded to a whole millisecond first: sixty seconds added up frame by frame land a hair under 60000.
  const seconds = Math.floor(Math.round(milliseconds) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
