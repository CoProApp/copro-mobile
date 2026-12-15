// Store : cache local des tables Supabase, file d'envoi (outbox) et synchronisation.
// Les écrans lisent et écrivent ici, jamais directement sur le réseau.
// Les lignes rendues sont gelées (Object.freeze) : les copier avant de les modifier.
{
const O = window.Outils;
// Tables reçues du serveur, dans cet ordre (les comptes avant ce qui s'y rattache).
const TABLES = ['profils', 'parametres', 'listes_reference', 'comptes', 'contacts', 'contrats', 'interactions', 'rdv', 'relances',
  'marches', 'marches_pieces', 'marches_reponses', 'opportunites', 'tournees', 'simulations', 'analyses_ia', 'documents', 'catalogue_produits', 'catalogue_paliers',
  'catalogue_compatibilites', 'catalogue_regles', 'grilles_location', 'grilles_location_tranches'];
// Lignes rattachées à un compte (colonne compte_id) : elles suivent la visibilité du compte.
const LIEES = ['contacts', 'documents', 'contrats', 'interactions', 'rdv', 'relances', 'opportunites', 'simulations', 'analyses_ia'];
const AVEC_OWNER = ['comptes', 'tournees', 'marches_reponses'];
const AVEC_AUTEUR = ['comptes', 'contacts', 'documents', 'contrats', 'interactions', 'rdv', 'relances', 'opportunites', 'simulations', 'analyses_ia', 'marches', 'marches_pieces'];
const SANS_SUPPRESSION_DOUCE = ['profils'];
const SERVEUR = ['created_at', 'updated_at', 'created_by']; // remplis par le serveur, jamais envoyés
const PAGE = 1000;
const RECOUVREMENT = 2 * 60 * 1000;          // la réception repart 2 min avant le curseur…
const MARGE = 30 * 1000;                     // …tant qu'il a moins de 2 min 30 sur ce poste
const DELAIS = [30000, 60000, 300000];       // nouvel essai après une coupure : 30 s, 1 min, puis 5 min
const PERIODE = 2 * 60 * 1000;               // synchronisation régulière
const APRES_ECRITURE = 1500;
const FIGE = 6 * 60 * 1000;                  // passage sans aucun progrès depuis 6 min : abandonné (mise en veille du poste)
const cleDe = t => (t === 'parametres' ? 'cle' : 'id');
const versionDemo = () => (window.Demo && window.Demo.VERSION) || '1';

let base = null, mode = null, actif = false, utilisateur = null;
let donnees = {}, file = [], local = {}, curseurs = {};
let etatS = { enLigne: true, envoi: false, derniereSynchro: null, erreur: null, horsLigneSimule: false };
const ecouteurs = { change: new Set(), etat: new Set() };
let minuteurs = [], prochain = null, prochainA = 0, essai = 0, enCours = null, encore = false, dernierFocus = 0, derniereConso = 0;
let passage = 0, progres = 0; // numéro du passage en cours, heure de son dernier signe de vie

const table = t => donnees[t] || (donnees[t] = new Map());
const emettre = (type, d) => ecouteurs[type].forEach(f => { try { f(d); } catch (e) { console.error(e); } });
const emettreEtat = () => emettre('etat', Store.etat());
const refusee = e => !!(e.erreur && e.erreur.refus);
const enAttente = (t, id) => file.some(e => e.table === t && e.ligne_id === id);
const profilCourant = () => (utilisateur ? table('profils').get(utilisateur.id) || null : null);
const niveau = () => (mode === 'production' ? window.Supa.niveau() : 'aal2');
// Droits effectifs, comme le serveur les applique (fonctions voit_tout, owners_visibles…) : profil actif ;
// administrateur, ou voir et modifier au-delà de son portefeuille, seulement avec la double authentification
// validée dans la session (aal2). owners : propriétaires dont on voit les comptes (soi compris).
const effectifs = () => {
  const p = profilCourant(), moi = utilisateur ? String(utilisateur.id) : null, seul = moi ? [moi] : [];
  if (!p || p.statut !== 'actif') return { admin: false, tout: false, owners: seul, modifTout: false, ownersModif: seul };
  const aal2 = niveau() === 'aal2', admin = p.role === 'admin' && aal2, vis = aal2 ? p.visibilite || 'portefeuille' : 'portefeuille';
  const choix = vis === 'choix' ? [...new Set((p.voit || []).map(String))].filter(id => id !== moi) : [];
  return { admin, tout: admin || vis === 'equipe', owners: seul.concat(choix), modifTout: admin || (vis === 'equipe' && !!p.modifie_visibles),
    ownersModif: seul.concat(p.modifie_visibles ? choix : []) };
};
const adminEffectif = () => effectifs().admin;
// Portée de la réception : si elle change, des lignes déjà anciennes deviennent visibles (ou ne le sont plus).
// Même texte qu'avant pour un commercial ou un administrateur : pas de relecture complète à la mise à jour.
const porteeDe = () => { const p = profilCourant(), e = effectifs(), debut = [utilisateur && utilisateur.id, p ? p.statut : '-'];
  if (e.admin) return debut.concat('admin').join('|');
  if (e.tout) return debut.concat('equipe').join('|');
  return debut.concat(e.owners.length > 1 ? 'vue:' + e.owners.slice(1).sort().join(',') : 'commercial').join('|'); };
// Ordre de deux dates du serveur : à la milliseconde, puis au texte (même format, microsecondes comprises).
const plusTard = (a, b) => { const x = +O.lireDate(a), y = +O.lireDate(b); return x !== y ? x > y : String(a) > String(b); };
// Erreur passagère (réseau, serveur, session, trop de requêtes) : on réessaiera ; sinon la modification est refusée.
const passagere = err => !err || !err.statut || err.statut === 401 || err.statut === 408 || err.statut === 429 || err.statut >= 500;
const decaler = (iso, ms) => new Date(O.lireDate(iso).getTime() + ms).toISOString();
const verifierTable = t => { if (!TABLES.includes(t)) throw new Error(`Table inconnue : ${t}`); };
const pret = () => { if (!actif) throw new Error("Le Store n'est pas démarré"); };

async function ecrireCache(t, lignes) {
  if (!lignes.length) return;
  const c = cleDe(t), m = table(t);
  lignes.forEach(l => m.set(String(l[c]), Object.freeze(l)));
  await base.cacheEcrire(lignes.map(l => ({ table: t, id: String(l[c]), donnees: l })));
}
async function retirerCache(t, ids) {
  if (!ids.length) return;
  ids.forEach(id => table(t).delete(id));
  await base.cacheSupprimer(t, ids);
}
async function localEcrire(cle, valeur) {
  if (valeur === undefined || valeur === null) delete local[cle]; else local[cle] = O.copie(valeur);
  await base.localEcrire(cle, valeur);
}
async function chargerTout() {
  donnees = {};
  (await base.cacheTout()).forEach(x => table(x.table).set(String(x.id), Object.freeze(x.donnees)));
  file = await base.outboxTout();
  curseurs = await base.curseurs();
}
// Tout ce qui appartient à l'utilisateur précédent : cache, file, curseurs, historique de l'assistant, réglages du poste.
async function toutEffacer() {
  await base.cacheVider(); await base.outboxVider(); await base.curseursVider(); await base.iaVider();
  for (const k of Object.keys(local)) await localEcrire(k, null);
  donnees = {}; file = []; curseurs = {};
}
async function semerDemo() {
  await base.cacheVider(); await base.outboxVider(); await base.curseursVider();
  donnees = {}; file = []; curseurs = {};
  const tout = window.Demo.lignes();
  for (const t of Object.keys(tout)) await ecrireCache(t, tout[t]);
  const reglages = window.Demo.reglages ? window.Demo.reglages() : {};
  for (const k of Object.keys(reglages)) await localEcrire(k, reglages[k]);
  await localEcrire('demo_version', versionDemo());
  await localEcrire('demo_jour', O.jourISO());
}

// ---------- File d'envoi ----------
// Une modification encore en attente pour la même ligne (ni partie, ni refusée) absorbe la nouvelle.
async function mettreEnFile(entree) {
  // Une modification rejoint la dernière entrée de sa ligne (création comprise) si elle n'est pas partie.
  let prec = null;
  if (entree.operation === 'update') for (let i = file.length - 1; i >= 0; i--) { const e = file[i]; if (e.table === entree.table && e.ligne_id === entree.ligne_id) { prec = e; break; } }
  if (prec && !prec.enCours && !refusee(prec)) {
    prec.donnees = { ...prec.donnees, ...entree.donnees };
    await base.outboxModifier(prec);
    return prec;
  }
  const id = await base.outboxAjouter(entree);
  const e = { id, table: entree.table, operation: entree.operation, ligne_id: entree.ligne_id, donnees: entree.donnees, cree_le: O.maintenantISO(), tentatives: 0, erreur: null };
  file.push(e);
  return e;
}

// Lignes partagées à clé naturelle : un même avis BOAMP importé deux fois avant synchronisation (deux postes,
// ou deux recherches en même temps) porte deux identifiants. Le serveur refuse le second (409) : on garde sa
// ligne, et ce qui visait celle de ce poste (affaire, pièces du DCE, réponse) vise désormais celle du serveur.
const CLES_NATURELLES = { marches: ['source', 'reference'] };
const RENVOIS = { marches: [['opportunites', 'marche_id'], ['marches_pieces', 'marche_id'], ['marches_reponses', 'marche_id']] };
async function fusionner(e) {
  const cles = CLES_NATURELLES[e.table];
  if (!cles || cles.some(k => e.donnees[k] == null || e.donnees[k] === '')) return null;
  const q = 'select=*&' + cles.map(k => `${k}=eq.${encodeURIComponent(String(e.donnees[k]))}`).join('&') + '&limit=1';
  const srv = ((await window.Supa.lire(e.table, q)) || [])[0];
  const c = cleDe(e.table), ancien = String(e.ligne_id);
  if (!srv || String(srv[c]) === ancien) return null;
  const nouveau = String(srv[c]), renvois = RENVOIS[e.table] || [];
  for (const x of [...file]) {
    if (x === e) continue;
    if (x.table === e.table && String(x.ligne_id) === ancien) {
      // Modification suivante de la même ligne : refaite sur celle du serveur (la file garde l'identifiant à l'ajout).
      file = file.filter(y => y !== x); await base.outboxSupprimer([x.id]);
      const d = { ...x.donnees }; if (c in d) d[c] = nouveau;
      await mettreEnFile({ table: x.table, operation: x.operation, ligne_id: nouveau, donnees: d });
      continue;
    }
    const r = renvois.find(([t, col]) => x.table === t && x.donnees && String(x.donnees[col]) === ancien);
    if (r) { x.donnees = { ...x.donnees, [r[1]]: nouveau }; await base.outboxModifier(x); }
  }
  for (const [t, col] of renvois) {
    const a = [...table(t).values()].filter(l => String(l[col]) === ancien).map(l => ({ ...l, [col]: nouveau }));
    if (a.length) { await ecrireCache(t, a); emettre('change', { table: t, ids: a.map(l => String(l[cleDe(t)])), origine: 'local' }); }
  }
  await retirerCache(e.table, [ancien]);
  emettre('change', { table: e.table, ids: [ancien], origine: 'serveur' });
  e.ligne_id = nouveau;
  return srv;
}

async function envoyerUne(e) {
  const c = cleDe(e.table), Supa = window.Supa;
  if (e.operation === 'insert') {
    try { return await Supa.inserer(e.table, e.donnees); } catch (err) {
      if (err.statut !== 409) throw err;
      // Déjà présente (envoi précédent arrivé sans réponse) : on la modifie. Sinon c'est un vrai doublon.
      const champs = { ...e.donnees }; delete champs[c];
      const r = await Supa.modifier(e.table, e.ligne_id, champs, c);
      if (r) return r;
      const s = await fusionner(e);
      if (!s) throw err;
      return s;
    }
  }
  if (e.operation === 'update') {
    const r = await Supa.modifier(e.table, e.ligne_id, e.donnees, c);
    // PATCH sans ligne en retour : ligne absente ou hors de tes droits (règle RLS).
    if (!r) throw new Supa.ErreurSupa(403, 'invisible', "Modification refusée : la ligne n'existe plus ou tes droits ne le permettent pas.");
    return r;
  }
  throw new Supa.ErreurSupa(400, 'operation', `Opération « ${e.operation} » non prise en charge`);
}

// Réponse du serveur reçue pour une entrée : retirée de la file, version du serveur dans le cache,
// plus les modifications locales encore en attente pour cette ligne.
async function recues(t, paires) {
  const faites = new Set(paires.map(([e]) => e));
  paires.forEach(([e]) => { e.partie = true; });
  file = file.filter(x => !faites.has(x));
  await base.outboxSupprimer(paires.map(([e]) => e.id));
  const ids = new Set(paires.filter(([, rep]) => rep).map(([e]) => e.ligne_id)), restes = new Map();
  if (ids.size) file.forEach(x => { if (x.table === t && ids.has(x.ligne_id)) (restes.get(x.ligne_id) || restes.set(x.ligne_id, []).get(x.ligne_id)).push(x); });
  const lignes = paires.filter(([, rep]) => rep).map(([e, rep]) => {
    const l = { ...rep };
    (restes.get(e.ligne_id) || []).forEach(x => Object.assign(l, x.donnees));
    return l;
  });
  if (lignes.length) {
    await ecrireCache(t, lignes);
    emettre('change', { table: t, ids: paires.filter(([, rep]) => rep).map(([e]) => e.ligne_id), origine: 'serveur' });
  }
}

// Envoi dans l'ordre. Refus : les entrées suivantes de la même ligne attendent, les autres continuent.
// Coupure : arrêt (l'erreur remonte), rien n'est perdu.
// Insertions consécutives d'une même table : un lot (une requête, LOT lignes au plus). Si le lot est refusé
// ou n'arrive pas, chacune de ses lignes repart seule, avec la gestion habituelle (409, refus, coupure).
const LOT = 200;
async function envoyer() {
  const bloquees = new Set(), seules = new Set(), moi = passage;
  etatS.envoi = true; emettreEtat();
  try {
    for (const e of [...file]) {
      if (moi !== passage) return; // passage abandonné : le suivant a repris la file
      progres = Date.now();
      if (e.partie || !file.includes(e)) continue;
      const k = e.table + '|' + e.ligne_id;
      if (bloquees.has(k)) continue;
      if (refusee(e)) { bloquees.add(k); continue; }
      if (e.operation === 'insert' && !seules.has(e) && typeof window.Supa.insererLot === 'function') {
        const lot = [e];
        for (let j = file.indexOf(e) + 1; j < file.length && lot.length < LOT; j++) {
          const x = file[j];
          if (x.table !== e.table || x.operation !== 'insert' || x.enCours || refusee(x) || seules.has(x) || bloquees.has(x.table + '|' + x.ligne_id)) break;
          lot.push(x);
        }
        if (lot.length > 1) {
          lot.forEach(x => { x.enCours = true; });
          let reps = null;
          try { reps = await window.Supa.insererLot(e.table, lot.map(x => x.donnees)); } catch (err) { reps = null; }
          lot.forEach(x => { x.enCours = false; });
          if (reps) {
            const c = cleDe(e.table), par = new Map(reps.map(r => [String(r && r[c]), r]));
            await recues(e.table, lot.map(x => [x, par.get(String(x.ligne_id)) || null]));
            emettreEtat();
            continue;
          }
          lot.forEach(x => seules.add(x));
        }
      }
      e.enCours = true;
      let rep;
      try { rep = await envoyerUne(e); } catch (err) {
        e.enCours = false; e.tentatives = (e.tentatives || 0) + 1;
        e.erreur = { refus: !passagere(err), statut: err.statut || 0, code: err.code || 'erreur', message: err.message, le: O.maintenantISO() };
        await base.outboxModifier(e);
        if (!e.erreur.refus) throw err;
        bloquees.add(k); emettreEtat();
        continue;
      }
      e.enCours = false;
      await recues(e.table, [[e, rep]]);
      emettreEtat();
    }
  } finally { if (moi === passage) etatS.envoi = false; }
}

// ---------- Réception ----------
// Lignes modifiées depuis le curseur, par pages de 1 000 dans l'ordre de la clé composée (updated_at, clé).
// Une écriture encore en cours au serveur peut arriver avec une date un peu plus ancienne que le curseur :
// tant que le curseur a moins de 2 min 30 (mesurées sur ce poste), on relit donc 2 min avant lui. Passé ce
// délai, plus rien ne peut arriver avant : on repart juste après la dernière ligne reçue. Sans cela, un lot
// écrit d'un coup (catalogue importé : 6 000 lignes à la même date) était relu en entier à chaque passage.
// La position exacte (clé, heure locale) est gardée dans « local » : la table des curseurs n'a que la date.
const positions = () => local.sync_pos || {};
async function recevoirTable(t) {
  const c = cleDe(t), Supa = window.Supa;
  const cur = curseurs[t] && curseurs[t].dernier, pos = cur ? positions()[t] : null;
  const ecoule = pos && pos.u === cur && pos.id != null ? Date.now() - pos.vu : -1;
  const depart = ecoule >= RECOUVREMENT + MARGE ? { u: cur, id: String(pos.id) } : null;
  let apres = depart, derniere = null, recues = 0;
  for (;;) {
    let q = `select=*&order=updated_at.asc,${c}.asc&limit=${PAGE}`;
    if (apres) q += `&updated_at=gte.${encodeURIComponent(apres.u)}&or=` + encodeURIComponent(`(updated_at.gt."${apres.u}",and(updated_at.eq."${apres.u}",${c}.gt."${apres.id}"))`);
    else if (cur) q += '&updated_at=gte.' + encodeURIComponent(decaler(cur, -RECOUVREMENT));
    const page = (await Supa.lire(t, q)) || [];
    progres = Date.now();
    const aEcrire = page.filter(r => {
      const id = String(r[c]);
      if (enAttente(t, id)) return false; // modification locale en attente : on la garde
      const a = table(t).get(id);
      return !a || a.updated_at !== r.updated_at;
    });
    if (aEcrire.length) {
      await ecrireCache(t, aEcrire);
      recues += aEcrire.length;
      emettre('change', { table: t, ids: aEcrire.map(r => String(r[c])), origine: 'serveur' });
    }
    if (page.length) { const d = page[page.length - 1]; apres = derniere = { u: d.updated_at, id: String(d[c]) }; }
    if (page.length < PAGE) break;
  }
  if (!derniere) return recues;
  // Le curseur avance sur une date plus récente ; à date égale, la position suit la clé (heure remise à zéro).
  const plusLoin = !cur || plusTard(derniere.u, cur);
  const memeDate = !plusLoin && derniere.u === cur && (!pos || pos.u !== cur || pos.id == null || derniere.id > String(pos.id));
  if (plusLoin) {
    const maint = O.maintenantISO();
    curseurs[t] = { dernier: derniere.u, synchro: maint };
    await base.curseurEcrire(t, derniere.u, maint);
  }
  if (plusLoin || memeDate) await localEcrire('sync_pos', { ...positions(), [t]: { u: derniere.u, id: derniere.id, vu: Date.now() } });
  return recues;
}

// Ménage (une fois par jour, et quand la portée change) : les lignes que le serveur n'a plus sortent du cache.
// Effacées pour de bon, ou devenues invisibles (compte réattribué, droits changés : les lignes d'un compte suivent
// ses règles). Une modification locale pas encore partie est gardée. Table refusée : son cache est laissé tel quel.
async function clesServeur(t) {
  const c = cleDe(t), vues = new Set();
  let apres = null;
  for (;;) {
    const page = (await window.Supa.lire(t, `select=${c}&order=${c}.asc&limit=${PAGE}${apres ? `&${c}=gt.${encodeURIComponent(apres)}` : ''}`)) || [];
    page.forEach(r => vues.add(String(r[c])));
    if (page.length < PAGE) return vues;
    apres = String(page[page.length - 1][c]);
  }
}
async function menage() {
  let n = 0, comptes = null;
  for (const t of TABLES) {
    if (!table(t).size) continue;
    let vues;
    progres = Date.now();
    try { vues = await clesServeur(t); } catch (err) { if (passagere(err)) throw err; continue; }
    if (t === 'comptes') comptes = vues;
    const enFile = new Set(file.filter(e => e.table === t).map(e => String(e.ligne_id)));
    const hors = LIEES.includes(t) && comptes ? l => l.compte_id && !comptes.has(String(l.compte_id)) : () => false;
    const ids = [...table(t).entries()].filter(([id, l]) => (!vues.has(id) || hors(l)) && !enFile.has(id)).map(([id]) => id);
    if (ids.length) { await retirerCache(t, ids); n += ids.length; }
  }
  await localEcrire('menage_le', O.jourISO());
  if (n) emettre('change', { table: '*', ids: [], origine: 'serveur' });
  return n;
}

async function consoIA() {
  if (Date.now() - derniereConso < 10 * 60 * 1000) return;
  try {
    const v = await window.Supa.rpc('ia_consommation_mois', {});
    derniereConso = Date.now();
    await localEcrire('ia_conso', { mois: O.jourISO().slice(0, 7), usd: Number(v) || 0 });
    emettre('change', { table: 'local', ids: ['ia_conso'], origine: 'serveur' });
  } catch (e) { if (passagere(e)) throw e; console.warn('Consommation IA illisible', e.message); }
}

async function synchroProduction() {
  const Supa = window.Supa;
  if (!Supa.session) return null; // pas de session : rien à faire avant la reconnexion
  const avant = file.length;
  await envoyer();
  const envoyees = avant - file.length;
  let recues = await recevoirTable('profils');
  // Portée : utilisateur, statut, visibilité effective (administrateur, équipe, collègues choisis ; aal2).
  // Si elle change, des lignes déjà anciennes deviennent visibles (ou ne le sont plus) : on relit tout et on
  // fait le ménage.
  const p = profilCourant(), portee = porteeDe();
  let forcer = false;
  if (local.portee !== portee) {
    curseurs = {}; await base.curseursVider(); await localEcrire('sync_pos', null);
    await localEcrire('portee', portee);
    forcer = true;
    recues += await recevoirTable('profils');
  }
  if (!p || p.statut !== 'actif') return { envoyees, recues };
  for (const t of TABLES) if (t !== 'profils') {
    try { recues += await recevoirTable(t); } catch (err) {
      if (passagere(err)) throw err;
      console.warn(`Réception de ${t} refusée :`, err.message); // table absente ou fermée : les autres continuent
    }
  }
  if (forcer || local.menage_le !== O.jourISO()) await menage();
  await consoIA();
  return { envoyees, recues };
}

// Démonstration : pas de serveur, la file se vide d'elle-même (sauf coupure simulée).
async function synchroDemo() {
  if (etatS.horsLigneSimule) return { envoyees: 0, recues: 0 };
  const n = file.length;
  if (n) { await base.outboxSupprimer(file.map(e => e.id)); file = []; }
  return { envoyees: n, recues: 0 };
}

function planifier(ms) {
  if (!actif) return;
  const a = Date.now() + ms;
  if (prochain && prochainA <= a) return;
  clearTimeout(prochain);
  prochainA = a;
  prochain = setTimeout(() => { prochain = null; Store.synchroniser(); }, ms);
}
const surEnLigne = () => { etatS.enLigne = true; emettreEtat(); Store.synchroniser(); };
const surHorsLigne = () => { etatS.enLigne = false; emettreEtat(); };
const surFocus = () => { if (Date.now() - dernierFocus > 20000) { dernierFocus = Date.now(); Store.synchroniser(); } };
function lancerMinuteurs() {
  minuteurs.push(setInterval(() => Store.synchroniser(), PERIODE));
  window.addEventListener('online', surEnLigne);
  window.addEventListener('offline', surHorsLigne);
  window.addEventListener('focus', surFocus);
}

const Store = {
  TABLES,
  get mode() { return mode; },
  get pret() { return actif; },

  // options : { mode: 'production' | 'demo-appli' | 'demo-navigateur', utilisateur: { id, email },
  //             base (stockage déjà ouvert, pour les tests), minuteurs (vrai par défaut), synchro (vrai par défaut) }
  async demarrer({ mode: m, utilisateur: u, base: b, minuteurs: avecMinuteurs = true, synchro = true } = {}) {
    if (actif) Store.arreter();
    mode = m;
    utilisateur = u ? { id: String(u.id), email: u.email || '' } : null;
    const demo = m !== 'production';
    base = b || await window.Stockage.ouvrir({ type: window.Natif.estTauri && m !== 'demo-navigateur' ? 'sqlite' : m === 'production' ? 'navigateur' : 'memoire' });
    local = await base.localTout();
    if (demo && local.mode_donnees === 'production') {
      // La base du poste contient des données réelles : la démonstration tourne en mémoire, sans y toucher.
      console.warn('Données réelles présentes sur ce poste : la démonstration tourne en mémoire.');
      base = await window.Stockage.ouvrir({ type: 'memoire', persister: false });
      local = {};
    }
    if (!demo && local.mode_donnees && local.mode_donnees !== 'production') await toutEffacer();
    if (!demo && utilisateur && local.utilisateur_id && local.utilisateur_id !== utilisateur.id) await toutEffacer();
    await chargerTout();
    const vide = !Object.values(donnees).some(mp => mp.size);
    if (demo && (vide || local.demo_version !== versionDemo() || local.demo_jour !== O.jourISO())) await semerDemo();
    await localEcrire('mode_donnees', demo ? 'demo' : 'production');
    if (!demo && utilisateur) await localEcrire('utilisateur_id', utilisateur.id);
    etatS = { enLigne: navigator.onLine !== false, envoi: false, derniereSynchro: null, erreur: null, horsLigneSimule: false };
    essai = 0; derniereConso = 0;
    actif = true;
    if (avecMinuteurs) lancerMinuteurs();
    emettreEtat();
    if (synchro && (!demo || file.length)) planifier(0);
  },
  arreter() {
    actif = false;
    minuteurs.forEach(clearInterval); minuteurs = [];
    clearTimeout(prochain); prochain = null;
    window.removeEventListener('online', surEnLigne);
    window.removeEventListener('offline', surHorsLigne);
    window.removeEventListener('focus', surFocus);
  },
  // Efface tout ce qui est gardé sur le poste pour l'utilisateur (profil suspendu, autre utilisateur).
  async effacer() { pret(); await toutEffacer(); emettre('change', { table: '*', ids: [], origine: 'local' }); emettreEtat(); },

  lignes(t) { return [...table(t).values()].filter(l => !l.deleted_at); },
  // Toutes les lignes gardées, supprimées comprises (pour ne pas recréer ce qui a été retiré).
  toutes(t) { return [...table(t).values()]; },
  ligne(t, id) { return id == null ? null : table(t).get(String(id)) || null; },
  par(t, colonne, valeur) {
    const v = valeur == null ? null : String(valeur);
    return Store.lignes(t).filter(l => (l[colonne] == null ? null : String(l[colonne])) === v);
  },

  // Création (sans clé : id = uuid) ou modification (seules les colonnes données sont comparées).
  async enregistrer(t, ligne) {
    pret(); verifierTable(t);
    const c = cleDe(t);
    let id = ligne[c] != null ? String(ligne[c]) : null;
    if (!id) { if (c !== 'id') throw new Error(`Clé « ${c} » manquante`); id = O.uuid(); }
    const avant = table(t).get(id), maint = O.maintenantISO();
    const utiles = Object.entries(ligne).filter(([k, v]) => v !== undefined && k[0] !== '_' && !SERVEUR.includes(k));
    let nouvelle;
    if (!avant) {
      const envoi = {};
      utiles.forEach(([k, v]) => { envoi[k] = O.copie(v); });
      envoi[c] = id;
      if (AVEC_OWNER.includes(t) && !envoi.owner && utilisateur) envoi.owner = utilisateur.id;
      nouvelle = { ...envoi, created_at: maint, updated_at: maint };
      if (AVEC_AUTEUR.includes(t) && utilisateur) nouvelle.created_by = utilisateur.id;
      await mettreEnFile({ table: t, operation: 'insert', ligne_id: id, donnees: envoi });
    } else {
      const champs = {};
      utiles.forEach(([k, v]) => { if (k !== c && !O.memeValeur(v, avant[k])) champs[k] = O.copie(v); });
      if (!Object.keys(champs).length) return avant;
      nouvelle = { ...avant, ...champs, updated_at: maint };
      await mettreEnFile({ table: t, operation: 'update', ligne_id: id, donnees: champs });
    }
    await ecrireCache(t, [nouvelle]);
    emettre('change', { table: t, ids: [id], origine: 'local' });
    emettreEtat();
    planifier(APRES_ECRITURE);
    return table(t).get(id);
  },
  // Suppression douce : deleted_at = maintenant (la ligne reste en cache, hors des listes).
  async supprimer(t, id) {
    pret(); verifierTable(t);
    if (SANS_SUPPRESSION_DOUCE.includes(t)) throw new Error(`Pas de suppression pour ${t}`);
    const avant = table(t).get(String(id));
    if (!avant) throw new Error('Ligne introuvable');
    if (avant.deleted_at) return avant;
    return Store.enregistrer(t, { [cleDe(t)]: String(id), deleted_at: O.maintenantISO() });
  },
  // Annule une modification (refusée en général) : retour à la version du serveur.
  // Les modifications suivantes de la même ligne partent avec elle. En production, il faut le réseau.
  async annuler(entreeId) {
    pret();
    const e = file.find(x => x.id === entreeId);
    if (!e) return false;
    const c = cleDe(e.table);
    const memes = file.filter(x => x.table === e.table && x.ligne_id === e.ligne_id && !x.enCours);
    let serveur = null;
    if (mode === 'production') {
      const r = await window.Supa.lire(e.table, `${c}=eq.${encodeURIComponent(e.ligne_id)}&select=*`);
      serveur = r && r[0] ? r[0] : null;
    } else if (!memes.some(x => x.operation === 'insert')) serveur = table(e.table).get(e.ligne_id) || null;
    file = file.filter(x => !memes.includes(x));
    await base.outboxSupprimer(memes.map(x => x.id));
    if (serveur) await ecrireCache(e.table, [{ ...serveur }]); else await retirerCache(e.table, [e.ligne_id]);
    emettre('change', { table: e.table, ids: [e.ligne_id], origine: 'serveur' });
    emettreEtat();
    return true;
  },

  // Envoi de la file puis réception. Un seul passage à la fois ; un appel pendant un passage en relance un après.
  synchroniser() {
    if (!actif) return Promise.resolve(null);
    if (enCours && Date.now() - progres < FIGE) { encore = true; return enCours; }
    if (enCours) { console.warn('Synchronisation figée : nouveau passage'); file.forEach(e => { e.enCours = false; }); }
    const moi = ++passage; progres = Date.now(); encore = false;
    // Ce passage couvre toute la file : l'essai déjà prévu devient inutile (une coupure replanifie avec son propre délai).
    clearTimeout(prochain); prochain = null;
    enCours = (async () => {
      try {
        if (mode === 'production' && navigator.onLine === false) { etatS.enLigne = false; return null; }
        const r = mode === 'production' ? await synchroProduction() : await synchroDemo();
        if (r === null || (mode !== 'production' && etatS.horsLigneSimule)) return r;
        etatS.enLigne = true; etatS.erreur = null; etatS.derniereSynchro = O.maintenantISO(); essai = 0;
        return r;
      } catch (err) {
        if (moi !== passage) return null;
        const supa = err instanceof window.Supa.ErreurSupa;
        if (!supa) console.error(err);
        etatS.erreur = err.message;
        if (!err.statut) etatS.enLigne = false;
        if (passagere(err)) { planifier(DELAIS[Math.min(essai, DELAIS.length - 1)]); essai++; } else if (supa) console.error(err);
        return null;
      } finally {
        if (moi === passage) {
          enCours = null;
          emettreEtat();
          if (encore) { encore = false; planifier(0); }
        }
      }
    })();
    return enCours;
  },
  etat() {
    const p = profilCourant(), e = effectifs();
    return {
      mode, pret: actif,
      enLigne: etatS.enLigne && !etatS.horsLigneSimule,
      envoi: etatS.envoi,
      enAttente: file.filter(e => !refusee(e)).length,
      refusees: file.filter(refusee).map(e => ({ id: e.id, table: e.table, operation: e.operation, ligne_id: e.ligne_id,
        statut: e.erreur.statut, code: e.erreur.code, message: e.erreur.message, donnees: O.copie(e.donnees) })),
      derniereSynchro: etatS.derniereSynchro, erreur: etatS.erreur,
      utilisateur: utilisateur ? { ...utilisateur } : null, profil: p ? { ...p } : null, aal: mode ? niveau() : null,
      admin: e.admin,
      // Visibilité effective : tout voir, ou les comptes de ces propriétaires (soi compris) ; idem pour modifier.
      voitTout: e.tout, owners: e.owners, modifTout: e.modifTout, ownersModif: e.ownersModif
    };
  },
  on(type, fn) { if (!ecouteurs[type]) throw new Error(`Événement inconnu : ${type}`); ecouteurs[type].add(fn); return () => ecouteurs[type].delete(fn); },

  // Réglages du poste (table parametres_locaux) : lecture immédiate, écriture asynchrone.
  local: {
    lire(cle) { return local[cle] === undefined ? null : O.copie(local[cle]); },
    async ecrire(cle, valeur) { pret(); await localEcrire(cle, valeur); emettre('change', { table: 'local', ids: [cle], origine: 'local' }); }
  },

  // Profil relu sur le serveur (« Vérifier à nouveau » de l'écran d'attente).
  async rafraichirProfil() {
    pret();
    if (mode === 'production') {
      const r = await window.Supa.lire('profils', `id=eq.${encodeURIComponent(utilisateur.id)}&select=*`);
      if (r && r[0]) { await ecrireCache('profils', [r[0]]); emettre('change', { table: 'profils', ids: [utilisateur.id], origine: 'serveur' }); }
    }
    emettreEtat();
    return profilCourant();
  },

  // ---------- Démonstration ----------
  simulerHorsLigne(oui) { etatS.horsLigneSimule = !!oui; emettreEtat(); return oui ? Promise.resolve(null) : Store.synchroniser(); },
  async reinitialiserDemo() { pret(); if (mode === 'production') return; await semerDemo(); emettre('change', { table: '*', ids: [], origine: 'local' }); emettreEtat(); },
  changerUtilisateurDemo(id) {
    pret(); if (mode === 'production') return;
    const p = table('profils').get(String(id));
    if (!p) throw new Error('Utilisateur de démonstration inconnu');
    utilisateur = { id: String(p.id), email: p.email || '' };
    emettre('change', { table: '*', ids: [], origine: 'local' }); emettreEtat();
  },

  // Pour les tests et le diagnostic.
  file() { return file.map(e => ({ id: e.id, table: e.table, operation: e.operation, ligne_id: e.ligne_id, donnees: O.copie(e.donnees), tentatives: e.tentatives, erreur: O.copie(e.erreur) })); },
  curseurs() { return O.copie(curseurs); },
  diagnostic() { return { prochainDans: prochain ? Math.max(0, prochainA - Date.now()) : null, essai }; }
};
window.Store = Store;
}
