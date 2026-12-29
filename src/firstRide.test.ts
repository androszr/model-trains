/** The first ride on the ready-made railway, with the real route and throttle, stepped as `app.ts` steps it. */
import { describe, expect, it } from 'vitest';
import { type AskState, LINES, newAsk, pressAsk, stepAsk } from './drive/ask';
import { nextWish, type Wish } from './drive/wishPlan';
import { mainRouteStart, readWish } from './drive/wishTrack';
import { type DriveButton, pressDriveButton } from './drive/driveBar';
import { frameConfig, stepTrain } from './drive/driveStep';
import { SELF_DRIVE_OFF, type SelfDriveState, stepSelfDrive } from './drive/selfDrive';
import { planStationStops } from './drive/stationStops';
import { noseAt } from './drive/stopZone';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from './drive/throttle';
import { goodsRun, sampleLayout } from './layouts/sample';
import { LOCOMOTIVE_LENGTH } from './render/locomotive';
import { walkMainRoute } from './track/mainRoute';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart } from './track/route';
import { must } from './track/testLayouts';
import { defaultSettings } from './track/turnouts';
import { consistKinds, trainSpan, WAGON_COUNT } from './track/wagons';

const DT = 1 / 60;

function game() {
  const start = must(routeStart(sampleLayout));
  const main = walkMainRoute(sampleLayout, start);
  const plan = planStationStops(sampleLayout, main);
  const settings = defaultSettings(sampleLayout);
  const route = must(createRoute(sampleLayout, settings, { start, margin: ROUTE_LOOKAHEAD }));
  const span = (at: number) => trainSpan(at, LOCOMOTIVE_LENGTH, WAGON_COUNT);
  const first = span(0);
  let distance = placeTrain(route, settings, -first.rear, first.front);
  let throttle = createThrottle();
  let selfDrive: SelfDriveState = SELF_DRIVE_OFF;
  const wish = nextWish({
    ride: 'first',
    yardId: goodsRun.yardId,
    hasTrack: true,
    stations: plan.stops.map((s) => ({ id: s.station.id, name: s.station.name, along: s.along })),
    drawnStations: plan.stops.length,
    closed: main.closed,
    routeStart: mainRouteStart(main),
    length: main.length,
    beside: undefined,
    arrivedId: undefined,
    count: 0,
  }) as Wish;
  let asked: AskState = newAsk(wish);
  const read = () =>
    readWish(
      { route, distance, engineLength: LOCOMOTIVE_LENGTH, count: WAGON_COUNT, gaps: [], sizes: [] },
      main,
      plan.stopById,
      wish,
      sampleLayout.hill?.tunnel.pieceIds ?? [],
    );
  const lines: string[] = [];
  let time = 0;
  let stopNow = false;

  const frame = (): void => {
    const reach = span(distance);
    const config = frameConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount: WAGON_COUNT, kinds: consistKinds(WAGON_COUNT) }, route, distance, throttle.direction);
    const ran = stepTrain({ throttle, route, distance, dt: DT, config: config.config, settings, behind: distance - reach.rear, ahead: reach.front - distance, approachBraking: config.approachBraking });
    ({ throttle, distance } = ran);
    const self = stepSelfDrive(selfDrive, { dt: DT, throttle });
    selfDrive = self.state;
    for (const action of self.actions) throttle = applyAction(throttle, action);
    const step = stepAsk(asked, { ...read(), dt: DT, moved: ran.moved, closed: main.closed, lap: main.length, nose: noseAt(distance, LOCOMOTIVE_LENGTH), speed: throttle.speed, notch: throttle.notch, direction: throttle.direction });
    asked = step.state;
    stopNow = step.stopNow;
    time += DT;
    if (lines.at(-1) !== step.line) lines.push(step.line);
  };
  const press = (button: DriveButton): void => {
    const result = pressDriveButton({ button, throttle, selfDrive, atEnd: false });
    const now = read();
    asked = pressAsk(asked, result.event, now.zone, noseAt(distance, LOCOMOTIVE_LENGTH), now.besideIds.includes(wish.toId) && now.clear);
    for (const action of result.actions) throttle = applyAction(throttle, action);
    selfDrive = result.selfDrive;
  };
  const until = (done: () => boolean): void => {
    const limit = time + 300;
    while (!done()) {
      if (time > limit) throw new Error(`never happened; lines: ${lines.join(' | ')}`);
      frame();
    }
  };
  const wait = (seconds: number): void => {
    const end = time + seconds;
    until(() => time >= end - DT / 2);
  };
  return {
    press,
    until,
    wait,
    lines,
    time: () => time,
    stopNow: () => stopNow,
    delivered: () => asked.phase === 'delivered',
    line: () => lines.at(-1),
  };
}

describe('the first ride', () => {
  it('asks for the Goods Yard before anything is pressed', () => {
    const g = game();
    g.wait(1);
    expect(g.line()).toBe('Take 3 crates to the Goods Yard!');
    expect(g.stopNow()).toBe(false);
  });

  it.each([0, 1, 2, 3])('delivers within 60 seconds with STOP pressed %s seconds after it turns red', (late) => {
    const g = game();
    g.press('go-stop');
    g.until(g.stopNow);
    g.wait(late);
    g.press('go-stop');
    g.until(g.delivered);
    expect(g.time()).toBeLessThan(60);
    expect(g.lines).toContain(LINES.keepGoing);
    expect(g.lines.at(-1)).toBe(LINES.delivered);
    expect(g.lines).not.toContain(LINES.tooFar);
  });

  it('says Too far with no press, and Back then STOP delivers', () => {
    const g = game();
    g.press('go-stop');
    g.until(() => g.line() === LINES.tooFar);
    g.press('go-stop');
    g.wait(3);
    expect(g.delivered()).toBe(false);
    expect(g.line()).toBe(LINES.tooFar);
    g.press('back');
    g.until(g.stopNow);
    g.press('go-stop');
    g.until(g.delivered);
    expect(g.lines.join(' ')).not.toContain('Missed');
  });
});
