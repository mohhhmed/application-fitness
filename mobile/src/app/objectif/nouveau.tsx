import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../../lib/auth';
import { addDays, frToISO, isoToFr, todayISO } from '../../lib/objectives';
import { getActivities, type SportActivity } from '../../services/activities';
import { ApiError } from '../../services/api';
import { getMetrics } from '../../services/metrics';
import {
  createObjective,
  getObjective,
  SESSIONS_UNIT,
  updateObjective,
  type ObjectiveMetric,
} from '../../services/objectives';
import { Button, C, Chip, Field, Header, Screen } from '../../ui';

type Target = { name: string; unit: string };
const SESSIONS: Target = { name: 'Nombre de séances', unit: SESSIONS_UNIT };

/** Nouvel objectif ou modification (route "/objectif/nouveau?id=..."). B17, B18, B19, RG3, RG4. Maquette 3, écran 2. */
/** Attend la session restaurée avant d'appeler l'API (ouverture directe par un lien). */
export default function ObjectiveFormRoute() {
  const { user, loading } = useAuth();
  if (loading) return <Screen><ActivityIndicator color={C.ink} style={{ marginTop: 40 }} /></Screen>;
  if (!user) return <Redirect href="/" />;
  return <ObjectiveFormScreen />;
}

function ObjectiveFormScreen() {
  const { id, activity: activityParam } = useLocalSearchParams<{ id?: string; activity?: string }>();
  const [activities, setActivities] = useState<SportActivity[] | null>(null);
  const [targets, setTargets] = useState<Target[]>([SESSIONS]);
  const [activityId, setActivityId] = useState(activityParam ?? '');
  const [target, setTarget] = useState<Target | null>(null);
  const [value, setValue] = useState('');
  const [start, setStart] = useState(isoToFr(todayISO()));
  const [end, setEnd] = useState(isoToFr(addDays(todayISO(), 30)));
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([getActivities(), getMetrics(), id ? getObjective(id) : Promise.resolve(null)])
      .then(([acts, metrics, existing]) => {
        setActivities(acts);
        // Une allure ne s'additionne pas : on propose les autres métriques et le nombre de séances
        const list = [...metrics.filter((m) => m.kind !== 'pace').map((m) => ({ name: m.name, unit: m.unit })), SESSIONS];
        setTargets(list);
        if (existing) {
          const metric = existing.metrics[0];
          setActivityId(existing.activity_id);
          setTarget(list.find((t) => t.name === metric.name && t.unit === metric.unit) ?? { name: metric.name, unit: metric.unit });
          setValue(String(metric.target_value).replace('.', ','));
          setStart(isoToFr(existing.start_date));
          setEnd(isoToFr(existing.end_date));
        } else {
          setTarget(list.find((t) => t.name === 'Distance') ?? list[0] ?? SESSIONS);
          if (!activityParam && acts[0]) setActivityId(acts[0].id);
        }
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Chargement impossible.'));
  }, [id, activityParam]);

  const number = Number(value.replace(',', '.'));
  const startISO = frToISO(start);
  const endISO = frToISO(end);
  const datesError = !startISO || !endISO
    ? 'Dates au format JJ/MM/AAAA.'
    : endISO <= startISO
      ? 'La date de fin doit être postérieure à la date de début.'
      : '';
  const valid = !!activityId && !!target && number > 0 && !datesError;

  const change = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setError('');
    setConflict('');
  };

  const submit = async () => {
    if (!valid || !target || !startISO || !endISO) return;
    setSaving(true);
    setError('');
    setConflict('');
    const metrics: ObjectiveMetric[] = [{ ...target, target_value: number }];
    const body = { activity_id: activityId, start_date: startISO, end_date: endISO, metrics };
    try {
      const saved = id ? await updateObjective(id, body) : await createObjective(body);
      router.replace(`/objectif/${saved.id}`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setConflict(cause.message);
      else setError(cause instanceof ApiError ? cause.message : 'Enregistrement impossible. Vérifiez votre connexion.');
      setSaving(false);
    }
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/objectifs'));

  return (
    <Screen>
      <Header title={id ? "Modifier l'objectif" : 'Nouvel objectif'} icon="close" onPress={close} />
      {activities === null && !loadError ? (
        <ActivityIndicator color={C.ink} style={styles.loader} />
      ) : loadError ? (
        <Text style={[styles.error, styles.loader]}>{loadError}</Text>
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Activité</Text>
            {activities!.length === 0 ? (
              <Text style={styles.hint}>Aucune activité : ajoutez-en une depuis l’écran Activités.</Text>
            ) : (
              <View style={styles.chips}>
                {activities!.map((a) => (
                  <Chip key={a.id} label={a.name} on={a.id === activityId} onPress={() => change(setActivityId)(a.id)} />
                ))}
              </View>
            )}

            <Text style={styles.label}>Métrique visée</Text>
            <View style={styles.chips}>
              {targets.map((t) => (
                <Chip key={`${t.name}-${t.unit}`} label={t.name} on={t.name === target?.name && t.unit === target?.unit}
                  onPress={() => { setTarget(t); setError(''); }} />
              ))}
            </View>

            <Field label="Valeur cible" value={value} onChangeText={change(setValue)} keyboardType="decimal-pad"
              placeholder="ex. 100" suffix={target?.unit} maxLength={8} accessibilityLabel="Valeur cible" />

            <View style={styles.row}>
              <Field style={styles.flex} label="Début" value={start} onChangeText={change(setStart)}
                placeholder="JJ/MM/AAAA" maxLength={10} accessibilityLabel="Date de début" />
              <Field style={styles.flex} label="Fin" value={end} onChangeText={change(setEnd)}
                placeholder="JJ/MM/AAAA" maxLength={10} accessibilityLabel="Date de fin" />
            </View>
            {!!datesError && start.length === 10 && end.length === 10 && <Text style={styles.error}>{datesError}</Text>}

            {!!conflict && (
              <View style={styles.conflict} accessibilityRole="alert">
                <Text style={styles.conflictTitle}>Période en conflit</Text>
                <Text style={styles.conflictText}>{conflict}</Text>
              </View>
            )}
            {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
          </ScrollView>
          <View style={styles.footer}>
            {saving ? (
              <ActivityIndicator color={C.ink} />
            ) : (
              <Button label={id ? 'Enregistrer' : "Créer l'objectif"} onPress={submit} disabled={!valid} />
            )}
          </View>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loader: { marginTop: 40, textAlign: 'center' },
  content: { padding: 24, gap: 14 },
  label: { fontSize: 14, fontWeight: '600', color: C.ink },
  hint: { fontSize: 13, color: C.mute },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 12 },
  error: { color: '#C62828', fontSize: 13 },
  conflict: { borderLeftWidth: 3, borderLeftColor: C.ink, paddingLeft: 12, gap: 4 },
  conflictTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  conflictText: { fontSize: 13, color: '#4A4D4A' },
  footer: { padding: 24, paddingTop: 8 },
});
