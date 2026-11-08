/** Appels d'authentification. Le client HTTP commun est dans services/api.ts. */

import { api, apiText } from '../services/api';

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
  health_data_consent: boolean;
  birth_date: string | null;
  sex: string | null;
  height: number | null;
  weight: number | null;
  level: string | null;
  chosen_activity_ids: string[];
};

export type ProfileUpdate = Partial<Pick<User, 'birth_date' | 'sex' | 'height' | 'weight' | 'level' | 'chosen_activity_ids'>>;

export const updateProfile = (input: ProfileUpdate) =>
  api<User>('/users/me', { method: 'PATCH', body: JSON.stringify(input) });

const post = <T>(path: string, body: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body) }, false);

export const authApi = {
  register: (input: { email: string; first_name: string; password: string; health_data_consent: boolean }) =>
    post<User>('/auth/register', input),

  login: (input: { email: string; password: string }) => post<TokenPair>('/auth/login', input),

  refresh: (refreshToken: string) => post<TokenPair>('/auth/refresh', { refresh_token: refreshToken }),

  logout: (refreshToken: string) => post<void>('/auth/logout', { refresh_token: refreshToken }),

  // Mot de passe oublié (B4) : réponse identique que le compte existe ou non
  forgotPassword: (email: string) => post<{ detail: string }>('/auth/forgot-password', { email }),

  resetPassword: (token: string, password: string) =>
    post<{ detail: string }>('/auth/reset-password', { token, password }),

  // Utilise le jeton enregistré par setToken() (voir lib/auth.tsx)
  me: () => api<User>('/users/me'),
};

// Gestion du compte (B28) : mot de passe, export RGPD, archivage
export const accountApi = {
  changePassword: (currentPassword: string, newPassword: string) =>
    api<{ detail: string }>('/users/me/password', {
      method: 'POST',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    }),

  exportData: (format: 'json' | 'csv') => apiText(`/users/me/export?format=${format}`),

  deleteAccount: (password: string) =>
    api<{ detail: string }>('/users/me', { method: 'DELETE', body: JSON.stringify({ password }) }),
};
