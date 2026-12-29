import { describe, expect, it } from 'vitest';
import { screenForm } from './screenForm';

describe('the screen form', () => {
  it.each(['wide', 'two_rows', 'upright', 'side'])('knows %s', (word) => {
    expect(screenForm(word)).toBe(word);
    expect(screenForm(`  ${word} `)).toBe(word);
  });

  it('is wide for an empty or unknown value', () => {
    expect(screenForm('')).toBe('wide');
    expect(screenForm('tall')).toBe('wide');
  });
});
