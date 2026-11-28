import { describe, expect, it, vi } from 'vitest';
import type { SoundCues } from './cues';
import {
  type AudioContextLike,
  type AudioParamLike,
  createSoundPlayer,
  type GainNodeLike,
  type OscillatorNodeLike,
} from './player';
import { MASTER_GAIN, squealRecipe, WHISTLE_PARTIALS } from './synth';

class FakeParam implements AudioParamLike {
  value = 0;
  targets: number[] = [];
  setTargetAtTime(target: number): void {
    this.targets.push(target);
  }
  setValueAtTime(): void {}
  linearRampToValueAtTime(): void {}
  exponentialRampToValueAtTime(): void {}
}

class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  type = '';
  buffer: { getChannelData(channel: number): Float32Array } | null = null;
  connect(): void {}
  start(): void {}
  stop(): void {}
}

class FakeContext implements AudioContextLike {
  currentTime = 0;
  state = 'running';
  sampleRate = 8000;
  destination = {};
  gains: FakeNode[] = [];
  oscillators: FakeNode[] = [];
  sources: FakeNode[] = [];
  resumed = 0;
  suspended = 0;
  closed = 0;
  async resume(): Promise<void> {
    this.resumed += 1;
  }
  async suspend(): Promise<void> {
    this.suspended += 1;
  }
  async close(): Promise<void> {
    this.closed += 1;
  }
  createGain(): GainNodeLike {
    const node = new FakeNode();
    this.gains.push(node);
    return node;
  }
  createOscillator(): OscillatorNodeLike {
    const node = new FakeNode();
    this.oscillators.push(node);
    return node;
  }
  createBiquadFilter(): FakeNode {
    return new FakeNode();
  }
  createBuffer(_channels: number, length: number): { getChannelData(): Float32Array } {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  createBufferSource(): FakeNode {
    const node = new FakeNode();
    this.sources.push(node);
    return node;
  }
}

function gainAt(ctx: FakeContext, index: number): FakeNode {
  const node = ctx.gains[index];
  if (!node) throw new Error(`no gain node at ${index}`);
  return node;
}

const CUES: SoundCues = { chuffs: 0, chuffStrength: 0.5, squeal: 0, clanks: 0, softClanks: 0 };

function setup(): { ctx: FakeContext; make: ReturnType<typeof vi.fn>; player: ReturnType<typeof createSoundPlayer> } {
  const ctx = new FakeContext();
  const make = vi.fn(() => ctx);
  return { ctx, make, player: createSoundPlayer(make) };
}

describe('createSoundPlayer', () => {
  it('makes no context and creates no node before unlock', () => {
    const { ctx, make, player } = setup();
    expect(() => {
      player.play({ ...CUES, chuffs: 2, clanks: 1 });
      player.whistle();
      player.setMuted(true);
    }).not.toThrow();
    expect(make).not.toHaveBeenCalled();
    expect(player.unlocked).toBe(false);
    expect(ctx.gains.length + ctx.oscillators.length + ctx.sources.length).toBe(0);
  });

  it('unlocks once: one context, one resume', () => {
    const { ctx, make, player } = setup();
    player.unlock();
    player.unlock();
    expect(make).toHaveBeenCalledTimes(1);
    expect(ctx.resumed).toBe(1);
    expect(player.unlocked).toBe(true);
  });

  it('sets the master gain to 0 on mute and back on unmute', () => {
    const { ctx, player } = setup();
    player.unlock();
    const master = gainAt(ctx, 0);
    player.setMuted(true);
    expect(master.gain.targets.at(-1)).toBe(0);
    player.setMuted(false);
    expect(master.gain.targets.at(-1)).toBe(MASTER_GAIN);
  });

  it('honours a mute set before unlock', () => {
    const { ctx, player } = setup();
    player.setMuted(true);
    player.unlock();
    expect(gainAt(ctx, 0).gain.value).toBe(0);
    expect(player.muted).toBe(true);
  });

  it('creates one buffer source per chuff', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.play({ ...CUES, chuffs: 2 });
    expect(ctx.sources).toHaveLength(2);
  });

  it('queues no one-shots while the context is suspended, so nothing bursts on resume', () => {
    const { ctx, player } = setup();
    ctx.state = 'suspended';
    player.unlock();
    player.play({ ...CUES, chuffs: 2, clanks: 1, softClanks: 1 });
    const oscillatorsBefore = ctx.oscillators.length;
    player.whistle();
    expect(ctx.sources).toHaveLength(0);
    expect(ctx.oscillators).toHaveLength(oscillatorsBefore);
    ctx.state = 'running';
    player.play({ ...CUES, chuffs: 2 });
    expect(ctx.sources).toHaveLength(2);
  });

  it('creates one oscillator per whistle partial', () => {
    const { ctx, player } = setup();
    player.unlock();
    const before = ctx.oscillators.length;
    player.whistle();
    expect(ctx.oscillators.length - before).toBe(WHISTLE_PARTIALS.length);
  });

  it('creates oscillators for clanks and soft clanks', () => {
    const { ctx, player } = setup();
    player.unlock();
    const before = ctx.oscillators.length;
    player.play({ ...CUES, clanks: 1, softClanks: 1 });
    expect(ctx.oscillators.length - before).toBe(6);
  });

  it('follows the squeal cue, including back to 0', () => {
    const { ctx, player } = setup();
    player.unlock();
    const squealGain = gainAt(ctx, 1);
    player.play({ ...CUES, squeal: 0.5 });
    expect(squealGain.gain.targets.at(-1)).toBe(squealRecipe(0.5).gain);
    player.play({ ...CUES, squeal: 0 });
    expect(squealGain.gain.targets.at(-1)).toBe(0);
  });

  it('forwards suspend and resume only when unlocked', () => {
    const { ctx, player } = setup();
    player.suspend();
    player.resume();
    expect(ctx.suspended + ctx.resumed).toBe(0);
    player.unlock();
    player.suspend();
    player.resume();
    expect(ctx.suspended).toBe(1);
    expect(ctx.resumed).toBe(2);
  });

  it('resumes again on a later unlock while the context is not running', () => {
    const { ctx, player } = setup();
    ctx.state = 'suspended';
    player.unlock();
    expect(player.running).toBe(false);
    expect(ctx.resumed).toBe(1);
    player.unlock();
    expect(ctx.resumed).toBe(2);
    ctx.state = 'running';
    expect(player.running).toBe(true);
    player.unlock();
    expect(ctx.resumed).toBe(2);
  });

  it('swallows a refused resume', async () => {
    const { ctx, player } = setup();
    ctx.resume = () => Promise.reject(new Error('refused'));
    expect(() => player.unlock()).not.toThrow();
    await Promise.resolve();
  });

  it('stays silent, without throwing, when the browser cannot make a context', () => {
    const make = vi.fn((): AudioContextLike => {
      throw new ReferenceError('AudioContext is not defined');
    });
    const player = createSoundPlayer(make);
    expect(() => player.unlock()).not.toThrow();
    expect(player.unavailable).toBe(true);
    expect(player.unlocked).toBe(false);
    expect(player.running).toBe(false);
    expect(() => {
      player.unlock();
      player.whistle();
      player.play({ ...CUES, chuffs: 2, clanks: 1 });
    }).not.toThrow();
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('closes a half-built context and stays silent when setting it up fails', () => {
    const { ctx, player } = setup();
    ctx.createBuffer = () => {
      throw new Error('no buffer');
    };
    expect(() => player.unlock()).not.toThrow();
    expect(player.unavailable).toBe(true);
    expect(player.unlocked).toBe(false);
    expect(ctx.closed).toBe(1);
  });

  it('closes the context on dispose', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.dispose();
    expect(ctx.closed).toBe(1);
    expect(player.unlocked).toBe(false);
  });
});
