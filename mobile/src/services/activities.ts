import { api } from "./api";

export type SportActivity = {
  id: string;
  name: string;
  user_id: string | null;
  is_archived: boolean;
};

// Catalogue + activités personnelles actives
export const getActivities = () => api<SportActivity[]>("/activities");

// Activités archivées de l'utilisateur
export const getArchivedActivities = () =>
  api<SportActivity[]>("/activities/archived");

// Création
export const createActivity = (name: string) =>
  api<SportActivity>("/activities", {
    method: "POST",
    body: JSON.stringify({ name }),
  });

// Renommage
export const renameActivity = (id: string, name: string) =>
  api<SportActivity>(`/activities/${id}`, {
    method: "PUT",
    body: JSON.stringify({ name }),
  });

// Archivage
export const archiveActivity = (id: string) =>
  api<SportActivity>(`/activities/${id}`, {
    method: "DELETE",
  });

// Ids des activités du catalogue cochées par l'utilisateur (« Mes activités »)
export const getChosenActivityIds = () => api<string[]>("/activities/chosen");

// Coche une activité du catalogue
export const chooseActivity = (id: string) =>
  api<SportActivity>(`/activities/${id}/choose`, { method: "POST" });

export type ActivityFrequency = {
  id: string;
  activity_id: string;
  target_per_week: number;
};

// Récupérer les fréquences cibles de l'utilisateur
export const getActivityFrequencies = () =>
  api<ActivityFrequency[]>("/activity-frequencies");

// Créer ou modifier une fréquence cible
export const saveActivityFrequency = (
  activity_id: string,
  target_per_week: number,
) =>
  api<ActivityFrequency>("/activity-frequencies", {
    method: "PUT",
    body: JSON.stringify({ activity_id, target_per_week }),
  });

// Supprimer une fréquence cible
export const deleteActivityFrequency = (activity_id: string) =>
  api<void>(`/activity-frequencies/${activity_id}`, {
    method: "DELETE",
  });
