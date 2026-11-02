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
