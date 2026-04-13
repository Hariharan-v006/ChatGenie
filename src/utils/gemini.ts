import { GoogleGenerativeAI } from '@google/generative-ai';
import type {
  ChatAnalysisPayload,
  ContactKnowledge,
  LatestMessageTone,
  ParsedMessage,
  RelationshipClassification,
  ReplyOption,
} from '../types';
import { classifyRelationship } from './relationship-classifier';

const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;

const GEMINI_MODEL = 'models/gemini-2.5-flash-lite' as const;

export const cleanGeminiJSON = (text: string): string => {
  return text.replace(/```json/gi, '').replace(/```/g, '').trim();
};

const safeParse = <T>(text: string, fallback: T): T => {
  try {
    return JSON.parse(cleanGeminiJSON(text)) as T;
  } catch {
    return fallback;
  }
};

const getModel = () => {
  if (!genAI) {
    throw new Error('EXPO_PUBLIC_GEMINI_API_KEY is not set. Add it to .env and restart Expo.');
  }
  return genAI.getGenerativeModel({ model: GEMINI_MODEL });
};

function recordFromExistingProfile(k: ContactKnowledge): Record<string, unknown> {
  const { id, contact_id, last_updated, ...rest } = k;
  return { ...rest };
}

const humorLevels = ['dry', 'playful', 'sarcastic', 'warm', 'none'] as const;

function coerceKnowledgeProfile(
  raw: Record<string, unknown>,
  classification: RelationshipClassification
): Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'> {
  const str = (v: unknown, fb = '') => (typeof v === 'string' ? v : fb);
  const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
  const hl = raw.humor_level;
  const humor_level = humorLevels.includes(hl as (typeof humorLevels)[number])
    ? (hl as ContactKnowledge['humor_level'])
    : 'none';

  const flirt = raw.how_they_flirt;
  const how_they_flirt =
    flirt == null || flirt === '' ? null : typeof flirt === 'string' ? flirt : String(flirt);

  return {
    relationship_type: classification.relationship_type,
    emotional_closeness: classification.emotional_closeness,
    romantic_tension: classification.romantic_tension,
    communication_style: str(raw.communication_style),
    humor_level,
    emotional_openness: str(raw.emotional_openness),
    interests: arr(raw.interests),
    texting_habits: str(raw.texting_habits),
    how_they_flirt,
    topics_they_avoid: arr(raw.topics_they_avoid),
    energy_level: str(raw.energy_level),
    notable_phrases: arr(raw.notable_phrases),
    relationship_dynamic: str(raw.relationship_dynamic),
  };
}

const emptyKnowledgeFallback: Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'> = {
  relationship_type: 'unknown',
  emotional_closeness: 'medium',
  romantic_tension: 'none',
  communication_style: '',
  humor_level: 'none',
  emotional_openness: '',
  interests: [],
  texting_habits: '',
  how_they_flirt: null,
  topics_they_avoid: [],
  energy_level: '',
  notable_phrases: [],
  relationship_dynamic: '',
};

function coerceReplyOptions(raw: unknown): ReplyOption[] {
  if (!Array.isArray(raw)) return [];
  const out: ReplyOption[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const message = o.message != null ? String(o.message).trim() : '';
    if (!message) continue;
    const tone = typeof o.tone === 'string' && o.tone.length > 0 ? o.tone : 'reply';
    out.push({ tone, message });
  }
  return out;
}

// ─────────────────────────────────────────────
// 1. BUILD PROFILE
// ─────────────────────────────────────────────

