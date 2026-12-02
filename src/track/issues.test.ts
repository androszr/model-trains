import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { formatIssues, issueCells } from './issues';
import { makeLayout, oval } from './testLayouts';
import type { LayoutIssue } from './types';
import { validateLayout } from './validate';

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

describe('issueCells', () => {
  const layout = makeLayout(oval(1, 1, 1), 6, 6, [{ id: 'tree-1', kind: 'tree', col: 4, row: 4 }], undefined, [
    { id: 'road-1', kind: 'straight', col: 0, row: 5, rotation: 0 },
  ]);
  const issue = (id?: string): LayoutIssue => ({ code: 'overlap', message: 'x', ...(id === undefined ? {} : { id }) });

  it('is empty for an issue with no id or an unknown id', () => {
    expect(issueCells(layout, issue())).toEqual([]);
    expect(issueCells(layout, issue('nothing-here'))).toEqual([]);
  });

  it('maps a track piece, a road piece and a scenery item to their own square', () => {
    const piece = layout.pieces[0];
    expect(issueCells(layout, issue(piece?.id))).toEqual([{ col: piece?.col, row: piece?.row }]);
    expect(issueCells(layout, issue('road-1'))).toEqual([{ col: 0, row: 5 }]);
    expect(issueCells(layout, issue('tree-1'))).toEqual([{ col: 4, row: 4 }]);
  });

  it('maps a road-disconnected issue to the cut-off road piece\'s square', () => {
    const gap = makeLayout([], 6, 6, [], undefined, [
      { id: 'a', kind: 'straight', col: 0, row: 3, rotation: 0 },
      { id: 'b', kind: 'straight', col: 3, row: 3, rotation: 0 },
    ]);
    const issues = validateLayout(gap).filter((i) => i.code === 'road-disconnected');
    expect(issues).toHaveLength(1);
    const [only] = issues;
    const cut = gap.road?.find((r) => r.id === only?.id);
    expect(issueCells(gap, only as LayoutIssue)).toEqual([{ col: cut?.col, row: cut?.row }]);
  });

  it('maps a station to its pieces and its platform, each square once', () => {
    const station = sampleLayout.structures?.[0];
    expect(station).toBeDefined();
    const cells = issueCells(sampleLayout, issue(station?.id));
    const keys = cells.map((c) => `${c.col},${c.row}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(cells).toHaveLength((station?.pieceIds.length ?? 0) * 2);
  });

  it('maps the hill to every square of its footprint', () => {
    const hill = sampleLayout.hill;
    const cells = issueCells(sampleLayout, issue(hill?.id));
    expect(cells).toHaveLength((hill?.footprint.cols ?? 0) * (hill?.footprint.rows ?? 0));
    expect(cells).toHaveLength(12);
  });

  it('lights every item that shares a duplicated id', () => {
    const twin = makeLayout(oval(1, 1, 1), 6, 6, [{ id: 'c', kind: 'tree', col: 5, row: 5 }]);
    const first = twin.pieces[0];
    if (first) first.id = 'c';
    expect(issueCells(twin, issue('c'))).toHaveLength(2);
  });

  it('never throws on a layout the checker distrusts', () => {
    const broken = { ...layout, pieces: [null, { id: 'p', col: 'x' }], scenery: 'nope' } as unknown as typeof layout;
    expect(issueCells(broken, issue('p'))).toEqual([]);
  });
});
