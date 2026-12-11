import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ProgressBar, StatusBadge } from '../../components/objectives/ObjectiveParts';
import { OnceCharts } from '../../components/objectives/OnceChart';
import { TrendChart } from '../../components/objectives/TrendChart';
import { useAuth } from '../../lib/auth';
import { amount, daysBetween, isUpcoming, longDate, mainProgress, num, periodText, todayISO } from '../../lib/objectives';
import { getActivities, getArchivedActivities } from '../../services/activities';
import { ApiError } from '../../services/api';
import { abandonObjective, getObjective, type DayTarget, type Objective } from '../../services/objectives';
import { Button, C, Header, Screen } from '../../ui';

/** Détail d'un objectif : avancement, date prévue, marge ou retard, tendance (B22, B23, B27, B28). Maquette 3, écrans 3 et 4. */
/** Attend la session restaurée avant d'appeler l'API (ouverture directe par un lien). */
export default function ObjectiveRoute() {
  const { user, loading } = useAuth();
  if (loading) return <Screen><ActivityIndicator color={C.ink} style={{ marginTop: 40 }} /></Screen>;
  if (!user) return <Redirect href="/" />;
  return <ObjectiveScreen />;
}

// Rythme hebdomadaire à tenir : un nombre de séances s'arrondit à la séance supérieure
const perWeekText = (value: number, unit: string) => (unit === 'séances' ? String(Math.ceil(value - 1e-9)) : num(value));

/** « Il reste 70 km en 21 jours, soit environ 3,3 km par jour. » Un nombre de séances se donne par semaine. */
function remainingText(rest: number, unit: string, daysLeft: number) {
  const days = Math.max(daysLeft, 1);
  const period = `en ${days} jour${days > 1 ? 's' : ''}`;
  if (unit === 'séances') {
    return `Il reste ${amount(rest, unit)} ${unit} ${period}, soit environ ${perWeekText((rest / days) * 7, unit)} par semaine.`;
  }
  return `Il reste ${num(rest)} ${unit} à faire ${period}, soit environ ${num(rest / days)} ${unit} par jour.`;
}

/** Construit le message dynamique « À ce rythme » (B27/B28). */
function buildRhythmeMessage(
  o: Objective,
  daysLeft: number,
): { ahead: boolean; lines: string[] } | null {
  if (o.status !== 'en_cours') return null;
  const targets: DayTarget[] = o.day_targets ?? [];

  // Avant la première séance (ou avant le début) : message neutre avec la cible hebdomadaire
  if (o.sessions_count === 0) {
    const totalDays = Math.max(daysBetween(o.start_date, o.end_date) + 1, 1);
    const weekly = o.progress_by_metric
      .map((m) => `${perWeekText((m.target_value / totalDays) * 7, m.unit)} ${m.unit}`)
      .join(' et ');
    const start = isUpcoming(o) ? `L'objectif commence le ${longDate(o.start_date)}. ` : '';
    return {
      ahead: true,
      lines: [`${start}Tenez un rythme d'environ ${weekly} par semaine pour l'atteindre à temps d'ici le ${longDate(o.end_date)}.`],
    };
  }

  if (targets.length === 0) return null;

  const ahead = targets.every((t) => t.gap >= 0);
  const lines: string[] = [];

  // Écart par métrique
  if (targets.length === 1) {
    const t = targets[0];
    const absGap = Math.abs(t.gap);
    lines.push(
      t.gap >= 0
        ? `En avance de ${amount(absGap, t.unit)} ${t.unit} sur la cible du jour (${amount(t.day_target, t.unit)} ${t.unit}).`
        : `En retard de ${amount(absGap, t.unit)} ${t.unit} sur la cible du jour (${amount(t.day_target, t.unit)} ${t.unit}).`,
    );
  } else {
    targets.forEach((t) => {
      const absGap = Math.abs(t.gap);
      lines.push(
        t.gap >= 0
          ? `${t.name} : en avance de ${amount(absGap, t.unit)} ${t.unit} sur la cible du jour (${amount(t.day_target, t.unit)} ${t.unit})`
          : `${t.name} : en retard de ${amount(absGap, t.unit)} ${t.unit} sur la cible du jour (${amount(t.day_target, t.unit)} ${t.unit})`,
      );
    });
  }

  // Date prévue d'atteinte
  if (o.projected_date) {
    const daysEarly = daysBetween(o.projected_date, o.end_date);
    if (daysEarly > 0) {
      lines.push(
        `À ce rythme, vous atteindrez l'objectif le ${longDate(o.projected_date)}, soit ${daysEarly} jour${daysEarly > 1 ? 's' : ''} avant la fin.`,
      );
    } else if (daysEarly === 0) {
      lines.push(`À ce rythme, vous atteindrez l'objectif le ${longDate(o.projected_date)}, pile à temps.`);
    } else {
      lines.push(`À ce rythme, vous n'atteindrez l'objectif que le ${longDate(o.projected_date)}.`);
    }
  } else if (!ahead) {
    lines.push("Au rythme actuel, l'objectif ne sera pas atteint à temps.");
  }

  // Rythme restant, en avance comme en retard : (cible - déjà fait) / jours restants, aujourd'hui compris
  const many = o.progress_by_metric.length > 1;
  o.progress_by_metric
    .filter((m) => m.current_value < m.target_value)
    .forEach((m) => lines.push(`${many ? `${m.name} : ` : ''}${remainingText(m.target_value - m.current_value, m.unit, daysLeft)}`));

  return { ahead, lines };
}

function ObjectiveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [objective, setObjective] = useState<Objective | null>(null);
  const [activity, setActivity] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError('');
    Promise.all([getObjective(id), getActivities(), getArchivedActivities().catch(() => [])])
      .then(([o, acts, archived]) => {
        setObjective(o);
        const current = acts.find((a) => a.id === o.activity_id);
        const old = archived.find((a) => a.id === o.activity_id);
        // RG8 : une activité archivée garde ses objectifs, on le signale
        setActivity(current?.name ?? (old ? `${old.name} (activité archivée)` : ''));
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Chargement impossible.'));
  }, [id]);
  useFocusEffect(load);

  const abandon = async () => {
    if (!confirming) return setConfirming(true);
    setBusy(true);
    try {
      setObjective(await abandonObjective(id));
      setConfirming(false);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Abandon impossible. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/objectifs'));

  if (!objective) {
    return (
      <Screen>
        <Header title="Objectif" icon="chevron-left" onPress={back} />
        {error ? <Text style={styles.centerText}>{error}</Text> : <ActivityIndicator color={C.ink} style={styles.loader} />}
      </Screen>
    );
  }

  const o = objective;
  const main = mainProgress(o);
  const running = o.status === 'en_cours';
  const once = o.type === 'une_fois';
  const gap = o.projected_date ? daysBetween(o.projected_date, o.end_date) : null;
  const daysLeft = Math.max(daysBetween(todayISO(), o.end_date) + 1, 1);

  // Avance ou retard : seulement pour un objectif cumulé, par rapport à la cible du jour
  const rhythme = running && !once ? buildRhythmeMessage(o, daysLeft) : null;
  const isLateOnTarget = !!rhythme && o.sessions_count > 0 && !rhythme.ahead;
  const upcoming = isUpcoming(o);

  return (
    <Screen>
      <Header title="Objectif" icon="chevron-left" onPress={back} />
      <ScrollView contentContainerStyle={styles.content}>
        <View>
          <Text style={styles.h1}>{o.name}</Text>
          <Text style={styles.sub}>{[activity, periodText(o)].filter(Boolean).join(' · ')}</Text>
        </View>

        {rhythme && (
          <View
            style={[
              styles.alert,
              o.sessions_count === 0 ? styles.alertLate : rhythme.ahead ? styles.alertAhead : styles.alertLate,
            ]}
            accessibilityRole="alert"
          >
            <Text style={[styles.alertTitle, (o.sessions_count === 0 || !rhythme.ahead) && styles.alertTitleLate]}>
              {upcoming
                ? 'À venir'
                : o.sessions_count === 0
                ? 'À ce rythme'
                : rhythme.ahead
                ? 'En avance sur la cible du jour'
                : 'En retard sur la cible du jour'}
            </Text>
            {rhythme.lines.map((line, i) => (
              <Text key={i} style={styles.alertText}>{line}</Text>
            ))}
          </View>
        )}

        <View style={styles.dark}>
          <View style={styles.rowBetween}>
            <Text style={styles.darkLabel}>AVANCEMENT</Text>
            <StatusBadge objective={o} onDark />
          </View>
          {once ? (
            <View style={styles.onceList}>
              {o.progress_by_metric.map((m) => (
                <View key={`${m.name}-${m.unit}`}>
                  <Text style={styles.darkLabel2}>
                    {m.name} · cible {m.direction === 'max' ? '≤' : '≥'} {num(m.target_value)} {m.unit}
                  </Text>
                  <Text style={styles.darkValue}>
                    {m.missing === null ? 'Aucune séance' : `Meilleur ${num(m.current_value)} ${m.unit}`}
                  </Text>
                  {m.missing !== null && (
                    <Text style={[styles.darkLabel2, m.reached && styles.lime]}>
                      {m.reached ? 'Cible réussie' : `Il manque ${num(m.missing)} ${m.unit}`}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          ) : o.progress_by_metric.length > 1 ? (
            <View>
              {o.progress_by_metric.map((m) => (
                <Text key={`${m.name}-${m.unit}`} style={styles.darkValue}>
                  {m.name} : {amount(m.current_value, m.unit)} / {amount(m.target_value, m.unit)} {m.unit}
                </Text>
              ))}
            </View>
          ) : main && (
            <Text style={styles.big}>
              {amount(main.current, main.unit)} <Text style={styles.bigUnit}>/ {amount(main.target, main.unit)} {main.unit}</Text>
            </Text>
          )}
          <ProgressBar value={o.progress} onDark />
          {running && once ? (
            <Text style={styles.darkLabel2}>
              {o.metrics.length > 1 ? 'Toutes les cibles dans la même séance' : 'La meilleure séance de la période'}
            </Text>
          ) : upcoming ? (
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.darkLabel2}>Début</Text>
                <Text style={styles.darkValue}>{longDate(o.start_date)}</Text>
              </View>
              <View style={styles.right}>
                <Text style={styles.darkLabel2}>Durée</Text>
                <Text style={styles.darkValue}>{daysBetween(o.start_date, o.end_date) + 1} jours</Text>
              </View>
            </View>
          ) : running ? (
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.darkLabel2}>Atteinte prévue</Text>
                <Text style={[styles.darkValue, gap !== null && gap >= 0 && styles.lime]}>
                  {o.projected_date ? longDate(o.projected_date) : '—'}
                </Text>
              </View>
              <View style={styles.right}>
                <Text style={styles.darkLabel2}>{gap === null || gap >= 0 ? 'Marge' : 'Retard'}</Text>
                <Text style={styles.darkValue}>{gap === null ? '—' : `${Math.abs(gap)} jour${Math.abs(gap) > 1 ? 's' : ''}`}</Text>
              </View>
            </View>
          ) : (
            <Text style={styles.darkLabel2}>{o.progress} % de la cible</Text>
          )}
        </View>

        {once ? (
          <OnceCharts objective={o} />
        ) : (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Tendance</Text>
            {o.metrics.length > 1 ? <Text style={styles.sub}>% d’avancement</Text> : main && <Text style={styles.sub}>Cumul en {main.unit}</Text>}
          </View>
          {o.points.length === 0 ? (
            <Text style={styles.empty}>La courbe apparaîtra après votre première séance.</Text>
          ) : (
            <TrendChart objective={o} />
          )}
        </View>
        )}
        <Text style={styles.sub}>
          {o.sessions_count === 0
            ? "Aucune séance dans la période pour l'instant."
            : `Calculé sur ${o.sessions_count === 1 ? 'la séance' : `les ${o.sessions_count} séances`} de la période uniquement.`}
        </Text>
        {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      </ScrollView>

      {running && (
        <View style={styles.footer}>
          {isLateOnTarget && <Button label="Ajouter une séance" onPress={() => router.push({ pathname: '/new-session', params: { activity: o.activity_id } })} />}
          <View style={styles.actions}>
            <View style={styles.flex}>
              <Button outline label="Modifier" onPress={() => router.push({ pathname: '/objectif/nouveau', params: { id: o.id } })} />
            </View>
            <Pressable style={styles.link} onPress={abandon} disabled={busy} accessibilityRole="button">
              {busy ? <ActivityIndicator color={C.ink} /> : (
                <Text style={styles.linkTxt}>{confirming ? "Confirmer l'abandon" : 'Abandonner'}</Text>
              )}
            </Pressable>
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loader: { marginTop: 40 },
  centerText: { textAlign: 'center', color: C.mute, marginTop: 40, paddingHorizontal: 24 },
  content: { padding: 24, gap: 16 },
  h1: { fontSize: 24, fontWeight: '800', color: C.ink },
  sub: { fontSize: 13, color: C.mute, marginTop: 2 },
  alert: { borderLeftWidth: 3, paddingLeft: 12, gap: 4 },
  alertLate: { borderLeftColor: C.ink },
  alertAhead: { borderLeftColor: '#5CB85C' },
  alertTitle: { fontSize: 14, fontWeight: '700', color: '#5CB85C' },
  alertTitleLate: { color: C.ink },
  alertText: { fontSize: 13, color: '#4A4D4A' },
  dark: { backgroundColor: C.ink, borderRadius: 22, padding: 18, gap: 12 },
  onceList: { gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  right: { alignItems: 'flex-end' },
  darkLabel: { fontSize: 11, letterSpacing: 1.2, fontWeight: '700', color: '#B9BCC0' },
  darkLabel2: { fontSize: 13, color: '#B9BCC0' },
  big: { fontSize: 40, fontWeight: '800', color: '#FFF' },
  bigUnit: { fontSize: 16, fontWeight: '500', color: '#FFF' },
  darkValue: { fontSize: 20, fontWeight: '800', color: '#FFF', marginTop: 2 },
  lime: { color: C.lime },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16, backgroundColor: '#FFF' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: C.ink },
  empty: { color: C.mute, fontSize: 14, marginTop: 12 },
  error: { color: '#C62828', fontSize: 13 },
  footer: { padding: 24, paddingTop: 8, gap: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  link: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 52 },
  linkTxt: { fontSize: 16, fontWeight: '700', color: C.ink, textDecorationLine: 'underline' },
});
