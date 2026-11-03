import type { ProfileUpdate, User } from './api';

export type ProfileForm = { birthDate: string; sex: string; height: string; weight: string; level: string };
export type ProfileErrors = Partial<Record<keyof ProfileForm, string>>;

export const LEVELS = [
  { value: 'beginner', label: 'Débutant', hint: 'Pour démarrer ou reprendre une activité sportive.' },
  { value: 'intermediate', label: 'Intermédiaire', hint: 'Pratique régulière depuis plus de 6 mois.' },
  { value: 'advanced', label: 'Confirmé', hint: 'Pratique régulière et entraînement soutenu.' },
] as const;

export const SEXES = [
  { value: '', label: 'Non renseigné' },
  { value: 'female', label: 'Femme' },
  { value: 'male', label: 'Homme' },
  { value: 'other', label: 'Autre' },
] as const;

export function birthDateToISO(input: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (date.getFullYear() !== Number(year) || date.getMonth() + 1 !== Number(month) || date.getDate() !== Number(day)) return null;
  return `${year}-${month}-${day}`;
}

export function ageFromBirthDate(birthDate: string | null, today = new Date()): string {
  if (!birthDate) return '';
  const [year, month, day] = birthDate.split('-').map(Number);
  if (!year || !month || !day) return '';
  const birthdayPending = today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day);
  return String(today.getFullYear() - year - Number(birthdayPending));
}

export function profileForm(user: User): ProfileForm {
  const level = LEVELS.find((item) => item.value === user.level || item.label.toLowerCase() === user.level?.toLowerCase());
  const sex = SEXES.find((item) => item.value === user.sex || item.label.toLowerCase() === user.sex?.toLowerCase());
  return {
    birthDate: user.birth_date ? user.birth_date.split('-').reverse().join('/') : '',
    sex: sex?.value ?? user.sex ?? '',
    height: user.height == null ? '' : String(user.height),
    weight: user.weight == null ? '' : String(user.weight),
    level: level?.value ?? user.level ?? '',
  };
}

export function validateProfile(form: ProfileForm, today = new Date()): ProfileErrors {
  const errors: ProfileErrors = {};
  if (form.birthDate.trim()) {
    const iso = birthDateToISO(form.birthDate);
    const now = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    if (!iso) errors.birthDate = 'Indiquez une date valide au format JJ/MM/AAAA.';
    else if (iso > now || Number(ageFromBirthDate(iso, today)) > 120) {
      errors.birthDate = 'La date doit être passée et correspondre à un âge de 120 ans maximum.';
    }
  }
  for (const [field, min, max, unit] of [['height', 30, 300, 'cm'], ['weight', 1, 700, 'kg']] as const) {
    const value = form[field].trim().replace(',', '.');
    if (value && (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(Number(value)) || Number(value) < min || Number(value) > max)) {
      errors[field] = `Indiquez une valeur entre ${min} et ${max} ${unit}.`;
    }
  }
  return errors;
}

export function profilePatch(form: ProfileForm, user: User): ProfileUpdate {
  const initial = profileForm(user);
  const patch: ProfileUpdate = {};
  if (form.birthDate.trim() !== initial.birthDate) patch.birth_date = birthDateToISO(form.birthDate);
  for (const field of ['height', 'weight'] as const) {
    const value = form[field].trim() ? Number(form[field].replace(',', '.')) : null;
    if (value !== (user[field] ?? null)) patch[field] = value;
  }
  for (const field of ['sex', 'level'] as const) {
    if (form[field] !== initial[field]) patch[field] = form[field] || null;
  }
  return patch;
}
