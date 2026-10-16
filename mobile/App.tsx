import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

type ApiStatus = 'chargement' | 'ok' | 'injoignable';

export default function App() {
  const [status, setStatus] = useState<ApiStatus>('chargement');

  useEffect(() => {
    fetch(`${API_URL}/health`)
      .then((res) => setStatus(res.ok ? 'ok' : 'injoignable'))
      .catch(() => setStatus('injoignable'));
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Application Fitness</Text>
      <Text>API ({API_URL}) : {status}</Text>
      <StatusBar style="auto" />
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
