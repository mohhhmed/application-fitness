import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { num, shortDate } from '../../lib/objectives';
import type { Objective } from '../../services/objectives';
import { C } from '../../ui';

const HEIGHT = 120;
const LABEL = 56; // place réservée à droite, pour la valeur de la cible écrite au bout de la ligne
const MAX_BAR = 28;

/** Un graphe d'une cible en une fois : la ligne de cible, et une barre par séance de la période (dans l'ordre des dates). */
function MetricChart({ objective: o, index }: { objective: Objective; index: number }) {
  const [width, setWidth] = useState(0);
  const metric = o.metrics[index];
  const values = o.sessions.map((s) => s.values[index] ?? 0);
  const top = Math.max(metric.target_value, ...values) * 1.15;
  const yOf = (value: number) => HEIGHT - (value / top) * HEIGHT;
  const area = Math.max(width - LABEL, 0);
  const slot = o.sessions.length ? area / o.sessions.length : 0;
  const bar = Math.min(slot * 0.6, MAX_BAR);
  const targetY = yOf(metric.target_value);

  return (
    <View style={styles.card}>
      <Text style={styles.caps}>
        {metric.name.toUpperCase()} · {metric.unit} · {metric.direction === 'max' ? 'MAXIMUM' : 'MINIMUM'}
      </Text>
      <View style={styles.chart} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible accessibilityLabel={`${metric.name} : cible ${num(metric.target_value)} ${metric.unit}, ${o.sessions.length} séances`}>
        {o.sessions.map((s, i) => (
          <View key={i} style={[styles.bar, s.hits[index] ? styles.barHit : styles.barMiss,
            { left: slot * i + (slot - bar) / 2, width: bar, height: Math.max(HEIGHT - yOf(values[i]), 2) }]} />
        ))}
        <View style={[styles.target, { top: targetY, width: area }]} />
        <Text style={[styles.targetText, { top: Math.max(targetY - 8, 0) }]}>
          {num(metric.target_value)} {metric.unit}
        </Text>
      </View>
      <View style={styles.axis}>
        <Text style={styles.hint}>{o.sessions.length ? shortDate(o.sessions[0].date) : ''}</Text>
        <Text style={styles.hint}>{o.sessions.length > 1 ? shortDate(o.sessions[o.sessions.length - 1].date) : ''}</Text>
      </View>
      {o.sessions.length === 0 && <Text style={styles.hint}>Les barres apparaîtront après votre première séance.</Text>}
    </View>
  );
}

/** Objectif en une fois : un graphe par métrique. */
export function OnceCharts({ objective: o }: { objective: Objective }) {
  return (
    <View style={styles.list}>
      {o.metrics.map((m, i) => (
        <MetricChart key={`${m.name}-${m.unit}`} objective={o} index={i} />
      ))}
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.mark, styles.barHit]} />
          <Text style={styles.hint}>Cible réussie</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.mark, styles.barMiss]} />
          <Text style={styles.hint}>Séance</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16, backgroundColor: '#FFF', gap: 8 },
  caps: { fontSize: 11, letterSpacing: 1.2, fontWeight: '700', color: C.mute },
  chart: { height: HEIGHT, marginVertical: 4 },
  bar: { position: 'absolute', bottom: 0, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barHit: { backgroundColor: C.lime },
  barMiss: { backgroundColor: C.soft },
  target: { position: 'absolute', left: 0, height: 2, backgroundColor: C.ink },
  targetText: { position: 'absolute', right: 0, width: LABEL, textAlign: 'right', fontSize: 12, fontWeight: '700', color: C.ink },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  hint: { fontSize: 11, color: C.mute },
  legend: { flexDirection: 'row', gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mark: { width: 12, height: 12, borderRadius: 3 },
});
