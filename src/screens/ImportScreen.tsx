import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import type { ImportScreenProps } from '../navigation/types';
import type { Contact, Platform } from '../types';
import {
  buildKnowledgeProfile,
  mergeKnowledgeProfile,
} from '../utils/gemini';
import { runFullChatAnalysis } from '../utils/chatAnalysis';
import {
  filterNewMessages,
  parseChat,
} from '../utils/chatParser';
import { getErrorMessage } from '../utils/errorMessage';
import {
  inferAppUserNameFromExport,
  resolveAppUserDisplayName,
} from '../utils/inferChatParticipant';
import supabase, {
  createContact,
  getContact,
  getKnowledge,
  getLastImportTimestamp,
  getMessagesForAnalysis,
  saveChatAnalysis,
  saveKnowledge,
  saveMessages,
  updateContactYourNameInChat,
  updateContactLastImport,
} from '../utils/supabase';

function makeImportBatch(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function ImportScreen({ navigation, route }: ImportScreenProps) {
  const existingContactId = route.params?.contactId;

  const [name, setName] = useState('');
  const [yourName, setYourName] = useState('');
  const [platform, setPlatform] = useState<Platform>('whatsapp');
  const [fileLabel, setFileLabel] = useState<string | null>(null);
  const [fileUri, setFileUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingContact, setExistingContact] = useState<Contact | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!existingContactId) return;
      try {
        const c = await getContact(existingContactId);
        if (!cancelled && c) {
          setExistingContact(c);
          setName(c.name);
          setPlatform(c.platform);
          setYourName(resolveAppUserDisplayName(c.your_name_in_chat, ''));
        }
      } catch {
        if (!cancelled) setError('Could not load contact.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [existingContactId]);

  const pickFile = async () => {
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setFileUri(asset.uri);
    setFileLabel(asset.name ?? 'Selected file');
  };

  const runImport = async () => {
    setError(null);
    if (!fileUri) {
      setError('Pick a chat export file first.');
      return;
    }
    if (!existingContactId && !name.trim()) {
      setError('Enter the name of the person you’re texting (as it appears in the export).');
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setError('You are not signed in.');
      return;
    }

    setBusy(true);
    try {
      const content = await FileSystem.readAsStringAsync(fileUri, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      const plat = existingContact?.platform ?? platform;
      const contactName = existingContact?.name ?? name.trim();

      let parsed = parseChat(content, plat);
      if (parsed.length === 0) {
        throw new Error('No messages found. Check the file format and platform.');
      }

      const fullForInfer = existingContactId ? parseChat(content, plat) : parsed;
      const inferredYou = inferAppUserNameFromExport(fullForInfer, contactName).trim();
      const appUserLabel = resolveAppUserDisplayName((yourName || inferredYou) || null, 'You');

      let contactId: string;

      if (existingContactId) {
        contactId = existingContactId;
        const lastTs = await getLastImportTimestamp(contactId);
        const fresh = filterNewMessages(parsed, lastTs);
        if (fresh.length === 0) {
          Alert.alert(
            'No new messages',
            'There are no messages newer than your last import for this contact.'
          );
          return;
        }
        parsed = fresh;
      } else {
        const created = await createContact(userId, contactName, platform);
        contactId = created.id;
      }

      // Best-effort: store the app user's sender label so future prompts don't swap participants.
      try {
        await updateContactYourNameInChat(contactId, yourName || inferredYou || null);
      } catch {
        // ignore
      }

      const existingKnowledge = await getKnowledge(contactId);
      const importBatch = makeImportBatch();

      let profilePayload: Awaited<ReturnType<typeof buildKnowledgeProfile>>;

      if (existingKnowledge) {
        profilePayload = await mergeKnowledgeProfile(
          existingKnowledge,
          parsed,
          contactName,
          appUserLabel
        );
      } else if (existingContactId) {
        const fullParsed = parseChat(content, plat);
        profilePayload = await buildKnowledgeProfile(fullParsed, contactName, appUserLabel);
      } else {
        profilePayload = await buildKnowledgeProfile(parsed, contactName, appUserLabel);
      }

      await saveKnowledge(contactId, profilePayload);
      await saveMessages(contactId, parsed, importBatch);
      await updateContactLastImport(contactId);

      let insightsOk = false;
      try {
        const allMessages = await getMessagesForAnalysis(contactId);
        const analysis = await runFullChatAnalysis(allMessages, contactName, appUserLabel);
        await saveChatAnalysis(contactId, analysis);
        insightsOk = true;
      } catch (aErr) {
        Alert.alert(
          'Insights',
          getErrorMessage(
            aErr,
            'Could not build chat insights. You can open Chat insights later from the contact row.'
          )
        );
      }

      if (insightsOk) {
        navigation.navigate('Analysis', { contactId });
      } else {
        navigation.navigate('Home');
      }
    } catch (e) {
      setError(getErrorMessage(e, 'Import failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.inner}>
      <Text style={styles.title}>Import chat</Text>
      <Text style={styles.hint}>
        Export a chat from WhatsApp (.txt) or Telegram (JSON), then pick it below. Use the other
        person’s name exactly as it appears in that export — analysis and AI use it to find their
        messages.
      </Text>

      <Text style={styles.label}>Your name in the chat export</Text>
      <TextInput
        style={styles.input}
        placeholder="How you appear in the chat file, e.g. Hari"
        placeholderTextColor="#a1a1aa"
        value={yourName}
        onChangeText={setYourName}
        autoCapitalize="words"
      />
      <Text style={[styles.subLabel, styles.subLabelBelowField]}>
        This helps the insights model avoid mixing up you and the other person.
      </Text>

      {existingContactId ? (
        <View style={styles.readonly}>
          <Text style={styles.label}>Contact</Text>
          <Text style={styles.readonlyText}>{name || '…'}</Text>
          <Text style={styles.subLabel}>
            Re-importing updates your profile with only new messages.
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.label}>Person you’re texting</Text>
          <TextInput
            style={styles.input}
            placeholder="Their name as in the chat file, e.g. Ashika"
            placeholderTextColor="#a1a1aa"
            value={name}
            onChangeText={setName}
          />
          <Text style={[styles.subLabel, styles.subLabelBelowField]}>
            Must match the sender label in the export so insights target the right person.
          </Text>
        </>
      )}

      <Text style={styles.label}>Platform</Text>
      <View style={styles.toggleRow}>
        <Pressable
          style={[styles.toggle, platform === 'whatsapp' && styles.toggleOn]}
          onPress={() => !existingContactId && setPlatform('whatsapp')}
          disabled={!!existingContactId}
        >
          <Text style={[styles.toggleText, platform === 'whatsapp' && styles.toggleTextOn]}>
            WhatsApp
          </Text>
        </Pressable>
        <Pressable
          style={[styles.toggle, platform === 'telegram' && styles.toggleOn]}
          onPress={() => !existingContactId && setPlatform('telegram')}
          disabled={!!existingContactId}
        >
          <Text style={[styles.toggleText, platform === 'telegram' && styles.toggleTextOn]}>
            Telegram
          </Text>
        </Pressable>
      </View>

      <Pressable style={styles.pickBtn} onPress={pickFile}>
        <Text style={styles.pickBtnText}>{fileLabel ?? 'Pick chat file'}</Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable style={styles.primaryBtn} onPress={runImport} disabled={busy}>
        <Text style={styles.primaryBtnText}>Import & Analyse</Text>
      </Pressable>

      <Modal visible={busy} transparent animationType="fade">
        <View style={styles.overlay}>
          <View style={styles.overlayCard}>
            <ActivityIndicator size="large" color="#6366f1" />
            <Text style={styles.overlayText}>Analysing conversation & insights…</Text>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fafafa',
  },
  inner: {
    padding: 20,
    paddingBottom: 40,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#18181b',
    marginBottom: 8,
  },
  hint: {
    fontSize: 14,
    color: '#71717a',
    marginBottom: 20,
    lineHeight: 20,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#52525b',
    marginBottom: 6,
  },
  subLabel: {
    fontSize: 12,
    color: '#71717a',
    marginTop: 6,
  },
  subLabelBelowField: {
    marginBottom: 16,
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 16,
    color: '#18181b',
  },
  readonly: {
    marginBottom: 16,
  },
  readonlyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#18181b',
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  toggle: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#e4e4e7',
    alignItems: 'center',
  },
  toggleOn: {
    backgroundColor: '#6366f1',
  },
  toggleText: {
    fontWeight: '600',
    color: '#52525b',
  },
  toggleTextOn: {
    color: '#fff',
  },
  pickBtn: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d4d4d8',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 12,
  },
  pickBtnText: {
    fontSize: 16,
    color: '#3f3f46',
    fontWeight: '600',
  },
  error: {
    color: '#dc2626',
    marginBottom: 12,
    fontSize: 14,
  },
  primaryBtn: {
    backgroundColor: '#27272a',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: {
    color: '#fafafa',
    fontSize: 16,
    fontWeight: '700',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  overlayCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 28,
    alignItems: 'center',
    minWidth: 240,
  },
  overlayText: {
    marginTop: 14,
    fontSize: 16,
    fontWeight: '600',
    color: '#18181b',
  },
});
