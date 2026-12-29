/**
 * The Ideas button, its card and the new-sticker message, the DOM side only: the rules are `ideas.ts`.
 * It lives for the page, so a message waiting its turn is not lost when the table starts again.
 */
import { ALL_DONE_LINE, earnedCount, IDEAS, type IdeaCode, nextIdea, READY_LINE, skipFor, stickerLine, toggleLabel } from './ideas';

/** How long a message stays, and the breath before the next one. */
export const NOTE_SECONDS = 5;
export const NOTE_GAP_SECONDS = 0.4;
/** The one word on the tile. */
export const BUTTON_WORD = 'Ideas';

export interface IdeaCardElements {
  readonly toggle: HTMLButtonElement | null;
  readonly label: HTMLElement | null;
  /** "2 of 8", on the open card. */
  readonly count?: HTMLElement | null;
  readonly card: HTMLElement | null;
  readonly text: HTMLElement | null;
  readonly hint: HTMLElement | null;
  /** Eight sticker places, in the ideas' order. */
  readonly slots: readonly HTMLElement[];
  readonly another: HTMLButtonElement | null;
  readonly close: HTMLButtonElement | null;
  readonly note: HTMLElement | null;
}

export interface IdeaSource {
  stickers(): readonly unknown[];
  /** The railway on the table is the player's own. */
  own(): boolean;
}

export interface IdeaSignals {
  onOpened(earned: number): void;
  onSkipped(idea: IdeaCode): void;
}

export interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface IdeaFrame {
  /** Not building. */
  readonly driving: boolean;
  /** A full-screen message is up: the sticker message waits. */
  readonly blocked: boolean;
  /** Where the train is on screen; only asked while the card is open. */
  readonly train: () => ScreenRect | null;
}

export interface IdeaCard {
  /** A sticker was earned: the count and card repaint, and the next message names it. */
  announce(code: IdeaCode): void;
  /** True on the frame a new message appears, for the chime. */
  frame(dt: number, now: IdeaFrame): boolean;
  dispose(): void;
}

const overlaps = (a: ScreenRect, b: ScreenRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

export function attachIdeaCard(el: IdeaCardElements, source: IdeaSource, signals: IdeaSignals): IdeaCard {
  let skip = 0;
  let shown: IdeaCode | null = null;
  let paintedOwn = false;
  /** The open card has been clear of the train, so the train running into it may shut it. */
  let beenClear = false;
  /** Stickers not yet said, and those the message being shown names. */
  let waiting: IdeaCode[] = [];
  let saying: IdeaCode[] = [];
  /** Seconds the message has been up; negative is the breath before it. */
  let up = 0;
  let chimed = false;

  const render = (): void => {
    const stickers = source.stickers();
    const own = source.own();
    paintedOwn = own;
    const kept = shown === null ? -1 : skipFor(stickers, shown);
    if (kept >= 0) skip = kept;
    const idea = own ? nextIdea(stickers, skip) : null;
    shown = idea?.code ?? shown;
    const earned = earnedCount(stickers);
    if (el.label) el.label.textContent = BUTTON_WORD;
    el.toggle?.setAttribute('aria-label', toggleLabel(earned));
    if (el.count) el.count.textContent = `${earned} of ${IDEAS.length}`;
    if (el.text) el.text.textContent = !own ? READY_LINE : (idea?.text ?? ALL_DONE_LINE);
    if (el.hint) {
      el.hint.textContent = idea?.hint ?? '';
      el.hint.hidden = idea === null;
    }
    if (el.another) el.another.hidden = idea === null || IDEAS.length - earned < 2;
    el.slots.forEach((slot, i) => {
      const got = IDEAS[i] !== undefined && stickers.includes(IDEAS[i].code);
      slot.textContent = got ? (IDEAS[i]?.short ?? '') : '';
      slot.dataset.got = String(got);
      slot.setAttribute('aria-label', got ? `Sticker: ${IDEAS[i]?.short}` : 'No sticker yet');
      slot.setAttribute('title', got ? (IDEAS[i]?.short ?? '') : 'No sticker yet');
    });
  };

  const isOpen = (): boolean => el.card !== null && !el.card.hidden;
  const setOpen = (open: boolean): void => {
    if (!el.card || open === isOpen()) return;
    el.card.hidden = !open;
    beenClear = false;
    el.toggle?.setAttribute('aria-expanded', String(open));
  };
  // A clicked button keeps the focus, and a focused button swallows Space, the stop key.
  const release = (event: MouseEvent): void => {
    if (event.detail > 0 && event.currentTarget) (event.currentTarget as HTMLElement).blur();
  };
  const onToggle = (event: MouseEvent): void => {
    release(event);
    const open = !isOpen();
    if (open) render();
    setOpen(open);
    if (open) signals.onOpened(earnedCount(source.stickers()));
  };
  const onAnother = (event: MouseEvent): void => {
    release(event);
    const passed = nextIdea(source.stickers(), skip);
    if (!passed) return;
    skip += 1;
    shown = null;
    render();
    signals.onSkipped(passed.code);
  };
  const onClose = (event: MouseEvent): void => {
    release(event);
    setOpen(false);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !isOpen()) return;
    event.preventDefault();
    setOpen(false);
  };
  el.toggle?.addEventListener('click', onToggle);
  el.another?.addEventListener('click', onAnother);
  el.close?.addEventListener('click', onClose);
  window.addEventListener('keydown', onKey);
  render();

  // The open card moves to the other side rather than lie over the train, and shuts when neither side is free.
  // Pressed open with neither side free (a phone's width), it stays until the train has been clear of it:
  // a press must show something.
  const keepClear = (train: ScreenRect): void => {
    const card = el.card;
    if (!card) return;
    const covering = (): boolean => overlaps(card.getBoundingClientRect(), train);
    const other = (): void => void (card.dataset.side = card.dataset.side === 'right' ? 'left' : 'right');
    if (covering()) {
      other();
      if (covering()) {
        if (beenClear) setOpen(false);
        else other();
        return;
      }
    }
    beenClear = true;
  };

  return {
    announce(code) {
      waiting.push(code);
      render();
    },
    frame(dt, { driving, blocked, train }) {
      if (source.own() !== paintedOwn) render();
      if (!driving) setOpen(false);
      else if (isOpen()) {
        const where = train();
        if (where) keepClear(where);
      }
      if (!el.note) return false;
      // The open card shows the stickers itself and needs the room: the words wait for it to shut.
      if ((saying.length === 0 && waiting.length === 0) || !driving || blocked || isOpen()) {
        el.note.hidden = true;
        // A message cut off is said again from its start, with whatever has arrived since.
        if (up > 0) up = 0;
        waiting = [...saying, ...waiting];
        saying = [];
        return false;
      }
      up += Number.isFinite(dt) && dt > 0 ? dt : 0;
      if (up < 0) return false;
      if (saying.length === 0) saying = waiting.splice(0);
      if (up >= NOTE_SECONDS) {
        saying = [];
        up = -NOTE_GAP_SECONDS;
        chimed = false;
        el.note.hidden = true;
        return false;
      }
      const line = stickerLine(saying);
      if (el.note.textContent !== line) el.note.textContent = line;
      el.note.hidden = false;
      const first = !chimed;
      chimed = true;
      return first;
    },
    dispose() {
      el.toggle?.removeEventListener('click', onToggle);
      el.another?.removeEventListener('click', onAnother);
      el.close?.removeEventListener('click', onClose);
      window.removeEventListener('keydown', onKey);
    },
  };
}
