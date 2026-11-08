import { StyleSheet, Text, View } from 'react-native';

import { statusBadge } from '../../lib/objectives';
import type { Objective } from '../../services/objectives';
import { C } from '../../ui';

/** Badge d'état d'un objectif : En cours, En retard, Atteint, Pas atteint, Abandonné. */
export function StatusBadge({ objective, onDark }: { objective: Objective; onDark?: boolean }) {
  const { label, tone } = statusBadge(objective);
  let style = onDark ? styles.outlineDark : styles.outline;
  let color = onDark ? '#FFF' : C.ink;
  if (tone === 'lime') [style, color] = [styles.lime, C.ink];
  if (tone === 'dark') [style, color] = onDark ? [styles.light, C.ink] : [styles.dark, '#FFF'];
  return (
    <View style={[styles.badge, style]}>
      <Text style={[styles.text, { color }]}>{label}</Text>
    </View>
  );
}

/** Barre d'avancement (0 à 100 %). */
export function ProgressBar({ value, onDark, muted }: { value: number; onDark?: boolean; muted?: boolean }) {
  const fill = muted ? styles.fillMuted : onDark ? styles.fillLime : styles.fillInk;
  return (
    <View style={[styles.track, onDark && styles.trackDark]}
      accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: value }}>
      <View style={[styles.fill, fill, { width: `${Math.min(value, 100)}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99, borderWidth: 1 },
  outline: { borderColor: C.ink },
  outlineDark: { borderColor: '#FFF' },
  dark: { backgroundColor: C.ink, borderColor: C.ink },
  light: { backgroundColor: '#FFF', borderColor: '#FFF' },
  lime: { backgroundColor: C.lime, borderColor: C.lime },
  text: { fontSize: 11, fontWeight: '700' },
  track: { height: 6, borderRadius: 3, backgroundColor: C.soft, overflow: 'hidden' },
  trackDark: { backgroundColor: '#2A323D' },
  fill: { height: '100%', borderRadius: 3 },
  fillInk: { backgroundColor: C.ink },
  fillLime: { backgroundColor: C.lime },
  fillMuted: { backgroundColor: C.mute },
});
