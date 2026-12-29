/**
 * May a screen that covers the whole picture open now (My railways, New railway from it, My prizes)? Only
 * while the train stands; else the ticket's place says what to do. Pure.
 */
export const STOP_FIRST_LINE = 'Press STOP first.';
/** How long the line stands in the ticket's place. */
export const GATE_NOTE_SECONDS = 3;

export type Gate = { readonly open: true } | { readonly open: false; readonly say: string };

export function screenGate(moving: boolean): Gate {
  return moving ? { open: false, say: STOP_FIRST_LINE } : { open: true };
}
