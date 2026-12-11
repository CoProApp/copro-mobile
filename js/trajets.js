// Calcul d'une tournée de prospection, sans dépendance (testé dans tests-tournee.js) :
// - temps sur place selon le compte (passage de prospection, visite de suivi d'un client, rendez-vous) ;
// - trajets : itinéraire IGN quand il est connu, sinon estimation calibrée sur les itinéraires déjà reçus ;
// - horaires d'ouverture : ceux de la fiche, sinon lus dans le texte « Horaires », sinon horaires habituels du type ;
// - pause déjeuner, rendez-vous à heure fixe, attente à la porte ;
// - ordre de passage : exact jusqu'à 10 arrêts (séparation et évaluation), recherche locale itérée au-delà.
{
const H = (h, m = 0) => h * 60 + m;

// ---------- Réglages ----------
// Minutes sur place pour un passage de prospection (se présenter, trouver le bon interlocuteur, laisser la plaquette,
// noter le parc et les échéances). Client : visite de suivi. Lieu hors portefeuille : passage court.
const SUR_PLACE = { mairie: 15, intercommunalite: 20, syndicat: 15, ehpad: 20, entreprise: 15, action_sociale: 15, association: 15, etablissement_public: 20, autre: 15 };
const GRANDE_MAIRIE = 3500, SUR_PLACE_GRANDE = 20, SUR_PLACE_CLIENT = 25, SUR_PLACE_LIBRE = 15, RDV = 60;
const GARER = 3;              // se garer et rejoindre l'accueil, à chaque arrêt
const MARGE_IGN = 1.1;        // l'itinéraire IGN roule aux vitesses limites : +10 % (villages, carrefours, tracteurs)
const DEJ = 45, DEJ_DES = H(12), DEJ_JUSQUA = H(14), DEJ_DEJA = H(13, 30);
const AVANT_FERMETURE = 10;   // on entre encore jusqu'à 10 minutes avant la fermeture
const POIDS_KM = 0.25;        // départage deux ordres de même durée : 1 km vaut 15 secondes
const PUBLIC = new Set(['mairie', 'intercommunalite', 'syndicat', 'etablissement_public', 'action_sociale']);
const HABITUEL = { public: [[H(8, 30), H(12)], [H(13, 30), H(17, 30)]], ehpad: [[H(9), H(12)], [H(13, 30), H(17, 30)]], prive: [[H(8, 30), H(12)], [H(13, 30), H(18)]] };

// ---------- Distances et temps de route ----------
const RAD = Math.PI / 180;
// À vol d'oiseau, en km (0 si une position manque).
const vol = (a, b) => {
  if (!a || !b || a.lat == null || a.lon == null || b.lat == null || b.lon == null) return 0;
  const dLa = (b.lat - a.lat) * RAD, dLo = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
};
// Route estimée : les petits trajets serpentent plus (×1,45 à 1 km, ×1,3 au-delà de 30 km) et roulent moins vite
// (traversées de villages : 30 km/h sur 1 km, 50 km/h sur 15 km, 65 km/h sur 40 km).
let calib = 1;
const estimer = d => {
  if (!(d > 0)) return { km: 0, min: 0 };
  const km = d * (1.3 + 0.15 * Math.exp(-d / 8)), v = 28 + 42 * (1 - Math.exp(-km / 18));
  return { km, min: km / v * 60 * calib };
};
// Itinéraires IGN reçus : rapport entre leur durée (avec la marge) et l'estimation, pour corriger les estimations
// du relief et du réseau local. Borné, moyenne glissante.
const calibrer = paires => {
  let ign = 0, est = 0;
  paires.forEach(([d, min]) => { if (d > 0.3 && min > 0) { ign += min * MARGE_IGN; est += estimer(d).min / calib; } });
  if (est < 5) return calib;
  calib = Math.min(1.5, Math.max(0.75, 0.5 * calib + 0.5 * ign / est));
  return calib;
};

// ---------- Horaires d'ouverture ----------
const JOURS = { dim: 0, lun: 1, mar: 2, mer: 3, jeu: 4, ven: 5, sam: 6, dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };
const fusion = l => { const r = []; [...l].sort((a, b) => a[0] - b[0]).forEach(p => { const d = r[r.length - 1]; if (d && p[0] <= d[1]) d[1] = Math.max(d[1], p[1]); else r.push([p[0], p[1]]); }); return r; };
const sansAccent = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\u2013\u2014]/g, '-').replace(/\u2019/g, "'");
const RE = /\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?\b|\b(lun|mar|mer|jeu|ven|sam|dim)\b\.?|(\d{1,2})\s*(h|:)?\s*(\d{2})?\s*(?:-|a|jusqu'?a)\s*(\d{1,2})\s*(h|:)?\s*(\d{2})?|\b(fermee?s?)\b/g;
// Texte libre (« Lun, mar, jeu 9h-12h ; ven 14h-17h », « Lundi – Vendredi 09:00–12:00, 14:00–17:00 »,
// « du lundi au vendredi de 8h30 à 12h et de 13h30 à 17h », « mercredi fermé ») -> { 1: [[540, 720]], ... } ou null.
// Un texte qui nomme des jours : les jours qu'il ne nomme pas sont fermés. Sans jour nommé : du lundi au vendredi.
const lireHoraires = texte => {
  if (!texte || typeof texte !== 'string') return null;
  const t = sansAccent(texte), o = {};
  let jours = [], apresHeure = false, prec = null, nomme = false, lu = false; const fermes = new Set();
  for (const m of t.matchAll(RE)) {
    const nom = m[1] || m[2];
    if (nom) {
      const d = JOURS[nom];
      if (apresHeure) { jours = []; apresHeure = false; }
      if (prec && prec.jour && /^\s*(-|a|au)\s*$/.test(t.slice(prec.fin, m.index))) { for (let k = (prec.d + 1) % 7; k !== d; k = (k + 1) % 7) jours.push(k); }
      jours.push(d); nomme = true; prec = { jour: true, d, fin: m.index + m[0].length }; continue;
    }
    prec = { jour: false, fin: m.index + m[0].length };
    if (m[9]) { jours.forEach(d => fermes.add(d)); apresHeure = true; lu = true; continue; }
    if (!m[4] && !m[7]) continue;
    const h1 = +m[3], m1 = m[5] ? +m[5] : 0, h2 = +m[6], m2 = m[8] ? +m[8] : 0;
    if (h1 > 23 || h2 > 24 || m1 > 59 || m2 > 59) continue;
    const a = H(h1, m1), b = H(h2, m2); if (b <= a) continue;
    (jours.length ? jours : nomme ? [] : [1, 2, 3, 4, 5]).forEach(d => (o[d] = o[d] || []).push([a, b]));
    apresHeure = true; lu = true;
  }
  if (!lu) return null;
  const r = {}; for (let d = 0; d < 7; d++) r[d] = fermes.has(d) ? [] : fusion(o[d] || []);
  return Object.values(r).some(l => l.length) ? r : null;
};
// Horaires de la fiche (colonne horaires_ouverture) : { lun: [[510, 720], [840, 1020]] } -> même forme.
const lireFiche = h => {
  if (!h || typeof h !== 'object') return null;
  const r = {}; let vu = false;
  for (let d = 0; d < 7; d++) r[d] = [];
  Object.entries(h).forEach(([j, plages]) => { const d = JOURS[sansAccent(j)]; if (d === undefined || !Array.isArray(plages)) return;
    const ok = plages.filter(p => Array.isArray(p) && p.length === 2 && isFinite(p[0]) && isFinite(p[1]) && +p[1] > +p[0]).map(p => [+p[0], +p[1]]);
    r[d] = fusion([...r[d], ...ok]); vu = true; });
  return vu ? r : null;
};
// Plages d'ouverture d'un compte un jour de la semaine (0 = dimanche) : { plages, source } ;
// plages null = pas de contrainte (lieu hors portefeuille, week-end sans horaires connus).
const cache = new Map();
const ouverture = (ligne, jour) => {
  if (!ligne) return { plages: null, source: null };
  const cle = JSON.stringify([ligne.horaires_ouverture || null, ligne.horaires || '', ligne.type || '']);
  let o = cache.get(cle);
  if (!o) {
    const fiche = lireFiche(ligne.horaires_ouverture), texte = fiche ? null : lireHoraires(ligne.horaires);
    o = fiche ? { s: 'fiche', h: fiche } : texte ? { s: 'texte', h: texte } : { s: 'habituel', h: null };
    if (cache.size > 500) cache.clear(); cache.set(cle, o);
  }
  if (o.h) return { plages: o.h[jour] || [], source: o.s };
  if (jour === 0 || jour === 6) return { plages: null, source: null };
  const ty = ligne.type || 'autre';
  return { plages: PUBLIC.has(ty) ? HABITUEL.public : ty === 'ehpad' ? HABITUEL.ehpad : HABITUEL.prive, source: 'habituel' };
};

// Minutes sur place, sans rendez-vous.
const surPlace = ligne => {
  if (!ligne) return SUR_PLACE_LIBRE;
  if (ligne.statut === 'client') return SUR_PLACE_CLIENT;
  const ty = ligne.type || 'autre';
  if (ty === 'mairie' && +ligne.population >= GRANDE_MAIRIE) return SUR_PLACE_GRANDE;
  return SUR_PLACE[ty] || SUR_PLACE.autre;
};

// ---------- Déroulé d'un ordre de passage ----------
// ctx : { h: départ (minutes), arrets: [{ situe, duree, fixe (minutes | null), plages ([[o, f]] | null) }],
//         T, K : temps (min) et distances (km) entre points ; 0 départ, 1..n arrêts, n + 1 arrivée }.
// Début de la visite pour une arrivée : on attend l'heure du rendez-vous ou l'ouverture.
const porte = (a, arr) => {
  if (a.fixe != null) { const retard = arr - a.fixe; return { debut: Math.max(arr, a.fixe), alerte: retard > 5 ? 'retard' : null, retard: Math.max(0, Math.round(retard)) }; }
  if (!a.plages) return { debut: arr, alerte: null };
  if (!a.plages.length) return { debut: arr, alerte: 'ferme' };
  for (const [o, f] of a.plages) { const d = Math.max(arr, o); if (d <= f - Math.min(AVANT_FERMETURE, a.duree)) return { debut: d, alerte: null, plage: [o, f] }; }
  return { debut: arr, alerte: 'tard', plage: a.plages[a.plages.length - 1] };
};
const PENALITE = { ferme: 1000, tard: 400 };
// Un pas : du point s.prev à l'arrêt i. s = { m, prev, dej, km, pen, route, attente } (dej : null, 'avant', 'pause', 'attente').
const pas = (ctx, s, i, detail) => {
  const a = ctx.arrets[i - 1], tr = a.situe ? ctx.T[s.prev][i] : 0, km = a.situe ? ctx.K[s.prev][i] : 0, garer = a.situe && km > 0.05 ? GARER : 0;
  let m = s.m, dej = s.dej, pause = null, mange = false;
  // Déjeuner : en repartant entre 12 h et 14 h, sauf si l'attente à la porte suivante suffit pour manger.
  if (!dej && m >= DEJ_DES && m <= DEJ_JUSQUA) {
    const arr0 = m + tr + garer;
    if (porte(a, arr0).debut - arr0 >= DEJ) { dej = 'attente'; mange = true; } else { pause = m; dej = 'pause'; m += DEJ; }
  }
  const arr = m + tr + garer, p = porte(a, arr);
  if (!dej && p.debut - arr >= DEJ && p.debut > DEJ_DES && arr < DEJ_JUSQUA) { dej = 'attente'; mange = true; }
  const pen = (PENALITE[p.alerte] || 0) + (p.alerte === 'retard' ? 400 + 20 * p.retard : 0);
  const n = { m: p.debut + a.duree, prev: a.situe ? i : s.prev, dej, km: s.km + km, pen: s.pen + pen, route: s.route + tr, attente: s.attente + p.debut - arr };
  if (detail) n.etape = { i, km, route: tr, arrivee: arr, debut: p.debut, fin: n.m, attente: p.debut - arr, alerte: p.alerte, retard: p.retard || 0, plage: p.plage || null, pause, mange };
  return n;
};
const depart = ctx => ({ m: ctx.h, prev: 0, dej: ctx.h >= DEJ_DEJA ? 'avant' : null, km: 0, pen: 0, route: 0, attente: 0 });
const fin = (ctx, s) => { const n = ctx.arrets.length + 1, km = s.km + ctx.K[s.prev][n], route = s.route + ctx.T[s.prev][n], f = s.m + ctx.T[s.prev][n];
  return { fin: f, km, route, attente: s.attente, pen: s.pen, dej: s.dej, cout: s.pen + (f - ctx.h) + POIDS_KM * km }; };
// Déroulé complet d'un ordre (indices 1..n) : étapes, fin de journée, km, temps de route, attente, coût.
const derouler = (ctx, ordre, detail = true) => {
  let s = depart(ctx); const etapes = [];
  ordre.forEach(i => { s = pas(ctx, s, i, detail); if (detail) etapes.push(s.etape); });
  return { ...fin(ctx, s), etapes };
};
const cout = (ctx, ordre) => derouler(ctx, ordre, false).cout;

// ---------- Ordre de passage ----------
// Générateur pseudo-aléatoire à graine : le même jeu d'arrêts donne toujours le même ordre.
const alea = graine => () => { graine |= 0; graine = graine + 0x6D2B79F5 | 0; let t = Math.imul(graine ^ graine >>> 15, 1 | graine); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// Recherche locale : déplacer un bloc de 1 à 3 arrêts, inverser un tronçon, échanger deux arrêts ; tant que ça gagne.
const ameliorer = (ctx, o, reste) => {
  let best = cout(ctx, [...o, ...reste]), mieux = true;
  const essai = n => { const c = cout(ctx, [...n, ...reste]); if (c < best - 1e-6) { best = c; o = n; return true; } return false; };
  while (mieux) {
    mieux = false;
    for (let len = 1; len <= 3 && !mieux; len++) for (let i = 0; i + len <= o.length && !mieux; i++) {
      const bloc = o.slice(i, i + len), sans = [...o.slice(0, i), ...o.slice(i + len)];
      for (let k = 0; k <= sans.length && !mieux; k++) if (k !== i) mieux = essai([...sans.slice(0, k), ...bloc, ...sans.slice(k)]);
    }
    for (let i = 0; i < o.length - 1 && !mieux; i++) for (let j = i + 1; j < o.length && !mieux; j++) mieux = essai([...o.slice(0, i), ...o.slice(i, j + 1).reverse(), ...o.slice(j + 1)]);
    for (let i = 0; i < o.length - 1 && !mieux; i++) for (let j = i + 2; j < o.length && !mieux; j++) { const n = [...o]; [n[i], n[j]] = [n[j], n[i]]; mieux = essai(n); }
  }
  return { o, c: best };
};
// Exact par séparation et évaluation, en partant de la meilleure solution connue ; s'arrête après `limite` nœuds.
const exact = (ctx, ids, reste, connu, limite = 300000) => {
  let best = connu.o, bestC = connu.c, noeuds = 0; const libres = new Set(ids), ordre = [], dureeDe = i => ctx.arrets[i - 1].duree;
  const finReste = s => { let x = s; reste.forEach(i => { x = pas(ctx, x, i); }); return fin(ctx, x).cout; };
  const fouiller = (s, resteDuree) => {
    if (++noeuds > limite) return false;
    if (!libres.size) { const c = finReste(s); if (c < bestC - 1e-6) { bestC = c; best = [...ordre]; } return true; }
    if (s.pen + (s.m - ctx.h) + resteDuree + POIDS_KM * s.km >= bestC - 1e-6) return true;
    for (const i of [...libres].sort((x, y) => ctx.T[s.prev][x] - ctx.T[s.prev][y])) {
      libres.delete(i); ordre.push(i);
      const ok = fouiller(pas(ctx, s, i), resteDuree - dureeDe(i));
      ordre.pop(); libres.add(i);
      if (!ok) return false;
    }
    return true;
  };
  const complet = fouiller(depart(ctx), ids.reduce((x, i) => x + dureeDe(i), 0));
  return { o: best, c: bestC, exact: complet };
};
// Meilleur ordre pour les arrêts situés (ordre actuel en entrée) ; les arrêts fermés ce jour-là puis ceux sans position vont à la fin.
const optimiser = (ctx, actuel) => {
  // Fermé toute la journée : en fin de tournée, là où il gêne le moins (l'écran le signale, à reporter à un autre jour).
  const ferme = i => { const a = ctx.arrets[i - 1]; return a.fixe == null && Array.isArray(a.plages) && !a.plages.length; };
  const ids = actuel.filter(i => ctx.arrets[i - 1].situe && !ferme(i)), reste = [...actuel.filter(i => ctx.arrets[i - 1].situe && ferme(i)), ...actuel.filter(i => !ctx.arrets[i - 1].situe)];
  if (ids.length < 2) return { ordre: [...ids, ...reste], exact: true };
  // Départs : l'ordre actuel et le plus proche voisin en temps.
  const voisin = []; { const libres = new Set(ids); let cur = 0; while (libres.size) { let b = null; libres.forEach(i => { if (b === null || ctx.T[cur][i] < ctx.T[cur][b]) b = i; }); voisin.push(b); libres.delete(b); cur = b; } }
  let best = [ids, voisin].map(o => ameliorer(ctx, o, reste)).sort((a, b) => a.c - b.c)[0];
  // Recherche locale itérée : on secoue la meilleure solution (double pont, ou échange) et on recherche à nouveau.
  const rnd = alea(ids.length * 7919 + Math.round(ctx.h)), tours = ids.length <= 10 ? 25 : ids.length <= 16 ? 15 : 8, t0 = Date.now();
  for (let k = 0; k < tours && Date.now() - t0 < 400; k++) {
    const o = [...best.o], n = o.length;
    if (n >= 8) { const c = [1, 2, 3].map(() => 1 + Math.floor(rnd() * (n - 1))).sort((a, b) => a - b); if (new Set(c).size < 3) continue;
      const [a, b, d] = c; o.splice(0, n, ...o.slice(0, a), ...o.slice(b, d), ...o.slice(a, b), ...o.slice(d)); }
    else { const i = Math.floor(rnd() * n), j = Math.floor(rnd() * n); [o[i], o[j]] = [o[j], o[i]]; }
    const r = ameliorer(ctx, o, reste); if (r.c < best.c - 1e-6) best = r;
  }
  let estExact = false;
  if (ids.length <= 10) { const r = exact(ctx, ids, reste, best); best = r; estExact = r.exact; }
  return { ordre: [...best.o, ...reste], exact: estExact, cout: best.c };
};

window.Trajets = { vol, estimer, calibrer, calibrage: () => calib, lireHoraires, lireFiche, ouverture, surPlace, porte, derouler, cout, optimiser,
  R: { SUR_PLACE, SUR_PLACE_GRANDE, SUR_PLACE_CLIENT, SUR_PLACE_LIBRE, RDV, GARER, MARGE_IGN, DEJ, DEJ_DES, DEJ_JUSQUA, AVANT_FERMETURE, HABITUEL } };
}
