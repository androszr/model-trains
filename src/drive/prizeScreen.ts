/**
 * The DOM adapter for the prizes: the "Next prize" bar, the small banner when a prize is reached and
 * the "My prizes" shelf. What they say is `prizes.ts`, what is kept is `prizeKeeper.ts`. It lives for the
 * page, not for one app. The banner darkens nothing, holds back no key and takes no focus: it goes on its
 * button, on GO, on Build or after a while. While the shelf is up nothing behind it hears a click or a key.
 * Every text write is `textContent`.
 */
import type { PrizeKeeper } from './prizeKeeper';
import {
  barFill,
  CLOSE,
  DEFAULT_CHOICE,
  HOORAY,
  lockedName,
  newPrizes,
  nextLine,
  nextPrize,
  type Part,
  PART_WORDS,
  type Prize,
  PRIZES,
  SHELF_TITLE,
  swatchName,
  toGoLine,
  wonLines,
} from './prizes';

/** The message's button stays dead this long, so a press meant for something else does not dismiss it. */
export const HOORAY_ARM_MS = 700;
/** How long the banner stays when nothing else puts it away, counted in drawn frames so it is seen. */
export const BANNER_MS = 8000;
/** The most one frame counts: a stall or a hidden tab does not use the banner up. */
export const BANNER_FRAME_MS = 100;
export type BannerClose = 'hooray' | 'go' | 'build' | 'time';
const SVG = 'http://www.w3.org/2000/svg';

export interface PrizeElements {
  bar: HTMLButtonElement | null;
  next: HTMLElement | null;
  toGo: HTMLElement | null;
  fill: HTMLElement | null;
  /** The cover the shelf stands on: a direct child of the page's body. */
  screen: HTMLElement | null;
  /** The banner, on the page by itself. */
  message: HTMLElement | null;
  title: HTMLElement | null;
  line: HTMLElement | null;
  sample: HTMLElement | null;
  hooray: HTMLButtonElement | null;
  shelf: HTMLElement | null;
  shelfTitle: HTMLElement | null;
  engineRow: HTMLElement | null;
  wagonRow: HTMLElement | null;
  close: HTMLButtonElement | null;
  /** The next prize and the stars to go, the first line of My prizes. */
  shelfNext?: HTMLElement | null;
}

export interface PrizeCallbacks {
  /** The paint of a colour prize, or of the colour a part came in (`null`), as `0xrrggbb`. */
  colour(part: Part, prize: Prize | null): number;
  /** A prize's banner went up. */
  onOpened(prize: Prize, stars: number): void;
  /** It went away. */
  onClosed?(prize: Prize, how: BannerClose): void;
  onShelf(stars: number): void;
  /** May a screen that covers the picture open now? When not, the caller says why. */
  mayOpen?(): boolean;
  onChosen(part: Part, id: string): void;
}

export interface PrizeScreen {
  /**
   * `standing`: the train stands, nothing plays and no other screen is up. Called every frame. While a ride
   * is under way a table prize waits: the bigger table restarts the game and would drop it. Colours do not wait.
   */
  frame(standing: boolean, underWay?: boolean, dt?: number): void;
  /** The stars or what is opened changed. */
  refresh(): void;
  /** Whether the shelf is up, over the game. */
  isOpen(): boolean;
  bannerUp(): boolean;
  /** The train set off, or building opened: the banner goes. */
  left(how: 'go' | 'build'): void;
  /** A bigger table is reached and not yet said. */
  tableDue(): boolean;
  dispose(): void;
}

const css = (colour: number): string => `rgb(${(colour >> 16) & 255} ${(colour >> 8) & 255} ${colour & 255})`;

