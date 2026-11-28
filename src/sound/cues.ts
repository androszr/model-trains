/**
 * Per-frame sound cues, pure: numbers in, numbers out. The chuff is counted
 * from the distance the engine rolled, the squeal from the throttle phase and
 * speed, and the clanks from each coupling's stretch. Nothing here knows about
 * audio or about meshes.
 */
import type { ThrottlePhase } from '../drive/throttle';
import { TAU } from '../track/wheels';

/** Chuffs per turn of the driving wheels. */
export const CHUFFS_PER_TURN = 1;
/** Belt and braces: a long frame never sounds more than this many chuffs. */
export const MAX_CHUFFS_PER_FRAME = 2;
/** Below this speed (cells per second) a stop makes no squeal. */
/** Above the notch-1 speed (0.4), so stepping down one notch never squeals. */
export const SQUEAL_MIN_SPEED = 0.5;
/**
 * A coupling this far stretched (fraction of the slack maximum) clanks. The
 * real train's slack model peaks at about 0.34 of the maximum at the last
 * coupling after a pull-away to notch 1 (and about 0.6 at the front), so
 * the threshold sits under that.
 */
export const CLANK_TAUT_FRACTION = 0.3;
/** A coupling back under this fraction clanks softly and re-arms. */
export const CLANK_REST_FRACTION = 0.1;

export interface SoundFrame {
  readonly step: number;
  readonly dt: number;
  readonly speed: number;
  readonly topSpeed: number;
  readonly phase: ThrottlePhase;
  readonly wheelRadius: number;
  readonly gapsBefore: readonly number[];
  readonly gapsAfter: readonly number[];
  readonly slackMax: number;
}

export interface SoundCues {
  readonly chuffs: number;
  /** 0..1, how hard the chuffs sound. */
  readonly chuffStrength: number;
  /** 0..1, the squeal's loudness; 0 is silent. */
  readonly squeal: number;
  readonly clanks: number;
  readonly softClanks: number;
}

export interface SoundCueState {
  /** Distance rolled since the last chuff, in board units. */
  readonly rolled: number;
  /** Per coupling: has it been pulled taut and not yet settled. */
  readonly taut: readonly boolean[];
}

export const SILENT_CUES: SoundCues = { chuffs: 0, chuffStrength: 0, squeal: 0, clanks: 0, softClanks: 0 };

export function createSoundCues(): SoundCueState {
  return { rolled: 0, taut: [] };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function stepSoundCues(state: SoundCueState, frame: SoundFrame): { state: SoundCueState; cues: SoundCues } {
  const { step, dt, speed, topSpeed, phase, wheelRadius, gapsAfter, slackMax } = frame;
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(step) || !(wheelRadius > 0)) {
    return { state, cues: SILENT_CUES };
  }

  const turn = (TAU * wheelRadius) / CHUFFS_PER_TURN;
  const rolled = state.rolled + Math.abs(step);
  const chuffs = Math.min(MAX_CHUFFS_PER_FRAME, Math.floor(rolled / turn));
  const carried = rolled % turn;

  const level = topSpeed > 0 && Number.isFinite(speed) ? clamp01(Math.abs(speed) / topSpeed) : 0;
  const braking = phase === 'braking' || phase === 'reversing';
  const squeal = braking && Math.abs(speed) >= SQUEAL_MIN_SPEED ? level : 0;

  let clanks = 0;
  let softClanks = 0;
  const taut = gapsAfter.map((gap, k) => {
    const latched = state.taut[k] ?? false;
    if (!latched && gap >= CLANK_TAUT_FRACTION * slackMax) {
      clanks += 1;
      return true;
    }
    if (latched && gap <= CLANK_REST_FRACTION * slackMax) {
      softClanks += 1;
      return false;
    }
    return latched;
  });

  return {
    state: { rolled: carried, taut },
    cues: { chuffs, chuffStrength: level, squeal, clanks, softClanks },
  };
}
