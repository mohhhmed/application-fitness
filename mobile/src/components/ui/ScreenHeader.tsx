import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '../../lib/theme';

type Props = {
  /** Étape courante et total, ex. { current: 1, total: 3 } — affiche la barre de progression. */
  step?: { current: number; total: number };
  onBack?: () => void;
};

/** En-tête d'écran : bouton retour + indicateur de progression optionnel. */
export function ScreenHeader({ step, onBack }: Props) {
  return (
    <View style={styles.wrapper}>
      <Pressable
        // Ouvert depuis un lien (ex. réinitialisation) : pas d'écran précédent, on revient à la connexion
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/login')))}
        style={styles.back}
        accessibilityRole="button"
        accessibilityLabel="Retour"
      >
        <Text style={styles.backIcon}>‹</Text>
      </Pressable>
      {step && (
        <View style={styles.stepBlock}>
          <Text style={styles.stepLabel}>
            ÉTAPE {step.current} SUR {step.total}
          </Text>
          <View style={styles.track}>
            <View style={[styles.fill, { flex: step.current / step.total }]} />
            <View style={{ flex: 1 - step.current / step.total }} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing(4) },
  back: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backIcon: { fontSize: 24, color: colors.text, marginTop: -2 },
  stepBlock: { gap: spacing(2) },
  stepLabel: { fontSize: 11, letterSpacing: 1.2, color: colors.textMuted, fontWeight: '600' },
  track: { flexDirection: 'row', height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { backgroundColor: colors.dark },
});
