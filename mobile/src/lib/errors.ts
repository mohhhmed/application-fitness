/** Traduit une erreur attrapée en message lisible pour l'utilisateur. */

import { ApiError } from '../services/api';

export function errorMessage(cause: unknown, fallback = 'Une erreur est survenue. Réessayez.'): string {
  if (cause instanceof ApiError) return cause.message;
  return fallback;
}
