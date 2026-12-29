import { describe, expect, it } from 'vitest';
import { openReadyRequested, withOpenReady, withoutOpenReady } from './startRecovery';

describe('the one-time way back', () => {
  it('is asked for by ?open=ready alone', () => {
    expect(openReadyRequested('?open=ready')).toBe(true);
    expect(openReadyRequested('?a=1&open=ready')).toBe(true);
    for (const search of ['', '?open=', '?open=other', '?ready=open']) expect(openReadyRequested(search)).toBe(false);
  });

  it('is added and taken off keeping the rest of the address', () => {
    expect(withOpenReady('http://x.test/game?a=1#top')).toBe('http://x.test/game?a=1&open=ready#top');
    expect(withoutOpenReady('http://x.test/game?a=1&open=ready#top')).toBe('http://x.test/game?a=1#top');
    expect(withoutOpenReady('http://x.test/game?open=other')).toBe('http://x.test/game?open=other');
  });
});
