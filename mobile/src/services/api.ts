// Client HTTP unique : tous les écrans appellent l'API via la fonction `api()`.

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

// Jeton de session : sera renseigné par la partie authentification (setToken après la connexion).
let token: string | null = null;

export function setToken(newToken: string | null) {
  token = newToken;
}

// Erreur renvoyée par l'API : `message` contient le "detail" envoyé par FastAPI.
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const body = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    const detail = typeof body?.detail === 'string' ? body.detail : 'Erreur inattendue';
    throw new ApiError(response.status, detail);
  }
  return body as T;
}

// --- Appels par ressource (ajouter les vôtres ici, ou dans un fichier par ressource) ---

export type Health = { status: string; database: string };

export const getHealth = () => api<Health>('/health');

export { API_URL };
