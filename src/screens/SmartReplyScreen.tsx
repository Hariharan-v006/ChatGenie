import { useCallback, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ReplyCard } from '../components/ReplyCard';
import type { RootStackParamList, SmartReplyScreenProps } from '../navigation/types';
import type { ContactKnowledge, ParsedMessage, ReplyOption } from '../types';
import { generateReplies } from '../utils/gemini';
import { resolveAppUserDisplayName } from '../utils/inferChatParticipant';
import { getContact, getKnowledge, getRecentMessages } from '../utils/supabase';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SmartReplyScreen({ route }: SmartReplyScreenProps) {
  const navigation = useNavigation<Nav>();
  const { contactId } = route.params;

  const [contactName, setContactName] = useState('');
  const [appUserName, setAppUserName] = useState('You');
  const [profile, setProfile] = useState<ContactKnowledge | null>(null);
  const [recent, setRecent] = useState<ParsedMessage[]>([]);
  const [incoming, setIncoming] = useState('');
  const [replies, setReplies] = useState<ReplyOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const [c, k, msgs] = await Promise.all([
        getContact(contactId),
        getKnowledge(contactId),
        getRecentMessages(contactId, 20),
      ]);
      setContactName(c?.name ?? '');
      setAppUserName(resolveAppUserDisplayName(c?.your_name_in_chat, 'You'));
      setProfile(k);
      setRecent(msgs);
      setReplies([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [contactId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onGenerate = async () => {
    setError(null);
    if (!incoming.trim()) {
      setError('Paste their message first.');
      return;
    }
    if (!profile) {
      setError('No knowledge found for this contact. Please import their chat first.');
      return;
    }
    setGenerating(true);
    try {
      const next = await generateReplies(
        incoming.trim(),
        contactName,
        profile,
        recent,
        appUserName
      );
      setReplies(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#6366f1" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.inner}>
      <Text style={styles.title}>{contactName || 'Chat'}</Text>
      <Pressable style={styles.linkRow} onPress={() => navigation.navigate('Analysis', { contactId })}>
        <Text style={styles.linkText}>View chat insights →</Text>
      </Pressable>

      <Text style={styles.label}>Their message</Text>
      <TextInput
        style={styles.input}
        placeholder="Paste their message here..."
        placeholderTextColor="#a1a1aa"
        multiline
        value={incoming}
        onChangeText={setIncoming}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        style={[styles.btn, generating && styles.btnDisabled]}
        onPress={onGenerate}
        disabled={generating}
      >
        {generating ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.btnText}>Generate Replies</Text>
        )}
      </Pressable>

      {replies.length > 0 ? (
        <View style={styles.replies}>
          {replies.map((r, i) => (
            <ReplyCard key={`${r.tone}-${i}`} option={r} />
          ))}
        </View>
      ) : null}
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
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fafafa',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#18181b',
    marginBottom: 8,
  },
  linkRow: {
    marginBottom: 16,
  },
  linkText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#6366f1',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#52525b',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    minHeight: 120,
    textAlignVertical: 'top',
    color: '#18181b',
    marginBottom: 12,
  },
  error: {
    color: '#dc2626',
    marginBottom: 12,
    fontSize: 14,
  },
  btn: {
    backgroundColor: '#6366f1',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 20,
  },
  btnDisabled: {
    opacity: 0.75,
  },
  btnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  replies: {
    marginTop: 4,
  },
});
