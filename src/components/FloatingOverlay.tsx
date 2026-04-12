import { Pressable, StyleSheet, Text, View } from 'react-native';

type Props = {
  suggestion: string | null;
  onCopy: () => void;
  visible: boolean;
};

/** Compact chip for live / clipboard quick-reply suggestions */
export function FloatingOverlay({ suggestion, onCopy, visible }: Props) {
  if (!visible || !suggestion) return null;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.chip}>
        <Text style={styles.text} numberOfLines={4}>
          {suggestion}
        </Text>
        <Pressable style={styles.btn} onPress={onCopy}>
          <Text style={styles.btnText}>Copy</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    alignItems: 'stretch',
  },
  chip: {
    backgroundColor: 'rgba(24, 24, 27, 0.95)',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  text: {
    flex: 1,
    color: '#fafafa',
    fontSize: 15,
    lineHeight: 21,
  },
  btn: {
    backgroundColor: '#6366f1',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  btnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
});
