import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../../../components/ui/Button';
import { ScreenHeader } from '../../../components/ui/ScreenHeader';
import { colors, radius, spacing } from '../../../lib/theme';
import { ApiError } from '../../../services/api';
import { getMetrics, getTrackedMetrics, setTrackedMetrics, type Metric } from '../../../services/metrics';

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

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScreenHeader />
        <Text style={styles.title}>Métriques suivies</Text>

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
          />
        )}

        <Button title="Voir les statistiques" variant="outline" onPress={() => router.push(`/activite/${id}/stats`)} />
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
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing(2), padding: spacing(3), borderRadius: radius.md },
  bannerError: { backgroundColor: '#FBEAEA' },
  bannerOk: { backgroundColor: '#EEF8D0' },
  bannerText: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
});
