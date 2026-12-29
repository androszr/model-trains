/**
 * Every play at once belongs to the night (`scripts/nightly/nightly.mjs`), never to a card: not its
 * build, its checks or its Review & merge. Dark Army stamps each terminal it opens with what it is for.
 */

import { LONG_PLAYS } from './long-plays.mjs';

/** Why a whole run may not start here, or `null` when it may. */
export function wholeRunRefusal({ names, known, env }) {
  // A long form is the night's: leaving it out does not make a run a part of the set.
  const long = Object.values(LONG_PLAYS);
  const whole = names.length === 0 || known.every((name) => long.includes(name) || names.includes(name));
  if (!whole || !(env.BOB_COMPANION_ORIGIN ?? '').startsWith('card-')) return null;
  return 'every play runs once a night on main, never for a card, its review included: '
    + 'name the scripts the change touches, `pnpm play all <script> <script>`. '
    + 'A plan that asks for every script is answered with "at night", which is not a failure.';
}

/** Why a play with no `--size` may not start in a build, or `null` when it may. */
export function noSizeRefusal({ sizes, env }) {
  if (sizes.length > 0 || !(env.BOB_COMPANION_ORIGIN ?? '').startsWith('card-start|')) return null;
  return 'in a build each helper plays one size: the builder --size 1280x720, the verifier --size 1440x900; '
    + 'Review & merge plays both. Name yours and play again: this is not a failure.';
}
