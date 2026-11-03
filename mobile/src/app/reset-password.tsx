import { Link, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { TextField } from '../components/ui/TextField';
import { ApiError, authApi } from '../lib/api';
import { colors, spacing } from '../lib/theme';
import { PASSWORD_HINT, passwordError } from '../lib/validation';

/**
 * Nouveau mot de passe (B4). Ouvert depuis le lien reçu :
 * <PASSWORD_RESET_URL>?token=... (en dev avec Expo Go : exp://<HOST_IP>:8081/--/reset-password?token=...)
 */
export default function ResetPasswordScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [linkInvalid, setLinkInvalid] = useState(!token);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    const invalid = passwordError(password);
    setError(invalid);
    if (invalid || !token) return;

    setLoading(true);
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) setLinkInvalid(true);
      else if (e instanceof ApiError && e.status === 422) setError(e.message);
      else setError('Modification impossible. Vérifiez votre connexion et réessayez.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <ScreenHeader />

        <View style={styles.heading}>
          <Text style={styles.title}>Nouveau mot de passe</Text>
          <Text style={styles.subtitle}>Choisissez le mot de passe que vous utiliserez pour vous connecter.</Text>
        </View>

        {done ? (
          <>
            <Notice title="Mot de passe modifié" message="Vous pouvez vous connecter avec votre nouveau mot de passe." />
            <Button title="Se connecter" onPress={() => router.replace('/login')} />
          </>
        ) : linkInvalid ? (
          <>
            <Notice
              tone="error"
              title="Lien invalide ou expiré"
              message="Ce lien a déjà servi ou date de plus de 30 minutes. Demandez-en un nouveau."
            />
            <Button title="Demander un nouveau lien" onPress={() => router.replace('/forgot-password')} />
          </>
        ) : (
          <>
            <TextField
              label="Nouveau mot de passe"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              hint={PASSWORD_HINT}
              error={error}
            />
            <Button title="Enregistrer" onPress={onSubmit} loading={loading} />
          </>
        )}

        <Link href="/login" replace style={styles.back}>
          Retour à la connexion
        </Link>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, padding: spacing(6), gap: spacing(6) },
  heading: { gap: spacing(1.5) },
  title: { fontSize: 30, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 15, color: colors.textMuted, lineHeight: 21 },
  back: { marginTop: 'auto', textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.text },
});
