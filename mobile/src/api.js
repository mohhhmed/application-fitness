// Appels de l'API pour les séances (carte 7). Le client HTTP commun (avec le jeton de connexion)
// est dans services/api.ts : l'utilisateur courant est celui du jeton.
import { api } from './services/api';

// Activités de l'utilisateur (catalogue + personnelles, carte 6), gardées en mémoire après loadActivities()
export let ACTIVITIES = [];

export const loadActivities = async () => {
  ACTIVITIES = (await api('/activities')).map((a) => ({ ...a, _id: a.id }));
  return ACTIVITIES;
};

// Activité d'une séance (une activité archivée n'est plus dans la liste mais ses séances restent, RG8)
export const actOf = (log) =>
  ACTIVITIES.find((a) => String(a._id) === String(log?.activity_id) || String(a.id) === String(log?.activity_id)) ?? {
    _id: log?.activity_id,
    name: 'Activité',
  };

const send = (path, method, body) => api(path, { method, body: body && JSON.stringify(body) });

export const createLog = (body) => send('/exercise-logs', 'POST', body);
export const updateLog = (id, body) => send(`/exercise-logs/${id}`, 'PUT', body);
export const deleteLog = (id) => send(`/exercise-logs/${id}`, 'DELETE');

// Historique : par activité, par mois, par jour ou tout
export const history = (activityId, { year, month, day } = {}) => {
  if (activityId) return api(`/activities/${activityId}/exercise-logs`);
  const params = new URLSearchParams();
  if (year != null) params.set('year', year);
  if (month != null) params.set('month', month);
  if (day != null) params.set('day', day);
  const qs = params.toString();
  return api(`/exercise-logs${qs ? `?${qs}` : ''}`);
};

// Recherche par nom d'activité ou commentaire
export const searchLogs = (q) => api(`/exercise-logs/search?q=${encodeURIComponent(q)}`);
