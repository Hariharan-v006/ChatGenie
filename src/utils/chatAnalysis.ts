import type { ChatAnalysisPayload, ParsedMessage } from '../types';
import { buildChatAnalysisInsights } from './gemini';

const STOP = new Set([
  'the', 'and', 'for', 'you', 'are', 'but', 'not', 'with', 'this', 'that', 'have', 'from', 'was',
  'were', 'been', 'has', 'had', 'will', 'your', 'what', 'when', 'who', 'how', 'why', 'can', 'could',
  'would', 'should', 'just', 'like', 'its', 'get', 'got', 'one', 'two', 'pls', 'please',
  'yes', 'yeah', 'no', 'ok', 'okay', 'ha', 'hi', 'hello', 'thanks', 'thank', 'very', 'much', 'also',
  'then', 'them', 'they', 'their', 'there', 'here', 'some', 'any', 'all', 'more', 'most', 'only',
  'into', 'about', 'after', 'before', 'because', 'need', 'know', 'think', 'want', 'going', 'come',
  'did', 'does', 'dont', 'didnt', 'im', 'ive', 'ill', 'ur', 'u', 'r', 'n', 'na', 'to', 'of', 'in',
  'on', 'at', 'is', 'it', 'as', 'be', 'or', 'an', 'if', 'so', 'we', 'he', 'she', 'my', 'me', 'do',
  'am', 'by', 'up', 'out', 'now', 'today', 'tomorrow', 'media', 'omitted', 'deleted', 'message',
]);

function normalizeSender(s: string): string {
  return s.trim().toLowerCase();
}

function senderIsContact(sender: string, contactName: string): boolean {
  return normalizeSender(sender) === normalizeSender(contactName);
}

/** Walk string by code points; detect common emoji ranges */
function extractEmojisFromText(text: string): string[] {
  const found: string[] = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)!;
    const w = cp > 0xffff ? 2 : 1;
    if (isEmojiCodePoint(cp)) {
      found.push(String.fromCodePoint(cp));
    }
    i += w;
  }
  return found;
}

function isEmojiCodePoint(cp: number): boolean {
  if (cp === 0xfe0f || cp === 0xfe0e) return false;
  return (
    (cp >= 0x1f600 && cp <= 0x1f64f) ||
    (cp >= 0x1f300 && cp <= 0x1f5ff) ||
    (cp >= 0x1f680 && cp <= 0x1f6ff) ||
    (cp >= 0x1f900 && cp <= 0x1f9ff) ||
    (cp >= 0x1fa70 && cp <= 0x1faff) ||
    (cp >= 0x2600 && cp <= 0x26ff) ||
    (cp >= 0x2700 && cp <= 0x27bf) ||
    (cp >= 0x231a && cp <= 0x231b) ||
    (cp >= 0x23e9 && cp <= 0x23fa) ||
    (cp >= 0x25aa && cp <= 0x25fe) ||
    (cp >= 0x203c && cp <= 0x3299)
  );
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP.has(t));
}

type LocalComputed = {
  hourly_activity: number[];
  daily_message_counts: ChatAnalysisPayload['daily_message_counts'];
  frequent_keywords: ChatAnalysisPayload['frequent_keywords'];
  top_emojis: ChatAnalysisPayload['top_emojis'];
  latest_message_preview: string;
  thematic_keywords_hint: string[];
  total_messages_analyzed: number;
};

export function computeLocalChatStats(messages: ParsedMessage[], contactName: string): LocalComputed {
  const hourly = new Array(24).fill(0) as number[];
  const dayMap = new Map<string, number>();
  const wordCounts = new Map<string, number>();
  const emojiCounts = new Map<string, number>();

  const contactMsgs = messages.filter((m) => senderIsContact(m.sender, contactName));
  const fromContact = contactMsgs.length > 0 ? contactMsgs : messages;

  for (const m of messages) {
    const d = new Date(m.timestamp);
    if (!Number.isNaN(d.getTime())) {
      hourly[d.getHours()] += 1;
      const key = d.toISOString().slice(0, 10);
      dayMap.set(key, (dayMap.get(key) ?? 0) + 1);
    }
  }

  for (const m of fromContact) {
    for (const tok of tokenize(m.message)) {
      wordCounts.set(tok, (wordCounts.get(tok) ?? 0) + 1);
    }
    for (const em of extractEmojisFromText(m.message)) {
      emojiCounts.set(em, (emojiCounts.get(em) ?? 0) + 1);
    }
  }

  const frequent_keywords = [...wordCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(([word, count]) => ({ word, count }));

  const top_emojis = [...emojiCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([emoji, count]) => ({ emoji, count }));

  const daily_message_counts = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));

  const sortedContact = [...fromContact].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const lastFromContact = sortedContact[sortedContact.length - 1];
  const latest_message_preview = lastFromContact?.message?.trim().slice(0, 280) ?? '';

  const thematic_keywords_hint = frequent_keywords.slice(0, 12).map((k) => k.word);

  return {
    hourly_activity: hourly,
    daily_message_counts,
    frequent_keywords,
    top_emojis,
    latest_message_preview,
    thematic_keywords_hint,
    total_messages_analyzed: messages.length,
  };
}

/**
 * Computes numeric/chat stats locally, asks Gemini for sentiment + relationship + latest tone, merges, returns full payload.
 */
export async function runFullChatAnalysis(
  messages: ParsedMessage[],
  contactName: string,
  appUserName: string = 'You'
): Promise<ChatAnalysisPayload> {
  const local = computeLocalChatStats(messages, contactName);
  const senderLabels = [...new Set(messages.map((m) => m.sender).filter(Boolean))]
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
  const geminiPart = await buildChatAnalysisInsights(
    contactName,
    appUserName,
    local.latest_message_preview,
    local.hourly_activity,
    local.daily_message_counts.slice(-60),
    local.frequent_keywords.slice(0, 20),
    local.top_emojis.slice(0, 15),
    messages,
    senderLabels
  );

  return {
    sentiment_summary: geminiPart.sentiment_summary,
    relationship_summary: geminiPart.relationship_summary,
    frequent_keywords: local.frequent_keywords,
    latest_message_tone: geminiPart.latest_message_tone,
    latest_message_preview: local.latest_message_preview,
    latest_message_reason: geminiPart.latest_message_reason,
    top_emojis: local.top_emojis,
    hourly_activity: local.hourly_activity,
    daily_message_counts: local.daily_message_counts,
    analyzed_at: new Date().toISOString(),
    total_messages_analyzed: local.total_messages_analyzed,
  };
}
