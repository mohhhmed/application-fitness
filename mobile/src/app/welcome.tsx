import { Redirect } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../components/ui/Button';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { useAuth } from '../lib/auth';
import { colors, spacing } from '../lib/theme';

/** Écran Profil temporaire (onglet « Profil » du journal) : compte connecté + déconnexion. Carte 5 au prochain sprint. */
export default function HomeScreen() {
  const { user, signOut } = useAuth();
  if (!user) return <Redirect href="/" />;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <ScreenHeader fallback="/journal" />
        <View style={styles.content}>
          <Text style={styles.title}>Bienvenue{user?.first_name ? ` ${user.first_name}` : ''}</Text>
          <Text style={styles.sub}>Connecté en tant que {user?.email}</Text>
          <Button title="Se déconnecter" variant="outline" onPress={signOut} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, padding: spacing(6) },
  content: { flex: 1, justifyContent: 'center', gap: spacing(5) },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  sub: { fontSize: 14, color: colors.textMuted },
});
