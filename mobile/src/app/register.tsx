import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../components/ui/Button';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { TextField } from '../components/ui/TextField';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors, spacing } from '../lib/theme';

/** Inscription — étape 1/3 : identité + consentement données de santé. */
export default function RegisterScreen() {
  const { signUp } = useAuth();
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    setError('');
    if (!consent) {
      setError('Vous devez accepter l\u2019utilisation de vos données de santé.');
      return;
    }
    setLoading(true);
    try {
      await signUp({
        email: email.trim(),
        firstName: firstName.trim(),
        password,
        consent,
      });
      router.replace('/welcome');
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? 'Un compte existe déjà avec cet e-mail.' : 'Inscription impossible. Réessayez.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <ScreenHeader step={{ current: 1, total: 3 }} />

        <Text style={styles.title}>Créer un compte</Text>

        <TextField label="Prénom" value={firstName} onChangeText={setFirstName} autoCapitalize="words" />
        <TextField label="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" />
        <TextField
          label="Mot de passe"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          hint="10 caractères minimum, dont un chiffre."
        />

        <Pressable style={styles.consentRow} onPress={() => setConsent((c) => !c)} accessibilityRole="checkbox" accessibilityState={{ checked: consent }}>
          <View style={[styles.checkbox, consent && styles.checkboxOn]}>
            {consent && <Text style={styles.checkmark}>✓</Text>}
          </View>
          <Text style={styles.consentText}>
            {'J\u2019accepte que mes données de santé soient utilisées pour le suivi de mes activités. '}{' '}
            <Text style={styles.link}>Politique de confidentialité</Text>
          </Text>
        </Pressable>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.footer}>
          <Button title="Continuer" onPress={onSubmit} loading={loading} />
          <Text style={styles.switchText}>
            Déjà inscrit ?{' '}
            <Link href="/login" style={styles.link}>
              Se connecter
            </Link>
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, padding: spacing(6), gap: spacing(5) },
  title: { fontSize: 30, fontWeight: '800', color: colors.text },
  consentRow: { flexDirection: 'row', gap: spacing(3), alignItems: 'flex-start' },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkmark: { fontSize: 13, fontWeight: '800', color: colors.dark },
  consentText: { flex: 1, fontSize: 13, color: colors.text, lineHeight: 19 },
  link: { fontWeight: '700', color: colors.text },
  error: { fontSize: 13, color: colors.danger },
  footer: { marginTop: 'auto', gap: spacing(4) },
  switchText: { textAlign: 'center', fontSize: 14, color: colors.textMuted },
});
