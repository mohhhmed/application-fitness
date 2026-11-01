/** Contexte d'authentification : tokens dans SecureStore, état user en mémoire. */

import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { api, type User } from './api';

const KEYS = { access: 'access_token', refresh: 'refresh_token' } as const;

type AuthState = {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: { email: string; firstName: string; password: string; consent: boolean }) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Restauration de session au démarrage : refresh token -> nouvel access -> profil.
    (async () => {
      try {
        const refresh = await SecureStore.getItemAsync(KEYS.refresh);
        if (!refresh) return;
        const tokens = await api.refresh(refresh);
        await SecureStore.setItemAsync(KEYS.access, tokens.access_token);
        await SecureStore.setItemAsync(KEYS.refresh, tokens.refresh_token);
        setUser(await api.me(tokens.access_token));
      } catch {
        await SecureStore.deleteItemAsync(KEYS.access).catch(() => {});
        await SecureStore.deleteItemAsync(KEYS.refresh).catch(() => {});
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const storeTokens = async (tokens: { access_token: string; refresh_token: string }) => {
    await SecureStore.setItemAsync(KEYS.access, tokens.access_token);
    await SecureStore.setItemAsync(KEYS.refresh, tokens.refresh_token);
  };

  const signIn = useCallback(async (email: string, password: string) => {
    const tokens = await api.login({ email, password });
    await storeTokens(tokens);
    setUser(await api.me(tokens.access_token));
  }, []);

  const signUp = useCallback(
    async (input: { email: string; firstName: string; password: string; consent: boolean }) => {
      await api.register({
        email: input.email,
        first_name: input.firstName,
        password: input.password,
        health_data_consent: input.consent,
      });
      const tokens = await api.login({ email: input.email, password: input.password });
      await storeTokens(tokens);
      setUser(await api.me(tokens.access_token));
    },
    [],
  );

  const signOut = useCallback(async () => {
    const refresh = await SecureStore.getItemAsync(KEYS.refresh);
    if (refresh) await api.logout(refresh).catch(() => {});
    await SecureStore.deleteItemAsync(KEYS.access);
    await SecureStore.deleteItemAsync(KEYS.refresh);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>');
  return ctx;
}
