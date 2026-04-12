import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Contact } from '../types';

type Props = {
  contact: Contact;
  onPress: () => void;
  onLivePress: () => void;
  onReimportPress: () => void;
  onAnalysisPress: () => void;
};

function formatLastUpdated(iso: string | null | undefined): string {
  if (!iso) return 'Never imported';
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const days = Math.floor(diffMs / 86400000);
  if (days < 0) return 'Just now';
  if (days === 0) return 'Today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}

export function ContactCard({ contact, onPress, onLivePress, onReimportPress, onAnalysisPress }: Props) {
  const platformLabel = contact.platform === 'whatsapp' ? 'WA' : 'TG';
  const lastRef = contact.last_import_at ?? contact.created_at;

  return (
    <View style={styles.row}>
      <Pressable style={styles.card} onPress={onPress}>
        <View style={styles.header}>
          <Text style={styles.name}>{contact.name}</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{platformLabel}</Text>
          </View>
        </View>
        <Text style={styles.meta}>Last updated: {formatLastUpdated(lastRef)}</Text>
      </Pressable>
      <View style={styles.actions}>
        <Pressable style={styles.iconBtn} onPress={onReimportPress} accessibilityLabel="Re-import chat">
          <Text style={styles.iconBtnText}>↻</Text>
        </Pressable>
        <Pressable style={styles.iconBtn} onPress={onLivePress} accessibilityLabel="Live mode">
          <Text style={styles.iconBtnText}>⚡</Text>
        </Pressable>
        <Pressable style={styles.iconBtn} onPress={onAnalysisPress} accessibilityLabel="Chat insights">
          <Text style={styles.iconBtnText}>📊</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginBottom: 12,
    gap: 8,
  },
  card: {
    flex: 1,
    backgroundColor: '#f4f4f5',
    borderRadius: 12,
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  name: {
    fontSize: 17,
    fontWeight: '600',
    color: '#18181b',
    flex: 1,
  },
  badge: {
    backgroundColor: '#27272a',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {
    color: '#fafafa',
    fontSize: 12,
    fontWeight: '600',
  },
  meta: {
    fontSize: 13,
    color: '#71717a',
  },
  actions: {
    justifyContent: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#e4e4e7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnText: {
    fontSize: 20,
  },
});
