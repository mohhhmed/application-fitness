import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../../../components/ui/Button';
import { ScreenHeader } from '../../../components/ui/ScreenHeader';
import { TextField } from '../../../components/ui/TextField';
import { colors, radius, spacing } from '../../../lib/theme';
import { ApiError } from '../../../services/api';
import { createMetric, getMetrics, getTrackedMetrics, setTrackedMetrics, type Metric } from '../../../services/metrics';

// Écran « métriques suivies » d'une activité (route "/activite/<id>/metriques"), pour l'utilisateur connecté.
// Maquette : docs/maquettes/2-seances-activites.png, section « MÉTRIQUES SUIVIES ».
export default function ActivityMetricsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [catalog, setCatalog] = useState<Metric[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const backTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    Promise.all([getMetrics(), getTrackedMetrics(id)])
      .then(([all, tracked]) => {
        setCatalog(all);
        setSelected(tracked.map((metric) => metric.id));
      })
      .catch((e: ApiError) => setError(e.message))
      .finally(() => setLoading(false));
    return () => clearTimeout(backTimer.current);
  }, [id]);

  const toggle = (metricId: string) =>
    setSelected((current) =>
      current.includes(metricId) ? current.filter((item) => item !== metricId) : [...current, metricId],
    );

  // Crée une métrique personnelle, puis la propose déjà activée dans la liste
  const create = async () => {
    setError(null);
    try {
      const metric = await createMetric(newName, newUnit);
      setCatalog((current) => [...current, metric]);
      setSelected((current) => [...current, metric.id]);
      setNewName('');
      setNewUnit('');
    } catch (e) {
      setError((e as ApiError).message);
    }
  };

  // Enregistre, puis revient au formulaire de séance (il recharge ses champs au retour)
  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      await setTrackedMetrics(id, selected);
      setSaved(true);
      backTimer.current = setTimeout(() => router.back(), 700);
    } catch (e) {
      setError((e as ApiError).message);
      setSaving(false);
    }
  };

  const canCreate = newName.trim() !== '' && newUnit.trim() !== '';

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScreenHeader />
        <Text style={styles.title}>Métriques suivies</Text>

        {loading ? (
          <ActivityIndicator style={styles.loader} color={colors.dark} />
        ) : (
          <FlatList
            data={catalog}
            keyExtractor={(metric) => metric.id}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <View style={styles.sectionHead}>
                <Text style={styles.section}>MÉTRIQUES SUIVIES</Text>
                <Text style={styles.count}>
                  {selected.length} sur {catalog.length}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.unit}>{item.unit}</Text>
                </View>
                {item.unit_locked && (
                  <View style={styles.lock}>
                    <Icon name="lock-outline" size={14} color={colors.textMuted} />
                    <Text style={styles.lockText}>unité figée</Text>
                  </View>
                )}
                <Switch
                  value={selected.includes(item.id)}
                  onValueChange={() => toggle(item.id)}
                  trackColor={{ false: colors.border, true: colors.accent }}
                  thumbColor="#FFF"
                />
              </View>
            )}
            ListFooterComponent={
              <View style={styles.newMetric}>
                <Text style={styles.section}>NOUVELLE MÉTRIQUE</Text>
                <View style={styles.newFields}>
                  <TextField style={styles.newName} label="Nom" placeholder="ex. Gainage latéral" value={newName} onChangeText={setNewName} />
                  <TextField style={styles.newUnit} label="Unité" placeholder="ex. s" value={newUnit} onChangeText={setNewUnit} />
                </View>
                <Text style={styles.hint}>{'L’unité ne pourra plus être modifiée une fois des données saisies.'}</Text>
                <Button title="Créer la métrique" variant="outline" onPress={create} disabled={!canCreate} />
              </View>
            }
          />
        )}

        {error && (
          <View style={[styles.banner, styles.bannerError]}>
            <Icon name="alert-circle-outline" size={18} color={colors.danger} />
            <Text style={[styles.bannerText, { color: colors.danger }]}>{error}</Text>
          </View>
        )}
        {saved && (
          <View style={[styles.banner, styles.bannerOk]}>
            <Icon name="check-circle-outline" size={18} color={colors.dark} />
            <Text style={styles.bannerText}>Métriques enregistrées</Text>
          </View>
        )}

        <Button title="Enregistrer" variant="accent" onPress={save} loading={saving} disabled={loading || saved} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, paddingHorizontal: spacing(6), paddingTop: spacing(4), paddingBottom: spacing(4), gap: spacing(4) },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  loader: { flex: 1 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing(2) },
  section: { fontSize: 11, letterSpacing: 1.2, fontWeight: '600', color: colors.textMuted },
  count: { fontSize: 12, color: colors.textMuted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingVertical: spacing(3),
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowText: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  unit: { fontSize: 12, color: colors.textMuted },
  lock: { flexDirection: 'row', alignItems: 'center', gap: spacing(1) },
  lockText: { fontSize: 12, color: colors.textMuted },
  newMetric: { marginTop: spacing(6), gap: spacing(3) },
  newFields: { flexDirection: 'row', gap: spacing(3) },
  newName: { flex: 2 },
  newUnit: { flex: 1 },
  hint: { fontSize: 12, color: colors.textMuted },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing(2), padding: spacing(3), borderRadius: radius.md },
  bannerError: { backgroundColor: '#FBEAEA' },
  bannerOk: { backgroundColor: '#EEF8D0' },
  bannerText: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
});
