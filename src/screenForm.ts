/** Which of the stylesheet's four forms the screen has: its `--form`, as one of four words. */
export const SCREEN_FORMS = ['wide', 'two_rows', 'upright', 'side'] as const;
export type ScreenForm = (typeof SCREEN_FORMS)[number];

/** `value` as the stylesheet gives it, spaces and all; `wide` for anything else. */
export function screenForm(value: string): ScreenForm {
  const word = value.trim();
  return SCREEN_FORMS.find((form) => form === word) ?? 'wide';
}
