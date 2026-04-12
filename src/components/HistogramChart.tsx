import { ScrollView, StyleSheet, Text, View } from 'react-native';

type Props = {
  title: string;
  /** e.g. "0" … "23" or "04-12" */
  labels: string[];
  values: number[];
  chartHeight?: number;
  /** If true, bars scroll horizontally (for many days). */
  horizontalScroll?: boolean;
  barMinWidth?: number;
};

export function HistogramChart({
  title,
  labels,
  values,
  chartHeight = 132,
  horizontalScroll,
  barMinWidth = 28,
}: Props) {
  const max = Math.max(1, ...values, 1);
  const barAreaHeight = chartHeight - 28;

  const bars = (
    <View style={[styles.row, horizontalScroll && { minWidth: labels.length * barMinWidth }]}>
      {values.map((v, i) => {
        const h = Math.max(4, (v / max) * barAreaHeight);
        return (
          <View
            key={`${labels[i] ?? i}-${i}`}
            style={[styles.cell, horizontalScroll ? { width: barMinWidth, flexGrow: 0 } : null]}
          >
            <View style={[styles.bar, { height: h }]} />
            <Text style={styles.label} numberOfLines={1}>
              {labels[i] ?? ''}
            </Text>
          </View>
        );
      })}
    </View>
  );

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      {horizontalScroll ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {bars}
        </ScrollView>
      ) : (
        bars
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 22,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#18181b',
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 2,
  },
  cell: {
    flex: 1,
    alignItems: 'center',
  },
  bar: {
    width: '78%',
    maxWidth: 14,
    backgroundColor: '#6366f1',
    borderRadius: 4,
  },
  label: {
    fontSize: 9,
    color: '#71717a',
    marginTop: 6,
    textAlign: 'center',
  },
});
