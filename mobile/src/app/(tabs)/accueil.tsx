import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../../lib/auth';
import { colors, spacing } from '../../lib/theme';

/** Onglet « Accueil ». Le tableau de bord (B24) vient compléter cet écran. */
export default function HomeScreen() {
  const { user } = useAuth();
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.content}>
        <Text style={styles.title}>Bonjour{user?.first_name ? ` ${user.first_name}` : ''}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing(6) },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
});
