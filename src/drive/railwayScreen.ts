/**
 * The DOM adapter for the My railways screen: it draws the cards, asks the two questions and holds back
 * every game key while it is up. A question stands over the list, or by itself over the bright picture. What the cards say is `railwayList.ts`. Every text write is `textContent`.
 * It lives for the page, not for one app.
 */
import {
  BACK_LABEL,
  canPick,
  CANNOT_OPEN_CARD,
  GO_BACK_LABEL,
  NEW_LABEL,
  NO_KEEP,
  NONE_REPLACEABLE,
  PICK_TITLE,
  PLAYING_NOW,
  type RailwayCard,
  replaceQuestion,
  SCREEN_TITLE,
  type ScreenMode,
  YES_REPLACE,
} from './railwayList';

/** Yes stays dead this long: it can stand where the button just pressed stood. */
export const ARM_MS = 700;
const SVG = 'http://www.w3.org/2000/svg';

export interface RailwayScreenElements {
  /** The whole screen, a direct child of the page's body. */
  screen: HTMLElement | null;
  title: HTMLElement | null;
  note: HTMLElement | null;
  list: HTMLElement | null;
  ask: HTMLElement | null;
  question: HTMLElement | null;
  yes: HTMLButtonElement | null;
  no: HTMLButtonElement | null;
  back: HTMLElement | null;
}

export interface RailwayScreenCallbacks {
  onOpen(card: RailwayCard): void;
  onGoBack(card: RailwayCard): void;
  onNew(): void;
  /** The final Yes of the replace question, with the card as it was shown. */
  onReplace(card: RailwayCard): void;
}

export interface RailwayScreen {
  /** `returnTo` gets the focus back on closing: only for a button that was pressed with the keyboard. */
  show(cards: readonly RailwayCard[], mode: ScreenMode, note: string | null, returnTo?: HTMLElement | null): void;
  /** A Yes or No question; from a closed screen it stands alone, and No closes the screen again. */
  ask(question: string, yes: string, onYes: () => void): void;
  hide(): void;
  isOpen(): boolean;
  dispose(): void;
}

