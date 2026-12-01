import { describe, expect, it } from 'vitest';
import { createTimetable, DEFAULT_TIMETABLE_CONFIG, type TimetableState } from './timetable';
import { attachTimetablePanel } from './timetablePanel';

class Fake {
  writes = 0;
  readonly dataset: Record<string, string> = {};
  private text = '';
  get textContent(): string {
    return this.text;
  }
  set textContent(value: string) {
    this.writes += 1;
    this.text = value;
  }
}

function rig() {
  const els = { panel: new Fake(), stationRow: Object.assign(new Fake(), { hidden: false, title: '' }), station: new Fake(), stationName: new Fake(), next: new Fake(), waiting: new Fake(), carried: new Fake(), punctuality: new Fake() };
  const panel = attachTimetablePanel(els as unknown as Parameters<typeof attachTimetablePanel>[0]);
  return { els, panel };
}

const base = createTimetable(DEFAULT_TIMETABLE_CONFIG);
const withState = (patch: Partial<TimetableState>): TimetableState => ({ ...base, ...patch });

describe('attachTimetablePanel', () => {
  it('writes the four readings and the state word from the state', () => {
    const { els, panel } = rig();
    panel.render(base);
    expect(els.next.textContent).toBe('Next departure in 1:00');
    expect(els.waiting.textContent).toBe('0');
    expect(els.carried.textContent).toBe('0');
    expect(els.punctuality.textContent).toBe('Due');
    expect(els.panel.dataset.state).toBe('due');
  });

  it('reads on time, and late by the right time, after a stop', () => {
    const { els, panel } = rig();
    panel.render(withState({ clock: 50, nextDeparture: 110, carried: 7, waiting: 2, lastStop: { onTime: true, lateBy: 0 } }));
    expect(els.punctuality.textContent).toBe('On time');
    expect(els.panel.dataset.state).toBe('on-time');
    expect(els.carried.textContent).toBe('7');
    expect(els.waiting.textContent).toBe('2');
    panel.render(withState({ clock: 75, nextDeparture: 125, lastStop: { onTime: false, lateBy: 15 } }));
    expect(els.punctuality.textContent).toBe('Late by 0:15');
    expect(els.panel.dataset.state).toBe('late');
  });

  it('writes nothing when nothing changed', () => {
    const { els, panel } = rig();
    panel.render(base);
    panel.render({ ...base });
    for (const el of [els.next, els.waiting, els.carried, els.punctuality]) expect(el.writes).toBe(1);
  });

  it('writes the station name once, and an empty name clears it and hides the row', () => {
    const { els, panel } = rig();
    panel.render(base, undefined, 'Northfield');
    panel.render({ ...base }, undefined, 'Northfield');
    expect(els.station.textContent).toBe('Next stop: Northfield');
    expect(els.stationName.textContent).toBe('Northfield');
    expect(els.station.writes).toBe(1);
    expect(els.stationRow.hidden).toBe(false);
    expect(els.stationRow.title).toBe('Next stop: Northfield');
    panel.render(base, undefined, 'Eastgate');
    expect(els.station.textContent).toBe('Next stop: Eastgate');
    panel.render(base);
    expect(els.station.textContent).toBe('');
    expect(els.stationRow.hidden).toBe(true);
  });

  it('never throws with missing elements, and disposes', () => {
    const panel = attachTimetablePanel({ panel: null, next: null, waiting: null, carried: null, punctuality: null });
    expect(() => panel.render(base)).not.toThrow();
    expect(() => panel.dispose()).not.toThrow();
  });

  it('reads paused while a freight run is the objective, naming the delivery stop', () => {
    const { els, panel } = rig();
    panel.render(withState({ clock: 500 }), undefined, 'Goods Yard', true);
    expect(els.next.textContent).toBe('Departures paused: freight run');
    expect(els.punctuality.textContent).toBe('Passenger timetable paused');
    expect(els.panel.dataset.state).toBe('paused');
    expect(els.stationName.textContent).toBe('Goods Yard');
    panel.render(withState({ clock: 500 }), undefined, 'Eastgate', false);
    expect(els.next.textContent).toBe('Departure overdue');
    expect(els.panel.dataset.state).toBe('late');
  });
});
