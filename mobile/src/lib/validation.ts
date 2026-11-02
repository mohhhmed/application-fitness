/** Règles de saisie partagées par les formulaires (mêmes règles que le backend). */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_HINT = '10 caractères minimum, dont un chiffre.';

/** Message d'erreur, ou '' si l'e-mail est valide. */
export function emailError(email: string): string {
  return EMAIL_RE.test(email) ? '' : 'Adresse e-mail invalide.';
}

/** Message d'erreur, ou '' si le mot de passe respecte les règles. */
export function passwordError(password: string): string {
  if (password.length < 10) return 'Le mot de passe doit contenir au moins 10 caractères.';
  if (!/\d/.test(password)) return 'Le mot de passe doit contenir au moins un chiffre.';
  return '';
}
