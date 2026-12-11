import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { addDays, shortDate } from '../../lib/objectives';
import type { Objective } from '../../services/objectives';
import { C } from '../../ui';

const HEIGHT = 110;
const STEP = 3; // largeur d'une colonne de l'aire

type Dot = { x: number; y: number };

// Segment de droite entre deux points (sans bibliothèque de graphiques)
function Segment({ from, to, dashed }: { from: Dot; to: Dot; dashed?: boolean }) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  return (
    <View
      style={[
        dashed ? styles.dashed : styles.line,
        { width: length, left: (from.x + to.x) / 2 - length / 2, top: (from.y + to.y) / 2 - 1, transform: [{ rotate: `${angle}rad` }] },
      ]}
    />
  );
}

/** Tendance d'un objectif : réel cumulé (aire), projection en pointillés jusqu'à la cible, ligne de cible. */
export function TrendChart({ objective: o }: { objective: Objective }) {
  const [width, setWidth] = useState(0);
  // Plusieurs métriques : la courbe montre l'avancement global en %, la cible est 100 %
  const target = o.metrics.length > 1 ? 100 : o.metrics[0]?.target_value ?? 1;
  const projectedEnd = o.status === 'en_cours' && o.projected_date && o.projected_date > o.end_date ? o.projected_date : o.end_date;
  const t0 = Date.parse(o.start_date);
  const span = Math.max(Date.parse(projectedEnd) - t0, 1);
  const top = Math.max(target, ...o.points.map((p) => p.value)) * 1.05;
  const xOf = (iso: string) => ((Date.parse(iso.slice(0, 10)) - t0) / span) * width;
  const yOf = (value: number) => HEIGHT - (value / top) * HEIGHT;

  const dots: Dot[] = [{ x: 0, y: HEIGHT }, ...o.points.map((p) => ({ x: xOf(p.date), y: yOf(p.value) }))];
  const last = dots[dots.length - 1];
  const yAt = (x: number) => {
    for (let i = 1; i < dots.length; i++) {
      if (x <= dots[i].x) {
        const [a, b] = [dots[i - 1], dots[i]];
        return a.y + ((b.y - a.y) * (x - a.x)) / Math.max(b.x - a.x, 1);
      }
    }
    return last.y;
  };
  const columns: number[] = [];
  if (width) for (let x = 0; x <= last.x; x += STEP) columns.push(x);

  const goal = o.status === 'en_cours' && o.projected_date ? { x: xOf(o.projected_date), y: yOf(target) } : null;

  return (
    <View>
      <View style={styles.chart} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible accessibilityLabel={`Tendance : ${o.progress} % de la cible`}>
        {[0, 1, 2].map((line) => <View key={line} style={[styles.grid, { top: (line * HEIGHT) / 2 }]} />)}
        <View style={[styles.target, { top: yOf(target) }]} />
        {columns.map((x) => <View key={x} style={[styles.column, { left: x, top: yAt(x) }]} />)}
        {width > 0 && dots.slice(1).map((dot, i) => <Segment key={i} from={dots[i]} to={dot} />)}
        {width > 0 && goal && <Segment from={last} to={goal} dashed />}
        {width > 0 && <View style={[styles.dot, { left: last.x - 5, top: last.y - 5 }]} />}
        {width > 0 && goal && <View style={[styles.goal, { left: goal.x - 6, top: goal.y - 6 }]} />}
      </View>
      <View style={styles.axis}>
        <Text style={styles.hint}>{shortDate(o.start_date)}</Text>
        <Text style={styles.hint}>{shortDate(addDays(o.start_date, Math.round(span / 86400000 / 2)))}</Text>
        <Text style={styles.hint}>{shortDate(projectedEnd)}</Text>
      </View>
      <View style={styles.legend}>
        <Legend label="Réel cumulé" color={C.ink} />
        {goal && <Legend label="Projection au rythme actuel" color={C.mute} />}
        <Legend label="Cible" color={C.ink} faded />
      </View>
    </View>
  );
}

function Legend({ label, color, faded }: { label: string; color: string; faded?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendMark, { backgroundColor: color }, faded && { opacity: 0.35 }]} />
      <Text style={styles.hint}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { height: HEIGHT, marginVertical: 8 },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: C.soft },
  target: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: C.ink, opacity: 0.35 },
  column: { position: 'absolute', width: STEP, bottom: 0, backgroundColor: C.lime },
  line: { position: 'absolute', height: 2, backgroundColor: C.ink },
  dashed: { position: 'absolute', height: 0, borderTopWidth: 2, borderStyle: 'dashed', borderColor: C.ink },
  dot: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: C.ink },
  goal: { position: 'absolute', width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: C.ink, backgroundColor: '#FFF' },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  hint: { fontSize: 11, color: C.mute },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendMark: { width: 12, height: 2 },
});
