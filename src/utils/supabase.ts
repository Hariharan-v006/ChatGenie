import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Contact, ContactKnowledge, ParsedMessage, Platform } from '../types';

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
    .insert({ user_id: userId, name, platform })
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
