// Phoning : sessions d'appels (mardi et jeudi par défaut, objectif 60 appels), enchaînées au clavier.
// File d'appels : prospects et suspects de mon portefeuille, joignables, sans opposition, les plus
// intéressants d'abord (rappels dus, fins de contrat, marchés ouverts, analyses IA), et jamais les mêmes
// en boucle : chaque résultat met la structure en pause pour un délai (DELAIS), un appel par jour au plus.
// Chaque appel est un échange « appel » avec son résultat (interactions.resultat).
{
const C = window.Copro, S = C.S, esc = C.esc, O = window.Outils;
const St = () => window.Store;
const T = C.terrain;
const P = C.phoning = C.phoning || {};

// Résultats, dans l'ordre des touches 1 à 9. traite : la conversation a eu lieu, les rappels dus sont faits.
const RES = {
  pas_de_reponse: { l: 'Pas de réponse', decroche: false },
  messagerie: { l: 'Messagerie', decroche: false },
  barrage: { l: 'Barrage, absent', decroche: true },
  rappeler: { l: 'À rappeler', decroche: true, traite: true, panneau: true },
  mail: { l: 'Mail à faire', decroche: true, traite: true, panneau: true },
  rdv: { l: 'RDV pris', decroche: true, traite: true, panneau: true },
  pas_interesse: { l: 'Pas intéressé', decroche: true, traite: true },
  mauvais_numero: { l: 'Mauvais numéro', decroche: false },
  opposition: { l: 'Ne plus appeler', decroche: true, traite: true, panneau: true }
};
const CLES = Object.keys(RES);
const ECHECS = ['pas_de_reponse', 'messagerie', 'barrage'];
// Délais en jours avant de reproposer la structure, selon le dernier résultat.
const DELAIS = { echec: 3, echecsMax: 3, pauseEchecs: 45, rappeler: 7, mail: 7, rdv: 90, pas_interesse: 180, mauvais_numero: 365, autreEchange: 14 };
P.RESULTATS = RES; P.DELAIS = DELAIS;
// Tâche « mail à envoyer » créée par le résultat « Mail à faire » : dans « Ma journée », mais ce n'est pas un rappel
// (la structure ne revient pas en tête de file pour elle, et un appel ne la marque pas faite).
const MAIL = 'Mail à envoyer';
const tacheMail = r => String(r.motif || '').startsWith(MAIL + ' ');
// Interlocuteur : le responsable trouvé pendant l'appel, avec ses coordonnées (contact du compte, créé ou complété).
const CHAMPS_I = ['civilite', 'prenom', 'nom', 'fonction', 'telephone', 'mobile', 'email'];
const FONCTIONS = ['Maire', 'Adjoint au maire', 'DGS', 'Secrétaire de mairie', 'Responsable des services techniques', 'Responsable informatique', 'Responsable des achats', 'Directeur', 'Gérant', 'Comptable'];
const videI = () => Object.fromEntries(CHAMPS_I.map(k => [k, '']));
const champsContact = k => { const x = (k && k._ligne) || {}; return Object.fromEntries(CHAMPS_I.map(c => [c, x[c] ? String(x[c]) : ''])); };
const nomDe = v => [[v.civilite, v.prenom, v.nom].filter(Boolean).join(' '), v.fonction].filter(Boolean).join(', ');

const JOURS_SEM = [[1, 'Lundi'], [2, 'Mardi'], [3, 'Mercredi'], [4, 'Jeudi'], [5, 'Vendredi'], [6, 'Samedi'], [0, 'Dimanche']];
P.reglages = () => {
  const l = (St() && St().pret && St().local.lire('phoning')) || {};
  const jours = Array.isArray(l.jours) ? [...new Set(l.jours.filter(j => Number.isInteger(j) && j >= 0 && j <= 6))] : [2, 4];
  const objectif = Number.isInteger(l.objectif) && l.objectif >= 1 && l.objectif <= 500 ? l.objectif : 60;
  return { jours: jours.length ? jours : [2, 4], objectif };
};
const temps = s => { const d = O.lireDate(s); return d ? d.getTime() : 0; };
const jour = s => { const d = O.lireDate(s); return d ? O.jourISO(d) : ''; };
const plus = (s, n) => { const d = O.lireDate(s); return O.jourISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12)); };
const erreur = m => new Error(m);
const net = (v, max) => (v == null || String(v).trim() === '' ? null : String(v).trim().slice(0, max));
const moi = () => String(S.as || '');
const mien = l => !l.created_by || String(l.created_by) === moi(); // pas encore revenu du serveur : créé ici
const telLien = t => 'tel:' + String(t).replace(/[^\d+]/g, '');
// Logiciel d'appel de ce poste (réglage local « telephonie », appliqué par app.js à tous les numéros de l'appli).
const MODES = [
  ['tel', '3CX pour Windows, ou le téléphone', "L'application 3CX du Microsoft Store appelle aussitôt, sans rien valider. Sans elle, le numéro passe par l'application choisie dans Windows pour les liens TEL.", '3CX (application)'],
  ['callto', 'Ancienne application 3CX pour Windows', 'Lien callto:, pour le client 3CX des versions précédentes.', '3CX (ancienne application)'],
  ['web', '3CX dans le navigateur', 'Ouvre le client web 3CX de ton entreprise sur le numéro, prêt à appeler.', '3CX (navigateur)']
];
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// ---------- File d'appels ----------
const appelsDe = c => c.histo.map(h => h._ligne).filter(l => l && l.type === 'appel' && l.resultat && RES[l.resultat])
  .sort((a, b) => temps(b.date_interaction) - temps(a.date_interaction));
