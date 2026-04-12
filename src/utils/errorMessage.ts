/**
 * Supabase/PostgREST often reject with `{ message, code, details, hint }` objects, not `Error`.
 */
export function getErrorMessage(e: unknown, fallback = 'Something went wrong.'): string {
  if (e instanceof Error) return e.message || fallback;
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object') {
    const o = e as { message?: unknown; details?: unknown; code?: unknown };
    if (typeof o.message === 'string' && o.message.trim()) {
      const parts = [o.message.trim()];
      if (typeof o.details === 'string' && o.details.trim()) parts.push(o.details.trim());
      if (typeof o.code === 'string' && o.code.trim()) parts.push(`[${o.code}]`);
      return parts.join(' ');
    }
  }
  try {
    const s = JSON.stringify(e);
    if (s && s !== '{}') return s;
  } catch {
    /* ignore */
  }
  return fallback;
}
