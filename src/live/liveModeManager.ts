const DEBOUNCE_MS = 900;

let lastText = '';
let lastFireAt = 0;

/**
 * Ignores duplicate or near-duplicate WhatsApp events (accessibility fires often).
 */
export function shouldProcessMessage(text: string): boolean {
  const t = text.trim();
  if (t.length < 2) return false;
  const now = Date.now();
  if (t === lastText && now - lastFireAt < DEBOUNCE_MS) {
    return false;
  }
  lastText = t;
  lastFireAt = now;
  return true;
}

export function resetLiveModeDebounce(): void {
  lastText = '';
  lastFireAt = 0;
}