const numerosDe = c => {
  const l = [];
  c.contacts.forEach(k => { const x = k._ligne || {}; if (x.ne_pas_contacter) return;
    [[x.telephone, ''], [x.mobile, 'mobile']].forEach(([t, genre]) => { if (t && String(t).replace(/\D/g, '').length >= 4) l.push({ cle: `${k.id}:${genre || 'fixe'}`, contact: k.id, nom: k.nom || 'Contact', fonction: k.fonction, tel: String(t), genre }); }); });
  if (c.tel && String(c.tel).replace(/\D/g, '').length >= 4) l.push({ cle: 'standard', contact: null, nom: 'Standard', fonction: '', tel: String(c.tel), genre: '' });
  return l;
};
// Numéro proposé : pas celui qui n'a pas répondu la dernière fois, sinon le contact principal, sinon le premier.
const numeroPropose = (numeros, appels) => {
  const d = appels[0], evite = d && ECHECS.includes(d.resultat) ? String(d.contact_id || 'standard') : null;
  return numeros.find(n => String(n.contact || 'standard') !== evite) || numeros[0];
};
// Pourquoi la structure n'est pas proposée aujourd'hui (et jusqu'à quand), ou null si elle l'est.
const pauseDe = (c, appels, auj, rappelDu, prochainRappel, rdvPrevu) => {
  if (appels.some(a => jour(a.date_interaction) === auj) || c.histo.some(h => h._ligne && h._ligne.type === 'appel' && jour(h._ligne.date_interaction) === auj))
    return { motif: "Déjà appelé aujourd'hui", jusqua: plus(auj, 1) };
  if (rdvPrevu) return { motif: `RDV prévu le ${C.fdate(O.lireDate(rdvPrevu.debut))}`, jusqua: jour(rdvPrevu.debut) };
  if (rappelDu) return null; // un rappel dû passe avant les délais
  if (prochainRappel) return { motif: `Rappel prévu le ${C.fdate(O.lireDate(prochainRappel.echeance))}`, jusqua: prochainRappel.echeance };
  const d = appels[0];
  if (d) {
    let delai = DELAIS[d.resultat], motif = RES[d.resultat].l;
    if (ECHECS.includes(d.resultat)) {
      let n = 0; for (const a of appels) { if (!ECHECS.includes(a.resultat) || O.joursEntre(a.date_interaction) < -90) break; n++; }
      delai = n >= DELAIS.echecsMax ? DELAIS.pauseEchecs : DELAIS.echec;
      motif = n >= DELAIS.echecsMax ? `${n} appels sans réponse d'affilée` : motif;
    }
    // Mauvais numéro : la structure revient dès qu'un numéro est corrigé (compte ou contact modifié depuis).
    if (d.resultat === 'mauvais_numero') {
      const maj = Math.max(temps(c._ligne.updated_at), ...c.contacts.map(k => temps(k._ligne && k._ligne.updated_at)));
      if (maj > temps(d.date_interaction)) delai = 0;
    }
    if (d.resultat === 'opposition') return { motif: 'Opposition', jusqua: null };
    const jusqua = plus(d.date_interaction, delai || 0);
    if (jusqua > auj) return { motif: `${motif} le ${C.fdate(O.lireDate(d.date_interaction))}`, jusqua };
  }
  // Échange récent hors phoning (visite, mail, rendez-vous…) : on laisse respirer.
  const autre = c.histo.map(h => h._ligne).filter(l => l && !l.resultat && O.joursEntre(l.date_interaction) > -DELAIS.autreEchange && O.joursEntre(l.date_interaction) <= 0)
    .sort((a, b) => temps(b.date_interaction) - temps(a.date_interaction))[0];
  if (autre) return { motif: `Échange le ${C.fdate(O.lireDate(autre.date_interaction))}`, jusqua: plus(autre.date_interaction, DELAIS.autreEchange) };
  return null;
};
const ouvertMaintenant = (c, maintenant) => {
  if (!c.ouv) return null;
  const o = c.ouv[maintenant.getDay()], m = maintenant.getHours() * 60 + maintenant.getMinutes();
  if (!o) return { ouvert: false, x: "Fermé aujourd'hui" };
  if (m < o[0]) return { ouvert: false, x: `Ouvre à ${O.hhmm(o[0]).replace(':', 'h')}` };
  if (m > o[1]) return { ouvert: false, x: 'Fermé à cette heure' };
  return { ouvert: true, x: `Ouvert jusqu'à ${O.hhmm(o[1]).replace(':', 'h')}` };
};
// ---------- Priorité : qui appeler d'abord ----------
// Score sur 100, avec ses raisons, en trois parts :
//  - l'enjeu (45 au plus) : fin de contrat chez un concurrent dans la bonne fenêtre (plus tôt pour le secteur public,
//    qui passe par un marché), renouvellement d'un de nos contrats, marché ouvert, affaire en cours, taille, analyse IA ;
//  - la chance de joindre maintenant (30 au plus) : ouverture et fermeture proche, taux de décroché appris sur tes
//    appels pour ce type de structure à ce créneau, ligne directe d'un décideur, échecs récents ;
//  - la chance d'un rendez-vous (25 au plus) : taux de RDV appris sur tes appels pour ce profil (type et taille),
//    lissé tant qu'il y a peu d'appels ; structure jamais appelée ; proche d'une tournée ou d'un RDV déjà prévus.
// Un rappel dû passe toujours devant ; une structure fermée à cette heure passe derrière.
const CRENEAUX = [[0, 600, 'avant 10 h'], [600, 720, 'entre 10 h et midi'], [720, 840, 'entre midi et 14 h'], [840, 990, 'entre 14 h et 16 h 30'], [990, 1440, 'après 16 h 30']];
const creneau = d => { const m = d.getHours() * 60 + d.getMinutes(); return CRENEAUX.findIndex(([a, b]) => m >= a && m < b); };
const taille = c => { const l = c._ligne || {}, p = Number(l.population), e = parseInt(String(l.effectif || '').replace(/\s/g, ''), 10);
  if (Number.isFinite(p) && p > 0) return p < 500 ? 0 : p < 2000 ? 1 : p < 10000 ? 2 : 3;
  if (Number.isFinite(e) && e > 0) return e < 10 ? 0 : e < 50 ? 1 : e < 250 ? 2 : 3;
  return -1; };
