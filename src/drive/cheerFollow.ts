/**
 * Whether a child carries on after a cheer, pure: the first GO or Build press after it is counted once.
 * Another railway put on the table forgets the cheer, so a later press there is not counted for it.
 */
export interface CheerFollow {
  cheered(): void;
  followed(next: 'go' | 'build'): void;
  /** The table is given up: nothing after this follows the cheer. */
  forget(): void;
}

export function createCheerFollow(nowMs: () => number, send: (next: 'go' | 'build', secondsAfter: number) => void): CheerFollow {
  let cheeredAt: number | null = null;
  return {
    cheered() {
      cheeredAt = nowMs();
    },
    followed(next) {
      if (cheeredAt === null) return;
      send(next, Math.round((nowMs() - cheeredAt) / 1000));
      cheeredAt = null;
    },
    forget() {
      cheeredAt = null;
    },
  };
}
