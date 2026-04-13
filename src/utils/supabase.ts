import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { ChatAnalysisPayload, Contact, ContactKnowledge, ParsedMessage, Platform } from '../types';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    'ChatGenie: EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY is missing. Add them to .env and restart Expo.'
  );
}

const supabase = createClient(supabaseUrl ?? '', supabaseAnonKey ?? '', {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

export default supabase;

// ── Contacts ──────────────────────────────────────────────

export const getContacts = async (userId: string): Promise<Contact[]> => {
  const { data, error } = await supabase
    .from('contacts')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Contact[];
};

export const getContact = async (contactId: string): Promise<Contact | null> => {
  const { data, error } = await supabase.from('contacts').select('*').eq('id', contactId).single();
  if (error && error.code !== 'PGRST116') throw error;
  return (data as Contact) ?? null;
};

export const createContact = async (
  userId: string,
  name: string,
  platform: Platform
): Promise<Contact> => {
  const { data, error } = await supabase
    .from('contacts')
    .insert({
      user_id: userId,
      name,
      platform,
    })
    .select()
    .single();
  if (error) throw error;
  return data as Contact;
};

export const updateContactLastImport = async (contactId: string): Promise<void> => {
  const { error } = await supabase
    .from('contacts')
    .update({ last_import_at: new Date().toISOString() })
    .eq('id', contactId);
  if (error) throw error;
};

export const updateContactYourNameInChat = async (
  contactId: string,
  yourNameInChat: string | null
): Promise<void> => {
  const trimmed = yourNameInChat?.trim() ?? '';
  const value = trimmed.length > 0 ? trimmed : null;
  const { error } = await supabase.from('contacts').update({ your_name_in_chat: value }).eq('id', contactId);
  if (error) {
    // Some deployments may not have the optional column; don't fail imports/analysis for that.
    const msg = (error as unknown as { message?: string }).message ?? '';
    if (/your_name_in_chat/i.test(msg) || /column .*your_name_in_chat/i.test(msg)) return;
    throw error;
  }
};

// ── Knowledge ─────────────────────────────────────────────

export const getKnowledge = async (contactId: string): Promise<ContactKnowledge | null> => {
  const { data, error } = await supabase
    .from('contact_knowledge')
    .select('*')
    .eq('contact_id', contactId)
    .single();
  if (error && error.code !== 'PGRST116') throw error;
  return (data as ContactKnowledge) ?? null;
};

export const saveKnowledge = async (
  contactId: string,
  profile: Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'>
): Promise<void> => {
  const { error } = await supabase.from('contact_knowledge').upsert(
    { contact_id: contactId, ...profile, last_updated: new Date().toISOString() },
    { onConflict: 'contact_id' }
  );
  if (error) throw error;
};

// ── Messages ──────────────────────────────────────────────

export const saveMessages = async (
  contactId: string,
  messages: ParsedMessage[],
  importBatch: string
): Promise<void> => {
  if (messages.length === 0) return;
  const rows = messages.map((m) => ({
    contact_id: contactId,
    sender: m.sender,
    message: m.message,
    timestamp: m.timestamp,
    import_batch: importBatch,
  }));
  const { error } = await supabase.from('chat_messages').insert(rows);
  if (error) throw error;
};

export const getRecentMessages = async (
  contactId: string,
  limit = 20
): Promise<ParsedMessage[]> => {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('sender, message, timestamp')
    .eq('contact_id', contactId)
    .order('timestamp', { ascending: false })
    .limit(limit);
  if (error) throw error;
  const rows = (data ?? []) as ParsedMessage[];
  return rows.reverse();
};

export const getLastImportTimestamp = async (contactId: string): Promise<string | null> => {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('timestamp')
    .eq('contact_id', contactId)
    .order('timestamp', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  const row = data as { timestamp: string } | null;
  return row?.timestamp ?? null;
};

// ── Chat analysis (post-import insights) ──────────────────

const ANALYSIS_PAGE = 1000;

export const getMessagesForAnalysis = async (
  contactId: string,
  maxTotal = 50000
): Promise<ParsedMessage[]> => {
  const out: ParsedMessage[] = [];
  let from = 0;
  while (out.length < maxTotal) {
    const to = from + ANALYSIS_PAGE - 1;
    const { data, error } = await supabase
      .from('chat_messages')
      .select('sender, message, timestamp')
      .eq('contact_id', contactId)
      .order('timestamp', { ascending: true })
      .range(from, to);
    if (error) throw error;
    const chunk = (data ?? []) as ParsedMessage[];
    out.push(...chunk);
    if (chunk.length < ANALYSIS_PAGE) break;
    from += ANALYSIS_PAGE;
  }
  return out.slice(0, maxTotal);
};

function parseAnalysisPayload(raw: unknown): ChatAnalysisPayload | null {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as ChatAnalysisPayload;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') return raw as ChatAnalysisPayload;
  return null;
}

export const saveChatAnalysis = async (
  contactId: string,
  payload: ChatAnalysisPayload
): Promise<void> => {
  const { error } = await supabase.from('contact_chat_analysis').upsert(
    {
      contact_id: contactId,
      payload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'contact_id' }
  );
  if (error) throw error;
};

export const getChatAnalysis = async (contactId: string): Promise<ChatAnalysisPayload | null> => {
  const { data, error } = await supabase
    .from('contact_chat_analysis')
    .select('payload')
    .eq('contact_id', contactId)
    .maybeSingle();

  if (error) {
    const msg = error.message ?? '';
    const code = (error as { code?: string }).code;
    if (
      code === '42P01' ||
      code === 'PGRST205' ||
      /contact_chat_analysis/i.test(msg) ||
      /does not exist/i.test(msg)
    ) {
      throw new Error(
        'Chat insights need the database table contact_chat_analysis. In Supabase SQL Editor, run supabase/migration_contact_chat_analysis.sql, then try again.'
      );
    }
    throw error;
  }

  const row = data as { payload: unknown } | null;
  return parseAnalysisPayload(row?.payload ?? null);
};
