import { useState } from 'react';
import { StatusBar } from 'react-native';
import Journal from './src/screens/Journal';
import NewSession from './src/screens/NewSession';
import Session from './src/screens/Session';

// Navigation minimale : nav('journal') → nav('new') → nav('new', log) pour modifier → nav('session', log)
export default function App() {
  const [route, setRoute] = useState<{ name: string; log?: any }>({ name: 'journal' });
  const nav = (name: string, log?: any) => setRoute({ name, log });
  return (
    <>
      <StatusBar barStyle="dark-content" />
      {route.name === 'new' ? (
        <NewSession log={route.log} nav={nav} />
      ) : route.name === 'session' ? (
        <Session log={route.log} nav={nav} />
      ) : (
        <Journal nav={nav} />
      )}
    </>
  );
}