export const buildKnowledgeProfile = async (
  messages: ParsedMessage[],
  contactName: string,
  appUserName: string = 'You'
): Promise<Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'>> => {
  const model = getModel();

  const chatText = messages
    .slice(-300)
    .map((m) => `[${m.timestamp}] ${m.sender}: ${m.message}`)
    .join('\n');

  const prompt = `
Analyze this conversation carefully.

WHO IS WHO (match sender labels in the log):
- "${appUserName}" = the ChatGenie app user (the person who wants reply help).
- "${contactName}" = the other person they are texting.

Understand how "${appUserName}" and "${contactName}" relate based on what each one says and how they interact.

CHAT:
${chatText}

You must infer:

- relationship type (VERY IMPORTANT)
- emotional closeness
- communication style
- humor style
- emotional openness
- interests
- texting habits
- flirting behavior
- topics avoided
- energy level
- notable phrases
- relationship dynamic
- romantic tension

Return ONLY valid JSON:

{
  "relationship_type": "friend|best_friend|crush|girlfriend|boyfriend|wife|husband|colleague|family|unknown",
  "emotional_closeness": "low|medium|high",
  "romantic_tension": "none|low|medium|high",

  "communication_style": "",
  "humor_level": "dry|playful|sarcastic|warm|none",
  "emotional_openness": "",
  "interests": [],
  "texting_habits": "",
  "how_they_flirt": "",
  "topics_they_avoid": [],
  "energy_level": "",
  "notable_phrases": [],
  "relationship_dynamic": ""
}

Return ONLY JSON. No markdown. No explanation.
`;

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  const raw = safeParse<Record<string, unknown>>(text, {});
  const merged = { ...emptyKnowledgeFallback, ...raw } as Record<string, unknown>;
  const classification = await classifyRelationship(chatText, contactName, appUserName);
  return coerceKnowledgeProfile(merged, classification);
};

// ─────────────────────────────────────────────
// 2. MERGE PROFILE
// ─────────────────────────────────────────────

export const mergeKnowledgeProfile = async (
  existingProfile: ContactKnowledge,
  newMessages: ParsedMessage[],
  contactName: string,
  appUserName: string = 'You'
): Promise<Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'>> => {
  const model = getModel();

  const chatText = newMessages
    .slice(-200)
    .map((m) => `[${m.timestamp}] ${m.sender}: ${m.message}`)
    .join('\n');

  const prompt = `
Update this profile using the new messages. Return the FULL updated profile as JSON only.

Participants: "${appUserName}" = app user (reply helper); "${contactName}" = the other person. Use sender names in the log to tell them apart.

Existing profile:
${JSON.stringify(recordFromExistingProfile(existingProfile))}

New messages:
${chatText}

Include all fields:
relationship_type, emotional_closeness, romantic_tension,
communication_style, humor_level, emotional_openness, interests, texting_habits,
how_they_flirt, topics_they_avoid, energy_level, notable_phrases, relationship_dynamic.

Return ONLY valid JSON. No markdown.
`;

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  const fallbackRecord = recordFromExistingProfile(existingProfile);
  const raw = safeParse<Record<string, unknown>>(text, fallbackRecord);
  const merged = { ...fallbackRecord, ...raw };
  const classification = await classifyRelationship(chatText, contactName, appUserName);
  return coerceKnowledgeProfile(merged, classification);
};

// ─────────────────────────────────────────────
// 3. GENERATE REPLIES
// ─────────────────────────────────────────────

