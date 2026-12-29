import { describe, expect, it } from 'vitest';
import { type DriveButton, driveFace, GO_NOTCH, pressDriveButton } from './driveBar';
import { SELF_DRIVE_OFF, type SelfDriveState, stepSelfDrive } from './selfDrive';
import { applyAction, createThrottle, stepThrottle, type ThrottleState } from './throttle';

const press = (button: DriveButton, throttle: ThrottleState, selfDrive: SelfDriveState = SELF_DRIVE_OFF, atEnd = false) => {
  const result = pressDriveButton({ button, throttle, selfDrive, atEnd });
  return { ...result, throttle: result.actions.reduce((t, a) => applyAction(t, a), throttle) };
};
const settle = (throttle: ThrottleState): ThrottleState => {
  let t = throttle;
  for (let i = 0; i < 100; i += 1) t = stepThrottle(t, 0.1);
  return t;
};
const moving = () => {
  const go = press('go-stop', createThrottle());
  return { throttle: settle(go.throttle), selfDrive: go.selfDrive };
};
/** Resting at the end of a line during self drive: standing, facing the buffer stop. */
const resting = () => ({ throttle: createThrottle(), selfDrive: { on: true, wait: 0.5, leg: 0, stuck: 0, notch: 3 } });

describe('driveFace', () => {
  it('is GO standing and STOP with a notch, and stays STOP during the rest at an end', () => {
    expect(driveFace(createThrottle(), SELF_DRIVE_OFF)).toBe('go');
    expect(driveFace(moving().throttle, moving().selfDrive)).toBe('stop');
    expect(driveFace(resting().throttle, resting().selfDrive)).toBe('stop');
  });
});

describe('pressDriveButton', () => {
  it('GO sets off at its notch and keeps going', () => {
    const out = press('go-stop', createThrottle());
    expect(out.event).toBe('go');
    expect(out.throttle.notch).toBe(GO_NOTCH);
    expect(out.selfDrive).toMatchObject({ on: true, notch: GO_NOTCH, wait: 0, leg: 0, stuck: 0 });
  });

  it('GO at the buffer stop facing the end turns round first', () => {
    const out = press('go-stop', createThrottle(), SELF_DRIVE_OFF, true);
    expect(out.actions[0]).toBe('reverse');
    expect(out.throttle).toMatchObject({ direction: 'reverse', notch: GO_NOTCH });
  });

  it('the big button on its stop face, and Space, stop and stay stopped', () => {
    for (const button of ['go-stop', 'stop'] as const) {
      for (const from of [moving(), resting()]) {
        const out = press(button, from.throttle, from.selfDrive);
        expect(out.event).toBe('stop');
        expect(out.throttle.notch).toBe(0);
        expect(out.selfDrive).toBe(SELF_DRIVE_OFF);
      }
    }
  });

  it('Space never starts a standing train', () => {
    expect(press('stop', createThrottle()).throttle.notch).toBe(0);
  });

  it('GO while still braking sets off again', () => {
    const stopped = press('stop', moving().throttle);
    expect(press('go-stop', stepThrottle(stopped.throttle, 0.1)).throttle.notch).toBe(GO_NOTCH);
  });

  it('Faster adds a notch and keeps going, turning round first at an end', () => {
    expect(press('faster', createThrottle()).selfDrive).toMatchObject({ on: true, notch: 1 });
    expect(press('faster', moving().throttle, moving().selfDrive).selfDrive.notch).toBe(GO_NOTCH + 1);
    const atEnd = press('faster', resting().throttle, resting().selfDrive, true);
    expect(atEnd.throttle).toMatchObject({ direction: 'reverse', notch: 1 });
  });

  it('Slower takes a notch off, and at notch 0 the train stops keeping going', () => {
    const one = press('slower', moving().throttle, moving().selfDrive);
    expect(one.throttle.notch).toBe(GO_NOTCH - 1);
    expect(one.selfDrive.on).toBe(true);
    const none = press('slower', one.throttle, one.selfDrive);
    expect(none.selfDrive).toBe(SELF_DRIVE_OFF);
    expect(press('slower', resting().throttle, resting().selfDrive).selfDrive).toBe(SELF_DRIVE_OFF);
  });

  it('Back while moving turns round with the same notch, and pressed twice cancels', () => {
    const once = press('back', moving().throttle, moving().selfDrive);
    expect(once.actions).toEqual(['reverse']);
    expect(once.throttle.pendingReverse).toBe(true);
    expect(press('back', once.throttle, once.selfDrive).throttle.pendingReverse).toBe(false);
    expect(settle(once.throttle)).toMatchObject({ direction: 'reverse', notch: GO_NOTCH });
  });

  it('Back while standing or braking sets off the other way', () => {
    const standing = press('back', createThrottle());
    expect(standing.throttle).toMatchObject({ direction: 'reverse', notch: GO_NOTCH });
    expect(standing.selfDrive.on).toBe(true);
    const braking = press('back', press('stop', moving().throttle).throttle);
    expect(settle(braking.throttle)).toMatchObject({ direction: 'reverse', notch: GO_NOTCH });
    expect(press('back', resting().throttle, resting().selfDrive, true).throttle.direction).toBe('reverse');
  });

  it('Back after Slower to nothing with the turn still to come turns round', () => {
    const from = moving();
    const once = press('back', from.throttle, from.selfDrive);
    const slower = press('slower', once.throttle, once.selfDrive);
    const none = press('slower', slower.throttle, slower.selfDrive);
    const braking = stepThrottle(none.throttle, 0.1);
    expect(braking).toMatchObject({ direction: 'forward', notch: 0, pendingReverse: true });
    const again = press('back', braking, none.selfDrive);
    expect(again.selfDrive).toMatchObject({ on: true, notch: GO_NOTCH });
    expect(settle(again.throttle)).toMatchObject({ direction: 'reverse', notch: GO_NOTCH, pendingReverse: false });
    expect(settle(again.throttle).speed).toBeLessThan(0);
  });

  it('a press during the rest leaves self drive ready to step', () => {
    const out = press('faster', resting().throttle, resting().selfDrive);
    expect(stepSelfDrive(out.selfDrive, { dt: 0.1, throttle: settle(out.throttle) }).actions).toEqual([]);
  });
});
