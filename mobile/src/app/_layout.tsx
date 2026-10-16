import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

// Mise en page racine : chaque fichier de src/app/ devient un écran de cette pile.
export default function RootLayout() {
  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style="auto" />
    </>
  );
}
