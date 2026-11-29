import { describe, expect, it, vi } from 'vitest';
import type { SoundCues } from './cues';
import {
  type AudioContextLike,
  type AudioParamLike,
  createSoundPlayer,
  type GainNodeLike,
  type OscillatorNodeLike,
} from './player';
import { SPATIAL_GLIDE_SECONDS } from './spatial';
import { MASTER_GAIN, squealRecipe, WHISTLE_PARTIALS } from './synth';

class FakeParam implements AudioParamLike {
  value = 0;
  targets: number[] = [];
  calls: { target: number; time: number; constant: number }[] = [];
  valueSets: number[] = [];
  setTargetAtTime(target: number, time = 0, constant = 0): void {
    this.targets.push(target);
    this.calls.push({ target, time, constant });
  }
  setValueAtTime(value = 0): void {
    this.valueSets.push(value);
  }
  linearRampToValueAtTime(): void {}
  exponentialRampToValueAtTime(): void {}
}

class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  type = '';
  buffer: { getChannelData(channel: number): Float32Array } | null = null;
  pan = new FakeParam();
  connections: unknown[] = [];
  connect(destination?: unknown): void {
    this.connections.push(destination);
  }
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
  panners: FakeNode[] = [];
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
  createStereoPanner(): FakeNode {
    const node = new FakeNode();
    this.panners.push(node);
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

describe('createSoundPlayer place', () => {
  it('place before unlock creates nothing and does not throw', () => {
    const { ctx, player } = setup();
    expect(() => player.place({ pan: 0.5, gain: 0.5 })).not.toThrow();
    expect(ctx.gains.length + ctx.panners.length).toBe(0);
  });

  it('unlock builds one panner and one spatial gain wired spatial, panner, master, destination', () => {
    const { ctx, player } = setup();
    player.unlock();
    expect(ctx.panners).toHaveLength(1);
    expect(ctx.gains).toHaveLength(3);
    const master = gainAt(ctx, 0);
    const spatial = gainAt(ctx, 2);
    const panner = ctx.panners[0] as FakeNode;
    expect(spatial.connections).toEqual([panner]);
    expect(panner.connections).toEqual([master]);
    expect(master.connections).toEqual([ctx.destination]);
  });

  it('place after unlock glides the pan and the spatial gain', () => {
    const { ctx, player } = setup();
    player.unlock();
    ctx.currentTime = 1.5;
    player.place({ pan: -0.5, gain: 0.4 });
    const panner = ctx.panners[0] as FakeNode;
    expect(panner.pan.calls.at(-1)).toEqual({ target: -0.5, time: 1.5, constant: SPATIAL_GLIDE_SECONDS });
    expect(gainAt(ctx, 2).gain.calls.at(-1)).toEqual({ target: 0.4, time: 1.5, constant: SPATIAL_GLIDE_SECONDS });
  });

  it('routes a chuff, the squeal and a whistle into the spatial gain, not the master', () => {
    const { ctx, player } = setup();
    player.unlock();
    const spatial = gainAt(ctx, 2);
    const master = gainAt(ctx, 0);
    expect(gainAt(ctx, 1).connections).toEqual([spatial]);
    const before = ctx.gains.length;
    player.play({ ...CUES, chuffs: 1, clanks: 1 });
    player.whistle();
    const oneShots = ctx.gains.slice(before);
    const targets = oneShots.flatMap((node) => node.connections);
    expect(targets).toContain(spatial);
    expect(targets).not.toContain(master);
  });

  it('mute still sets the master to 0 with a placement applied, leaving the spatial gain alone', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.place({ pan: 1, gain: 0.7 });
    const spatial = gainAt(ctx, 2);
    const callsBefore = spatial.gain.calls.length;
    player.setMuted(true);
    expect(gainAt(ctx, 0).gain.targets.at(-1)).toBe(0);
    expect(spatial.gain.calls).toHaveLength(callsBefore);
  });

  it('without createStereoPanner only the gain is placed and sounds still play', () => {
    const { ctx, player } = setup();
    Object.defineProperty(ctx, 'createStereoPanner', { value: undefined });
    player.unlock();
    expect(ctx.panners).toHaveLength(0);
    expect(gainAt(ctx, 2).connections).toEqual([gainAt(ctx, 0)]);
    player.place({ pan: 0.3, gain: 0.5 });
    expect(gainAt(ctx, 2).gain.calls.at(-1)?.target).toBe(0.5);
    player.play({ ...CUES, chuffs: 1 });
    expect(ctx.sources).toHaveLength(1);
  });

  it('applies a placement stored before unlock at unlock', () => {
    const { ctx, player } = setup();
    player.place({ pan: -0.8, gain: 0.3 });
    player.unlock();
    expect(gainAt(ctx, 2).gain.valueSets.at(-1)).toBe(0.3);
    expect((ctx.panners[0] as FakeNode).pan.valueSets.at(-1)).toBe(-0.8);
  });
});
