import { describe, expect, it, vi } from 'vitest';
import type { CarSound } from './cars';
import type { SoundCues } from './cues';
import { ECHO_GLIDE_SECONDS } from './echo';
import {
  type AudioContextLike,
  type AudioParamLike,
  createSoundPlayer,
  type DelayNodeLike,
  type GainNodeLike,
  type OscillatorNodeLike,
  TOOT_SECONDS,
} from './player';
import { SPATIAL_GLIDE_SECONDS } from './spatial';
import {
  HORN_PARTIALS,
  chimeRecipe,
  clankRecipe,
  echoRecipe,
  HUM_GLIDE_SECONDS,
  humRecipe,
  MASTER_GAIN,
  squealRecipe,
  WHISTLE_PARTIALS,
  WHISTLE_PEAK,
  WHISTLE_RELEASE_SECONDS,
  whistleRecipe,
} from './synth';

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
  ramps: { value: number; time: number }[] = [];
  cancels: number[] = [];
  linearRampToValueAtTime(value = 0, time = 0): void {
    this.ramps.push({ value, time });
  }
  cancelScheduledValues(time = 0): void {
    this.cancels.push(time);
  }
  exponentialRampToValueAtTime(): void {}
}

class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  type = '';
  buffer: { getChannelData(channel: number): Float32Array } | null = null;
  pan = new FakeParam();
  readonly delayTime = new FakeParam();
  connections: unknown[] = [];
  connect(destination?: unknown): void {
    this.connections.push(destination);
  }
  started: number[] = [];
  stopped: number[] = [];
  start(when = 0): void {
    this.started.push(when);
  }
  stop(when = 0): void {
    this.stopped.push(when);
  }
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
  filters: FakeNode[] = [];
  delays: FakeNode[] = [];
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
  createDelay(): DelayNodeLike {
    const node = new FakeNode();
    this.delays.push(node);
    return node;
  }
  createOscillator(): OscillatorNodeLike {
    const node = new FakeNode();
    this.oscillators.push(node);
    return node;
  }
  createBiquadFilter(): FakeNode {
    const node = new FakeNode();
    this.filters.push(node);
    return node;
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
      player.startWhistle();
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
    player.startWhistle();
    expect(ctx.sources).toHaveLength(0);
    expect(ctx.oscillators).toHaveLength(oscillatorsBefore);
    ctx.state = 'running';
    player.play({ ...CUES, chuffs: 2 });
    expect(ctx.sources).toHaveLength(2);
  });

  it('creates one oscillator per whistle partial and ramps the voice to its peak', () => {
    const { ctx, player } = setup();
    player.unlock();
    const before = ctx.oscillators.length;
    const gainsBefore = ctx.gains.length;
    ctx.currentTime = 2;
    player.startWhistle();
    expect(ctx.oscillators.length - before).toBe(WHISTLE_PARTIALS.length);
    const voice = gainAt(ctx, gainsBefore);
    expect(voice.gain.ramps).toEqual([{ value: WHISTLE_PEAK, time: 2 + whistleRecipe().attack }]);
  });

  it('reports whether a whistle voice sounds', () => {
    const { player } = setup();
    player.unlock();
    expect(player.whistling).toBe(false);
    player.startWhistle();
    expect(player.whistling).toBe(true);
    player.stopWhistle();
    expect(player.whistling).toBe(false);
  });

  it('a second startWhistle while it sounds creates nothing more', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.startWhistle();
    const oscillators = ctx.oscillators.length;
    const gains = ctx.gains.length;
    player.startWhistle();
    expect(ctx.oscillators).toHaveLength(oscillators);
    expect(ctx.gains).toHaveLength(gains);
  });

  it('stopWhistle fades the voice to 0 and stops every oscillator after the release', () => {
    const { ctx, player } = setup();
    player.unlock();
    const first = ctx.oscillators.length;
    const gainsBefore = ctx.gains.length;
    player.startWhistle();
    ctx.currentTime = 3;
    player.stopWhistle();
    const voice = gainAt(ctx, gainsBefore);
    expect(voice.gain.cancels).toEqual([3]);
    expect(voice.gain.ramps.at(-1)).toEqual({ value: 0, time: 3 + WHISTLE_RELEASE_SECONDS });
    for (const osc of ctx.oscillators.slice(first)) expect(osc.stopped).toEqual([3 + WHISTLE_RELEASE_SECONDS]);
  });

  it('stopWhistle with nothing sounding does nothing, and the whistle can start again after a stop', () => {
    const { ctx, player } = setup();
    player.unlock();
    expect(() => player.stopWhistle()).not.toThrow();
    const before = ctx.oscillators.length;
    player.startWhistle();
    player.stopWhistle();
    player.stopWhistle();
    player.startWhistle();
    expect(ctx.oscillators.length - before).toBe(2 * WHISTLE_PARTIALS.length);
  });

  it('dispose stops a sounding whistle before closing', () => {
    const { ctx, player } = setup();
    player.unlock();
    const first = ctx.oscillators.length;
    player.startWhistle();
    player.dispose();
    for (const osc of ctx.oscillators.slice(first)) expect(osc.stopped).toHaveLength(1);
    expect(ctx.closed).toBe(1);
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
      player.startWhistle();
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
    player.startWhistle();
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

const car = (id: number, extra: Partial<CarSound> = {}): CarSound => ({
  id,
  hum: 0.5,
  pitch: 0.25,
  honk: false,
  placement: { pan: 0, gain: 1 },
  ...extra,
});

describe('createSoundPlayer playCars', () => {
  it('creates no node and does not throw before unlock', () => {
    const { ctx, player } = setup();
    expect(() => player.playCars([car(0), car(1)])).not.toThrow();
    expect(ctx.gains.length + ctx.oscillators.length + ctx.filters.length + ctx.panners.length).toBe(0);
  });

  it('builds one voice per car wired into the master, not the engine spatial gain, once', () => {
    const { ctx, player } = setup();
    player.unlock();
    const base = { gains: ctx.gains.length, oscs: ctx.oscillators.length, panners: ctx.panners.length };
    player.playCars([car(0), car(1)]);
    expect(ctx.oscillators.length - base.oscs).toBe(2);
    expect(ctx.filters).toHaveLength(2);
    expect(ctx.gains.length - base.gains).toBe(4);
    expect(ctx.panners.length - base.panners).toBe(2);
    const master = gainAt(ctx, 0);
    const engineSpatial = gainAt(ctx, 2);
    for (let i = 0; i < 2; i += 1) {
      const osc = ctx.oscillators[base.oscs + i] as FakeNode;
      const filter = ctx.filters[i] as FakeNode;
      const hum = gainAt(ctx, base.gains + 2 * i);
      const spatial = gainAt(ctx, base.gains + 2 * i + 1);
      const panner = ctx.panners[base.panners + i] as FakeNode;
      expect(osc.connections).toEqual([filter]);
      expect(filter.connections).toEqual([hum]);
      expect(hum.connections).toEqual([spatial]);
      expect(spatial.connections).toEqual([panner]);
      expect(panner.connections).toEqual([master]);
      expect(engineSpatial.connections).not.toContain(spatial);
    }
    player.playCars([car(0), car(1)]);
    expect(ctx.oscillators.length - base.oscs).toBe(2);
    expect(ctx.gains.length - base.gains).toBe(4);
  });

  it('glides the hum level and the placement of each car, and gives two cars two pans', () => {
    const { ctx, player } = setup();
    player.unlock();
    const base = ctx.gains.length;
    ctx.currentTime = 2;
    player.playCars([
      car(0, { placement: { pan: -0.7, gain: 0.8 } }),
      car(1, { placement: { pan: 0.6, gain: 0.4 } }),
    ]);
    const hum = gainAt(ctx, base);
    expect(hum.gain.calls.at(-1)).toEqual({
      target: humRecipe(0.5, 0.25).gain,
      time: 2,
      constant: HUM_GLIDE_SECONDS,
    });
    expect(gainAt(ctx, base + 1).gain.calls.at(-1)).toEqual({ target: 0.8, time: 2, constant: SPATIAL_GLIDE_SECONDS });
    const pans = ctx.panners.slice(1).map((p) => p.pan.calls.at(-1)?.target);
    expect(pans).toEqual([-0.7, 0.6]);
    expect(ctx.oscillators[1]?.frequency.calls.at(-1)?.target).toBe(humRecipe(0.5, 0.25).hz);
  });

  it('fades a car missing from a frame to silence', () => {
    const { ctx, player } = setup();
    player.unlock();
    const base = ctx.gains.length;
    player.playCars([car(0), car(1)]);
    player.playCars([car(0)]);
    expect(gainAt(ctx, base + 2).gain.targets.at(-1)).toBe(0);
    expect(gainAt(ctx, base).gain.targets.at(-1)).toBe(humRecipe(0.5, 0.25).gain);
  });

  it('toots with the horn notes only while the sound is running', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.playCars([car(0)]);
    const before = ctx.oscillators.length;
    player.playCars([car(0, { honk: true })]);
    const horns = ctx.oscillators.slice(before);
    expect(horns).toHaveLength(HORN_PARTIALS.length);
    expect(horns.every((o) => o.type === 'square')).toBe(true);
    ctx.state = 'suspended';
    player.playCars([car(0, { honk: true })]);
    expect(ctx.oscillators.length).toBe(before + HORN_PARTIALS.length);
  });

  it('still hums without createStereoPanner, straight into the master', () => {
    const { ctx, player } = setup();
    Object.defineProperty(ctx, 'createStereoPanner', { value: undefined });
    player.unlock();
    const base = ctx.gains.length;
    player.playCars([car(0)]);
    expect(ctx.panners).toHaveLength(0);
    expect(gainAt(ctx, base + 1).connections).toEqual([gainAt(ctx, 0)]);
    expect(gainAt(ctx, base).gain.targets.at(-1)).toBe(humRecipe(0.5, 0.25).gain);
  });

  it('mute still drives the master to 0 and leaves every car gain alone', () => {
    const { ctx, player } = setup();
    player.unlock();
    const base = ctx.gains.length;
    player.playCars([car(0)]);
    const hum = gainAt(ctx, base);
    const spatial = gainAt(ctx, base + 1);
    const humCalls = hum.gain.calls.length;
    const spatialCalls = spatial.gain.calls.length;
    player.setMuted(true);
    expect(gainAt(ctx, 0).gain.targets.at(-1)).toBe(0);
    expect(hum.gain.calls).toHaveLength(humCalls);
    expect(spatial.gain.calls).toHaveLength(spatialCalls);
  });

  it('creates nothing after dispose', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.dispose();
    const before = ctx.gains.length + ctx.oscillators.length + ctx.filters.length;
    player.playCars([car(0)]);
    expect(ctx.gains.length + ctx.oscillators.length + ctx.filters.length).toBe(before);
  });
});