export function attachRailwayScreen(elements: RailwayScreenElements, callbacks: RailwayScreenCallbacks): RailwayScreen {
  const { screen, title, note, list, ask, question, yes, no, back } = elements;
  let open = false;
  let answer: (() => void) | null = null;
  /** Whether No goes back to the list; a question asked over a closed screen closes it instead. */
  let listBehind = false;
  let arming: ReturnType<typeof setTimeout> | undefined;
  let opener: HTMLElement | null = null;
  let openCard: HTMLElement | null = null;
  let held: [HTMLElement, boolean][] = [];
  // The page's own buttons keep their icon: only the words are written.
  const word = (element: HTMLElement | null, text: string): void => {
    const label = element?.querySelector<HTMLElement>('.label') ?? element;
    if (label) label.textContent = text;
  };

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };

  const shape = (name: string, className: string, attributes: Record<string, string>): Element => {
    const element = document.createElementNS(SVG, name);
    element.setAttribute('class', className);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };

  const picture = (card: RailwayCard): Element | null => {
    const { map } = card;
    if (!map) return null;
    const drawing = shape('svg', 'railway-map', { viewBox: `0 0 ${map.cols} ${map.rows}`, 'aria-hidden': 'true', focusable: 'false' });
    drawing.append(shape('rect', 'railway-grass', { x: '0', y: '0', width: String(map.cols), height: String(map.rows) }));
    for (const line of map.lines) drawing.append(shape('polyline', 'railway-line', { points: line.map((point) => `${point.x},${point.z}`).join(' ') }));
    const radius = String(Math.max(0.45, map.cols / 45));
    for (const station of map.stations) drawing.append(shape('circle', 'railway-stop', { cx: String(station.x), cy: String(station.z), r: radius }));
    return drawing;
  };

  const button = (className: string, press: () => void): HTMLButtonElement => {
    const element = make('button', className);
    element.type = 'button';
    element.addEventListener('click', (event) => {
      // The second click of a double-click was aimed at what stood there before.
      if (event.detail > 1) return;
      if (event.detail > 0) element.blur();
      press();
    });
    return element;
  };

  const release = (): void => {
    for (const [element, was] of held) element.inert = was;
    held = [];
  };

  const appear = (): void => {
    if (!screen) return;
    if (!open) {
      // Nothing behind the screen can be reached, with Tab either.
      for (const other of Array.from(screen.parentElement?.children ?? []) as HTMLElement[]) {
        if (other === screen) continue;
        held.push([other, other.inert]);
        other.inert = true;
      }
    }
    open = true;
    screen.hidden = false;
  };

  const hide = (): void => {
    if (!open) return;
    open = false;
    answer = null;
    if (arming !== undefined) clearTimeout(arming);
    if (screen) screen.hidden = true;
    release();
    opener?.focus?.();
    opener = null;
  };

  // Behind a question the list stays on view and cannot be pressed; a question asked alone has none.
  const showList = (asking: boolean): void => {
    const shown = !asking || listBehind;
    for (const element of [list, title, back]) {
      if (!element) continue;
      element.hidden = !shown;
      element.inert = asking;
    }
    if (ask) ask.hidden = !asking;
    if (screen) screen.dataset.alone = String(!listBehind);
  };

  const askNow = (text: string, yesLabel: string, onYes: () => void): void => {
    answer = onYes;
    if (question) question.textContent = text;
    if (arming !== undefined) clearTimeout(arming);
    if (yes) {
      word(yes, yesLabel);
      yes.disabled = true;
      arming = setTimeout(() => (yes.disabled = false), ARM_MS);
    }
    word(no, NO_KEEP);
    showList(true);
    no?.focus?.();
  };

  const sayNo = (): void => {
    if (!listBehind) {
      hide();
      return;
    }
    answer = null;
    showList(false);
    openCard?.focus?.();
  };

  const tile = (card: RailwayCard, mode: ScreenMode): HTMLElement => {
    const box = make('div', 'railway-tile');
    const face = button('railway-card', () => {
      if (mode === 'browse') callbacks.onOpen(card);
      else askNow(replaceQuestion(card.label), YES_REPLACE, () => callbacks.onReplace(card));
    });
    face.disabled = !canPick(card, mode);
    if (card.open) face.dataset.open = 'true';
    const drawing = picture(card);
    if (drawing) face.append(drawing);
    face.append(make('span', 'railway-name', card.label));
    if (card.open) face.append(make('span', 'railway-mark', PLAYING_NOW));
    if (card.state === 'unreadable') face.append(make('span', 'railway-broken', CANNOT_OPEN_CARD));
    box.append(face);
    if (mode === 'browse' && card.canGoBack) {
      const earlier = button('railway-ride', () => callbacks.onGoBack(card));
      earlier.textContent = GO_BACK_LABEL;
      box.append(earlier);
    }
    if (card.open) openCard = face;
    return box;
  };

  const onNo = (event: Event): void => {
    if ((event as MouseEvent).detail > 1) return;
    sayNo();
  };
  const onYes = (event: Event): void => {
    if ((event as MouseEvent).detail > 1 || yes?.disabled) return;
    const go = answer;
    hide();
    go?.();
  };
  const onBack = (): void => hide();
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!open) return;
    // Nothing behind the screen hears a key; Tab, Enter and Space still work its own buttons.
    event.stopPropagation();
    if (event.key !== 'Escape') return;
    event.preventDefault();
    if (answer) sayNo();
    else hide();
  };
  no?.addEventListener('click', onNo);
  yes?.addEventListener('click', onYes);
  back?.addEventListener('click', onBack);
  if (screen) window.addEventListener('keydown', onKeyDown, true);

  return {
    show(cards, mode, text, returnTo = null) {
      if (!screen) return;
      opener = returnTo;
      appear();
      answer = null;
      listBehind = true;
      openCard = null;
      const pickable = mode === 'browse' || cards.some((card) => canPick(card, mode));
      const said = pickable ? text : NONE_REPLACEABLE;
      if (title) title.textContent = mode === 'browse' ? SCREEN_TITLE : PICK_TITLE;
      if (note) {
        note.textContent = said ?? '';
        note.hidden = said === null;
      }
      word(back, BACK_LABEL);
      const tiles = cards.map((card) => tile(card, mode));
      if (mode === 'browse') {
        const box = make('div', 'railway-tile');
        const add = button('railway-new', () => callbacks.onNew());
        add.textContent = NEW_LABEL;
        box.append(add);
        tiles.push(box);
      }
      list?.replaceChildren(...tiles);
      showList(false);
      // The one on the table, when it can be pressed.
      (openCard as HTMLElement | null)?.focus?.();
    },
    ask(text, yesLabel, onYesPress) {
      if (!screen) return;
      if (!open) {
        opener = null;
        listBehind = false;
        appear();
        if (note) note.hidden = true;
      }
      askNow(text, yesLabel, onYesPress);
    },
    hide,
    isOpen: () => open,
    dispose() {
      hide();
      no?.removeEventListener('click', onNo);
      yes?.removeEventListener('click', onYes);
      back?.removeEventListener('click', onBack);
      if (screen) window.removeEventListener('keydown', onKeyDown, true);
    },
  };
}
