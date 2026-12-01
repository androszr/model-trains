/**
 * Who is holding the whistle, and for how long it may sound. Pure: no sound output,
 * no picture, no clock of its own — the caller passes `now` in seconds.
 */

/** A tap still sounds this long, even when the release arrives sooner. */
export const WHISTLE_MIN_SECONDS = 0.35;
/** A held whistle ends by itself after this long. */
export const WHISTLE_MAX_SECONDS = 8;

export type WhistleSource = 'key' | 'pointer';

export type WhistleHoldEvent =
  | { type: 'press'; source: WhistleSource }
  | { type: 'release'; source: WhistleSource }
  | { type: 'release-all' }
  | { type: 'tick' };

export interface WhistleHold {
  /** `spent`: the cap ended the whistle while a holder is still down. */
  readonly phase: 'idle' | 'sounding' | 'spent';
  readonly held: readonly WhistleSource[];
  readonly startedAt: number | null;
  readonly releasedAt: number | null;
}

export type WhistleCommand = 'start' | 'stop' | null;

export function createWhistleHold(): WhistleHold {
  return { phase: 'idle', held: [], startedAt: null, releasedAt: null };
}

interface Step {
  state: WhistleHold;
  command: WhistleCommand;
}

function afterRelease(state: WhistleHold, held: readonly WhistleSource[], now: number): WhistleHold {
  if (held.length > 0) return { ...state, held };
  if (state.phase === 'sounding') return { ...state, held, releasedAt: now };
  if (state.phase === 'spent') return { ...state, held, phase: 'idle' };
  return { ...state, held };
}

export function stepWhistleHold(state: WhistleHold, event: WhistleHoldEvent, now: number): Step {
  const unchanged: Step = { state, command: null };
  if (!Number.isFinite(now)) return unchanged;
  switch (event.type) {
    case 'press': {
      if (state.held.includes(event.source)) return unchanged;
      const held = [...state.held, event.source];
      if (state.phase === 'idle') {
        return { state: { phase: 'sounding', held, startedAt: now, releasedAt: null }, command: 'start' };
      }
      if (state.phase === 'sounding' && state.releasedAt !== null) {
        return { state: { ...state, held, releasedAt: null }, command: null };
      }
      return { state: { ...state, held }, command: null };
    }
    case 'release': {
      if (!state.held.includes(event.source)) return unchanged;
      const held = state.held.filter((source) => source !== event.source);
      return { state: afterRelease(state, held, now), command: null };
    }
    case 'release-all': {
      if (state.held.length === 0) return unchanged;
      return { state: afterRelease(state, [], now), command: null };
    }
    case 'tick': {
      if (state.phase !== 'sounding' || state.startedAt === null) return unchanged;
      const capAt = state.startedAt + WHISTLE_MAX_SECONDS;
      const stopAt =
        state.releasedAt === null
          ? capAt
          : Math.min(capAt, Math.max(state.startedAt + WHISTLE_MIN_SECONDS, state.releasedAt));
      if (now < stopAt) return unchanged;
      return {
        state: {
          phase: state.held.length > 0 ? 'spent' : 'idle',
          held: state.held,
          startedAt: null,
          releasedAt: null,
        },
        command: 'stop',
      };
    }
  }
}

/**
 * Whether the tick should restart the whistle: the hold says it sounds but
 * no voice does, because the sound unlocked after the press (a touch press is no
 * user activation). Never true once the hold has ended, so a stop stays a stop.
 */
export function whistleNeedsStart(state: WhistleHold, voiceRunning: boolean, soundRunning: boolean): boolean {
  return state.phase === 'sounding' && soundRunning && !voiceRunning;
}
