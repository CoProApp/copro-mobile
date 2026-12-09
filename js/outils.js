// Outils communs à tous les fichiers : échappement HTML, identifiants, dates,
// anti-rebond, normalisation de texte. Aucune dépendance.
{
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Identifiant de ligne (uuid v4). crypto.randomUUID existe dans l'appli et sur localhost.
const uuid = () => {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  const o = crypto.getRandomValues(new Uint8Array(16));
  o[6] = (o[6] & 15) | 64; o[8] = (o[8] & 63) | 128;
  const h = [...o].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

// ---------- Dates ----------
const deux = n => String(n).padStart(2, '0');
// « 2026-12-09 » en heure locale.
const jourISO = (d = new Date()) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const maintenantISO = () => new Date().toISOString();
const midi = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
// Lit une date de la base : « 2026-12-09 » (jour, pris à midi heure locale) ou un horodatage
// PostgreSQL (les microsecondes sont coupées : Date ne garde que les millisecondes).
const lireDate = s => {
  if (s == null || s === '') return null;
  if (s instanceof Date) return s;
  const t = String(s);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) { const [a, m, j] = t.split('-').map(Number); return new Date(a, m - 1, j, 12); }
  const d = new Date(t.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1'));
  return isNaN(d) ? null : d;
};
// Nombre de jours entre aujourd'hui et la date (négatif dans le passé), au jour près.
const joursEntre = (s, ref = new Date()) => { const d = lireDate(s); return d ? Math.round((midi(d) - midi(ref)) / 864e5) : null; };
// Minutes depuis minuit (heure locale) d'un horodatage.
const minutesDuJour = s => { const d = lireDate(s); return d ? d.getHours() * 60 + d.getMinutes() : null; };
const hhmm = minutes => `${deux(Math.floor(minutes / 60))}:${deux(Math.round(minutes % 60))}`;

// ---------- Divers ----------
const antiRebond = (fn, ms) => { let t = null; const f = (...a) => { clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); }; f.annuler = () => clearTimeout(t); return f; };
const attendre = ms => new Promise(r => setTimeout(r, ms));
// Sans accents, sans ponctuation, en minuscules : pour comparer et chercher.
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const copie = v => v == null ? v : JSON.parse(JSON.stringify(v));
const memeValeur = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

window.Outils = { esc, uuid, jourISO, maintenantISO, midi, lireDate, joursEntre, minutesDuJour, hhmm, antiRebond, attendre, norm, copie, memeValeur };
}
