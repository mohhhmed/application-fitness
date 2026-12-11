/** Affichage des objectifs : libellés, dates et nombres en français. */
import type { Objective } from '../services/objectives';

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MONTHS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const parts = (iso: string) => iso.slice(0, 10).split('-').map(Number) as [number, number, number];

// « 2026-10-27 » -> « 27 oct. »
export const shortDate = (iso: string) => {
  const [, m, d] = parts(iso);
  return `${d} ${MONTHS[m - 1]}`;
};

// « 2026-10-27 » -> « 27 octobre » (l'année n'est ajoutée que si ce n'est pas l'année en cours)
export const longDate = (iso: string) => {
  const [y, m, d] = parts(iso);
  return `${d} ${MONTHS_LONG[m - 1]}${y === new Date().getFullYear() ? '' : ` ${y}`}`;
};

// « 1 → 31 oct. 2026 »
export const periodText = (o: Pick<Objective, 'start_date' | 'end_date'>) => {
  const [ys, ms, ds] = parts(o.start_date);
  const [ye, me, de] = parts(o.end_date);
  const start = ms === me && ys === ye ? `${ds}` : `${ds} ${MONTHS[ms - 1]}${ys === ye ? '' : ` ${ys}`}`;
  return `${start} → ${de} ${MONTHS[me - 1]} ${ye}`;
};

// 8.25 -> « 8,3 »
export const num = (value: number) => String(Math.round(value * 10) / 10).replace('.', ',');

// Écart en jours entre deux dates ISO (b - a)
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / 86400000);
const ymd = (iso: string): [number, number, number] => {
  const [y, m, d] = parts(iso);
  return [y, m - 1, d];
};

// Date du jour au format ISO local (AAAA-MM-JJ)
export const todayISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

// « 15/03/2026 » <-> « 2026-03-15 »
export const frToISO = (fr: string) => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fr.trim());
  if (!match) return null;
  const [, d, m, y] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d));
  if (date.getMonth() !== Number(m) - 1) return null;
  return `${y}-${m}-${d}`;
};
export const isoToFr = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
export const addDays = (iso: string, days: number) => {
  const [y, m, d] = parts(iso);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
};

// Objectif en cours dont la période n'a pas encore commencé
export const isUpcoming = (o: Pick<Objective, 'status' | 'start_date'>) => o.status === 'en_cours' && o.start_date > todayISO();

// Phrase courte sous un objectif en cours : début à venir, meilleure séance (en une fois) ou rythme (cumulé)
export function paceText(o: Objective) {
  if (isUpcoming(o)) return `Commence le ${longDate(o.start_date)}`;
  if (o.type === 'une_fois') {
    const text = metricsText(o);
    return o.sessions_count ? text.charAt(0).toUpperCase() + text.slice(1) : 'Aucune séance pour l’instant';
  }
  if (!o.projected_date) return o.sessions_count ? 'Pas encore de rythme mesurable' : 'Aucune séance pour l’instant';
  return o.late ? `En retard : au rythme actuel, atteint le ${shortDate(o.projected_date)}` : `Atteinte prévue le ${shortDate(o.projected_date)}`;
}

// Un nombre de séances s'affiche entier (2,3 séances n'a pas de sens)
export const amount = (value: number, unit: string) =>
  unit === 'séances' ? String(Math.round(value)) : num(value);

// Badge d'état : libellé et style (clair, sombre ou néon)
export function statusBadge(o: Objective): { label: string; tone: 'outline' | 'dark' | 'lime' } {
  if (o.status === 'atteint') return { label: 'Atteint', tone: 'lime' };
  if (o.status === 'echoue') return { label: 'Pas atteint', tone: 'dark' };
  if (o.status === 'abandonne') return { label: 'Abandonné', tone: 'outline' };
  if (isUpcoming(o)) return { label: 'À venir', tone: 'outline' };
  // En une fois, ou avant la première séance : pas d'avance ni de retard
  if (o.type === 'une_fois' || o.sessions_count === 0) return { label: 'En cours', tone: 'outline' };

  // Cumulé : En retard / En avance selon l'écart avec la cible du jour
  const isLate = o.day_targets.length > 0 ? o.day_targets.some((t) => t.gap < 0) : o.late;
  return isLate ? { label: 'En retard', tone: 'dark' } : { label: 'En avance', tone: 'lime' };
}

// En une fois : « Distance : meilleur 4 km, il manque 1 km »
const onceText = (m: Objective['progress_by_metric'][number], many: boolean) => {
  const label = many ? `${m.name} : ` : '';
  if (m.missing === null) return `${label}${m.direction === 'max' ? '≤' : '≥'} ${num(m.target_value)} ${m.unit}`;
  if (m.reached) return `${label}${num(m.current_value)} ${m.unit}, cible réussie`;
  return `${label}meilleur ${num(m.current_value)} ${m.unit}, il manque ${num(m.missing)} ${m.unit}`;
};

// Avancement de chaque métrique : « 25 / 50 km · 25 / 50 kcal » (en une fois : meilleure séance et ce qu'il manque)
export const metricsText = (o: Objective) =>
  o.type === 'une_fois'
    ? o.progress_by_metric.map((m) => onceText(m, o.progress_by_metric.length > 1)).join(' · ')
    : o.progress_by_metric.map((m) => `${num(m.current_value)} / ${num(m.target_value)} ${m.unit}`).join(' · ');

// Avancement de la métrique principale : « 62 / 100 km »
export function mainProgress(o: Objective) {
  const metric = o.progress_by_metric[0];
  return metric ? { current: metric.current_value, target: metric.target_value, unit: metric.unit } : null;
}
