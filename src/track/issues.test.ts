import { describe, expect, it } from 'vitest';
import { formatIssues } from './issues';
import type { LayoutIssue } from './types';

describe('formatIssues', () => {
  it('is empty when there is nothing wrong', () => {
    expect(formatIssues([])).toBe('');
  });

  it('gives a summary naming the count, then one line per issue', () => {
    const issues: LayoutIssue[] = [
      { code: 'overlap', message: 'First problem.' },
      { code: 'dangling-port', message: 'Second problem.' },
      { code: 'board-size', message: 'Third problem.' },
    ];
    const lines = formatIssues(issues).split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('3 problems');
    expect(lines.slice(1)).toEqual(['- First problem.', '- Second problem.', '- Third problem.']);
  });

  it('uses the singular for one issue', () => {
    expect(formatIssues([{ code: 'overlap', message: 'Only one.' }]).split('\n')[0]).toContain('1 problem ');
  });
});
