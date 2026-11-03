import { Link, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { TextField } from '../components/ui/TextField';
import { authApi } from '../lib/api';
import { colors, spacing } from '../lib/theme';
import { emailError } from '../lib/validation';

/** Mot de passe oublié (B4) : demande d'un lien de réinitialisation valable 30 minutes. */
export default function ForgotPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    const address = email.trim();
    const invalid = emailError(address);
    setError(invalid);
    if (invalid) return;

    setLoading(true);
    try {
      // L'API répond pareil que le compte existe ou non : on affiche toujours la confirmation
      await authApi.forgotPassword(address);
      setSentTo(address);
    } catch {
      setError('Envoi impossible. Vérifiez votre connexion et réessayez.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <ScreenHeader />

        <View style={styles.heading}>
          <Text style={styles.title}>Mot de passe oublié</Text>
          <Text style={styles.subtitle}>
            Indiquez votre e-mail : vous recevrez un lien pour en choisir un nouveau.
          </Text>
        </View>

        <TextField
          label="E-mail"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          error={error}
        />
        <Button title="Envoyer le lien" onPress={onSubmit} loading={loading} />

        {sentTo ? <Notice title={`Lien envoyé à ${sentTo}`} message="Il reste valable 30 minutes." /> : null}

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
