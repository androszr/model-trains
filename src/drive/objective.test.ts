import { describe, expect, it } from 'vitest';
import { createDelivery, type DeliveryState, type Stop } from './delivery';
import { currentObjective } from './objective';

const depot: Stop = { id: 'station-1', name: 'Northfield', start: 0, end: 3, length: 3 };
const yard: Stop = { id: 'station-4', name: 'Goods Yard', start: 20, end: 23, length: 3 };
const east: Stop = { id: 'station-2', name: 'Eastgate', start: 30, end: 33, length: 3 };
const fresh = createDelivery([depot, yard], 40) as DeliveryState;

describe('currentObjective', () => {
  it('sends a freight train to where the crates load, and the timetable waits', () => {
    const goal = currentObjective('freight', fresh, 'Eastgate');
    expect(goal.stationName).toBe('Northfield');
    expect(goal.instruction).toContain('stop at Northfield to load');
    expect(goal.timetablePaused).toBe(true);
  });

  it('names where the crates go once loaded, the same station in both panels', () => {
    const goal = currentObjective('freight', { ...fresh, phase: 'carrying' }, 'Northfield');
    expect(goal.stationName).toBe('Goods Yard');
    expect(goal.instruction).toContain('to Goods Yard');
  });

  it('follows a job to Eastgate, naming it as the next stop and in the line', () => {
    const state = createDelivery([depot, yard, east], 40) as DeliveryState;
    const toEast = { ...state, job: { ...state.job, fromId: 'station-4', toId: 'station-2' }, phase: 'carrying' as const };
    const goal = currentObjective('freight', toEast, 'Northfield');
    expect(goal.stationName).toBe('Eastgate');
    expect(goal.instruction).toContain('to Eastgate');
  });

  it('follows the timetable with a passenger train, naming the same stop in the instruction', () => {
    const goal = currentObjective('passenger', fresh, 'Eastgate');
    expect(goal.stationName).toBe('Eastgate');
    expect(goal.instruction).toBe('Stop at Eastgate to pick up passengers');
    expect(goal.timetablePaused).toBe(false);
  });

  it('names nothing when there is no goal', () => {
    expect(currentObjective('freight', null, 'Eastgate')).toEqual({ instruction: '', timetablePaused: true });
    expect(currentObjective('passenger', fresh, undefined).instruction).toBe('');
  });
});
