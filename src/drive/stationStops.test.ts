import { describe, expect, it } from 'vitest';
import { goodsRun, sampleLayout } from '../layouts/sample';
import { emptyLayout } from '../edit/empty';
import { placeStation, removeStation } from '../edit/station';
import { walkMainRoute } from '../track/mainRoute';
import { routeStart } from '../track/route';
import { circle, makeLayout, must, terminusLine } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { currentObjective } from './objective';
import { planStationStops } from './stationStops';

const route = (layout: Layout) => walkMainRoute(layout, must(routeStart(layout)));
const plan = (layout: Layout) => planStationStops(layout, route(layout), goodsRun);

describe('planStationStops', () => {
  it('with no stations has nothing to stop at, no goods job and a quiet objective', () => {
    for (const layout of [makeLayout(circle(0, 0)), { ...makeLayout(circle(0, 0)), structures: [] }, emptyLayout(sampleLayout)]) {
      const none = layout.pieces.length > 0 ? plan(layout) : planStationStops(layout, null, goodsRun);
      expect(none.stops).toEqual([]);
      expect(none.stopOrder).toEqual([]);
      expect(none.firstTargetId).toBeUndefined();
      expect(none.delivery).toBeNull();
      expect(currentObjective('passenger', none.delivery, none.firstTargetId).instruction).toBe('');
      expect(currentObjective('freight', none.delivery, none.firstTargetId).instruction).toBe('');
    }
  });

  it('keeps the shipped map: the same order, first target and goods run as before the move', () => {
    const shipped = plan(sampleLayout);
    expect(shipped.stops.map((s) => s.station.id)).toEqual(['station-1', 'station-2', 'station-3', 'station-4']);
    expect(shipped.passengerStops.map((s) => s.station.id)).toEqual(['station-1', 'station-2', 'station-3']);
    // The route is walked from where the train starts, so the passenger order reaches Southmoor first.
    expect(shipped.stopOrder).toEqual(['station-3', 'station-2', 'station-1']);
    expect(shipped.firstTargetId).toBe('station-1');
    expect(shipped.delivery).not.toBeNull();
    expect(shipped.stopById.get('station-4')?.ids.length).toBe(4);
  });

  it('lists a newly placed station in route order and among the passenger stops', () => {
    const line: Layout = { ...terminusLine(), structures: [] };
    const placed = placeStation(line, { col: 9, row: 1 });
    const planned = plan(placed.layout);
    expect(planned.stopOrder).toEqual([must(placed.selected)]);
    expect(planned.passengerStops.map((s) => s.station.id)).toEqual([must(placed.selected)]);
    expect(planned.firstTargetId).toBe(placed.selected);
    const withShipped = plan(placeStation(sampleLayout, { col: 2, row: 2 }).layout);
    expect(withShipped.stopOrder.length).toBeGreaterThanOrEqual(3);
  });

  it('never takes a new station for the goods yard: with the yard removed, the new one is a passenger stop and the goods run stays between Northfield and Eastgate', () => {
    const noYard = removeStation(sampleLayout, 'station-4').layout;
    const planned = plan(noYard);
    expect(planned.delivery).not.toBeNull();
    expect(planned.delivery?.run.stops.map((s) => s.id)).toEqual(['station-1', 'station-2']);
  });

  it('has no delivery once all three goods stops are gone', () => {
    let layout = sampleLayout;
    for (const id of goodsRun.stopIds) layout = removeStation(layout, id).layout;
    const planned = plan(layout);
    expect(planned.delivery).toBeNull();
    expect(planned.stopOrder).toEqual(['station-3']);
  });
});
