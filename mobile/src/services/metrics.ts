// Appels de l'API pour les métriques (B9). Le client HTTP commun est dans services/api.ts.
import { api } from './api';

export type Metric = {
  id: string;
  name: string;
  unit: string;
  kind: 'number' | 'integer' | 'duration' | 'pace';
};

// Catalogue de toutes les métriques (distance, durée, allure…)
export const getMetrics = () => api<Metric[]>('/api/metrics');

// Métriques suivies pour une activité. `userId` est temporaire : il viendra de l'utilisateur connecté.
export const getTrackedMetrics = (activityId: string, userId: string) =>
  api<Metric[]>(`/api/sport-activities/${activityId}/metrics?user_id=${userId}`);

export const setTrackedMetrics = (activityId: string, userId: string, metricIds: string[]) =>
  api<Metric[]>(`/api/sport-activities/${activityId}/metrics?user_id=${userId}`, {
    method: 'PUT',
    body: JSON.stringify({ metric_ids: metricIds }),
  });
