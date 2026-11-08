import { Link, Redirect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { useAuth } from '../lib/auth';
import { colors, radius, spacing } from '../lib/theme';

/** Écran d'accueil (visiteur) : argumentaire + accès inscription/connexion. Connecté : le journal. */
export default function WelcomeScreen() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <View style={[styles.safe, styles.center]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (user) return <Redirect href="/journal" />;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Text style={styles.logo}>
          Chiron <Text style={styles.logoAccent}>Track</Text>
        </Text>

        <View style={styles.progressCard}>
          <Text style={styles.cardLabel}>COURSE · OBJECTIF 100 KM</Text>
          <Text style={styles.cardValue}>
            62 <Text style={styles.cardUnit}>/ 100 km</Text>
          </Text>
          <View style={styles.track}>
            <View style={styles.trackFill} />
          </View>
          <Text style={styles.cardHint}>Au rythme actuel, objectif atteint le 27 octobre.</Text>
        </View>

        <View style={styles.hero}>
          <Text style={styles.heroTitle}>Chaque séance compte. Voyez-le.</Text>
          <Text style={styles.heroSub}>Suivez vos progrès. Atteignez vos objectifs.</Text>
        </View>

        <View style={styles.actions}>
          <Link href="/register" asChild>
            <Button title="Créer mon compte" variant="accent" onPress={() => {}} />
          </Link>
          <Link href="/login" asChild>
            <Button title="J'ai déjà un compte" variant="outlineDark" onPress={() => {}} />
          </Link>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.dark },
  center: { alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, padding: spacing(6), justifyContent: 'space-between' },
  logo: { fontSize: 24, fontWeight: '800', color: '#FFF' },
  logoAccent: { color: colors.accent },
  progressCard: {
    backgroundColor: '#131922',
    borderRadius: radius.md,
    padding: spacing(5),
    gap: spacing(2),
  },
  cardLabel: { fontSize: 11, letterSpacing: 1.2, color: colors.textMutedOnDark, fontWeight: '600' },
  cardValue: { fontSize: 44, fontWeight: '800', color: '#FFF' },
  cardUnit: { fontSize: 16, fontWeight: '400', color: colors.textMutedOnDark },
  track: { height: 6, borderRadius: 3, backgroundColor: '#2A323D', overflow: 'hidden' },
  trackFill: { width: '62%', height: '100%', backgroundColor: colors.accent },
  cardHint: { fontSize: 12, color: colors.textMutedOnDark },
  hero: { gap: spacing(3) },
  heroTitle: { fontSize: 34, fontWeight: '800', color: '#FFF', lineHeight: 40 },
  heroSub: { fontSize: 16, color: colors.textMutedOnDark },
  actions: { gap: spacing(3) },
});
