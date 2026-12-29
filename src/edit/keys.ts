/**
 * Which editor action a key press means: B switches editing on and off, 1 to 6
 * pick a tap tool, P and X pick Paint and Erase, D picks Bulldoze, G picks Slope, C picks the Scenery brush, Escape cancels a held Bulldoze box, N picks the Station tool, T flips between the track and the road layer, [ and ] nudge the hill's height. Pure; a real `KeyboardEvent` is accepted structurally.
 */
import { isTypingTarget, type KeyLike } from '../drive/keys';
import { type Tool, TOOLS } from './edit';

export type EditKeyAction = { type: 'toggle' } | { type: 'tool'; tool: Tool } | { type: 'layer' } | { type: 'cancel' } | { type: 'hill-height'; delta: -1 | 1 };

/** `null` for a held-down repeat, a press with Alt, Control or Command, keys typed into a field, and anything else. */
export function editActionForKey(event: KeyLike): EditKeyAction | null {
  if (event.repeat) return null;
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  if (isTypingTarget(event.target)) return null;
  if (event.key === 'b' || event.key === 'B') return { type: 'toggle' };
  if (event.key === 't' || event.key === 'T') return { type: 'layer' };
  if (event.key === 'p' || event.key === 'P') return { type: 'tool', tool: 'paint' };
  if (event.key === 'x' || event.key === 'X') return { type: 'tool', tool: 'erase' };
  if (event.key === 'd' || event.key === 'D') return { type: 'tool', tool: 'bulldoze' };
  if (event.key === 'g' || event.key === 'G') return { type: 'tool', tool: 'slope' };
  if (event.key === 'c' || event.key === 'C') return { type: 'tool', tool: 'scenery' };
  if (event.key === 'Escape') return { type: 'cancel' };
  if (event.key === 'n' || event.key === 'N') return { type: 'tool', tool: 'station' };
  if (/^[1-6]$/.test(event.key)) {
    const tool = TOOLS[Number(event.key) - 1];
    return tool ? { type: 'tool', tool } : null;
  }
  if (event.key === '[') return { type: 'hill-height', delta: -1 };
  if (event.key === ']') return { type: 'hill-height', delta: 1 };
  return null;
}
