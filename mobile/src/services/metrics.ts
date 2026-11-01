// Appels de l'API pour les métriques (B9). Le client HTTP commun est dans services/api.ts.
import { api } from './api';

export type Metric = {
  id: string;
  name: string;
  unit: string;
  kind: 'number' | 'integer' | 'duration' | 'pace';
};

// Catalogue de toutes les métriques (distance, durée, allure…)
export const getMetrics = () => api<Metric[]>('/metrics');

// Métriques suivies par l'utilisateur connecté pour une activité
export const getTrackedMetrics = (activityId: string) =>
  api<Metric[]>(`/activities/${activityId}/metrics`);

export const setTrackedMetrics = (activityId: string, metricIds: string[]) =>
  api<Metric[]>(`/activities/${activityId}/metrics`, {
    method: 'PUT',
    body: JSON.stringify({ metric_ids: metricIds }),
  });
