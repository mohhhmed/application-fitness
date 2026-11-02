// Appels de l'API pour les statistiques d'une métrique (B11). Le client HTTP commun est dans services/api.ts.
import { api } from './api';

export type MetricStats = {
  metric: string;
  unit: string;
  start: string;
  end: string;
  points: { date: string; value: number }[]; // total de la métrique par jour, du plus ancien au plus récent
  sessions: number;
  total: number;
  average: number; // moyenne par séance
  record: number | null; // la plus basse valeur pour une allure, la plus haute sinon
  active_weeks: number; // régularité : semaines avec au moins une séance...
  period_weeks: number; // ...sur le nombre de semaines de la période
};

export const getMetricStats = (activityId: string, metric: string, start: string, end: string) =>
  api<MetricStats>(
    `/stats/metric?activity_id=${activityId}&metric=${encodeURIComponent(metric)}&start=${start}&end=${end}`,
  );
