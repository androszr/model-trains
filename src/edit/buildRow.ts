/**
 * The building row's rules, pure: what each button picks, which keys still work while building, whether
 * DRIVE can be pressed or glows, whether the table is big, and the one short line shown under the table.
 * No three, no DOM.
 */
import { stationsOf } from '../track/stations';
import { NO_TRACK_NOTE, tidyCopy } from '../track/tidyCopy';
import type { Layout } from '../track/types';
import { NOTHING_TO_CLEAR_NOTE } from './bulldoze';
import { EMPTY_BOARD_LINE, type Layer, NO_START_LINE, type Tool } from './edit';
import { LOOP_MESSAGE, NEARLY_MESSAGE } from './loopCheck';
import { CODED_NOTES } from './noteCodes';
import { ROAD_ON_RAIL_NOTE, TURN_BOTH_HINT } from './paint';
import { type BrushMode, NOTHING_TO_PLANT_NOTE } from './sceneryBrush';
import { ENDS_APART_NOTE, ROAD_SLOPE_HINT, SLOPE_HINT, type SlopeMode, TOP_NOTE } from './slope';
import { MOVE_HINT, NO_ROOM_NOTE, PLATFORM_BROKEN_NOTE, STATION_HINT } from './station';
import { NEW_TABLE } from './buildStation';

export type RowChoice = 'track' | 'station' | 'trees' | 'houses' | 'rub' | 'road' | 'slope' | 'up' | 'down';

export interface ChoiceSettings {
  tool: Tool;
  /** `null` leaves the setting as it is. */
  layer: Layer | null;
  brushMode: BrushMode | null;
  slopeMode: SlopeMode | null;
}

const settings = (tool: Tool, layer: Layer | null = null, brushMode: BrushMode | null = null, slopeMode: SlopeMode | null = null): ChoiceSettings => ({ tool, layer, brushMode, slopeMode });

const CHOICES: Record<RowChoice, ChoiceSettings> = {
  track: settings('paint', 'track'),
  station: settings('station', 'track'),
  trees: settings('scenery', 'track', 'tree'),
  houses: settings('scenery', 'track', 'building'),
  rub: settings('erase', 'track'),
  road: settings('paint', 'road'),
  slope: settings('slope', 'track'),
  up: settings('slope', null, null, 'raise'),
  down: settings('slope', null, null, 'lower'),
};

export const choiceSettings = (choice: RowChoice): ChoiceSettings => CHOICES[choice];

/** The tools the row offers; a key for any other does nothing while building. */
const ROW_TOOLS: readonly Tool[] = ['paint', 'station', 'scenery', 'erase', 'slope'];

/** `'layer'` is T, refused: nothing in the row would look pressed. Road has its button under More. */
export const keyAllowed = (key: Tool | 'layer'): boolean => key !== 'layer' && ROW_TOOLS.includes(key);

/** Whether a click is also a tap for `tool`. Rub out works by its stroke alone, which keeps the hill and what is under it. */
export const tapActs = (tool: Tool): boolean => tool !== 'erase';

/** Which pieces stand in the strip beside Undo and Redo. */
export type StripSet = 'main' | 'trees' | 'more' | 'slope' | 'table';

export interface StripState {
  tool: Tool;
  /** More was pressed and nothing has closed it. */
  more: boolean;
  /** Table was pressed, on a table big enough to move about on. */
  table: boolean;
  bigTable: boolean;
}

export function stripSet({ tool, more, table, bigTable }: StripState): StripSet {
  if (table && bigTable) return 'table';
  if (more) return 'more';
  if (tool === 'slope') return 'slope';
  return tool === 'scenery' ? 'trees' : 'main';
}

/** `glow`: the railway the train drives has a loop and a station. `blocked`: there is no track, the one time DRIVE waits. */
export type DriveState = 'blocked' | 'ready' | 'glow';

export function driveState(layout: Layout): DriveState {
  const copy = tidyCopy(layout);
  if (!copy) return 'blocked';
  return copy.closed && stationsOf(copy.layout).length > 0 ? 'glow' : 'ready';
}

/** True on a table bigger than a new one: the row then also moves the view. */
export const isBigTable = (board: Layout['board']): boolean => board.cols > NEW_TABLE.cols || board.rows > NEW_TABLE.rows;