const TAILLES = ['petite', 'moyenne', 'grande', 'très grande'];
const publicDe = c => c.type !== 'Entreprise' && c.type !== 'Association';
const borne = (x, a, b) => Math.max(a, Math.min(b, x));
// Ce que tes appels passés disent : taux de décroché par type et créneau, taux de RDV par profil (type et taille).
// Lissage : avec peu d'appels, le taux reste proche de ta moyenne (10 appels « fictifs » à la moyenne).
const LISSAGE = 10;
const lisse = (s, k, moyenne) => (s ? (s[k] + LISSAGE * moyenne) / (s.n + LISSAGE) : moyenne);
P.modele = () => {
  const L = St() && St().pret ? St().lignes('interactions') : [], m = { n: 0, dec: 0, rdv: 0, typeCren: {}, profil: {}, compteCren: {} };
  const add = (o, cle, dec, rdv) => { const s = o[cle] || (o[cle] = { n: 0, dec: 0, rdv: 0 }); s.n++; s.dec += dec; s.rdv += rdv; };
  L.forEach(l => {
    if (l.type !== 'appel' || !RES[l.resultat]) return;
    const c = C.compte(l.compte_id), d = O.lireDate(l.date_interaction); if (!c || !d) return;
    const dec = RES[l.resultat].decroche ? 1 : 0, rdv = l.resultat === 'rdv' ? 1 : 0;
    m.n++; m.dec += dec; m.rdv += rdv;
    add(m.typeCren, `${c.type}|${creneau(d)}`, dec, rdv);
    add(m.profil, `${c.type}|${taille(c)}`, dec, rdv);
    if (dec) add(m.compteCren, `${c.id}|${creneau(d)}`, dec, rdv);
  });
  // Moyennes par défaut (avant tes premiers appels) : un appel sur deux décroché, un RDV pour vingt appels.
  m.tauxDec = m.n >= 20 ? m.dec / m.n : (m.dec + 20 * 0.5) / (m.n + 20);
  m.tauxRdv = m.n >= 20 ? m.rdv / m.n : (m.rdv + 20 * 0.05) / (m.n + 20);
  return m;
};
// Points d'ancrage : arrêts de mes tournées à venir et lieux de mes RDV des 3 prochaines semaines.
const ancres = maintenant => {
  if (!St() || !St().pret) return [];
  const auj = O.jourISO(maintenant), fin = maintenant.getTime() + 21 * 864e5, out = [];
  const lieu = (id, quoi) => { const c = C.compte(id); if (c && c.lat != null && c.lon != null) out.push({ c, quoi }); };
  St().lignes('tournees').filter(t => String(t.owner) === moi() && t.date_tournee >= auj && Array.isArray(t.arrets) && temps(t.date_tournee + 'T12:00:00') <= fin)
    .forEach(t => t.arrets.forEach(a => lieu(a.compte_id, `ta tournée du ${C.fjour(O.lireDate(t.date_tournee + 'T12:00:00')).replace(/ \d{4}$/, '')}`)));
  St().lignes('rdv').filter(r => r.statut === 'prevu' && temps(r.debut) > maintenant.getTime() && temps(r.debut) <= fin)
    .forEach(r => lieu(r.compte_id, `ton RDV du ${C.fdate(O.lireDate(r.debut))}`));
  return out;
};
const KM_PROCHE = 12;
P.priorite = (c, x) => {
  const { maintenant, M, appels, numeros, rappelDu, ouv, proches } = x, raisons = [];
  const dire = (texte, ton, poids) => raisons.push([texte, ton, poids]);
  // Enjeu
  let enjeu = 0;
  const concurrents = c.contrats.filter(k => k.fin && k.prestataire !== 'Nous').sort((a, b) => a.fin.j - b.fin.j);
  const k = concurrents.find(y => y.fin.j >= -180);
  if (k) {
    const m = Math.round(k.fin.j / 30.4), chez = k.prestataire === 'Prestataire inconnu' ? '' : ` chez ${k.prestataire}`, pub = publicDe(c);
    const [ideal, haut] = pub ? [120, 540] : [60, 365];
    if (k.fin.j >= ideal && k.fin.j <= haut) { enjeu += 25; dire(`Fin de contrat ${k.type.toLowerCase()}${chez} dans ${m} mois`, 'teal', 25); }
    else if (k.fin.j >= 0 && k.fin.j < ideal) { enjeu += 20; dire(`Contrat ${k.type.toLowerCase()}${chez} : fin dans ${pluriel(k.fin.j, 'jour')}${pub ? ', vite' : ''}`, 'red', 20); }
    else if (k.fin.j > haut && k.fin.j <= haut + 365) { enjeu += 10; dire(`Fin de contrat ${k.type.toLowerCase()}${chez} dans ${m} mois : à préparer`, '', 10); }
    else if (k.fin.j < 0) { enjeu += 10; dire(`Contrat ${k.type.toLowerCase()}${chez} échu, souvent reconduit sans mise en concurrence`, '', 10); }
    const autres = concurrents.filter(y => y !== k && y.fin.j >= 0 && y.fin.j <= 540).length;
    if (autres) { enjeu += 4 * Math.min(autres, 2); dire(`${pluriel(autres, 'autre contrat')} à échéance`, '', 4); }
  }
  const nous = c.contrats.filter(y => y.fin && y.prestataire === 'Nous' && y.fin.j >= 0 && y.fin.j <= 365).sort((a, b) => a.fin.j - b.fin.j)[0];
  if (nous) { enjeu += 30; dire(`Renouvellement de notre contrat ${nous.type.toLowerCase()} dans ${Math.max(1, Math.round(nous.fin.j / 30.4))} mois`, 'amb', 30); }
  if (D.marches.some(y => y.lie === c.id)) { enjeu += 15; dire('Marché public ouvert', 'teal', 15); }
  const aff = D.opps.filter(o => o.compte === c.id && o.etape !== 'Gagné').sort((a, b) => b.montant - a.montant)[0];
  if (aff) { enjeu += 12; dire(`Affaire en cours : ${aff.titre}${aff.montant ? `, ${C.eur(aff.montant)}` : ''}`, 'amb', 12); }
  const t = taille(c); if (t >= 0) enjeu += [1, 4, 6, 8][t];
  const a = D.analyses[c.id], angle = a && a.angles.slice().sort((p, q) => q[1] - p[1])[0];
  if (angle && angle[1] > 0) { enjeu += Math.round(angle[1] * 0.12); dire(`Analyse IA : ${angle[0].toLowerCase()} ${angle[1]}/100`, '', Math.round(angle[1] * 0.12)); }
  if (!c.contrats.length) enjeu += 3;
  enjeu = borne(enjeu, 0, 45);
  // Chance de joindre maintenant
  let joindre = 15;
  const cr = creneau(maintenant);
  if (ouv && ouv.ouvert && c.ouv) {
    const o = c.ouv[maintenant.getDay()], reste = o ? o[1] - (maintenant.getHours() * 60 + maintenant.getMinutes()) : 999;
    if (reste <= 60) { joindre += 8; dire(`Ferme à ${O.hhmm(o[1]).replace(':', 'h')} : appelle maintenant`, 'red', 18); } else joindre += 3;
  }
  const sTC = M.typeCren[`${c.type}|${cr}`];
  if (sTC && sTC.n >= 5) {
    const tx = lisse(sTC, 'dec', M.tauxDec), ecart = borne(Math.round((tx - M.tauxDec) * 40), -8, 8);
    joindre += ecart;
    if (ecart >= 4) dire(`${c.type === 'Mairie' ? 'Les mairies' : `Les structures de ce type`} décrochent bien ${CRENEAUX[cr][2]} (${Math.round(tx * 100)} %)`, 'ok', ecart);
  }
  if (M.compteCren[`${c.id}|${cr}`]) { joindre += 4; dire(`A déjà décroché ${CRENEAUX[cr][2]}`, 'ok', 4); }
  const directe = numeros.find(n => n.contact && n.fonction);
  if (directe) { joindre += 6; dire(`Ligne directe : ${directe.fonction}`, 'ok', 6); }
  let echecs = 0; for (const y of appels) { if (!ECHECS.includes(y.resultat)) break; echecs++; }
  if (echecs) { joindre -= 5 * echecs; dire(`${pluriel(echecs, 'appel')} sans réponse`, '', 0); }
  joindre = borne(joindre, 0, 30);
  // Chance d'un rendez-vous
  let rdv = 8;
  const sP = M.profil[`${c.type}|${t}`];
  if (sP && sP.n >= 5) {
    const tx = lisse(sP, 'rdv', M.tauxRdv), r = M.tauxRdv > 0 ? tx / M.tauxRdv : 1;
    rdv += borne(Math.round((r - 1) * 8), -6, 8);
    if (r >= 1.5) dire(`Ce profil te donne ${r >= 1.95 ? `${Math.round(r)}×` : 'plus de'} RDV (${c.type.toLowerCase()}${t >= 0 ? ', ' + TAILLES[t] : ''})`, 'ok', 8);
  }
  if (!appels.length) { rdv += 5; dire('Jamais appelé', 'ok', 5); }
  else {
    const dernierDec = appels.find(y => RES[y.resultat].decroche);
    if (dernierDec && dernierDec.resultat === 'pas_interesse') rdv -= 4;
    else if (dernierDec && O.joursEntre(dernierDec.date_interaction) < -180) { rdv += 3; dire(`Dernière conversation il y a ${Math.round(-O.joursEntre(dernierDec.date_interaction) / 30.4)} mois`, '', 3); }
  }
  const proche = proches(c);
  if (proche) { rdv += 8; dire(`À ${Math.max(1, Math.round(proche.km))} km de ${proche.quoi} (${proche.c.nom})`, 'teal', 9); }
  rdv = borne(rdv, 0, 25);
  let score = Math.round(enjeu + joindre + rdv), tri = score;
  if (rappelDu) { const retard = -O.joursEntre(rappelDu.echeance, maintenant); tri = 1000 + score - Math.min(retard, 30); raisons.unshift([retard > 0 ? `Rappel prévu, en retard de ${pluriel(retard, 'jour')}` : "Rappel prévu aujourd'hui", 'amb', 100]); }
  if (ouv && !ouv.ouvert) { tri -= 2000; raisons.unshift([ouv.x, 'red', 99]); }
  const tete = raisons.slice(0, rappelDu || (ouv && !ouv.ouvert) ? 1 : 0), reste = raisons.slice(tete.length).sort((p, q) => q[2] - p[2]);
  return { score, tri, niveau: rappelDu ? 'rappel' : score >= 65 ? 'haute' : score >= 45 ? 'moyenne' : 'basse', parts: { enjeu, joindre, rdv }, raisons: [...tete, ...reste] };
};
P.NIVEAUX = { rappel: 'Rappel', haute: 'Priorité haute', moyenne: 'Priorité moyenne', basse: 'Priorité basse' };
P.file = ({ maintenant = new Date() } = {}) => {
  const auj = O.jourISO(maintenant), L = t => (St() && St().pret ? St().lignes(t) : []);
  const relances = L('relances').filter(r => !r.faite && !tacheMail(r)), rdvs = L('rdv').filter(r => r.statut === 'prevu' && temps(r.debut) > maintenant.getTime());
  const out = { file: [], pause: [], sansNumero: 0, opposition: 0, clients: 0 };
  const M = P.modele(), A = ancres(maintenant), dist = window.Vue && window.Vue.distance;
  const proches = c => { if (!dist || c.lat == null || c.lon == null) return null; let m = null;
    A.forEach(a => { if (a.c.id === c.id) return; const km = dist(c, a.c); if (km > 0 && km <= KM_PROCHE && (!m || km < m.km)) m = { ...a, km }; }); return m; };
  D.comptes.forEach(c => {
    if (c.owner !== moi()) return;
    // Clients : seulement pour renouveler un de nos contrats dans l'année.
    if (c.statut === 'Client' && !c.contrats.some(k => k.fin && k.prestataire === 'Nous' && k.fin.j >= 0 && k.fin.j <= 365)) { out.clients++; return; }
    if (c.npc) { out.opposition++; return; }
    const numeros = numerosDe(c); if (!numeros.length) { out.sansNumero++; return; }
    const appels = appelsDe(c), siens = relances.filter(r => String(r.compte_id) === c.id).sort((a, b) => temps(a.echeance) - temps(b.echeance));
    const rappelDu = siens.find(r => r.echeance <= auj) || null, prochainRappel = siens.find(r => r.echeance > auj) || null;
    const rdvPrevu = rdvs.filter(r => String(r.compte_id) === c.id).sort((a, b) => temps(a.debut) - temps(b.debut))[0] || null;
    const pause = pauseDe(c, appels, auj, rappelDu, prochainRappel, rdvPrevu);
    if (pause) { out.pause.push({ c, ...pause }); return; }
    const ouv = ouvertMaintenant(c, maintenant);
    const p = P.priorite(c, { maintenant, M, appels, numeros, rappelDu, ouv, proches });
    out.file.push({ c, score: p.tri, priorite: p.score, niveau: p.niveau, parts: p.parts, raisons: p.raisons, numeros, propose: numeroPropose(numeros, appels), rappel: rappelDu, dernier: appels[0] || null, ouv });
  });
  out.file.sort((a, b) => b.score - a.score || a.c.nom.localeCompare(b.c.nom, 'fr'));
  // Passés pendant la session : en fin de file, dans l'ordre où ils ont été passés.
  const passes = P.passes || [];
  if (passes.length) out.file.sort((a, b) => (passes.indexOf(a.c.id) + 1 || 0) - (passes.indexOf(b.c.id) + 1 || 0));
  out.pause.sort((a, b) => (a.jusqua || '9999').localeCompare(b.jusqua || '9999'));
  return out;
};

