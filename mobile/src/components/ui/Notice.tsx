import { StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '../../lib/theme';

type Props = {
  title: string;
  message?: string;
  /** success = barre lime (confirmation), error = barre rouge. */
  tone?: 'success' | 'error';
};

/** Encadré de confirmation ou d'erreur avec barre verticale (maquette « Lien envoyé à … »). */
export function Notice({ title, message, tone = 'success' }: Props) {
  return (
    <View
      style={[styles.wrapper, { borderLeftColor: tone === 'success' ? colors.accent : colors.danger }]}
      accessibilityRole="alert"
    >
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { borderLeftWidth: 3, paddingLeft: spacing(4), paddingVertical: spacing(1), gap: spacing(1) },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  message: { fontSize: 14, color: colors.textMuted },
});
