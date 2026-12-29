/**
 * How a line fits the wish ticket, pure: 22 px on one row, else 18 px on two rows within the same height, how
 * wide the ticket may grow, and whether the small ticket beside it keeps its words or shows its picture only.
 * The widths are what keeps the driving screen's controls to a tenth of the picture.
 */
import type { PixelIconName } from './pixelIcons';
import type { LoadKind, WishKind } from './wishPlan';

export const MAX_TICKET_CHARS = 56;
export const MAX_TICKET_WORDS = 12;
/** Beside a second ticket. */
export const MAX_BESIDE_WORDS = 10;
export const MAX_BESIDE_CHARS = 48;
/** A longer word is a long station name (the editor allows 16 letters). */
export const MAX_NAME_CHARS = 16;
export const ALONE_WIDTH = 410;
export const BESIDE_WIDTH = 330;
/** A request to build is a short line, and its small ticket carries words: the big one gives them the room. */
export const REQUEST_WIDTH = 280;
/** The stub with the picture, and the space round the words. */
const AROUND = 50 + 12 + 16;
/** About how wide a letter of the bold face is at 22 px. */
const LETTER_22 = 10.6;

/** The picture of what a wish carries: on the ticket's stub and on the small ticket. */
export function loadPicture(wish: { readonly kind: WishKind; readonly load: LoadKind; readonly visitor?: unknown }): PixelIconName {
  if (wish.visitor) return 'star';
  if (wish.kind === 'ride' || wish.load === 'people') return 'person';
  return wish.load === 'crates' ? 'crate' : wish.load;
}

export interface TicketFit {
  readonly size: 22 | 18;
  readonly rows: 1 | 2;
  readonly maxWidth: number;
  /** The small ticket beside it says its load in words. */
  readonly smallWords: boolean;
}

export function fitTicket(line: string, beside: boolean, request = false): TicketFit {
  const maxWidth = !beside ? ALONE_WIDTH : request ? REQUEST_WIDTH : BESIDE_WIDTH;
  const words = line.split(/\s+/).filter((word) => word !== '');
  const oneRow = line.length * LETTER_22 <= maxWidth - AROUND;
  const smallWords =
    beside && words.length <= MAX_BESIDE_WORDS && line.length <= MAX_BESIDE_CHARS && words.every((word) => word.replace(/[^\p{L}\p{N}]/gu, '').length <= MAX_NAME_CHARS);
  return oneRow ? { size: 22, rows: 1, maxWidth, smallWords } : { size: 18, rows: 2, maxWidth, smallWords };
}
