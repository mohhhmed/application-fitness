/** Contexte d'authentification : tokens dans SecureStore, état user en mémoire. */

import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { setToken, setTokenRefresher } from '../services/api';
import { authApi, updateProfile, type ProfileUpdate, type TokenPair, type User } from './api';

const KEYS = { access: 'access_token', refresh: 'refresh_token' } as const;

type AuthState = {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: { email: string; firstName: string; password: string; consent: boolean }) => Promise<void>;
  signOut: () => Promise<void>;
  saveProfile: (input: ProfileUpdate) => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

async function storeTokens(tokens: TokenPair) {
  await SecureStore.setItemAsync(KEYS.access, tokens.access_token);
  await SecureStore.setItemAsync(KEYS.refresh, tokens.refresh_token);
  setToken(tokens.access_token); // envoyé ensuite par tous les appels de services/api.ts
}

async function clearTokens() {
  setToken(null);
  await SecureStore.deleteItemAsync(KEYS.access).catch(() => {});
  await SecureStore.deleteItemAsync(KEYS.refresh).catch(() => {});
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Jeton expiré pendant l'utilisation : refresh token -> nouveau couple de jetons.
    setTokenRefresher(async () => {
      try {
        const refresh = await SecureStore.getItemAsync(KEYS.refresh);
        if (!refresh) throw new Error('Pas de session');
        const tokens = await authApi.refresh(refresh);
        await storeTokens(tokens);
        return tokens.access_token;
      } catch {
        await clearTokens();
        setUser(null);
        return null;
      }
    });

    // Restauration de session au démarrage : refresh token -> nouvel access -> profil.
    (async () => {
      try {
        const refresh = await SecureStore.getItemAsync(KEYS.refresh);
        if (!refresh) return;
        await storeTokens(await authApi.refresh(refresh));
        setUser(await authApi.me());
      } catch {
        await clearTokens();
      } finally {
        setLoading(false);
      }
    })();

    return () => setTokenRefresher(null);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    await storeTokens(await authApi.login({ email, password }));
    setUser(await authApi.me());
  }, []);

  const signUp = useCallback(
    async (input: { email: string; firstName: string; password: string; consent: boolean }) => {
      await authApi.register({
        email: input.email,
        first_name: input.firstName,
        password: input.password,
        health_data_consent: input.consent,
      });
      await signIn(input.email, input.password);
    },
    [signIn],
  );

  const signOut = useCallback(async () => {
    const refresh = await SecureStore.getItemAsync(KEYS.refresh);
    if (refresh) await authApi.logout(refresh).catch(() => {});
    await clearTokens();
    setUser(null);
  }, []);

  const saveProfile = useCallback(async (input: ProfileUpdate) => {
    setUser(await updateProfile(input));
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut, saveProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>');
  return ctx;
}
