import { Fragment, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { addDays, daysBetween, num, shortDate } from '../../lib/objectives';
import type { Objective } from '../../services/objectives';
import { C } from '../../ui';

const HEIGHT = 140; // hauteur de la zone des barres
const Y_AXIS = 44; // colonne des graduations de l'axe vertical
const MAX_BAR = 16;
const MIN_LABEL_GAP = 30; // écart minimal entre deux valeurs écrites au-dessus des barres

function niceStep(raw: number) {
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
}

/** Graphe d'une cible en une fois : une barre par séance, placée à sa date sur la période de l'objectif. */
function MetricChart({ objective: o, index }: { objective: Objective; index: number }) {
  const [width, setWidth] = useState(0);
  const metric = o.metrics[index];
  const isMax = metric.direction === 'max';
  const values = o.sessions.map((s) => s.values[index] ?? 0);
  // Axe vertical gradué en valeurs rondes (1, 2, 2,5 ou 5 x une puissance de 10)
  const highest = Math.max(metric.target_value, ...values) * 1.15;
  const step = niceStep(highest / 3);
  const top = Math.ceil(highest / step) * step;
  const yOf = (value: number) => HEIGHT - (value / top) * HEIGHT;

  // Axe horizontal : un jour = une colonne, du premier au dernier jour de l'objectif
  const totalDays = daysBetween(o.start_date, o.end_date) + 1;
  const day = width / totalDays;
  const bar = Math.max(Math.min(day * 0.7, MAX_BAR), 3);

  // Plusieurs séances le même jour : les barres se partagent la colonne du jour
  const sameDay: Record<string, number> = {};
  const bars = o.sessions.map((s, i) => {
    const key = s.date.slice(0, 10);
    const rank = sameDay[key] ?? 0;
    sameDay[key] = rank + 1;
    return { session: s, value: values[i], rank, key };
  });
  let lastLabel = -Infinity;
  const placed = bars.map((b) => {
    const count = sameDay[b.key];
    const w = count > 1 ? Math.max(bar / count, 2) : bar;
    const center = (daysBetween(o.start_date, b.key) + 0.5) * day;
    const left = center - (w * count) / 2 + w * b.rank;
    const showLabel = left - lastLabel >= MIN_LABEL_GAP;
    if (showLabel) lastLabel = left;
    return { ...b, left, w, showLabel };
  });

  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const targetY = yOf(metric.target_value);
  // Dates de l'axe horizontal, chacune sous le milieu de sa colonne : début, milieu et fin de la période
  const xTicks = [...new Set([0, Math.floor((totalDays - 1) / 2), totalDays - 1])].map((n) => ({
    iso: addDays(o.start_date, n),
    x: Math.min(Math.max((n + 0.5) * day, 30), width - 30),
  }));

  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        {metric.name} ({metric.unit})
      </Text>
      <Text style={styles.hint}>
        Cible en une seule séance : {isMax ? 'au plus' : 'au moins'} {num(metric.target_value)} {metric.unit}
      </Text>

      <Text style={styles.axisTitle}>{metric.unit}</Text>
      <View style={styles.row}>
        <View style={styles.yAxis}>
          {ticks.map((v, i) => (
            <Text key={i}style={[styles.tick, { top: yOf(v) - 7 }]}>{num(v)}</Text>
          ))}
        </View>
        <View style={styles.plot} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityLabel={`${metric.name} : cible ${num(metric.target_value)} ${metric.unit}, ${o.sessions.length} séances`}>
          {ticks.slice(1).map((v, i) => <View key={i} style={[styles.grid, { top: yOf(v) }]} />)}
          {width > 0 && placed.map((b, i) => (
            <Fragment key={i}>
              <View style={[styles.bar, b.session.hits[index] ? styles.barHit : styles.barMiss,
                { left: b.left, width: b.w, height: Math.max(HEIGHT - yOf(b.value), 2) }]} />
              {b.showLabel && (
                <Text style={[styles.valueText, { left: b.left + b.w / 2 - 20, top: Math.max(yOf(b.value) - 16, 0) }]}>
                  {num(b.value)}
                </Text>
              )}
            </Fragment>
          ))}
          <View style={[styles.target, { top: targetY }]} />
          <Text style={[styles.targetText, { top: Math.max(targetY - 16, 0) }]}>
            cible {num(metric.target_value)} {metric.unit}
          </Text>
          <View style={styles.yLine} />
          <View style={styles.xLine} />
        </View>
      </View>
      <View style={[styles.xTicks, { marginLeft: Y_AXIS }]}>
        {width > 0 && xTicks.map((t) => (
          <Text key={t.iso} style={[styles.xTick, { left: t.x - 30 }]}>{shortDate(t.iso)}</Text>
        ))}
      </View>
      <Text style={[styles.axisTitle, styles.xTitle]}>Date de la séance</Text>

      {o.sessions.length === 0 && <Text style={styles.hint}>Les barres apparaîtront après votre première séance.</Text>}
    </View>
  );
}

