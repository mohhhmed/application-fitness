// Android émulateur : http://10.0.2.2:8000 – iOS simulateur : http://localhost:8000 – téléphone : IP de ton PC
const BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

const USER = '64f0000000000000000000a1'; // utilisateur courant (en attendant l'authentification)

// Collection SportActivity (carte 6) : _id, name, user_id
export const ACTIVITIES = [
  { _id: '64f000000000000000000001', name: 'Course à pied', user_id: USER },
  { _id: '64f000000000000000000002', name: 'Musculation', user_id: USER },
  { _id: '64f000000000000000000003', name: 'Natation', user_id: USER },
];
export const actOf = (log) => ACTIVITIES.find((a) => a._id === log.activity_id);

async function req(path, method = 'GET', body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-User-Id': USER },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) {
    const { detail } = await res.json().catch(() => ({}));
    const msg = typeof detail === 'string' ? detail : detail?.[0]?.msg;
    throw new Error((msg || 'Erreur serveur').replace('Value error, ', ''));
  }
  return res.status === 204 ? null : res.json();
}

export const createLog = (body) => req('/exercise-logs', 'POST', body);
export const updateLog = (id, body) => req(`/exercise-logs/${id}`, 'PUT', body);
export const deleteLog = (id) => req(`/exercise-logs/${id}`, 'DELETE');
export const history = (activityId) => req(`/activities/${activityId}/exercise-logs`);
