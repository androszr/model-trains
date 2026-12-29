/** One delivery on the ready-made railway, played by presses of the driving bar, stepped as `app.ts` steps it. */
import { describe, expect, it } from 'vitest';
import { type DeliveryPhase, stepDelivery } from './drive/delivery';
import { type DriveButton, driveFace, pressDriveButton } from './drive/driveBar';
import { frameConfig, stepTrain } from './drive/driveStep';
import { SELF_DRIVE_OFF, type SelfDriveState, stepSelfDrive } from './drive/selfDrive';
import { planStationStops } from './drive/stationStops';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from './drive/throttle';
import { wishLine } from './drive/wishCard';
import { goodsRun, sampleLayout } from './layouts/sample';
import { LOCOMOTIVE_LENGTH } from './render/locomotive';
import { walkMainRoute } from './track/mainRoute';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart, spansOnRoute, trainClearOfBranches } from './track/route';
import { stationsBeside } from './track/stations';
import { must } from './track/testLayouts';
import { tidyCopy } from './track/tidyCopy';
import { defaultSettings } from './track/turnouts';
import { consistKinds, trainSpan, vehicleCentres, WAGON_COUNT } from './track/wagons';

const DT = 1 / 60;

function game() {
  const driven = must(tidyCopy(sampleLayout)).layout;
  const start = must(routeStart(driven));
  const plan = planStationStops(driven, walkMainRoute(driven, start), goodsRun);
  const settings = defaultSettings(sampleLayout);
  const route = must(createRoute(driven, settings, { start, margin: ROUTE_LOOKAHEAD }));
  const gaps = new Array<number>(WAGON_COUNT).fill(0);
  const span = (at: number) => trainSpan(at, LOCOMOTIVE_LENGTH, WAGON_COUNT, gaps);
  const first = span(0);
  let distance = placeTrain(route, settings, -first.rear, first.front);
  let throttle = createThrottle();
  let selfDrive: SelfDriveState = SELF_DRIVE_OFF;
  let delivery = must(plan.delivery);
  let beside: readonly string[] = [];
  const lines: string[] = [];

  const frame = (): void => {
    const reach = span(distance);
    const config = frameConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: WAGON_COUNT, kinds: consistKinds(WAGON_COUNT) }, route, distance, throttle.direction);
    const ran = stepTrain({ throttle, route, distance, dt: DT, config: config.config, settings, behind: distance - reach.rear, ahead: reach.front - distance, approachBraking: config.approachBraking });
    ({ throttle, distance } = ran);
    const self = stepSelfDrive(selfDrive, { dt: DT, throttle });
    selfDrive = self.state;
    for (const action of self.actions) throttle = applyAction(throttle, action);
    const now = span(distance);
    const here = plan.stops.map((s) => ({ id: s.station.id, spans: spansOnRoute(route, s.ids) }));
    beside = stationsBeside(here, vehicleCentres(distance, LOCOMOTIVE_LENGTH, WAGON_COUNT, gaps));
    delivery = stepDelivery(delivery, { dt: DT, speed: throttle.speed, beside, clearOfBranches: trainClearOfBranches(route, now.rear, now.front) });
    const nameOf = (id: string | undefined) => (id ? plan.stopById.get(id)?.station.name : undefined);
    const { text } = wishLine({ delivery, yardId: goodsRun.yardId, firstName: nameOf(plan.firstTargetId), besideName: throttle.speed === 0 ? nameOf(beside[0]) : undefined });
    if (lines[lines.length - 1] !== text) lines.push(text);
  };
  const press = (button: DriveButton): void => {
    const result = pressDriveButton({ button, throttle, selfDrive, atEnd: false });
    for (const action of result.actions) throttle = applyAction(throttle, action);
    selfDrive = result.selfDrive;
  };
  const until = (done: () => boolean, seconds = 300): void => {
    for (let t = 0; !done(); t += DT) {
      if (t > seconds) throw new Error(`never happened; lines: ${lines.join(' | ')}`);
      frame();
    }
  };
  /** GO, STOP on reaching `station`, then stand until the job's phase is `phase` or later. */
  const callAt = (station: string, done: () => boolean): void => {
    if (!beside.includes(station)) {
      if (driveFace(throttle, selfDrive) === 'go') press('go-stop');
      until(() => beside.includes(station));
    }
    if (driveFace(throttle, selfDrive) === 'stop') press('go-stop');
    until(done, 30);
  };
  return { callAt, lines, state: () => delivery, phase: (): DeliveryPhase => delivery.phase };
}

describe('a delivery by presses', () => {
  it('delivers the first job on the ready-made railway, the card saying what to do all the way', () => {
    const g = game();
    const job = g.state().job;
    g.callAt(job.fromId, () => g.phase() === 'carrying');
    g.callAt(job.toId, () => g.state().delivered === 1);
    expect(g.state().delivered).toBe(1);
    expect(g.lines).toEqual(
      expect.arrayContaining(['Get 3 crates at Northfield!', 'Loading 3 crates…', 'Take 3 crates to the Goods Yard!', 'Unloading 3 crates…']),
    );
    expect(g.lines.every((line) => line !== '')).toBe(true);
  });
});
