import { describe, expect, it } from 'vitest';
import { loadedConfig } from '../drive/load';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG, stepThrottle, throttlePhase } from '../drive/throttle';
import { advanceDistance, signedStep } from '../track/motion';
import { createSlack, stepSlack } from '../track/slack';
import { WAGON_COUNT } from '../track/wagons';
import { TAU } from '../track/wheels';
import {
  CLANK_REST_FRACTION,
  CLANK_TAUT_FRACTION,
  createSoundCues,
  MAX_CHUFFS_PER_FRAME,
  SQUEAL_MIN_SPEED,
  type SoundCueState,
  type SoundFrame,
  stepSoundCues,
} from './cues';

const RADIUS = 0.04;
const TURN = TAU * RADIUS;
const SLACK_MAX = 0.03;

function frame(extra: Partial<SoundFrame> = {}): SoundFrame {
  return {
    step: 0,
    dt: 1 / 60,
    speed: 0,
    topSpeed: 2,
    phase: 'stopped',
    wheelRadius: RADIUS,
    gapsBefore: [0, 0],
    gapsAfter: [0, 0],
    slackMax: SLACK_MAX,
    ...extra,
  };
}

/** Chuffs counted over one simulated second at a steady speed. */
function chuffsPerSecond(speed: number): number {
  let state = createSoundCues();
  let total = 0;
  for (let i = 0; i < 60; i += 1) {
    const out = stepSoundCues(state, frame({ step: speed / 60, speed, phase: 'running' }));
    state = out.state;
    total += out.cues.chuffs;
  }
  return total;
}

describe('stepSoundCues', () => {
  it('is silent at rest', () => {
    const { cues } = stepSoundCues(createSoundCues(), frame());
    expect(cues).toEqual({ chuffs: 0, chuffStrength: 0, squeal: 0, clanks: 0, softClanks: 0 });
  });

  it('chuffs once when the rolled distance crosses one turn', () => {
    expect(stepSoundCues(createSoundCues(), frame({ step: TURN * 1.01 })).cues.chuffs).toBe(1);
  });

  it('gives one chuff for two half-turn frames', () => {
    const first = stepSoundCues(createSoundCues(), frame({ step: TURN / 2 + 0.0001 }));
    const second = stepSoundCues(first.state, frame({ step: TURN / 2 + 0.0001 }));
    expect(first.cues.chuffs + second.cues.chuffs).toBe(1);
  });

  it('caps a huge step at the per-frame maximum', () => {
    expect(stepSoundCues(createSoundCues(), frame({ step: TURN * 50 })).cues.chuffs).toBe(MAX_CHUFFS_PER_FRAME);
  });

  it('counts more chuffs per second at notch 5 than at notch 1', () => {
    expect(chuffsPerSecond(2)).toBeGreaterThan(chuffsPerSecond(0.4));
  });

  it('has chuff strength 0 at rest, 1 at top speed and clamped above', () => {
    expect(stepSoundCues(createSoundCues(), frame({ speed: 0 })).cues.chuffStrength).toBe(0);
    expect(stepSoundCues(createSoundCues(), frame({ speed: 2 })).cues.chuffStrength).toBe(1);
    expect(stepSoundCues(createSoundCues(), frame({ speed: 5 })).cues.chuffStrength).toBe(1);
  });

  it('chuffs in reverse too', () => {
    expect(stepSoundCues(createSoundCues(), frame({ step: -TURN * 1.01, speed: -1 })).cues.chuffs).toBe(1);
  });

  it('never squeals while running', () => {
    for (const speed of [0.5, 1, 2]) {
      expect(stepSoundCues(createSoundCues(), frame({ speed, phase: 'running' })).cues.squeal).toBe(0);
    }
  });

  it('squeals while braking fast and not below the minimum speed', () => {
    expect(stepSoundCues(createSoundCues(), frame({ speed: 1.5, phase: 'braking' })).cues.squeal).toBeGreaterThan(0);
    expect(stepSoundCues(createSoundCues(), frame({ speed: SQUEAL_MIN_SPEED / 2, phase: 'braking' })).cues.squeal).toBe(0);
  });

  it('squeals while reversing from speed', () => {
    expect(stepSoundCues(createSoundCues(), frame({ speed: 1, phase: 'reversing' })).cues.squeal).toBeGreaterThan(0);
  });

  it('clanks once per coupling when the gaps jump to the maximum', () => {
    const { cues } = stepSoundCues(createSoundCues(), frame({ gapsAfter: [SLACK_MAX, SLACK_MAX] }));
    expect(cues.clanks).toBe(2);
    expect(cues.softClanks).toBe(0);
  });

  it('does not clank again while the gap stays taut', () => {
    const first = stepSoundCues(createSoundCues(), frame({ gapsAfter: [SLACK_MAX, 0] }));
    const second = stepSoundCues(first.state, frame({ gapsAfter: [SLACK_MAX, 0] }));
    expect(first.cues.clanks).toBe(1);
    expect(second.cues.clanks).toBe(0);
  });

  it('clanks softly when the gap falls back to rest, then re-arms', () => {
    const taut = stepSoundCues(createSoundCues(), frame({ gapsAfter: [SLACK_MAX, 0] }));
    const rest = stepSoundCues(taut.state, frame({ gapsAfter: [0, 0] }));
    expect(rest.cues.softClanks).toBe(1);
    const again = stepSoundCues(rest.state, frame({ gapsAfter: [SLACK_MAX, 0] }));
    expect(again.cues.clanks).toBe(1);
  });

  it('adds latches when the train is longer than the state', () => {
    const state: SoundCueState = { rolled: 0, taut: [true] };
    const out = stepSoundCues(state, frame({ gapsAfter: [SLACK_MAX, SLACK_MAX, SLACK_MAX] }));
    expect(out.cues.clanks).toBe(2);
    expect(out.state.taut).toEqual([true, true, true]);
  });

  it('ignores gaps between the rest and taut thresholds', () => {
    const mid = ((CLANK_TAUT_FRACTION + CLANK_REST_FRACTION) / 2) * SLACK_MAX;
    expect(stepSoundCues(createSoundCues(), frame({ gapsAfter: [mid] })).cues.clanks).toBe(0);
  });

  it('returns the state itself for non-finite or invalid inputs', () => {
    const state = createSoundCues();
    expect(stepSoundCues(state, frame({ dt: Number.NaN })).state).toBe(state);
    expect(stepSoundCues(state, frame({ dt: 0 })).state).toBe(state);
    expect(stepSoundCues(state, frame({ step: Number.POSITIVE_INFINITY })).state).toBe(state);
    expect(stepSoundCues(state, frame({ wheelRadius: 0 })).state).toBe(state);
  });

  it('does not mutate its inputs', () => {
    const state: SoundCueState = { rolled: 0.01, taut: [false] };
    const gaps = [SLACK_MAX];
    stepSoundCues(state, frame({ gapsAfter: gaps }));
    expect(state).toEqual({ rolled: 0.01, taut: [false] });
    expect(gaps).toEqual([SLACK_MAX]);
  });
});

