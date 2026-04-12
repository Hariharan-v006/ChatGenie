-- Run once in Supabase SQL Editor if your project was created before relationship columns existed.

alter table contact_knowledge
  add column if not exists relationship_type text;

alter table contact_knowledge
  add column if not exists emotional_closeness text;

alter table contact_knowledge
  add column if not exists romantic_tension text;
