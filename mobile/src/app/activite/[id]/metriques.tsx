import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth';
import { ApiError } from '../../../services/api';
import { createMetric, getMetrics, getTrackedMetrics, setTrackedMetrics, type Metric } from '../../../services/metrics';
import { Button, C, Field, Header, Screen } from '../../../ui';

// Écran « métriques suivies » d'une activité (route "/activite/<id>/metriques"), pour l'utilisateur connecté.
// Maquette : docs/maquettes/2-seances-activites.png, écran « Nouvelle activité » (MÉTRIQUES SUIVIES, NOUVELLE MÉTRIQUE).
/** Attend la session restaurée avant d'appeler l'API (ouverture directe par un lien). */
export default function ActivityMetricsRoute() {
  const { user, loading } = useAuth();
  if (loading) return <Screen><ActivityIndicator color={C.ink} style={{ marginTop: 40 }} /></Screen>;
  if (!user) return <Redirect href="/" />;
  return <ActivityMetricsScreen />;
}

function ActivityMetricsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [catalog, setCatalog] = useState<Metric[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getMetrics(), getTrackedMetrics(id)])
      .then(([all, tracked]) => {
        setCatalog(all);
        setSelected(tracked.map((metric) => metric.id));
      })
      .catch((e: ApiError) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const toggle = (metricId: string) =>
    setSelected((current) =>
      current.includes(metricId) ? current.filter((item) => item !== metricId) : [...current, metricId],
    );

  // Enregistre (en créant d'abord la nouvelle métrique si elle est saisie), puis revient au formulaire de séance
  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      let ids = selected;
      if (name.trim() || unit.trim()) {
        const created = await createMetric(name.trim(), unit.trim());
        ids = [...ids, created.id];
      }
      await setTrackedMetrics(id, ids);
      router.back();
    } catch (e) {
      setError((e as ApiError).message);
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Header title="Métriques suivies" icon="chevron-left" onPress={() => router.back()} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {error && (
          <View style={styles.error}>
            <Icon name="alert-circle" size={20} color={C.ink} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {loading ? (
          <ActivityIndicator style={styles.flex} color={C.ink} />
        ) : (
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.sectionHead}>
              <Text style={styles.caps}>MÉTRIQUES SUIVIES</Text>
              <Text style={styles.hint}>
                {selected.length} sur {catalog.length}
              </Text>
            </View>
            <View style={styles.card}>
              {catalog.map((item, index) => (
                <View key={item.id} style={[styles.row, index > 0 && styles.rowLine]}>
                  <View style={styles.flex}>
                    <Text style={styles.metricName}>{item.name}</Text>
                    <Text style={styles.hint}>{item.user_id ? `${item.unit} · personnalisée` : item.unit}</Text>
                  </View>
                  {item.unit_locked && (
                    <View style={styles.lock}>
                      <Icon name="lock-outline" size={14} color={C.mute} />
                      <Text style={styles.hint}>unité figée</Text>
                    </View>
                  )}
                  <Switch
                    value={selected.includes(item.id)}
                    onValueChange={() => toggle(item.id)}
                    trackColor={{ false: C.soft, true: C.ink }}
                    thumbColor={selected.includes(item.id) ? C.lime : '#FFF'}
                    ios_backgroundColor={C.soft}
                  />
                </View>
              ))}
            </View>

            <Text style={[styles.caps, styles.newHead]}>NOUVELLE MÉTRIQUE</Text>
            <View style={styles.newRow}>
              <Field style={styles.nameField} label="Nom" value={name} onChangeText={setName} placeholder="ex. Gainage latéral" suffix={undefined} error={false} />
              <Field style={styles.unitField} label="Unité" value={unit} onChangeText={setUnit} placeholder="ex. s" suffix={undefined} error={false} />
            </View>
            <Text style={styles.hint}>L&apos;unité ne pourra plus être modifiée une fois des données saisies.</Text>
          </ScrollView>
        )}

        <View style={styles.foot}>
          <Button label={saving ? 'Enregistrement…' : 'Enregistrer'} disabled={loading || saving} outline={false} onPress={save} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 24, marginTop: 8 },
  errorText: { flex: 1, fontSize: 14, fontWeight: '700', color: C.ink },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  caps: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: C.mute },
  hint: { fontSize: 13, color: C.mute },
  card: { borderRadius: 20, borderWidth: 1, borderColor: C.line, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowLine: { borderTopWidth: 1, borderTopColor: C.soft },
  metricName: { fontSize: 15, fontWeight: '700', color: C.ink },
  lock: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  newHead: { marginTop: 24, marginBottom: 8 },
  newRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  nameField: { flex: 1.6 },
  unitField: { flex: 1 },
  foot: { paddingHorizontal: 24, paddingBottom: 24, paddingTop: 8 },
});
