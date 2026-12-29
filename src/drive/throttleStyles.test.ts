import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { DriveFace } from './driveBar';

const css = readFileSync(fileURLToPath(new URL('../../styles/controls.css', import.meta.url)), 'utf8');

// Exhaustive: a third face fails to compile until it is listed, then fails below until it has a colour.
const FACES: Record<DriveFace, string> = { go: '.drive-bar #go-stop {', stop: '.drive-bar #go-stop[data-face="stop"] {' };

describe('the driving bar stylesheet', () => {
  it.each(Object.entries(FACES))('colours the big button for %s through a root variable', (face, selector) => {
    const rule = css.slice(css.indexOf(selector), css.indexOf('}', css.indexOf(selector)));
    expect(rule).toContain(`var(--${face === 'go' ? 'go' : 'halt'}-bg)`);
  });

  it('switches motion off on request', () => {
    expect(css).toContain('prefers-reduced-motion');
  });

  it('writes no colour literal in the page or the driving bar rules', () => {
    const html = readFileSync(fileURLToPath(new URL('../../index.html', import.meta.url)), 'utf8');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    const start = css.indexOf('The driving bar');
    const end = css.indexOf('The top strip', start);
    // A renamed heading must fail here, not leave an empty section that passes vacuously.
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const section = css.slice(start, end);
    expect(section).toContain('#go-stop');
    expect(section).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
