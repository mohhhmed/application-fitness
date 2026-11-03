import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors, radius, spacing } from '../../lib/theme';

type Props = TextInputProps & {
  label: string;
  hint?: string;
  error?: string;
  suffix?: string;
};

/** Champ de formulaire avec label, œil pour les mots de passe, hint et erreur. */
export function TextField({ label, hint, error, suffix, secureTextEntry, style, ...inputProps }: Props) {
  const [hidden, setHidden] = useState(!!secureTextEntry);

  return (
    <View style={[styles.wrapper, style]}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          accessibilityLabel={label}
          {...inputProps}
          secureTextEntry={hidden}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          autoCapitalize="none"
        />
        {suffix ? <Text style={styles.hint}>{suffix}</Text> : null}
        {secureTextEntry !== undefined && (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={12} accessibilityLabel="Afficher le mot de passe">
            <Icon name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={colors.textMuted} />
          </Pressable>
        )}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing(1.5) },
  label: { fontSize: 14, fontWeight: '500', color: colors.text },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing(4),
  },
  input: { flex: 1, height: 52, fontSize: 16, color: colors.text },
  hint: { fontSize: 12, color: colors.textMuted },
  error: { fontSize: 12, color: colors.danger },
});
