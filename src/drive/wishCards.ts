/**
 * The other wish, as a small ticket beside the big one: one button with the load's picture and a word or
 * two. A small DOM adapter; it holds no rule, repaints only when what it is told changes, and writes text
 * with `textContent` only. One polite line says that change and nothing else.
 */
import type { PixelIconName } from './pixelIcons';

export interface WishCardView {
  readonly wishes: readonly { readonly text: string; readonly load: string; readonly icon?: PixelIconName }[];
  readonly chosen: number;
  /** The train has set off: the small ticket goes. */
  readonly started: boolean;
  /** The big ticket asks to have something built: the small one shows the chosen wish. */
  readonly request?: boolean;
  /** The small ticket says its load in words, not the picture alone. */
  readonly words?: boolean;
}

export const NO_CARDS: WishCardView = { wishes: [], chosen: 0, started: false };

export interface WishCards {
  render(view: WishCardView): void;
  dispose(): void;
}

const SVG = 'http://www.w3.org/2000/svg';

export function attachWishCards(host: HTMLElement, onPick: (index: number) => void): WishCards {
  const doc = host.ownerDocument;
  const row = doc.createElement('div');
  row.id = 'wish-choices';
  row.setAttribute('data-count', '0');
  const say = doc.createElement('output');
  say.className = 'wish-say';
  say.setAttribute('aria-live', 'polite');
  host.appendChild(row);
  host.appendChild(say);
  let painted = JSON.stringify(NO_CARDS);
  let offered = '[]';

  return {
    render(view) {
      const signature = JSON.stringify(view);
      if (signature === painted) return;
      painted = signature;
      // The other wish, a press picks it. Beside a request to build it is the chosen one, and a press
      // still swaps when there are two.
      const other = view.wishes.length > 1 ? (view.chosen + 1) % view.wishes.length : view.chosen;
      const index = view.request ? view.chosen : other;
      const wish = view.started || (!view.request && view.wishes.length < 2) ? undefined : view.wishes[index];
      const buttons: HTMLElement[] = [];
      if (wish) {
        // With one wish there is nothing to swap with, so it is a card and not a button.
        const swaps = view.wishes.length > 1;
        const button = doc.createElement(swaps ? 'button' : 'div') as HTMLButtonElement;
        if (swaps) button.type = 'button';
        else button.setAttribute('role', 'img');
        button.className = 'wish-choice piece';
        button.setAttribute('aria-label', `${wish.load}: ${wish.text}`);
        button.setAttribute('data-words', String(view.words !== false));
        button.setAttribute('title', `${wish.load}: ${wish.text}`);
        const picture = doc.createElement('span');
        picture.className = 'wish-pic';
        const svg = doc.createElementNS(SVG, 'svg');
        svg.setAttribute('class', 'icon');
        svg.setAttribute('aria-hidden', 'true');
        const use = doc.createElementNS(SVG, 'use');
        use.setAttribute('href', `#p-${wish.icon ?? 'crate'}`);
        svg.appendChild(use);
        picture.appendChild(svg);
        const load = doc.createElement('span');
        load.className = 'wish-load';
        load.textContent = wish.load;
        button.appendChild(picture);
        button.appendChild(load);
        if (swaps) {
          button.addEventListener('click', () => {
            // Focus must not stay on a ticket: Space and the arrows belong to the train.
            button.blur();
            onPick(other);
          });
        }
        buttons.push(button);
      }
      row.replaceChildren(...buttons);
      row.setAttribute('data-count', String(buttons.length));
      const offer = JSON.stringify(view.wishes);
      const chosen = view.wishes[view.chosen]?.load ?? '';
      if (view.wishes.length < 2) say.textContent = '';
      else if (offer !== offered) say.textContent = 'Two wishes. Pick one.';
      else say.textContent = view.started ? `Off with: ${chosen}.` : `Picked: ${chosen}.`;
      offered = offer;
    },
    dispose() {
      row.remove();
      say.remove();
    },
  };
}
