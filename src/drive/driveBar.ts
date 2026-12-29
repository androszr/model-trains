/**
 * The driving bar's rules, pure: what the big button says, and what a press of each button does to the
 * throttle and to the train's driving itself. GO means "keep going": on a line the train goes to the end
 * and comes back until STOP (`selfDrive.ts`). No DOM; the app applies the actions.
 */
import { SELF_DRIVE_NOTCH, SELF_DRIVE_OFF, type SelfDriveState } from './selfDrive';
import { applyAction, type ThrottleAction, type ThrottleState } from './throttle';

/** `go-stop` is the big button; `stop` is Space, which never starts anything. */
export type DriveButton = 'go-stop' | 'slower' | 'faster' | 'back' | 'stop';
export type DriveFace = 'go' | 'stop';
/** What a press is called in `throttle_changed`. */
export type DriveEvent = 'go' | 'stop' | 'back' | 'notch-up' | 'notch-down';

/** The notch GO sets off with. */
export const GO_NOTCH = SELF_DRIVE_NOTCH;

/** STOP while the train has a notch or is resting at the end of a line on its way back; GO otherwise. */
export function driveFace(throttle: ThrottleState, selfDrive: SelfDriveState): DriveFace {
  return selfDrive.on || throttle.notch > 0 ? 'stop' : 'go';
}

export interface DrivePress {
  readonly button: DriveButton;
  readonly throttle: ThrottleState;
  readonly selfDrive: SelfDriveState;
  /** Standing where the rails end, facing that end. */
  readonly atEnd: boolean;
}

export interface DriveResult {
  readonly actions: ThrottleAction[];
  readonly selfDrive: SelfDriveState;
  readonly event: DriveEvent;
}

const setOff = (): ThrottleAction[] => new Array<ThrottleAction>(GO_NOTCH).fill('notch-up');

function chosen(press: DrivePress): { actions: ThrottleAction[]; event: DriveEvent } {
  const { button, throttle, selfDrive, atEnd } = press;
  // At a buffer stop the way on is the way back.
  const turn: ThrottleAction[] = atEnd ? ['reverse'] : [];
  switch (button) {
    case 'stop':
      return { actions: ['stop'], event: 'stop' };
    case 'go-stop':
      return driveFace(throttle, selfDrive) === 'stop' ? { actions: ['stop'], event: 'stop' } : { actions: [...turn, ...setOff()], event: 'go' };
    case 'faster':
      return { actions: [...turn, 'notch-up'], event: 'notch-up' };
    case 'slower':
      return { actions: ['notch-down'], event: 'notch-down' };
    case 'back':
      if (throttle.notch > 0) return { actions: ['reverse'], event: 'back' };
      // A reverse already asked for is not asked again: that would cancel it.
      return { actions: throttle.pendingReverse ? setOff() : ['reverse', ...setOff()], event: 'back' };
  }
}

export function pressDriveButton(press: DrivePress): DriveResult {
  const { actions, event } = chosen(press);
  const after = actions.reduce((state, action) => applyAction(state, action), press.throttle);
  const selfDrive: SelfDriveState = after.notch > 0 ? { on: true, wait: 0, leg: 0, stuck: 0, notch: after.notch } : SELF_DRIVE_OFF;
  return { actions, selfDrive, event };
}
