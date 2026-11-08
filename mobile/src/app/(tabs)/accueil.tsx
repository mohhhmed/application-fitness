import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { history } from '../../api';
import { ProgressBar } from '../../components/objectives/ObjectiveParts';
import { useAuth } from '../../lib/auth';
import { shortDate } from '../../lib/objectives';
import { getActivities, getChosenActivityIds, type SportActivity } from '../../services/activities';
import { getObjectives, type Objective } from '../../services/objectives';
import { C, ICON, IconBox } from '../../ui';

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DAY_NAMES = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

type Log = { _id: string; activity_id: string; date: string };
type Data = { logs: Log[]; objectives: Objective[]; activities: SportActivity[]; chosen: string[] };

// Lundi 00:00 de la semaine en cours
function weekStart(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/** Onglet « Accueil » : semaine en cours, objectifs en cours et séances par activité (B24). Maquette 2, écran 1. */
export default function HomeScreen() {
  const { user } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    Promise.all([history(), getObjectives(), getActivities(), getChosenActivityIds().catch(() => [])])
      .then(([logs, objectives, activities, chosen]) => setData({ logs, objectives, activities, chosen }))
      .catch((e) => setError(e instanceof Error ? e.message : 'Chargement impossible.'));
  }, []);
  useFocusEffect(load);

  const now = new Date();
  const monday = weekStart(now);
  const week = (data?.logs ?? []).filter((l) => new Date(l.date) >= monday);
  const doneDays = new Set(week.map((l) => (new Date(l.date).getDay() + 6) % 7));
  const current = (data?.objectives ?? []).filter((o) => o.status === 'en_cours');
  // « Mes activités » (personnelles et choisies dans le catalogue), plus celles pratiquées cette semaine
  const mine = (data?.activities ?? []).filter(
    (a) => a.user_id !== null || data?.chosen.includes(a.id) || week.some((l) => l.activity_id === a.id),
  );
  const initial = (user?.first_name || user?.email || '?').charAt(0).toUpperCase();

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <View>
            <Text style={styles.date}>{DAY_NAMES[now.getDay()]} {now.getDate()} {MONTHS[now.getMonth()]}</Text>
            <Text style={styles.h1} accessibilityRole="header">Bonjour{user?.first_name ? ` ${user.first_name}` : ''}</Text>
          </View>
          <Pressable style={styles.avatar} onPress={() => router.navigate('/compte')} accessibilityRole="button" accessibilityLabel="Profil">
            <Text style={styles.avatarTxt}>{initial}</Text>
          </Pressable>
        </View>

        {!data && !error && <ActivityIndicator color={C.ink} style={styles.loader} />}
        {!!error && (
          <View style={styles.empty}>
            <Icon name="wifi-off" size={30} color={C.mute} />
            <Text style={styles.emptyTxt}>{error}</Text>
            <Pressable onPress={load} style={styles.retry} accessibilityRole="button"><Text style={styles.retryTxt}>Réessayer</Text></Pressable>
          </View>
        )}

        {data && (
          <>
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Cette semaine</Text>
                <Text style={styles.sub}>{week.length} séance{week.length > 1 ? 's' : ''}</Text>
              </View>
              <View style={styles.days}>
                {DAYS.map((d, i) => (
                  <View key={i} style={styles.day}>
                    <Text style={styles.dayTxt}>{d}</Text>
                    <View style={[styles.box, doneDays.has(i) && styles.boxOn]}
                      accessibilityLabel={`${DAY_NAMES[(i + 1) % 7]} : ${doneDays.has(i) ? 'séance faite' : 'pas de séance'}`}>
                      {doneDays.has(i) && <Icon name="check" size={18} color={C.ink} />}
                    </View>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.dark}>
              <View style={styles.rowBetween}>
                <Text style={styles.darkLabel}>OBJECTIFS EN COURS</Text>
                <Pressable onPress={() => router.navigate('/objectifs')} accessibilityRole="link" hitSlop={8}>
                  <Text style={styles.lime}>Tout voir</Text>
                </Pressable>
              </View>
              {current.length === 0 ? (
                <Pressable onPress={() => router.push('/objectif/nouveau')} accessibilityRole="button">
                  <Text style={styles.darkHint}>Aucun objectif en cours. Touchez ici pour en créer un.</Text>
                </Pressable>
              ) : (
                current.map((o) => (
                  <Pressable key={o.id} style={styles.objective} onPress={() => router.push(`/objectif/${o.id}`)} accessibilityRole="button">
                    <View style={styles.rowBetween}>
                      <Text style={styles.darkName} numberOfLines={1}>{o.name}</Text>
                      <Text style={styles.darkName}>{o.progress} %</Text>
                    </View>
                    <ProgressBar value={o.progress} onDark />
                    <Text style={styles.darkHint}>
                      {o.late || !o.projected_date ? 'En retard sur le rythme prévu' : `Atteinte prévue le ${shortDate(o.projected_date)}`}
                    </Text>
                  </Pressable>
                ))
              )}
            </View>

            <View style={styles.rowBetween}>
              <Text style={styles.section}>Séances par activité</Text>
              <Pressable onPress={() => router.push('/activites')} accessibilityRole="link" hitSlop={8}>
                <Text style={styles.link}>Mes activités</Text>
              </Pressable>
            </View>
            {mine.length === 0 ? (
              <Pressable style={[styles.card, styles.emptyCard]} onPress={() => router.push('/activites')} accessibilityRole="button">
                <Text style={styles.sub}>Choisissez vos activités pour les suivre ici.</Text>
              </Pressable>
            ) : (
              <View style={[styles.card, styles.list]}>
                {mine.map((a, i) => {
                  const count = week.filter((l) => l.activity_id === a.id).length;
                  return (
                    <View key={a.id} style={[styles.activity, i > 0 && styles.sep]}>
                      <IconBox name={ICON[a.name as keyof typeof ICON]} size={36} />
                      <View style={styles.flex}>
                        <Text style={styles.name}>{a.name}</Text>
                        <Text style={styles.sub}>{count} cette semaine</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  content: { padding: 24, gap: 16 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  date: { fontSize: 13, color: C.mute },
  h1: { fontSize: 28, fontWeight: '800', color: C.ink },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { fontWeight: '700', color: C.ink },
  loader: { marginTop: 40 },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16, backgroundColor: '#FFF', gap: 12 },
  emptyCard: { alignItems: 'center' },
  list: { paddingVertical: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: C.ink },
  sub: { fontSize: 13, color: C.mute },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 6 },
  dayTxt: { fontSize: 11, fontWeight: '600', color: C.mute },
  box: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.lime, borderColor: C.lime },
  dark: { backgroundColor: C.ink, borderRadius: 22, padding: 16, gap: 14 },
  darkLabel: { fontSize: 11, letterSpacing: 1.2, fontWeight: '700', color: '#B9BCC0' },
  link: { color: C.ink, fontWeight: '700', fontSize: 13, textDecorationLine: 'underline' },
  lime: { color: C.lime, fontWeight: '700', fontSize: 13 },
  objective: { gap: 8 },
  darkName: { color: '#FFF', fontWeight: '700', fontSize: 15, flexShrink: 1 },
  darkHint: { color: '#B9BCC0', fontSize: 12 },
  section: { fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 4 },
  activity: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  sep: { borderTopWidth: 1, borderTopColor: C.soft },
  name: { fontSize: 15, fontWeight: '700', color: C.ink },
  empty: { alignItems: 'center', gap: 12, marginTop: 40 },
  emptyTxt: { textAlign: 'center', color: C.mute, fontSize: 15 },
  retry: { borderWidth: 1, borderColor: C.ink, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8 },
  retryTxt: { fontWeight: '700', color: C.ink },
});
