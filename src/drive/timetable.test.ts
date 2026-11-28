import { describe, expect, it } from 'vitest';
import {
  clockText,
  createTimetable,
  DEFAULT_TIMETABLE_CONFIG as C,
  describeCountdown,
  punctuality,
  stepTimetable,
  type TimetableInput,
  type TimetableState,
} from './timetable';

const away: TimetableInput = { atPlatform: false, stopped: false, passengerTrain: true, coachCount: 3 };
const standing: TimetableInput = { atPlatform: true, stopped: true, passengerTrain: true, coachCount: 3 };

/** Runs `seconds` in quarter-second frames (exact in binary). */
function run(state: TimetableState, seconds: number, input: TimetableInput = away): TimetableState {
  let s = state;
  for (let t = 0; t < seconds; t += 0.25) s = stepTimetable(s, 0.25, input, C);
  return s;
}

describe('timetable countdown', () => {
  it('starts at one headway and falls as time passes', () => {
    const s = createTimetable(C);
    expect(s.nextDeparture - s.clock).toBe(60);
    const later = stepTimetable(s, 0.25, away, C);
    expect(later.nextDeparture - later.clock).toBe(59.75);
    expect(describeCountdown(run(s, 0.5))).toBe('Next departure in 0:59');
  });

  it('ignores a zero, negative or non-finite step', () => {
    const s = createTimetable(C);
    for (const dt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(stepTimetable(s, dt, away, C)).toBe(s);
  });

  it('counts a very long frame as a quarter of a second', () => {
    expect(stepTimetable(createTimetable(C), 5, away, C).clock).toBe(0.25);
    expect(stepTimetable(createTimetable(C), 3600, standing, C).waiting).toBe(0);
  });

  it('formats clock text with integer arithmetic', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(59.9)).toBe('0:59');
    expect(clockText(61)).toBe('1:01');
    expect(clockText(-3)).toBe('0:00');
  });
});

describe('timetable arrivals', () => {
  it('adds one waiting person every five seconds', () => {
    expect(run(createTimetable(C), 4.75).waiting).toBe(0);
    expect(run(createTimetable(C), 5).waiting).toBe(1);
  });

  it('adds twelve in a minute and stops at the platform capacity', () => {
    expect(run(createTimetable(C), 60).waiting).toBe(12);
    expect(run(createTimetable(C), 120).waiting).toBe(12);
  });
});

describe('timetable stops', () => {
  const ready = (): TimetableState => run(createTimetable(C), 40); // 8 waiting, clock 40

  it('boards as many as fit after the dwell, once, and counts them', () => {
    const before = ready();
    const stopped = run(before, 3, standing);
    expect(stopped.stop).toBe('boarded');
    const boarded = stopped.aboard;
    expect(boarded).toBeGreaterThan(0);
    expect(boarded).toBeLessThanOrEqual(24);
    // Arrivals during the dwell keep adding to the platform; the boarded ones left it.
    expect(stopped.carried).toBe(boarded);
    expect(stopped.waiting).toBe(Math.min(12, before.waiting + Math.floor((before.arrivalAccumulator + 3) / 5)) - boarded);
    expect(stopped.lastStop).not.toBeNull();
    const standingOn = run(stopped, 10, standing);
    expect(standingOn.carried).toBe(boarded);
    expect(standingOn.aboard).toBe(boarded);
  });

  it('boards only what the coaches can seat', () => {
    const crowded = run(createTimetable(C), 60);
    const s = run(crowded, 3, { ...standing, coachCount: 1 });
    expect(s.aboard).toBe(8);
    expect(s.carried).toBe(8);
    expect(s.waiting).toBe(4);
  });

  it('boards nobody when the train moves off before the doors close, and resets the dwell', () => {
    const s = run(ready(), 2.75, standing);
    expect(s.stop).toBe('dwelling');
    const gone = stepTimetable(s, 0.25, away, C);
    expect(gone.carried).toBe(0);
    expect(gone.stop).toBe('away');
    expect(gone.dwell).toBe(0);
  });

  it('boards nobody from a freight train', () => {
    const s = run(ready(), 10, { ...standing, passengerTrain: false });
    expect(s.carried).toBe(0);
    expect(s.stop).toBe('dwelling');
  });

  it('lets half off first at a second stop, then boards up to the seats', () => {
    const full = { ...ready(), aboard: 24, waiting: 12, stop: 'away' as const };
    const s = run(full, 3, standing);
    expect(s.aboard).toBe(24);
    expect(s.carried).toBe(12);
    expect(s.waiting).toBe(0);
  });

  it('does not count a second stop when the train overhangs the platform without moving', () => {
    const late = run({ ...createTimetable(C), clock: 70, nextDeparture: 60 }, 3, standing);
    expect(late.lastStop).toEqual({ onTime: false, lateBy: 13 });
    const overhang = stepTimetable(late, 0.25, { ...standing, atPlatform: false }, C);
    const back = run(overhang, 5, standing);
    expect(back.carried).toBe(late.carried);
    expect(back.aboard).toBe(late.aboard);
    expect(back.lastStop).toEqual(late.lastStop);
    expect(back.nextDeparture).toBe(late.nextDeparture);
  });

  it('pauses the dwell while a standing train overhangs the platform', () => {
    const part = run(ready(), 2, standing);
    const overhang = run(part, 5, { ...standing, atPlatform: false });
    expect(overhang.carried).toBe(0);
    expect(overhang.stop).toBe('dwelling');
    expect(run(overhang, 1, standing).carried).toBeGreaterThan(0);
  });

  it('completes no stop for an engine with no coaches', () => {
    const s = run(ready(), 10, { ...standing, coachCount: 0 });
    expect(s.carried).toBe(0);
    expect(s.lastStop).toBeNull();
  });

  it('lets nobody ride in coaches that were uncoupled', () => {
    const full = { ...ready(), aboard: 24, waiting: 12, stop: 'away' as const };
    const s = run(full, 3, { ...standing, coachCount: 1 });
    expect(s.aboard).toBe(8);
    expect(s.carried).toBe(4);
  });

  it('boards again only after the train has been away', () => {
    const first = run(ready(), 3, standing);
    const gone = run(first, 30, away);
    const again = run(gone, 3, standing);
    expect(again.carried).toBeGreaterThan(first.carried);
  });
});

describe('punctuality', () => {
  it('is due before any stop', () => {
    expect(punctuality(createTimetable(C), C).state).toBe('due');
  });

  it('reads on time for a stop completed within the grace, and moves the next departure on', () => {
    const s = run({ ...createTimetable(C), clock: 47 }, 3, standing);
    expect(s.clock).toBe(50);
    expect(s.lastStop?.onTime).toBe(true);
    expect(punctuality(s, C).state).toBe('on-time');
    expect(s.nextDeparture).toBe(110);
  });

  it('reads late by the right seconds for a late stop', () => {
    const s = run({ ...createTimetable(C), clock: 72, nextDeparture: 60 }, 3, standing);
    expect(s.clock).toBe(75);
    expect(s.lastStop).toEqual({ onTime: false, lateBy: 15 });
    expect(punctuality(s, C)).toEqual({ state: 'late', lateBy: 15 });
  });

  it('turns late by itself once the timetable passes with no stop', () => {
    const s71 = { ...createTimetable(C), clock: 71 };
    expect(punctuality(s71, C)).toEqual({ state: 'late', lateBy: 11 });
    expect(describeCountdown(s71, C)).toBe('Departure overdue');
    expect(describeCountdown({ ...createTimetable(C), clock: 65 }, C)).toBe('Departure due now');
  });
});
