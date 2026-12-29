/**
 * The speech bubble over a station the train cannot reach: one element per station, placed where the
 * app says, in page pixels, saying what the app says. A small DOM adapter; it holds no rule, and writes text with `textContent` only.
 */
export const JOIN_NOTE = 'Join me to the track.';
/** A station joined to the track, but on a side line. */
export const MAIN_LINE_NOTE = 'Put me on the main line.';

export interface StationBubble {
  id: string;
  x: number;
  y: number;
  text: string;
  /** Added to `station-bubble`; fixed for the life of the bubble. */
  className?: string;
}

export interface StationBubbles {
  /** Shows exactly these, one bubble each; a station not listed loses its bubble. */
  show(items: readonly StationBubble[]): void;
  dispose(): void;
}

export function attachStationBubbles(host: HTMLElement): StationBubbles {
  const bubbles = new Map<string, HTMLElement>();
  return {
    show(items) {
      const listed = new Set(items.map((item) => item.id));
      for (const [id, bubble] of bubbles) {
        if (listed.has(id)) continue;
        bubble.remove();
        bubbles.delete(id);
      }
      for (const { id, x, y, text, className } of items) {
        let bubble = bubbles.get(id);
        if (!bubble) {
          bubble = host.ownerDocument.createElement('div');
          bubble.className = className ? `station-bubble ${className}` : 'station-bubble';
          bubbles.set(id, bubble);
          host.appendChild(bubble);
        }
        // Written only on change: this runs every frame.
        if (bubble.textContent !== text) bubble.textContent = text;
        const left = `${Math.round(x)}px`;
        const top = `${Math.round(y)}px`;
        if (bubble.style.left !== left) bubble.style.left = left;
        if (bubble.style.top !== top) bubble.style.top = top;
      }
    },
    dispose() {
      for (const bubble of bubbles.values()) bubble.remove();
      bubbles.clear();
    },
  };
}
