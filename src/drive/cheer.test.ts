import { describe, expect, it } from 'vitest';
import { NO_ROOM_LINE, townNews, townNext } from '../track/town';
import { LINES, MAX_ASK_WORDS } from './ask';
import { ASK_LINES } from './buildAsk';
import { SECOND_STATION_LINE } from './wishPlan';
import { cheerLine, cheerPhase, cheerSentence, createCheer, nextNearThing, sinceHouse, stepCheer, type CheerEvent } from './cheer';
import type { Stars } from './stars';

function run(stars: Stars, dt: number, frames: number): CheerEvent[] {
  let state = createCheer(stars);
  const seen: CheerEvent[] = [];
  for (let i = 0; i < frames; i += 1) {
    const step = stepCheer(state, dt);
    state = step.state;
    seen.push(...step.events);
  }
  return seen;
}

const names = (events: CheerEvent[]): string[] => events.map((e) => (e.type === 'star' ? `star${e.star}` : e.type));
const ALL = ['chime', 'hop', 'star1', 'toot', 'star2', 'star3', 'house', 'next'];

describe('the cheer', () => {
  it('fires each event once, in order, however long the frames are', () => {
    expect(names(run(3, 1 / 60, 600))).toEqual(ALL);
    expect(names(run(3, 1, 10))).toEqual(ALL);
    expect(names(run(3, 100, 2))).toEqual(ALL);
  });

  it('shows only the stars earned', () => {
    expect(names(run(1, 1 / 60, 600))).toEqual(['chime', 'hop', 'star1', 'toot', 'house', 'next']);
  });

  it('chimes and hops at once', () => {
    expect(names(stepCheer(createCheer(2), 0).events)).toEqual(['chime', 'hop']);
  });

  it('asks the next thing after two seconds', () => {
    const before = stepCheer(createCheer(3), 1.99);
    expect(names(before.events)).not.toContain('next');
    expect(names(stepCheer(before.state, 0.02).events)).toEqual(['next']);
  });

  it('pops the house at its moment', () => {
    const state = stepCheer(createCheer(3), 1).state;
    expect(cheerPhase(state)).toBe('hop');
    expect(sinceHouse(state)).toBeLessThan(0);
    expect(cheerPhase(stepCheer(state, 1).state)).toBe('house');
  });

  it('says nothing longer than twelve words', () => {
    const lines = [...(['by_flag', 'near', 'short', 'past'] as const).flatMap((v) => ([1, 2, 3] as const).map((n) => cheerLine(n, v))), nextNearThing({ firstRide: true, wishLine: '' }).line, LINES.buildOwn];
    for (const line of lines) expect(line.split(/\s+/).length).toBeLessThanOrEqual(MAX_ASK_WORDS);
    expect(cheerLine(1, 'near')).toBe('Delivered! 1 star!');
    expect(cheerLine(2, 'near')).toBe('Delivered! 2 stars!');
    expect(cheerLine(3, 'by_flag')).toBe('Delivered! Right by the flag! 3 stars!');
    expect(cheerLine(2, 'past')).toBe('Delivered, past the platform! 2 stars.');
    expect(cheerLine(1, 'short')).toBe('Delivered, short of the platform. 1 star.');
  });

  it('shows one sentence: what comes next, or the news when this brought something big', () => {
    const house = townNews('Oak Hill', 1, false);
    // A first house, and one before the windmill: what comes next.
    expect(cheerSentence(house, townNext(1), false)).toBe('2 more trips for a windmill!');
    expect(cheerSentence(townNews('Oak Hill', 2, false), townNext(2), false)).toBe('1 more trip for a windmill!');
    // The windmill and the Big Town say themselves.
    expect(cheerSentence(townNews('Oak Hill', 3, false), townNext(3), true)).toBe('Oak Hill gets a windmill!');
    expect(cheerSentence(townNews('Oak Hill', 10, false), townNext(10), true)).toBe('Oak Hill is a Big Town!');
    // A waiting house with nothing else to name, and one station only.
    expect(cheerSentence(townNews('Oak Hill', 4, true), null, false)).toBe(NO_ROOM_LINE);
    expect(cheerSentence(house, SECOND_STATION_LINE, false)).toBe(SECOND_STATION_LINE);
    // A request to build is the next thing.
    expect(cheerSentence(house, ASK_LINES.crossing, false)).toBe(ASK_LINES.crossing);
    expect(cheerSentence(null, null, false)).toBeNull();
  });

  it('points at building after the first ride, and at the next wish after that', () => {
    expect(nextNearThing({ firstRide: true, wishLine: 'x' })).toEqual({ line: LINES.buildOwn, action: 'build' });
    expect(nextNearThing({ firstRide: false, wishLine: 'Take 3 crates to Mill Street!' })).toEqual({ line: 'Take 3 crates to Mill Street!', action: 'go' });
  });
});
