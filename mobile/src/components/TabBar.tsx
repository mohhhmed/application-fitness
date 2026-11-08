import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { router, type Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../lib/theme';

type IconName = keyof typeof Icon.glyphMap;
type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

// Onglets dans l'ordre (l'Accueil est le journal des séances). Le « + » du milieu ouvre une nouvelle séance.
const TABS: Record<string, { label: string; icon: IconName }> = {
  journal: { label: 'Accueil', icon: 'home-outline' },
  activites: { label: 'Activités', icon: 'heart-pulse' },
  objectifs: { label: 'Objectifs', icon: 'bullseye-arrow' },
  compte: { label: 'Profil', icon: 'account-outline' },
};

/** Barre d'onglets commune : Accueil, Activités, +, Objectifs, Profil. */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();

  const tab = (name: string, key: string, index: number) => {
    const { label, icon } = TABS[name]!;
    const focused = state.index === index;
    return (
      <Pressable key={key} style={styles.tab} onPress={() => navigateToTab(key)}
        accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label}>
        <Icon name={icon} size={25} color={focused ? colors.dark : colors.textMuted} />
        <Text style={[styles.label, focused && styles.focused]}>{label}</Text>
      </Pressable>
    );
  };

  const routes = state.routes.map((route, index) => ({ name: route.name, key: route.key, index })).filter((r) => TABS[r.name]);
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      {routes.slice(0, 2).map((r) => tab(r.name, r.key, r.index))}
      <Pressable style={styles.add} onPress={() => router.push('/new-session')}
        accessibilityRole="button" accessibilityLabel="Nouvelle séance">
        <Icon name="plus" size={30} color={colors.dark} />
      </Pressable>
      {routes.slice(2).map((r) => tab(r.name, r.key, r.index))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
    borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, paddingTop: 8,
  },
  tab: { alignItems: 'center', gap: 2, width: 64 },
  label: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  focused: { color: colors.dark, fontWeight: '700' },
  add: { width: 56, height: 56, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
