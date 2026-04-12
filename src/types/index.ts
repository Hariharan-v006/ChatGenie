export type Platform = 'whatsapp' | 'telegram';

/** Aligned with relationship-classifier + Gemini prompts */
export type RelationshipType =
  | 'friend'
  | 'best_friend'
  | 'crush'
  | 'girlfriend'
  | 'boyfriend'
  | 'wife'
  | 'husband'
  | 'colleague'
  | 'family'
  | 'acquaintance'
  | 'unknown';

export type EmotionalCloseness = 'low' | 'medium' | 'high';

export type RomanticTension = 'none' | 'low' | 'medium' | 'high';

export interface Contact {
  id: string;
  user_id: string;
  name: string;
  /** Optional: only present if DB has `your_name_in_chat` column (app does not write it). */
  your_name_in_chat?: string | null;
  platform: Platform;
  created_at: string;
  last_import_at?: string | null;
}

export interface ContactKnowledge {
  id: string;
  contact_id: string;
  relationship_type: RelationshipType | string;
  emotional_closeness: EmotionalCloseness | string;
  romantic_tension: RomanticTension | string;
  communication_style: string;
  humor_level: 'dry' | 'playful' | 'sarcastic' | 'warm' | 'none';
  emotional_openness: string;
  interests: string[];
  texting_habits: string;
  how_they_flirt: string | null;
  topics_they_avoid: string[];
  energy_level: string;
  notable_phrases: string[];
  relationship_dynamic: string;
  last_updated: string;
}

export interface ParsedMessage {
  sender: string;
  message: string;
  timestamp: string;
}

export interface ReplyOption {
  tone: string;
  message: string;
}

export interface RelationshipClassification {
  relationship_type: RelationshipType | string;
  emotional_closeness: EmotionalCloseness | string;
  romantic_tension: RomanticTension | string;
}

export type LatestMessageTone = 'positive' | 'negative' | 'neutral' | 'important';

export interface ChatAnalysisPayload {
  sentiment_summary: string;
  relationship_summary: string;
  frequent_keywords: { word: string; count: number }[];
  latest_message_tone: LatestMessageTone | string;
  latest_message_preview: string;
  latest_message_reason: string;
  top_emojis: { emoji: string; count: number }[];
  hourly_activity: number[];
  daily_message_counts: { date: string; count: number }[];
  analyzed_at: string;
  total_messages_analyzed: number;
}
