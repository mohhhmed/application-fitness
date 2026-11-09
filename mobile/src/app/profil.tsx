import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../components/ui/Button';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { TextField } from '../components/ui/TextField';
import { type User } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { useAuth } from '../lib/auth';
import { LEVELS, SEXES, ageFromBirthDate, birthDateToISO, profileForm, profilePatch, validateProfile, type ProfileErrors, type ProfileForm } from '../lib/profile';
import { colors, radius, spacing } from '../lib/theme';

export default function ProfileScreen() {
  const { user, loading } = useAuth();
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();

  if (loading) return <SafeAreaView style={styles.loading}><ActivityIndicator color={colors.dark} /></SafeAreaView>;
  if (!user) return <Redirect href="/login" />;
  return <ProfileEditor key={user.id} user={user} onboarding={onboarding === '1'} />;
}

function ProfileEditor({ user, onboarding }: { user: User; onboarding: boolean }) {
  const { saveProfile } = useAuth();
  const [form, setForm] = useState(() => profileForm(user));
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sexPicker, setSexPicker] = useState(false);
  const selectedLevel = LEVELS.find((level) => level.value === form.level);
  const sexLabel = SEXES.find((sex) => sex.value === form.sex)?.label ?? form.sex;

  const change = (field: keyof ProfileForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setError('');
    setSaved(false);
  };

  const submit = async () => {
    const invalid = validateProfile(form);
    setErrors(invalid);
    setError('');
    setSaved(false);
    if (Object.keys(invalid).length) return;
    setSaving(true);
    try {
      const patch = profilePatch(form, user);
      if (Object.keys(patch).length) await saveProfile(patch);
      if (onboarding) router.replace('/onboarding-activites');
      else setSaved(true);
    } catch (cause) {
      setError(errorMessage(cause, 'Enregistrement impossible. Vérifiez votre connexion et réessayez.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View>
            <ScreenHeader
              step={onboarding ? { current: 2, total: 3 } : undefined}
              onBack={() => { if (!saving) { if (router.canGoBack()) router.back(); else router.replace('/compte'); } }}
            />
            {onboarding && (
              <Pressable style={styles.skip} disabled={saving} onPress={() => router.replace('/onboarding-activites')} accessibilityRole="button">
                <Text style={styles.skipText}>Passer</Text>
              </Pressable>
            )}
          </View>

          <View style={styles.heading}>
            <Text style={styles.title}>Votre profil sportif</Text>
            <Text style={styles.subtitle}>Modifiable à tout moment depuis votre profil.</Text>
          </View>

          <TextField label="Date de naissance" placeholder="JJ/MM/AAAA" hint="Votre âge est calculé automatiquement."
            value={form.birthDate} onChangeText={(value) => change('birthDate', value)}
            error={errors.birthDate} editable={!saving} maxLength={10} />

          <View style={styles.row}>
            <TextField style={styles.field} label="Âge" suffix="ans" editable={false}
              value={validateProfile(form).birthDate ? '' : ageFromBirthDate(birthDateToISO(form.birthDate))} />
            <View style={styles.field}>
              <Text style={styles.label}>Sexe</Text>
              <Pressable style={styles.select} onPress={() => setSexPicker(true)} disabled={saving}
                accessibilityRole="button" accessibilityLabel={`Sexe : ${sexLabel}`} accessibilityState={{ expanded: sexPicker }}>
                <Text style={styles.selectText} numberOfLines={1}>{sexLabel}</Text>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.row}>
            <TextField style={styles.field} label="Taille" suffix="cm" keyboardType="decimal-pad"
              value={form.height} onChangeText={(value) => change('height', value)} error={errors.height} editable={!saving} maxLength={7} />
            <TextField style={styles.field} label="Poids" suffix="kg" keyboardType="decimal-pad"
              value={form.weight} onChangeText={(value) => change('weight', value)} error={errors.weight} editable={!saving} maxLength={7} />
          </View>

          <View style={styles.heading}>
            <Text style={styles.label}>Niveau</Text>
            <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel="Niveau sportif">
              {LEVELS.map((level) => (
                <Pressable key={level.value} style={[styles.segment, form.level === level.value && styles.selectedSegment]}
                  disabled={saving} onPress={() => change('level', form.level === level.value ? '' : level.value)}
                  accessibilityRole="radio" accessibilityState={{ checked: form.level === level.value }} accessibilityLabel={level.label}>
                  <Text style={[styles.segmentText, form.level === level.value && styles.selectedText]}>{level.label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.hint}>{selectedLevel?.hint ?? (form.level ? `Niveau actuel : ${form.level}` : 'Choisissez le niveau qui vous correspond.')}</Text>
          </View>

          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
          {saved ? <Text style={styles.success} accessibilityLiveRegion="polite">Votre profil a bien été enregistré.</Text> : null}

          <View style={styles.footer}>
            {!onboarding && <Button title="Mes activités" variant="outline" disabled={saving} onPress={() => router.push('/activites')} />}
            <Button title={onboarding ? 'Continuer' : 'Enregistrer les modifications'} onPress={submit} loading={saving} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={sexPicker} transparent animationType="fade" onRequestClose={() => setSexPicker(false)}>
        <Pressable style={styles.overlay} onPress={() => setSexPicker(false)} accessibilityLabel="Fermer le choix du sexe">
          <View style={styles.dialog} accessibilityViewIsModal>
            <Text style={styles.dialogTitle}>Sexe</Text>
            {SEXES.map((sex) => (
              <Pressable key={sex.value} style={[styles.option, form.sex === sex.value && styles.selectedSegment]}
                accessibilityRole="radio" accessibilityState={{ checked: form.sex === sex.value }}
                onPress={() => { change('sex', sex.value); setSexPicker(false); }}>
                <Text style={styles.selectText}>{sex.label}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', padding: spacing(6), gap: spacing(6) },
  heading: { gap: spacing(2) },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
  row: { flexDirection: 'row', gap: spacing(3), alignItems: 'flex-start' },
  field: { flex: 1, minWidth: 0, gap: spacing(1.5) },
  label: { fontSize: 14, fontWeight: '500', color: colors.text },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing(2), minHeight: 54,
    paddingHorizontal: spacing(4), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card },
  selectText: { fontSize: 15, color: colors.text, flexShrink: 1 },
  chevron: { fontSize: 25, color: colors.text },
  segments: { flexDirection: 'row', backgroundColor: colors.border, padding: spacing(1), borderRadius: radius.sm },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: radius.sm, paddingHorizontal: spacing(1) },
  selectedSegment: { backgroundColor: colors.card },
  segmentText: { fontSize: 12, color: colors.textMuted },
  selectedText: { color: colors.text, fontWeight: '600' },
  hint: { fontSize: 12, lineHeight: 18, color: colors.textMuted },
  skip: { position: 'absolute', top: 0, right: 0, minHeight: 44, paddingHorizontal: spacing(2), justifyContent: 'center' },
  skipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  footer: { marginTop: 'auto', paddingTop: spacing(8), gap: spacing(3) },
  error: { fontSize: 14, color: colors.danger, lineHeight: 20 },
  success: { fontSize: 14, color: colors.text, borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: spacing(3), lineHeight: 20 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#00000066', padding: spacing(6) },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: colors.background, padding: spacing(5), borderRadius: radius.md, gap: spacing(2) },
  dialogTitle: { fontSize: 20, fontWeight: '700', color: colors.text, marginBottom: spacing(2) },
  option: { padding: spacing(4), minHeight: 48, borderRadius: radius.sm },
});
