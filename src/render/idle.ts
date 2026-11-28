// The seated person's idle motion (plan `plans/2026-11-28-pixel-art-room-around-board.md`):
// a slow nod and two hands typing in turn. Pure: the same moment always gives
// the same pose, and nothing here imports `three`.

/** The head's largest rise or fall from rest, in world units. */
export const HEAD_BOB = 0.3;
/** How far a hand lifts above the keys at its highest, in world units. */
export const HAND_LIFT = 0.6;
/** Nods per second. */
export const HEAD_HZ = 0.35;
/** Key strokes per second for each hand. */
export const TYPING_HZ = 3.1;

export interface IdlePose {
  /** Added to the head's resting height; in `[-HEAD_BOB, HEAD_BOB]`. */
  headBob: number;
  /** Added to the left hand's resting height; in `[0, HAND_LIFT]`. */
  leftHand: number;
  /** Added to the right hand's resting height; in `[0, HAND_LIFT]`. */
  rightHand: number;
}

const TAU = 2 * Math.PI;

/** The pose at `seconds` since the page started. A time that is not a finite number reads as the rest pose. */
export function idlePose(seconds: number): IdlePose {
  if (!Number.isFinite(seconds)) return { headBob: 0, leftHand: 0, rightHand: 0 };
  return {
    headBob: HEAD_BOB * Math.sin(TAU * HEAD_HZ * seconds),
    leftHand: HAND_LIFT * (0.5 + 0.5 * Math.sin(TAU * TYPING_HZ * seconds)),
    rightHand: HAND_LIFT * (0.5 + 0.5 * Math.sin(TAU * TYPING_HZ * seconds + Math.PI)),
  };
}
