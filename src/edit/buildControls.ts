/**
 * The DOM adapter for the building screen: the strip under the table with its sets of pieces, the picked
 * station's tag in the message's place and the drawn-hand hint. It holds no rule (those are
 * `buildRow.ts`) and calls the same handlers as the old editor panel. Every text write is `textContent`.
 */
import { choiceSettings, type DriveState, type RowChoice, stripSet } from './buildRow';
import type { EditHandlers } from './controls';
import type { Layer, Tool } from './edit';
import type { BrushMode } from './sceneryBrush';
import type { SlopeMode } from './slope';

/** How long a note stands in the picked station's place. */
export const NOTE_MS = 3000;
/** A message longer than this is set smaller, on two rows. */
const ONE_ROW_CHARS = 30;

export interface BuildElements {
  /** The whole strip; its buttons carry `data-row`, its sets of pieces `data-sub`. */
  bar: HTMLElement | null;
  message: HTMLElement | null;
  /** The picked station's tag, its name and its two buttons (`data-card="flip"` and `"remove"`). */
  card: HTMLElement | null;
  cardName: HTMLElement | null;
}

export interface BuildHandlers extends Pick<EditHandlers, 'onToggle' | 'onTool' | 'onLayer' | 'onHistory' | 'onSlopeMode' | 'onBrushMode' | 'onBrushSize' | 'onFlipStation' | 'onRemoveStation'> {
  /** Back to the view of the whole table. */
  onWholeTable(): void;
  /** One arrow press: a step east (`dx` 1) or south (`dz` 1). */
  onMoveView(dx: -1 | 0 | 1, dz: -1 | 0 | 1): void;
}

export interface BuildView {
  editing: boolean;
  tool: Tool;
  layer: Layer;
  brushMode: BrushMode;
  slopeMode: SlopeMode;
  message: string;
  canUndo: boolean;
  canRedo: boolean;
  drive: DriveState;
  bigTable: boolean;
  /** The picked station's name, `null` with none picked. */
  station: string | null;
}

export interface BuildControls {
  render(view: BuildView): void;
  dispose(): void;
}

const ARROWS: Record<string, [-1 | 0 | 1, -1 | 0 | 1]> = { 'view-left': [-1, 0], 'view-right': [1, 0], 'view-up': [0, -1], 'view-down': [0, 1] };
const CHOICE_NAMES: readonly string[] = ['track', 'station', 'trees', 'houses', 'rub', 'road', 'slope', 'up', 'down'];

/** The button under the event, if it is one of `root`'s. */
function buttonOf(event: Event, root: HTMLElement | null, attribute: string): HTMLElement | null {
  const target = event.target as { closest?: (selector: string) => HTMLElement | null } | null;
  const button = target?.closest?.(`[${attribute}]`) ?? null;
  return button && root?.contains(button) ? button : null;
}

/** A mouse click leaves the button focused, and a focused button swallows Space, the stop key. */
function release(event: Event, button: HTMLElement): void {
  if ((event as MouseEvent).detail > 0) button.blur();
}

