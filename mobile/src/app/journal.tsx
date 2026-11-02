// Écran "/journal" : Journal des séances (carte 7 – sprint 2), réservé à l'utilisateur connecté
import { Redirect, useRouter } from 'expo-router';

import { useAuth } from '../lib/auth';
import Journal from '../screens/Journal';

export default function JournalPage() {
  const router = useRouter();
  const { user } = useAuth();
  if (!user) return <Redirect href="/" />;

  const nav = (name: string, log?: any) => {
    if (name === 'new') router.push({ pathname: '/new-session', params: log ? { log: JSON.stringify(log) } : {} });
    else if (name === 'session') router.push({ pathname: '/session', params: { log: JSON.stringify(log) } });
    else if (name === 'profile') router.push('/welcome');
    else if (name === 'activities') router.push('/activites');
    else router.replace('/journal');
  };
  return <Journal nav={nav} />;
}
