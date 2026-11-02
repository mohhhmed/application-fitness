import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, FlatList, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { ApiError } from '../../../services/api';
import { Header, Screen } from '../../../ui';
import { createMetric, getMetrics, getTrackedMetrics, setTrackedMetrics, type Metric } from '../../../services/metrics';

// Écran « métriques suivies » d'une activité (route "/activite/<id>/metriques"), pour l'utilisateur connecté.
export default function ActivityMetricsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [catalog, setCatalog] = useState<Metric[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('');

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

  // Crée une métrique personnelle, puis la propose déjà cochée dans la liste
  const create = () =>
    createMetric(newName, newUnit)
      .then((metric) => {
        setCatalog((current) => [...current, metric]);
        setSelected((current) => [...current, metric.id]);
        setNewName('');
        setNewUnit('');
        setMessage(`« ${metric.name} » créée : pense à enregistrer`);
      })
      .catch((error: ApiError) => setMessage(error.message));

  const save = () =>
    setTrackedMetrics(id, selected)
      .then(() => router.back()) // retour au formulaire de séance, qui affiche les nouveaux champs
      .catch((error: ApiError) => setMessage(error.message));

  return (
    <Screen>
      <Header title="Métriques suivies" icon="close" onPress={() => router.back()} />
      <View style={styles.container}>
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
      <Text style={styles.subtitle}>Créer ma propre métrique</Text>
      <View style={styles.row}>
        <TextInput style={[styles.input, styles.name]} placeholder="Nom (ex. Pompes)" value={newName} onChangeText={setNewName} />
        <TextInput style={[styles.input, styles.unit]} placeholder="Unité" value={newUnit} onChangeText={setNewUnit} />
        <Button title="Créer" onPress={create} disabled={!newName.trim() || !newUnit.trim()} />
      </View>
      {message && <Text>{message}</Text>}
      <Button title="Enregistrer" onPress={save} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', padding: 24, gap: 12 },
  subtitle: { fontSize: 16, fontWeight: 'bold' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 6, padding: 8 },
  name: { flex: 2, marginRight: 8 },
  unit: { flex: 1, marginRight: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
});
