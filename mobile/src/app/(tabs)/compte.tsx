// Onglet « Profil » ("/compte") : hub Profil de la maquette (données, confidentialité, déconnexion, suppression).
import * as FileSystem from 'expo-file-system/legacy';
import { Redirect, router, useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/Notice';
import { TextField } from '../../components/ui/TextField';
import { accountApi, ApiError, type User } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ageFromBirthDate } from '../../lib/profile';
import { colors, radius, spacing } from '../../lib/theme';
import { passwordError, PASSWORD_HINT } from '../../lib/validation';
import { getActivities, getChosenActivityIds } from '../../services/activities';

const REMINDERS_KEY = 'reminders_enabled';

export default function AccountScreen() {
  const { user, loading } = useAuth();

  if (loading) return <SafeAreaView style={styles.loading}><ActivityIndicator color={colors.dark} /></SafeAreaView>;
  if (!user) return <Redirect href="/login" />;
  return <AccountHub key={user.id} user={user} />;
}

function initials(user: User): string {
  const source = user.first_name?.trim() || user.email;
  return source.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('');
}

function profileSummary(user: User): string {
  const parts = [
    user.birth_date ? `${ageFromBirthDate(user.birth_date)} ans` : null,
    user.height ? `${user.height} cm` : null,
    user.weight ? `${user.weight} kg` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'À compléter';
}

function AccountHub({ user }: { user: User }) {
  const { signOut } = useAuth();
  const [activityCount, setActivityCount] = useState<number | null>(null);
  const [reminders, setReminders] = useState(false);
  const [exportPicker, setExportPicker] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [passwordModal, setPasswordModal] = useState(false);
  const [deleteModal, setDeleteModal] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // L'onglet reste monté : le nombre d'activités est relu à chaque retour sur le Profil
  useFocusEffect(useCallback(() => {
    Promise.all([getActivities(), getChosenActivityIds().catch(() => [] as string[])])
      .then(([list, chosen]) => setActivityCount(list.filter((a) => a.user_id !== null || chosen.includes(a.id)).length))
      .catch(() => setActivityCount(null));
  }, []));

  useEffect(() => {
    SecureStore.getItemAsync(REMINDERS_KEY).then((value) => setReminders(value === '1'));
  }, []);

  const toggleReminders = async (value: boolean) => {
    setReminders(value);
    await SecureStore.setItemAsync(REMINDERS_KEY, value ? '1' : '0').catch(() => {});
  };

  const exportData = async (format: 'json' | 'csv') => {
    setExportPicker(false);
    setExporting(true);
    setError('');
    try {
      const content = await accountApi.exportData(format);
      const uri = `${FileSystem.cacheDirectory}mes-donnees.${format}`;
      await FileSystem.writeAsStringAsync(uri, content);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: format === 'json' ? 'application/json' : 'text/csv' });
      } else {
        setMessage(`Export ${format.toUpperCase()} enregistré sur l'appareil.`);
      }
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Export impossible. Vérifiez votre connexion et réessayez.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.identity}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{initials(user)}</Text></View>
          <View style={styles.identityText}>
            <Text style={styles.name}>{user.first_name || 'Sportif'}</Text>
            <Text style={styles.email}>{user.email}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Row label="Profil sportif" value={profileSummary(user)} onPress={() => router.push('/profil')} />
          <Separator />
          <Row label="Mes activités" value={activityCount !== null ? String(activityCount) : ''} onPress={() => router.push('/activites')} />
          <Separator />
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowLabel}>Rappels de fréquence</Text>
              <Text style={styles.rowHint}>Si une fréquence cible n’est pas tenue</Text>
            </View>
            <Switch
              value={reminders}
              onValueChange={toggleReminders}
              trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor={colors.card}
              accessibilityLabel="Rappels de fréquence"
            />
          </View>
        </View>

        <Text style={styles.section}>Données et confidentialité</Text>
        <View style={styles.card}>
          <Row
            label={exporting ? 'Export en cours…' : 'Exporter mes données'}
            value="CSV · JSON"
            onPress={() => setExportPicker(true)}
            disabled={exporting}
          />
          <Separator />
          <Row label="Consentement données de santé" value={user.health_data_consent ? 'Accordé' : 'Non accordé'} />
          <Separator />
          <Row label="Mot de passe" onPress={() => setPasswordModal(true)} />
        </View>

        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        {message ? <Notice title={message} /> : null}

        <View style={styles.actions}>
          <Pressable onPress={async () => { await signOut(); router.replace('/'); }} accessibilityRole="button" style={styles.action}>
            <Text style={styles.actionText}>Se déconnecter</Text>
          </Pressable>
          <Pressable onPress={() => setDeleteModal(true)} accessibilityRole="button" style={styles.action}>
            <Text style={styles.deleteText}>Supprimer mon compte et mes données</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Choix du format d'export */}
      <Modal visible={exportPicker} transparent animationType="fade" onRequestClose={() => setExportPicker(false)}>
        <Pressable style={styles.overlay} onPress={() => setExportPicker(false)}>
          <View style={styles.dialog} accessibilityViewIsModal>
            <Text style={styles.dialogTitle}>Exporter mes données</Text>
            <Button title="JSON — toutes mes données" variant="accent" onPress={() => exportData('json')} />
            <Button title="CSV — mes séances" variant="outline" onPress={() => exportData('csv')} />
          </View>
        </Pressable>
      </Modal>

      <PasswordModal visible={passwordModal} onClose={() => setPasswordModal(false)} />
      <DeleteModal visible={deleteModal} onClose={() => setDeleteModal(false)} />
    </SafeAreaView>
  );
}

