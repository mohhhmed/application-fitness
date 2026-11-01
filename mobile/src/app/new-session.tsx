// Écran "/new-session" : créer ou modifier une séance
import { useLocalSearchParams } from 'expo-router';
import { useRouter } from 'expo-router';
import NewSession from '../screens/NewSession';

export default function NewSessionPage() {
  const router = useRouter();
  const params = useLocalSearchParams<{ log?: string }>();
  const log = params.log ? JSON.parse(params.log) : undefined;

  const nav = (name: string, logArg?: any) => {
    if (name === 'journal') router.replace('/');
    else if (name === 'session') router.replace({ pathname: '/session', params: { log: JSON.stringify(logArg) } });
    else router.replace('/');
  };
  return <NewSession log={log} nav={nav} />;
}
