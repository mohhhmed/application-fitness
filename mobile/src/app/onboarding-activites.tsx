import { Redirect, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../components/ui/Button';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { TextField } from '../components/ui/TextField';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors, radius, spacing } from '../lib/theme';
import { createActivity, getActivities, type SportActivity } from '../services/activities';

const ICONS: [RegExp, string][] = [
  [/course|run/i, 'run'], [/natation|nage|swim/i, 'swim'], [/musculation|gym/i, 'dumbbell'],
  [/vélo|velo|cycle|bike/i, 'bike'], [/yoga|mobilit/i, 'yoga'], [/randonn|hike|trail/i, 'hiking'],
];
const iconFor = (name: string): keyof typeof Icon.glyphMap =>
  (ICONS.find(([re]) => re.test(name))?.[1] ?? 'run') as keyof typeof Icon.glyphMap;

/** Étape 3/3 : choix des activités favorites, affichées ensuite sur l'accueil. */
export default function OnboardingActivitiesScreen() {
  const { user, loading, saveProfile } = useAuth();
  const [activities, setActivities] = useState<SportActivity[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    getActivities()
      .then((list) => {
        setActivities(list);
        setSelected((current) => current.filter((id) => list.some((a) => a.id === id)));
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Chargement impossible.'));
  }, []);

  const count = selected.length;
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((a) => a !== id) : [...current, id]));

  const onCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    try {
      const activity = await createActivity(name);
      setActivities((current) => [...current, activity]);
      setSelected((current) => [...current, activity.id]);
      setNewName('');
      setError('');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Création impossible.');
    }
  };

  const submit = async () => {
    if (!count) {
      setError('Choisissez au moins une activité, ou utilisez « Plus tard ».');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await saveProfile({ favorite_activity_ids: selected });
      router.replace('/journal');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Enregistrement impossible. Réessayez.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SafeAreaView style={styles.center}><ActivityIndicator color={colors.dark} /></SafeAreaView>;
  if (!user) return <Redirect href="/login" />;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View>
          <ScreenHeader step={{ current: 3, total: 3 }} />
          <Pressable style={styles.skip} disabled={saving} onPress={() => router.replace('/journal')} accessibilityRole="button">
            <Text style={styles.skipText}>Plus tard</Text>
          </Pressable>
        </View>
        <View style={styles.heading}>
          <Text style={styles.title}>Vos activités</Text>
          <Text style={styles.subtitle}>Elles apparaîtront sur votre accueil.</Text>
        </View>
        {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
        <View style={styles.grid}>
          {activities.map((activity) => {
            const on = selectedSet.has(activity.id);
            return (
              <Pressable
                key={activity.id}
                style={[styles.tile, on && styles.tileOn]}
                onPress={() => toggle(activity.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={activity.name}
              >
                <View style={styles.iconBox}>
                  <Icon name={iconFor(activity.name)} size={24} color={colors.text} />
                </View>
                {on && (
                  <View style={styles.badge}>
                    <Icon name="check" size={14} color={colors.dark} />
                  </View>
                )}
                <Text style={styles.tileName} numberOfLines={2}>{activity.name}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.create}>
          <TextField label="Créer une activité personnelle" value={newName} onChangeText={setNewName} onSubmitEditing={onCreate} />
          <Pressable onPress={onCreate} accessibilityRole="button" disabled={!newName.trim()}>
            <Text style={[styles.createLink, !newName.trim() && { opacity: 0.4 }]}>+ Créer</Text>
          </Pressable>
        </View>

        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

        <View style={styles.footer}>
          <Button title={`Commencer avec ${count} activité${count > 1 ? 's' : ''}`} onPress={submit} loading={saving} disabled={!count} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, padding: spacing(6), gap: spacing(5), maxWidth: 520, width: '100%', alignSelf: 'center' },
  heading: { gap: spacing(1) },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 14, color: colors.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3) },
  tile: { width: '47%', aspectRatio: 1.35, backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.border, padding: spacing(3), justifyContent: 'space-between' },
  tileOn: { borderColor: colors.dark, borderWidth: 1.5 },
  iconBox: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: spacing(3), right: spacing(3), width: 20, height: 20, borderRadius: 10,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  tileName: { fontSize: 14, fontWeight: '600', color: colors.text },
  create: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  createLink: { fontSize: 13, fontWeight: '700', color: colors.text },
  skip: { position: 'absolute', top: 0, right: 0, minHeight: 44, paddingHorizontal: spacing(2), justifyContent: 'center' },
  skipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  footer: { marginTop: 'auto', paddingTop: spacing(4) },
  error: { fontSize: 14, color: colors.danger },
});
