-- Optional: how the app user appears in the export (for Gemini prompts).

alter table contacts add column if not exists your_name_in_chat text;

comment on column contacts.your_name_in_chat is
  'App user display name as it appears in the chat export; used with contacts.name for AI context.';