// ---------- Session : appels du jour, rythme, historique ----------
P.appelsDuJour = (j = O.jourISO()) => (St() && St().pret ? St().lignes('interactions') : [])
  .filter(l => l.type === 'appel' && l.resultat && RES[l.resultat] && mien(l) && jour(l.date_interaction) === j)
  .sort((a, b) => temps(a.date_interaction) - temps(b.date_interaction));
const bilan = l => ({ appels: l.length, decroches: l.filter(x => RES[x.resultat].decroche).length, rdv: l.filter(x => x.resultat === 'rdv').length, rappels: l.filter(x => x.resultat === 'rappeler').length, mails: l.filter(x => x.resultat === 'mail').length });
P.session = (j = O.jourISO()) => { const l = P.appelsDuJour(j); return { ...bilan(l), premier: l[0] ? O.lireDate(l[0].date_interaction) : null, dernier: l.length ? O.lireDate(l[l.length - 1].date_interaction) : null }; };
P.historique = (n = 8) => {
  const parJour = new Map();
  (St() && St().pret ? St().lignes('interactions') : []).filter(l => l.type === 'appel' && l.resultat && RES[l.resultat] && mien(l))
    .forEach(l => { const j = jour(l.date_interaction); if (!parJour.has(j)) parJour.set(j, []); parJour.get(j).push(l); });
  return [...parJour.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, n).map(([j, l]) => ({ jour: j, ...bilan(l) }));
};
const prochaineSession = (jours, depuis = new Date(), apres = false) => {
  for (let n = apres ? 1 : 0; n < 15; n++) { const d = new Date(depuis.getFullYear(), depuis.getMonth(), depuis.getDate() + n, 12); if (jours.includes(d.getDay())) return d; }
  return null;
};

// ---------- Enregistrement d'un appel ----------
// Tout est validé avant la première écriture ; si une écriture échoue quand même, les précédentes sont défaites.
// Renvoie de quoi annuler (P.annuler).
// f.interlocuteur : { id (contact existant, complété) ou rien (nouveau contact, au moins un nom), civilite, prenom, nom,
// fonction, telephone, mobile, email }. f.mail : { objet, rappel (jour du rappel après le mail, facultatif) }.
P.noterAppel = async (compteId, f) => {
  const c = C.compte(compteId); if (!c || !T.peutModifier(c)) throw erreur("Ce compte n'est pas dans ton portefeuille.");
  const r = RES[f.resultat]; if (!r) throw erreur('Résultat inconnu.');
  const note = net(f.note, 2000), echec = ECHECS.includes(f.resultat);
  let appele = null;
  if (f.contact) { const k = c.contacts.find(x => x.id === String(f.contact)); if (!k) throw erreur("Ce contact n'est pas dans ce compte."); appele = k; }
  // Interlocuteur : contact existant (seuls les champs changés sont écrits) ou nouveau contact.
  let inter = null;
  if (f.interlocuteur) {
    const i = f.interlocuteur, v = Object.fromEntries(CHAMPS_I.map(k => [k, net(i[k], 200) || '']));
    const valide = x => { try { T.colonnesContact(x); } catch (e) { throw erreur(`Interlocuteur : ${e.message}`); } };
    if (i.id) {
      const k = c.contacts.find(x => x.id === String(i.id)); if (!k) throw erreur("Ce contact n'est pas dans ce compte.");
      const avant = champsContact(k); valide(v);
      inter = { id: k.id, v, avant, change: CHAMPS_I.filter(x => v[x] !== avant[x]) };
    } else if (CHAMPS_I.some(x => x !== 'civilite' && v[x])) { valide(v); inter = { id: null, v }; }
  }
  const qui = inter ? nomDe(inter.v) : appele ? nomDe(champsContact(appele)) : '';
  if (f.resultat === 'rdv') {
    if (!inter && !appele) throw erreur("Avec qui est le rendez-vous ? Renseigne l'interlocuteur, au moins son nom.");
    const v = f.rdv || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date || '')) throw erreur('Choisis le jour du rendez-vous.');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v.heure || '').slice(0, 5))) throw erreur("Choisis l'heure du rendez-vous.");
  }
  const relance = f.resultat === 'rappeler' ? T.colonnesRelance(c.id, { echeance: f.rappel && f.rappel.echeance, motif: note || 'Rappel (phoning)' }) : null;
  // Mail à faire : la tâche du jour (avec l'adresse) et, si un jour est choisi, le rappel qui suit le mail.
  let tache = null, suite = null, objet = '', email = '';
  if (f.resultat === 'mail') {
    email = (inter ? inter.v.email : appele ? appele.email : '') || c.email || '';
    if (!email) throw erreur("À quelle adresse envoyer le mail ? Renseigne l'e-mail de l'interlocuteur.");
    objet = net(f.mail && f.mail.objet, 200) || 'Présentation et documentation';
    tache = T.colonnesRelance(c.id, { echeance: O.jourISO(), motif: `${MAIL} à ${qui || 'la structure'} (${email}) : ${objet}` });
    if (f.mail && f.mail.rappel) suite = T.colonnesRelance(c.id, { echeance: f.mail.rappel, motif: `Rappeler suite au mail (${objet})${note ? ` : ${note}` : ''}` });
  }
  const dus = r.traite ? St().lignes('relances').filter(x => !x.faite && !tacheMail(x) && String(x.compte_id) === c.id && x.echeance <= O.jourISO()).map(x => String(x.id)) : [];
  const trace = { compte: c.id, nom: c.nom, resultat: f.resultat, relancesFaites: [] };
  try {
    let interId = null;
    if (inter && inter.id) {
      interId = inter.id;
      if (inter.change.length) { trace.contactAvant = { id: inter.id, ...Object.fromEntries(inter.change.map(x => [x, inter.avant[x] || null])) }; await T.enregistrerContact(c.id, inter.v, inter.id); }
    } else if (inter) { interId = String((await T.enregistrerContact(c.id, inter.v)).id); trace.contactCree = interId; }
    // Sans réponse ou barrage : l'appel reste sur le numéro composé (pour en proposer un autre la fois suivante).
    const contact = echec ? (appele ? appele.id : null) : interId || (appele ? appele.id : null);
    if (f.resultat === 'rdv') trace.rdv = String((await T.enregistrerRdv(c.id, { objet: 'Rendez-vous de découverte', lieu: c.adresse, ...(f.rdv || {}), contact })).id);
    const texte = `Phoning : ${r.l.toLowerCase()}${qui ? ` (${echec ? 'responsable : ' : ''}${qui})` : ''}${f.resultat === 'mail' ? ` : ${objet}, à ${email}` : ''}${note ? `. ${note}` : ''}`;
    trace.interaction = String((await St().enregistrer('interactions', { compte_id: c.id, contact_id: contact, type: 'appel', date_interaction: O.maintenantISO(), texte, resultat: f.resultat })).id);
    if (relance) trace.relance = String((await St().enregistrer('relances', relance)).id);
    if (tache) trace.tache = String((await St().enregistrer('relances', tache)).id);
    if (suite) trace.relance = String((await St().enregistrer('relances', suite)).id);
    for (const id of dus) { await T.relanceFaite(id); trace.relancesFaites.push(id); }
    if (f.resultat === 'opposition') {
      await St().enregistrer('comptes', { id: c.id, ne_pas_contacter: true, ne_pas_contacter_motif: `Opposition au démarchage téléphonique, le ${C.fdate(new Date())}` });
      trace.opposition = true;
      if (contact) { await St().enregistrer('contacts', { id: contact, ne_pas_contacter: true, opposition_le: O.jourISO() }); trace.oppositionContact = contact; }
    }
  } catch (e) { try { await P.annuler(trace); } catch (x) { console.warn('Phoning : retour en arrière incomplet', x); } throw e; }
  return trace;
};
P.annuler = async t => {
  if (!t) return;
  if (t.interaction) await St().supprimer('interactions', t.interaction);
  if (t.relance) await St().supprimer('relances', t.relance);
  if (t.tache) await St().supprimer('relances', t.tache);
  if (t.rdv) await St().supprimer('rdv', t.rdv);
  if (t.contactCree) await St().supprimer('contacts', t.contactCree);
  if (t.contactAvant) await St().enregistrer('contacts', t.contactAvant);
  for (const id of t.relancesFaites || []) await St().enregistrer('relances', { id, faite: false, faite_le: null });
  if (t.opposition) await St().enregistrer('comptes', { id: t.compte, ne_pas_contacter: false, ne_pas_contacter_motif: null });
  if (t.oppositionContact) await St().enregistrer('contacts', { id: t.oppositionContact, ne_pas_contacter: false, opposition_le: null });
};

