import type { ParsedMessage } from '../types';

export function normalizeSenderName(s: string): string {
  return s.trim().toLowerCase();
}

/** Most frequent sender in the export who is not the contact — usually "you" in the chat. */
export function inferAppUserNameFromExport(
  messages: ParsedMessage[],
  contactName: string
): string {
  const cn = normalizeSenderName(contactName);
  const counts = new Map<string, number>();
  for (const m of messages) {
    const raw = m.sender.trim();
    if (!raw || normalizeSenderName(raw) === cn) continue;
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }
  let best = '';
  let max = 0;
  for (const [name, c] of counts) {
    if (c > max) {
      max = c;
      best = name;
    }
  }
  return best;
}

/** Name to use in Gemini prompts for the app user. */
export function resolveAppUserDisplayName(
  storedOnContact: string | null | undefined,
  fallback: string = 'You'
): string {
  const t = storedOnContact?.trim();
  return t && t.length > 0 ? t : fallback;
}
