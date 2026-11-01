import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colors, radius } from '../../lib/theme';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'accent' | 'outline' | 'outlineDark';
  loading?: boolean;
  disabled?: boolean;
};

/** Bouton principal de l'app (accent = lime, primary = noir, outline = bordure). */
export function Button({ title, onPress, variant = 'primary', loading, disabled }: Props) {
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        (pressed || off) && { opacity: off ? 0.5 : 0.85 },
      ]}
      accessibilityRole="button"
    >
      {loading ? (
        <ActivityIndicator color={variant === 'accent' ? colors.dark : '#FFF'} />
      ) : (
        <Text style={[styles.label, variant === 'accent' && { color: colors.dark }, variant === 'outline' && { color: colors.text }, variant === 'outlineDark' && { color: '#FFF' }]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    height: 56,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.dark },
  accent: { backgroundColor: colors.accent },
  outline: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  outlineDark: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#3A424D' },
  label: { color: '#FFF', fontSize: 16, fontWeight: '600' },
});
