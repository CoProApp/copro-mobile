// Écran Tournée : la tournée d'un jour (une ligne de la table tournees par commercial et par jour), la complétion
// des lieux (comptes, lieux enregistrés, adresses de France en ligne) et l'envoi au téléphone par QR code.
// Chaque modification est gardée en brouillon (l'écran le lit) puis enregistrée par Store.enregistrer, regroupée
// quand elles s'enchaînent. Copro.tournee.ajouterArret(compteId) ajoute un compte à ma prochaine tournée.
{
const C = window.Copro, S = C.S, esc = C.esc, O = window.Outils;
const St = () => window.Store;
const ANCIEN_DEFAUT = 45, RAYON = 9, DEPART = 8 * 60 + 45, DELAI = 400;
// Lien de la page Waze : 858 octets au plus (QR version 20, correction L), au-delà il se lit mal sur un écran.
const QR_MAX = 858;
const CP = /^[0-9][0-9AB][0-9]{3}$/;

// ---------- Outils ----------
const num = v => (v === null || v === undefined || v === '' || !isFinite(+v) ? null : +v);
const temps = s => { const d = O.lireDate(s); return d ? d.getTime() : 0; };
const minutes = h => { const m = /^(\d{1,2}):(\d{2})/.exec(String(h || '')); return m ? +m[1] * 60 + +m[2] : null; };
const situe = p => !!p && p.lat != null && p.lon != null;
const enLigne = () => !S.offline && navigator.onLine !== false && C.etat().enLigne !== false;
const dire = msg => C.toast(S.offline ? `${msg} (hors-ligne : part au retour du réseau)` : msg);
const attr = v => String(v).replace(/["\\]/g, '\\$&');
const jour = (n = 0) => { const d = O.midi(); d.setDate(d.getDate() + n); return O.jourISO(d); };
const dateDe = iso => O.lireDate(iso) || O.midi();
const quand = iso => (iso === jour(0) ? "d'aujourd'hui" : iso === jour(1) ? 'de demain' : 'du ' + C.fjour(dateDe(iso)));
const hm = m => { m = Math.round(m); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
const duree = m => { m = Math.round(m); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const hhmm = m => { m = Math.min(Math.round(m), 23 * 60 + 59); return String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0'); };
const km = (a, b) => window.Vue.distance(a, b);
// Droits (règles RLS) : un compte se modifie par son commercial ou par l'administrateur.
const peutModifier = c => !!c && C.peutModifierOwner(c.owner);
// Comptes proposés : ils changent avec la visibilité (administrateur, équipe, collègues choisis).
const porteeVue = () => (C.voitTout() ? '*' : (C.etat().owners || []).join(','));

// ---------- État de l'écran ----------
// S.tourPour : jour affiché (demain par défaut) pour l'utilisateur connecté. S.tourOpti : jours à l'ordre optimisé.
const ecran = () => { if (!S.tourPour || typeof S.tourPour !== 'object' || S.tourPour.as !== S.as) S.tourPour = { as: S.as, date: jour(1) }; return S.tourPour; };
const optiDe = date => (S.tourOpti && S.tourOpti.as === S.as && S.tourOpti[date]) || null;
const marquerOpti = (date, v) => { if (!S.tourOpti || S.tourOpti.as !== S.as) S.tourOpti = { as: S.as }; if (v) S.tourOpti[date] = v; else delete S.tourOpti[date]; };
// Prochaine tournée, celle que complètent les autres écrans : le jour à venir affiché dans l'écran Tournée, sinon demain.
const prochaine = () => { const d = S.tourPour && typeof S.tourPour === 'object' && S.tourPour.as === S.as ? S.tourPour.date : null; return d && d > jour(0) ? d : jour(1); };

// ---------- Lieux ----------
// Lieux enregistrés sur ce poste (Store.local, jamais envoyés), relus une fois par passage.
let cacheLocales = null;
const locales = () => {
  if (!cacheLocales) { const st = St(), l = st && st.pret ? st.local.lire('adresses') : null; cacheLocales = Array.isArray(l) ? l : []; queueMicrotask(() => { cacheLocales = null; }); }
  return cacheLocales;
};
const lieuCompte = c => ({ id: c.id, nom: c.nom, ville: c.ville || '', adresse: c.adresse || '', lat: c.lat, lon: c.lon, x: c.x, y: c.y, genre: 'compte', compte: c });
const inconnu = (id, nom, adresse = '') => ({ id, nom, ville: '', adresse, lat: null, lon: null, x: null, y: null, genre: 'inconnu', compte: null });
// emb : copie d'une adresse gardée dans la tournée (choisie sur un autre poste, ou oubliée depuis).
const lieu = (id, t, emb) => {
  id = String(id);
  if (id === 'agence' || id === 'domicile') { const p = D[id]; return { id, nom: p.nom, ville: p.ville || '', adresse: p.adresse || '', lat: p.lat, lon: p.lon, x: p.x, y: p.y, genre: id, compte: null }; }
  const c = C.compte(id); if (c) return lieuCompte(c);
  const s = D.adresses.find(a => a.id === id), l = locales().find(a => String(a.id) === id);
  const e = emb || (t && t.lieux && t.lieux[id]) || (t && (t.arrets.find(a => a.lieu_id === id) || {}).lieu) || null;
  const src = l || e || s;
  if (!src) return inconnu(id, 'Lieu introuvable');
  const rue = src.adresse && src.adresse !== src.nom ? src.adresse : '';
  return { id, nom: src.nom || src.adresse || 'Adresse', ville: src.ville || '', cp: src.cp || '', rue: src.adresse || '', adresse: [rue, [src.cp, src.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    lat: num(src.lat), lon: num(src.lon), x: s ? s.x : null, y: s ? s.y : null, genre: 'adresse', compte: null };
};
const nomLong = p => (p.genre === 'adresse' && p.ville && !p.nom.includes(p.ville) ? `${p.nom}, ${p.ville}` : p.nom);
// Copie d'une adresse gardée dans la ligne de la tournée (jamais l'agence ni le domicile, ni un compte).
const embarque = p => (p && p.genre === 'adresse' ? { nom: p.nom, adresse: p.rue || null, cp: p.cp || null, ville: p.ville || null, lat: p.lat, lon: p.lon } : null);

// ---------- Tournée d'un jour : ligne du Store, brouillon en cours ----------
// arrets : [{ compte_id, heure, duree, note }] ; une adresse : { compte_id: null, lieu_id, lieu: { nom, adresse, cp, ville, lat, lon } }.
// depart : { lieu, arrivee, heure: 'HH:MM', lieux: { id: adresse } } (lieu et arrivee : agence, domicile, id de compte ou d'adresse).
const cleArret = a => String(a.compte_id || a.lieu_id || '');
const defaut = () => (situe(D.agence) ? 'agence' : situe(D.domicile) ? 'domicile' : 'agence');
const ligneDe = date => St().lignes('tournees').filter(t => String(t.owner) === String(S.as) && t.date_tournee === date)
  .sort((a, b) => temps(b.updated_at) - temps(a.updated_at))[0] || null;
const depuisLigne = (l, date) => {
  const d = l && l.depart && typeof l.depart === 'object' ? l.depart : {}, vus = new Set(), h = minutes(d.heure), dep = d.lieu ? String(d.lieu) : defaut();
  const arrets = (l && Array.isArray(l.arrets) ? l.arrets : []).filter(a => { const k = a && typeof a === 'object' ? cleArret(a) : ''; if (!k || vus.has(k)) return false; vus.add(k); return true; }).map(a => ({ ...a }));
  return { date, id: l ? String(l.id) : null, as: S.as, dep, arr: d.arrivee ? String(d.arrivee) : dep, h: h != null ? h : DEPART, arrets,
    lieux: d.lieux && typeof d.lieux === 'object' ? { ...d.lieux } : {}, depart: { ...d } };
};
const brouillons = new Map(), minuteurs = new Map();
let version = 0, file = Promise.resolve();
const etat = date => { const b = brouillons.get(`${S.as}|${date}`); return b ? b.t : depuisLigne(ligneDe(date), date); };
const versLigne = t => {
  const lieux = {};
  [t.dep, t.arr].forEach(id => { const e = embarque(lieu(id, t)); if (e) lieux[id] = e; });
  const depart = { ...t.depart, lieu: t.dep, arrivee: t.arr, heure: O.hhmm(t.h) };
  if (Object.keys(lieux).length) depart.lieux = lieux; else delete depart.lieux;
  return { arrets: t.arrets.map(a => ({ ...a })), depart };
};
// Enregistre le brouillon d'un jour, une écriture à la fois ; la promesse échoue si l'écriture échoue.
const sauver = (date, as = S.as) => {
  const k = `${as}|${date}`, b = brouillons.get(k);
  clearTimeout(minuteurs.get(k)); minuteurs.delete(k);
  if (!b) return file.then(() => null);
  const suite = file.then(async () => {
    const st = St(); if (!st || !st.pret) throw new Error('la session est fermée');
    const ligne = { id: b.t.id, ...versLigne(b.t) };
    if (!st.ligne('tournees', b.t.id)) Object.assign(ligne, { owner: as, date_tournee: date, titre: null });
    const r = await st.enregistrer('tournees', ligne);
    const cur = brouillons.get(k); if (cur && cur.v === b.v) brouillons.delete(k);
    return r;
  });
  file = suite.catch(() => null);
  return suite;
};
const echec = err => { console.error(err); C.toast(`Tournée non enregistrée : ${err && err.message ? err.message : 'erreur inconnue'}`); };
// Modifie la tournée d'un jour : brouillon tout de suite, enregistrement regroupé (ou immédiat).
const modifier = (date, fn, immediat) => {
  const a = etat(date), t = { ...a, arrets: a.arrets.map(x => ({ ...x })), lieux: { ...a.lieux }, depart: { ...a.depart }, as: S.as, id: a.id || O.uuid() };
  fn(t);
  const as = S.as, k = `${as}|${date}`;
  brouillons.set(k, { t, v: ++version });
  if (immediat) return sauver(date, as);
  clearTimeout(minuteurs.get(k)); minuteurs.set(k, setTimeout(() => sauver(date, as).catch(echec), DELAI));
  return Promise.resolve(null);
};

// ---------- Calcul (js/trajets.js) ----------
const Tr = window.Trajets;
// Temps sur place choisi pour cet arrêt ; 45, l'ancienne valeur par défaut, compte comme « automatique ».
const choisie = a => num(a.duree) > 0 && (a.duree_fixe === true || num(a.duree) !== ANCIEN_DEFAUT);
// Rendez-vous de l'agenda ce jour-là sur ce compte (le premier), sinon null.
const rdvDu = (compteId, date) => { const st = St(); if (!compteId || !st || !st.pret) return null;
  const r = st.par('rdv', 'compte_id', String(compteId)).filter(x => !x.deleted_at && x.statut !== 'annule' && x.statut !== 'reporte' && O.lireDate(x.debut) && O.jourISO(O.lireDate(x.debut)) === date)
    .sort((a, b) => temps(a.debut) - temps(b.debut))[0];
  return r ? { h: O.minutesDuJour(r.debut), duree: num(r.duree_minutes) > 0 ? num(r.duree_minutes) : Tr.R.RDV, objet: r.objet || 'Rendez-vous' } : null; };
// Arrêts : lieu, temps sur place (choisi, durée du rendez-vous, ou selon le compte), heure fixe (heure prévue ou
// rendez-vous), plages d'ouverture du jour (sauf rendez-vous : l'heure est convenue).
const arretsDe = t => { const jourS = dateDe(t.date).getDay();
  return t.arrets.map(a => {
    const k = cleArret(a), c = a.compte_id ? C.compte(a.compte_id) : null;
    const p = a.compte_id ? (c ? lieuCompte(c) : inconnu(k, 'Compte introuvable', 'Retiré de ton portefeuille ou supprimé')) : lieu(k, t, a.lieu);
    const ligne = c ? c._ligne || null : null, rdv = c ? rdvDu(c.id, t.date) : null, prevu = minutes(a.heure), fixe = prevu != null ? prevu : rdv ? rdv.h : null;
    const auto = rdv ? rdv.duree : Tr.surPlace(ligne), o = fixe != null ? { plages: null, source: null } : Tr.ouverture(ligne, jourS);
    return { id: k, p, duree: choisie(a) ? num(a.duree) : auto, auto, choisie: choisie(a), note: a.note ? String(a.note) : '', prevu, rdv, fixe, plages: o.plages, source: o.source };
  }); };
// Temps et distances entre tous les points : par la route quand l'itinéraire IGN les relie (avec sa marge),
// sinon estimés (js/trajets.js). Un point sans position GPS est à 0.
const contexte = (t, dep, fin, arrets, legs) => {
  const pts = [dep, ...arrets.map(a => a.p), fin], n = pts.length, T = [], K = [];
  for (let i = 0; i < n; i++) { T.push(new Float64Array(n)); K.push(new Float64Array(n)); }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (i === j || !situe(pts[i]) || !situe(pts[j])) continue;
    const l = (legs && legs.get(C.geo(pts[i]) + '>' + C.geo(pts[j]))) || jambeConnue(pts[i], pts[j]);
    const x = l ? { km: l.km, min: l.min * Tr.R.MARGE_IGN } : Tr.estimer(Tr.vol(pts[i], pts[j])); T[i][j] = x.min; K[i][j] = x.km; }
  return { h: t.h, T, K, arrets: arrets.map(a => ({ situe: situe(a.p), duree: a.duree, fixe: a.fixe, plages: a.plages })) };
};
const routeConnue = (dep, arrets, fin) => { const r = routeDe(dep, arrets.map(a => a.p), fin); return r && r.etat === 'ok' ? r.legs : null; };
// Déroulé de la journée dans l'ordre actuel : arrivée, début de visite (après l'attente), pause déjeuner, alertes.
// e.arr : heure de début de la visite (celle qu'on affiche et qu'on envoie au téléphone).
const plan = t => {
  const dep = lieu(t.dep, t), fin = lieu(t.arr, t), arrets = arretsDe(t), legs = routeConnue(dep, arrets, fin);
  const ctx = contexte(t, dep, fin, arrets, legs), d = Tr.derouler(ctx, arrets.map((_, i) => i + 1));
  const etapes = d.etapes.map((x, k) => ({ ...arrets[k], d: x.km, route: x.route, arrivee: x.arrivee, arr: x.debut, fin: x.fin, attente: x.attente, alerte: x.alerte, retard: x.retard, plage: x.plage, pause: x.pause, mange: x.mange }));
  let der = 0; arrets.forEach((a, i) => { if (situe(a.p)) der = i + 1; });
  return { dep, arrivee: fin, etapes, retour: ctx.K[der][arrets.length + 1], fin: d.fin, km: d.km, route: !!legs, conduite: d.route, attente: d.attente, dej: d.dej, cout: d.cout, alertes: etapes.filter(x => x.alerte).length };
};
// Ordre qui finit le plus tôt en respectant rendez-vous et horaires (js/trajets.js). Le départ et l'arrivée ne bougent pas ;
// les arrêts sans position vont à la fin.
const optimiser = t => {
  const dep = lieu(t.dep, t), fin = lieu(t.arr, t), arrets = arretsDe(t);
  const o = Tr.optimiser(contexte(t, dep, fin, arrets, routeConnue(dep, arrets, fin)), arrets.map((_, i) => i + 1));
  t.arrets = o.ordre.map(i => t.arrets[i - 1]);
};
// Une fois l'ordre optimisé, chaque ajout ou retrait le recalcule ; on garde l'ordre d'avant pour montrer le gain.
const cles = t => t.arrets.map(cleArret).join('|');
const selon = (t, ordre) => { const m = new Map(t.arrets.map(a => [cleArret(a), a])), k = ordre.split('|'), r = k.map(x => m.get(x)).filter(Boolean);
  t.arrets = [...r, ...t.arrets.filter(a => !k.includes(cleArret(a)))]; };
const avantOpti = t => { const p = plan(t); return { avant: p.km, avantFin: p.fin, avantCout: p.cout, avantAlertes: p.alertes, avantReel: p.route, avantOrdre: cles(t) }; };
// Lance l'optimisation de t (brouillon) et prépare sa vérification par la route (voir affiner).
const optimiserVerifie = (t, annonce) => { const av = avantOpti(t); optimiser(t); marquerOpti(t.date, { ...av, tours: 3, vus: [av.avantOrdre, cles(t)], annonce }); };
const reordonner = t => { if (optiDe(t.date)) optimiserVerifie(t, false); };
// L'ordre optimisé a été choisi sur des temps en partie estimés. À chaque itinéraire IGN reçu pour l'ordre affiché, on
// retient le meilleur ordre mesuré par la route, puis on recalcule avec les tronçons appris (3 itinéraires au plus).
// À la fin reste le meilleur ordre mesuré, l'ordre de départ compris : l'optimisation n'empire jamais la journée.
const affiner = () => {
  const d = ecran().date, o = optiDe(d); if (!o || !o.tours) return;
  const t = etat(d), p = plan(t); if (!p.route) return;
  const ici = cles(t);
  if (!o.meilleur || p.cout < o.meilleur.cout - 0.5) o.meilleur = { ordre: ici, fin: p.fin, km: p.km, cout: p.cout, alertes: p.alertes };
  o.tours -= 1;
  if (o.tours > 0) { const t2 = { ...t, arrets: [...t.arrets] }; optimiser(t2); const k2 = cles(t2);
    if (!o.vus.includes(k2)) { o.vus.push(k2); modifier(d, x => selon(x, k2)); return; } }
  o.tours = 0;
  const garde = o.avantReel && o.avantCout <= o.meilleur.cout + 0.5 ? { ordre: o.avantOrdre, fin: o.avantFin, deja: true } : o.meilleur;
  if (garde.ordre !== ici) modifier(d, x => selon(x, garde.ordre));
  if (o.annonce) { const g = garde.deja ? '' : gainOpti(o, garde);
    dire(garde.deja ? `L'ordre de départ était déjà le plus rapide par la route : retour vers ${hm(garde.fin)}` : `Ordre vérifié par la route${g ? ` : ${g}` : ''}, retour vers ${hm(garde.fin)}`); }
};
const entreeCompte = id => ({ compte_id: String(id), heure: null, duree: null, note: null });
const entreeAdresse = p => ({ compte_id: null, lieu_id: p.id, lieu: embarque(p), heure: null, duree: null, note: null });
const deplacer = (k, to) => { const d = ecran().date; modifier(d, t => { const a = t.arrets.find(x => cleArret(x) === k); if (!a) return; const r = t.arrets.filter(x => x !== a); r.splice(to, 0, a); t.arrets = r; }); marquerOpti(d, null); };
const autour = t => {
  const pos = arretsDe(t).filter(a => situe(a.p)); if (!pos.length) return [];
  const pris = new Set([...t.arrets.map(cleArret), t.dep, t.arr]);
  return C.mesComptes().filter(c => !pris.has(c.id) && situe(c)).map(c => ({ c, near: pos.map(a => ({ id: a.id, p: a.p, d: km(a.p, c) })).sort((x, y) => x.d - y.d)[0] }))
    .filter(x => x.near.d <= RAYON).sort((a, b) => a.near.d - b.near.d);
};
const finLigne = (t, p) => (t.arr === 'agence' ? "Retour à l'agence" : t.arr === 'domicile' ? 'Retour au domicile' : 'Arrivée : ' + nomLong(p.arrivee));
const resume = (t, p) => { const n = p.etapes.length; if (!n) return 'Aucun arrêt pour le moment';
  const fin = t.arr === 'agence' ? `retour à l'agence vers ${hm(p.fin)}` : t.arr === 'domicile' ? `retour au domicile vers ${hm(p.fin)}` : `arrivée vers ${hm(p.fin)}`;
  return `${n} visite${n > 1 ? 's' : ''}, ${Math.round(p.km)} km${p.route ? ' par la route' : ''} (${duree(p.conduite)} de volant), ${fin}`; };
// Alerte d'un arrêt : fermé, retard sur un rendez-vous, après la fermeture, ou attente à la porte.
const etiquettes = e => {
  if (e.alerte === 'ferme') return `<span class="pill red">${C.icon('alerte')}fermé ce jour-là</span>`;
  if (e.alerte === 'retard') return `<span class="pill red">${C.icon('alerte')}${duree(e.retard)} de retard sur le rendez-vous</span>`;
  if (e.alerte === 'tard') return `<span class="pill amb">${C.icon('alerte')}${e.source === 'habituel' ? "ferme d'habitude" : 'ferme'} à ${hm(e.plage[1])}</span>`;
  if (e.attente < 5) return '';
  const pourquoi = e.fixe != null ? `rendez-vous à ${hm(e.fixe)}` : e.plage && Math.round(e.arr) === e.plage[0] ? `${e.source === 'habituel' ? "ouvre d'habitude" : 'ouvre'} à ${hm(e.plage[0])}` : '';
  return `<span class="pill">${e.mange ? 'déjeuner, ' : ''}${duree(e.attente)} d'attente${pourquoi ? ` : ${pourquoi}` : ''}</span>`; };
// Temps sur place : automatique (selon le compte, ou durée du rendez-vous) ou choisi.
const DUREES = [10, 15, 20, 30, 45, 60, 90];
const choixDuree = e => { const nom = esc(nomLong(e.p)), opts = [['', e.choisie ? `${e.auto} min (auto)` : `${e.auto} min sur place`], ...DUREES.filter(x => e.choisie || x !== e.auto).map(x => [String(x), `${x} min sur place`])];
  return `<select class="tr-dur" data-trduree="${esc(e.id)}" aria-label="Temps sur place à ${nom}">${opts.map(([v, l]) => `<option value="${v}"${(e.choisie ? String(e.duree) : '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`; };
const pauseLi = m => `<li class="pause"><b class="h">${hm(m)}</b><span class="dot"></span><div class="t"><b>Pause déjeuner</b><small>${Tr.R.DEJ} min</small></div></li>`;

// ---------- Position des comptes ----------
// Compte sans position ajouté à une tournée : géocodé par l'API Adresse (production, en ligne, une fois par session).
const tentes = new Set();
const localiser = async id => {
  const st = St(), l = st && st.pret ? st.ligne('comptes', id) : null;
  if (!l || l.deleted_at || situe({ lat: num(l.lat), lon: num(l.lon) }) || !peutModifier(l) || C.estDemo() || !enLigne() || !window.Adresses || !(l.adresse || l.ville || l.code_postal)) return null;
  tentes.add(String(id));
  const ctrl = new AbortController(), m = setTimeout(() => ctrl.abort(), 8000);
  let g = null;
  try { g = await window.Adresses.geocoder({ adresse: l.adresse, cp: l.code_postal, ville: l.ville }, { signal: ctrl.signal }); } catch (e) { g = null; } finally { clearTimeout(m); }
  if (!g) return null;
  const maj = { id: String(l.id), lat: g.lat, lon: g.lon };
  if (!l.code_insee && CP.test(g.citycode || '')) maj.code_insee = g.citycode;
  return st.enregistrer('comptes', maj);
};
const geoAuto = () => {
  if (C.estDemo() || !enLigne()) return;
  const ids = etat(ecran().date).arrets.map(a => a.compte_id).filter(Boolean).map(String)
    .filter(id => { const c = C.compte(id); return !tentes.has(id) && c && !situe(c) && peutModifier(c); }).slice(0, 5);
  ids.reduce((p, id) => p.then(() => localiser(id)).catch(() => null), Promise.resolve());
};

// ---------- Ajout depuis les autres écrans ----------
// Résout false si le compte est déjà dans la tournée, sinon { ajoute, date, arrets, geocodage }.
const ajouterArret = async compteId => {
  const st = St(); if (!st || !st.pret || !S.as) throw new Error("Co'Pro n'est pas encore prêt : réessaie dans un instant.");
  const c = C.compte(compteId), id = c ? c.id : String(compteId), l = st.ligne('comptes', id);
  if (!l || l.deleted_at) throw new Error('Compte introuvable.');
  const date = prochaine(), t = etat(date);
  if (t.dep === id || t.arr === id || t.arrets.some(a => String(a.compte_id) === id)) { C.toast(`${l.nom} est déjà dans ta tournée ${quand(date)}`); return false; }
  await modifier(date, x => { x.arrets.push(entreeCompte(id)); reordonner(x); }, true);
  dire(`Ajouté à ta tournée ${quand(date)} : ${l.nom}`);
  return { ajoute: true, date, arrets: etat(date).arrets.length, geocodage: situe({ lat: num(l.lat), lon: num(l.lon) }) ? null : localiser(id) };
};

// ---------- Liens envoyés au téléphone ----------
const enc = s => encodeURIComponent(String(s).replace(/~/g, '-')).replace(/%20/g, '+');
const octets = s => new TextEncoder().encode(s).length;
const court = (s, n) => { s = String(s); if (s.length <= n) return s; const c = s.slice(0, n), i = c.lastIndexOf(' '); return (i > n * 0.6 ? c.slice(0, i) : c).replace(/[\s,.'’-]+$/, ''); };
// Page Waze : les arrêts voyagent dans le lien lui-même (après le #), rien n'est stocké sur un serveur.
// Format lu par la page publique : t=<jour>&s=<nom>~<lat,lon>~<HHMM>;…&a=<lat,lon>&an=<arrivée>&f=<HHMM>.
const charge = (titre, etapes, fin) => `t=${enc(titre)}&s=${etapes.map(e => `${enc(e.nom)}~${e.ll}~${hhmm(e.arr)}`).join(';')}&a=${fin.ll}&an=${enc(fin.nom)}&f=${hhmm(fin.h)}`;
// Lien trop long pour un QR code lisible : noms raccourcis, puis plusieurs pages qui s'enchaînent (40 arrêts au plus par page).
const liensWaze = (t, p) => {
  const titre = C.fjour(dateDe(t.date)), page = D.pageTournee || 'https://coproapp.github.io/copro-tournee/';
  const etapes = p.etapes.map((e, i) => ({ nom: nomLong(e.p), ll: C.geo(e.p), arr: e.arr, n: i + 1, ok: situe(e.p) })).filter(e => e.ok);
  const fin = { ll: C.geo(p.arrivee), nom: t.arr === 'agence' ? 'Agence' : t.arr === 'domicile' ? 'Domicile' : nomLong(p.arrivee), h: p.fin };
  if (!etapes.length) return [];
  const lien = (tt, g, f, n) => page + '#' + charge(tt, g.map(e => ({ ...e, nom: court(e.nom, n) })), { ...f, nom: court(f.nom, n + 12) });
  if (etapes.length <= 40) for (const n of [120, 32, 20]) { const url = lien(titre, etapes, fin, n); if (octets(url) <= QR_MAX) return [{ url, de: etapes[0].n, a: etapes[etapes.length - 1].n }]; }
  for (let k = 2; k <= etapes.length; k++) {
    const taille = Math.ceil(etapes.length / k); if (taille > 40) continue;
    const parts = []; for (let i = 0; i < etapes.length; i += taille) parts.push(etapes.slice(i, i + taille));
    const liens = parts.map((g, j) => { const s = parts[j + 1], f = s ? { ll: s[0].ll, nom: `Partie ${j + 2} : ${s[0].nom}`, h: s[0].arr } : fin, tt = `${titre}, partie ${j + 1} sur ${parts.length}`;
      for (const n of [32, 20]) { const url = lien(tt, g, f, n); if (octets(url) <= QR_MAX) return url; } return null; });
    if (liens.every(Boolean)) return liens.map((url, j) => ({ url, de: parts[j][0].n, a: parts[j][parts[j].length - 1].n }));
  }
  return [];
};
// Google Maps : un lien prend 9 arrêts et la destination ; au-delà, la tournée est coupée en parties.
// Sans position, un compte passe par son adresse écrite ; l'agence ou le domicile non réglés sont laissés de côté.
const pourMaps = q => situe(q) || (q.genre === 'compte' && !!(q.compte._ligne && (q.compte._ligne.adresse || q.compte._ligne.ville))) || (q.genre === 'adresse' && !!q.adresse);
const liensMaps = (t, p) => {
  const n = p.etapes.length, pts = p.etapes.map((e, i) => ({ q: e.p, n: i + 1 })).filter(x => pourMaps(x.q));
  const tous = pourMaps(p.arrivee) ? [...pts, { q: p.arrivee, n: 0 }] : pts, parts = [];
  for (let i = 0; i < tous.length; i += 10) { const g = tous.slice(i, i + 10), a = g.filter(x => x.n);
    parts.push({ de: a.length ? a[0].n : n + 1, a: a.length ? a[a.length - 1].n : n, url: C.gmaps(g.slice(0, -1).map(x => x.q), g[g.length - 1].q) }); }
  return parts;
};

// ---------- Carte : fond Plan IGN, itinéraire par la route ----------
// Fond : tuiles Plan IGN v2 de la Géoplateforme (data.geopf.fr, licence ouverte, source IGN), projection Web Mercator.
// Itinéraire : service d'itinéraire IGN (voiture, le plus rapide) pour l'ordre des arrêts, gardé en mémoire par ordre ;
// ses tronçons donnent distances et heures (plan). Le domicile n'est jamais envoyé : le trajet depuis ou vers le
// domicile reste estimé (pointillés). Hors connexion : tracé à vol d'oiseau sur le fond déjà en cache.
const TUILE = 256, ZMIN = 5, ZMAX = 18;
const tuile = (z, x, y) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/png`;
const monde = (q, z) => { const n = TUILE * 2 ** z, la = Math.max(-85, Math.min(85, +q.lat)) * Math.PI / 180;
  return [(+q.lon + 180) / 360 * n, (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n]; };
const mParPx = (lat, z) => 156543.03392 * Math.cos(lat * Math.PI / 180) / 2 ** z;

// Tronçons IGN déjà reçus, toutes tournées confondues : l'optimisation s'en sert pour toute paire de lieux qu'ils relient
// (dans un sens ou dans l'autre) au lieu de l'estimation.
const troncons = new Map();
const jambeConnue = (a, b) => troncons.get(C.geo(a) + '>' + C.geo(b)) || troncons.get(C.geo(b) + '>' + C.geo(a)) || null;
const routes = new Map(); let attenteRoute = null;
const pointsRoute = (dep, arrets, fin) => {
  const l = [dep, ...arrets, fin].filter(situe);
  if (l.length && l[0].genre === 'domicile') l.shift();
  if (l.length && l[l.length - 1].genre === 'domicile') l.pop();
  return l.filter((q, i) => !i || C.geo(q) !== C.geo(l[i - 1]));
};
const cleRoute = l => l.map(C.geo).join(';');
const routeDe = (dep, arrets, fin) => { const l = pointsRoute(dep, arrets, fin); return l.length > 1 ? routes.get(cleRoute(l)) || null : null; };
const demanderRoute = (dep, arrets, fin) => {
  const l = pointsRoute(dep, arrets, fin), cle = cleRoute(l), r = routes.get(cle);
  if (l.length < 2 || l.length > 27 || !enLigne() || (r && (r.etat !== 'erreur' || Date.now() - r.quand < 60000))) return;
  if (attenteRoute && attenteRoute.cle === cle) return; // déjà prévu (l'écran se redessine souvent)
  const go = window.fetch.bind(window); if (attenteRoute) clearTimeout(attenteRoute.minuteur);
  attenteRoute = { cle, minuteur: setTimeout(() => {
    attenteRoute = null;
    routes.set(cle, { etat: 'encours' }); if (routes.size > 40) routes.delete(routes.keys().next().value);
    const ll = q => `${(+q.lon).toFixed(5)},${(+q.lat).toFixed(5)}`, u = new URL('https://data.geopf.fr/navigation/itineraire');
    Object.entries({ resource: 'bdtopo-osrm', profile: 'car', optimization: 'fastest', start: ll(l[0]), end: ll(l[l.length - 1]), intermediates: l.slice(1, -1).map(ll).join('|'),
      geometryFormat: 'geojson', getSteps: 'false', distanceUnit: 'kilometer', timeUnit: 'minute' }).forEach(([k, v]) => { if (v) u.searchParams.set(k, v); });
    const ctrl = new AbortController(), m = setTimeout(() => ctrl.abort(), 12000);
    go(String(u), { signal: ctrl.signal }).then(rep => (rep.ok ? rep.json() : Promise.reject(new Error('HTTP ' + rep.status))))
      .then(j => { const c = j && j.geometry && j.geometry.coordinates, por = j && j.portions;
        if (!Array.isArray(c) || c.length < 2 || !Array.isArray(por) || por.length !== l.length - 1) throw new Error('Itinéraire illisible');
        const legs = new Map(); por.forEach((x, i) => { if (isFinite(+x.distance) && isFinite(+x.duration)) legs.set(C.geo(l[i]) + '>' + C.geo(l[i + 1]), { km: +x.distance, min: +x.duration }); });
        Tr.calibrer(por.map((x, i) => [Tr.vol(l[i], l[i + 1]), +x.duration]));
        legs.forEach((v, k) => troncons.set(k, v)); while (troncons.size > 3000) troncons.delete(troncons.keys().next().value);
        routes.set(cle, { etat: 'ok', coords: c.filter(x => Array.isArray(x) && isFinite(x[0]) && isFinite(x[1])), legs }); })
      .catch(() => routes.set(cle, { etat: 'erreur', quand: Date.now() }))
      .finally(() => { clearTimeout(m); if (location.hash === '#tournee') { affiner(); redessiner(); C.rafraichir(); } });
  }, 450) };
};

// Vue : zoom et centre (pixels du monde à ce zoom). Recadrée sur la tournée quand ses lieux changent ;
// gardée quand on la déplace ou zoome (auto: false), jusqu'au bouton « Recadrer ».
let vue = null;
const centrer = (q, z) => { const [cx, cy] = monde(q, z); return { z, cx, cy }; };
const cadrer = (pts, W, H) => {
  if (!pts.length) { const c = C.mesComptes().filter(situe); if (!c.length) return centrer({ lat: 46.6, lon: 2.4 }, 6); pts = c; }
  if (pts.length === 1) return centrer(pts[0], 13);
  const pad = Math.min(56, W / 6, H / 6);
  for (let z = 15; ; z--) {
    const xy = pts.map(q => monde(q, z)), xs = xy.map(a => a[0]), ys = xy.map(a => a[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if ((x1 - x0 <= W - 2 * pad && y1 - y0 <= H - 2 * pad) || z <= ZMIN) return { z, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
};
const redessiner = () => { const svg = C.$('#fig-carte svg'); if (svg && svg.clientWidth > 0 && svg.clientHeight > 0) svg.innerHTML = drawMap(svg.clientWidth, svg.clientHeight); };
const zoomer = (dz, mx, my) => {
  if (!vue) return; const z = Math.max(ZMIN, Math.min(ZMAX, vue.z + dz)); if (z === vue.z) return;
  const k = 2 ** (z - vue.z), wx = vue.cx - vue.W / 2 + mx, wy = vue.cy - vue.H / 2 + my;
  vue = { ...vue, z, cx: wx * k - mx + vue.W / 2, cy: wy * k - my + vue.H / 2, auto: false }; redessiner();
};
const drawMap = (W, H) => {
  const t = etat(ecran().date), p = plan(t), small = W < 520, f = v => v.toFixed(1);
  const seq = [p.dep, ...p.etapes.map(e => e.p), p.arrivee].filter(situe);
  const cle = `${ecran().date}|${seq.map(C.geo).join(';')}`;
  // Cadrage : les lieux de la tournée, et le tracé de la route quand il est connu (il peut faire un détour).
  const r = routeDe(p.dep, p.etapes.map(e => e.p), p.arrivee), ok = !!r && r.etat === 'ok';
  const cadre = ok ? seq.concat(r.coords.filter((x, i) => i % Math.ceil(r.coords.length / 200) === 0).map(([lon, lat]) => ({ lat, lon }))) : seq;
  if (!vue || vue.cle !== cle || (vue.auto && (vue.W !== W || vue.H !== H || vue.ok !== ok))) vue = { cle, auto: true, ok, ...cadrer(cadre, W, H) };
  vue.W = W; vue.H = H;
  const z = vue.z, ox = Math.round(vue.cx - W / 2), oy = Math.round(vue.cy - H / 2);
  const xy = q => { const [x, y] = monde(q, z); return [x - ox, y - oy]; };
  const dedans = ([x, y], m = 40) => x > -m && y > -m && x < W + m && y < H + m;
  // Fond : les tuiles visibles, plus une rangée autour pour le glisser.
  const n = 2 ** z; let fond = '';
  for (let ty = Math.max(0, Math.floor(oy / TUILE) - 1); ty <= Math.min(n - 1, Math.floor((oy + H) / TUILE) + 1); ty++)
    for (let tx = Math.floor(ox / TUILE) - 1; tx <= Math.floor((ox + W) / TUILE) + 1; tx++)
      fond += `<image href="${tuile(z, ((tx % n) + n) % n, ty)}" x="${tx * TUILE - ox}" y="${ty * TUILE - oy}" width="${TUILE}" height="${TUILE}"/>`;
  // Parcours : la route quand elle est connue, sinon (ou vers le domicile) des pointillés.
  const lr = pointsRoute(p.dep, p.etapes.map(e => e.p), p.arrivee);
  const ligne = l => l.map((q, i) => `${i ? 'L' : 'M'}${f(q[0])} ${f(q[1])}`).join('');
  let trace = '', estime = '';
  if (ok) {
    const c = []; let d = null;
    for (const [lon, lat] of r.coords) { const q = xy({ lat, lon }); if (!d || Math.abs(q[0] - d[0]) + Math.abs(q[1] - d[1]) > 1.5) { c.push(q); d = q; } }
    trace = ligne(c);
    if (seq.length && lr.length && seq[0] !== lr[0]) estime += ligne([xy(seq[0]), xy(lr[0])]);
    if (seq.length && lr.length && seq[seq.length - 1] !== lr[lr.length - 1]) estime += ligne([xy(lr[lr.length - 1]), xy(seq[seq.length - 1])]);
  } else if (seq.length > 1) estime = ligne(seq.map(xy));
  const near = S.autour ? autour(t) : [], ids = new Set([t.dep, t.arr, ...t.arrets.map(cleArret)]);
  // Départ : carré plein. Arrivée : carré évidé. Un seul carré plein quand c'est le même lieu.
  const borne = (q, role) => { if (!situe(q)) return ''; const [x, y] = xy(q), plein = role !== 'arr';
    const qd = role === 'dep' ? `Départ à ${hm(t.h)}` : role === 'arr' ? `Arrivée vers ${hm(p.fin)}` : `Départ à ${hm(t.h)}, retour vers ${hm(p.fin)}`;
    const nom = q.genre === 'agence' || q.genre === 'domicile' ? q.nom : role === 'dep' ? 'Départ' : role === 'arr' ? 'Arrivée' : 'Départ et arrivée';
    return `<g data-tip="${esc(nomLong(q))}\n${qd}"><rect x="${f(x - 10)}" y="${f(y - 10)}" width="20" height="20" rx="5" fill="${plein ? 'var(--ink)' : 'var(--surface)'}" stroke="${plein ? 'var(--surface)' : 'var(--ink)'}" stroke-width="${plein ? 2.5 : 3.5}"/>${small ? '' : `<text x="${f(x + 15)}" y="${f(y + 22)}">${esc(nom)}</text>`}</g>`; };
  return `<g class="vue"><g class="fond"><rect x="${-W}" y="${-H}" width="${3 * W}" height="${3 * H}" fill="var(--land)"/>${fond}</g>
    ${S.autour ? p.etapes.filter(e => situe(e.p)).map(e => { const [x, y] = xy(e.p); return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(RAYON * 1000 / mParPx(e.p.lat, z))}" class="rayon"/>`; }).join('') : ''}
    ${trace ? `<path d="${trace}" class="trace-bord"/><path d="${trace}" class="trace"/>` : ''}${estime ? `<path d="${estime}" class="trace-estime"/>` : ''}
    ${C.mesComptes().filter(c => !ids.has(c.id) && situe(c)).map(c => { const q = xy(c); if (!dedans(q)) return ''; const k = near.some(x => x.c.id === c.id);
      return `<circle cx="${f(q[0])}" cy="${f(q[1])}" r="${k ? 7 : 5}" class="${k ? 'cpt proche' : 'cpt'}" data-tip="${esc(c.nom)}${k ? '\nProche de ta tournée' : ''}"/>${k && !small ? `<text x="${f(q[0] + 11)}" y="${f(q[1] + 4)}">${esc(c.nom)}</text>` : ''}`; }).join('')}
    ${t.dep === t.arr ? borne(p.dep, 'both') : borne(p.arrivee, 'arr') + borne(p.dep, 'dep')}
    ${p.etapes.map((e, i, all) => { if (!situe(e.p)) return ''; const [x, y] = xy(e.p), dup = all.slice(0, i).some(o => o.p.ville === e.p.ville);
      return `<g data-tip="${i + 1}. ${esc(nomLong(e.p))}\nArrivée ${hm(e.arr)}"><circle cx="${f(x)}" cy="${f(y)}" r="14" fill="var(--brand)" stroke="#fff" stroke-width="3"/><text class="n" x="${f(x)}" y="${f(y + 4.5)}" text-anchor="middle">${i + 1}</text>${small || dup ? '' : `<text x="${f(x + 19)}" y="${f(y - 10)}">${esc(e.p.ville)}</text>`}</g>`; }).join('')}</g>`;
};
// Glisser pour déplacer, molette ou double-clic pour zoomer, boutons + / - / recadrer.
const brancherCarte = box => {
  const svg = box.querySelector('svg'); if (!svg) return;
  let g = null, molette = 0;
  const pos = e => { const b = svg.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  svg.addEventListener('pointerdown', e => { if (e.button !== 0 || !vue) return; g = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, id: e.pointerId }; svg.setPointerCapture(e.pointerId); box.classList.add('glisse'); });
  svg.addEventListener('pointermove', e => { if (!g || e.pointerId !== g.id) return; g.dx = e.clientX - g.x; g.dy = e.clientY - g.y; const v = svg.querySelector('.vue'); if (v) v.setAttribute('transform', `translate(${g.dx} ${g.dy})`); });
  const lacher = e => { if (!g || e.pointerId !== g.id) return; const { dx, dy } = g; g = null; box.classList.remove('glisse');
    if (Math.abs(dx) + Math.abs(dy) > 3) { vue.cx -= dx; vue.cy -= dy; vue.auto = false; C.hideTip(); redessiner(); } };
  svg.addEventListener('pointerup', lacher); svg.addEventListener('pointercancel', lacher);
  svg.addEventListener('wheel', e => { e.preventDefault(); const now = Date.now(); if (now - molette < 220 || !e.deltaY) return; molette = now; const [x, y] = pos(e); zoomer(e.deltaY < 0 ? 1 : -1, x, y); }, { passive: false });
  svg.addEventListener('dblclick', e => { e.preventDefault(); const [x, y] = pos(e); zoomer(1, x, y); });
  box.addEventListener('click', e => { const b = e.target.closest('[data-carte]'); if (!b || !vue) return;
    if (b.dataset.carte === 'cadrer') { vue = null; redessiner(); } else zoomer(b.dataset.carte === 'plus' ? 1 : -1, vue.W / 2, vue.H / 2); });
};
const etatRoute = p => {
  const lr = pointsRoute(p.dep, p.etapes.map(e => e.p), p.arrivee); if (lr.length < 2) return null;
  const r = routeDe(p.dep, p.etapes.map(e => e.p), p.arrivee);
  return r && r.etat === 'ok' ? ['', 'Itinéraire par la route'] : r && r.etat === 'erreur' ? ['est', "Itinéraire indisponible : distances estimées"]
    : enLigne() ? ['est', 'Itinéraire par la route en cours de calcul'] : ['est', 'Hors connexion : distances estimées'];
};
const legende = (t, p) => { const r = etatRoute(p);
  return `<div class="legend carte-l">${t.dep === t.arr ? '<span><i class="lg-dep"></i>Départ et arrivée</span>' : '<span><i class="lg-dep"></i>Départ</span><span><i class="lg-arr"></i>Arrivée</span>'}<span><i class="lg-stop"></i>Arrêt</span>${r ? `<span><i class="lg-route${r[0] ? ' ' + r[0] : ''}"></i>${r[1]}</span>` : ''}<span><i class="lg-cpt"></i>Autre compte</span>${S.autour ? '<span><i class="lg-near"></i>Proche du parcours</span>' : ''}</div>`; };

// ---------- Complétion : comptes, lieux enregistrés, adresses de France ----------
// Sans accents ni ponctuation, chaque mot tapé doit commencer un mot du nom, de la ville, de l'adresse ou d'un contact.
// Une faute de frappe est tolérée sur les mots de 4 lettres et plus.
const norm = O.norm;
const lev = (a, b) => { if (Math.abs(a.length - b.length) > 1) return 2; let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length]; };
const proche = (t, w) => t.length >= 4 && [t.length - 1, t.length, t.length + 1].some(k => k <= w.length && lev(t, w.slice(0, k)) <= 1);
const fiche = p => { const c = p.compte;
  return { id: p.id, nom: p.nom, sub: c ? `${c.type}, ${p.ville}` : p.adresse, adr: c ? p.adresse : '',
    ic: p.genre === 'agence' ? 'portefeuille' : p.genre === 'domicile' ? 'accueil' : c ? (C.public(c) ? 'mairie' : 'entreprise') : 'pin',
    wn: norm(p.nom).split(' '), wl: norm(`${p.ville} ${p.adresse}`).split(' '), wt: norm(c ? `${c.type} ${c.statut}` : '').split(' ').filter(Boolean), contacts: c ? c.contacts.map(k => k.nom) : [] }; };
// Fiches des comptes, refaites quand D est reconstruit (saisie fluide avec un gros portefeuille).
let fiches = { src: null };
const fichesComptes = () => {
  if (fiches.src !== D.comptes || fiches.as !== S.as || fiches.admin !== porteeVue())
    fiches = { src: D.comptes, as: S.as, admin: porteeVue(), liste: C.mesComptes().map(c => fiche(lieuCompte(c))).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')) };
  return fiches.liste;
};
const score = (f, toks) => { let s = 0, contact = null, parAdr = false;
  for (const t of toks) {
    if (f.wn[0] && f.wn[0].startsWith(t)) s += 5;
    else if (f.wn.some(w => w.startsWith(t))) s += 3;
    else if (f.wl.some(w => w.startsWith(t))) { s += 2; parAdr = true; }
    else if (f.wt.some(w => w.startsWith(t))) s += 1;
    else { const k = f.contacts.find(c => norm(c).split(' ').some(w => w.startsWith(t)));
      if (k) { contact = contact || k; s += 1; } else if (f.wn.some(w => proche(t, w))) s += 1.5; else if (f.wl.some(w => proche(t, w))) { s += 0.5; parAdr = true; } else return null; }
  }
  if (toks.length > 1 && norm(f.nom).includes(toks.join(' '))) s += 2;
  return { s, contact, parAdr }; };
// Met en gras le début des mots qui correspondent à la saisie, accents compris.
const surligne = (txt, toks) => !toks.length ? esc(txt) : String(txt).split(/([\s\-'’,.()]+)/).map(part => {
  const n = norm(part); if (!n) return esc(part);
  const t = toks.filter(x => n.startsWith(x)).sort((a, b) => b.length - a.length)[0]; if (!t) return esc(part);
  let k = 0, c = 0; while (k < part.length && c < t.length) { c += norm(part[k]).length; k++; }
  return `<mark>${esc(part.slice(0, k))}</mark>${esc(part.slice(k))}`; }).join('');

// Adresses de France (API Adresse, en ligne, dès 3 caractères) : une recherche à la fois, résultats gardés quelques minutes.
const chercheur = window.Adresses ? window.Adresses.chercheur(250, { limite: 5 }) : null;
const resultatsBan = new Map();
const banConnu = q => { const x = resultatsBan.get(norm(q)); return x && Date.now() - x.t < (x.r.length ? 300000 : 20000) ? x.r : null; };
const titreComptes = () => (C.voitEquipe() ? 'Comptes' : 'Tes comptes');
// tour-add : un arrêt. tour-dep, tour-arr : départ et arrivée. tour-dom, tour-fix : une adresse seulement (domicile, correction).
const options = (cle, q) => {
  const toks = norm(q).split(' ').filter(Boolean), libre = cle === 'tour-dom' || cle === 'tour-fix', ext = cle === 'tour-dep' || cle === 'tour-arr', ajout = cle === 'tour-add';
  let groupes = [], ban = [], attente = false, horsLigne = false;
  if (!libre) {
    const t = etat(ecran().date), dans = new Set(t.arrets.map(cleArret)), mes = fichesComptes();
    const pris = id => ajout && (dans.has(id) || id === t.dep || id === t.arr);
    const note = id => { if (!ajout) return ''; const i = t.arrets.findIndex(a => cleArret(a) === id); return i >= 0 ? `arrêt ${i + 1}` : id === t.dep ? 'départ' : id === t.arr ? 'arrivée' : ''; };
    if (!toks.length) {
      const pr = ajout ? autour(t) : [];
      groupes = ext ? [['Lieux enregistrés', ['agence', 'domicile'].map(id => fiche(lieu(id)))], [titreComptes(), mes.filter(f => !dans.has(f.id)).slice(0, 6)]]
        : [pr.length ? ['Près de ta tournée', pr.slice(0, 6).map(x => ({ ...fiche(lieuCompte(x.c)), note: `à ${Math.round(x.near.d)} km` }))] : [titreComptes(), mes.filter(f => !pris(f.id)).slice(0, 6)]];
    } else {
      const res = fs => fs.map(f => { const r = score(f, toks); return r && { ...f, ...r, dis: pris(f.id), note: note(f.id) }; })
        .filter(Boolean).sort((a, b) => a.dis - b.dis || b.s - a.s || a.nom.localeCompare(b.nom, 'fr'));
      groupes = [ext ? ['Lieux enregistrés', res(['agence', 'domicile'].map(id => fiche(lieu(id))))] : null, [titreComptes(), res(mes).slice(0, 6)],
        ['Adresses enregistrées', res(D.adresses.map(a => fiche(lieu(a.id)))).slice(0, 5)]];
    }
  }
  if (q.trim().length >= 3) {
    if (!enLigne() || !chercheur) horsLigne = true;
    else { const r = banConnu(q); if (r) ban = r; else attente = true; }
  }
  if (ban.length) groupes.push(['Adresses en France', ban.map((r, i) => ({ id: 'ban:' + i, nom: r.type === 'municipality' ? r.ville : r.adresse || r.label, sub: r.type === 'municipality' ? `${r.cp}, commune` : `${r.cp} ${r.ville}`, ic: 'pin' }))]);
  return { q, toks, libre, ban, attente, horsLigne, groupes: groupes.filter(g => g && g[1].length) };
};
const lbHTML = (cle, o) => {
  const { q, toks, groupes } = o, info = (b, s) => `<div class="cb-vide" role="option" aria-disabled="true" aria-selected="false"><b>${b}</b>${s ? `<small>${s}</small>` : ''}</div>`;
  const t = o.libre ? null : etat(ecran().date), cur = cle === 'tour-dep' ? t.dep : cle === 'tour-arr' ? t.arr : null;
  let k = 0, html = groupes.map(([titre, xs], g) => `<div role="group" aria-labelledby="${cle}-g${g}"><div class="cb-g" id="${cle}-g${g}">${esc(titre)}</div>${xs.map(x => `<div class="cb-o" role="option" id="${cle}-o${k++}" data-v="${esc(x.id)}" aria-selected="false"${x.dis ? ' aria-disabled="true"' : ''}><span class="cb-ic">${C.icon(x.ic)}</span><span class="cb-t"><b>${surligne(x.nom, toks)}</b><small>${x.contact ? 'Contact : ' + surligne(x.contact, toks) : surligne(x.parAdr && x.adr ? x.adr : x.sub, toks)}</small></span>${x.id === cur ? `<span class="cb-n">${C.icon('check')}<span class="sr">choix actuel</span></span>` : x.note ? `<span class="cb-n">${esc(x.note)}</span>` : ''}</div>`).join('')}</div>`).join('');
  if (o.attente) html += info('Adresses en France', 'Recherche en cours…');
  if (o.horsLigne) html += info('Hors connexion', o.libre ? "La recherche d'adresse revient avec le réseau." : 'Les adresses de France reviennent avec le réseau ; tes comptes et tes lieux enregistrés restent proposés.');
  if (!html) html = o.libre ? info(q.trim().length < 3 ? "Tape au moins 3 caractères de l'adresse" : `Rien pour « ${esc(q.trim())} »`, q.trim().length < 3 ? '' : 'Vérifie le numéro, la rue et la commune.')
    : toks.length ? info(`Rien pour « ${esc(q.trim())} »`, 'Essaie un nom de compte, une ville, un contact ou une adresse.') : info('Aucun compte pour le moment', 'Importe ton fichier Excel, ou tape une adresse.');
  return html;
};
const combo = (id, label, val, ph) => `<div class="cb"><input id="${id}" class="cb-in" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-lb"${ph ? ` aria-label="${esc(label)}" placeholder="${esc(ph)}"` : ''} autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(val)}"><div class="cb-lb" id="${id}-lb" role="listbox" aria-label="${esc(label)}" hidden></div></div>`;

let cb = null, calme = false, voeu = null, fixe = null;
const actuel = inp => { const t = etat(ecran().date); return lieu(inp.id === 'tour-dep' ? t.dep : t.arr, t).nom; };
const requete = inp => ((inp.id === 'tour-dep' || inp.id === 'tour-arr') && inp.value === actuel(inp) ? '' : inp.value);
const statut = m => { const s = C.$('#tour-statut'); if (s) s.textContent = m; };
const actif = () => { if (!cb) return; cb.opts.forEach((o, k) => o.setAttribute('aria-selected', String(k === cb.i)));
  const o = cb.opts[cb.i]; if (!o) { cb.inp.removeAttribute('aria-activedescendant'); return; }
  cb.inp.setAttribute('aria-activedescendant', o.id);
  const lb = cb.lb; if (o.offsetTop - 30 < lb.scrollTop) lb.scrollTop = Math.max(0, o.offsetTop - 30); else if (o.offsetTop + o.offsetHeight > lb.scrollTop + lb.clientHeight) lb.scrollTop = o.offsetTop + o.offsetHeight - lb.clientHeight; };
const annoncer = o => { const n = cb.opts.length; statut(o.toks.length ? (n ? `${n} suggestion${n > 1 ? 's' : ''}` : 'Aucune suggestion') : ''); };
// Les adresses en ligne arrivent après les résultats locaux : la liste est complétée sans perdre la suggestion choisie.
const chercherEnLigne = (inp, q) => chercheur(q).then(r => {
  if (r === null) return;
  resultatsBan.set(norm(q), { r, t: Date.now() }); if (resultatsBan.size > 60) resultatsBan.delete(resultatsBan.keys().next().value);
  if (!cb || cb.inp !== inp || cb.q !== q) return;
  const v = cb.i >= 0 && cb.opts[cb.i] ? cb.opts[cb.i].dataset.v : null, haut = cb.lb.scrollTop, o = options(inp.id, q);
  cb.lb.innerHTML = lbHTML(inp.id, o); cb.opts = [...cb.lb.querySelectorAll('.cb-o:not([aria-disabled])')]; cb.ban = o.ban;
  cb.i = v ? cb.opts.findIndex(x => x.dataset.v === v) : -1; if (cb.i < 0 && cb.opts.length && o.toks.length) cb.i = 0;
  cb.lb.scrollTop = haut; actif(); annoncer(o);
}).catch(() => {});
const ouvrir = (inp, premier) => {
  const lb = document.getElementById(inp.getAttribute('aria-controls')); if (!lb) return;
  const o = options(inp.id, requete(inp));
  lb.innerHTML = lbHTML(inp.id, o); lb.hidden = false; lb.scrollTop = 0; inp.setAttribute('aria-expanded', 'true');
  // Place libre sous le champ, sans compter la barre d'onglets fixée en bas sur téléphone.
  const tb = document.querySelector('.tabbar'), barre = tb && getComputedStyle(tb).display !== 'none' ? tb.getBoundingClientRect().height : 0;
  const r = inp.getBoundingClientRect(), vh = window.visualViewport ? window.visualViewport.height : window.innerHeight, bas = vh - r.bottom - barre;
  lb.classList.toggle('vers-haut', bas < 300 && r.top > bas);
  cb = { inp, lb, opts: [...lb.querySelectorAll('.cb-o:not([aria-disabled])')], i: -1, ban: o.ban, q: o.q };
  if (cb.opts.length && (o.toks.length || premier)) cb.i = premier === 'dernier' ? cb.opts.length - 1 : 0;
  actif(); annoncer(o);
  if (o.attente) chercherEnLigne(inp, o.q);
};
const fermer = () => { if (!cb) return; const { inp, lb } = cb; cb = null;
  lb.hidden = true; lb.innerHTML = ''; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant');
  if (inp.id === 'tour-dep' || inp.id === 'tour-arr') inp.value = actuel(inp); };
// Après un changement : l'écran est redessiné sans sauter, le focus revient où il était (y compris après la mise à jour du Store).
const focusSur = el => { if (!el) return; calme = true; el.focus({ preventScroll: true }); calme = false; el.scrollIntoView({ block: 'nearest' }); };
const rendre = sel => { voeu = sel ? { sel, jusqua: Date.now() + 3000 } : null; const y = window.scrollY; C.render(); const f = document.querySelector('#view > .fade'); if (f) f.classList.remove('fade'); window.scrollTo(0, y); if (sel) focusSur(document.querySelector(sel)); };
const focusDiffere = sel => setTimeout(() => { const i = C.$(sel); if (i) i.focus(); }, 0);

// Adresse choisie en ligne : gardée parmi les lieux enregistrés de ce poste pour la retrouver ensuite.
const memoriser = async r => {
  const liste = locales(), deja = liste.find(a => num(a.lat) != null && Math.abs(num(a.lat) - r.lat) < 1e-5 && Math.abs(num(a.lon) - r.lon) < 1e-5);
  if (deja) return String(deja.id);
  const commune = r.type === 'municipality', id = 'adr-' + O.uuid().slice(0, 8);
  await St().local.ecrire('adresses', [{ id, nom: commune ? r.ville : r.adresse || r.label, adresse: commune ? '' : r.adresse, cp: r.cp, ville: r.ville, lat: r.lat, lon: r.lon }, ...liste].slice(0, 50));
  return id;
};
const enregistrerDomicile = async r => {
  try { await St().local.ecrire('domicile', { nom: 'Domicile', adresse: r.type === 'municipality' ? '' : r.adresse, cp: r.cp, ville: r.ville, lat: r.lat, lon: r.lon }); } catch (err) { C.toast(err.message); return; }
  C.close(); C.toast('Domicile enregistré sur ce poste');
};
const corrigerAdresse = async (id, r) => {
  const st = St(), l = id ? st.ligne('comptes', id) : null;
  if (!l || !peutModifier(l)) { C.toast("Tu ne peux pas modifier l'adresse de ce compte"); return; }
  const commune = r.type === 'municipality';
  const maj = { id: String(l.id), adresse: commune ? l.adresse || null : r.adresse || null, code_postal: CP.test(r.cp || '') ? r.cp : l.code_postal || null, ville: r.ville || l.ville || null, lat: r.lat, lon: r.lon };
  if (CP.test(r.citycode || '')) maj.code_insee = r.citycode;
  try { await st.enregistrer('comptes', maj); } catch (err) { C.toast(err.message); return; }
  C.close(); dire(`Adresse corrigée : ${l.nom} est sur la carte`);
};
const choisir = async (inp, v) => {
  const k = inp.id, r = v.startsWith('ban:') && cb && cb.ban ? cb.ban[+v.slice(4)] : null;
  fermer();
  if (k === 'tour-dom') { if (r) await enregistrerDomicile(r); return; }
  if (k === 'tour-fix') { if (r) await corrigerAdresse(fixe, r); return; }
  let id = v;
  if (v.startsWith('ban:')) { if (!r) return; try { id = await memoriser(r); } catch (err) { C.toast(err.message); return; } }
  const date = ecran().date, t0 = etat(date), p = lieu(id, t0);
  if (k === 'tour-add') {
    if (t0.arrets.some(a => cleArret(a) === id) || id === t0.dep || id === t0.arr) { C.toast(`${nomLong(p)} est déjà dans la tournée`); return; }
    modifier(date, t => { t.arrets.push(p.genre === 'compte' ? entreeCompte(id) : entreeAdresse(p)); reordonner(t); });
    rendre('#tour-add'); dire(`Ajouté à la tournée : ${nomLong(p)}${optiDe(date) ? ', ordre recalculé' : ''}`);
    if (p.genre === 'compte' && !situe(p)) localiser(id).catch(() => null);
    return;
  }
  const c2 = k === 'tour-dep' ? 'dep' : 'arr'; if (t0[c2] === id) return;
  const etait = t0.arrets.some(a => cleArret(a) === id);
  modifier(date, t => { t[c2] = id; t.arrets = t.arrets.filter(a => cleArret(a) !== id); reordonner(t); });
  rendre('#' + k);
  dire(`${c2 === 'dep' ? 'Départ' : 'Arrivée'} : ${nomLong(p)}${etait ? ', retiré des arrêts' : ''}${optiDe(date) ? ', ordre recalculé' : ''}`);
};
// L'heure de départ décale les heures d'arrivée sans redessiner le champ qu'on est en train de taper.
const majHeures = () => { const e = ecran(), t = etat(e.date), p = plan(t), jourD = dateDe(e.date), h = C.$('#tour-hdep'); if (!h) return;
  h.textContent = hm(t.h);
  // Les arrêts et la pause déjeuner sont redessinés (la pause peut changer de place) ; le champ de l'heure reste.
  const ol = C.$('.vline'), add = ol && ol.querySelector('li.add');
  if (add) { ol.querySelectorAll('li[data-id], li.pause').forEach(li => li.remove()); add.insertAdjacentHTML('beforebegin', lignesArrets(p, jourD)); }
  C.$('#tour-hfin').textContent = hm(p.fin); C.$('#tour-resume').textContent = resume(t, p); C.fig('fig-carte', drawMap); };

// ---------- Fenêtres : domicile, adresse d'un compte ----------
const reglerDomicile = () => { const d = D.domicile;
  C.modal(`<h2>Ton domicile</h2><p class="sub">Gardé sur ce poste seulement, jamais envoyé : il sert de départ ou d'arrivée à tes tournées.</p>
    <div class="tr-champ"><label class="f" for="tour-dom">Adresse</label>${combo('tour-dom', 'Adresse du domicile', situe(d) ? d.adresse : '', 'Numéro, rue et commune')}</div>
    <div class="acts">${situe(d) ? '<button class="btn" id="tour-dom-oublier">Oublier ce domicile</button>' : ''}<button class="btn" data-close>Fermer</button></div>`);
  focusDiffere('#tour-dom'); };
const corriger = id => { const c = C.compte(id); if (!c) return; fixe = c.id; const l = c._ligne || {};
  C.modal(`<h2>Corriger l'adresse</h2><p class="sub">${esc(c.nom)} n'a pas de position GPS. Choisis la bonne adresse dans la liste : sa position est enregistrée avec.</p>
    <div class="tr-champ"><label class="f" for="tour-fix">Adresse</label>${combo('tour-fix', `Adresse de ${c.nom}`, [l.adresse, l.code_postal, l.ville].filter(Boolean).join(' '), 'Numéro, rue et commune')}</div>
    <div class="acts"><button class="btn" data-close>Fermer</button></div>`);
  focusDiffere('#tour-fix'); };
// Lieu sans position GPS : repère et action pour la régler.
const manque = p => { if (situe(p) || p.genre === 'inconnu') return '';
  const act = p.genre === 'agence' ? (C.isAdmin() ? '<a href="#admin">à régler dans Administration</a>' : "<small>adresse de l'agence à faire régler par l'administrateur</small>")
    : p.genre === 'domicile' ? '<button class="btn sm" data-trdomicile="1">Régler mon domicile</button>'
    : p.genre === 'compte' && peutModifier(p.compte) ? `<button class="btn sm" data-trcorriger="${esc(p.id)}">${C.icon('pin')}Corriger l'adresse</button>` : '';
  return `<span class="tr-manque"><span class="pill amb">${C.icon('alerte')}sans position GPS</span>${act}</span>`; };

// ---------- Écran ----------
const jours = e => { const a = jour(0), d = jour(1), autre = e.date !== a && e.date !== d;
  return `<div class="chips tr-jours" role="group" aria-label="Jour de la tournée"><button class="chip" data-trjour="${a}" aria-pressed="${e.date === a}">Aujourd'hui</button><button class="chip" data-trjour="${d}" aria-pressed="${e.date === d}">Demain</button><input type="date" id="tour-date" class="tr-date${autre ? ' on' : ''}" value="${esc(e.date)}" aria-label="Autre jour"></div>`; };
const arret = (e, i, n, jourD) => { const p = e.p, c = p.compte, nom = esc(nomLong(p));
  return `<li data-id="${esc(e.id)}"><b class="h">${hm(e.arr)}</b><span class="dot">${i + 1}</span>
    <div class="t">${c ? `<a href="#" data-compte="${esc(c.id)}"><b>${esc(p.nom)}</b></a>` : `<b>${esc(p.nom)}</b>`} <span class="al">${etiquettes(e)}</span><small class="tr-l">${situe(p) && e.d > 0.05 ? `<span>${Math.round(e.d)} km, ${duree(e.route)}</span>` : ''}${choixDuree(e)}<span>${esc(c ? c.horaires || p.adresse : p.adresse)}</span></small>${manque(p)}${e.note || e.fixe != null ? `<small class="tr-note">${e.rdv && e.prevu == null ? `<b>Rendez-vous à ${hm(e.rdv.h)}</b> : ${esc(e.rdv.objet)}${e.note ? ' · ' : ''}` : e.prevu != null ? `<b>Prévu à ${hm(e.prevu)}</b>${e.note ? ' · ' : ''}` : ''}${esc(e.note)}</small>` : ''}</div>
    <div class="st-a">${window.Natif.estMobile || C.tel() ? (p.genre === 'inconnu' ? '' : `<a class="btn sm pri wz-tel" href="${esc(C.waze(p))}" target="_blank" rel="noopener" aria-label="Waze vers ${nom}">${C.icon('nav')}Waze</a>`) : `<button class="btn sm ico" data-trqr="${esc(e.id)}" aria-label="QR code Waze vers ${nom}" data-tip="QR code Waze pour cet arrêt seul"${p.genre === 'inconnu' ? ' disabled' : ''}>${C.icon('qr')}</button>`}<button class="btn sm ico ghost" data-trretire="${esc(e.id)}" aria-label="Retirer ${nom} de la tournée" data-tip="Retirer de la tournée">${C.icon('x')}</button><button class="grip" data-trmove="${esc(e.id)}" aria-label="Déplacer ${nom}, arrêt ${i + 1} sur ${n}" aria-describedby="tour-aide" data-tip="Glisser pour changer l'ordre">${C.icon('grip')}</button></div></li>`; };
const lignesArrets = (p, jourD) => p.etapes.map((x, i) => (x.pause != null ? pauseLi(x.pause) : '') + arret(x, i, p.etapes.length, jourD)).join('');
// Gain de l'optimisation : le temps d'abord (c'est ce qui compte en prospection), sinon les kilomètres.
const gainOpti = (o, p) => { if (!o) return ''; const r = [], a = (o.avantAlertes || 0) - (p.alertes || 0), min = o.avantFin != null ? Math.round(o.avantFin - p.fin) : 0, km = Math.round(o.avant - p.km);
  if (a > 0) r.push(`${a} passage${a > 1 ? 's' : ''} hors horaires évité${a > 1 ? 's' : ''}`);
  if (min >= 5) r.push(`${duree(min)} de gagnées`);
  if (km >= 1) r.push(`${km} km de moins`);
  return r.join(', '); };

C.screens.tournee = { render() {
  const e = ecran(), t = etat(e.date), p = plan(t), jourD = dateDe(e.date), n = p.etapes.length, near = S.autour ? autour(t) : [];
  const opti = optiDe(e.date), gain = gainOpti(opti, p), off = n ? '' : ' disabled', sans = p.etapes.filter(x => !situe(x.p) && x.p.genre !== 'inconnu').length;
  return `<div class="head"><div><h1>Tournée du ${esc(C.fjour(jourD))}</h1><p id="tour-resume">${esc(resume(t, p))}</p>${jours(e)}</div>
    <div class="acts"><button class="chip" id="autour" aria-pressed="${!!S.autour}"${off}>Prospects autour</button>${C.tel() ? '' : `<button class="btn" id="feuille"${off}>${C.icon('print')}Feuille de route</button>`}<button class="btn" id="opti"${opti || n < 2 ? ' disabled' : ''}>${opti ? `${C.icon('check')}Ordre optimisé` : "Optimiser l'ordre"}</button>${window.Natif.estMobile || C.tel() ? '' : `<button class="btn pri" id="qrtour"${off}>${C.icon('qr')}Envoyer au téléphone</button>`}</div></div>
  <div class="tour"><section class="card" aria-labelledby="tour-titre"><div class="bandh"><h2 id="tour-titre">Ordre de passage</h2>${gain ? `<span class="pill ok">${C.icon('check')}${gain}</span>` : ''}</div>
      <ol class="vline">
      <li class="ag"><b class="h" id="tour-hdep">${hm(t.h)}</b><span class="dot"></span><div class="t extr"><label for="tour-dep">Départ</label>${combo('tour-dep', 'Lieu de départ', p.dep.nom)}<input type="time" id="tour-heure" class="heure" value="${O.hhmm(t.h)}" step="300" aria-label="Heure de départ">${manque(p.dep)}</div></li>
      ${lignesArrets(p, jourD)}
      <li class="add"><span class="h"></span><span class="dot">${C.icon('ajout')}</span><div class="t">${combo('tour-add', 'Ajouter un arrêt', '', 'Ajouter un compte ou une adresse')}</div></li>
      <li class="ag"><b class="h" id="tour-hfin">${hm(p.fin)}</b><span class="dot"></span><div class="t extr"><label for="tour-arr">Arrivée</label>${combo('tour-arr', "Lieu d'arrivée", p.arrivee.nom)}<small>${Math.round(p.retour)} km</small>${manque(p.arrivee)}</div></li></ol>
      <p class="sr" id="tour-aide">Flèches haut et bas pour changer l'ordre de passage.</p>
      ${sans ? `<div class="alerte warn mt">${C.icon('alerte')}<div><b>${sans} arrêt${sans > 1 ? 's' : ''} sans position GPS</b><p>Distances et heures approximatives, et la page Waze ${sans > 1 ? 'les saute' : 'le saute'} : corrige ${sans > 1 ? 'leur' : 'son'} adresse.</p></div></div>` : ''}
      ${S.autour ? `<div class="bandh sep"><h2>À moins de ${RAYON} km du parcours</h2></div>${near.map(x => `<div class="row"><div class="t"><b>${esc(x.c.nom)}</b><br><small>${Math.round(x.near.d)} km de ${esc(x.near.p.ville || x.near.p.nom)}, ${esc(x.c.statut.toLowerCase())}</small></div><button class="btn sm" data-tradd="${esc(x.c.id)}">${C.icon('ajout')}Ajouter</button></div>`).join('') || '<p class="empty">Aucun autre compte à proximité.</p>'}` : ''}</section>
    <section class="card mapc"><div class="fig carte" id="fig-carte"><svg role="img" aria-label="${esc(`Carte : départ ${nomLong(p.dep)}, ${n} arrêt${n > 1 ? 's' : ''}, arrivée ${nomLong(p.arrivee)}`)}"></svg>
      <div class="carte-ctl"><button type="button" class="btn sm ico" data-carte="plus" aria-label="Zoomer" title="Zoomer">+</button><button type="button" class="btn sm ico" data-carte="moins" aria-label="Dézoomer" title="Dézoomer">−</button><button type="button" class="btn sm ico" data-carte="cadrer" aria-label="Recadrer sur la tournée" title="Recadrer sur la tournée">${C.icon('pin')}</button></div>
      <small class="carte-src">Fond et itinéraire : IGN</small></div>${legende(t, p)}</section></div>
  <div class="sr" id="tour-statut" role="status" aria-live="polite"></div>`;
}, after() {
  C.fig('fig-carte', drawMap);
  const box = C.$('#fig-carte'); if (box) brancherCarte(box);
  { const t = etat(ecran().date), p = plan(t); demanderRoute(p.dep, p.etapes.map(e => e.p), p.arrivee); }
  // Écran redessiné après un enregistrement : le focus revient sur la commande utilisée juste avant.
  if (voeu && Date.now() < voeu.jusqua) { const a = document.activeElement; if (!a || a === document.body) focusSur(document.querySelector(voeu.sel)); }
  geoAuto();
} };

// ---------- Envoi au téléphone : un QR code par appli ----------
// Plus le lien est long, plus le QR code a de modules : il est alors affiché plus grand.
const tailleQR = svg => { const m = /viewBox="0 0 (\d+)/.exec(svg), N = m ? +m[1] : 0; return N > 93 ? ' q3' : N > 73 ? ' q2' : ''; };
const svgQR = (url, px, ec) => { try { return QR.svg(url, px, ec); } catch (e) { return ''; } };
const carteQR = (titre, tag, lien, ec, texte) => { const qr = svgQR(lien, 196, ec);
  return `<div class="qrc"><div class="qrh"><b>${titre}</b><span class="pill ${tag[1]}">${tag[0]}</span></div>${qr ? `<div class="qrimg${tailleQR(qr)}">${qr}</div>` : ''}<p>${texte}</p><a class="btn only-tel" href="${esc(lien)}" target="_blank" rel="noopener">Ouvrir sur ce téléphone</a><a class="btn sm only-pc" href="${esc(lien)}" target="_blank" rel="noopener">${C.icon('lien')}Voir sur ce PC</a></div>`; };
// Aperçu de la page Waze, dessiné ici : l'appli n'affiche aucune page extérieure dans un cadre.
const apercuTel = (t, p) => `<div class="tel-apercu" role="group" aria-label="Aperçu de la page Waze sur le téléphone"><div class="ta-h"><b>Tournée</b><small>${esc(C.fjour(dateDe(t.date)))}</small></div>
  <ol>${p.etapes.filter(e => situe(e.p)).map((e, i) => `<li><span class="n">${i + 1}</span><span class="t"><b>${esc(nomLong(e.p))}</b><small>vers ${hm(e.arr)}</small></span><span class="w">Waze</span></li>`).join('')}</ol>
  <small class="sub">${esc(finLigne(t, p))} vers ${hm(p.fin)}</small></div>`;
const envoiTel = () => {
  const t = etat(ecran().date), p = plan(t), n = p.etapes.length, maps = liensMaps(t, p), waze = liensWaze(t, p), sans = p.etapes.filter(x => !situe(x.p));
  const fin = !pourMaps(p.arrivee) ? '' : t.arr === 'agence' ? "le retour à l'agence" : t.arr === 'domicile' ? 'le retour au domicile' : `l'arrivée (${esc(nomLong(p.arrivee))})`;
  C.modal(`<h2>Envoyer la tournée au téléphone</h2><p class="sub">Scanne avec l'appareil photo du téléphone, au moment de partir. Choisis l'appli que tu utilises.</p>
  ${sans.length ? `<div class="alerte warn">${C.icon('alerte')}<div><b>${sans.length > 1 ? `${sans.length} arrêts sans position GPS` : 'Un arrêt sans position GPS'} : ${esc(sans.map(x => x.p.nom).join(', '))}</b><p>Google Maps ${sans.length > 1 ? 'les cherche' : 'le cherche'} par l'adresse écrite, la page Waze ${sans.length > 1 ? 'les saute' : 'le saute'}. Corrige l'adresse depuis la tournée.</p></div></div>` : ''}
  <div class="envoi"><div class="qrs">
    ${maps.map((m, i) => carteQR('Google Maps', maps.length > 1 ? [`partie ${i + 1} sur ${maps.length}`, 'ok'] : ['tout le trajet', 'ok'], m.url, 'M',
      maps.length > 1 ? (m.de > n ? `Le dernier trajet : ${fin}.` : `Arrêts ${m.de} à ${m.a}, dans l'ordre.`) : `Part de là où tu es, enchaîne les ${n} arrêts dans l'ordre${fin ? `, puis ${fin}` : ''}.`)).join('')}
    ${waze.length ? waze.map((w, i) => carteQR('Waze', waze.length > 1 ? [`page ${i + 1} sur ${waze.length}`, 'teal'] : ['arrêt par arrêt', 'teal'], w.url, 'L',
      waze.length > 1 ? `Arrêts ${w.de} à ${w.a}. Scanne les ${waze.length} QR codes avant de partir : chaque page s'ouvre dans son onglet et enchaîne sur la suivante.` : 'Une page avec un gros bouton Waze par arrêt. Après chaque visite, le suivant est prêt.')).join('')
      : `<div class="qrc"><div class="qrh"><b>Waze</b><span class="pill amb">indisponible</span></div><p>La page Waze a besoin de la position GPS des arrêts : corrige leur adresse.</p></div>`}
  </div>
  <div class="telw">${apercuTel(t, p)}<small class="sub">Aperçu de la page Waze</small></div></div>
  <p class="foot-note" tabindex="0" data-tip="Waze n'accepte qu'une destination par lien : la page enchaîne les arrêts à ta place. Elle est en ligne à l'adresse réglée dans Administration, sans aucune donnée client : les arrêts voyagent dans le lien.">${C.icon('info')}Pourquoi une page pour Waze ?</p>`, true);
};
const feuille = () => {
  const t = etat(ecran().date), p = plan(t), n = p.etapes.length, maps = liensMaps(t, p), waze = liensWaze(t, p), jourTxt = C.fjour(dateDe(t.date)), fiches = new Set(p.etapes.filter(x => x.p.compte).map(x => x.p.compte.id)).size;
  const qr = (url, ec, titre, sous) => { const s = svgQR(url, 124, ec); return s ? `<div class="${tailleQR(s).trim()}">${s}<p><b>${titre}</b><br>${sous}</p></div>` : ''; };
  C.modal(`<h2>Feuille de route</h2><p class="sub">${esc(jourTxt)}, ${n} visite${n > 1 ? 's' : ''}</p><div class="paper">${C.entete('Feuille de route', esc(jourTxt))}
    <div class="fr-qrs">${maps.map((m, i) => qr(m.url, 'M', `Google Maps${maps.length > 1 ? ' ' + (i + 1) : ''}`, maps.length > 1 ? (m.de > n ? 'dernier trajet' : `arrêts ${m.de} à ${m.a}`) : 'tout le trajet')).join('')}${waze.map((w, i) => qr(w.url, 'L', `Waze${waze.length > 1 ? ' ' + (i + 1) : ''}`, waze.length > 1 ? `arrêts ${w.de} à ${w.a}` : 'arrêt par arrêt')).join('')}</div>
    <table class="fr"><thead><tr><th>Heure</th><th>Arrêt</th><th>Téléphone</th><th>Ouverture</th></tr></thead><tbody>
    <tr><td>${hm(t.h)}</td><td><b>Départ : ${esc(nomLong(p.dep))}</b></td><td></td><td></td></tr>
    ${p.etapes.map((x, i) => { const c = x.p.compte; return `${x.pause != null ? `<tr><td>${hm(x.pause)}</td><td><i>Pause déjeuner (${Tr.R.DEJ} min)</i></td><td></td><td></td></tr>` : ''}<tr><td>${hm(x.arr)}</td><td><b>${i + 1}. ${esc(x.p.nom)}</b><br>${esc(x.p.adresse || x.p.ville)}</td><td>${esc(c ? c.tel : '')}</td><td>${esc(c ? c.horaires : '')}</td></tr>`; }).join('')}
    <tr><td>${hm(p.fin)}</td><td><b>${esc(finLigne(t, p))}</b></td><td></td><td></td></tr></tbody></table></div>
    ${fiches && C.terrain.feuilleCompte ? [...new Map(p.etapes.filter(x => x.p.compte).map(x => [x.p.compte.id, x.p.compte])).values()].map(c => C.terrain.feuilleCompte(c, dateDe(t.date), " fr-fiche")).join("") : ""}
    ${fiches ? `<label class="check"><input type="checkbox" id="avecfiches" checked> Joindre une fiche de prospection pré-remplie par compte visité (${fiches}) : ce que l'on sait déjà est imprimé, le reste en blanc</label>` : ''}
    <div class="acts"><button class="btn pri" id="imprimerroute">${C.icon('print')}Imprimer ou PDF</button><button class="btn" data-close>Fermer</button></div>`, true);
};

// ---------- Événements ----------
const changerJour = iso => { if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return; const e = ecran(); if (e.date === iso) return;
  sauver(e.date).catch(echec); e.date = iso; rendre(C.$(`[data-trjour="${iso}"]`) ? `[data-trjour="${iso}"]` : '#tour-date'); };
document.addEventListener('click', e => {
  const o = e.target.closest && e.target.closest('.cb-o'); if (o) { if (cb && !o.hasAttribute('aria-disabled')) choisir(cb.inp, o.dataset.v); return; }
  const b = e.target.closest && e.target.closest('button'); if (!b) return;
  if (b.dataset.trjour) changerJour(b.dataset.trjour);
  if (b.id === 'qrtour') envoiTel();
  if (b.id === 'opti') { const d = ecran().date; modifier(d, t => optimiserVerifie(t, true)); rendre('#qrtour');
    const o = optiDe(d), p1 = plan(etat(d)), g = gainOpti(o, p1);
    dire(o.vus[0] === o.vus[1] ? `L'ordre actuel est déjà le plus rapide : retour vers ${hm(p1.fin)}` : `Ordre optimisé${g ? ` : ${g}` : ''}, retour vers ${hm(p1.fin)}${p1.route ? '' : ' (estimé, vérification par la route en cours)'}`); }
  if (b.id === 'autour') { S.autour = !S.autour; rendre('#autour'); }
  if (b.dataset.tradd) { const id = b.dataset.tradd, d = ecran().date, c = C.compte(id); if (!c) return;
    const ids = [...document.querySelectorAll('[data-tradd]')].map(x => x.dataset.tradd), i = ids.indexOf(id), suite = ids[i + 1] || ids[i - 1];
    modifier(d, t => { if (!t.arrets.some(a => cleArret(a) === id)) { t.arrets.push(entreeCompte(id)); reordonner(t); } });
    rendre(suite ? `[data-tradd="${attr(suite)}"]` : '#autour'); dire(`Ajouté à la tournée : ${c.nom}`); }
  if (b.dataset.trretire) { const k = b.dataset.trretire, d = ecran().date, t0 = etat(d), i = t0.arrets.findIndex(a => cleArret(a) === k); if (i < 0) return;
    const nom = nomLong(arretsDe(t0)[i].p);
    modifier(d, t => { t.arrets = t.arrets.filter(a => cleArret(a) !== k); reordonner(t); });
    const t1 = etat(d), s = t1.arrets[Math.min(i, t1.arrets.length - 1)];
    rendre(s ? `[data-trretire="${attr(cleArret(s))}"]` : '#tour-add'); dire(`Retiré de la tournée : ${nom}`); }
  if (b.dataset.trqr) { const a = arretsDe(etat(ecran().date)).find(x => x.id === b.dataset.trqr); if (!a) return; const url = C.waze(a.p);
    C.modal(`<h2>${esc(nomLong(a.p))}</h2><p class="sub">Scanne avec l'appareil photo du téléphone : Waze s'ouvre sur cet arrêt.</p><div class="envoi un">${carteQR('Waze', ['un arrêt', ''], url, 'M', esc(a.p.compte ? [a.p.ville, a.p.compte.horaires].filter(Boolean).join(', ') : a.p.adresse))}</div>`); }
  if (b.dataset.trcorriger) corriger(b.dataset.trcorriger);
  if (b.dataset.trdomicile) reglerDomicile();
  if (b.id === 'tour-dom-oublier') St().local.ecrire('domicile', null).then(() => { C.close(); C.toast('Domicile oublié sur ce poste'); }).catch(err => C.toast(err.message));
  if (b.id === 'feuille') feuille();
  // Les fiches jointes sont dans la fenêtre : l'impression les prend si la case est cochée (ecrans.css, @media print).
  if (b.id === 'imprimerroute') window.Natif.imprimer().catch(err => C.toast(err && err.message ? err.message : 'Impression impossible'));
});

// Complétion au clavier : flèches pour parcourir, Entrée pour choisir, Échap pour fermer puis vider.
document.addEventListener('keydown', e => {
  const el = e.target; if (!el.matches) return;
  if (el.matches('.cb-in[id^="tour-"]')) {
    const ouvert = cb && cb.inp === el;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const bas = e.key === 'ArrowDown';
      if (!ouvert) { ouvrir(el, bas ? 'premier' : 'dernier'); return; }
      const n = cb.opts.length; if (!n) return; cb.i = bas ? (cb.i + 1) % n : (cb.i <= 0 ? n - 1 : cb.i - 1); actif(); }
    else if (e.key === 'Enter') { if (ouvert && cb.i >= 0 && cb.opts[cb.i]) { e.preventDefault(); choisir(el, cb.opts[cb.i].dataset.v); } }
    else if (e.key === 'Escape') {
      if (ouvert) { e.preventDefault(); e.stopPropagation(); fermer(); if (el.id === 'tour-dep' || el.id === 'tour-arr') el.select(); }
      else if (el.id === 'tour-add' && el.value) { e.preventDefault(); e.stopPropagation(); el.value = ''; } }
    else if (e.key === 'Tab' && ouvert) fermer();
    return;
  }
  const g = el.closest('.grip[data-trmove]');
  if (g && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault();
    const id = g.dataset.trmove, t0 = etat(ecran().date), k = t0.arrets.findIndex(a => cleArret(a) === id) + (e.key === 'ArrowUp' ? -1 : 1); if (k < 0 || k >= t0.arrets.length) return;
    deplacer(id, k); rendre(`.grip[data-trmove="${attr(id)}"]`); }
}, true);
document.addEventListener('focusin', e => { const el = e.target; if (calme || !el.matches || !el.matches('.cb-in[id^="tour-"]')) return;
  if (el.id === 'tour-dep' || el.id === 'tour-arr') { el.select(); el.dataset.sel = '1'; setTimeout(() => delete el.dataset.sel, 400); }
  ouvrir(el); });
document.addEventListener('focusout', e => { if (cb && e.target === cb.inp) fermer(); });
// Un clic dans la liste ne doit pas faire perdre le focus au champ.
document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('.cb-lb')) e.preventDefault(); });
document.addEventListener('mouseup', e => { if (e.target.dataset && e.target.dataset.sel) { e.preventDefault(); delete e.target.dataset.sel; } });
document.addEventListener('mousemove', e => { if (!cb || !e.target.closest) return; const o = e.target.closest('.cb-o:not([aria-disabled])'); if (!o) return; const k = cb.opts.indexOf(o); if (k >= 0 && k !== cb.i) { cb.i = k; actif(); } });
document.addEventListener('input', e => { const el = e.target;
  if (el.matches && el.matches('.cb-in[id^="tour-"]')) ouvrir(el);
  if (el.id === 'tour-heure') { const m = minutes(el.value); if (m != null) { modifier(ecran().date, t => { t.h = m; }); majHeures(); } } });
document.addEventListener('change', e => { if (e.target.id === 'tour-date') changerJour(e.target.value);
  // Temps sur place d'un arrêt : vide = automatique.
  const s = e.target.closest && e.target.closest('[data-trduree]'); if (!s) return;
  const id = s.dataset.trduree, v = num(s.value), d = ecran().date;
  modifier(d, t => { const a = t.arrets.find(x => cleArret(x) === id); if (!a) return; if (v > 0) { a.duree = v; a.duree_fixe = true; } else { a.duree = null; delete a.duree_fixe; } reordonner(t); });
  rendre(`[data-trduree="${attr(id)}"]`); });
// Fermeture de la fenêtre : les brouillons partent tout de suite.
window.addEventListener('pagehide', () => { brouillons.forEach((b, k) => { const i = k.indexOf('|'); sauver(k.slice(i + 1), k.slice(0, i)).catch(() => null); }); });

// Glisser un arrêt par sa poignée pour changer l'ordre.
let gl = null;
document.addEventListener('pointerdown', e => {
  const g = e.target.closest && e.target.closest('.grip[data-trmove]'); if (!g || e.button !== 0) return;
  const li = g.closest('li'), rows = [...li.parentElement.querySelectorAll('li[data-id]')]; if (rows.length < 2) return;
  e.preventDefault(); if (C.hideTip) C.hideTip();
  gl = { id: g.dataset.trmove, li, rows, from: rows.indexOf(li), to: rows.indexOf(li), y0: e.clientY, mids: rows.map(r => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; }) };
  g.setPointerCapture(e.pointerId); li.classList.add('drag');
});
document.addEventListener('pointermove', e => { if (!gl) return;
  gl.li.style.transform = `translateY(${e.clientY - gl.y0}px)`;
  let to = 0; gl.mids.forEach((m, k) => { if (k !== gl.from && e.clientY > m) to++; }); gl.to = to;
  const autres = gl.rows.filter(r => r !== gl.li);
  autres.forEach((r, k) => { r.classList.toggle('drop-avant', k === to); r.classList.toggle('drop-apres', to === autres.length && k === autres.length - 1); }); });
const finGlisse = ok => { if (!gl) return; const { id, from, to, li, rows } = gl; gl = null;
  if (ok && to !== from) { deplacer(id, to); rendre(`.grip[data-trmove="${attr(id)}"]`); const t1 = etat(ecran().date), a = arretsDe(t1)[to]; dire(`${a ? nomLong(a.p) : 'Arrêt'} : arrêt ${to + 1} sur ${t1.arrets.length}`); }
  else { li.classList.remove('drag'); li.style.transform = ''; rows.forEach(r => r.classList.remove('drop-avant', 'drop-apres')); } };
document.addEventListener('pointerup', () => finGlisse(true));
document.addEventListener('pointercancel', () => finGlisse(false));

// ---------- Tournée préparée par l'assistant ----------
// Aperçu d'un jour : lieux, heures estimées (HH:MM), distance. Ce que l'assistant lit et ce qu'il annonce.
const apercu = date => {
  const t = etat(date), p = plan(t), lieuTxt = x => sansVideT({ nom: nomLong(x), adresse: x.adresse || null, sans_position_gps: !situe(x) && x.genre !== 'inconnu' ? true : null });
  return { date, heure_depart: O.hhmm(t.h), depart: lieuTxt(p.dep), arrivee: lieuTxt(p.arrivee), visites: p.etapes.length, km: Math.round(p.km), par_la_route: p.route || null,
    fin_estimee: O.hhmm(p.fin), resume: resume(t, p),
    arrets: p.etapes.map((e, i) => sansVideT({ ordre: i + 1, nom: nomLong(e.p), compte_id: t.arrets[i] && t.arrets[i].compte_id ? String(t.arrets[i].compte_id) : null,
      adresse: e.p.adresse || null, arrivee_estimee: O.hhmm(e.arr), duree_minutes: e.duree, heure_prevue: e.prevu != null ? O.hhmm(e.prevu) : null, note: e.note || null,
      sans_position_gps: !situe(e.p) && e.p.genre !== 'inconnu' ? true : null })) };
};
const sansVideT = o => { const r = {}; Object.entries(o).forEach(([k, v]) => { if (v !== null && v !== undefined && v !== '') r[k] = v; }); return r; };
// o : { depart, arrivee : 'agence' | 'domicile' | { nom, adresse, cp, ville, lat, lon } ; heure : minutes depuis minuit ;
//       arrets : [{ compte_id } | { lieu: { nom, adresse, cp, ville, lat, lon } }, avec heure 'HH:MM', duree, note] ; remplacer }.
// Un compte déjà présent est mis à jour (heure, durée, note), pas ajouté deux fois. Renvoie { avant, apres } :
// avant est l'état d'avant, à passer à restaurer() pour annuler.
const remplir = async (date, o = {}) => {
  const st = St(); if (!st || !st.pret || !S.as) throw new Error("Co'Pro n'est pas encore prêt : réessaie dans un instant.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new Error('Date de tournée invalide.');
  const avant = O.copie(etat(date)), place = (t, x) => {
    if (x === 'agence' || x === 'domicile') return x;
    if (!x || typeof x !== 'object') return null;
    const id = 'ia-' + O.uuid().slice(0, 8);
    t.lieux[id] = { nom: String(x.nom || x.adresse || 'Adresse').slice(0, 120), adresse: x.adresse || null, cp: x.cp || null, ville: x.ville || null, lat: num(x.lat), lon: num(x.lon) };
    return id;
  };
  await modifier(date, t => {
    if (o.remplacer) t.arrets = [];
    const dep = o.depart !== undefined ? place(t, o.depart) : null, arr = o.arrivee !== undefined ? place(t, o.arrivee) : null;
    if (dep) { t.dep = dep; if (!arr) t.arr = dep; }
    if (arr) t.arr = arr;
    if (num(o.heure) != null) t.h = num(o.heure);
    (Array.isArray(o.arrets) ? o.arrets : []).forEach(a => {
      const e = a.compte_id ? entreeCompte(a.compte_id) : { compte_id: null, lieu_id: 'ia-' + O.uuid().slice(0, 8), lieu: a.lieu, heure: null, duree: null, note: null };
      if (a.heure) e.heure = String(a.heure); if (num(a.duree) > 0) { e.duree = num(a.duree); e.duree_fixe = true; } if (a.note) e.note = String(a.note).slice(0, 1000);
      const i = a.compte_id ? t.arrets.findIndex(x => String(x.compte_id) === String(a.compte_id)) : -1;
      if (i >= 0) { t.arrets[i] = { ...t.arrets[i], heure: e.heure, duree: e.duree, note: e.note || t.arrets[i].note || null }; if (e.duree_fixe) t.arrets[i].duree_fixe = true; else delete t.arrets[i].duree_fixe; } else t.arrets.push(e);
    });
  }, true);
  marquerOpti(date, null);
  if (!C.estDemo() && enLigne()) etat(date).arrets.map(a => a.compte_id).filter(Boolean).slice(0, 8).reduce((p, id) => p.then(() => localiser(String(id))).catch(() => null), Promise.resolve());
  return { avant, apres: apercu(date) };
};
// Remet un jour dans l'état rendu par remplir() (annulation d'une action de l'assistant).
const restaurer = (date, avant) => modifier(date, t => {
  t.arrets = (avant && Array.isArray(avant.arrets) ? avant.arrets : []).map(a => ({ ...a }));
  t.dep = avant && avant.dep ? avant.dep : defaut(); t.arr = avant && avant.arr ? avant.arr : t.dep;
  if (avant && num(avant.h) != null) t.h = num(avant.h);
  t.lieux = avant && avant.lieux ? { ...avant.lieux } : {}; t.depart = avant && avant.depart ? { ...avant.depart } : {};
}, true).then(() => { marquerOpti(date, null); return apercu(date); });
// Ouvre l'écran Tournée sur un jour.
const ouvrirJour = date => { S.tourPour = { as: S.as, date }; C.go('tournee'); };

// ---------- Pour les autres écrans et les tests ----------
C.tournee = {
  remplir, restaurer, apercu: date => apercu(date || prochaine()), ouvrirJour,
  ajouterArret, prochaine,
  etat: date => O.copie(etat(date || prochaine())),
  liens: date => { const t = etat(date || prochaine()), p = plan(t); return { waze: liensWaze(t, p), maps: liensMaps(t, p) }; },
  enregistrer: date => sauver(date || prochaine()),
  // Itinéraire par la route (service IGN, demandé si besoin) : état et nombre de lieux envoyés (le domicile n'en fait jamais partie).
  route: date => { const t = etat(date || prochaine()), p = plan(t), a = p.etapes.map(e => e.p); demanderRoute(p.dep, a, p.arrivee); const r = routeDe(p.dep, a, p.arrivee); return { etat: r ? r.etat : null, points: pointsRoute(p.dep, a, p.arrivee).length }; },
  // Tournée d'un jour pour « Ma journée » : arrêts dans l'ordre, heure d'arrivée estimée (minutes depuis minuit).
  duJour: date => { const t = etat(date || jour(0)); if (!t.arrets.length) return null; const p = plan(t);
    return { depart: t.h, fin: p.fin, km: p.km, arrets: p.etapes.map((e, i) => ({ compte: t.arrets[i] && t.arrets[i].compte_id ? String(t.arrets[i].compte_id) : null, nom: e.p.nom, arr: e.arr, duree: e.duree })) }; }
};
}
