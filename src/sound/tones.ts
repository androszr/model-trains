/** The tones one start of the game has running: each is let go when it ends, so none piles up over a long sitting. */

export interface Tone {
  stop(): void;
  addEventListener?(type: 'ended', listener: () => void): void;
}

export function keepTones(): { keep<T extends Tone>(tone: T): T; stopAll(): void; size(): number } {
  const running = new Set<Tone>();
  return {
    keep(tone) {
      running.add(tone);
      tone.addEventListener?.('ended', () => running.delete(tone));
      return tone;
    },
    stopAll() {
      for (const tone of running) {
        try {
          tone.stop();
        } catch {
          // Never started.
        }
      }
      running.clear();
    },
    size: () => running.size,
  };
}
