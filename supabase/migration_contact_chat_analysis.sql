-- Run in Supabase SQL Editor if your project predates contact_chat_analysis.

create table if not exists contact_chat_analysis (
  contact_id   uuid primary key references contacts(id) on delete cascade,
  payload      jsonb not null,
  updated_at   timestamptz not null default now()
);

create index if not exists contact_chat_analysis_updated_idx on contact_chat_analysis(updated_at desc);

alter table contact_chat_analysis enable row level security;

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
