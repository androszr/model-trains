/**
 * The one Web Audio adapter. It sees only the minimal `AudioContextLike`
 * surface; `src/app.ts` is the one place that names the real constructor.
 * Before `unlock()` every method is a no-op and no context exists, because a
 * browser refuses sound until the person has touched the page.
 */
import type { CarSound } from './cars';
import type { SoundCues } from './cues';
import { ECHO_GLIDE_SECONDS } from './echo';
import { type SoundPlacement, SPATIAL_GLIDE_SECONDS } from './spatial';
import {
  chimeRecipe,
  chuffRecipe,
  clankRecipe,
  echoRecipe,
  HORN_PEAK,
  hornRecipe,
  HUM_GLIDE_SECONDS,
  humRecipe,
  MASTER_GAIN,
  noiseSamples,
  squealRecipe,
  WHISTLE_PEAK,
  whistleRecipe,
} from './synth';

export interface AudioParamLike {
  value: number;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
  setValueAtTime(value: number, startTime: number): unknown;
  cancelScheduledValues(startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
}

export interface AudioNodeLike {
  connect(destination: unknown): unknown;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: string;
  readonly frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: string;
  readonly frequency: AudioParamLike;
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface BufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface StereoPannerLike extends AudioNodeLike {
  readonly pan: AudioParamLike;
}

export interface DelayNodeLike extends AudioNodeLike {
  readonly delayTime: AudioParamLike;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: string;
  readonly sampleRate: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
  createGain(): GainNodeLike;
  /** Absent on old browsers: the sounds then keep their distance gain and lose only the pan. */
  createStereoPanner?(): StereoPannerLike;
  /** Absent on a browser without a delay line: the tunnel echo is then skipped. */
  createDelay?(maxDelaySeconds: number): DelayNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): BufferSourceNodeLike;
}

export interface SoundPlayer {
  unlock(): void;
  readonly unlocked: boolean;
  /** True once the context exists and the browser lets it run. */
  readonly running: boolean;
  /** True once the browser has refused to make a context at all: sound stays off for good. */
  readonly unavailable: boolean;
  setMuted(flag: boolean): void;
  readonly muted: boolean;
  play(cues: SoundCues): void;
  /** Where the engine sits relative to the camera: glides the stereo pan and the gain. */
  place(placement: SoundPlacement): void;
  /** How far inside the tunnel the engine is, 0 outside to 1 deep inside: glides the echo's level. */
  setEcho(wet: number): void;
  /** Every car's hum level, toot and placement for this frame; call it every frame the road exists. */
  playCars(sounds: readonly CarSound[]): void;
  /** Starts the held whistle; a no-op while it already sounds or before unlock. */
  startWhistle(): void;
  /** True while a held whistle voice is sounding. */
  readonly whistling: boolean;
  /** Fades the held whistle out; a no-op when none sounds. */
  stopWhistle(): void;
  /** The two rising notes of a closed loop, into the master (so mute cuts them); a no-op before unlock. */
  chime(): void;
  /** One clank as the wagons couple on; silent while muted or locked. */
  couple(): void;
  /** One short whistle by itself; nothing while the held whistle sounds. */
  toot(): void;
  suspend(): void;
  resume(): void;
  dispose(): void;
}

interface CarVoice {
  osc: OscillatorNodeLike;
  filter: BiquadFilterNodeLike;
  hum: GainNodeLike;
  spatial: GainNodeLike;
  panner: StereoPannerLike | null;
}

const NOISE_SECONDS = 0.25;
const SILENCE = 0.0001;
/** How long a toot holds before it fades. */
export const TOOT_SECONDS = 0.35;

function swallow(result: Promise<void> | undefined): void {
  // A browser may still refuse (iOS in silent mode); never throw past a frame.
  result?.catch(() => undefined);
}

export function createSoundPlayer(makeContext: () => AudioContextLike): SoundPlayer {
  let ctx: AudioContextLike | null = null;
  let master: GainNodeLike | null = null;
  let spatialGain: GainNodeLike | null = null;
  let panner: StereoPannerLike | null = null;
  let placement: SoundPlacement | null = null;
  let noise: AudioBufferLike | null = null;
  let squealOsc: OscillatorNodeLike | null = null;
  let squealGain: GainNodeLike | null = null;
  let whistleVoice: { oscillators: OscillatorNodeLike[]; gain: GainNodeLike } | null = null;
  let echoWet = 0;
  let echo: { send: GainNodeLike; delay: DelayNodeLike; filter: BiquadFilterNodeLike; feedback: GainNodeLike } | null = null;
  let muted = false;
  let unavailable = false;
  const voices = new Map<number, CarVoice>();

  // The tunnel's echo: built on the first need, so a layout without a tunnel
  // keeps the plain graph. Tapped from the engine's stage, returned into the
  // master (so mute cuts it); a car's voice never passes through it.
  const buildEcho = (): void => {
    if (!ctx || !spatialGain || !master || !ctx.createDelay || echo) return;
    const recipe = echoRecipe();
    const send = ctx.createGain();
    send.gain.value = 0;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = recipe.delaySeconds;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = recipe.filterHz;
    const feedback = ctx.createGain();
    feedback.gain.value = recipe.feedback;
    (panner ?? spatialGain).connect(send);
    send.connect(delay);
    delay.connect(filter);
    filter.connect(feedback);
    feedback.connect(delay);
    filter.connect(master);
    echo = { send, delay, filter, feedback };
  };

  const clank = (soft: boolean): void => {
    if (!ctx || !spatialGain) return;
    const now = ctx.currentTime;
    const recipe = clankRecipe(soft);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(recipe.peak, now);
    gain.gain.exponentialRampToValueAtTime(SILENCE, now + recipe.seconds);
    gain.connect(spatialGain);
    for (const hz of recipe.partials) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = hz;
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + recipe.seconds);
    }
  };

  const chuff = (strength: number): void => {
    if (!ctx || !spatialGain || !noise) return;
    const now = ctx.currentTime;
    const recipe = chuffRecipe(strength);
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = recipe.filterHz;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(recipe.peak, now);
    gain.gain.exponentialRampToValueAtTime(SILENCE, now + recipe.seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(spatialGain);
    source.start(now);
    source.stop(now + recipe.seconds);
  };

  // One voice per car, wired into the master on its own: the engine's shared
  // spatial stage carries the engine's placement, never a car's.
  const voiceFor = (id: number, pitch: number): CarVoice | null => {
    const existing = voices.get(id);
    if (existing) return existing;
    if (!ctx || !master) return null;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = humRecipe(0, pitch).hz;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = humRecipe(0, pitch).filterHz;
    const hum = ctx.createGain();
    hum.gain.value = 0;
    const spatial = ctx.createGain();
    spatial.gain.value = 1;
    osc.connect(filter);
    filter.connect(hum);
    hum.connect(spatial);
    let carPanner: StereoPannerLike | null = null;
    if (ctx.createStereoPanner) {
      carPanner = ctx.createStereoPanner();
      carPanner.pan.value = 0;
      spatial.connect(carPanner);
      carPanner.connect(master);
    } else {
      spatial.connect(master);
    }
    osc.start();
    const voice: CarVoice = { osc, filter, hum, spatial, panner: carPanner };
    voices.set(id, voice);
    return voice;
  };

  const horn = (voice: CarVoice): void => {
    if (!ctx) return;
    const now = ctx.currentTime;
    const recipe = hornRecipe();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(HORN_PEAK, now + recipe.attack);
    gain.gain.setValueAtTime(HORN_PEAK, now + recipe.seconds - recipe.release);
    gain.gain.linearRampToValueAtTime(0, now + recipe.seconds);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = recipe.filterHz;
    filter.connect(gain);
    gain.connect(voice.spatial);
    for (const partial of recipe.partials) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = partial.hz;
      const partialGain = ctx.createGain();
      partialGain.gain.value = partial.gain / recipe.partials.length;
      osc.connect(partialGain);
      partialGain.connect(filter);
      osc.start(now);
      osc.stop(now + recipe.seconds);
    }
  };

  return {
    unlock() {
      if (ctx) {
        // A later gesture retries a context the browser left suspended.
        if (ctx.state !== 'running') swallow(ctx.resume());
        return;
      }
      if (unavailable) return;
      // No Web Audio, or the browser refuses another context: stay silent
      // rather than throw out of every click, and never try again.
      let made: AudioContextLike | null = null;
      try {
        made = makeContext();
        ctx = made;
        master = made.createGain();
        master.gain.value = muted ? 0 : MASTER_GAIN;
        master.connect(made.destination);
        const length = Math.floor(made.sampleRate * NOISE_SECONDS);
        noise = made.createBuffer(1, length, made.sampleRate);
        noise.getChannelData(0).set(noiseSamples(length, 1));
        squealGain = made.createGain();
        squealGain.gain.value = 0;
        spatialGain = made.createGain();
        spatialGain.gain.value = 1;
        if (made.createStereoPanner) {
          panner = made.createStereoPanner();
          panner.pan.value = 0;
          spatialGain.connect(panner);
          panner.connect(master);
        } else {
          spatialGain.connect(master);
        }
        if (placement) {
          spatialGain.gain.setValueAtTime(placement.gain, made.currentTime);
          panner?.pan.setValueAtTime(placement.pan, made.currentTime);
        }
        if (echoWet > 0) {
          buildEcho();
          echo?.send.gain.setValueAtTime(echoWet * echoRecipe().wet, made.currentTime);
        }
        squealGain.connect(spatialGain);
        squealOsc = made.createOscillator();
        squealOsc.type = 'sawtooth';
        squealOsc.frequency.value = squealRecipe(0).hz;
        squealOsc.connect(squealGain);
        squealOsc.start();
        swallow(made.resume());
      } catch {
        unavailable = true;
        try {
          if (made) swallow(made.close());
        } catch {
          // Already broken; nothing left to release.
        }
        ctx = null;
        master = null;
        spatialGain = null;
        panner = null;
        echo = null;
        noise = null;
        squealOsc = null;
        squealGain = null;
        voices.clear();
      }
    },
    get unlocked() {
      return ctx !== null;
    },
    setMuted(flag) {
      muted = flag;
      if (ctx && master) master.gain.setTargetAtTime(flag ? 0 : MASTER_GAIN, ctx.currentTime, 0.02);
    },
    get whistling() {
      return whistleVoice !== null;
    },
    get running() {
      return ctx !== null && ctx.state === 'running';
    },
    get unavailable() {
      return unavailable;
    },
    get muted() {
      return muted;
    },
    play(cues) {
      if (!ctx || !spatialGain) return;
      if (squealGain && squealOsc) {
        const recipe = squealRecipe(cues.squeal);
        squealGain.gain.setTargetAtTime(recipe.gain, ctx.currentTime, 0.05);
        squealOsc.frequency.setTargetAtTime(recipe.hz, ctx.currentTime, 0.05);
      }
      // A suspended context's clock stands still: one-shots queued now would all
      // start together as one burst on the next resume.
      if (ctx.state !== 'running') return;
      for (let i = 0; i < cues.chuffs; i += 1) chuff(cues.chuffStrength);
      for (let i = 0; i < cues.clanks; i += 1) clank(false);
      for (let i = 0; i < cues.softClanks; i += 1) clank(true);
    },
    setEcho(wet) {
      echoWet = Number.isFinite(wet) ? Math.min(1, Math.max(0, wet)) : 0;
      if (!ctx) return;
      if (echoWet > 0 && !echo) buildEcho();
      echo?.send.gain.setTargetAtTime(echoWet * echoRecipe().wet, ctx.currentTime, ECHO_GLIDE_SECONDS);
    },
    playCars(sounds) {
      if (!ctx || !master) return;
      const now = ctx.currentTime;
      const present = new Set<number>();
      for (const sound of sounds) {
        const voice = voiceFor(sound.id, sound.pitch);
        if (!voice) continue;
        present.add(sound.id);
        const recipe = humRecipe(sound.hum, sound.pitch);
        voice.hum.gain.setTargetAtTime(recipe.gain, now, HUM_GLIDE_SECONDS);
        voice.osc.frequency.setTargetAtTime(recipe.hz, now, HUM_GLIDE_SECONDS);
        voice.filter.frequency.setTargetAtTime(recipe.filterHz, now, HUM_GLIDE_SECONDS);
        voice.spatial.gain.setTargetAtTime(sound.placement.gain, now, SPATIAL_GLIDE_SECONDS);
        voice.panner?.pan.setTargetAtTime(sound.placement.pan, now, SPATIAL_GLIDE_SECONDS);
        // A one-shot queued on a stopped clock would burst on resume; the hum targets are harmless.
        if (sound.honk && ctx.state === 'running') horn(voice);
      }
      for (const [id, voice] of voices) {
        if (!present.has(id)) voice.hum.gain.setTargetAtTime(0, now, HUM_GLIDE_SECONDS);
      }
    },
    startWhistle() {
      if (!ctx || !spatialGain || ctx.state !== 'running' || whistleVoice) return;
      const now = ctx.currentTime;
      const recipe = whistleRecipe();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(WHISTLE_PEAK, now + recipe.attack);
      gain.connect(spatialGain);
      const oscillators: OscillatorNodeLike[] = [];
      for (const partial of recipe.partials) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = partial.hz;
        const partialGain = ctx.createGain();
        partialGain.gain.value = partial.gain / recipe.partials.length;
        osc.connect(partialGain);
        partialGain.connect(gain);
        osc.start(now);
        oscillators.push(osc);
      }
      whistleVoice = { oscillators, gain };
    },
    stopWhistle() {
      if (!ctx || !whistleVoice) return;
      const voice = whistleVoice;
      whistleVoice = null;
      const now = ctx.currentTime;
      const end = now + whistleRecipe().release;
      // Anchor at the current level so the fade starts where the note is, not with a jump.
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
      voice.gain.gain.linearRampToValueAtTime(0, end);
      for (const osc of voice.oscillators) osc.stop(end);
    },
    toot() {
      // The held whistle is the louder of the two: a toot never sounds over it.
      if (!ctx || !master || ctx.state !== 'running' || whistleVoice) return;
      const now = ctx.currentTime;
      const recipe = whistleRecipe();
      const end = now + TOOT_SECONDS + recipe.release;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(WHISTLE_PEAK, now + recipe.attack);
      gain.gain.setValueAtTime(WHISTLE_PEAK, now + TOOT_SECONDS);
      gain.gain.linearRampToValueAtTime(0, end);
      gain.connect(master);
      for (const partial of recipe.partials) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = partial.hz;
        const partialGain = ctx.createGain();
        partialGain.gain.value = partial.gain / recipe.partials.length;
        osc.connect(partialGain);
        partialGain.connect(gain);
        osc.start(now);
        osc.stop(end);
      }
    },
    couple() {
      if (muted || ctx?.state !== 'running') return;
      clank(false);
    },
    chime() {
      if (!ctx || !master || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const recipe = chimeRecipe();
      for (const note of recipe.notes) {
        const start = now + note.at;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(recipe.peak, start + recipe.attack);
        gain.gain.exponentialRampToValueAtTime(SILENCE, start + note.seconds);
        gain.connect(master);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = note.hz;
        osc.connect(gain);
        osc.start(start);
        osc.stop(start + note.seconds);
      }
    },
    suspend() {
      if (ctx) swallow(ctx.suspend());
    },
    resume() {
      if (ctx) swallow(ctx.resume());
    },
    dispose() {
      this.stopWhistle();
      if (ctx) swallow(ctx.close());
      ctx = null;
      master = null;
      spatialGain = null;
      panner = null;
      echo = null;
      noise = null;
      squealOsc = null;
      squealGain = null;
      whistleVoice = null;
      voices.clear();
    },
    place(next) {
      placement = next;
      if (!ctx || !spatialGain) return;
      const now = ctx.currentTime;
      spatialGain.gain.setTargetAtTime(next.gain, now, SPATIAL_GLIDE_SECONDS);
      panner?.pan.setTargetAtTime(next.pan, now, SPATIAL_GLIDE_SECONDS);
    },
  };
}
