import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProgressBar, StatusBadge } from '../../components/objectives/ObjectiveParts';
import { isUpcoming, longDate, metricsText, periodText, shortDate } from '../../lib/objectives';
import { getActivities, getArchivedActivities } from '../../services/activities';
import { getObjectives, type Objective } from '../../services/objectives';
import { C, ICON, IconBox } from '../../ui';

const TABS = ['En cours', 'Passés'] as const;
const RECENT = 3; // objectifs terminés montrés sous « En cours »

const iconOf = (name?: string) => ICON[name as keyof typeof ICON];

/** Onglet « Objectifs » : en cours et passés (B22, B23). Maquette 3, écran 1. */
export default function ObjectivesScreen() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('En cours');
  const [objectives, setObjectives] = useState<Objective[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [archived, setArchived] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    Promise.all([getObjectives(), getActivities(), getArchivedActivities().catch(() => [])])
      .then(([list, activities, archived]) => {
        setObjectives(list);
        setNames(Object.fromEntries(activities.map((a) => [a.id, a.name])));
        setArchived(Object.fromEntries(archived.map((a) => [a.id, a.name])));
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Chargement impossible.'));
  }, []);
  useFocusEffect(load);

  const current = (objectives ?? []).filter((o) => o.status === 'en_cours');
  const past = (objectives ?? [])
    .filter((o) => o.status !== 'en_cours')
    .sort((a, b) => b.end_date.localeCompare(a.end_date));
  const shown = tab === 'En cours' ? current : past;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.top}>
        <Text style={styles.h1} accessibilityRole="header">Objectifs</Text>
        <Pressable style={styles.newBtn} onPress={() => router.push('/objectif/nouveau')}
          accessibilityRole="button" accessibilityLabel="Nouvel objectif">
          <Icon name="plus" size={16} color="#FFF" />
          <Text style={styles.newTxt}>Nouveau</Text>
        </Pressable>
      </View>

      <View style={styles.segments} accessibilityRole="tablist">
        {TABS.map((item) => (
          <Pressable key={item} style={[styles.segment, tab === item && styles.segmentOn]} onPress={() => setTab(item)}
            accessibilityRole="tab" accessibilityState={{ selected: tab === item }}>
            <Text style={[styles.segmentTxt, tab === item && styles.segmentTxtOn]}>{item}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {objectives === null && !error && <ActivityIndicator color={C.ink} style={styles.loader} />}
        {!!error && (
          <View style={styles.empty}>
            <Icon name="wifi-off" size={30} color={C.mute} />
            <Text style={styles.emptyTxt}>{error}</Text>
            <Pressable onPress={load} style={styles.retry} accessibilityRole="button">
              <Text style={styles.retryTxt}>Réessayer</Text>
            </Pressable>
          </View>
        )}
        {objectives !== null && !error && shown.length === 0 && (
          <View style={styles.empty}>
            <Icon name="bullseye-arrow" size={30} color={C.mute} />
            <Text style={styles.emptyTxt}>
              {tab === 'En cours'
                ? 'Aucun objectif en cours. Fixez-en un pour suivre votre progression.'
                : 'Aucun objectif passé.'}
            </Text>
          </View>
        )}

        {shown.map((o) => (
          <ObjectiveCard key={o.id} objective={o} activity={names[o.activity_id] ?? archived[o.activity_id]}
            archived={o.activity_id in archived} />
        ))}

        {tab === 'En cours' && past.length > 0 && (
          <>
            <Text style={styles.section}>TERMINÉS RÉCEMMENT</Text>
            <View style={styles.card}>
              {past.slice(0, RECENT).map((o, i) => (
                <Pressable key={o.id} style={[styles.pastRow, i > 0 && styles.sep]}
                  onPress={() => router.push(`/objectif/${o.id}`)} accessibilityRole="button">
                  <IconBox name={iconOf(names[o.activity_id] ?? archived[o.activity_id])} size={36} />
                  <View style={styles.flex}>
                    <Text style={styles.name}>{o.name}</Text>
                    <Text style={styles.sub}>
                      Terminé le {shortDate(o.end_date)}{o.activity_id in archived ? ' · activité archivée' : ''}
                    </Text>
                  </View>
                  <StatusBadge objective={o} />
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function hintOf(o: Objective) {
  if (o.status !== 'en_cours') return `terminé le ${shortDate(o.end_date)}`;
  if (isUpcoming(o)) return `commence le ${longDate(o.start_date)}`;
  if (o.type === 'une_fois') return o.sessions_count ? 'meilleure séance de la période' : 'aucune séance pour l’instant';
  if (!o.projected_date) return 'aucune séance pour l’instant';
  return o.late ? `au rythme actuel : ${shortDate(o.projected_date)}` : `atteinte prévue le ${shortDate(o.projected_date)}`;
}

function ObjectiveCard({ objective: o, activity, archived }: { objective: Objective; activity?: string; archived: boolean }) {
  return (
    <Pressable style={[styles.card, styles.cardPad]} onPress={() => router.push(`/objectif/${o.id}`)}
      accessibilityRole="button" accessibilityLabel={`${o.name}, ${o.progress} %`}>
      <View style={styles.row}>
        <IconBox name={iconOf(activity)} size={40} />
        <View style={styles.flex}>
          <Text style={styles.name}>{o.name}</Text>
          <Text style={styles.sub}>{periodText(o)}{archived ? ' · activité archivée' : ''}</Text>
        </View>
        <StatusBadge objective={o} />
      </View>
      <View style={styles.progressRow}>
        <View style={styles.flex}>
          <ProgressBar value={o.progress} muted={o.late && o.status === 'en_cours'} />
        </View>
        <Text style={styles.percent}>{o.progress} %</Text>
      </View>
      {o.progress_by_metric.length > 0 && (
        <Text style={styles.sub}>
          {metricsText(o)} · {hintOf(o)}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
  h1: { fontSize: 32, fontWeight: '800', color: C.ink },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.ink },
  newTxt: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  segments: { flexDirection: 'row', marginHorizontal: 24, padding: 4, borderRadius: 14, backgroundColor: C.soft },
  segment: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: '#FFF' },
  segmentTxt: { fontSize: 14, fontWeight: '600', color: C.mute },
  segmentTxtOn: { color: C.ink, fontWeight: '700' },
  list: { padding: 24, gap: 14 },
  loader: { marginTop: 40 },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 22, backgroundColor: '#FFF' },
  cardPad: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 16, fontWeight: '700', color: C.ink },
  sub: { fontSize: 13, color: C.mute, marginTop: 2 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  percent: { fontSize: 15, fontWeight: '700', color: C.ink, minWidth: 44, textAlign: 'right' },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: C.mute, marginTop: 10 },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  sep: { borderTopWidth: 1, borderTopColor: C.soft },
  empty: { alignItems: 'center', gap: 12, marginTop: 40, paddingHorizontal: 20 },
  emptyTxt: { textAlign: 'center', color: C.mute, fontSize: 15 },
  retry: { borderWidth: 1, borderColor: C.ink, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8 },
  retryTxt: { fontWeight: '700', color: C.ink },
});
