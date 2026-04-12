import { GoogleGenerativeAI } from '@google/generative-ai';
import type { RelationshipClassification } from '../types';

const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;

const getModel = () => {
  if (!genAI) {
    throw new Error('EXPO_PUBLIC_GEMINI_API_KEY is not set');
  }
  return genAI.getGenerativeModel({ model: 'models/gemini-2.5-flash' });
};

const stripFences = (text: string): string =>
  text.replace(/```json/gi, '').replace(/```/g, '').trim();

const defaultClassification = (): RelationshipClassification => ({
  relationship_type: 'unknown',
  emotional_closeness: 'medium',
  romantic_tension: 'none',
});

const parseClassificationJson = (text: string): RelationshipClassification => {
  try {
    const raw = JSON.parse(stripFences(text)) as Partial<RelationshipClassification>;
    return {
      relationship_type: typeof raw.relationship_type === 'string' ? raw.relationship_type : 'unknown',
      emotional_closeness:
        raw.emotional_closeness === 'low' ||
        raw.emotional_closeness === 'medium' ||
        raw.emotional_closeness === 'high'
          ? raw.emotional_closeness
          : 'medium',
      romantic_tension:
        raw.romantic_tension === 'none' ||
        raw.romantic_tension === 'low' ||
        raw.romantic_tension === 'medium' ||
        raw.romantic_tension === 'high'
          ? raw.romantic_tension
          : 'none',
    };
  } catch {
    return defaultClassification();
  }
};

/**
 * Classifies relationship signals between the user and the contact from raw chat text.
 */
export const classifyRelationship = async (
  chatText: string,
  contactName: string,
  appUserChatName: string
): Promise<RelationshipClassification> => {
  if (!genAI) {
    return defaultClassification();
  }

  const model = getModel();

  const prompt = `
You are an expert in social behavior analysis.

PARTICIPANTS (from export sender labels):
- App user (ChatGenie user): messages from "${appUserChatName}"
- Contact (other person): the user named them "${contactName}" in the app; match their lines to the corresponding sender name(s) in the chat (often the same string).

Analyze the chat conversation and determine the relationship between the app user and the contact.

CHAT:
${chatText}

You must infer:
- relationship type
- emotional closeness
- romantic tension

RELATIONSHIP TYPES (choose one):
friend, best_friend, crush, girlfriend, boyfriend, wife, husband, colleague, family, acquaintance, unknown

RULES:
- Base decision ONLY on chat behavior
- Look for emotional tone, intimacy, flirting, formality
- Do NOT assume gender unless obvious

Return ONLY valid JSON:

{
  "relationship_type": "",
  "emotional_closeness": "low|medium|high",
  "romantic_tension": "none|low|medium|high"
}
`;

  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    return parseClassificationJson(text);
  } catch {
    return defaultClassification();
  }
};
