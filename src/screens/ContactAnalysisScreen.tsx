import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { HistogramChart } from '../components/HistogramChart';
import type { ContactAnalysisScreenProps } from '../navigation/types';
import type { ChatAnalysisPayload, LatestMessageTone } from '../types';
import { getChatAnalysis, getContact } from '../utils/supabase';

function toneColor(tone: string): string {
  const t = tone.toLowerCase();
  if (t === 'positive') return '#15803d';
  if (t === 'negative') return '#b91c1c';
  if (t === 'important') return '#b45309';
  return '#52525b';
}

export function ContactAnalysisScreen({ route }: ContactAnalysisScreenProps) {
  const { contactId } = route.params;
  const [name, setName] = useState('');
  const [analysis, setAnalysis] = useState<ChatAnalysisPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const c = await getContact(contactId);
      setName(c?.name ?? '');
      try {
        const a = await getChatAnalysis(contactId);
        setAnalysis(a);
      } catch (ae) {
        setAnalysis(null);
        setError(ae instanceof Error ? ae.message : 'Failed to load chat analysis');
      }
    } catch (e) {
      setName('');
      setAnalysis(null);
      setError(e instanceof Error ? e.message : 'Failed to load contact');
    } finally {
      setLoading(false);
    }
  }, [contactId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const hourLabels = useMemo(() => Array.from({ length: 24 }, (_, i) => String(i)), []);
  const daily = useMemo(() => analysis?.daily_message_counts ?? [], [analysis]);
  const dailyLabels = useMemo(() => daily.map((d) => d.date.slice(5)), [daily]);
  const dailyValues = useMemo(() => daily.map((d) => d.count), [daily]);

  const hourValues = useMemo(() => {
    const h = analysis?.hourly_activity ?? [];
    if (h.length === 24) return [...h];
    const out = new Array(24).fill(0);
    for (let i = 0; i < Math.min(24, h.length); i++) out[i] = h[i] ?? 0;
    return out;
  }, [analysis]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#6366f1" />
      </View>
    );
  }

  if (!analysis) {
    return (
      <ScrollView contentContainerStyle={styles.inner}>
        <Text style={styles.heading}>{name || 'Chat insights'}</Text>
        <Text style={styles.empty}>
          {error ??
            'No analysis yet. Import a chat for this contact — insights are built automatically after each import.'}
        </Text>
      </ScrollView>
    );
  }

  const tone = analysis.latest_message_tone as LatestMessageTone | string;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.inner}>
      <Text style={styles.heading}>{name || 'Chat insights'}</Text>
      <Text style={styles.meta}>
        Based on {analysis.total_messages_analyzed.toLocaleString()} messages ·{' '}
        {new Date(analysis.analyzed_at).toLocaleString()}
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Sentiment</Text>
        <Text style={styles.body}>{analysis.sentiment_summary}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Relationship</Text>
        <Text style={styles.body}>{analysis.relationship_summary}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Latest message from them</Text>
        <View style={[styles.tonePill, { borderColor: toneColor(tone) }]}>
          <Text style={[styles.toneText, { color: toneColor(tone) }]}>{String(tone)}</Text>
        </View>
        {analysis.latest_message_preview ? (
          <Text style={styles.preview}>{`"${analysis.latest_message_preview}"`}</Text>
        ) : null}
        {analysis.latest_message_reason ? (
          <Text style={styles.reason}>{analysis.latest_message_reason}</Text>
        ) : null}
      </View>

      <HistogramChart
        title="Peak active hours (messages per hour, local time)"
        labels={hourLabels}
        values={hourValues}
      />

      <HistogramChart
        title="Messages per day"
        labels={dailyLabels}
        values={dailyValues}
        horizontalScroll={daily.length > 14}
        barMinWidth={32}
      />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Frequent keywords</Text>
        {analysis.frequent_keywords.length === 0 ? (
          <Text style={styles.muted}>No keywords extracted.</Text>
        ) : (
          <View style={styles.tagWrap}>
            {analysis.frequent_keywords.slice(0, 24).map((k) => (
              <View key={k.word} style={styles.tag}>
                <Text style={styles.tagText}>
                  {k.word} · {k.count}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Most used emojis</Text>
        {analysis.top_emojis.length === 0 ? (
          <Text style={styles.muted}>No emojis detected in their messages.</Text>
        ) : (
          <View style={styles.emojiRow}>
            {analysis.top_emojis.slice(0, 16).map((e) => (
              <Text key={e.emoji + e.count} style={styles.emojiItem}>
                {e.emoji} {e.count}
              </Text>
            ))}
          </View>
        )}
      </View>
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
  heading: {
    fontSize: 22,
    fontWeight: '800',
    color: '#18181b',
    marginBottom: 6,
  },
  meta: {
    fontSize: 13,
    color: '#71717a',
    marginBottom: 16,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#e4e4e7',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#27272a',
    marginBottom: 8,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: '#3f3f46',
  },
  tonePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    marginBottom: 8,
  },
  toneText: {
    fontSize: 13,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  preview: {
    fontSize: 14,
    color: '#52525b',
    fontStyle: 'italic',
    marginBottom: 6,
  },
  reason: {
    fontSize: 14,
    color: '#52525b',
    lineHeight: 20,
  },
  tagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tag: {
    backgroundColor: '#f4f4f5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  tagText: {
    fontSize: 13,
    color: '#3f3f46',
  },
  emojiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  emojiItem: {
    fontSize: 18,
    color: '#18181b',
  },
  muted: {
    fontSize: 14,
    color: '#a1a1aa',
  },
  empty: {
    fontSize: 15,
    color: '#71717a',
    lineHeight: 22,
  },
});
