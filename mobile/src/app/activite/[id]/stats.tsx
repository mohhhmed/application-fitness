import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { history } from '../../../api';
import { useAuth } from '../../../lib/auth';
import { ApiError } from '../../../services/api';
import { getMetrics, getTrackedMetrics } from '../../../services/metrics';
import { getMetricStats, type MetricStats } from '../../../services/stats';
import { C, Header, Screen } from '../../../ui';
import { RESSENTI, dateText, duration, show } from '../../../utils';

// Période affichée : nombre de jours avant aujourd'hui
const PERIODS = [
  { label: '1M', days: 30, text: '1 mois' },
  { label: '3M', days: 90, text: '3 mois' },
  { label: '6M', days: 182, text: '6 mois' },
  { label: '1A', days: 365, text: '1 an' },
];
const MONTHS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
const CHART_HEIGHT = 110;
const STEP = 3; // largeur d'une colonne de l'aire du graphique
const SHOWN = 1; // séances montrées dans l'historique avant « Tout voir »

const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const monthOf = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1];

// 5.5 min/km -> « 5:30 », 8.25 km -> « 8,3 »
function format(value: number, unit: string) {
  if (unit.startsWith('min/')) {
    const total = Math.round(value * 60);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
  if (unit === 'min') return duration(value);
  return String(Math.round(value * 10) / 10).replace('.', ',');
}
// Une durée s'écrit déjà avec ses unités (« 1 h 05 min »)
const unitText = (unit: string) => (unit === 'min' ? '' : unit);

// Graphique en aire (sans bibliothèque) : colonnes néon jusqu'à la courbe, trait charbon, point sur la dernière valeur
function Chart({ stats }: { stats: MetricStats }) {
  const [width, setWidth] = useState(0);
  const start = new Date(stats.start).getTime();
  const span = Math.max(new Date(stats.end).getTime() - start, 1);
  const top = Math.max(...stats.points.map((point) => point.value), 1);
  const dots = stats.points.map((point) => ({
    x: ((new Date(point.date).getTime() - start) / span) * width,
    y: CHART_HEIGHT - (point.value / top) * (CHART_HEIGHT - 8) - 4,
  }));

  // Hauteur de la courbe à l'abscisse x (interpolation entre deux séances)
  const yAt = (x: number) => {
    for (let i = 1; i < dots.length; i++) {
      if (x <= dots[i].x) {
        const [a, b] = [dots[i - 1], dots[i]];
        return a.y + ((b.y - a.y) * (x - a.x)) / Math.max(b.x - a.x, 1);
      }
    }
    return dots[dots.length - 1].y;
  };
  const columns = [];
  if (dots.length && width) {
    for (let x = Math.max(dots[0].x, 0); x <= dots[dots.length - 1].x; x += STEP) columns.push(x);
  }
  const last = dots[dots.length - 1];
  const middle = new Date(start + span / 2);

  return (
    <View>
      <View style={styles.chart} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {[0, 1, 2, 3].map((line) => (
          <View key={line} style={[styles.grid, { top: (line * (CHART_HEIGHT - 1)) / 3 }]} />
        ))}
        {columns.map((x) => (
          <View key={x} style={[styles.column, { left: x, top: yAt(x) }]} />
        ))}
        {dots.slice(1).map((dot, i) => {
          const from = dots[i];
          const length = Math.hypot(dot.x - from.x, dot.y - from.y);
          const angle = Math.atan2(dot.y - from.y, dot.x - from.x);
          return (
            <View
              key={i}
              style={[
                styles.line,
                {
                  width: length,
                  left: (from.x + dot.x) / 2 - length / 2,
                  top: (from.y + dot.y) / 2 - 1,
                  transform: [{ rotate: `${angle}rad` }],
                },
              ]}
            />
          );
        })}
        {last && <View style={[styles.dot, { left: last.x - 5, top: last.y - 5 }]} />}
      </View>
      <View style={styles.months}>
        <Text style={styles.hint}>{monthOf(stats.start)}</Text>
        <Text style={styles.hint}>{MONTHS[middle.getMonth()]}</Text>
        <Text style={styles.hint}>{monthOf(stats.end)}</Text>
      </View>
    </View>
  );
}

// Statistiques d'une activité (route "/activite/<id>/stats?name=...") : métrique et période au choix,
// graphique, total, moyenne, record, régularité et historique.
// Maquette : docs/maquettes/2-seances-activites.png, écran « Course à pied ».
/** Attend la session restaurée avant d'appeler l'API (ouverture directe par un lien). */
export default function ActivityStatsRoute() {
  const { user, loading } = useAuth();
  if (loading) return <Screen><ActivityIndicator color={C.ink} style={{ marginTop: 40 }} /></Screen>;
  if (!user) return <Redirect href="/" />;
  return <ActivityStatsScreen />;
}

function ActivityStatsScreen() {
  const { id, name: activityName } = useLocalSearchParams<{ id: string; name?: string }>();
  const router = useRouter();
  const [names, setNames] = useState<string[]>([]);
  const [metric, setMetric] = useState<string | null>(null);
  const [period, setPeriod] = useState(PERIODS[1]);
  const [stats, setStats] = useState<MetricStats | null>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [all, setAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Les métriques proposées : celles suivies pour l'activité, sinon tout le catalogue ; puis l'historique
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
    history(id)
      .then((list: any[]) => setLogs([...list].sort((a, b) => +new Date(b.date) - +new Date(a.date))))
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    if (!metric) return;
    const end = new Date();
    const start = new Date(end.getTime() - period.days * 86400000);
    getMetricStats(id, metric, isoDay(start), isoDay(end))
      .then((result) => {
        setStats(result);
        setError(null);
      })
      .catch((e: ApiError) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id, metric, period]);

  // Un nouveau choix relance le chargement (l'effet ci-dessus récupère les statistiques)
  const choose = (change: () => void) => {
    setLoading(true);
    change();
  };

  const menu = () =>
    Alert.alert(activityName ?? 'Activité', undefined, [
      { text: 'Métriques suivies', onPress: () => router.push(`/activite/${id}/metriques`) },
      { text: 'Annuler', style: 'cancel' },
    ]);

  const last = stats?.points[stats.points.length - 1]?.value;
  // Tendance : moyenne de la 2e moitié de la période comparée à celle de la 1re (deux séances seules ne disent rien)
  const half = stats ? (new Date(stats.start).getTime() + new Date(stats.end).getTime()) / 2 : 0;
  const mean = (list: { value: number }[]) => (list.length ? list.reduce((t, p) => t + p.value, 0) / list.length : 0);
  const before = mean(stats?.points.filter((p) => new Date(p.date).getTime() < half) ?? []);
  const after = mean(stats?.points.filter((p) => new Date(p.date).getTime() >= half) ?? []);
  const trend = before > 0 && after > 0 ? Math.round(((after - before) / before) * 100) : null;
  const shown = all ? logs : logs.slice(0, SHOWN);

  return (
    <Screen>
      <View>
        <Header title={activityName ?? 'Activité'} icon="chevron-left" onPress={() => router.back()} />
        <Pressable style={styles.more} onPress={menu} accessibilityLabel="Menu de l'activité">
          <Icon name="dots-horizontal" size={22} color={C.ink} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {error && (
          <View style={styles.error}>
            <Icon name="alert-circle" size={20} color={C.ink} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.segmentScroll} contentContainerStyle={styles.segmentGrow}>
          <View style={styles.segment}>
            {names.map((item) => (
              <Pressable key={item} style={[styles.segmentItem, item === metric && styles.segmentOn]} onPress={() => item !== metric && choose(() => setMetric(item))}>
                <Text style={[styles.segmentText, item === metric && styles.segmentTextOn]}>{item}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>

        <View style={styles.card}>
          {stats && (
            <>
              <Text style={styles.caps}>{stats.metric.toUpperCase()} PAR SÉANCE</Text>
              <View style={styles.valueRow}>
                <Text style={styles.big}>
                  {last === undefined ? '–' : format(last, stats.unit)} <Text style={styles.unitSmall}>{unitText(stats.unit)}</Text>
                </Text>
                {trend !== null && (
                  <Text style={styles.trend}>
                    {trend > 0 ? '+' : ''}
                    {trend} % de moyenne sur {period.text}
                  </Text>
                )}
              </View>
              {loading ? (
                <ActivityIndicator style={styles.chart} color={C.ink} />
              ) : stats.points.length === 0 ? (
                <Text style={[styles.hint, styles.empty]}>Aucune séance avec cette métrique sur la période.</Text>
              ) : (
                <Chart stats={stats} />
              )}
            </>
          )}
          {!stats && loading && <ActivityIndicator style={styles.chart} color={C.ink} />}
          <View style={styles.periods}>
            {PERIODS.map((item) => (
              <Pressable key={item.label} style={[styles.periodItem, item === period && styles.periodOn]} onPress={() => item !== period && choose(() => setPeriod(item))}>
                <Text style={[styles.periodText, item === period && styles.periodTextOn]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {stats && (
          <>
            <View style={styles.tiles}>
              <Tile label="TOTAL" value={format(stats.total, stats.unit)} unit={unitText(stats.unit)} />
              <Tile label="MOYENNE" value={format(stats.average, stats.unit)} unit={unitText(stats.unit)} />
              <Tile label="RECORD" value={stats.record === null ? '–' : format(stats.record, stats.unit)} unit={unitText(stats.unit)} />
            </View>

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
          </>
        )}

        <View style={styles.historyHead}>
          <Text style={styles.historyTitle}>Historique</Text>
          {logs.length > SHOWN && (
            <Pressable onPress={() => setAll(!all)}>
              <Text style={styles.seeAll}>{all ? 'Réduire' : `Tout voir (${logs.length})`}</Text>
            </Pressable>
          )}
        </View>
        {shown.map((log) => {
          const parts = log.metrics.map((item: any) => show(item));
          const title = log.metrics.slice(0, 2).map((item: any, i: number) => parts[i].join(' ').trim().replace(' /km', '/km')).join(' · ');
          const rest = log.metrics.slice(2).map((item: any, i: number) => parts[i + 2].join(' ').trim().replace(' /km', '/km'));
          return (
            <View key={log._id} style={styles.logCard}>
              <View style={styles.flex}>
                <Text style={styles.logTitle}>{title}</Text>
                <Text style={styles.hint}>{[dateText(new Date(log.date)), ...rest].join(' · ')}</Text>
              </View>
              <Text style={styles.hint}>{RESSENTI[log.difficulty - 1]}</Text>
            </View>
          );
        })}
        {logs.length === 0 && <Text style={styles.hint}>Aucune séance pour cette activité.</Text>}
      </ScrollView>
    </Screen>
  );
}

function Tile({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.caps}>{label}</Text>
      <Text style={styles.tileValue} numberOfLines={2}>
        {value}{unit ? ` ${unit}` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 32, gap: 16 },
  more: { position: 'absolute', right: 24, top: 8, width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorText: { flex: 1, fontSize: 14, fontWeight: '700', color: C.ink },
  segmentScroll: { flexGrow: 0 },
  segmentGrow: { flexGrow: 1 },
  segment: { flexGrow: 1, flexDirection: 'row', backgroundColor: C.soft, borderRadius: 16, padding: 4 },
  segmentItem: { flexGrow: 1, minWidth: 80, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', paddingHorizontal: 12 },
  segmentOn: { backgroundColor: C.bg, borderColor: C.line },
  segmentText: { fontSize: 15, fontWeight: '600', color: C.mute },
  segmentTextOn: { color: C.ink, fontWeight: '700' },
  card: { borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 16, gap: 8 },
  caps: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: C.mute },
  valueRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 8 },
  big: { fontSize: 28, lineHeight: 32, fontWeight: '800', color: C.ink },
  unitSmall: { fontSize: 15, fontWeight: '700' },
  trend: { fontSize: 13, fontWeight: '600', color: C.ink },
  chart: { height: CHART_HEIGHT, marginVertical: 4 },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: C.ink, opacity: 0.35 },
  column: { position: 'absolute', width: STEP, bottom: 0, backgroundColor: C.lime },
  line: { position: 'absolute', height: 2, backgroundColor: C.ink },
  dot: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: C.ink },
  months: { flexDirection: 'row', justifyContent: 'space-between' },
  hint: { fontSize: 13, color: C.mute },
  empty: { height: CHART_HEIGHT, textAlignVertical: 'center' },
  periods: { flexDirection: 'row', backgroundColor: C.soft, borderRadius: 16, padding: 4 },
  periodItem: { flex: 1, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  periodOn: { backgroundColor: C.bg, borderColor: C.line },
  periodText: { fontSize: 14, fontWeight: '600', color: C.mute },
  periodTextOn: { color: C.ink, fontWeight: '700' },
  tiles: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 12, gap: 6 },
  tileValue: { fontSize: 16, fontWeight: '800', color: C.ink },
  regularityHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: -8 },
  count: { fontSize: 13, fontWeight: '600', color: C.ink },
  track: { flexDirection: 'row', height: 8, borderRadius: 4, backgroundColor: C.soft, overflow: 'hidden' },
  fill: { backgroundColor: C.ink },
  historyHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  historyTitle: { fontSize: 17, fontWeight: '800', color: C.ink },
  seeAll: { fontSize: 14, fontWeight: '700', color: C.ink, textDecorationLine: 'underline' },
  logCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16 },
  logTitle: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 2 },
});
