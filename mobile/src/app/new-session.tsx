// Écran "/new-session" : créer ou modifier une séance
import { useLocalSearchParams, useRouter } from 'expo-router';
import NewSession from '../screens/NewSession';

export default function NewSessionPage() {
  const router = useRouter();
  const params = useLocalSearchParams<{ log?: string }>();
  const log = params.log ? JSON.parse(params.log) : undefined;

  const nav = (name: string, logArg?: any) => {
    if (name === 'journal') router.replace('/journal');
    else if (name === 'session') router.replace({ pathname: '/session', params: { log: JSON.stringify(logArg) } });
    else if (name === 'metrics') router.push({ pathname: '/activite/[id]/metriques', params: { id: logArg._id } });
    else if (name === 'activities') router.push('/activites');
    else router.replace('/journal');
  };
  return <NewSession log={log} nav={nav} />;
}
