import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../components/ui/Button';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { TextField } from '../components/ui/TextField';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors, spacing } from '../lib/theme';

/** Connexion : message d'erreur générique (sécurité B1). */
export default function LoginScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    setError('');
    setLoading(true);
    try {
      await signIn(email.trim(), password);
      router.replace('/journal');
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 401
          ? 'E-mail ou mot de passe incorrect.'
          : 'Connexion impossible. Réessayez.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <ScreenHeader />

        <View style={styles.heading}>
          <Text style={styles.title}>Connexion</Text>
          <Text style={styles.subtitle}>{'Reprenez votre suivi là où vous l\u2019avez laissé.'}</Text>
        </View>

        <TextField label="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" />
        <View style={styles.passwordBlock}>
          <TextField label="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry />
          {error ? (
            <View style={styles.errorRow}>
              <Icon name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}
          <Link
            href={{ pathname: '/forgot-password', params: email.trim() ? { email: email.trim() } : {} }}
            style={styles.forgot}
          >
            Mot de passe oublié ?
          </Link>
        </View>

        <View style={styles.footer}>
          <Button title="Se connecter" onPress={onSubmit} loading={loading} />
          <Text style={styles.switchText}>
            {'Pas encore de compte ? '}{' '}
            <Link href="/register" style={styles.link}>
              {'S\u2019inscrire'}
            </Link>
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, padding: spacing(6), gap: spacing(6) },
  heading: { gap: spacing(1.5) },
  title: { fontSize: 30, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 14, color: colors.textMuted },
  passwordBlock: { gap: spacing(2) },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.5) },
  error: { flex: 1, fontSize: 13, color: colors.danger },
  forgot: { fontSize: 13, fontWeight: '600', color: colors.text, textAlign: 'right' },
  link: { fontWeight: '700', color: colors.text },
  footer: { marginTop: 'auto', gap: spacing(4) },
  switchText: { textAlign: 'center', fontSize: 14, color: colors.textMuted },
});