/** Objectif en une fois : un graphe par métrique et sa légende. */
export function OnceCharts({ objective: o }: { objective: Objective }) {
  const anyMax = o.metrics.some((m) => m.direction === 'max');
  return (
    <View style={styles.list}>
      {o.metrics.map((m, i) => (
        <MetricChart key={`${m.name}-${m.unit}`} objective={o} index={i} />
      ))}
      <View style={styles.legend}>
        <Legend mark={[styles.mark, styles.barHit]} label="Séance qui réussit la cible" />
        <Legend mark={[styles.mark, styles.barMiss]} label="Séance qui ne la réussit pas" />
        <Legend mark={[styles.markLine]} label="Cible à réussir en une séance" />
        <Text style={styles.hint}>
          Chaque barre est une séance, placée à sa date. Sa hauteur est la valeur faite pendant la séance
          {anyMax ? ' ; pour une cible « au plus », la barre doit rester sous la ligne' : ''}.
        </Text>
      </View>
    </View>
  );
}

function Legend({ mark, label }: { mark: StyleProp<ViewStyle>; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={mark} />
      <Text style={styles.hint}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16, backgroundColor: '#FFF', gap: 4 },
  title: { fontSize: 15, fontWeight: '700', color: C.ink },
  row: { flexDirection: 'row' },
  yAxis: { width: Y_AXIS, height: HEIGHT },
  tick: { position: 'absolute', right: 6, fontSize: 11, color: C.mute },
  plot: { flex: 1, height: HEIGHT, marginTop: 0 },
  yLine: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 1, backgroundColor: C.ink },
  xLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: C.ink },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: C.soft },
  bar: { position: 'absolute', bottom: 0, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barHit: { backgroundColor: C.lime },
  barMiss: { backgroundColor: C.mute },
  valueText: { position: 'absolute', width: 40, textAlign: 'center', fontSize: 10, fontWeight: '600', color: C.ink, zIndex: 1 },
  target: { position: 'absolute', left: 0, right: 0, height: 0, borderTopWidth: 2, borderStyle: 'dashed', borderColor: C.ink },
  targetText: { position: 'absolute', right: 0, paddingHorizontal: 4, fontSize: 11, fontWeight: '700', color: C.ink, backgroundColor: '#FFF' },
  axisTitle: { fontSize: 11, fontWeight: '700', color: C.mute, marginTop: 8 },
  xTitle: { textAlign: 'center', marginTop: 0 },
  xTicks: { height: 16, marginTop: 4 },
  xTick: { position: 'absolute', width: 60, textAlign: 'center', fontSize: 11, color: C.mute },
  hint: { fontSize: 11, color: C.mute },
  legend: { gap: 6, paddingHorizontal: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mark: { width: 12, height: 12, borderRadius: 3 },
  markLine: { width: 16, height: 0, borderTopWidth: 2, borderStyle: 'dashed', borderColor: C.ink },
});