// ---------- Écran ----------
// État de la session à l'écran : appel en cours (stable tant qu'il n'est pas noté ou passé), numéro choisi,
// panneau ouvert (rappel, mail, rendez-vous, opposition), note en cours, interlocuteur en cours de saisie,
// champs des panneaux (gardés si l'écran se redessine), passés, dernier appel (pour l'annuler).
Object.assign(P, { courant: null, numero: null, panneau: null, note: '', inter: null, saisie: {}, passes: [], dernier: null, quand: null, occupe: false });
const prochainAppel = () => Object.assign(P, { courant: null, numero: null, panneau: null, note: '', inter: null, saisie: {}, quand: null });
const courant = F => {
  let it = P.courant && F.file.find(x => x.c.id === P.courant);
  if (!it) { it = F.file[0] || null; P.courant = it ? it.c.id : null; P.numero = null; P.panneau = null; }
  if (it && (!P.numero || !it.numeros.some(n => n.cle === P.numero))) P.numero = it.propose.cle;
  return it;
};
// Interlocuteur de l'appel en cours : la personne du numéro composé, sinon un nouvel interlocuteur à renseigner
// (on appelle l'accueil pour trouver le responsable). Suit le numéro choisi tant qu'on n'y a pas touché.
const interDe = it => {
  const n = it.numeros.find(x => x.cle === P.numero) || it.propose, defaut = n.contact || 'nouveau';
  if (!P.inter || P.inter.pour !== it.c.id || (!P.inter.touche && P.inter.choix !== defaut)) {
    const k = n.contact && it.c.contacts.find(x => x.id === n.contact);
    P.inter = { pour: it.c.id, choix: defaut, v: k ? champsContact(k) : videI(), touche: false };
  }
  return P.inter;
};
const interSaisi = () => (P.inter && P.inter.choix !== '' ? { id: P.inter.choix === 'nouveau' ? null : P.inter.choix, ...P.inter.v } : null);
const avecTexte = it => {
  const i = P.inter, n = it.numeros.find(x => x.cle === P.numero) || it.propose;
  if (i && i.choix !== '' && (i.v.nom || '').trim()) return nomDe(i.v);
  return n.contact ? n.nom : '';
};
const emailDe = it => (P.inter && P.inter.choix !== '' ? P.inter.v.email : '') || it.c.email || '';
const lienMail = (it, objet) => { const e = emailDe(it); return e ? `mailto:${encodeURIComponent(e).replace(/%40/g, '@')}?subject=${encodeURIComponent(objet || '')}` : ''; };
// Mise à jour sans redessiner (la saisie garde le curseur) : « Avec … » et l'adresse du mail.
const majAvec = () => {
  const F = P.file(), it = courant(F); if (!it) return;
  const a = C.$('#pho_avec'); if (a) a.innerHTML = avecHTML(it);
  const m = C.$('#pho_mailto'), o = C.$('#pho_mail_objet');
  if (m) { const h = lienMail(it, o ? o.value : ''); m.hidden = !h; if (h) m.setAttribute('href', h); }
};
const avecHTML = it => {
  const q = avecTexte(it);
  if (P.panneau === 'mail') { const e = emailDe(it); return e ? `À <b>${esc(q || it.c.nom)}</b>, ${esc(e)}` : `<span class="pho-manque">Quelle adresse ? Renseigne l'e-mail de l'interlocuteur ci-dessus.</span>`; }
  return q ? `Avec <b>${esc(q)}</b>` : `<span class="pho-manque">Avec qui ? Renseigne l'interlocuteur ci-dessus (au moins son nom) : il sera sur le rendez-vous.</span>`;
};
const interHTML = it => {
  const I = interDe(it), v = I.v, autres = it.c.contacts.filter(k => !(k._ligne && k._ligne.ne_pas_contacter));
  const champ = (k, l, attrs) => `<label class="f pho-i-${k}">${l}<input id="pho_i_${k}" data-pho-i="${k}" value="${esc(v[k])}" ${attrs}></label>`;
  return `<fieldset class="pho-inter"><legend>Interlocuteur</legend>
    <label class="f pho-i-qui"><span class="sr">Qui</span><select id="pho_inter" aria-label="Interlocuteur">${autres.map(k => `<option value="${esc(k.id)}"${I.choix === k.id ? ' selected' : ''}>${esc([k.civ, k.nom].filter(Boolean).join(' '))}${k.fonction ? ` (${esc(k.fonction)})` : ''}</option>`).join('')}
      <option value="nouveau"${I.choix === 'nouveau' ? ' selected' : ''}>Nouvel interlocuteur (le responsable trouvé)</option><option value=""${I.choix === '' ? ' selected' : ''}>Personne en particulier</option></select></label>
    ${I.choix === '' ? '' : `<div class="pho-i-champs">
      <label class="f pho-i-civilite">Civilité<select id="pho_i_civilite" data-pho-i="civilite"><option value=""></option>${['Mme', 'M.'].map(x => `<option${v.civilite === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
      ${champ('prenom', 'Prénom', 'type="text" maxlength="80" autocomplete="off"')}
      ${champ('nom', 'Nom', 'type="text" maxlength="120" autocomplete="off"')}
      ${champ('fonction', 'Fonction', 'type="text" maxlength="120" list="pho_fonctions" autocomplete="off" placeholder="DGS, secrétaire de mairie…"')}
      ${champ('telephone', 'Ligne directe', 'type="tel" maxlength="40" inputmode="tel" autocomplete="off"')}
      ${champ('mobile', 'Mobile', 'type="tel" maxlength="40" inputmode="tel" autocomplete="off"')}
      ${champ('email', 'E-mail', 'type="email" maxlength="200" inputmode="email" autocomplete="off" spellcheck="false"')}
    </div><datalist id="pho_fonctions">${FONCTIONS.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <p class="sub">${I.choix === 'nouveau' ? "Rempli, il s'ajoute aux contacts du compte quand tu notes l'appel." : 'Tes modifications complètent sa fiche quand tu notes l\'appel.'}</p>`}
  </fieldset>`;
};
const joursCourts = jours => JOURS_SEM.filter(([j]) => jours.includes(j)).map(([, l]) => l.toLowerCase()).join(' et ');
const choixRappel = R => {
  const s = prochaineSession(R.jours, new Date(), true);
  return [[T.jourOuvre(1), 'Demain'], ...(s ? [[O.jourISO(s), `Prochaine session (${C.fjour(s).split(' ')[0]})`]] : []), [T.jourOuvre(7), 'Dans une semaine'], [T.jourOuvre(30), 'Dans un mois'], [T.jourOuvre(91), 'Dans 3 mois']]
    .filter((x, i, l) => l.findIndex(y => y[0] === x[0]) === i);
};
const quandHTML = (R, titre) => { const ch = choixRappel(R);
  return `<b>${titre}</b><div class="pho-quand">${ch.map(([v, l]) => `<button type="button" class="chip${v === P.quand ? ' on' : ''}" data-pho-quand="${v}" aria-pressed="${v === P.quand}">${esc(l)}</button>`).join('')}</div>
      <label class="f">Ou le jour de ton choix<input type="date" id="pho_quand" value="${esc(P.quand)}" min="${O.jourISO()}"></label>`; };
const saisi = (id, defaut) => esc(id in P.saisie ? P.saisie[id] : defaut);
// Modèles de mails (Mes réglages) : le choix remplit « ce qu'il faut envoyer » ; le texte suit dans la fenêtre du mail.
const objetModele = (it, m) => C.suivi.remplir(m.objet, C.suivi.contexteMail({ compteId: it.c.id }));
const modelesHTML = (it, objet) => { const l = C.suivi.modeles(), choisi = l.find(m => objetModele(it, m) === objet);
  return `<label class="f">Modèle<select id="pho_mail_modele">${l.map(m => `<option value="${esc(m.id || m.nom)}"${m === choisi ? ' selected' : ''}>${esc(m.nom)}</option>`).join('')}<option value=""${choisi ? '' : ' selected'}>Autre</option></select></label>`; };
// Priorité de la structure : niveau, score sur 100 et sa décomposition.
const prioriteHTML = it => it.niveau ? `<span class="pho-prio p-${it.niveau}" tabindex="0" data-tip="Enjeu ${it.parts.enjeu}/45, joignable ${it.parts.joindre}/30, chance de RDV ${it.parts.rdv}/25"><b>${it.priorite}</b>${esc(P.NIVEAUX[it.niveau])}</span>` : '';
const panneauHTML = (it, R) => {
  if (P.panneau === 'rappeler') {
    if (!P.quand) P.quand = choixRappel(R)[0][0];
    return `<div class="pho-pan" id="pho_pan">${quandHTML(R, 'Quand rappeler ?')}
      <p class="sub">La note devient le motif de la relance : elle s'affichera dans « Ma journée » ce jour-là, et la structure reviendra en tête de file.</p>
      <div class="acts"><button class="btn pri" id="pho_ok">Noter et passer au suivant</button><button class="btn" id="pho_retour">Retour</button></div></div>`;
  }
  if (P.panneau === 'mail') {
    if (!P.quand) P.quand = T.jourOuvre(7);
    const objet = 'pho_mail_objet' in P.saisie ? P.saisie.pho_mail_objet : 'Présentation et documentation', h = lienMail(it, objet);
    return `<div class="pho-pan" id="pho_pan"><b>Le mail à envoyer</b><p class="pho-avec" id="pho_avec">${avecHTML(it)}</p>
      ${C.suivi ? modelesHTML(it, objet) : ''}<label class="f">Ce qu'il faut envoyer<input type="text" id="pho_mail_objet" data-pho-s value="${esc(objet)}" maxlength="200"></label>
      ${quandHTML(R, 'Rappeler après le mail')}
      <p class="sub">« ${MAIL} » s'ajoute à tes tâches du jour dans « Ma journée », avec l'adresse ; la structure revient dans la file le jour du rappel.</p>
      <div class="acts"><button class="btn pri" id="pho_ok">Noter et passer au suivant</button>${C.suivi ? `<button class="btn" id="pho_ok_mail">${C.icon('mail')}Noter et écrire le mail</button>` : `<a class="btn" id="pho_mailto" href="${esc(h || '#')}"${h ? '' : ' hidden'}>${C.icon('mail')}Écrire le mail maintenant</a>`}<button class="btn" id="pho_retour">Retour</button></div></div>`;
  }
  if (P.panneau === 'rdv') {
    const durees = [[30, '30 min'], [45, '45 min'], [60, '1 h'], [90, '1 h 30']], duree = saisi('pho_rdv_duree', '60');
    return `<div class="pho-pan" id="pho_pan"><b>Le rendez-vous</b><p class="pho-avec" id="pho_avec">${avecHTML(it)}</p><div class="grid g2">
      <label class="f">Jour<input type="date" id="pho_rdv_date" data-pho-s value="${saisi('pho_rdv_date', T.jourOuvre(2))}" min="${O.jourISO()}"></label>
      <label class="f">Heure<input type="time" id="pho_rdv_heure" data-pho-s value="${saisi('pho_rdv_heure', '09:00')}" step="300"></label>
      <label class="f">Durée<select id="pho_rdv_duree" data-pho-s>${durees.map(([v, l]) => `<option value="${v}"${String(v) === duree ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f">Objet<input type="text" id="pho_rdv_objet" data-pho-s value="${saisi('pho_rdv_objet', 'Rendez-vous de découverte')}" maxlength="200"></label>
      <label class="f wide">Lieu<input type="text" id="pho_rdv_lieu" data-pho-s value="${saisi('pho_rdv_lieu', it.c.adresse || '')}" maxlength="300"></label></div>
      <div class="acts"><button class="btn pri" id="pho_ok">Noter le RDV et passer au suivant</button><button class="btn" id="pho_retour">Retour</button></div></div>`;
  }
  if (P.panneau === 'opposition') return `<div class="pho-pan warn" id="pho_pan"><b>Ne plus jamais appeler ${esc(it.c.nom)} ?</b>
      <p class="sub">L'opposition au démarchage est notée sur la structure${avecTexte(it) ? ` et sur ${esc(avecTexte(it))}` : ''} (RGPD) : elle ne sera plus proposée, ni ici ni en tournée. Réversible depuis la fiche du compte.</p>
      <div class="acts"><button class="btn pri" id="pho_ok">Noter l'opposition et passer au suivant</button><button class="btn" id="pho_retour">Retour</button></div></div>`;
  return '';
};
const appelHTML = (it, R, ses) => {
  const c = it.c, n = it.numeros.find(x => x.cle === P.numero) || it.propose, mode = C.telephonie().mode, via = (MODES.find(m => m[0] === mode) || MODES[0])[3];
  const der = c.histo.slice(-2).reverse();
  return `<section class="card pho-appel" aria-labelledby="pho_nom">
    <div class="pho-tete"><div><span class="sub">${ses.appels + 1}${ses.appels ? 'e' : 'er'} appel · ${esc(c.type)} · ${esc([c.cp, c.ville].filter(Boolean).join(' ') || 'sans adresse')} · ${esc(c.statut)}</span>
      <h2 id="pho_nom">${esc(c.nom)}</h2></div>${prioriteHTML(it)}<button class="btn sm" data-pho-fiche="${esc(c.id)}">${C.icon('portefeuille')}Fiche</button></div>
    ${it.raisons.length ? `<div class="pho-raisons">${it.raisons.slice(0, 5).map(([x, k]) => `<span class="pill${k ? ' ' + k : ''}">${esc(x)}</span>`).join('')}</div>` : ''}
    ${it.rappel ? `<p class="pho-rappel">${C.icon('cal')}<span><b>Rappel :</b> ${esc(it.rappel.motif)}</span></p>` : ''}
    <div class="pho-nums" role="radiogroup" aria-label="Numéro à appeler">${it.numeros.map(x => `<label class="pho-num${x.cle === n.cle ? ' on' : ''}"><input type="radio" name="pho_num" value="${esc(x.cle)}"${x.cle === n.cle ? ' checked' : ''}>
      <span class="pho-qui"><b>${esc(x.nom)}</b><small>${esc([x.fonction, x.genre].filter(Boolean).join(', ') || (x.contact ? 'Contact' : 'Accueil de la structure'))}</small></span>
      <a class="btn${x.cle === n.cle ? ' pri' : ''} pho-tel" href="${esc(telLien(x.tel))}" data-pho-cle="${esc(x.cle)}" title="Appeler avec ${esc(via)}">${C.icon('tel')}${esc(x.tel)}</a></label>`).join('')}</div>
    <p class="sub pho-via">Un clic sur le numéro le compose dans ${esc(via)}. <button type="button" class="pho-lien" data-pho-regl>Changer</button></p>
    ${it.ouv ? `<p class="sub pho-ouv">${C.icon('info')}${esc(it.ouv.x)}${c.horaires ? ` · ${esc(c.horaires)}` : ''}</p>` : c.horaires ? `<p class="sub pho-ouv">${C.icon('info')}${esc(c.horaires)}</p>` : ''}
    ${der.length ? `<ul class="pho-histo">${der.map(h => `<li><span class="pill">${esc(h.t)}</span><span>${esc(h.x || 'Échange')}</span><small>${h.d.j === 0 ? "aujourd'hui" : `il y a ${pluriel(-h.d.j, 'jour')}`}</small></li>`).join('')}</ul>` : ''}
    ${interHTML(it)}
    <label class="f pho-note">Note, facultative<textarea id="pho_note" rows="2" maxlength="2000" placeholder="Ce qui s'est dit, le bon moment pour rappeler, le nom de la personne à demander…">${esc(P.note)}</textarea></label>
    <div class="pho-res" role="group" aria-label="Résultat de l'appel">${CLES.map((k, i) => `<button class="btn pho-r r-${k}${P.panneau === k ? ' on' : ''}" data-pho-res="${k}" aria-keyshortcuts="${i + 1}"><kbd>${i + 1}</kbd>${esc(RES[k].l)}</button>`).join('')}</div>
    ${panneauHTML(it, R)}
    <div class="alerte bad" id="pho_err" role="alert" hidden></div>
    <div class="pho-pied"><button class="btn ghost sm" id="pho_passer">${C.icon('fleche')}Passer</button><span class="sub">Clavier : <kbd>A</kbd> appeler, <kbd>1</kbd>…<kbd>9</kbd> noter, <kbd>P</kbd> passer</span></div>
  </section>`;
};
const rythme = (ses, R) => {
  if (ses.appels < 3 || !ses.premier || !ses.dernier) return '';
  const h = (ses.dernier - ses.premier) / 36e5; if (h < 0.05) return '';
  const v = ses.appels / h, reste = R.objectif - ses.appels;
  const fin = reste > 0 ? new Date(Date.now() + reste / v * 36e5) : null;
  return `<span>≈ ${Math.round(v)} appels/h${fin ? `, objectif vers ${O.hhmm(fin.getHours() * 60 + fin.getMinutes()).replace(':', 'h')}` : ''}</span>`;
};
C.screens.phoning = { render() {
  const R = P.reglages(), auj = new Date(), F = P.file({ maintenant: auj }), ses = P.session(), it = courant(F);
  const estSession = R.jours.includes(auj.getDay()), suite = prochaineSession(R.jours, auj, true);
  const pct = Math.min(100, Math.round(ses.appels / R.objectif * 100)), atteint = ses.appels >= R.objectif;
  const titre = estSession ? `Session du ${C.fjour(auj)}` : `Pas de session aujourd'hui${suite ? ` : la prochaine, ${C.fjour(suite)}` : ''}`;
  const suivants = F.file.filter(x => !it || x.c.id !== it.c.id).slice(0, 8), H = P.historique(8);
  return `<div class="head" data-ecran="phoning"><div><h1>Phoning</h1><p>${esc(titre)}${estSession ? '' : '. Tu peux quand même appeler.'}</p></div>
    <div class="acts"><button class="btn" id="pho_regl">${C.icon('cal')}Réglages</button></div></div>
  <section class="card pho-sess${atteint ? ' atteint' : ''}"><div class="pho-compte"><b>${ses.appels}</b><span>/ ${R.objectif} appels${atteint ? ' : objectif atteint' : ''}</span></div>
    <div class="prog on" role="progressbar" aria-label="Appels de la session" aria-valuemin="0" aria-valuemax="${R.objectif}" aria-valuenow="${ses.appels}"><i style="width:${pct}%"></i></div>
    <div class="pho-stats"><span><b>${ses.decroches}</b> décroché${ses.decroches > 1 ? 's' : ''}</span><span><b>${ses.rdv}</b> RDV</span><span><b>${ses.mails}</b> mail${ses.mails > 1 ? 's' : ''} à faire</span><span><b>${ses.rappels}</b> à rappeler</span>${rythme(ses, R)}
    ${P.dernier ? `<button class="btn ghost sm" id="pho_annuler">${C.icon('refresh')}Annuler le dernier appel (${esc(P.dernier.nom)})</button>` : ''}</div></section>
  <div class="pho-grille">
    ${it ? appelHTML(it, R, ses) : `<section class="card pho-appel"><h2>Personne à appeler pour le moment</h2><p class="empty">${F.pause.length ? `${pluriel(F.pause.length, 'structure')} en pause (appelées récemment, rappel ou rendez-vous prévu) : elles reviendront d'elles-mêmes.` : 'Aucun prospect joignable dans ton portefeuille.'}${F.sansNumero ? ` ${pluriel(F.sansNumero, 'prospect')} sans numéro de téléphone : complète leur fiche.` : ''}</p>
      <div class="acts"><button class="btn" data-go="import">${C.icon('import')}Importer des prospects</button><button class="btn" data-go="portefeuille">${C.icon('portefeuille')}Portefeuille</button></div></section>`}
    <aside class="card pho-file"><h2>À suivre <span class="sub">${F.file.length - (it ? 1 : 0)}</span></h2>
      ${suivants.length ? `<ol>${suivants.map(x => `<li><button type="button" data-pho-prendre="${esc(x.c.id)}"><span class="pho-sc p-${x.niveau || 'basse'}" aria-label="${esc(P.NIVEAUX[x.niveau] || '')} ${x.priorite}">${x.niveau === 'rappel' ? C.icon('cal') : x.priorite}</span><span><b>${esc(x.c.nom)}</b><small>${esc([x.c.ville, x.raisons[0] && x.raisons[0][0]].filter(Boolean).join(' · '))}</small></span></button></li>`).join('')}</ol>` : '<p class="empty">Rien après celui-ci.</p>'}
      <p class="sub pho-comptes">${[F.pause.length && `${F.pause.length} en pause`, F.sansNumero && `${F.sansNumero} sans numéro`, F.opposition && `${F.opposition} en opposition`].filter(Boolean).join(' · ') || 'Toute la file est joignable.'}</p>
      <details class="pho-regles"><summary>Qui est proposé, et quand ?</summary><ul>
        <li>Tes prospects et suspects avec un numéro, sans opposition, et tes clients dont un contrat avec nous finit dans l'année (renouvellement). Les rappels dus passent en premier ; une structure fermée à cette heure passe après les autres.</li>
        <li>Les autres sont classés par une note sur 100, recalculée à chaque appel : l'enjeu (fin de contrat chez un concurrent dans la bonne fenêtre, plus tôt pour une collectivité qui passe par un marché ; marché ouvert ; affaire en cours ; taille ; analyse IA), la chance de joindre maintenant (fermeture proche, ligne directe d'un décideur, taux de décroché de ce type de structure à cette heure) et la chance d'un rendez-vous (taux de RDV de ce profil, jamais appelé, à moins de ${KM_PROCHE} km d'une tournée ou d'un RDV déjà prévus).</li>
        <li>Les taux viennent de tes propres appels${(() => { const M = P.modele(); return M.n ? ` (${pluriel(M.n, 'appel')} : ${Math.round(M.tauxDec * 100)} % décrochés, ${Math.round(M.tauxRdv * 1000) / 10} % de RDV)` : ''; })()} : plus tu appelles, plus le classement colle à ton terrain.</li>
        <li>Une structure n'est jamais appelée deux fois le même jour. Pas de réponse, messagerie ou barrage : elle revient ${DELAIS.echec} jours plus tard, et après ${DELAIS.echecsMax} échecs d'affilée elle fait une pause de ${DELAIS.pauseEchecs} jours.</li>
        <li>Pas intéressé : ${DELAIS.pas_interesse / 30} mois. RDV pris : ${DELAIS.rdv / 30} mois, et tant que le rendez-vous est à venir. À rappeler, mail à faire : le jour choisi. Mauvais numéro : dès que le numéro est corrigé. Après une visite ou un autre échange : ${DELAIS.autreEchange} jours.</li></ul></details>
    </aside>
  </div>
  ${H.length ? `<section class="card pho-hist"><h2>Dernières sessions</h2><table class="stack"><thead><tr><th>Jour</th><th>Appels</th><th>Décrochés</th><th>RDV</th><th>Mails</th><th>À rappeler</th></tr></thead><tbody>
    ${H.map(h => `<tr><td>${esc(C.fjour(O.lireDate(h.jour)))}</td><td><b>${h.appels}</b>${h.appels >= R.objectif ? ` <span class="pill ok">objectif</span>` : ''}</td><td>${h.decroches}${h.appels ? ` <small class="sub">(${Math.round(h.decroches / h.appels * 100)} %)</small>` : ''}</td><td>${h.rdv}</td><td>${h.mails}</td><td>${h.rappels}</td></tr>`).join('')}</tbody></table></section>` : ''}`;
}, after() {} };

// ---------- Actions ----------
const ici = () => location.hash === '#phoning';
const rendre = () => { if (ici()) C.render(); };
const montrerErreur = m => { const e = C.$('#pho_err'); if (e) { e.textContent = m || ''; e.hidden = !m; } };
const valeur = id => { const x = C.$('#' + id); return x ? x.value : ''; };
const noter = async (k, ecrire = false) => {
  if (P.occupe || !RES[k]) return;
  const F = P.file(), it = courant(F); if (!it) return;
  if (RES[k].panneau && P.panneau !== k) {
    P.panneau = k; P.quand = null; rendre();
    // RDV sans interlocuteur, mail sans adresse : le curseur va dans le champ qui manque.
    const manque = k === 'rdv' && !avecTexte(it) ? '#pho_i_nom' : k === 'mail' && !emailDe(it) ? '#pho_i_email' : null;
    const b = (manque && C.$(manque)) || C.$('#pho_ok'); if (b) b.focus(); return;
  }
  const n = it.numeros.find(x => x.cle === P.numero) || it.propose;
  const f = { resultat: k, contact: n.contact, note: P.note, interlocuteur: interSaisi() };
  if (k === 'rappeler') f.rappel = { echeance: valeur('pho_quand') || P.quand };
  if (k === 'mail') f.mail = { objet: valeur('pho_mail_objet'), rappel: valeur('pho_quand') || P.quand };
  if (k === 'rdv') f.rdv = { date: valeur('pho_rdv_date'), heure: valeur('pho_rdv_heure'), duree: valeur('pho_rdv_duree'), objet: valeur('pho_rdv_objet'), lieu: valeur('pho_rdv_lieu') };
  const modele = valeur('pho_mail_modele');
  P.occupe = true;
  try {
    const trace = P.dernier = await P.noterAppel(it.c.id, f);
    prochainAppel();
    P.passes = P.passes.filter(id => id !== it.c.id);
    if (document.activeElement) document.activeElement.blur();
    window.scrollTo(0, 0); // appel suivant : en haut
    C.reconstruire(); rendre();
    const ses = P.session(), R = P.reglages();
    C.toast(`${RES[k].l} : noté. ${ses.appels} / ${R.objectif} appels`);
    const t = C.$('.pho-tel.pri'); if (t) t.focus({ preventScroll: true });
    // Mail à écrire tout de suite (modèle choisi) ; nouveau rendez-vous : proposition de l'ajouter à l'agenda.
    if (C.suivi && ecrire && trace.tache) {
      const m = C.suivi.mailDeRelance(St().ligne('relances', trace.tache)), i = St().ligne('interactions', trace.interaction);
      if (m) C.suivi.ecrireMail({ compteId: it.c.id, email: m.email, qui: m.qui, objet: m.objet, modele, contactId: i && i.contact_id ? String(i.contact_id) : null, relanceId: trace.tache });
    } else if (C.suivi && trace.rdv) C.suivi.proposerAgenda(trace.rdv, 'RDV noté : à ton agenda ?');
  } catch (e) { montrerErreur(e.message || String(e)); }
  finally { P.occupe = false; }
};
const annulerDernier = async () => {
  const t = P.dernier; if (!t || P.occupe) return;
  P.occupe = true;
  try { await P.annuler(t); P.dernier = null; prochainAppel(); P.courant = t.compte; C.reconstruire(); rendre(); C.toast(`Appel annulé : ${t.nom} revient en tête`); }
  catch (e) { C.toast(`Annulation impossible : ${e.message || e}`); }
  finally { P.occupe = false; }
};
const passer = () => { const F = P.file(), it = courant(F); if (!it) return; P.passes = P.passes.filter(id => id !== it.c.id).concat(it.c.id); prochainAppel(); rendre(); window.scrollTo(0, 0); };
const reglages = () => {
  const R = P.reglages(), tel = C.telephonie();
  C.modal(`<h2>Sessions de phoning</h2><p class="sub">Réglages de ce poste.</p><form id="pho_regl_form" class="grid" novalidate>
    <fieldset class="f"><legend>Jours de session</legend><div class="pho-jours">${JOURS_SEM.map(([j, l]) => `<label class="check"><input type="checkbox" name="pho_j" value="${j}"${R.jours.includes(j) ? ' checked' : ''}>${l}</label>`).join('')}</div></fieldset>
    <label class="f">Objectif d'appels par session<input type="number" id="pho_obj" min="1" max="500" step="1" value="${R.objectif}" inputmode="numeric"></label>
    <fieldset class="f"><legend>Un clic sur un numéro appelle avec</legend><div class="pho-modes">${MODES.map(([v, l, d]) => `<label class="check"><input type="radio" name="pho_mode" value="${v}"${tel.mode === v ? ' checked' : ''}><span><b>${esc(l)}</b><small>${esc(d)}</small></span></label>`).join('')}</div>
      <p class="sub" id="pho_3cx_etat" role="status" hidden></p>
      <label class="f">Adresse de ton serveur 3CX (client web)<input type="text" id="pho_3cx" value="${esc(tel.adresse)}" placeholder="monentreprise.3cx.fr" autocomplete="off" spellcheck="false" maxlength="200"></label></fieldset>
    <div class="alerte bad" id="pho_regl_err" role="alert" hidden></div>
    <div class="acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Annuler</button></div></form>`);
  if (window.Natif.estTauri && /windows/i.test(navigator.userAgent)) window.Natif.a3cx().then(ok => { const p = C.$('#pho_3cx_etat'); if (!p) return;
    p.textContent = ok ? '3CX est détecté sur ce poste.' : "3CX n'est pas détecté sur ce poste : installe l'application 3CX depuis le Microsoft Store, ou appelle par le navigateur."; p.hidden = false; });
};
const enregistrerReglages = async f => {
  const jours = [...f.querySelectorAll('[name=pho_j]:checked')].map(x => Number(x.value)), obj = Number(C.$('#pho_obj').value), err = C.$('#pho_regl_err');
  const mode = (f.querySelector('[name=pho_mode]:checked') || {}).value || 'tel', adresse = C.adresse3cx(C.$('#pho_3cx').value);
  const dire = m => { err.textContent = m; err.hidden = false; };
  if (!jours.length) return dire('Choisis au moins un jour.');
  if (!Number.isInteger(obj) || obj < 1 || obj > 500) return dire("L'objectif va de 1 à 500 appels.");
  if (adresse === null) return dire("L'adresse 3CX n'est pas valable : par exemple monentreprise.3cx.fr (https seulement).");
  if (mode === 'web' && !adresse) return dire("Indique l'adresse de ton serveur 3CX pour appeler par le client web.");
  try {
    await St().local.ecrire('phoning', { jours, objectif: obj });
    await St().local.ecrire('telephonie', { mode, adresse });
    C.close(); rendre(); C.toast('Réglages enregistrés');
  } catch (e) { dire(e.message || String(e)); }
};

document.addEventListener('click', e => {
  if (!ici()) return;
  const t = e.target.closest('button,a,input'); if (!t) return;
  const d = t.dataset;
  if (d.phoRes) noter(d.phoRes);
  else if (t.id === 'pho_ok') { if (P.panneau) noter(P.panneau); }
  else if (t.id === 'pho_ok_mail') noter('mail', true);
  else if (t.id === 'pho_retour') { P.panneau = null; rendre(); }
  else if (d.phoQuand) { P.quand = d.phoQuand; const x = C.$('#pho_quand'); if (x) x.value = d.phoQuand; document.querySelectorAll('[data-pho-quand]').forEach(b => { b.classList.toggle('on', b === t); b.setAttribute('aria-pressed', String(b === t)); }); }
  else if (t.id === 'pho_passer') passer();
  else if (t.id === 'pho_annuler') annulerDernier();
  else if (t.id === 'pho_regl' || t.hasAttribute('data-pho-regl')) reglages();
  else if (d.phoFiche) { S.compte = d.phoFiche; C.go('compte'); }
  else if (d.phoPrendre) { prochainAppel(); P.courant = d.phoPrendre; rendre(); window.scrollTo(0, 0); }
  else if (d.phoCle && d.phoCle !== P.numero) { P.numero = d.phoCle; setTimeout(rendre, 0); } // l'appel part par le lien tel: (gestionnaire commun des liens)
});
document.addEventListener('change', e => {
  if (!ici()) return;
  if (e.target.name === 'pho_num') { P.numero = e.target.value; rendre(); }
  if (e.target.id === 'pho_inter') {
    const it = courant(P.file()); if (!it) return;
    const v = e.target.value, k = v && v !== 'nouveau' && it.c.contacts.find(x => x.id === v);
    P.inter = { pour: it.c.id, choix: v, v: k ? champsContact(k) : videI(), touche: true }; rendre();
    const x = C.$(v === 'nouveau' ? '#pho_i_civilite' : '#pho_inter'); if (x) x.focus();
  }
  if (e.target.id === 'pho_mail_modele' && C.suivi) {
    const it = courant(P.file()), m = C.suivi.modeles().find(x => (x.id || x.nom) === e.target.value), o = C.$('#pho_mail_objet');
    if (it && m && o) { o.value = objetModele(it, m); P.saisie.pho_mail_objet = o.value; majAvec(); }
    if (!m && o) o.focus();
  }
  if (e.target.id === 'pho_quand') { P.quand = e.target.value; document.querySelectorAll('[data-pho-quand]').forEach(b => { const on = b.dataset.phoQuand === e.target.value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); }
});
document.addEventListener('input', e => {
  if (!ici()) return;
  const t = e.target;
  if (t.id === 'pho_note') P.note = t.value;
  else if (t.dataset && t.dataset.phoI && P.inter) { P.inter.v[t.dataset.phoI] = t.value; P.inter.touche = true; majAvec(); }
  else if (t.dataset && 'phoS' in t.dataset) { P.saisie[t.id] = t.value; if (t.id === 'pho_mail_objet') majAvec(); }
});
document.addEventListener('submit', e => { if (e.target.id === 'pho_regl_form') enregistrerReglages(e.target); });
document.addEventListener('keydown', e => {
  if (!ici() || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || !C.$('#modal').hidden) return;
  const a = document.activeElement, saisie = a && a.matches && a.matches('input:not([type=radio]),select,textarea,[contenteditable="true"]');
  if (e.key === 'Escape' && P.panneau) { e.preventDefault(); P.panneau = null; rendre(); return; }
  if (saisie) return;
  const i = '123456789'.indexOf(e.key);
  if (i >= 0) { e.preventDefault(); noter(CLES[i]); }
  else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); passer(); }
  else if (e.key === 'a' || e.key === 'A') { const t = C.$('.pho-tel.pri'); if (t) { e.preventDefault(); t.click(); } }
});
}
