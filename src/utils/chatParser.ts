import { ParsedMessage } from '../types';

/** WhatsApp often uses U+202F between time and am/pm; also thin/no-break spaces. */
function normalizeExportText(text: string): string {
  return text.replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ').replace(/\u2007/g, ' ');
}

// ── WhatsApp ───────────────────────────────────────────────
// Format: "DD/MM/YYYY, H:MM am/pm - Name: message"
// System lines without "Name:" are skipped by the regex.

export const parseWhatsApp = (fileContent: string): ParsedMessage[] => {
  const normalized = normalizeExportText(fileContent);
  const lines = normalized.split(/\r?\n/);
  const messages: ParsedMessage[] = [];

  const lineRegex =
    /^(\d{1,2}\/\d{1,2}\/\d{2,4}),\s(\d{1,2}:\d{2}(?:\s?[ap]m)?)\s-\s([^:]+):\s(.*)$/i;

  for (const line of lines) {
    const match = line.match(lineRegex);
    if (!match) continue;

    const [, date, time, sender, message] = match;
    const iso = convertToISO(date.trim(), time.trim());
    if (!iso) continue;

    messages.push({
      sender: sender.trim(),
      message: message.trim(),
      timestamp: iso,
    });
  }

  return messages.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
};

function convertToISO(dateStr: string, timeStr: string): string | null {
  try {
    const parts = dateStr.split('/').map(Number);
    if (parts.length !== 3) return null;
    const [day, month, yearFull] = parts;
    if (!day || !month || !yearFull) return null;

    const year = yearFull < 100 ? 2000 + yearFull : yearFull;

    const t = timeStr.replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ').trim().toLowerCase();

    // 12-hour: "6:53 pm", "6:53pm", "12:59 am"
    const m12 = t.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/);
    if (m12) {
      let hours = Number(m12[1]);
      const minutes = Number(m12[2]);
      const ap = m12[3];
      if (ap === 'pm' && hours !== 12) hours += 12;
      if (ap === 'am' && hours === 12) hours = 0;
      const date = new Date(year, month - 1, day, hours, minutes);
      if (Number.isNaN(date.getTime())) return null;
      return date.toISOString();
    }

    // 24-hour: "18:53", "09:05"
    const m24 = t.match(/^(\d{1,2}):(\d{2})$/);
    if (m24) {
      const hours = Number(m24[1]);
      const minutes = Number(m24[2]);
      const date = new Date(year, month - 1, day, hours, minutes);
      if (Number.isNaN(date.getTime())) return null;
      return date.toISOString();
    }

    return null;
  } catch {
    return null;
  }
}

// ── Telegram ───────────────────────────────────────────────

interface TelegramExport {
  messages: Array<{
    type: string;
    date: string;
    from: string;
    text: string | Array<{ text: string } | string>;
  }>;
}

export const parseTelegram = (fileContent: string): ParsedMessage[] => {
  const data: TelegramExport = JSON.parse(fileContent);
  const messages: ParsedMessage[] = [];

  for (const msg of data.messages) {
    if (msg.type !== 'message') continue;

    const text = Array.isArray(msg.text)
      ? msg.text.map((x) => (typeof x === 'string' ? x : x.text)).join('')
      : msg.text;

    if (!text.trim()) continue;

    messages.push({
      sender: msg.from,
      message: text.trim(),
      timestamp: new Date(msg.date).toISOString(),
    });
  }

  return messages.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
};

// ── Auto-detect format ─────────────────────────────────────

export const parseChat = (
  fileContent: string,
  platform: 'whatsapp' | 'telegram'
): ParsedMessage[] => {
  return platform === 'whatsapp' ? parseWhatsApp(fileContent) : parseTelegram(fileContent);
};

// ── Filter to only new messages after a given timestamp ────

export const filterNewMessages = (
  messages: ParsedMessage[],
  afterTimestamp: string | null
): ParsedMessage[] => {
  if (!afterTimestamp) return messages;
  return messages.filter((m) => m.timestamp > afterTimestamp);
};
