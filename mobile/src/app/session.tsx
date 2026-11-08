// Écran "/session" : détail d'une séance
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { useAuth } from '../lib/auth';
import Session from '../screens/Session';

export default function SessionPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const params = useLocalSearchParams<{ log: string }>();
  const log = JSON.parse(params.log);

  const nav = (name: string, logArg?: any) => {
    if (name === 'journal') router.replace('/journal');
    else if (name === 'new') router.push({ pathname: '/new-session', params: { log: JSON.stringify(logArg) } });
    else router.replace('/journal');
  };
  if (loading) return null;
  if (!user) return <Redirect href="/" />;
  return <Session log={log} nav={nav} />;
}
