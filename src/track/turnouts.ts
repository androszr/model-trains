/**
 * Turnout settings and the routing rule: which way a train leaves a piece it
 * entered. Pure and renderer-free. Settings live in memory only; nothing here
 * is stored, so every layout opens with every turnout set straight ahead.
 */
import { divergingPort, isTurnout, portsOf } from './pieces';
import type { Heading, Layout, TrackPiece } from './types';

/** The two routes through a turnout: straight across the cell, or the quarter-curve branch. */
export type TurnoutRoute = 'through' | 'diverging';

/** The setting of each turnout, by piece id; a missing id reads as `'through'`. */
export type TurnoutSettings = Readonly<Record<string, TurnoutRoute>>;

/** The ids of every turnout on the layout, in layout order. */
export function turnoutIds(layout: Pick<Layout, 'pieces'>): string[] {
  return layout.pieces.filter((piece) => isTurnout(piece.kind)).map((piece) => piece.id);
}

/** Every turnout set straight ahead; `{}` for a layout without one. */
export function defaultSettings(layout: Pick<Layout, 'pieces'>): TurnoutSettings {
  const settings: Record<string, TurnoutRoute> = {};
  for (const id of turnoutIds(layout)) settings[id] = 'through';
  return settings;
}

/** The setting of turnout `id`, `'through'` when it has none. */
export function settingOf(settings: TurnoutSettings, id: string): TurnoutRoute {
  return settings[id] ?? 'through';
}

/**
 * A new table with turnout `id` flipped. An id the table does not hold gives
 * back the same object, so a stray tap changes nothing.
 */
export function toggleTurnout(settings: TurnoutSettings, id: string): TurnoutSettings {
  if (!Object.prototype.hasOwnProperty.call(settings, id)) return settings;
  return { ...settings, [id]: settings[id] === 'diverging' ? 'through' : 'diverging' };
}

/**
 * The edge a train leaves a piece by after entering through `entry`, or
 * `null` when `entry` is not one of the piece's edges. A straight or curve
 * leaves by its other port. A turnout entered at its toe (the single end)
 * leaves by the way it is set; entered through its through or branch port
 * (a trailing move) it always leaves by the toe, whatever the setting.
 */
export function exitFor(piece: Pick<TrackPiece, 'id' | 'kind' | 'rotation'>, entry: Heading, settings: TurnoutSettings): Heading | null {
  const [first, second] = portsOf(piece);
  if (!isTurnout(piece.kind)) {
    if (entry === first) return second;
    if (entry === second) return first;
    return null;
  }
  const branch = divergingPort(piece);
  if (entry === first) return settingOf(settings, piece.id) === 'diverging' && branch !== undefined ? branch : second;
  if (entry === second || entry === branch) return first;
  return null;
}

/** Which route of a turnout a train takes when it enters through `entry` and leaves through `exit`. */
export function routeOf(piece: Pick<TrackPiece, 'kind' | 'rotation'>, entry: Heading, exit: Heading): TurnoutRoute | null {
  if (!isTurnout(piece.kind)) return null;
  const [toe, through] = portsOf(piece);
  const other = entry === toe ? exit : entry;
  return other === through ? 'through' : 'diverging';
}
