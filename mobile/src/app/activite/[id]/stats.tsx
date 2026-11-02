import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '../../../components/ui/ScreenHeader';
import { colors, radius, spacing } from '../../../lib/theme';
import { ApiError } from '../../../services/api';
import { getMetrics, getTrackedMetrics } from '../../../services/metrics';
import { getMetricStats, type MetricStats } from '../../../services/stats';

// Période affichée : nombre de jours avant aujourd'hui
const PERIODS = [
  { label: '1M', days: 30 },
  { label: '3M', days: 90 },
  { label: '6M', days: 182 },
  { label: '1A', days: 365 },
];
const CHART_HEIGHT = 140;

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

// 5.5 min/km -> « 5:30 », 8.25 km -> « 8,3 »
function format(value: number, unit: string) {
  if (unit.startsWith('min/')) {
    const total = Math.round(value * 60);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
  return String(Math.round(value * 10) / 10).replace('.', ',');
}

// Statistiques d'une métrique d'une activité (route "/activite/<id>/stats") : graphique, total, moyenne, record, régularité.
export default function ActivityStatsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [names, setNames] = useState<string[]>([]);
  const [metric, setMetric] = useState<string | null>(null);
  const [days, setDays] = useState(90);
  const [stats, setStats] = useState<MetricStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Les métriques proposées : celles suivies pour l'activité, sinon tout le catalogue
  useEffect(() => {
    getTrackedMetrics(id)
      .then((tracked) => (tracked.length ? tracked : getMetrics()))
      .then((list) => {
        setNames(list.map((item) => item.name));
        setMetric(list[0]?.name ?? null);
        if (!list.length) setLoading(false);
      })
      .catch((e: ApiError) => {
        setError(e.message);
        setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    if (!metric) return;
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400000);
    getMetricStats(id, metric, isoDay(start), isoDay(end))
      .then((result) => {
        setStats(result);
        setError(null);
      })
      .catch((e: ApiError) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id, metric, days]);

  // Un nouveau choix relance le chargement (l'effet ci-dessus récupère les statistiques)
  const choose = (change: () => void) => {
    setLoading(true);
    change();
  };

  const top = stats ? Math.max(...stats.points.map((point) => point.value), 1) : 1;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <ScreenHeader />
        <Text style={styles.title}>Statistiques</Text>

        {error && (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <View style={styles.tabs}>
          {names.map((name) => (
            <Pressable key={name} style={[styles.tab, name === metric && styles.tabOn]} onPress={() => name !== metric && choose(() => setMetric(name))}>
              <Text style={[styles.tabText, name === metric && styles.tabTextOn]}>{name}</Text>
            </Pressable>
          ))}
        </View>

        {loading && <ActivityIndicator style={styles.loader} color={colors.dark} />}

        {stats && !loading && (
          <>
            <View style={styles.card}>
              <Text style={styles.caps}>
                {stats.metric.toUpperCase()} PAR JOUR ({stats.unit})
              </Text>
              {stats.points.length === 0 ? (
                <Text style={styles.empty}>Aucune séance avec cette métrique sur la période.</Text>
              ) : (
                <View style={styles.chart}>
                  {stats.points.map((point) => (
                    <View
                      key={point.date}
                      style={[styles.bar, { height: Math.max(4, (point.value / top) * CHART_HEIGHT) }]}
                    />
                  ))}
                </View>
              )}
            </View>

            <View style={styles.tiles}>
              <Tile label="TOTAL" value={format(stats.total, stats.unit)} unit={stats.unit} />
              <Tile label="MOYENNE" value={format(stats.average, stats.unit)} unit={stats.unit} />
              <Tile label="RECORD" value={stats.record === null ? '–' : format(stats.record, stats.unit)} unit={stats.unit} />
            </View>

            <View style={styles.regularity}>
              <View style={styles.regularityHead}>
                <Text style={styles.caps}>RÉGULARITÉ</Text>
                <Text style={styles.count}>
                  {stats.active_weeks} {stats.active_weeks > 1 ? 'semaines' : 'semaine'} sur {stats.period_weeks}
                </Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { flex: stats.active_weeks / stats.period_weeks }]} />
                <View style={{ flex: 1 - stats.active_weeks / stats.period_weeks }} />
              </View>
            </View>
          </>
        )}

        <View style={styles.tabs}>
          {PERIODS.map((period) => (
            <Pressable key={period.label} style={[styles.tab, period.days === days && styles.tabOn]} onPress={() => period.days !== days && choose(() => setDays(period.days))}>
              <Text style={[styles.tabText, period.days === days && styles.tabTextOn]}>{period.label}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.caps}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileUnit}>{unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing(6), gap: spacing(4) },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  error: { padding: spacing(3), borderRadius: radius.md, backgroundColor: '#FBEAEA' },
  errorText: { fontSize: 14, fontWeight: '600', color: colors.danger },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  tab: { paddingHorizontal: spacing(4), paddingVertical: spacing(2), borderRadius: radius.sm, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  tabOn: { backgroundColor: colors.dark, borderColor: colors.dark },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.text },
  tabTextOn: { color: '#FFF' },
  loader: { marginVertical: spacing(8) },
  card: { padding: spacing(4), borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, gap: spacing(3) },
  caps: { fontSize: 11, letterSpacing: 1.2, fontWeight: '600', color: colors.textMuted },
  empty: { fontSize: 14, color: colors.textMuted },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: CHART_HEIGHT },
  bar: { flex: 1, borderRadius: 2, backgroundColor: colors.accent },
  tiles: { flexDirection: 'row', gap: spacing(3) },
  tile: { flex: 1, padding: spacing(3), borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  tileValue: { fontSize: 22, fontWeight: '700', color: colors.text, marginTop: spacing(1) },
  tileUnit: { fontSize: 12, color: colors.textMuted },
  regularity: { gap: spacing(2) },
  regularityHead: { flexDirection: 'row', justifyContent: 'space-between' },
  count: { fontSize: 12, color: colors.textMuted },
  track: { flexDirection: 'row', height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { backgroundColor: colors.dark },
});
