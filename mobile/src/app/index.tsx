import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { API_URL, getHealth, type Health } from '../services/api';

// Écran d'exemple (route "/") : appelle /health et affiche l'état de l'API et de la base.
export default function HomeScreen() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    getHealth()
      .then(setHealth)
      .catch(() => setError(true));
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Application Fitness</Text>
      {error && <Text>API ({API_URL}) : injoignable</Text>}
      {!error && !health && <Text>Chargement…</Text>}
      {health && (
        <Text>
          API : {health.status} · base de données : {health.database}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
  },
});
