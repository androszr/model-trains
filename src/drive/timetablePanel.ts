/**
 * The DOM adapter for the timetable panel: it writes the four readings and the
 * punctuality state word, each only when it changed. It holds no rule — those
 * are `timetable.ts`. Mobile and desktop share it; only the stylesheet differs.
 */
import { nextStopText } from './nextStop';
import { clockText, DEFAULT_TIMETABLE_CONFIG, describeCountdown, punctuality, type TimetableConfig, type TimetableState } from './timetable';

export interface TimetableElements {
  panel: HTMLElement | null;
  /** The whole "Next stop" line; hidden when there is no station to name. */
  stationRow?: HTMLElement | null;
  /** The live region: holds the full "Next stop: <name>". */
  station?: HTMLElement | null;
  /** The visible name beside the "Next stop:" label; the live `station` carries the full wording. */
  stationName?: HTMLElement | null;
  next: HTMLElement | null;
  waiting: HTMLElement | null;
  carried: HTMLElement | null;
  punctuality: HTMLElement | null;
}

export interface TimetablePanel {
  render(state: TimetableState, config?: TimetableConfig, stationName?: string): void;
  dispose(): void;
}

export const NO_TIMETABLE_ELEMENTS: TimetableElements = { panel: null, next: null, waiting: null, carried: null, punctuality: null };

export function attachTimetablePanel(elements: TimetableElements): TimetablePanel {
  const shown = new Map<string, string>();
  const write = (key: string, target: HTMLElement | null, text: string): void => {
    if (!target || shown.get(key) === text) return;
    shown.set(key, text);
    target.textContent = text;
  };
  return {
    render(state, config = DEFAULT_TIMETABLE_CONFIG, stationName) {
      const name = stationName ?? '';
      write('station', elements.station ?? null, nextStopText(stationName));
      write('stationName', elements.stationName ?? null, name);
      if (elements.stationRow && shown.get('row') !== name) {
        shown.set('row', name);
        elements.stationRow.hidden = name === '';
        elements.stationRow.title = nextStopText(stationName);
      }
      const how = punctuality(state, config);
      write('next', elements.next, describeCountdown(state, config));
      write('waiting', elements.waiting, String(state.waiting));
      write('carried', elements.carried, String(state.carried));
      write('punctuality', elements.punctuality, how.state === 'due' ? 'Due' : how.state === 'on-time' ? 'On time' : `Late by ${clockText(how.lateBy)}`);
      if (elements.panel && shown.get('state') !== how.state) {
        shown.set('state', how.state);
        elements.panel.dataset.state = how.state;
      }
    },
    // No listeners today; kept so every adapter disposes the same way.
    dispose() {},
  };
}