export function attachBuildControls(elements: BuildElements | undefined, handlers: BuildHandlers): BuildControls {
  const { bar = null, message = null, card = null, cardName = null } = elements ?? {};
  let view: BuildView | undefined;
  let moreOpen = false;
  let tableOpen = false;
  /** A button is choosing a tool: that change closes nothing by itself. */
  let choosing = false;
  let said = '';
  let noteUp: ReturnType<typeof setTimeout> | undefined;
  const dropNote = (): void => {
    if (noteUp !== undefined) clearTimeout(noteUp);
    noteUp = undefined;
  };

  const buttons = (): HTMLElement[] => [...(bar?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
  const paint = (): void => {
    const now = view;
    if (!now) return;
    if (bar) bar.hidden = !now.editing;
    if (!now.editing) {
      moreOpen = false;
      tableOpen = false;
      dropNote();
      said = '';
      if (card) card.hidden = true;
      return;
    }
    if (message && message.textContent !== now.message) {
      message.textContent = now.message;
      message.dataset.size = now.message.length > ONE_ROW_CHARS ? '18' : '20';
    }
    if (now.message !== said) {
      said = now.message;
      dropNote();
      if (said !== '') {
        noteUp = setTimeout(() => {
          noteUp = undefined;
          paint();
        }, NOTE_MS);
      }
    }
    const pressed: Record<string, boolean> = {
      track: now.tool === 'paint' && now.layer === 'track',
      station: now.tool === 'station',
      decorate: now.tool === 'scenery',
      trees: now.tool === 'scenery' && now.brushMode === 'tree',
      houses: now.tool === 'scenery' && now.brushMode === 'building',
      rub: now.tool === 'erase',
      more: moreOpen,
      road: now.tool === 'paint' && now.layer === 'road',
      slope: now.tool === 'slope',
      up: now.tool === 'slope' && now.slopeMode === 'raise',
      down: now.tool === 'slope' && now.slopeMode === 'lower',
    };
    for (const button of buttons()) {
      const name = button.dataset.row ?? '';
      const on = pressed[name];
      if (on !== undefined) button.setAttribute('aria-pressed', String(on));
      if (name === 'undo') (button as HTMLButtonElement).disabled = !now.canUndo;
      if (name === 'redo') (button as HTMLButtonElement).disabled = !now.canRedo;
      if (name === 'drive') button.dataset.ready = now.drive;
    }
    const shown = stripSet({ tool: now.tool, more: moreOpen, table: tableOpen, bigTable: now.bigTable });
    for (const sub of bar?.querySelectorAll<HTMLElement>('[data-sub]') ?? []) sub.hidden = sub.dataset.sub !== shown;
    const named = now.tool === 'station' && now.station !== null;
    const tagged = named && noteUp === undefined;
    if (card) card.hidden = !tagged;
    if (named && cardName && cardName.textContent !== now.station) cardName.textContent = now.station;
    // The tag stands in the message's place, and an empty message is no card at all.
    if (message) message.hidden = tagged || now.message === '';
  };

  const choose = (choice: RowChoice): void => {
    const picked = choiceSettings(choice);
    choosing = true;
    if (picked.brushMode) {
      handlers.onBrushMode?.(picked.brushMode);
      handlers.onBrushSize?.('small');
    }
    if (picked.slopeMode) handlers.onSlopeMode?.(picked.slopeMode);
    handlers.onTool(picked.tool);
    if (picked.layer && picked.layer !== view?.layer) handlers.onLayer(picked.layer);
    choosing = false;
  };

  const shownSet = (): string | undefined => [...(bar?.querySelectorAll<HTMLElement>('[data-sub]') ?? [])].find((sub) => !sub.hidden)?.dataset.sub;
  /** The last click swapped the set, so another piece now stands under the pointer. */
  let swapped = false;
  const onBarClick = (event: Event): void => {
    const button = buttonOf(event, bar, 'data-row');
    if (!button) return;
    release(event, button);
    // The second click of a double-click was aimed at the piece that stood there before.
    if (swapped && (event as MouseEvent).detail > 1) return;
    const before = shownSet();
    press(button.dataset.row ?? '');
    swapped = shownSet() !== before;
  };
  const press = (name: string): void => {
    if (name === 'undo' || name === 'redo') handlers.onHistory(name);
    else if (name === 'drive') handlers.onToggle();
    else if (name === 'whole') handlers.onWholeTable();
    else if (ARROWS[name]) handlers.onMoveView(...ARROWS[name]);
    else if (name === 'more') {
      moreOpen = !moreOpen;
      tableOpen = false;
      paint();
    } else if (name === 'table') {
      // A table no bigger than a new one is seen whole at once: there is nowhere to move to.
      if (!view?.bigTable) handlers.onWholeTable();
      else {
        tableOpen = !tableOpen;
        moreOpen = false;
        paint();
      }
    } else if (name === 'tools') {
      moreOpen = false;
      tableOpen = false;
      choose('track');
      paint();
    } else if (name === 'decorate') {
      moreOpen = false;
      choose(view?.brushMode === 'building' ? 'houses' : 'trees');
      paint();
    } else if (CHOICE_NAMES.includes(name)) {
      // Road stays under More; every other choice closes it.
      if (name !== 'road') moreOpen = false;
      choose(name as RowChoice);
      paint();
    }
  };
  const onCardClick = (event: Event): void => {
    const button = buttonOf(event, card, 'data-card');
    if (!button) return;
    release(event, button);
    if (button.dataset.card === 'flip') handlers.onFlipStation();
    else if (button.dataset.card === 'remove') handlers.onRemoveStation();
  };

  bar?.addEventListener('click', onBarClick);
  card?.addEventListener('click', onCardClick);
  return {
    render(next) {
      // A tool picked by its key closes an open set, so that the pieces shown are its own.
      if (!choosing && view && next.tool !== view.tool) {
        moreOpen = false;
        tableOpen = false;
      }
      view = next;
      paint();
    },
    dispose() {
      dropNote();
      bar?.removeEventListener('click', onBarClick);
      card?.removeEventListener('click', onCardClick);
      if (bar) bar.hidden = true;
      if (card) card.hidden = true;
    },
  };
}

/** How long the hand traces its loop. */
export const HINT_MS = 4200;

export interface DrawHint {
  show(): void;
  hide(): void;
}

/** The drawn hand over an empty table: one run, then away; `hide` puts it away at once. */
export function createDrawHint(element: HTMLElement | SVGElement | null): DrawHint {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hide = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    element?.setAttribute('hidden', '');
  };
  return {
    show() {
      hide();
      if (!element) return;
      element.removeAttribute('hidden');
      timer = setTimeout(hide, HINT_MS);
    },
    hide,
  };
}
