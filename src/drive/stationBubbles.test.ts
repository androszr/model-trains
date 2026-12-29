import { describe, expect, it } from 'vitest';
import { attachStationBubbles, JOIN_NOTE, MAIN_LINE_NOTE } from './stationBubbles';

interface Fake {
  className: string;
  textContent: string;
  style: { left?: string; top?: string };
  remove(): void;
}

function host(): { element: HTMLElement; children: Fake[] } {
  const children: Fake[] = [];
  const element = {
    ownerDocument: {
      createElement: (): Fake => {
        const made: Fake = { className: '', textContent: '', style: {}, remove: () => void children.splice(children.indexOf(made), 1) };
        return made;
      },
    },
    appendChild: (child: Fake) => void children.push(child),
  };
  return { element: element as unknown as HTMLElement, children };
}

describe('station bubbles', () => {
  it('shows one bubble per station, moves it, and takes it away', () => {
    const { element, children } = host();
    const bubbles = attachStationBubbles(element);
    bubbles.show([{ id: 'a', x: 10, y: 20, text: JOIN_NOTE }, { id: 'b', x: 30, y: 40, text: MAIN_LINE_NOTE }]);
    bubbles.show([{ id: 'a', x: 11.4, y: 20, text: JOIN_NOTE }, { id: 'b', x: 30, y: 40, text: MAIN_LINE_NOTE }]);
    expect(children).toHaveLength(2);
    expect(children[0]).toMatchObject({ className: 'station-bubble', textContent: JOIN_NOTE, style: { left: '11px', top: '20px' } });
    expect(children[1]).toMatchObject({ textContent: MAIN_LINE_NOTE });
    // A station that goes from left out to a side line changes what it says.
    bubbles.show([{ id: 'a', x: 11, y: 20, text: MAIN_LINE_NOTE }, { id: 'b', x: 30, y: 40, text: MAIN_LINE_NOTE }]);
    expect(children[0]).toMatchObject({ textContent: MAIN_LINE_NOTE });
    bubbles.show([{ id: 'b', x: 30, y: 40, text: MAIN_LINE_NOTE }]);
    expect(children).toHaveLength(1);
    bubbles.dispose();
    expect(children).toHaveLength(0);
  });

  it('asks in at most twelve words', () => {
    for (const note of [JOIN_NOTE, MAIN_LINE_NOTE]) expect(note.split(/\s+/).length).toBeLessThanOrEqual(12);
  });
});
