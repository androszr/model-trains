import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatFraction, gaugeReading } from './gauge';
import { loadedConfig } from './load';
import {
  createThrottle,
  DEFAULT_THROTTLE_CONFIG,
  notchUp,
  reverse,
  stepThrottle,
  stop,
  type ThrottleState,
} from './throttle';

const loaded = loadedConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: 3, gradient: 0 });
const step = (s: ThrottleState): ThrottleState => stepThrottle(s, 0.1, loaded);
const atNotch = (n: number): ThrottleState => {
  let s = createThrottle();
  for (let i = 0; i < n; i += 1) s = notchUp(s);
  return s;
};
const run = (s: ThrottleState, seconds: number): ThrottleState => {
  let out = s;
  for (let t = 0; t < seconds; t += 0.1) out = step(out);
  return out;
};

describe('gaugeReading', () => {
  it('is empty at a standstill', () => {
    expect(gaugeReading(createThrottle())).toEqual({
      notch: 0,
      notchCount: 5,
      speedFraction: 0,
      targetFraction: 0,
      lagging: false,
    });
  });

  it('lights notch three with the marker three-fifths along when at target speed', () => {
    const g = gaugeReading({ ...atNotch(3), speed: 1.2 });
    expect(g.notch).toBe(3);
    expect(g.targetFraction).toBeCloseTo(0.6);
    expect(g.speedFraction).toBeCloseTo(0.6);
    expect(g.lagging).toBe(false);
  });

  it('reads lagging one frame after full notch with three wagons behind', () => {
    const g = gaugeReading(step(atNotch(5)));
    expect(g.notch).toBe(5);
    expect(g.targetFraction).toBe(1);
    expect(g.speedFraction).toBeGreaterThan(0);
    expect(g.speedFraction).toBeLessThan(0.1);
    expect(g.lagging).toBe(true);
  });

  it('catches up after five seconds at notch five', () => {
    const g = gaugeReading(run(atNotch(5), 5));
    expect(g.speedFraction).toBe(1);
    expect(g.lagging).toBe(false);
  });

  it('on stop clears the notch at once while the bar still shows speed', () => {
    const cruising = run(atNotch(5), 5);
    const g = gaugeReading(step(stop(cruising)));
    expect(g.notch).toBe(0);
    expect(g.targetFraction).toBe(0);
    expect(g.speedFraction).toBeGreaterThan(0.9);
    expect(g.lagging).toBe(true);
  });

  it('puts the marker at zero while a reverse is pending, notch unchanged', () => {
    const moving = { ...atNotch(3), speed: 1.2 };
    const g = gaugeReading(reverse(moving));
    expect(g.targetFraction).toBe(0);
    expect(g.notch).toBe(3);
  });

  it('shows the size of the speed in reverse', () => {
    const g = gaugeReading({ direction: 'reverse', notch: 2, speed: -0.8, pendingReverse: false });
    expect(g.speedFraction).toBeCloseTo(0.4);
    expect(g.targetFraction).toBeCloseTo(0.4);
  });

  it('clamps a speed beyond top speed to full', () => {
    expect(gaugeReading({ ...createThrottle(), speed: 3 }).speedFraction).toBe(1);
  });

  it('reads both fractions as zero when top speed is zero', () => {
    const g = gaugeReading(atNotch(2), { ...DEFAULT_THROTTLE_CONFIG, topSpeed: 0 });
    expect(g.speedFraction).toBe(0);
    expect(g.targetFraction).toBe(0);
  });
});

describe('formatFraction', () => {
  it('writes three decimals and never -0', () => {
    expect(formatFraction(0.123456)).toBe('0.123');
    expect(formatFraction(-0)).toBe('0.000');
    expect(formatFraction(1)).toBe('1.000');
  });
});

describe('the page markup', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  it('holds one gauge: a speed bar with no notch pips', () => {
    expect(html.split('class="pip"').length - 1).toBe(0);
    expect(html.split('class="gauge-fill"').length - 1).toBe(1);
    expect(html.split('id="throttle-gauge"').length - 1).toBe(1);
  });
});
