export const RESSENTI = ['Facile', 'Correct', 'Difficile']; // difficulty 1..3

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const p = (n) => String(n).padStart(2, '0');
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export const same = (a, b) => a.toDateString() === b.toDateString();
export const metric = (log, name) => log.metrics.find((m) => m.name === name);

// 1500.5 -> "1 500,5"
export const num = (v) => {
  const [i, d] = String(Math.round(v * 100) / 100).split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (d ? ',' + d : '');
};

// Allure : stockée en minutes décimales (Double), saisie/affichée en m:ss
const pace = (v) => {
  const s = Math.round(v * 60);
  return `${Math.floor(s / 60)}:${p(s % 60)}`;
};
export const toNum = (name, text) => {
  const v = text.trim().replace(',', '.');
  if (name === 'Allure' && v.includes(':')) {
    const [m, s] = v.split(':');
    return +m + s / 60;
  }
  return parseFloat(v);
};
export const inputValue = (m) => (m.name === 'Allure' ? pace(m.value) : String(m.value).replace('.', ','));
// Durée : stockée en minutes décimales, affichée « 47 min 47 s » ou « 1 h 05 min »
export const duration = (minutes) => {
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600);
  const min = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h} h ${p(min)} min`;
  return s ? `${min} min ${p(s)} s` : `${min} min`;
};
export const show = (m) =>
  m.name === 'Allure' ? [pace(m.value), '/km'] : m.unit === 'min' ? [duration(m.value), ''] : [num(m.value), m.unit];
export const summary = (log) =>
  log.metrics
    .map((m) => {
      const [v, u] = show(m);
      return m.name === 'Allure' ? v + u : `${v} ${u}`.trim();
    })
    .join(' · ');

// Dates
export const dayLabel = (d) =>
  same(d, new Date()) ? "AUJOURD'HUI" : `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS_COURT[d.getMonth()]}`.toUpperCase();
export const longDate = (d) => `${cap(JOURS[d.getDay()])} ${d.getDate()} ${MOIS[d.getMonth()]} à ${p(d.getHours())}:${p(d.getMinutes())}`;
export const monthLabel = (d) => `${cap(MOIS[d.getMonth()])} ${d.getFullYear()}`;

export const dateText = (d) => (same(d, new Date()) ? "Aujourd'hui" : `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`);
// "Aujourd'hui" ou "JJ/MM/AAAA" -> Date locale à 00:00, ou null si invalide
export const parseDay = (text) => {
  const t = text.trim();
  if (/^aujourd/i.test(t)) return new Date(new Date().setHours(0, 0, 0, 0));
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const d = new Date(+m[3], m[2] - 1, +m[1]);
  return d.getMonth() === m[2] - 1 ? d : null; // refuse 31/02
};
