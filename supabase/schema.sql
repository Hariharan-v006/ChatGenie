-- ============================================================
-- ChatGenie — Supabase Database Schema
-- Run this entire file in your Supabase SQL Editor
-- Project: https://supabase.com → SQL Editor → New Query → Paste → Run
-- ============================================================


-- ============================================================
-- EXTENSIONS
-- ============================================================

-- UUID generation (already enabled by default in Supabase)
create extension if not exists "uuid-ossp";


-- ============================================================
-- TABLE 1: contacts
-- Stores one row per person the user wants help texting.
-- ============================================================

create table if not exists contacts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  name          text not null,
  your_name_in_chat text,
  platform      text not null check (platform in ('whatsapp', 'telegram')),
  created_at    timestamptz not null default now(),
  last_import_at timestamptz
);

-- Index for fast lookup by user
create index if not exists contacts_user_id_idx on contacts(user_id);

comment on table contacts is
  'Each row is a person the ChatGenie user wants help texting.';
comment on column contacts.platform is
  'whatsapp or telegram — determines which parser to use on import.';
comment on column contacts.last_import_at is
  'Updated every time the user imports a new chat export for this contact.';
comment on column contacts.your_name_in_chat is
  'App user name as it appears in the export; paired with name for Gemini (who is texting whom).';


-- ============================================================
-- TABLE 2: contact_knowledge
-- One row per contact. Stores the Gemini-generated personality
-- profile. Upserted on every import (merge or fresh build).
-- ============================================================

create table if not exists contact_knowledge (
  id                   uuid primary key default gen_random_uuid(),
  contact_id           uuid not null unique references contacts(id) on delete cascade,
  relationship_type    text,
  emotional_closeness  text,
  romantic_tension     text,
  communication_style  text,
  humor_level          text check (humor_level in ('dry','playful','sarcastic','warm','none')),
  emotional_openness   text,
  interests            text[] default '{}',
  texting_habits       text,
  how_they_flirt       text,
  topics_they_avoid    text[] default '{}',
  energy_level         text,
  notable_phrases      text[] default '{}',
  relationship_dynamic text,
  last_updated         timestamptz not null default now()
);

-- Fast lookup by contact
create index if not exists contact_knowledge_contact_id_idx on contact_knowledge(contact_id);

comment on table contact_knowledge is
  'Gemini-generated personality profile for a contact. One row per contact, upserted on every import.';
comment on column contact_knowledge.contact_id is
  'Unique — enforces one profile per contact.';
comment on column contact_knowledge.interests is
  'Array of topics/hobbies Gemini detected from the chat history.';
comment on column contact_knowledge.notable_phrases is
  'Phrases or words the contact uses repeatedly.';
comment on column contact_knowledge.last_updated is
  'Timestamp of the last import that modified this profile.';


-- ============================================================
-- TABLE 3: chat_messages
-- Stores individual parsed messages from imported chat exports.
-- Used to: (a) provide recent history context for reply generation,
--           (b) determine the last import timestamp for incremental imports.
-- ============================================================

create table if not exists chat_messages (
  id           uuid primary key default gen_random_uuid(),
  contact_id   uuid not null references contacts(id) on delete cascade,
  sender       text not null,
  message      text not null,
  timestamp    timestamptz not null,
  import_batch uuid not null  -- groups messages from a single import session
);

-- Fast lookup by contact, sorted by time
create index if not exists chat_messages_contact_id_timestamp_idx
  on chat_messages(contact_id, timestamp desc);

-- Fast lookup of the latest message (used to determine incremental import cutoff)
create index if not exists chat_messages_contact_id_idx on chat_messages(contact_id);

comment on table chat_messages is
  'Individual messages parsed from WhatsApp or Telegram exports.';
comment on column chat_messages.sender is
  'Either the contact name or the app user name as it appears in the export.';
comment on column chat_messages.import_batch is
  'UUID generated per import session. Allows grouping and potential rollback of a bad import.';


-- ============================================================
-- TABLE 4: reply_history (optional but useful)
-- Tracks which replies were generated and whether the user
-- copied/used them. Useful for future fine-tuning.
-- ============================================================

create table if not exists reply_history (
  id             uuid primary key default gen_random_uuid(),
  contact_id     uuid not null references contacts(id) on delete cascade,
  incoming_msg   text not null,
  replies        jsonb not null,   -- stores the full ReplyOption[] array
  copied_tone    text,             -- which tone the user actually copied (warm/playful/direct)
  generated_at   timestamptz not null default now()
);

create index if not exists reply_history_contact_id_idx on reply_history(contact_id);

comment on table reply_history is
  'Optional: logs every reply generation event for analytics and future improvements.';
comment on column reply_history.replies is
  'JSON array of { tone, message } objects returned by Gemini.';
comment on column reply_history.copied_tone is
  'Which reply the user copied. NULL if they did not copy any.';


-- ============================================================
-- TABLE 5: contact_chat_analysis
-- Post-import stats + Gemini summaries (sentiment, relationship, latest tone).
-- ============================================================

create table if not exists contact_chat_analysis (
  contact_id   uuid primary key references contacts(id) on delete cascade,
  payload      jsonb not null,
  updated_at   timestamptz not null default now()
);

create index if not exists contact_chat_analysis_updated_idx on contact_chat_analysis(updated_at desc);

