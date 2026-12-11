// Appels de l'API pour les objectifs (B17 à B23). Le client HTTP commun est dans services/api.ts.
import { api } from './api';

// Cumulé : les séances s'additionnent. En une fois : toute la cible dans une seule séance.
export type ObjectiveType = 'cumule' | 'une_fois';
// Sens d'une cible en une fois : minimum (distance, charge) ou maximum (durée, allure)
export type Direction = 'min' | 'max';

export type ObjectiveMetric = { name: string; target_value: number; unit: string; direction?: Direction };
export type ObjectiveStatus = 'en_cours' | 'atteint' | 'echoue' | 'abandonne';

/** Cible linéaire du jour et écart avec la valeur réelle (courbe cible, B27). */
export type DayTarget = {
  name: string;
  unit: string;
  day_target: number;  // valeur attendue à ce jour (target * jours_écoulés / durée totale)
  gap: number;         // current - day_target (> 0 = en avance, < 0 = en retard)
};

export type Objective = {
  id: string;
  type: ObjectiveType;
  activity_id: string;
  name: string;
  description: string | null;
  start_date: string;
  end_date: string;
  metrics: ObjectiveMetric[];
  status: ObjectiveStatus;
  progress: number; // en %
  // en une fois : current_value est la valeur de la meilleure séance, missing ce qu'il manque (vide sans séance)
  progress_by_metric: (ObjectiveMetric & { current_value: number; reached: boolean; missing: number | null })[];
  // en une fois : une entrée par séance de la période (valeur de chaque cible, dans l'ordre des métriques)
  sessions: { date: string; values: (number | null)[]; hits: boolean[]; reached: boolean }[];
  sessions_count: number;
  projected_date: string | null; // date prévue d'atteinte au rythme actuel
  late: boolean; // au rythme actuel, la cible ne sera pas atteinte à temps
  points: { date: string; value: number }[]; // valeur cumulée après chaque séance (en % si plusieurs métriques)
  day_targets: DayTarget[]; // cible linéaire du jour et écart (courbe cible, B27)
};

export type ObjectiveInput = {
  activity_id: string;
  name?: string | null;
  start_date: string;
  end_date: string;
  type?: ObjectiveType;
  metrics: ObjectiveMetric[];
};

// Une cible dans cette unité compte les séances
export const SESSIONS_UNIT = 'séances';

export const getObjectives = () => api<Objective[]>('/objectives');
export const getObjective = (id: string) => api<Objective>(`/objectives/${id}`);

export const createObjective = (body: ObjectiveInput) =>
  api<Objective>('/objectives', { method: 'POST', body: JSON.stringify(body) });

export const updateObjective = (id: string, body: ObjectiveInput) =>
  api<Objective>(`/objectives/${id}`, { method: 'PUT', body: JSON.stringify(body) });

export const abandonObjective = (id: string) =>
  api<Objective>(`/objectives/${id}/abandon`, { method: 'POST' });

// Objectifs actifs sur une activité à une date : leurs métriques sont obligatoires dans la séance (RG5)
export const getActiveObjectives = (activityId: string, day: string) =>
  api<Pick<Objective, 'id' | 'name' | 'start_date' | 'end_date' | 'metrics'>[]>(
    `/objectives/active?activity_id=${activityId}&day=${day}`,
  );
