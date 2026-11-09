/** Filet de sécurité global : un crash d'écran affiche un message et propose de réessayer,
 * au lieu de fermer l'application. */
import { Component, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '../lib/theme';

type State = { crashed: boolean };

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { crashed: false };

  static getDerivedStateFromError(): State {
    return { crashed: true };
  }

  componentDidCatch(error: Error) {
    // Point d'entrée unique pour un futur rapport d'erreurs (Sentry, etc.)
    console.error('[ErrorBoundary]', error);
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <View style={styles.screen}>
        <Text style={styles.title}>Un problème est survenu</Text>
        <Text style={styles.message}>
          L&apos;écran n&apos;a pas pu s&apos;afficher. Vous pouvez réessayer ; si le problème persiste, relancez l&apos;application.
        </Text>
        <Pressable style={styles.button} onPress={() => this.setState({ crashed: false })} accessibilityRole="button">
          <Text style={styles.buttonText}>Réessayer</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: spacing(8), gap: spacing(4) },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  message: { fontSize: 15, lineHeight: 22, color: colors.textMuted, textAlign: 'center' },
  button: { backgroundColor: colors.dark, borderRadius: radius.md, paddingVertical: spacing(4), paddingHorizontal: spacing(8), marginTop: spacing(2) },
  buttonText: { color: '#FFF', fontSize: 16, fontWeight: '600' },
});