comment on table contact_chat_analysis is
  'Cached chat analysis (keywords, emojis, hourly/daily histograms, Gemini narrative).';


-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- Every table is locked down — users can only see and edit
-- their own data. This runs in Supabase's Postgres layer.
-- ============================================================

-- Enable RLS on all tables
alter table contacts               enable row level security;
alter table contact_knowledge      enable row level security;
alter table chat_messages          enable row level security;
alter table reply_history          enable row level security;
alter table contact_chat_analysis  enable row level security;


-- ── contacts ──────────────────────────────────────────────

create policy "Users can view their own contacts"
  on contacts for select
  using (auth.uid() = user_id);

create policy "Users can insert their own contacts"
  on contacts for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own contacts"
  on contacts for update
  using (auth.uid() = user_id);

create policy "Users can delete their own contacts"
  on contacts for delete
  using (auth.uid() = user_id);


-- ── contact_knowledge ─────────────────────────────────────
-- Access is derived: if you own the contact, you own its knowledge.

create policy "Users can view knowledge for their contacts"
  on contact_knowledge for select
  using (
    exists (
      select 1 from contacts
      where contacts.id = contact_knowledge.contact_id
      and contacts.user_id = auth.uid()
    )
  );

create policy "Users can insert knowledge for their contacts"
  on contact_knowledge for insert
  with check (
    exists (
      select 1 from contacts
      where contacts.id = contact_knowledge.contact_id
      and contacts.user_id = auth.uid()
    )
  );

create policy "Users can update knowledge for their contacts"
  on contact_knowledge for update
  using (
    exists (
      select 1 from contacts
      where contacts.id = contact_knowledge.contact_id
      and contacts.user_id = auth.uid()
    )
  );

create policy "Users can delete knowledge for their contacts"
  on contact_knowledge for delete
  using (
    exists (
      select 1 from contacts
      where contacts.id = contact_knowledge.contact_id
      and contacts.user_id = auth.uid()
    )
  );


-- ── chat_messages ─────────────────────────────────────────

create policy "Users can view messages for their contacts"
  on chat_messages for select
  using (
    exists (
      select 1 from contacts
      where contacts.id = chat_messages.contact_id
      and contacts.user_id = auth.uid()
    )
  );

create policy "Users can insert messages for their contacts"
  on chat_messages for insert
  with check (
    exists (
      select 1 from contacts
      where contacts.id = chat_messages.contact_id
      and contacts.user_id = auth.uid()
    )
  );

create policy "Users can delete messages for their contacts"
  on chat_messages for delete
  using (
    exists (
      select 1 from contacts
      where contacts.id = chat_messages.contact_id
      and contacts.user_id = auth.uid()
    )
  );


-- ── reply_history ─────────────────────────────────────────

create policy "Users can view their reply history"
  on reply_history for select
  using (
    exists (
      select 1 from contacts
      where contacts.id = reply_history.contact_id
      and contacts.user_id = auth.uid()
    )
  );

create policy "Users can insert reply history for their contacts"
  on reply_history for insert
  with check (
    exists (
      select 1 from contacts
      where contacts.id = reply_history.contact_id
      and contacts.user_id = auth.uid()
    )
  );


-- ── contact_chat_analysis ─────────────────────────────────

create policy "Users can view chat analysis for their contacts"
  on contact_chat_analysis for select
  using (
    exists (
      select 1 from contacts
      where contacts.id = contact_chat_analysis.contact_id
      and contacts.user_id = auth.uid()
    )
  );

create policy "Users can insert chat analysis for their contacts"
  on contact_chat_analysis for insert
  with check (
    exists (
      select 1 from contacts
      where contacts.id = contact_chat_analysis.contact_id
      and contacts.user_id = auth.uid()
    )
  );

create policy "Users can update chat analysis for their contacts"
  on contact_chat_analysis for update
  using (
    exists (
      select 1 from contacts
      where contacts.id = contact_chat_analysis.contact_id
      and contacts.user_id = auth.uid()
    )
  );

create policy "Users can delete chat analysis for their contacts"
  on contact_chat_analysis for delete
  using (
    exists (
      select 1 from contacts
      where contacts.id = contact_chat_analysis.contact_id
      and contacts.user_id = auth.uid()
    )
  );


-- ============================================================
-- HELPER FUNCTIONS
-- ============================================================

-- Returns the timestamp of the most recent message for a contact.
-- Used by the app to filter incremental imports.

create or replace function get_last_message_timestamp(p_contact_id uuid)
returns timestamptz
language sql
stable
as $$
  select max(timestamp)
  from chat_messages
  where contact_id = p_contact_id;
$$;

comment on function get_last_message_timestamp is
  'Returns the latest message timestamp for a contact. Used to determine where to start incremental imports.';


-- ============================================================
-- VERIFICATION QUERY
-- Run this after the schema to confirm all tables were created.
-- ============================================================

select
  table_name,
  (select count(*) from information_schema.columns
   where columns.table_name = tables.table_name
   and columns.table_schema = 'public') as column_count
from information_schema.tables as tables
where table_schema = 'public'
and table_type = 'BASE TABLE'
order by table_name;

-- Expected output:
-- chat_messages           | 6
-- contact_chat_analysis   | 3
-- contact_knowledge       | 13
-- contacts                | 7
-- reply_history           | 7
