import type { LayoutIssue } from './types';

/** The plain text shown on the page when a layout cannot be drawn. */
export function formatIssues(issues: readonly LayoutIssue[]): string {
  if (issues.length === 0) return '';
  const summary =
    issues.length === 1
      ? 'The track layout has 1 problem and cannot be shown:'
      : `The track layout has ${issues.length} problems and cannot be shown:`;
  return [summary, ...issues.map((issue) => `- ${issue.message}`)].join('\n');
}
