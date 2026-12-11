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
  type Direction,
  type ObjectiveMetric,
  type ObjectiveType,
} from '../../services/objectives';
import { Button, C, Chip, Field, Header, Screen } from '../../ui';

type Target = { name: string; unit: string; kind?: string };
type Chosen = Target & { value: string; direction: Direction };
const SESSIONS: Target = { name: 'Nombre de séances', unit: SESSIONS_UNIT };

// Sens proposé par défaut : une durée ou une allure se vise au plus, le reste au moins (modifiable en une fois)
const directionOf = (t: Target): Direction => (t.kind === 'pace' || t.kind === 'duration' ? 'max' : 'min');
// Cumulé : une allure ne s'additionne pas. En une fois : toute métrique, sauf le nombre de séances.
const allowed = (t: Target, type: ObjectiveType) => (type === 'une_fois' ? t.unit !== SESSIONS_UNIT : t.kind !== 'pace');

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
  const [catalog, setCatalog] = useState<Target[]>([]);
  const [type, setType] = useState<ObjectiveType>('cumule');
  const [activityId, setActivityId] = useState(activityParam ?? '');
  const [chosen, setChosen] = useState<Chosen[]>([]);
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
        const all = [...metrics.map((m) => ({ name: m.name, unit: m.unit, kind: m.kind })), SESSIONS];
        setCatalog(all);
        const list = all.filter((t) => allowed(t, 'cumule'));
        if (existing) {
          setActivityId(existing.activity_id);
          setType(existing.type);
          setChosen(existing.metrics.map((m) => ({ name: m.name, unit: m.unit, value: String(m.target_value).replace('.', ','), direction: m.direction ?? 'min' })));
          setStart(isoToFr(existing.start_date));
          setEnd(isoToFr(existing.end_date));
        } else {
          const first = list.find((t) => t.name === 'Distance') ?? list[0] ?? SESSIONS;
          setChosen([{ ...first, value: '', direction: directionOf(first) }]);
          if (!activityParam && acts[0]) setActivityId(acts[0].id);
        }
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Chargement impossible.'));
  }, [id, activityParam]);

  // « 5:30 » (allure) -> 5,5 ; sinon un nombre
  const toNumber = (v: string) => {
    const [m, s] = v.trim().replace(',', '.').split(':');
    return s === undefined ? Number(m) : Number(m) + Number(s) / 60;
  };
  const targets = catalog.filter((t) => allowed(t, type));
  const same = (a: Target, b: Target) => a.name === b.name && a.unit === b.unit;
  const startISO = frToISO(start);
  const endISO = frToISO(end);
  const datesError = !startISO || !endISO
    ? 'Dates au format JJ/MM/AAAA.'
    : endISO <= startISO
      ? 'La date de fin doit être postérieure à la date de début.'
      : '';
  const valid = !!activityId && chosen.length > 0 && chosen.length <= 5 && chosen.every((c) => toNumber(c.value) > 0) && !datesError;

  const change = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setError('');
    setConflict('');
  };

  // Plusieurs métriques possibles : chacune compte pour une part égale de l'avancement
  const toggle = (t: Target) => {
    setChosen((list) =>
      list.some((c) => same(c, t)) ? list.filter((c) => !same(c, t)) : [...list, { ...t, value: '', direction: directionOf(t) }],
    );
    setError('');
  };
  // Changer de type garde les métriques qui restent possibles
  const chooseType = (next: ObjectiveType) => {
    if (next === type) return;
    setType(next);
    setChosen((list) => {
      const kept = list.filter((c) => allowed(c, next));
      const first = catalog.find((t) => allowed(t, next));
      return kept.length || !first ? kept : [{ ...first, value: '', direction: directionOf(first) }];
    });
    setError('');
  };
  const setDirectionOf = (t: Target) => (direction: Direction) =>
    setChosen((list) => list.map((c) => (same(c, t) ? { ...c, direction } : c)));
  const setValueOf = (t: Target) => (v: string) => {
    setChosen((list) => list.map((c) => (same(c, t) ? { ...c, value: v } : c)));
    setError('');
    setConflict('');
  };

  const submit = async () => {
    if (!valid || !startISO || !endISO) return;
    setSaving(true);
    setError('');
    setConflict('');
    const metrics: ObjectiveMetric[] = chosen.map(({ name, unit, value, direction }) => ({
      name,
      unit,
      target_value: toNumber(value),
      direction: type === 'une_fois' ? direction : 'min',
    }));
    const body = { activity_id: activityId, type, start_date: startISO, end_date: endISO, metrics };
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

            <Text style={styles.label}>Type d’objectif</Text>
            <View style={styles.chips}>
              <Chip label="Cumulé" on={type === 'cumule'} onPress={() => chooseType('cumule')} />
              <Chip label="En une fois" on={type === 'une_fois'} onPress={() => chooseType('une_fois')} />
            </View>
            <Text style={styles.hint}>
              {type === 'cumule'
                ? 'Les séances de la période s’additionnent. Ex. 100 km sur le mois.'
                : 'La cible doit être faite dans une seule séance. Ex. 100 m en 15 s.'}
            </Text>

            <Text style={styles.label}>Métriques visées</Text>
            <View style={styles.chips}>
              {targets.map((t) => (
                <Chip key={`${t.name}-${t.unit}`} label={t.name} on={chosen.some((c) => same(c, t))}
                  onPress={() => toggle(t)} />
              ))}
            </View>
            {type === 'une_fois' && chosen.length > 1 && (
              <Text style={styles.hint}>Toutes les cibles doivent être réussies dans la même séance.</Text>
            )}
            {type === 'cumule' && chosen.length > 1 && (
              <Text style={styles.hint}>
                Chaque métrique compte pour {Math.round(100 / chosen.length)} % de l’avancement et devient obligatoire dans les séances de la période.
              </Text>
            )}

            {chosen.map((c) => (
              <View key={`${c.name}-${c.unit}`} style={styles.target}>
                <Field label={chosen.length > 1 ? `Cible · ${c.name}` : 'Valeur cible'}
                  value={c.value} onChangeText={setValueOf(c)} keyboardType="numbers-and-punctuation" placeholder="ex. 100"
                  suffix={c.unit} maxLength={8} accessibilityLabel={`Valeur cible ${c.name}`} />
                {type === 'une_fois' && (
                  <View style={styles.chips} accessibilityLabel={`Sens de la cible ${c.name}`}>
                    <Chip small label="Au moins" on={c.direction === 'min'} onPress={() => setDirectionOf(c)('min')} />
                    <Chip small label="Au plus" on={c.direction === 'max'} onPress={() => setDirectionOf(c)('max')} />
                  </View>
                )}
              </View>
            ))}
            {type === 'une_fois' && (
              <Text style={styles.hint}>
                Au moins : la séance doit atteindre ou dépasser la cible (distance, charge). Au plus : elle doit rester
                dessous (durée, allure). Le choix est déjà fait selon la métrique, vous pouvez l’inverser.
              </Text>
            )}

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
  target: { gap: 8 },
  error: { color: '#C62828', fontSize: 13 },
  conflict: { borderLeftWidth: 3, borderLeftColor: C.ink, paddingLeft: 12, gap: 4 },
  conflictTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  conflictText: { fontSize: 13, color: '#4A4D4A' },
  footer: { padding: 24, paddingTop: 8 },
});
