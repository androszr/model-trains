import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ThrottlePhase } from './throttle';

const css = readFileSync(fileURLToPath(new URL('../../styles/controls.css', import.meta.url)), 'utf8');

// Exhaustive: a fifth phase fails to compile until it is listed, then fails below until it has a rule.
const PHASES: Record<ThrottlePhase, true> = { stopped: true, running: true, braking: true, reversing: true };

describe('the throttle panel stylesheet', () => {
  it.each(Object.keys(PHASES))('tints the panel and readout for phase %s', (phase) => {
    expect(css).toContain(`#throttle[data-phase="${phase}"] {`);
    expect(css).toContain(`#throttle[data-phase="${phase}"] #throttle-readout {`);
  });

  it('lights the Reverse button for the reverse direction', () => {
    expect(css).toContain('#throttle[data-direction="reverse"] [data-action="reverse"]');
  });

  it('fades the readout border and switches motion off on request', () => {
    expect(css).toMatch(/border-color 120ms/);
    expect(css).toContain('prefers-reduced-motion');
  });

  it('writes no colour literal in the page or the throttle rules', () => {
    const html = readFileSync(fileURLToPath(new URL('../../index.html', import.meta.url)), 'utf8');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    const start = css.indexOf('Engine state tints');
    const end = css.indexOf('Timetable', start);
    // A renamed heading must fail here, not leave an empty section that passes vacuously.
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const section = css.slice(start, end);
    expect(section).toContain('--throttle-tint');
    expect(section).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
