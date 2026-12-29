import { describe, expect, it } from 'vitest';
import type { IdeaCode } from './ideas';
import { type IdeaEvidence, type IdeaWatchState, NEW_IDEA_WATCH, stepIdeaWatch } from './ideaWatch';

const still: IdeaEvidence = {
  own: true,
  editing: false,
  moved: 0,
  loopLength: null,
  rideRound: false,
  haltedAt: [],
  onDivergingLeg: false,
  enginePieceId: null,
  crossingPieceIds: new Set(['x']),
  trackDeckIds: new Set(['deck']),
  night: false,
  windmillStationIds: [],
};

/** Every idea reported over the frames. */
function watch(frames: readonly Partial<IdeaEvidence>[], from: IdeaWatchState = NEW_IDEA_WATCH): IdeaCode[] {
  let state = from;
  const done: IdeaCode[] = [];
  for (const frame of frames) {
    const step = stepIdeaWatch(state, { ...still, ...frame });
    state = step.state;
    done.push(...step.done);
  }
  return done;
}

const run = (count: number, frame: Partial<IdeaEvidence>): Partial<IdeaEvidence>[] => Array.from({ length: count }, () => frame);

describe('watching the ride', () => {
  it('gives the loop once the way round has been run, either way, and only once', () => {
    expect(watch(run(9, { moved: 1, loopLength: 10 }))).toEqual([]);
    expect(watch(run(25, { moved: 1, loopLength: 10 }))).toEqual(['loop']);
    expect(watch(run(10, { moved: -1, loopLength: 10 }))).toEqual(['loop']);
  });

  it('gives no loop for rocking back and forth, or on a line', () => {
    const rock = [...run(6, { moved: 1, loopLength: 10 }), ...run(6, { moved: -1, loopLength: 10 })];
    expect(watch([...rock, ...rock, ...rock])).toEqual([]);
    expect(watch(run(40, { moved: 1 }))).toEqual([]);
  });

  it('takes a delivered ride round as the loop', () => {
    expect(watch([{ rideRound: true }])).toEqual(['loop']);
  });

  it('counts different stations the player stopped at', () => {
    expect(watch([{ haltedAt: ['a'] }, { haltedAt: ['a'] }])).toEqual([]);
    expect(watch([{ haltedAt: ['a'] }, { haltedAt: ['b'] }])).toEqual(['two_stations']);
    expect(watch([{ haltedAt: ['a'] }, { haltedAt: ['b'] }, { haltedAt: ['c'] }])).toEqual(['two_stations', 'three_stations']);
  });

  it('gives the side line, crossing and bridge only to a moving train on them', () => {
    expect(watch([{ moved: 0.1, onDivergingLeg: true }])).toEqual(['side_line']);
    expect(watch([{ moved: 0.1, enginePieceId: 'x' }])).toEqual(['level_crossing']);
    expect(watch([{ moved: -0.1, enginePieceId: 'deck' }])).toEqual(['bridge']);
    expect(watch([{ onDivergingLeg: true }, { enginePieceId: 'x' }, { enginePieceId: 'deck' }])).toEqual([]);
    expect(watch([{ moved: 0.1, enginePieceId: 'other' }])).toEqual([]);
  });

  it('gives the night ride after five squares in the dark', () => {
    expect(watch(run(4, { moved: 1, night: true }))).toEqual([]);
    expect(watch(run(5, { moved: -1, night: true }))).toEqual(['night_ride']);
    expect(watch(run(20, { moved: 1 }))).toEqual([]);
  });

  it('gives the windmill at a station stopped at, or when the delivery brings it', () => {
    expect(watch([{ haltedAt: ['a'], windmillStationIds: ['a'] }])).toEqual(['windmill']);
    expect(watch([{ haltedAt: ['a'] }, { windmillStationIds: ['a'] }])).toEqual(['windmill']);
    expect(watch([{ haltedAt: ['a'] }, { moved: 1 }, { windmillStationIds: ['a'] }])).toEqual([]);
    expect(watch([{ moved: 1, windmillStationIds: ['a'] }])).toEqual([]);
    expect(watch([{ haltedAt: ['b'], windmillStationIds: ['a'] }])).toEqual([]);
  });

  it('gives nothing on the ready-made railway or while building', () => {
    const everything: Partial<IdeaEvidence> = { moved: 20, loopLength: 10, onDivergingLeg: true, enginePieceId: 'x', night: true, haltedAt: ['a', 'b', 'c'], windmillStationIds: ['a'] };
    expect(watch([{ ...everything, own: false }])).toEqual([]);
    expect(watch([{ ...everything, editing: true }])).toEqual([]);
    expect(watch([everything]).length).toBeGreaterThan(5);
  });
});