describe('stepSoundCues with the real train', () => {
  /** Drives the app's own chain of steps; returns summed cues per phase of the run. */
  function drive(fps: number, notches: number): { clanks: number; softClanks: number; squealAfterStop: number } {
    const dt = 1 / fps;
    const loopLength = 1000;
    const config = loadedConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: WAGON_COUNT, gradient: 0 });
    let throttle = createThrottle();
    for (let i = 0; i < notches; i += 1) throttle = applyAction(throttle, 'notch-up');
    let cueState = createSoundCues();
    let slack = createSlack();
    let distance = 0;
    const totals = { clanks: 0, softClanks: 0, squealAfterStop: 0 };
    const run = (seconds: number, afterStop: boolean): void => {
      for (let i = 0; i < seconds * fps; i += 1) {
        throttle = stepThrottle(throttle, dt, config);
        const previous = distance;
        distance = advanceDistance(distance, throttle.speed, dt, loopLength);
        const step = signedStep(previous, distance, loopLength);
        const next = stepSlack(slack, step, dt);
        const out = stepSoundCues(cueState, {
          step,
          dt,
          speed: throttle.speed,
          topSpeed: DEFAULT_THROTTLE_CONFIG.topSpeed,
          phase: throttlePhase(throttle),
          wheelRadius: RADIUS,
          gapsBefore: slack.extraGaps,
          gapsAfter: next.extraGaps,
          slackMax: SLACK_MAX,
        });
        cueState = out.state;
        slack = next;
        totals.clanks += out.cues.clanks;
        totals.softClanks += out.cues.softClanks;
        if (afterStop) totals.squealAfterStop += out.cues.squeal;
      }
    };
    run(6, false);
    throttle = applyAction(throttle, 'stop');
    run(6, true);
    return totals;
  }

  it('clanks on a pull-away and softly on settling, at any frame rate and notch', () => {
    for (const fps of [30, 60, 120]) {
      for (const notches of [1, 2, 5]) {
        const { clanks, softClanks } = drive(fps, notches);
        expect(clanks, `clanks at ${fps} fps, notch ${notches}`).toBeGreaterThanOrEqual(1);
        expect(softClanks, `soft clanks at ${fps} fps, notch ${notches}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('clanks once per coupling on a pull-away to notch 1', () => {
    expect(drive(60, 1).clanks).toBe(WAGON_COUNT);
  });

  it('squeals on a hard stop from the top notch', () => {
    expect(drive(60, 5).squealAfterStop).toBeGreaterThan(0);
  });

  it('does not squeal when stepping from notch 1 down to Slower', () => {
    const slow = 0.4;
    expect(stepSoundCues(createSoundCues(), frame({ speed: slow, phase: 'braking' })).cues.squeal).toBe(0);
    expect(slow).toBeLessThan(SQUEAL_MIN_SPEED);
  });
});
