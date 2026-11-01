import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, FlatList, StyleSheet, Switch, Text, View } from 'react-native';

import { ApiError } from '../../../services/api';
import { getMetrics, getTrackedMetrics, setTrackedMetrics, type Metric } from '../../../services/metrics';

// Écran « métriques suivies » d'une activité (route "/activite/<id>/metriques"), pour l'utilisateur connecté.
export default function ActivityMetricsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [catalog, setCatalog] = useState<Metric[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getMetrics(), getTrackedMetrics(id)])
      .then(([all, tracked]) => {
        setCatalog(all);
        setSelected(tracked.map((metric) => metric.id));
      })
      .catch((error: ApiError) => setMessage(error.message));
  }, [id]);

  const toggle = (metricId: string) =>
    setSelected((current) =>
      current.includes(metricId) ? current.filter((item) => item !== metricId) : [...current, metricId],
    );

  const save = () =>
    setTrackedMetrics(id, selected)
      .then(() => setMessage('Métriques enregistrées'))
      .catch((error: ApiError) => setMessage(error.message));

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Métriques suivies</Text>
      <FlatList
        data={catalog}
        keyExtractor={(metric) => metric.id}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text>
              {item.name} ({item.unit})
            </Text>
            <Switch value={selected.includes(item.id)} onValueChange={() => toggle(item.id)} />
          </View>
        )}
      />
      {message && <Text>{message}</Text>}
      <Button title="Enregistrer" onPress={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 24, gap: 12 },
  title: { fontSize: 22, fontWeight: 'bold' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
});
