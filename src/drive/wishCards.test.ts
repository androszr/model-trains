import { describe, expect, it } from 'vitest';
import { attachWishCards, NO_CARDS, type WishCardView } from './wishCards';

interface Fake {
  tag: string;
  id?: string;
  type?: string;
  className: string;
  textContent: string;
  writes: number;
  children: Fake[];
  attributes: Record<string, string>;
  blurred: number;
  clicks: (() => void)[];
  setAttribute(name: string, value: string): void;
  appendChild(child: Fake): void;
  replaceChildren(...children: Fake[]): void;
  addEventListener(type: string, listener: () => void): void;
  blur(): void;
  remove(): void;
}

function make(tag: string, parent?: Fake[]): Fake {
  let text = '';
  const fake: Fake = {
    tag,
    className: '',
    get textContent() {
      return text;
    },
    set textContent(value: string) {
      text = value;
      fake.writes += 1;
    },
    writes: 0,
    children: [],
    attributes: {},
    blurred: 0,
    clicks: [],
    setAttribute: (name, value) => void (fake.attributes[name] = value),
    appendChild: (child) => void fake.children.push(child),
    replaceChildren: (...children) => void (fake.children = children),
    addEventListener: (_, listener) => void fake.clicks.push(listener),
    blur: () => void (fake.blurred += 1),
    remove: () => void parent?.splice(parent.indexOf(fake), 1),
  };
  return fake;
}

function setup(): { row: () => Fake; say: () => Fake; picked: number[]; host: Fake; cards: ReturnType<typeof attachWishCards> } {
  const host = make('div');
  const document = { createElement: (tag: string) => make(tag, host.children), createElementNS: (_: string, tag: string) => make(tag) };
  const picked: number[] = [];
  const element = Object.assign(host, { ownerDocument: document }) as unknown as HTMLElement;
  const cards = attachWishCards(element, (index) => picked.push(index));
  return { row: () => host.children[0] as Fake, say: () => host.children[1] as Fake, picked, host, cards };
}

const two: WishCardView = {
  wishes: [
    { text: 'Gran at Mill wants to go to Oak.', load: 'People' },
    { text: 'Take 3 crates from Mill to Oak!', load: 'Goods' },
  ],
  chosen: 0,
  started: false,
};
const [first, second] = two.wishes as [WishCardView['wishes'][number], WishCardView['wishes'][number]];
const labels = (row: Fake): (string | undefined)[] => row.children.map((button) => button.attributes['aria-label']);
const word = (button: Fake | undefined): string | undefined => button?.children[1]?.textContent;
const picture = (button: Fake | undefined): string | undefined => button?.children[0]?.children[0]?.children[0]?.attributes.href;

describe('wish cards', () => {
  it('shows one button, for the wish not chosen, with its picture and its load', () => {
    const { row, cards } = setup();
    cards.render({ ...two, wishes: [{ ...first, icon: 'person' }, { ...second, icon: 'crate' }] });
    expect(row().children.map((b) => [b.tag, b.type, b.className])).toEqual([['button', 'button', 'wish-choice piece']]);
    expect(word(row().children[0])).toBe('Goods');
    expect(picture(row().children[0])).toBe('#p-crate');
    expect(labels(row())).toEqual([`Goods: ${two.wishes[1]?.text}`]);
    expect(row().attributes['data-count']).toBe('1');
    cards.render({ ...two, wishes: [two.wishes[0] as WishCardView['wishes'][number]] });
    expect(row().children).toHaveLength(0);
    expect(row().attributes['data-count']).toBe('0');
  });

  it('swaps when the other is chosen, and goes once the train has set off', () => {
    const { row, cards } = setup();
    cards.render(two);
    cards.render({ ...two, chosen: 1 });
    expect(word(row().children[0])).toBe('People');
    cards.render({ ...two, chosen: 1, started: true });
    expect(row().children).toHaveLength(0);
    cards.render(NO_CARDS);
    expect(row().children).toHaveLength(0);
  });

  it('beside a request shows the chosen wish, one or two on offer, and can drop its words', () => {
    const { row, cards, picked } = setup();
    cards.render({ ...two, request: true, words: false });
    expect(word(row().children[0])).toBe('People');
    expect(row().children[0]?.attributes['data-words']).toBe('false');
    row().children[0]?.clicks[0]?.();
    expect(picked).toEqual([1]);
    cards.render({ wishes: [first], chosen: 0, started: false, request: true });
    expect(word(row().children[0])).toBe('People');
    // One wish: nothing to swap with, so not a button and no click.
    expect(row().children[0]?.tag).toBe('div');
    expect(row().children[0]?.attributes.role).toBe('img');
    expect(row().children[0]?.clicks).toHaveLength(0);
  });

  it('says only what changed, and nothing again for the same state', () => {
    const { say, cards } = setup();
    cards.render(two);
    expect(say().textContent).toBe('Two wishes. Pick one.');
    const writes = say().writes;
    cards.render({ ...two });
    cards.render(structuredClone(two));
    expect(say().writes).toBe(writes);
    cards.render({ ...two, chosen: 1 });
    expect(say().textContent).toBe('Picked: Goods.');
    cards.render({ ...two, chosen: 1, started: true });
    expect(say().textContent).toBe('Off with: Goods.');
  });

  it('hands a click on and lets go of the focus', () => {
    const { row, picked, cards, host } = setup();
    cards.render(two);
    const second = row().children[0] as Fake;
    second.clicks[0]?.();
    expect(picked).toEqual([1]);
    expect(second.blurred).toBe(1);
    cards.dispose();
    expect(host.children).toHaveLength(0);
  });
});
