/** Appels d'authentification. Le client HTTP commun est dans services/api.ts. */

import { api } from '../services/api';

export { ApiError, API_URL } from '../services/api';

export type TokenPair = {
  access_token: string;
  refresh_token: string;
  token_type: string;
};

export type User = {
  id: string;
  email: string;
  first_name: string | null;
  role: 'sportif' | 'admin';
  is_active: boolean;
};

const post = <T>(path: string, body: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body) }, false);

export const authApi = {
  register: (input: { email: string; first_name: string; password: string; health_data_consent: boolean }) =>
    post<User>('/auth/register', input),

  login: (input: { email: string; password: string }) => post<TokenPair>('/auth/login', input),

  refresh: (refreshToken: string) => post<TokenPair>('/auth/refresh', { refresh_token: refreshToken }),

  logout: (refreshToken: string) => post<void>('/auth/logout', { refresh_token: refreshToken }),

  // Utilise le jeton enregistré par setToken() (voir lib/auth.tsx)
  me: () => api<User>('/users/me'),
};