function Row({ label, value, hint, onPress, disabled }: { label: string; value?: string; hint?: string; onPress?: () => void; disabled?: boolean }) {
  return (
    <Pressable style={styles.row} onPress={onPress} disabled={!onPress || disabled} accessibilityRole={onPress ? 'button' : undefined}>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue} numberOfLines={1}>{value}</Text> : null}
      {onPress ? <Text style={styles.chevron}>›</Text> : null}
    </Pressable>
  );
}

const Separator = () => <View style={styles.separator} />;

/** Changement de mot de passe : le backend révoque toutes les sessions, on déconnecte ensuite. */
function PasswordModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { signOut } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const close = () => { if (!saving) { setCurrent(''); setNext(''); setConfirm(''); setError(''); onClose(); } };

  const submit = async () => {
    setError('');
    const invalid = passwordError(next);
    if (!current) return setError('Saisissez votre mot de passe actuel.');
    if (invalid) return setError(invalid);
    if (next !== confirm) return setError('La confirmation ne correspond pas au nouveau mot de passe.');
    setSaving(true);
    try {
      await accountApi.changePassword(current, next);
      await signOut();
      router.replace('/login');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Modification impossible. Réessayez.');
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text style={styles.dialogTitle}>Mot de passe</Text>
          <Text style={styles.dialogHint}>Toutes vos sessions seront fermées après le changement.</Text>
          <TextField label="Mot de passe actuel" secureTextEntry value={current} onChangeText={setCurrent} editable={!saving} />
          <TextField label="Nouveau mot de passe" hint={PASSWORD_HINT} secureTextEntry value={next} onChangeText={setNext} editable={!saving} />
          <TextField label="Confirmer le nouveau mot de passe" secureTextEntry value={confirm} onChangeText={setConfirm} editable={!saving} />
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
          <Button title="Modifier" onPress={submit} loading={saving} />
          <Button title="Annuler" variant="outline" onPress={close} disabled={saving} />
        </View>
      </View>
    </Modal>
  );
}

/** Archivage du compte (décision produit : données conservées, restauration par admin). */
function DeleteModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const close = () => { if (!saving) { setPassword(''); setError(''); onClose(); } };

  const submit = async () => {
    setError('');
    if (!password) return setError('Saisissez votre mot de passe pour confirmer.');
    setSaving(true);
    try {
      await accountApi.deleteAccount(password);
      await signOut();
      router.replace('/');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Suppression impossible. Réessayez.');
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text style={styles.dialogTitle}>Supprimer mon compte</Text>
          <Text style={styles.dialogHint}>
            Votre compte sera désactivé et vos données conservées. Un administrateur peut le restaurer.
          </Text>
          <TextField label="Mot de passe" secureTextEntry value={password} onChangeText={setPassword} editable={!saving} />
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
          <Button title="Confirmer la suppression" onPress={submit} loading={saving} />
          <Button title="Annuler" variant="outline" onPress={close} disabled={saving} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', padding: spacing(6), gap: spacing(5) },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing(4) },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 22, fontWeight: '700', color: colors.text },
  identityText: { gap: spacing(1), flexShrink: 1 },
  name: { fontSize: 22, fontWeight: '800', color: colors.text },
  email: { fontSize: 14, color: colors.textMuted },
  card: { backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: spacing(4) },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: colors.textMuted, marginTop: spacing(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(2), paddingVertical: spacing(4), minHeight: 56 },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { fontSize: 15, fontWeight: '500', color: colors.text },
  rowHint: { fontSize: 12, color: colors.textMuted },
  rowValue: { fontSize: 14, color: colors.textMuted, flexShrink: 1 },
  chevron: { fontSize: 22, color: colors.textMuted },
  separator: { height: 1, backgroundColor: colors.border },
  actions: { gap: spacing(3), marginTop: spacing(2) },
  action: { minHeight: 44, justifyContent: 'center' },
  actionText: { fontSize: 15, fontWeight: '600', color: colors.text },
  deleteText: { fontSize: 15, fontWeight: '600', color: colors.danger },
  error: { fontSize: 14, color: colors.danger, lineHeight: 20 },
  overlay: { flex: 1, justifyContent: 'center', backgroundColor: '#00000066', padding: spacing(6) },
  dialog: { width: '100%', maxWidth: 380, alignSelf: 'center', backgroundColor: colors.background, padding: spacing(5), borderRadius: radius.md, gap: spacing(3) },
  dialogTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  dialogHint: { fontSize: 13, lineHeight: 19, color: colors.textMuted },
});
