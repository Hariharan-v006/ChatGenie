import { GoogleGenerativeAI } from '@google/generative-ai';
import type { ContactKnowledge, ParsedMessage, RelationshipClassification, ReplyOption } from '../types';
import { classifyRelationship } from './relationship-classifier';

const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;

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
  return genAI.getGenerativeModel({ model: 'models/gemini-2.5-flash' });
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
  contactName: string
): Promise<Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'>> => {
  const model = getModel();

  const chatText = messages
    .slice(-300)
    .map((m) => `[${m.timestamp}] ${m.sender}: ${m.message}`)
    .join('\n');

  const prompt = `
Analyze this conversation carefully and understand the relationship between the user and "${contactName}".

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
  const classification = await classifyRelationship(chatText, contactName);
  return coerceKnowledgeProfile(merged, classification);
};

// ─────────────────────────────────────────────
// 2. MERGE PROFILE
// ─────────────────────────────────────────────

export const mergeKnowledgeProfile = async (
  existingProfile: ContactKnowledge,
  newMessages: ParsedMessage[],
  contactName: string
): Promise<Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'>> => {
  const model = getModel();

  const chatText = newMessages
    .slice(-200)
    .map((m) => `[${m.timestamp}] ${m.sender}: ${m.message}`)
    .join('\n');

  const prompt = `
Update this profile using the new messages. Return the FULL updated profile as JSON only.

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
  const classification = await classifyRelationship(chatText, contactName);
  return coerceKnowledgeProfile(merged, classification);
};

// ─────────────────────────────────────────────
// 3. GENERATE REPLIES
// ─────────────────────────────────────────────

export const generateReplies = async (
  incomingMessage: string,
  contactName: string,
  profile: ContactKnowledge,
  recentHistory: ParsedMessage[]
): Promise<ReplyOption[]> => {
  const model = getModel();

  const historyText = recentHistory
    .slice(-10)
    .map((m) => `${m.sender}: ${m.message}`)
    .join('\n');

  const prompt = `
You are ChatGenie — a human conversation assistant.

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
  profile: ContactKnowledge
): Promise<string> => {
  const model = getModel();

  const prompt = `
You are ChatGenie in live mode. Reply naturally to ${contactName}.

CONTACT PROFILE
Relationship Type: ${profile.relationship_type ?? 'unknown'}
Emotional Closeness: ${profile.emotional_closeness ?? 'medium'}
Romantic Tension: ${profile.romantic_tension ?? 'none'}

Style: ${profile.communication_style}
Energy: ${profile.energy_level}
Humor: ${profile.humor_level}

Their message:
"${extractedMessage}"

Return only the reply text. No quotes, no JSON, no explanation.
`;

  const result = await model.generateContent(prompt);
  return result.response.text().trim();
};
