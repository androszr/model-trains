/**
 * Who has the view while driving, pure: the ride holds the train and the flag until the person takes it.
 * The cheer only borrows it to look at a new house, and hands it back unless the person took it meanwhile.
 */
export interface RideHold {
  /** The ride may move the view. */
  readonly on: boolean;
  /** GO, or a new table: the ride has the view. */
  resume(): void;
  /** The person moved the view. */
  take(): void;
  lend(): void;
  giveBack(): void;
}

export function createRideHold(): RideHold {
  let on = true;
  let lent = false;
  return {
    get on() {
      return on;
    },
    resume() {
      on = true;
      lent = false;
    },
    take() {
      on = false;
      lent = false;
    },
    lend() {
      lent ||= on;
      on = false;
    },
    giveBack() {
      if (lent) on = true;
      lent = false;
    },
  };
}