class NoDelayContext extends FakeContext {
  override createDelay = undefined as unknown as FakeContext['createDelay'];
}

class NoPannerContext extends FakeContext {
  override createStereoPanner = undefined as unknown as FakeContext['createStereoPanner'];
}

describe('createSoundPlayer echo', () => {
  const WET = echoRecipe().wet;

  it('setEcho before unlock creates nothing, and unlock then builds the stage at the stored level', () => {
    const { ctx, player } = setup();
    expect(() => player.setEcho(0.6)).not.toThrow();
    expect(ctx.gains.length + ctx.delays.length).toBe(0);
    player.unlock();
    expect(ctx.delays).toHaveLength(1);
    expect(ctx.filters).toHaveLength(1);
    expect(ctx.gains).toHaveLength(5);
    expect(gainAt(ctx, 3).gain.valueSets).toEqual([0.6 * WET]);
  });

  it('setEcho(0) after unlock builds nothing', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.setEcho(0);
    expect(ctx.delays).toHaveLength(0);
    expect(ctx.gains).toHaveLength(3);
  });

  it('setEcho(0.5) after unlock builds one echo stage wired panner, send, delay, filter, feedback, master', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.setEcho(0.5);
    expect(ctx.delays).toHaveLength(1);
    expect(ctx.filters).toHaveLength(1);
    const master = gainAt(ctx, 0);
    const send = gainAt(ctx, 3);
    const feedback = gainAt(ctx, 4);
    const delay = ctx.delays[0] as FakeNode;
    const filter = ctx.filters[0] as FakeNode;
    const panner = ctx.panners[0] as FakeNode;
    expect(delay.delayTime.value).toBe(echoRecipe().delaySeconds);
    expect(filter.type).toBe('lowpass');
    expect(filter.frequency.value).toBe(echoRecipe().filterHz);
    expect(feedback.gain.value).toBe(echoRecipe().feedback);
    expect(panner.connections).toEqual([master, send]);
    expect(send.connections).toEqual([delay]);
    expect(delay.connections).toEqual([filter]);
    expect(filter.connections).toEqual([feedback, master]);
    expect(feedback.connections).toEqual([delay]);
  });

  it('a second setEcho builds nothing more and glides the send', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.setEcho(0.5);
    ctx.currentTime = 2;
    player.setEcho(0.25);
    expect(ctx.delays).toHaveLength(1);
    expect(ctx.gains).toHaveLength(5);
    expect(gainAt(ctx, 3).gain.calls.at(-1)).toEqual({ target: 0.25 * WET, time: 2, constant: ECHO_GLIDE_SECONDS });
  });

  it('reads NaN as nothing and clamps 3 to full', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.setEcho(0.5);
    player.setEcho(Number.NaN);
    expect(gainAt(ctx, 3).gain.targets.at(-1)).toBe(0);
    player.setEcho(3);
    expect(gainAt(ctx, 3).gain.targets.at(-1)).toBe(WET);
  });

  it('mute still silences with the echo built', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.setEcho(1);
    const send = gainAt(ctx, 3);
    const targets = [...send.gain.targets];
    player.setMuted(true);
    expect(gainAt(ctx, 0).gain.targets.at(-1)).toBe(0);
    expect(send.gain.targets).toEqual(targets);
    expect((ctx.filters[0] as FakeNode).connections).toContain(gainAt(ctx, 0));
    expect((ctx.filters[0] as FakeNode).connections).not.toContain(ctx.destination);
  });

  it('skips the stage on a context without a delay line and still chuffs', () => {
    const ctx = new NoDelayContext();
    const player = createSoundPlayer(() => ctx);
    player.unlock();
    expect(() => player.setEcho(0.5)).not.toThrow();
    expect(ctx.gains).toHaveLength(3);
    player.play({ ...CUES, chuffs: 1 });
    expect(ctx.sources).toHaveLength(1);
  });

  it('taps the send from the spatial gain when there is no panner', () => {
    const ctx = new NoPannerContext();
    const player = createSoundPlayer(() => ctx);
    player.unlock();
    player.setEcho(0.5);
    const send = gainAt(ctx, 3);
    expect(gainAt(ctx, 2).connections).toContain(send);
  });

  it('keeps a car dry', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.setEcho(0.5);
    player.playCars([car(0)]);
    const send = gainAt(ctx, 3);
    const master = gainAt(ctx, 0);
    const carSpatial = ctx.gains[ctx.gains.length - 1] as FakeNode;
    const carPanner = ctx.panners[1] as FakeNode;
    expect(carSpatial.connections).toEqual([carPanner]);
    expect(carPanner.connections).toEqual([master]);
    const feeders = [...ctx.gains, ...ctx.panners, ...ctx.filters, ...ctx.oscillators].filter((node) => node.connections.includes(send));
    expect(feeders).toEqual([ctx.panners[0]]);
  });

  it('dispose then setEcho does not throw and creates nothing', () => {
    const { ctx, player } = setup();
    player.unlock();
    player.dispose();
    const before = ctx.gains.length + ctx.delays.length;
    expect(() => player.setEcho(0.5)).not.toThrow();
    expect(ctx.gains.length + ctx.delays.length).toBe(before);
  });
});

