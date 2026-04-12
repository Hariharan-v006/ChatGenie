# ChatGenie — Complete Build Guide

> A React Native (Expo) AI chat assistant that helps you text your crush or partner.
> Built with: Expo · Supabase · Gemini 1.5 Pro API

---

## Table of Contents

1. [Project Setup](#1-project-setup)
2. [Environment Variables & API Keys](#2-environment-variables--api-keys)
3. [Folder Structure](#3-folder-structure)
4. [Cursor AI Rules](#4-cursor-ai-rules)
5. [Supabase Setup](#5-supabase-setup)
6. [TypeScript Types](#6-typescript-types)
7. [Supabase Client](#7-supabase-client)
8. [Chat Parser Utility](#8-chat-parser-utility)
9. [Gemini Utility — The Brain](#9-gemini-utility--the-brain)
10. [How Gemini Knows About the Person](#10-how-gemini-knows-about-the-person)
11. [Screen-by-Screen Cursor Prompts](#11-screen-by-screen-cursor-prompts)
12. [Live Screen Mode](#12-live-screen-mode)
13. [Build Order](#13-build-order)
14. [Common Errors & Fixes](#14-common-errors--fixes)

---

## 1. Project Setup

Run these commands in your terminal to bootstrap the project:

```bash
npx create-expo-app ChatGenie --template blank-typescript
cd ChatGenie

# Navigation
npx expo install @react-navigation/native @react-navigation/native-stack
npx expo install react-native-screens react-native-safe-area-context

# Supabase
npm install @supabase/supabase-js
npx expo install expo-secure-store

# Gemini AI
npm install @google/generative-ai

# File picking & clipboard
npx expo install expo-document-picker expo-file-system expo-clipboard

# UI utilities
npx expo install expo-constants
```

---

## 2. Environment Variables & API Keys

### Where to put your Gemini API key

**Step 1** — Get your key from: https://aistudio.google.com/app/apikey

**Step 2** — Create a file called `.env` in your project root (same level as `package.json`):

```
EXPO_PUBLIC_GEMINI_API_KEY=your_gemini_key_here
EXPO_PUBLIC_SUPABASE_URL=your_supabase_project_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

**Step 3** — Add `.env` to your `.gitignore` so you never commit it:

```
# .gitignore
.env
.env.local
```

**Step 4** — Access the keys in your code like this:

```typescript
const GEMINI_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY!;
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;
```

> Note: In Expo, any env variable prefixed with `EXPO_PUBLIC_` is safe to use in client-side code.
> Never put secret keys without this prefix — they won't be available at runtime anyway.

### Where to find Supabase keys

1. Go to https://supabase.com → your project
2. Click **Settings** (gear icon) → **API**
3. Copy **Project URL** → `EXPO_PUBLIC_SUPABASE_URL`
4. Copy **anon / public key** → `EXPO_PUBLIC_SUPABASE_ANON_KEY`

---

## 3. Folder Structure

Create this exact structure before starting with Cursor:

```
ChatGenie/
├── .env                          ← your API keys (never commit this)
├── .cursorrules                  ← Cursor AI instructions (see section 4)
├── .gitignore
├── app.json
├── App.tsx
├── src/
│   ├── types/
│   │   └── index.ts              ← all TypeScript interfaces
│   ├── utils/
│   │   ├── supabase.ts           ← Supabase client + DB helpers
│   │   ├── gemini.ts             ← all Gemini API calls
│   │   └── chatParser.ts         ← WhatsApp + Telegram parsers
│   ├── screens/
│   │   ├── HomeScreen.tsx        ← contact list
│   │   ├── ImportScreen.tsx      ← file import + knowledge build
│   │   ├── SmartReplyScreen.tsx  ← paste message → get replies
│   │   └── LiveModeScreen.tsx    ← real-time screen OCR mode
│   └── components/
│       ├── ContactCard.tsx
│       ├── ReplyCard.tsx
│       └── FloatingOverlay.tsx   ← live mode suggestion chip
└── supabase/
    └── schema.sql                ← run this in Supabase SQL editor
```

---

## 4. Cursor AI Rules

Create a file called `.cursorrules` in your project root with this content:

```
You are building ChatGenie, a React Native (Expo) app in TypeScript.

PROJECT CONTEXT:
- This app helps users craft smart replies to their crush/partner
- It uses Gemini 1.5 Pro to analyze chat exports and generate replies
- Supabase stores contact knowledge profiles persistently

CODING RULES:
- Always use TypeScript with strict types from src/types/index.ts
- Use async/await, never .then() chains
- All Supabase calls go in src/utils/supabase.ts as named helper functions
- All Gemini API calls go in src/utils/gemini.ts
- Always handle loading states (isLoading boolean) and error states (error string | null) in every screen
- Gemini always returns JSON — always strip ```json code fences before JSON.parse()
- Never hardcode API keys — always use process.env.EXPO_PUBLIC_*
- Contact knowledge must be fetched fresh from Supabase before every Gemini call
- Use React Navigation (native-stack) for all screen transitions
- Keep components small — screens handle data fetching, components handle display only

FILE CREATION RULES:
- When I say "create X screen", create the full file with imports, types, and working logic
- When I say "create X utility", export clean named async functions with proper TypeScript return types
- Always add a TODO comment where I need to fill in navigation or missing data

GEMINI PROMPT RULES:
- Always end Gemini prompts with "Return ONLY valid JSON. No markdown, no explanation."
- Always wrap Gemini calls in try/catch
- Always call cleanGeminiJSON() before JSON.parse() on any Gemini response
```

---

## 5. Supabase Setup

### Step 1 — Create your project

Go to https://supabase.com → New Project → fill in name and password.

### Step 2 — Run the schema

Open your project → go to **SQL Editor** → paste the contents of `supabase/schema.sql` (the other file provided) → click **Run**.

### Step 3 — Enable Row Level Security

The schema.sql file already includes RLS policies. After running it, verify in **Authentication → Policies** that policies exist for all 4 tables.

### Step 4 — Enable Email Auth

Go to **Authentication → Providers → Email** → make sure it is enabled. For development, also enable "Confirm email" to be off so you can test without verifying.

---

## 6. TypeScript Types

Create `src/types/index.ts`:

```typescript
export type Platform = 'whatsapp' | 'telegram';

export interface Contact {
  id: string;
  user_id: string;
  name: string;
  platform: Platform;
  created_at: string;
  last_import_at?: string;
}

export interface ContactKnowledge {
  id: string;
  contact_id: string;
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
  timestamp: string; // ISO string
}

export interface ReplyOption {
  tone: 'warm' | 'playful' | 'direct';
  message: string;
}
```

---

## 7. Supabase Client

Create `src/utils/supabase.ts`:

```typescript
import { createClient } from '@supabase/supabase-js';
import { Contact, ContactKnowledge, ParsedMessage } from '../types';

const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!
);

export default supabase;

// ── Contacts ──────────────────────────────────────────────

export const getContacts = async (userId: string): Promise<Contact[]> => {
  const { data, error } = await supabase
    .from('contacts')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
};

export const createContact = async (
  userId: string,
  name: string,
  platform: string
): Promise<Contact> => {
  const { data, error } = await supabase
    .from('contacts')
    .insert({ user_id: userId, name, platform })
    .select()
    .single();
  if (error) throw error;
  return data;
};

// ── Knowledge ─────────────────────────────────────────────

export const getKnowledge = async (
  contactId: string
): Promise<ContactKnowledge | null> => {
  const { data, error } = await supabase
    .from('contact_knowledge')
    .select('*')
    .eq('contact_id', contactId)
    .single();
  if (error && error.code !== 'PGRST116') throw error; // PGRST116 = not found
  return data ?? null;
};

export const saveKnowledge = async (
  contactId: string,
  profile: Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'>
): Promise<void> => {
  const { error } = await supabase
    .from('contact_knowledge')
    .upsert({ contact_id: contactId, ...profile, last_updated: new Date().toISOString() },
             { onConflict: 'contact_id' });
  if (error) throw error;
};

// ── Messages ──────────────────────────────────────────────

export const saveMessages = async (
  contactId: string,
  messages: ParsedMessage[],
  importBatch: string
): Promise<void> => {
  const rows = messages.map(m => ({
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
  return (data ?? []).reverse();
};

export const getLastImportTimestamp = async (
  contactId: string
): Promise<string | null> => {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('timestamp')
    .eq('contact_id', contactId)
    .order('timestamp', { ascending: false })
    .limit(1)
    .single();
  if (error) return null;
  return data?.timestamp ?? null;
};
```

---

## 8. Chat Parser Utility

Create `src/utils/chatParser.ts`:

```typescript
import { ParsedMessage } from '../types';

// ── WhatsApp ───────────────────────────────────────────────
// Format: "12/01/2024, 10:32 am - John: Hey how are you"
// Also handles: "12/01/2024, 10:32 - John: Hey" (no am/pm)

export const parseWhatsApp = (fileContent: string): ParsedMessage[] => {
  const lines = fileContent.split('\n');
  const messages: ParsedMessage[] = [];

  // Matches both 12-hour and 24-hour formats
  const lineRegex = /^(\d{1,2}\/\d{1,2}\/\d{2,4}),\s(\d{1,2}:\d{2}(?:\s?[ap]m)?)\s-\s([^:]+):\s(.+)$/i;

  for (const line of lines) {
    const match = line.match(lineRegex);
    if (match) {
      const [, date, time, sender, message] = match;
      try {
        const timestamp = new Date(`${date} ${time}`).toISOString();
        messages.push({ sender: sender.trim(), message: message.trim(), timestamp });
      } catch {
        // skip lines with unparseable dates
      }
    }
  }

  return messages.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
};

// ── Telegram ───────────────────────────────────────────────
// Telegram exports a JSON file with a "messages" array

interface TelegramExport {
  messages: Array<{
    type: string;
    date: string;
    from: string;
    text: string | Array<{ text: string }>;
  }>;
}

export const parseTelegram = (fileContent: string): ParsedMessage[] => {
  const data: TelegramExport = JSON.parse(fileContent);
  const messages: ParsedMessage[] = [];

  for (const msg of data.messages) {
    if (msg.type !== 'message') continue;

    const text = typeof msg.text === 'string'
      ? msg.text
      : msg.text.map(t => (typeof t === 'string' ? t : t.text)).join('');

    if (!text.trim()) continue;

    messages.push({
      sender: msg.from,
      message: text.trim(),
      timestamp: new Date(msg.date).toISOString(),
    });
  }

  return messages.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
};

// ── Auto-detect format ─────────────────────────────────────

export const parseChat = (fileContent: string, platform: 'whatsapp' | 'telegram'): ParsedMessage[] => {
  return platform === 'whatsapp'
    ? parseWhatsApp(fileContent)
    : parseTelegram(fileContent);
};

// ── Filter to only new messages after a given timestamp ────

export const filterNewMessages = (
  messages: ParsedMessage[],
  afterTimestamp: string | null
): ParsedMessage[] => {
  if (!afterTimestamp) return messages;
  return messages.filter(m => m.timestamp > afterTimestamp);
};
```

---

## 9. Gemini Utility — The Brain

Create `src/utils/gemini.ts`:

```typescript
import { GoogleGenerativeAI } from '@google/generative-ai';
import { ContactKnowledge, ParsedMessage, ReplyOption } from '../types';

const genAI = new GoogleGenerativeAI(process.env.EXPO_PUBLIC_GEMINI_API_KEY!);

// ── Helper: strip markdown code fences ────────────────────

export const cleanGeminiJSON = (text: string): string => {
  return text
    .replace(/```json\n?/g, '')
    .replace(/```\n?/g, '')
    .trim();
};

// ── Helper: get model ──────────────────────────────────────

const getModel = () => genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });

// ─────────────────────────────────────────────────────────────────────────────
// FUNCTION 1: Build a knowledge profile from scratch (first import)
// ─────────────────────────────────────────────────────────────────────────────

export const buildKnowledgeProfile = async (
  messages: ParsedMessage[],
  contactName: string
): Promise<Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'>> => {
  const model = getModel();

  const chatText = messages
    .slice(-300) // use last 300 messages max to stay within token limits
    .map(m => `[${m.timestamp}] ${m.sender}: ${m.message}`)
    .join('\n');

  const prompt = `
You are analysing a private conversation to build a personality profile of the person named "${contactName}".

MESSAGES:
${chatText}

Analyse how ${contactName} communicates specifically. Look for:
- Their texting style (short/long, emojis, slang, punctuation habits)
- Their sense of humor
- What topics they bring up often
- How emotionally open they are
- How they interact with the other person specifically
- Any flirting patterns if present
- Their energy (high energy, chill, serious, anxious, etc.)
- Phrases or words they use repeatedly

Return ONLY valid JSON with this exact structure, no extra text:
{
  "communication_style": "describe in 1-2 sentences",
  "humor_level": "dry" or "playful" or "sarcastic" or "warm" or "none",
  "emotional_openness": "describe in 1 sentence",
  "interests": ["interest1", "interest2", "interest3"],
  "texting_habits": "describe their texting style in 1-2 sentences",
  "how_they_flirt": "describe or null if no signs",
  "topics_they_avoid": ["topic1", "topic2"],
  "energy_level": "describe in a few words",
  "notable_phrases": ["phrase1", "phrase2"],
  "relationship_dynamic": "describe how they relate to the user in 1-2 sentences"
}`;

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  return JSON.parse(cleanGeminiJSON(text));
};

// ─────────────────────────────────────────────────────────────────────────────
// FUNCTION 2: Merge existing profile with new messages (re-import)
// ─────────────────────────────────────────────────────────────────────────────

export const mergeKnowledgeProfile = async (
  existingProfile: ContactKnowledge,
  newMessages: ParsedMessage[],
  contactName: string
): Promise<Omit<ContactKnowledge, 'id' | 'contact_id' | 'last_updated'>> => {
  const model = getModel();

  const chatText = newMessages
    .slice(-200)
    .map(m => `[${m.timestamp}] ${m.sender}: ${m.message}`)
    .join('\n');

  const prompt = `
You previously built this personality profile for "${contactName}":
${JSON.stringify(existingProfile, null, 2)}

Here are NEWER messages from them (more recent conversations):
${chatText}

Update the profile using these rules:
- Keep older patterns unless new messages clearly show a change
- Add any new interests, phrases, or topics that appear
- If their tone has visibly shifted, update it
- The newer messages reflect the most current version of them

Return ONLY the updated JSON object with the same structure. No extra text.`;

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  return JSON.parse(cleanGeminiJSON(text));
};

// ─────────────────────────────────────────────────────────────────────────────
// FUNCTION 3: Generate smart reply options
// ─────────────────────────────────────────────────────────────────────────────

export const generateReplies = async (
  incomingMessage: string,
  contactName: string,
  profile: ContactKnowledge,
  recentHistory: ParsedMessage[]
): Promise<ReplyOption[]> => {
  const model = getModel();

  const historyText = recentHistory
    .slice(-10)
    .map(m => `${m.sender}: ${m.message}`)
    .join('\n');

  const prompt = `
You are ChatGenie — a smart assistant helping someone craft the perfect reply to ${contactName}.

WHAT YOU KNOW ABOUT ${contactName.toUpperCase()}:
- Communication style: ${profile.communication_style}
- Humor: ${profile.humor_level}
- Texting habits: ${profile.texting_habits}
- Interests: ${profile.interests.join(', ')}
- How they flirt: ${profile.how_they_flirt ?? 'not observed'}
- Their energy: ${profile.energy_level}
- Phrases they use: ${profile.notable_phrases.join(', ')}
- Relationship dynamic: ${profile.relationship_dynamic}
- Topics they avoid: ${profile.topics_they_avoid.join(', ')}

RECENT CONVERSATION (last few messages):
${historyText}

THE MESSAGE YOU NEED TO REPLY TO:
"${incomingMessage}"

Write 3 reply options that feel natural and match the dynamic between them.
Do not sound robotic or formal. Match the vibe of how they talk to each other.

Return ONLY a valid JSON array:
[
  { "tone": "warm", "message": "..." },
  { "tone": "playful", "message": "..." },
  { "tone": "direct", "message": "..." }
]`;

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  return JSON.parse(cleanGeminiJSON(text));
};

// ─────────────────────────────────────────────────────────────────────────────
// FUNCTION 4: Generate a single quick reply for live screen mode
// ─────────────────────────────────────────────────────────────────────────────

export const generateLiveReply = async (
  extractedMessage: string,
  contactName: string,
  profile: ContactKnowledge
): Promise<string> => {
  const model = getModel();

  const prompt = `
You are ChatGenie in live mode. Generate ONE short, natural reply for ${contactName}'s message.

ABOUT ${contactName}: ${profile.communication_style}. They are ${profile.energy_level} and their humor is ${profile.humor_level}.

THEIR MESSAGE: "${extractedMessage}"

Reply in the same energy. Keep it brief (1-2 sentences max).
Return ONLY the reply message text. No quotes, no JSON, no explanation.`;

  const result = await model.generateContent(prompt);
  return result.response.text().trim();
};
```

---

## 10. How Gemini Knows About the Person

This is the most important concept to understand. **Gemini has zero memory between API calls.** Every call starts fresh. So you must inject what it knows manually, every single time.

Here is the complete lifecycle:

### First import

```
Chat export file
       ↓
chatParser.ts parses it into ParsedMessage[]
       ↓
gemini.ts / buildKnowledgeProfile() sends messages to Gemini
       ↓
Gemini returns a JSON personality profile
       ↓
Supabase saves it in contact_knowledge table
```

### Every reply generation

```
User pastes incoming message
       ↓
App fetches ContactKnowledge from Supabase  ← this is how Gemini "remembers"
       ↓
App fetches last 10-20 messages from Supabase (recent history)
       ↓
Both are injected into the Gemini prompt string
       ↓
Gemini generates 3 reply options
```

The knowledge profile is essentially a compressed summary of everything Gemini learned from the chat history, stored in your database. When you need a reply, you load that profile and paste it into the prompt. Gemini reads it and reasons about it as if it knows the person.

### Re-import (incremental update)

```
User imports newer chat export for same contact
       ↓
App fetches existing ContactKnowledge from Supabase
App fetches timestamp of last saved message
chatParser filters only NEW messages after that timestamp
       ↓
gemini.ts / mergeKnowledgeProfile() sends old profile + new messages
       ↓
Gemini returns updated merged profile
       ↓
Supabase overwrites the contact_knowledge row
```

---

## 11. Screen-by-Screen Cursor Prompts

Copy and paste these exactly into Cursor. Do them in order.

---

### Prompt A — TypeScript types

> Create the file `src/types/index.ts` with these exported TypeScript interfaces: `Platform` (type alias for 'whatsapp' | 'telegram'), `Contact` (id, user_id, name, platform, created_at, optional last_import_at), `ContactKnowledge` (id, contact_id, communication_style, humor_level as union type, emotional_openness, interests as string array, texting_habits, how_they_flirt as string or null, topics_they_avoid as string array, energy_level, notable_phrases as string array, relationship_dynamic, last_updated), `ParsedMessage` (sender, message, timestamp), `ReplyOption` (tone as 'warm' | 'playful' | 'direct', message).

---

### Prompt B — Supabase utility

> Create `src/utils/supabase.ts`. Initialize a Supabase client using `process.env.EXPO_PUBLIC_SUPABASE_URL` and `process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY`. Export these async helper functions: `getContacts(userId)`, `createContact(userId, name, platform)`, `getKnowledge(contactId)` returning null if not found, `saveKnowledge(contactId, profile)` using upsert on contact_id conflict, `saveMessages(contactId, messages, importBatch)`, `getRecentMessages(contactId, limit=20)`, `getLastImportTimestamp(contactId)`. Import types from `../types`.

---

### Prompt C — Chat parser

> Create `src/utils/chatParser.ts` with three exports: `parseWhatsApp(fileContent: string): ParsedMessage[]` that parses lines matching the format "DD/MM/YYYY, HH:MM am/pm - Name: message" and returns sorted ParsedMessage array, `parseTelegram(fileContent: string): ParsedMessage[]` that parses Telegram's JSON export format, and `filterNewMessages(messages, afterTimestamp)` that filters to only messages after a given ISO timestamp. Use the types from `../types`.

---

### Prompt D — Gemini utility

> Create `src/utils/gemini.ts`. Install `@google/generative-ai`. Use `process.env.EXPO_PUBLIC_GEMINI_API_KEY` and model `gemini-1.5-pro`. Export: `cleanGeminiJSON(text)` that strips markdown fences, `buildKnowledgeProfile(messages, contactName)` that sends messages to Gemini and returns a ContactKnowledge-shaped object, `mergeKnowledgeProfile(existingProfile, newMessages, contactName)` that merges old and new, `generateReplies(incomingMessage, contactName, profile, recentHistory)` that returns ReplyOption[], `generateLiveReply(extractedMessage, contactName, profile)` that returns a single string. All prompts must end with "Return ONLY valid JSON." and all responses must be cleaned with cleanGeminiJSON before JSON.parse.

---

### Prompt E — Navigation

> Create the navigation setup in `App.tsx`. Use `@react-navigation/native-stack`. Create a stack with these screens: `Home` → `HomeScreen`, `Import` → `ImportScreen`, `SmartReply` → `SmartReplyScreen` (receives `contactId: string` as route param), `LiveMode` → `LiveModeScreen` (receives `contactId: string` as route param). Wrap in `NavigationContainer`. Add a simple Supabase auth check — if no session, show a basic login screen with email and password fields.

---

### Prompt F — Home screen

> Create `src/screens/HomeScreen.tsx`. On mount, get the current Supabase user session, then call `getContacts(userId)` and display them in a FlatList. Each item shows the contact name, a platform badge (WA or TG), and the last_import_at date formatted as "Last updated: X days ago". Tapping a contact navigates to SmartReplyScreen with the contact's id. Add a floating action button (FAB) in the bottom right that navigates to ImportScreen. Show a loading spinner while fetching. Show "No contacts yet — tap + to add one" when the list is empty.

---

### Prompt G — Import screen

> Create `src/screens/ImportScreen.tsx`. Show a form with: a text input for contact name, two toggle buttons for platform (WhatsApp / Telegram), and a "Pick chat file" button using `expo-document-picker`. When a file is picked, read it with `expo-file-system`. On "Import & Analyse" button press: parse the file with `parseChat`, check Supabase for existing knowledge using `getKnowledge`, if knowledge exists call `mergeKnowledgeProfile` otherwise call `buildKnowledgeProfile`, then save the result with `saveKnowledge`, then save the parsed messages with `saveMessages`. Show a loading overlay with the text "Analysing conversation..." during the Gemini call. On success navigate back to Home.

---

### Prompt H — Smart reply screen

> Create `src/screens/SmartReplyScreen.tsx`. Receive `contactId` from route params. On mount, fetch the contact name, the ContactKnowledge profile, and last 20 messages using the supabase utilities. Show the contact name as the screen title. Below that, show a multi-line TextInput with placeholder "Paste their message here...". Show a "Generate Replies" button. On press, call `generateReplies` from gemini.ts and show 3 reply cards. Each card shows the tone label (warm / playful / direct) and the message text, with a "Copy" button using `expo-clipboard`. Show a loading state on the button while generating. Handle errors with an inline error message.

---

### Prompt I — Live mode screen

> Create `src/screens/LiveModeScreen.tsx` with a placeholder UI for now. Show the contact name at the top. Show a big "Start Live Mode" button. Show a text saying "Live mode will use screen capture + OCR to detect messages and generate instant replies." Add a note saying "Android only in v1". Wire up the contactId param. We will implement the full OCR logic in a later sprint.

---

## 12. Live Screen Mode

This feature requires native modules and is best built last after everything else works.

### How it works

1. User starts screen share or the app captures the screen periodically (every 2-3 seconds)
2. OCR extracts text from the captured frame
3. App detects if a new message appeared (by comparing to the last extracted text)
4. If yes, calls `generateLiveReply` from Gemini
5. Shows the reply in a floating overlay the user can copy and paste

### Required libraries for live mode

```bash
npx expo install react-native-vision-camera
npm install react-native-mlkit-ocr
```

For screen capture on Android, you will need a native module. The easiest option at this stage is to let the user manually screenshot and paste — the Smart Reply screen already handles this. Full screen capture requires the `MediaProjection` Android API via a custom Expo module, which is an advanced topic for v2 of the app.

### Recommended v1 approach for live mode

Instead of actual screen capture, implement a "quick paste" mode:
- User switches to their chat app, copies the last message
- Switches back to ChatGenie
- App detects clipboard change automatically using `expo-clipboard`'s `addClipboardListener`
- Instantly generates a reply

This gives the user a near-live experience without requiring screen capture permissions.

```typescript
import * as Clipboard from 'expo-clipboard';

// In LiveModeScreen, add clipboard listening:
useEffect(() => {
  const subscription = Clipboard.addClipboardListener(async ({ contentTypes }) => {
    if (contentTypes.includes(Clipboard.ContentType.PLAIN_TEXT)) {
      const text = await Clipboard.getStringAsync();
      if (text && text !== lastClipboard) {
        setLastClipboard(text);
        setIncoming(text);
        // auto-generate reply
        const reply = await generateLiveReply(text, contactName, profile!);
        setSuggestion(reply);
      }
    }
  });
  return () => subscription.remove();
}, [lastClipboard, profile]);
```

---

## 13. Build Order

Follow this sequence. Do not skip ahead.

| Step | What to build | Cursor prompt |
|------|--------------|---------------|
| 1 | Types | Prompt A |
| 2 | Supabase utility | Prompt B |
| 3 | Chat parser | Prompt C |
| 4 | Gemini utility | Prompt D |
| 5 | Navigation + auth | Prompt E |
| 6 | Home screen | Prompt F |
| 7 | Import screen | Prompt G |
| 8 | Smart reply screen | Prompt H |
| 9 | Live mode placeholder | Prompt I |
| 10 | Test end-to-end with a real WhatsApp export | — |
| 11 | Implement clipboard-based live mode | Section 12 |
| 12 | Polish UI | — |

---

## 14. Common Errors & Fixes

### "JSON.parse unexpected token"

Gemini sometimes wraps its response in markdown code fences like \`\`\`json. Fix:

```typescript
const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
const parsed = JSON.parse(clean);
```

Always use the `cleanGeminiJSON()` helper from `gemini.ts`.

---

### "Cannot read property of null" on knowledge profile

The profile fetch returned null because the contact has no knowledge yet. Fix: always check if profile exists before calling generateReplies.

```typescript
if (!profile) {
  setError('No knowledge found for this contact. Please import their chat first.');
  return;
}
```

---

### "Row Level Security policy violation" on Supabase insert

This means the user is not authenticated when trying to write. Fix: make sure you call `supabase.auth.getSession()` before any DB operation and confirm a session exists.

---

### Re-import is not merging, it's overwriting

Make sure your import screen checks for existing knowledge first:

```typescript
const existing = await getKnowledge(contactId);
const newProfile = existing
  ? await mergeKnowledgeProfile(existing, newMessages, contactName)
  : await buildKnowledgeProfile(allMessages, contactName);
await saveKnowledge(contactId, newProfile);
```

---

### Gemini returning incomplete JSON

This usually means the chat export was too large and hit the token limit. Fix: limit the messages you send to Gemini.

```typescript
const messages = allMessages.slice(-300); // last 300 messages only
```

---

### "EXPO_PUBLIC_ env variable is undefined"

Make sure you restarted the Expo dev server after adding the `.env` file. Environment variables are read at startup, not hot-reloaded.

```bash
# Stop the server and restart
npx expo start --clear
```

---

*End of guide — build in order, use Cursor prompts as written, and you will have a working ChatGenie v1.*