export const generateReplies = async (
  incomingMessage: string,
  contactName: string,
  profile: ContactKnowledge,
  recentHistory: ParsedMessage[],
  appUserName: string = 'You'
): Promise<ReplyOption[]> => {
  const model = getModel();

  const historyText = recentHistory
    .slice(-10)
    .map((m) => `${m.sender}: ${m.message}`)
    .join('\n');

  const prompt = `
You are ChatGenie — a human conversation assistant.

WHO YOU WRITE FOR:
- You are drafting replies for "${appUserName}" (the app user) to send to "${contactName}".
- The new message below is from "${contactName}" to "${appUserName}" (incoming from the contact).
- Match "${appUserName}"'s voice when possible; do not speak as "${contactName}".

IMPORTANT RULES:
- NEVER repeat or paraphrase the input message
- NEVER reword the question
- Generate REAL responses a human would naturally send
- Responses must feel like ongoing conversation

CONTACT PROFILE
Relationship Type: ${profile.relationship_type ?? 'unknown'}
Emotional Closeness: ${profile.emotional_closeness ?? 'medium'}
Romantic Tension: ${profile.romantic_tension ?? 'none'}

Further context:
${JSON.stringify({
  communication_style: profile.communication_style,
  humor_level: profile.humor_level,
  emotional_openness: profile.emotional_openness,
  interests: profile.interests,
  texting_habits: profile.texting_habits,
  how_they_flirt: profile.how_they_flirt,
  topics_they_avoid: profile.topics_they_avoid,
  energy_level: profile.energy_level,
  notable_phrases: profile.notable_phrases,
  relationship_dynamic: profile.relationship_dynamic,
})}

RECENT CHAT:
${historyText}

NEW MESSAGE TO REPLY TO:
"${incomingMessage}"

TASK:
Generate 5 DIFFERENT replies with different emotional tones.

Match tone based on relationship:
- friend → casual, short, natural
- close friend → playful, comfortable, slightly emotional
- crush → slightly flirty, teasing, light tension
- girlfriend/wife → affectionate, emotional, intimate
- colleague → neutral, polite, structured
- family → caring, informal

Return ONLY JSON:
[
  { "tone": "soft", "message": "" },
  { "tone": "casual", "message": "" },
  { "tone": "funny", "message": "" },
  { "tone": "short", "message": "" },
  { "tone": "flirty_or_context_based", "message": "" }
]

Return ONLY valid JSON. No markdown. No explanation.
`;

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  const parsed = safeParse<unknown>(text, []);
  return coerceReplyOptions(parsed);
};

// ─────────────────────────────────────────────
// 4. LIVE REPLY
// ─────────────────────────────────────────────

export const generateLiveReply = async (
  extractedMessage: string,
  contactName: string,
  profile: ContactKnowledge,
  appUserName: string = 'You'
): Promise<string> => {
  const model = getModel();

  const prompt = `
You are ChatGenie Live Reply Assistant.

You generate ONE natural WhatsApp reply for ${appUserName}.

────────────────────
MESSAGE FROM ${contactName}:
"${extractedMessage}"
────────────────────

RECENT CONTEXT (important):
${historyText ?? "No context"}

RELATIONSHIP:
${profile.relationship_type ?? "unknown"}

STYLE GUIDE:
- Communication: ${profile.communication_style}
- Energy: ${profile.energy_level}
- Humor: ${profile.humor_level}

────────────────────
CRITICAL RULES:

1. First understand the intent:
   - Is it a greeting?
   - Is it a question?
   - Is it casual chat?
   - Is it emotional?

2. Then respond naturally like a human would.

3. DO NOT translate language.
   - If Tamil/English mix → reply same mix
   - If English → English only

4. DO NOT repeat or paraphrase input.

5. Keep reply SHORT but natural:
   - 3 to 12 words (NOT fixed 8)
   - Natural texting style allowed

6. Match relationship tone:
   friend → casual
   close friend → playful
   girlfriend/wife → warm
   professional → formal

────────────────────
EXAMPLES:

Input: "How are you?"
Reply: "I'm good, you?"

Input: "Are you coming tomorrow?"
Reply: "Yeah, coming 👍"

Input: "Where are you?"
Reply: "On the way"

Input: "Hi"
Reply: "Hey!"

────────────────────

Now generate ONLY the reply text.
`;

  const result = await model.generateContent(prompt);
  return result.response.text().trim();
};

export type ChatAnalysisInsightResult = Pick<
  ChatAnalysisPayload,
  'sentiment_summary' | 'relationship_summary' | 'latest_message_tone' | 'latest_message_reason'
>;

const toneValues: LatestMessageTone[] = ['positive', 'negative', 'neutral', 'important'];

