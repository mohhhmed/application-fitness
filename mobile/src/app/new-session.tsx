// Écran "/new-session" : créer ou modifier une séance
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { useAuth } from '../lib/auth';
import NewSession from '../screens/NewSession';

export default function NewSessionPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const params = useLocalSearchParams<{ log?: string; activity?: string }>();
  const log = params.log ? JSON.parse(params.log) : undefined;

  const nav = (name: string, logArg?: any) => {
    if (name === 'journal') { if (router.canGoBack()) router.back(); else router.replace('/journal'); }
    else if (name === 'session') router.replace({ pathname: '/session', params: { log: JSON.stringify(logArg) } });
    else if (name === 'metrics') router.push({ pathname: '/activite/[id]/metriques', params: { id: logArg._id } });
    else if (name === 'activities') router.push('/activites');
    else router.replace('/journal');
  };
  if (loading) return null;
  if (!user) return <Redirect href="/" />;
  return <NewSession log={log} activityId={params.activity} nav={nav} />;
}
