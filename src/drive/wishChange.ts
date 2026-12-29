/**
 * Why building changed what is asked, pure: the wish remembered from before building against the one
 * taken up after, and the card's words for it. Nothing is stored.
 */
import { GOODS } from '../track/goods';
import { MAX_TICKET_CHARS } from './ticketText';
import { type KeptWish, MAX_WISH_WORDS, type Plan, type Wish } from './wishPlan';

export type ChangeReason = 'new_station' | 'station_gone' | 'moved' | 'none';

/** `drawn`: the stations standing on the table, joined to the train's track or not. One cut off is not gone. */
export function changeReason(before: KeptWish | undefined, plan: Plan, drawn: readonly string[]): ChangeReason {
  if (!before || plan.type !== 'wish' || plan.visitor) return 'none';
  if (before.kind === plan.kind) return before.fromId === plan.fromId && before.toId === plan.toId ? 'none' : 'moved';
  if (plan.kind === 'journey') return 'new_station';
  return drawn.includes(before.fromId) && drawn.includes(before.toId) ? 'moved' : 'station_gone';
}

const words = (text: string): number => text.split(/\s+/).filter((word) => word !== '').length;
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function line(reason: ChangeReason, plan: Wish, aboard: boolean, from: string, to: string): string {
  const goods = plan.load === 'people' ? null : GOODS[plan.load].units;
  const subject = goods !== null ? `the ${goods}` : plan.who;
  const rides = `${capital(subject)} ${goods !== null ? 'ride' : 'rides'} ${plan.open ? 'to the end' : 'all round'} now.`;
  const waits = `${capital(subject)} ${goods !== null ? 'wait' : 'waits'} at ${from} now.`;
  if (reason === 'station_gone') return `A station is gone. ${rides}`;
  // A ride, at another station or with the other one cut off: nobody is going anywhere else.
  if (plan.kind === 'ride') return `Your railway changed. ${aboard ? rides : waits}`;
  if (reason === 'new_station' && !aboard) return `New station! ${waits}`;
  const goes = `${subject} ${goods !== null ? 'go' : 'goes'} to ${to}`;
  return reason === 'new_station' ? `New station! So ${goes} now.` : `Your railway changed. So ${goes}.`;
}

/** The card's words, with "the flag" for a station name when they would be too many; `null` for no change. */
export function changeLine(before: KeptWish | undefined, plan: Plan, aboard: boolean, drawn: readonly string[]): string | null {
  const reason = changeReason(before, plan, drawn);
  if (reason === 'none' || plan.type !== 'wish') return null;
  const text = line(reason, plan, aboard, plan.fromName, plan.toName);
  const fits = (said: string): boolean => words(said) <= MAX_WISH_WORDS && said.length <= MAX_TICKET_CHARS;
  if (fits(text)) return text;
  // A long name: the closing "now" goes before the name does.
  const shorter = text.replace(/ now\.$/, '.');
  return fits(shorter) ? shorter : line(reason, plan, aboard, 'the flag', 'the flag');
}
