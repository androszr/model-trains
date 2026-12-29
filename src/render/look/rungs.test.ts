import { describe, expect, it } from 'vitest';
import { createFrameWatch, DEFAULT_LOOK, type FrameWatch, rememberRung, resumeRung, type Rung, rungFromAddress, watchFrames } from './rungs';

const run = (state: FrameWatch, seconds: number, perSecond: number, visible = true): FrameWatch => {
  for (let i = 0; i < Math.round(seconds * perSecond); i++) state = watchFrames(state, 1 / perSecond, visible);
  return state;
};

/** Frames at `perSecond` until the watch asks for frames with nothing drawn. */
const untilAsked = (from: FrameWatch, perSecond: number) => {
  let state = from;
  let frames = 0;
  while (!state.probe && frames < 30 * perSecond) {
    state = watchFrames(state, 1 / perSecond, true);
    frames += 1;
  }
  return { state, rung: state.rung, seconds: frames / perSecond };
};

describe('the rung from the address', () => {
  it('pins the rung the address names', () => {
    for (const rung of ['full', 'laptop', 'plain'] as Rung[]) {
      expect(rungFromAddress(`?look=${rung}`, 'production')).toEqual({ rung, pinned: true });
      expect(rungFromAddress(`?open=ready&look=${rung}`, 'play')).toEqual({ rung, pinned: true });
    }
  });
  it('gives the real look with nothing, or with a word it does not know, and lets only a normal build step down', () => {
    expect(DEFAULT_LOOK).toBe('auto');
    for (const search of ['', '?look=shiny']) {
      expect(rungFromAddress(search, 'production')).toEqual({ rung: 'full', pinned: false });
      expect(rungFromAddress(search, 'play')).toEqual({ rung: 'full', pinned: true });
    }
  });
  it('starts auto at full, free to step down', () => {
    expect(rungFromAddress('?look=auto', 'production')).toEqual({ rung: 'full', pinned: false });
  });
  it('pins plain when plain is what it falls back to', () => {
    for (const mode of ['production', 'play']) {
      expect(rungFromAddress('', mode, 'plain')).toEqual({ rung: 'plain', pinned: true });
      expect(rungFromAddress('?look=shiny', mode, 'plain')).toEqual({ rung: 'plain', pinned: true });
    }
  });
});

describe('stepping down', () => {
  it('asks after five seconds under 40, and steps one rung when the frames turn fast with nothing drawn', () => {
    expect(run(createFrameWatch('full'), 4.4, 30).probe).toBeNull();
    const asked = untilAsked(createFrameWatch('full'), 30);
    expect([asked.rung, asked.seconds > 4.9, asked.seconds < 5.7]).toEqual(['full', true, true]);
    expect(run(asked.state, 5 / 120, 120).rung).toBe('full');
    expect(run(asked.state, 6 / 120, 120).rung).toBe('laptop');
    expect(run(run(asked.state, 2 / 30, 30), 4 / 120, 120).rung).toBe('laptop');
  });
  it('keeps the rung of a browser that holds itself to 30, and asks again only when the pace falls by a tenth', () => {
    let state = run(createFrameWatch('full'), 60, 30);
    expect([state.rung, state.probe, Math.round(state.held)]).toEqual(['full', null, 30]);
    state = run(state, 30, 28);
    expect([state.rung, state.probe]).toEqual(['full', null]);
    const again = untilAsked(state, 26);
    expect(again.state.probe).not.toBeNull();
    expect(run(again.state, 6 / 120, 120).rung).toBe('laptop');
  });
  it('asks nothing on a hidden tab, and drops a question when the tab is hidden or a frame is very long', () => {
    expect(run(createFrameWatch('full'), 30, 30, false).probe).toBeNull();
    const { state } = untilAsked(createFrameWatch('full'), 30);
    expect(watchFrames(state, 1 / 30, false).probe).toBeNull();
    expect(watchFrames(state, 0.6, true).probe).toBeNull();
  });
  it('steps one rung after two seconds under 25', () => {
    expect(run(createFrameWatch('full'), 1.5, 20).rung).toBe('full');
    expect(run(createFrameWatch('full'), 2.6, 20).rung).toBe('laptop');
    expect(run(createFrameWatch('laptop'), 2.6, 20).rung).toBe('plain');
  });
  it('never steps up', () => {
    expect(run(createFrameWatch('laptop'), 60, 120).rung).toBe('laptop');
    expect(run(createFrameWatch('plain'), 60, 5).rung).toBe('plain');
  });
  it('starts again after a fast stretch', () => {
    let state = run(createFrameWatch('full'), 4, 30);
    state = run(state, 1, 60);
    expect(run(state, 4, 30).rung).toBe('full');
  });
  it('ignores a hidden tab, a pause and one slow picture', () => {
    expect(run(createFrameWatch('full'), 30, 20, false).rung).toBe('full');
    let state = watchFrames(createFrameWatch('full'), 30, true);
    expect(state.rung).toBe('full');
    for (let i = 0; i < 20; i++) {
      state = run(state, 1, 60);
      state = watchFrames(state, 0.3, true);
    }
    expect(state.rung).toBe('full');
  });
});

describe('very long frames', () => {
  const frames = (state: FrameWatch, list: number[], visible = true): FrameWatch => list.reduce((now, dt) => watchFrames(now, dt, visible), state);
  const times = (count: number, ...dts: number[]): number[] => Array.from({ length: count }, () => dts).flat();

  it('steps down on a steady run of them, under 2 pictures a second', () => {
    expect(frames(createFrameWatch('full'), times(4, 0.6)).rung).toBe('full');
    expect(frames(createFrameWatch('full'), times(5, 0.6)).rung).toBe('laptop');
    expect(frames(createFrameWatch('full'), times(10, 0.6)).rung).toBe('plain');
  });
  it('needs three in a row, however long', () => {
    expect(frames(createFrameWatch('full'), [10, 10]).rung).toBe('full');
    expect(frames(createFrameWatch('full'), [10, 10, 10]).rung).toBe('laptop');
    expect(frames(createFrameWatch('full'), times(20, 0.8, 0.8, ...times(60, 1 / 60))).rung).toBe('full');
  });
  it('steps down when the frames fall on both sides of half a second', () => {
    expect(frames(createFrameWatch('full'), times(8, 0.55, 0.45)).rung).not.toBe('full');
  });
  it('counts none of them on a hidden tab', () => {
    expect(frames(createFrameWatch('full'), times(30, 0.6), false).rung).toBe('full');
  });
});

describe('a game started again', () => {
  it('starts no higher than it had stepped down to, unless the rung is pinned', () => {
    const auto = rungFromAddress('?look=auto', 'production');
    expect(resumeRung(auto)).toEqual({ rung: 'full', pinned: false });
    rememberRung('laptop');
    rememberRung('full');
    expect(resumeRung(auto)).toEqual({ rung: 'laptop', pinned: false });
    expect(resumeRung(rungFromAddress('?look=full', 'production'))).toEqual({ rung: 'full', pinned: true });
    rememberRung('plain');
    expect(resumeRung(auto)).toEqual({ rung: 'plain', pinned: false });
  });
});