export function attachPrizeScreen(elements: PrizeElements, keeper: PrizeKeeper, callbacks: PrizeCallbacks): PrizeScreen {
  const { bar, screen, message, shelf, hooray, close } = elements;
  let standing = false;
  let showing: 'shelf' | null = null;
  let banner: Prize | null = null;
  let arming: ReturnType<typeof setTimeout> | undefined;
  let bannerFor = 0;
  let held: [HTMLElement, boolean][] = [];
  /** My prizes was opened from the keyboard, so closing it gives the bar the focus back. */
  let fromKeys = false;
  let returned = false;

  const word = (element: HTMLElement | null, text: string): void => {
    const label = element?.querySelector<HTMLElement>('.label') ?? element;
    if (label) label.textContent = text;
  };

  const paintBar = (): void => {
    const { stars, said } = keeper.view();
    const next = nextPrize(stars, said);
    word(elements.next, nextLine(next));
    word(elements.toGo, toGoLine(stars, next));
    if (bar) bar.title = `${nextLine(next)}. ${toGoLine(stars, next)}`;
    if (elements.fill) elements.fill.style.width = `${Math.round((next ? barFill(stars, next) : 1) * 100)}%`;
  };

  const open = (): void => {
    if (!screen) return;
    if (showing === null) {
      for (const other of Array.from(screen.parentElement?.children ?? []) as HTMLElement[]) {
        if (other === screen) continue;
        held.push([other, other.inert]);
        other.inert = true;
      }
    }
    showing = 'shelf';
    screen.hidden = false;
    if (shelf) shelf.hidden = false;
  };

  const hide = (): void => {
    if (showing === null) return;
    const toBar = fromKeys;
    showing = null;
    if (screen) screen.hidden = true;
    for (const [element, was] of held) element.inert = was;
    held = [];
    if (!toBar) return;
    bar?.focus?.();
    returned = true;
  };

  const stopTimers = (): void => {
    if (arming !== undefined) clearTimeout(arming);
  };

  const closeBanner = (how: BannerClose | null): void => {
    const prize = banner;
    if (!prize) return;
    banner = null;
    stopTimers();
    if (message) message.hidden = true;
    if (how) callbacks.onClosed?.(prize, how);
  };

  const announce = (prize: Prize): void => {
    if (!message) return;
    keeper.announce(prize);
    const { title, line } = wonLines(prize);
    word(elements.title, title);
    word(elements.line, line ?? '');
    if (elements.line) elements.line.hidden = line === null;
    if (elements.sample) {
      elements.sample.hidden = prize.kind === 'table';
      if (prize.kind !== 'table') elements.sample.style.background = css(callbacks.colour(prize.kind, prize));
    }
    word(hooray, HOORAY);
    banner = prize;
    message.hidden = false;
    if (hooray) {
      hooray.disabled = true;
      arming = setTimeout(() => (hooray.disabled = false), HOORAY_ARM_MS);
    }
    bannerFor = 0;
    paintBar();
    callbacks.onOpened(prize, keeper.view().stars);
  };

  const swatch = (part: Part, prize: Prize | null): HTMLElement => {
    const { opened, chosen } = keeper.view();
    const won = prize === null || opened.some((other) => other.id === prize.id);
    const id = prize?.id ?? DEFAULT_CHOICE;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'prize-swatch';
    button.dataset.part = part;
    button.dataset.prize = id;
    button.disabled = !won;
    button.setAttribute('aria-label', won || !prize ? swatchName(part, prize) : lockedName(part, prize));
    button.style.background = css(callbacks.colour(part, prize));
    const worn = (chosen[part]?.id ?? DEFAULT_CHOICE) === id;
    button.setAttribute('aria-pressed', String(worn));
    if (!won && prize) {
      const tag = document.createElement('span');
      tag.className = 'prize-need';
      const star = document.createElementNS(SVG, 'svg');
      star.setAttribute('class', 'icon');
      star.setAttribute('aria-hidden', 'true');
      const use = document.createElementNS(SVG, 'use');
      use.setAttribute('href', '#i-star');
      star.append(use);
      const count = document.createElement('span');
      count.textContent = String(prize.stars);
      tag.append(star, count);
      button.append(tag);
    }
    button.addEventListener('click', (event) => {
      if (event.detail > 1 || !won) return;
      keeper.choose(part, id);
      callbacks.onChosen(part, id);
      paintShelf();
      // The row was made again: the focus stays on the colour just picked.
      const row = part === 'engine' ? elements.engineRow : elements.wagonRow;
      (Array.from(row?.children ?? []) as HTMLElement[]).find((other) => other.dataset.prize === id)?.focus?.();
    });
    return button;
  };

  const paintShelf = (): void => {
    for (const [part, row] of [['engine', elements.engineRow], ['wagons', elements.wagonRow]] as const) {
      if (!row) continue;
      const name = document.createElement('span');
      name.className = 'prize-part';
      name.textContent = PART_WORDS[part];
      row.replaceChildren(name, swatch(part, null), ...PRIZES.filter((prize) => prize.kind === part).map((prize) => swatch(part, prize)));
    }
  };

  const onBar = (event: Event): void => {
    const button = event.currentTarget as HTMLElement | null;
    // A focused button would swallow Space, the stop key.
    if ((event as MouseEvent).detail > 0) button?.blur?.();
    if (showing !== null || !screen || !shelf) return;
    if (callbacks.mayOpen?.() === false || !standing) return;
    fromKeys = (event as MouseEvent).detail === 0;
    word(elements.shelfTitle, SHELF_TITLE);
    word(close, CLOSE);
    const { stars, said } = keeper.view();
    const next = nextPrize(stars, said);
    word(elements.shelfNext ?? null, next ? `${nextLine(next)}: ${toGoLine(stars, next)}` : nextLine(next));
    paintShelf();
    open();
    close?.focus?.();
    callbacks.onShelf(keeper.view().stars);
  };
  const onHooray = (event: Event): void => {
    // A focused button would swallow Space, the stop key.
    if ((event as MouseEvent).detail > 0) (event.currentTarget as HTMLElement | null)?.blur?.();
    if ((event as MouseEvent).detail > 1 || hooray?.disabled) return;
    closeBanner('hooray');
  };
  const onClose = (): void => hide();
  const onKeyDown = (event: KeyboardEvent): void => {
    if (showing === null) return;
    // Nothing behind hears a key; Tab, Enter and Space still work the buttons on top.
    event.stopPropagation();
    if (event.key !== 'Escape') return;
    event.preventDefault();
    hide();
  };

  bar?.addEventListener('click', onBar);
  hooray?.addEventListener('click', onHooray);
  close?.addEventListener('click', onClose);
  if (screen) window.addEventListener('keydown', onKeyDown, true);
  paintBar();

  return {
    frame(now, underWay = false, dt = 0) {
      if (banner) {
        bannerFor += Math.min(Math.max(dt * 1000, 0), BANNER_FRAME_MS);
        if (bannerFor >= BANNER_MS) closeBanner('time');
      }
      standing = now;
      // Once the train sets off the bar lets go, or it would swallow Space, the stop key.
      if (!standing && returned) {
        returned = false;
        bar?.blur?.();
      }
      // The next prize waits for the banner.
      if (!standing || showing !== null || banner !== null) return;
      const { stars, said } = keeper.view();
      const next = newPrizes(stars, said).find((prize) => !(underWay && prize.kind === 'table'));
      if (next) announce(next);
    },
    refresh() {
      keeper.reload();
      paintBar();
    },
    isOpen: () => showing !== null,
    bannerUp: () => banner !== null,
    left: (how) => closeBanner(how),
    tableDue() {
      const { stars, said } = keeper.view();
      return newPrizes(stars, said).some((prize) => prize.kind === 'table');
    },
    dispose() {
      hide();
      closeBanner(null);
      bar?.removeEventListener('click', onBar);
      hooray?.removeEventListener('click', onHooray);
      close?.removeEventListener('click', onClose);
      if (screen) window.removeEventListener('keydown', onKeyDown, true);
    },
  };
}
