import { describe, expect, it } from 'vitest';
import {
  createWhistleHold,
  stepWhistleHold,
  whistleNeedsStart,
  WHISTLE_MAX_SECONDS,
  WHISTLE_MIN_SECONDS,
  type WhistleHold,
  type WhistleHoldEvent,
} from './hold';

/** Runs a script of [event, now] pairs; returns the final state and every command. */
function run(script: readonly (readonly [WhistleHoldEvent, number])[], from = createWhistleHold()) {
  let state: WhistleHold = from;
  const commands: (string | null)[] = [];
  for (const [event, now] of script) {
    const step = stepWhistleHold(state, event, now);
    state = step.state;
    commands.push(step.command);
  }
  return { state, commands };
}

const press = (source: 'key' | 'pointer' = 'key'): WhistleHoldEvent => ({ type: 'press', source });
const release = (source: 'key' | 'pointer' = 'key'): WhistleHoldEvent => ({ type: 'release', source });
const tick: WhistleHoldEvent = { type: 'tick' };
const releaseAll: WhistleHoldEvent = { type: 'release-all' };

describe('the whistle hold', () => {
  it('does nothing on a tick while idle', () => {
    const state = createWhistleHold();
    const step = stepWhistleHold(state, tick, 5);
    expect(step.command).toBeNull();
    expect(step.state).toBe(state);
  });

  it('starts on the first press', () => {
    const step = stepWhistleHold(createWhistleHold(), press(), 0);
    expect(step.command).toBe('start');
    expect(step.state.phase).toBe('sounding');
  });

  it('ignores a repeated press of the same source (key auto-repeat)', () => {
    const first = stepWhistleHold(createWhistleHold(), press(), 0);
    const again = stepWhistleHold(first.state, press(), 0.1);
    expect(again.command).toBeNull();
    expect(again.state).toBe(first.state);
  });

  it('a tap sounds for the minimum', () => {
    const { state, commands } = run([
      [press(), 0],
      [release(), 0.05],
      [tick, 0.3],
      [tick, 0.35],
    ]);
    expect(commands).toEqual(['start', null, null, 'stop']);
    expect(state.phase).toBe('idle');
  });

  it('a held whistle stops on release', () => {
    const { commands } = run([
      [press(), 0],
      [tick, 2],
      [release(), 3],
      [tick, 3],
    ]);
    expect(commands).toEqual(['start', null, null, 'stop']);
  });

  it('a held whistle caps', () => {
    const { state, commands } = run([
      [press(), 0],
      [tick, 7.99],
      [tick, 8],
      [tick, 9],
      [press(), 9],
      [release(), 9.5],
      [press(), 10],
    ]);
    expect(commands).toEqual(['start', null, 'stop', null, null, null, 'start']);
    expect(state.phase).toBe('sounding');
  });

  it('is spent after the cap while a holder is down, then idle once released', () => {
    const capped = run([
      [press(), 0],
      [tick, 8],
    ]);
    expect(capped.state.phase).toBe('spent');
    expect(stepWhistleHold(capped.state, press('pointer'), 9).command).toBeNull();
    expect(stepWhistleHold(capped.state, release(), 9).state.phase).toBe('idle');
  });

  it('two holders keep it going until both let go', () => {
    const { commands } = run([
      [press('key'), 0],
      [press('pointer'), 0.1],
      [release('key'), 1],
      [tick, 5],
      [release('pointer'), 5],
      [tick, 5],
    ]);
    expect(commands).toEqual(['start', null, null, null, null, 'stop']);
  });

  it('release-all with two holders stops on the next tick after the minimum', () => {
    const { commands, state } = run([
      [press('key'), 0],
      [press('pointer'), 0],
      [releaseAll, 1],
      [tick, 1],
    ]);
    expect(commands).toEqual(['start', null, null, 'stop']);
    expect(state.held).toEqual([]);
  });

  it('release-all inside the minimum still waits for the minimum', () => {
    const { commands } = run([
      [press(), 0],
      [releaseAll, 0.1],
      [tick, 0.2],
      [tick, 0.35],
    ]);
    expect(commands).toEqual(['start', null, null, 'stop']);
  });

  it('release of a source not held changes nothing', () => {
    const state = createWhistleHold();
    const step = stepWhistleHold(state, release('pointer'), 1);
    expect(step.state).toBe(state);
    expect(step.command).toBeNull();
  });

  it('release-all with nothing held changes nothing', () => {
    const state = createWhistleHold();
    expect(stepWhistleHold(state, releaseAll, 1).state).toBe(state);
  });

  it('a re-press during the pending minimum cancels the release', () => {
    const { commands } = run([
      [press(), 0],
      [release(), 0.1],
      [press(), 0.2],
      [tick, 0.35],
      [release(), 1],
      [tick, 1],
    ]);
    expect(commands).toEqual(['start', null, null, null, null, 'stop']);
  });

  it('release-all while spent goes idle, and a press then starts again', () => {
    const { commands, state } = run([
      [press(), 0],
      [tick, 8],
      [releaseAll, 9],
      [press(), 10],
    ]);
    expect(commands).toEqual(['start', 'stop', null, 'start']);
    expect(state.phase).toBe('sounding');
  });

  it('ignores a non-finite clock', () => {
    const state = createWhistleHold();
    const step = stepWhistleHold(state, press(), Number.NaN);
    expect(step.state).toBe(state);
    expect(step.command).toBeNull();
  });

  it('keeps its constants', () => {
    expect(WHISTLE_MIN_SECONDS).toBe(0.35);
    expect(WHISTLE_MAX_SECONDS).toBe(8);
    expect(WHISTLE_MIN_SECONDS).toBeLessThan(WHISTLE_MAX_SECONDS);
  });

  it('never mutates the held array', () => {
    const first = stepWhistleHold(createWhistleHold(), press('key'), 0).state;
    const held = first.held;
    stepWhistleHold(first, press('pointer'), 0.1);
    stepWhistleHold(first, release('key'), 0.1);
    expect(held).toEqual(['key']);
  });
});

describe('whistleNeedsStart', () => {
  const sounding = stepWhistleHold(createWhistleHold(), press(), 0).state;

  it('asks for a start only while sounding with sound running and no voice', () => {
    expect(whistleNeedsStart(sounding, false, true)).toBe(true);
    expect(whistleNeedsStart(sounding, true, true)).toBe(false);
    expect(whistleNeedsStart(sounding, false, false)).toBe(false);
  });

  it('never restarts an idle or spent hold', () => {
    expect(whistleNeedsStart(createWhistleHold(), false, true)).toBe(false);
    const spent = stepWhistleHold(sounding, tick, 8).state;
    expect(spent.phase).toBe('spent');
    expect(whistleNeedsStart(spent, false, true)).toBe(false);
  });
});
