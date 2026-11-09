// Client HTTP unique : tous les écrans appellent l'API via la fonction `api()`.

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

// Jeton de session : renseigné par lib/auth.tsx (setToken après la connexion).
let token: string | null = null;

export function setToken(newToken: string | null) {
  token = newToken;
}

// Appelé quand l'API répond 401 (jeton expiré) : renvoie un nouveau jeton, ou null si la session est finie.
let refresher: (() => Promise<string | null>) | null = null;
let pendingRefresh: Promise<string | null> | null = null;

export function setTokenRefresher(newRefresher: (() => Promise<string | null>) | null) {
  refresher = newRefresher;
}

// Plusieurs requêtes peuvent échouer en même temps : un seul renouvellement pour toutes.
function refreshToken(): Promise<string | null> {
  pendingRefresh ??= refresher!().finally(() => (pendingRefresh = null));
  return pendingRefresh;
}

// Erreur renvoyée par l'API : `message` contient le "detail" envoyé par FastAPI.
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    // Réseau coupé ou serveur injoignable : message clair plutôt qu'un crash
    throw new ApiError(0, 'Connexion au serveur impossible. Vérifiez votre connexion et réessayez.');
  }
  if (response.status === 401 && token && retry && refresher) {
    // Jeton expiré : on le renouvelle une fois, puis on rejoue la requête
    if (await refreshToken()) return api<T>(path, options, false);
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    // FastAPI renvoie un texte, ou une liste d'erreurs de validation (422)
    const first = Array.isArray(body?.detail) ? body.detail[0]?.msg : body?.detail;
    const detail = typeof first === 'string' ? first.replace('Value error, ', '') : 'Erreur inattendue';
    throw new ApiError(response.status, detail);
  }
  return body as T;
}

/** Variante de api() pour les réponses texte (export CSV). */
export async function apiText(path: string, options: RequestInit = {}, retry = true): Promise<string> {
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, 'Connexion au serveur impossible. Vérifiez votre connexion et réessayez.');
  }
  if (response.status === 401 && token && retry && refresher) {
    if (await refreshToken()) return apiText(path, options, false);
  }
  const body = await response.text();

  if (!response.ok) {
    let detail = 'Erreur inattendue';
    try {
      const parsed = JSON.parse(body);
      const first = Array.isArray(parsed?.detail) ? parsed.detail[0]?.msg : parsed?.detail;
      if (typeof first === 'string') detail = first.replace('Value error, ', '');
    } catch {
      /* réponse non JSON */
    }
    throw new ApiError(response.status, detail);
  }
  return body;
}

// --- Appels par ressource (ajouter les vôtres ici, ou dans un fichier par ressource) ---

export type Health = { status: string; database: string };

export const getHealth = () => api<Health>('/health');

export { API_URL };