export const DRAW_LINE = 'Hold and drag to lay track.';
export const STATION_LINE = 'Click here to build a station.';
export const LAY_TRACK_LINE = NO_TRACK_NOTE;
export const RED_LINE = 'Red squares are not right. DRIVE still works.';
export const UNKNOWN_LINE = "That can't go there.";
export const MAX_MESSAGE_WORDS = 12;

/** Longer notes, said shorter. */
const SHORTER = new Map<string, string>([
  [EMPTY_BOARD_LINE, LAY_TRACK_LINE],
  [NO_START_LINE, LAY_TRACK_LINE],
  ['Fix these before the train can come back.', RED_LINE],
  [STATION_HINT, 'Click a lit square to build a station.'],
  [MOVE_HINT, STATION_LINE],
  [ENDS_APART_NOTE, 'Those ends are too far apart. Drag further.'],
  [TOP_NOTE, "It can't go higher. Drag further."],
  [PLATFORM_BROKEN_NOTE, "This station's platform can't change."],
  [ROAD_ON_RAIL_NOTE, 'A road must cross track straight, without pavements.'],
]);

/** Notes that are short enough as they are. */
const KNOWN = new Set<string>([
  ...CODED_NOTES,
  TURN_BOTH_HINT,
  LOOP_MESSAGE,
  NEARLY_MESSAGE,
  NOTHING_TO_CLEAR_NOTE,
  NOTHING_TO_PLANT_NOTE,
  NO_ROOM_NOTE,
  SLOPE_HINT,
  ROAD_SLOPE_HINT,
  DRAW_LINE,
  STATION_LINE,
  LAY_TRACK_LINE,
  RED_LINE,
  UNKNOWN_LINE,
  'Nothing new to lay here.',
]);

const words = (text: string): number => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

/** A count line from a held stroke, slope or brush, without its reason; a brush's keeps the reason. */
function countLine(note: string): string | null {
  const blocked = /(\d+) squares? can't (be built|slope|take one|take them)/.exec(note);
  if (blocked) {
    const [, n] = blocked;
    const reason = /take one: (.+)$/.exec(note)?.[1];
    if (reason) return `Red ${n === '1' ? 'square' : 'squares'}: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`;
    const what = blocked[2] === 'be built' ? "can't be built" : blocked[2] === 'slope' ? "can't slope" : "can't take one";
    return `${n} ${n === '1' ? 'square' : 'squares'} ${what}.`;
  }
  const bridge = /^Too short to clear the/.test(note);
  if (bridge) return 'Draw a longer straight for a bridge.';
  const counted = /^(Laying|Planting|Placing|Raising|Lowering|Flattening) \d+ [a-z]+/.exec(note);
  if (counted) return `${counted[0]}.`;
  if (/ will be removed\.$/.test(note)) return 'Those will be removed.';
  return null;
}

/** `note` in at most twelve words; `''` for no note. */
export function shortMessage(note: string | null | undefined): string {
  if (!note) return '';
  const shorter = SHORTER.get(note);
  if (shorter) return shorter;
  if (KNOWN.has(note) && words(note) <= MAX_MESSAGE_WORDS) return note;
  return countLine(note) ?? UNKNOWN_LINE;
}

export interface MessageState {
  note: string | null;
  tool: Tool;
  hasTrack: boolean;
  /** How many squares a station fits on; `null` while they are still being searched for. */
  spots: number | null;
  /** A station already stands on the table. */
  hasStation: boolean;
  /** The checker has a complaint about the table. */
  hasIssues: boolean;
  /** Which buttons to press for what the game has asked to have built. */
  ask?: string | undefined;
}

/** The one line under the table. */
export function rowMessage(state: MessageState): string {
  if (state.note) return shortMessage(state.note);
  // With no track DRIVE waits, so the line about red squares is only said once there is some.
  if (state.hasIssues && state.hasTrack) return RED_LINE;
  if (state.ask && state.hasTrack && state.tool !== 'station') return state.ask;
  if (state.tool === 'station') return !state.hasTrack ? LAY_TRACK_LINE : state.spots === 0 ? NO_ROOM_NOTE : state.hasStation ? '' : STATION_LINE;
  if (state.tool === 'paint' && !state.hasTrack) return DRAW_LINE;
  return '';
}
