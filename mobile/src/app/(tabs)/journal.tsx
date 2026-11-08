// Onglet « Accueil » : Journal des séances (carte 7 – sprint 2)
import { useRouter } from 'expo-router';

import Journal from '../../screens/Journal';

export default function JournalPage() {
  const router = useRouter();

  const nav = (name: string, log?: any) => {
    if (name === 'new') router.push({ pathname: '/new-session', params: log ? { log: JSON.stringify(log) } : {} });
    else if (name === 'session') router.push({ pathname: '/session', params: { log: JSON.stringify(log) } });
    else if (name === 'activities') router.navigate('/activites');
    else router.replace('/journal');
  };
  return <Journal nav={nav} />;
}
