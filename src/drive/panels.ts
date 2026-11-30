import { defineSlot } from './session';

/** The four on-screen panels that fold to a slim tab. */
export const PANEL_IDS = ['driving', 'train', 'timetable', 'view'] as const;
export type PanelId = (typeof PANEL_IDS)[number];

/** How long a peeking panel waits after the pointer leaves before it folds again. */
export const PEEK_GRACE_SECONDS = 0.25;

export interface PanelState {
  /** Folded to a tab (remembered). */
  collapsed: boolean;
  /** Folded but shown open over the scene for now (never remembered). */
  peeking: boolean;
  hovered: boolean;
  focused: boolean;
  /** A leave has started the grace timer and nothing has cancelled it. */
  graceArmed: boolean;
}

export type PanelEvent = 'toggle' | 'enter' | 'leave' | 'leave-elapsed' | 'focus-in' | 'focus-out' | 'tap-tab' | 'outside-tap';

export function createPanel(collapsed = false): PanelState {
  return { collapsed, peeking: false, hovered: false, focused: false, graceArmed: false };
}

/** Whether the panel's body is showing. */
export function isOpen(state: PanelState): boolean {
  return !state.collapsed || state.peeking;
}

/** The rule book: every transition returns a new state and mutates nothing. */
export function panelEvent(state: PanelState, event: PanelEvent): PanelState {
  switch (event) {
    case 'toggle':
      return { ...state, collapsed: !state.collapsed, peeking: false, graceArmed: false };
    case 'enter':
      return { ...state, hovered: true, graceArmed: false, peeking: state.collapsed };
    case 'leave':
      return { ...state, hovered: false, graceArmed: true };
    case 'leave-elapsed':
      return state.graceArmed && !state.hovered && !state.focused
        ? { ...state, peeking: false, graceArmed: false }
        : { ...state, graceArmed: false };
    case 'focus-in':
      return { ...state, focused: true, peeking: state.collapsed || state.peeking };
    case 'focus-out':
      return { ...state, focused: false, peeking: state.hovered && state.peeking };
    case 'tap-tab':
      return state.collapsed ? { ...state, peeking: true } : { ...state };
    case 'outside-tap':
      return { ...state, peeking: false };
  }
}

/** Which panels are folded, by id; an id that is absent is open. */
export type CollapsedMap = Record<string, boolean>;

export function asCollapsedMap(value: unknown): CollapsedMap | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const map: CollapsedMap = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'boolean') map[key] = entry;
  }
  return map;
}

export const panelsSlot = defineSlot<CollapsedMap>({ key: 'panels', fallback: {}, parse: asCollapsedMap });

export function collapsedFor(map: CollapsedMap, id: string): boolean {
  return map[id] === true;
}

export function withCollapsed(map: CollapsedMap, id: string, collapsed: boolean): CollapsedMap {
  return { ...map, [id]: collapsed };
}