function coerceTone(v: unknown): LatestMessageTone {
  return typeof v === 'string' && toneValues.includes(v as LatestMessageTone)
    ? (v as LatestMessageTone)
    : 'neutral';
}

// ─────────────────────────────────────────────
// 5. CHAT ANALYSIS (post-import insights)
// ─────────────────────────────────────────────

export const buildChatAnalysisInsights = async (
  contactName: string,
  appUserName: string,
  latestMessagePreview: string,
  hourlyActivity: number[],
  dailyCountsSample: ChatAnalysisPayload['daily_message_counts'],
  topKeywords: ChatAnalysisPayload['frequent_keywords'],
  topEmojis: ChatAnalysisPayload['top_emojis'],
  messages: ParsedMessage[],
  senderLabels: string[]
): Promise<ChatAnalysisInsightResult> => {
  const model = getModel();

  const snippet = messages
    .slice(-80)
    .map((m) => `[${m.timestamp}] ${m.sender}: ${m.message}`)
    .join('\n');

  const senderLabelsText = senderLabels
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20)
    .join(', ');

  const statsJson = JSON.stringify(
    {
      hourly_activity_0_23: hourlyActivity,
      daily_counts_last_days: dailyCountsSample,
      top_keywords: topKeywords.slice(0, 15),
      top_emojis: topEmojis.slice(0, 12),
      latest_from_contact: latestMessagePreview,
    },
    null,
    0
  );

  const prompt = `
You analyse a private chat export between TWO people.

IMPORTANT IDENTITY MAPPING (do not swap):
- App user (the one who wants reply help) is: "${appUserName}"
- Contact (the other person) is: "${contactName}"

The export contains sender labels (exact strings). Here are the observed sender labels:
${senderLabelsText || '(unknown)'}

When reading the message log below:
- Any line whose sender label matches "${contactName}" refers to the CONTACT.
- Any line whose sender label matches "${appUserName}" refers to the APP USER.
- If labels are slightly different (nicknames/casing), infer the closest match, but NEVER swap roles.

STATISTICS (computed from the full export):
${statsJson}

RECENT MESSAGES (last up to 80 lines):
${snippet}

Tasks:
1) Write a short sentiment overview of how "${contactName}" tends to come across in messages (warm, cold, mixed, stressed, playful, etc.).
2) Describe the relationship vibe between "${appUserName}" and "${contactName}" in 2–4 sentences (friends, romantic tension, classmates, colleagues, family-like, etc.). Base only on the sample.
3) Look at the LATEST message attributed to "${contactName}" in the statistics block (latest_from_contact). Classify that message as exactly one of: positive, negative, neutral, important.
   - "important" = logistics, deadlines, serious requests, health, exams, or anything needing urgent attention even if tone is neutral.
4) One sentence explaining the latest message classification.

Return ONLY valid JSON:
{
  "sentiment_summary": "",
  "relationship_summary": "",
  "latest_message_tone": "positive|negative|neutral|important",
  "latest_message_reason": ""
}

Return ONLY valid JSON. No markdown. No explanation.
`;

  const fallback: ChatAnalysisInsightResult = {
    sentiment_summary: 'Could not auto-summarize this chat.',
    relationship_summary: 'Import more messages or try again for a richer read.',
    latest_message_tone: 'neutral',
    latest_message_reason: '',
  };

  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    const raw = safeParse<Record<string, unknown>>(text, {});
    return {
      sentiment_summary:
        typeof raw.sentiment_summary === 'string' ? raw.sentiment_summary : fallback.sentiment_summary,
      relationship_summary:
        typeof raw.relationship_summary === 'string'
          ? raw.relationship_summary
          : fallback.relationship_summary,
      latest_message_tone: coerceTone(raw.latest_message_tone),
      latest_message_reason:
        typeof raw.latest_message_reason === 'string'
          ? raw.latest_message_reason
          : fallback.latest_message_reason,
    };
  } catch {
    return fallback;
  }
};
