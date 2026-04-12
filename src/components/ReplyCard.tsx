import * as Clipboard from 'expo-clipboard';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReplyOption } from '../types';

type Props = {
  option: ReplyOption;
};

export function ReplyCard({ option }: Props) {
  const onCopy = async () => {
    await Clipboard.setStringAsync(option.message);
    Alert.alert('Copied', 'Reply copied to clipboard.');
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.tone}>{option.tone}</Text>
        <Pressable style={styles.copyBtn} onPress={onCopy}>
          <Text style={styles.copyLabel}>Copy</Text>
        </Pressable>
      </View>
      <Text style={styles.message}>{option.message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fafafa',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e4e4e7',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  tone: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: '#6366f1',
    letterSpacing: 0.5,
  },
  copyBtn: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: '#27272a',
    borderRadius: 8,
  },
  copyLabel: {
    color: '#fafafa',
    fontSize: 13,
    fontWeight: '600',
  },
  message: {
    fontSize: 16,
    lineHeight: 22,
    color: '#18181b',
  },
});