describe('the loop chime', () => {
  it('is silent before unlock and goes into the master, so mute cuts it', () => {
    const context = new FakeContext();
    const player = createSoundPlayer(() => context);
    player.chime();
    expect(context.oscillators).toHaveLength(0);
    player.unlock();
    const gains = context.gains.length;
    const oscillators = context.oscillators.length;
    player.chime();
    const master = context.gains[0];
    expect(context.oscillators.length - oscillators).toBe(chimeRecipe().notes.length);
    for (const gain of context.gains.slice(gains)) expect(gain.connections).toEqual([master]);
  });

  it('does nothing while the context is not running', () => {
    const context = new FakeContext();
    const player = createSoundPlayer(() => context);
    player.unlock();
    context.state = 'suspended';
    const before = context.oscillators.length;
    player.chime();
    expect(context.oscillators).toHaveLength(before);
  });
});

describe('toot', () => {
  const unlocked = () => {
    const ctx = new FakeContext();
    const player = createSoundPlayer(() => ctx);
    player.unlock();
    return { ctx, player };
  };

  it('is silent before the sound is unlocked', () => {
    const ctx = new FakeContext();
    createSoundPlayer(() => ctx).toot();
    expect(ctx.oscillators).toHaveLength(0);
  });

  it('sounds one short whistle that stops by itself', () => {
    const { ctx, player } = unlocked();
    const before = ctx.oscillators.length;
    player.toot();
    const made = ctx.oscillators.slice(before);
    expect(made).toHaveLength(WHISTLE_PARTIALS.length);
    for (const osc of made) expect(osc.stopped).toEqual([TOOT_SECONDS + WHISTLE_RELEASE_SECONDS]);
    expect(player.whistling).toBe(false);
  });

  it('does nothing while the held whistle sounds', () => {
    const { ctx, player } = unlocked();
    player.startWhistle();
    const before = ctx.oscillators.length;
    player.toot();
    expect(ctx.oscillators).toHaveLength(before);
  });
});

describe('couple', () => {
  it('clanks once, and not before unlock, while muted or while suspended', () => {
    const context = new FakeContext();
    const player = createSoundPlayer(() => context);
    player.couple();
    expect(context.oscillators).toHaveLength(0);
    player.unlock();
    const before = context.oscillators.length;
    player.setMuted(true);
    player.couple();
    expect(context.oscillators).toHaveLength(before);
    player.setMuted(false);
    context.state = 'suspended';
    player.couple();
    expect(context.oscillators).toHaveLength(before);
    context.state = 'running';
    player.couple();
    expect(context.oscillators.length - before).toBe(clankRecipe(false).partials.length);
  });
});
