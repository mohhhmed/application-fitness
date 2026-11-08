import { Redirect, Tabs } from 'expo-router';

import { TabBar } from '../../components/TabBar';
import { useAuth } from '../../lib/auth';

/** Espace connecté : navigation par onglets (maquette). */
export default function TabsLayout() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Redirect href="/" />;

  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="accueil" />
      <Tabs.Screen name="activites" />
      <Tabs.Screen name="objectifs" />
      <Tabs.Screen name="compte" />
    </Tabs>
  );
}
