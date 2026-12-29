/**
 * What the My railways screen shows: one card for the ready-made railway and one for each of the player's
 * own, what New railway does, and every line the screen says. Pure: no storage, no DOM.
 */
import { grownLayout } from '../edit/growTable';
import { decodeSavedLayout, sameDrawing } from '../track/savedLayout';
import { TABLE_LADDER } from '../track/tableLadder';
import { railwayThumbnail, type Thumbnail } from '../track/thumbnail';
import type { Layout } from '../track/types';
import { bareRailway, isRailway, MAX_OWN_RAILWAYS, openRailway, type RailwayEntry, type RailwayRecord } from './railwayRecord';

export const SCREEN_TITLE = 'My railways';
export const READY_MADE_LABEL = 'Ready-made';
export const PLAYING_NOW = 'Playing now';
export const NEW_LABEL = 'New railway';
export const GO_BACK_LABEL = 'Go back to my last ride';
export const CANNOT_OPEN_CARD = 'Cannot open. It is still saved.';
export const PICK_TITLE = 'Pick one to replace with a new one.';
export const YES_REPLACE = 'Yes, replace it';
export const NO_KEEP = 'No, keep it';
export const BACK_LABEL = 'Back';
export const LEAVE_QUESTION = 'This one is not saved. Leave it anyway?';
export const YES_LEAVE = 'Yes, leave it';
export const NONE_REPLACEABLE = 'These cannot be replaced.';
export const railwayName = (number: number): string => `Railway ${number}`;
export const replaceQuestion = (label: string): string => `Replace ${label} for good?`;

/** Every line the screen can say. */
export const SCREEN_STRINGS: readonly string[] = [
  SCREEN_TITLE,
  READY_MADE_LABEL,
  PLAYING_NOW,
  NEW_LABEL,
  GO_BACK_LABEL,
  CANNOT_OPEN_CARD,
  PICK_TITLE,
  replaceQuestion(railwayName(MAX_OWN_RAILWAYS)),
  YES_REPLACE,
  NO_KEEP,
  BACK_LABEL,
  LEAVE_QUESTION,
  YES_LEAVE,
  NONE_REPLACEABLE,
];

export type ScreenMode = 'browse' | 'replace';

export interface RailwayCard {
  /** `null` is the ready-made railway; `''` an entry this build cannot even name. */
  id: string | null;
  label: string;
  /** The one on the table. */
  open: boolean;
  state: 'ok' | 'unreadable';
  map: Thumbnail | null;
  /** The stored drawing the picture was made from, `null` for the ready-made one. */
  drawing: string | null;
  /** There is an earlier driven copy that differs from the drawing. */
  canGoBack: boolean;
}

/** Whether the last ride is another drawing; a table a prize has made bigger since is not a difference. */
function differs(ride: Layout, drawing: Layout): boolean {
  const { cols, rows } = drawing.board;
  const step = TABLE_LADDER.findIndex((size) => size.cols === cols && size.rows === rows);
  return !sameDrawing(grownLayout(ride, step), drawing);
}

function ownCard(entry: RailwayEntry, index: number, openId: string | null): RailwayCard {
  const label = railwayName(index + 1);
  const own = isRailway(entry) ? entry : null;
  const opened = own ? openRailway(own) : null;
  const decoded = own ? decodeSavedLayout(own.drawing) : null;
  if (!own || !opened || opened.kind === 'unreadable' || decoded?.kind !== 'layout') {
    return { id: own?.id ?? '', label, open: false, state: 'unreadable', map: null, drawing: own?.drawing ?? null, canGoBack: false };
  }
  return {
    id: own.id,
    label,
    open: own.id === openId,
    state: 'ok',
    map: railwayThumbnail(decoded.layout),
    drawing: own.drawing,
    canGoBack: opened.lastRide !== null && own.lastRide !== own.drawing && differs(opened.lastRide, decoded.layout),
  };
}

/** The ready-made railway first, then the player's own in saved order. `player.openId` marks the open one. */
export function railwayCards(record: RailwayRecord, readyMade: Layout): RailwayCard[] {
  const { openId } = record.player;
  const ready: RailwayCard = {
    id: null,
    label: READY_MADE_LABEL,
    open: openId === null,
    state: 'ok',
    map: railwayThumbnail(readyMade),
    drawing: null,
    canGoBack: false,
  };
  return [ready, ...record.railways.map((entry, index) => ownCard(entry, index, openId))];
}

/** Whether New railway can add or reuse one at once, or the player has to choose which goes. */
export function newTile(record: RailwayRecord): 'new' | 'choose' {
  return bareRailway(record) || record.railways.length < MAX_OWN_RAILWAYS ? 'new' : 'choose';
}

/** Whether a card can be pressed: in replace mode only the player's own readable ones. */
export function canPick(card: RailwayCard, mode: ScreenMode): boolean {
  return card.state === 'ok' && (mode === 'browse' || card.id !== null);
}
