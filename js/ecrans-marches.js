// Marchés publics : veille automatique (fonction serveur « marches »), avis nouveaux signalés sur mes métiers,
// dossier de chaque appel d'offres : pièces du DCE lues dans l'appli, exigences relevées par l'IA et vérifiées une à une.
// L'écran Réponse est retiré pour l'instant (15/12/2026) : M.rediger, M.references et M.document (mémoire technique) restent prêts et testés.
// Remplace l'écran « radar » de ecrans-pilotage.js (chargé avant) et garde ses fenêtres : #boamp, #addmarche, data-opp, data-retmarche.
// window.Copro.marches : fonctions sans affichage (tests-marches.js).
{
const C = window.Copro, S = C.S, esc = C.esc;
const O = window.Outils;
const St = () => window.Store;
const Dc = () => window.Dce;
const M = C.marches = {};
const pl = (n, s, p) => `${n} ${n > 1 ? p || s + 's' : s}`;
const enLigne = () => navigator.onLine !== false;
const prod = () => !C.estDemo() && !!window.Supa;
const pret = () => !!(St() && St().pret);
const lireL = (cle, def) => { if (!pret()) return def; const v = St().local.lire(cle); return v == null ? def : v; };
const ecrireL = (cle, v) => (pret() ? St().local.ecrire(cle, v).catch(() => {}) : Promise.resolve());
const message = e => (typeof e === 'string' ? e : e && (e.detail || e.message)) || 'Erreur inattendue.'; // une commande Rust refuse avec un simple texte
const attendre = ms => new Promise(r => setTimeout(r, ms));

// ---------- Réglages de l'utilisateur (sur ce poste) ----------
// marches_metiers : métiers suivis ; marches_vus : { depuis, ids } ; marches_notifies : ids déjà signalés ; marches_veille : { le }.
M.metiers = () => { const v = lireL('marches_metiers', null); const l = Array.isArray(v) ? v.filter(m => C.METIERS.includes(m)) : []; return l.length ? l : C.METIERS.slice(); };
M.basculerMetier = m => { const l = M.metiers(), n = l.includes(m) ? l.filter(x => x !== m) : [...l, m]; return ecrireL('marches_metiers', n.length ? n : C.METIERS.slice()); };
const SEMAINE = 7 * 86400e3;
M.vus = () => { const v = lireL('marches_vus', null) || {};
  return { depuis: Date.parse(v.depuis) || Date.now() - SEMAINE, ids: new Set(Array.isArray(v.ids) ? v.ids.map(String) : []) }; };
const sauverVus = v => ecrireL('marches_vus', { depuis: new Date(v.depuis).toISOString(), ids: [...v.ids].slice(-400) });
// Nouveau : arrivé depuis ma dernière remise à zéro (une semaine au premier lancement) et pas encore ouvert.
M.estNouveau = m => { const v = M.vus(), l = m._ligne || {}, t = Date.parse(l.created_at) || 0; return t > v.depuis && !v.ids.has(String(m.id)); };
M.marquerVu = id => { const v = M.vus(); if (v.ids.has(String(id))) return Promise.resolve(); v.ids.add(String(id)); return sauverVus(v); };
M.toutVu = () => sauverVus({ depuis: Date.now(), ids: new Set() });
M.suivi = m => M.metiers().includes(m.metier) || (m.metier === 'Autre' && M.metiers().length === C.METIERS.length);
M.nouveaux = () => D.marches.filter(m => M.suivi(m) && M.estNouveau(m));

// ---------- Données d'un appel d'offres ----------
M.marche = id => D.marches.find(m => m.id === String(id)) || null;
const ORDRE = () => (Dc() ? Dc().ORDRE : []);
M.pieces = id => (pret() ? St().lignes('marches_pieces') : []).filter(p => String(p.marche_id) === String(id))
  .sort((a, b) => ORDRE().indexOf(a.type) - ORDRE().indexOf(b.type) || String(a.nom_fichier).localeCompare(String(b.nom_fichier), 'fr'));
M.reponse = id => (pret() ? St().lignes('marches_reponses') : []).find(r => String(r.marche_id) === String(id) && (!r.owner || String(r.owner) === String(S.as))) || null;
const fraiches = new Map(); // analyses reçues du serveur, en attendant la synchronisation (oubliées à la déconnexion)
M.oublier = () => { fraiches.clear(); Object.keys(travail).forEach(k => delete travail[k]); };
if (C.fermer) { const fermer0 = C.fermer; C.fermer = (...a) => { M.oublier(); return fermer0(...a); }; }
M.analyse = id => { const l = pret() ? St().ligne('marches', id) : null, d = l && l.details && typeof l.details === 'object' ? l.details : {};
  const a = d.analyse && typeof d.analyse === 'object' ? d.analyse : null, f = fraiches.get(String(id));
  return f && (!a || Date.parse(f.le) > Date.parse(a.le || 0)) ? f : a; };
M.dceUrl = id => { const l = pret() ? St().ligne('marches', id) : null; return l ? (l.details && l.details.dce_url) || (l.source !== 'boamp' && l.url) || null : null; };
// Consultation saisie à la main : son auteur et l'administrateur la corrigent et la retirent. Avis du BOAMP : retrait par l'administrateur.
const peut = m => !!(C.pilotage && C.pilotage.peutMarche && C.pilotage.peutMarche(m._ligne));
const saisie = m => !!m._ligne && m._ligne.source !== 'boamp';
M.contenu = id => { const r = M.reponse(id), c = r && r.contenu && typeof r.contenu === 'object' ? r.contenu : {};
  return { exigences: {}, references: [], schemas: ['architecture', 'planning'], pieces_ok: [], ...c }; };

// Société : présentation et logos réglés par l'administrateur (jamais dans le code).
M.societe = () => { const s = C.societe ? C.societe() : (C.pilotage && C.pilotage.param ? C.pilotage.param('societe') : null);
  return s && typeof s === 'object' ? s : {}; };
const logos = () => (C.logosHTML ? { tete: C.logosHTML('tete'), bande: C.logosHTML('bande') } : { tete: C.logoHTML ? C.logoHTML() : '', bande: '' });

// Références : comptes où nous avons au moins un contrat, ceux du même métier et du public d'abord.
M.references = m => {
  const met = m ? m.metier : null;
  return D.comptes.map(c => ({ c, k: (c.contrats || []).filter(k => k.prestataire === 'Nous') })).filter(x => x.k.length)
    .map(({ c, k }) => ({ id: c.id, nom: c.nom, ville: c.ville || '', type: c.type || '', prestations: [...new Set(k.map(x => x.type))],
      score: (k.some(x => x.type === met) ? 4 : 0) + (C.public && C.public(c) ? 2 : 0) + Math.min(k.length, 3) }))
    .sort((a, b) => b.score - a.score || a.nom.localeCompare(b.nom, 'fr'));
};

// ---------- Ma réponse (table marches_reponses, une par utilisateur et par appel d'offres) ----------
M.enregistrerReponse = async (id, champs = {}, contenu = null) => {
  const r = M.reponse(id), m = M.marche(id);
  const ligne = { ...champs };
  if (contenu) ligne.contenu = { ...M.contenu(id), ...contenu };
  if (r) return St().enregistrer('marches_reponses', { id: r.id, ...ligne });
  return St().enregistrer('marches_reponses', { id: O.uuid(), marche_id: String(id), statut: 'en_cours', compte_id: m && m.lie ? m.lie : null,
    contenu: M.contenu(id), deleted_at: null, ...ligne });
};
M.repondre = (id, exigence, texte) => { const c = M.contenu(id); return M.enregistrerReponse(id, {}, { exigences: { ...c.exigences, [exigence]: String(texte || '').slice(0, 4000) } }); };
// Coches de l'écran Exigences, retenues par leur texte : une nouvelle analyse renumérote les exigences et les pièces.
const cleT = (...t) => O.norm(t.join(' ')).slice(0, 160);
const clePiece = p => cleT(p.piece, p.detail);
const verifiee = (c, e) => (c.verifiees || []).includes(cleT(e.exigence));
const prete = (c, p, i) => (c.pieces_ok || []).some(x => x === clePiece(p) || x === i); // un numéro : coché avant la 0.2.12
let coches = Promise.resolve(); // l'une après l'autre : deux clics rapprochés ne s'effacent pas
M.cocher = (id, genre, cible, oui) => (coches = coches.catch(() => {}).then(() => {
  const a = M.analyse(id) || {}, c = M.contenu(id);
  if (genre === 'piece') return M.enregistrerReponse(id, {}, { pieces_ok: (a.pieces_a_fournir || []).filter((p, i) => (i === cible ? oui : prete(c, p, i))).map(clePiece) });
  const e = (a.exigences || []).find(x => x.id === cible); if (!e) return null;
  const k = cleT(e.exigence), l = (c.verifiees || []).filter(x => x !== k); if (oui) l.push(k);
  return M.enregistrerReponse(id, {}, { verifiees: l.slice(-400) });
}));
const STATUTS = [['a_etudier', 'À étudier'], ['en_cours', 'Réponse en cours'], ['deposee', 'Offre déposée'], ['gagnee', 'Gagné'], ['perdue', 'Perdu'], ['abandon', 'Abandonné']];
const libStatut = s => (STATUTS.find(x => x[0] === s) || [null, ''])[1];

// ---------- Veille automatique ----------
// Production : la fonction serveur cherche les avis ouverts (au plus toutes les 3 heures pour l'équipe) ; ici, au plus toutes les 30 minutes.
let veilleEnCours = false;
M.veille = async ({ force = false } = {}) => {
  if (!prod() || veilleEnCours || !enLigne()) return null;
  const v = lireL('marches_veille', {}) || {};
  if (!force && Date.now() - (Date.parse(v.le) || 0) < 30 * 60e3) return null;
  veilleEnCours = true;
  try {
    await ecrireL('marches_veille', { le: new Date().toISOString() });
    const r = await window.Supa.appeler('marches', { action: 'veille', force });
    if (r && r.fait && (r.nouveaux || r.maj)) await St().synchroniser();
    return r;
  } finally { veilleEnCours = false; }
};
// Avis nouveaux sur mes métiers : pastille du menu, et une fois chacun un message (notification du système hors démonstration).
M.badge = () => {
  const n = S.logged ? M.nouveaux().length : 0;
  document.querySelectorAll('[data-r="radar"]').forEach(a => {
    let b = a.querySelector('.ao-pastille');
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('b'); b.className = 'ao-pastille'; a.appendChild(b); }
    b.textContent = n > 9 ? '9+' : String(n); b.title = pl(n, "nouvel appel d'offres", "nouveaux appels d'offres");
  });
};
M.signaler = () => {
  if (!S.logged || !pret()) return [];
  const deja = new Set((lireL('marches_notifies', []) || []).map(String)), neufs = M.nouveaux().filter(m => !deja.has(m.id));
  if (!neufs.length || C.estDemo()) return neufs;
  ecrireL('marches_notifies', [...deja, ...neufs.map(m => m.id)].slice(-400));
  const t = neufs.length > 1 ? `${neufs.length} nouveaux appels d'offres sur tes métiers` : `Nouvel appel d'offres : ${neufs[0].acheteur}`;
  const x = neufs.slice(0, 3).map(m => `${m.titre} (J-${m.limite.j})`).join(' · ');
  C.toast(t);
  if (window.Natif && window.Natif.notifier) window.Natif.notifier('Marchés publics', `${t}\n${x}`);
  return neufs;
};
const tic = () => {
  if (!S.logged || !pret()) return;
  M.badge(); M.signaler();
  M.veille().catch(e => console.warn('Veille des marchés', e && e.message));
};
// Démarre à l'ouverture d'une session (C.ouvrir) : rien ne tourne dans la page de tests.
let minuteur = null;
M.demarrerVeille = () => {
  if (minuteur || !St()) return;
  St().on('change', O.antiRebond(() => { M.badge(); M.signaler(); }, 1500));
  minuteur = setInterval(tic, 60e3); setTimeout(tic, 5e3);
};
if (C.ouvrir) { const ouvrir0 = C.ouvrir; C.ouvrir = (...a) => { const r = ouvrir0(...a); M.demarrerVeille(); return r; }; }
// La pastille survit au redessin du menu.
if (C.shell) { const shell0 = C.shell; C.shell = (...a) => { const r = shell0(...a); try { M.badge(); } catch (e) { /* menu absent */ } return r; }; }

// ---------- Pièces du DCE ----------
const travail = {}; // id du marché -> 'dce' | 'import' | 'analyse' | 'redaction'
const occupe = (id, quoi) => { if (quoi) travail[id] = quoi; else delete travail[id]; C.rafraichir(); };
M.travail = id => travail[id] || null;
const FILTRES = [{ nom: 'Pièces du DCE', extensions: ['zip', 'pdf', 'docx', 'docm', 'doc', 'odt', 'rtf', 'xlsx', 'xlsm', 'xlsb', 'xls', 'ods', 'csv', 'pptx', 'ppt', 'odp', 'txt', 'html', 'htm', 'msg', 'eml', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'svg', 'xml', 'dwg', 'dxf'] }];
M.importer = async (id, fichiers) => {
  const D2 = Dc(); let tous = [];
  for (const f of fichiers) tous = tous.concat(await D2.fichiersDe(f.nom, f.octets));
  if (!tous.length) throw Object.assign(new Error('Aucune pièce lisible dans ces fichiers (PDF, Word, Excel, PowerPoint, OpenDocument, courriel, image ou zip).'), { attendue: true });
  return D2.deposer(id, tous, 'import');
};
// Serveur : téléchargement depuis le lien du DCE (avis, ou lien donné). Démonstration : pièces d'exemple.
M.recuperer = async (id, url) => {
  if (!prod()) {
    await attendre(700);
    const n = window.MarchesDemo && window.MarchesDemo.numero(id), f = n ? window.MarchesDemo.fichiers(n) : [];
    if (!f.length) return { manuel: true, raison: "Démonstration : importe des fichiers pour voir la lecture des pièces." };
    const pieces = await Dc().deposer(id, f, 'plateforme');
    return { manuel: false, pieces };
  }
  const r = await window.Supa.appeler('marches', { action: 'dce', marche_id: String(id), ...(url ? { url } : {}) });
  if (r && !r.manuel) await St().synchroniser();
  return r;
};
// Fenêtre de la plateforme (appli de bureau) : l'utilisateur y fait le geste demandé (conditions, captcha, identification)
// et télécharge ; chaque fichier reçu est rangé dans le dossier de l'appel d'offres, l'un après l'autre.
const fenetre = () => { const P = window.Natif && window.Natif.plateforme; return P && P.disponible ? P : null; };
const aLeCahier = id => M.pieces(id).some(p => p.type === 'cctp');
const bilan = (l, un, des) => `${pl(l.length, un, des)}${(l.tropLourds || []).length ? ` ; trop lourd (25 Mo au plus) : ${l.tropLourds.join(', ')}` : ''}`;
const REFUS = { echec: 'téléchargement interrompu, relance-le', refuse: "ce type de fichier n'est pas accepté", trop_lourd: 'plus de 200 Mo, importe seulement les pièces utiles' };
let rangement = Promise.resolve();
M.recevoir = f => (rangement = rangement.then(async () => {
  const P = fenetre(), id = String(f.dossier), dire = t => { C.toast(t); return Promise.resolve(P.titre(t)).catch(() => {}); };
  if (f.etat !== 'recu') return dire(`« ${f.nom} » : ${REFUS[f.etat] || REFUS.echec}`);
  const libre = !M.travail(id);
  try {
    const octets = await P.lire(f.id);
    if (!S.logged || !pret()) return null;
    if (libre) occupe(id, 'import');
    const pieces = await Dc().fichiersDe(f.nom, octets);
    if (!pieces.length) return await dire(`« ${f.nom} » ne contient aucune pièce lisible`);
    const l = await Dc().deposer(id, pieces, 'plateforme');
    if (S.aoManuel && S.aoManuel.id === id && aLeCahier(id)) S.aoManuel = null;
    return await dire(l.length ? `${bilan(l, 'pièce rangée', 'pièces rangées')} dans Co'Pro` : "Ces pièces sont déjà dans Co'Pro");
  } catch (e) { return await dire(message(e)); } finally { if (libre && M.travail(id) === 'import') occupe(id, null); }
}));
if (fenetre()) Promise.resolve(fenetre().surFichier(M.recevoir)).catch(e => console.warn('Fenêtre des plateformes', e));
M.analyser = async id => {
  if (!prod()) {
    await attendre(1200);
    const n = window.MarchesDemo && window.MarchesDemo.numero(id), l = St().ligne('marches', id), a = n ? window.MarchesDemo.analyse(n, l) : null;
    if (!a) throw Object.assign(new Error('Démonstration : analyse disponible pour les appels d\'offres d\'exemple seulement.'), { attendue: true });
    await St().enregistrer('marches', { id: String(id), details: { ...(l.details || {}), analyse: a } });
    return a;
  }
  // Les pièces ajoutées ou retirées à l'instant partent d'abord (20 s au plus : le serveur retrouve aussi les fichiers déjà déposés).
  await Promise.race([Promise.resolve(St().synchroniser()).catch(() => null), attendre(20e3)]);
  const r = await window.Supa.appeler('marches', { action: 'analyse', marche_id: String(id) });
  fraiches.set(String(id), r.analyse);
  try { await St().synchroniser(); } catch (e) { /* la synchronisation régulière reprendra */ }
  return r.analyse;
};
// Rédaction : par paquets de 12 exigences ; un texte déjà écrit n'est jamais remplacé.
M.rediger = async (id, avancer = () => {}) => {
  const a = M.analyse(id); if (!a || !(a.exigences || []).length) throw Object.assign(new Error("Analyse le DCE d'abord : la rédaction part des exigences relevées."), { attendue: true });
  const c = M.contenu(id), aFaire = a.exigences.filter(e => !String(c.exigences[e.id] || '').trim());
  if (!aFaire.length && String(c.comprehension || '').trim() && String(c.methodologie || '').trim()) return 0;
  const s = M.societe(), societe = { nom: s.nom || '', presentation: s.presentation || s.texte || '', atouts: s.atouts || '' };
  const ex = {}; let comprehension = c.comprehension, methodologie = c.methodologie, planning = c.planning;
  const paquets = []; for (let i = 0; i < Math.max(aFaire.length, 1); i += 12) paquets.push(aFaire.slice(i, i + 12));
  for (let i = 0; i < paquets.length; i++) {
    avancer(i, paquets.length);
    const p = paquets[i].length ? paquets[i] : a.exigences.slice(0, 1);
    const r = prod() ? await window.Supa.appeler('marches', { action: 'rediger', marche_id: String(id), exigences: p.map(e => ({ id: e.id, theme: e.theme, exigence: e.exigence })), societe })
      : (await attendre(900), window.MarchesDemo.rediger(a, p));
    (r.reponses || []).forEach(x => { if (paquets[i].some(e => e.id === x.id)) ex[x.id] = x.reponse; });
    if (!String(comprehension || '').trim() && r.comprehension) comprehension = r.comprehension;
    if (!String(methodologie || '').trim() && r.methodologie) methodologie = r.methodologie;
    if (!(planning && planning.length) && r.planning && r.planning.length) planning = r.planning;
  }
  const frais = M.contenu(id); // l'utilisateur a pu écrire pendant la rédaction
  Object.keys(ex).forEach(k => { if (String(frais.exigences[k] || '').trim()) delete ex[k]; });
  await M.enregistrerReponse(id, {}, { exigences: { ...frais.exigences, ...ex }, comprehension: comprehension || '', methodologie: methodologie || '', planning: planning || [] });
  return Object.keys(ex).length;
};
M.document = id => {
  const m = M.marche(id); if (!m) return '';
  const c = M.contenu(id), refs = M.references(m), choisies = c.references.map(r => refs.find(x => x.id === String(r))).filter(Boolean);
  const a = M.analyse(id), pieces_ok = ((a && a.pieces_a_fournir) || []).map((p, i) => (prete(c, p, i) ? i : -1)).filter(i => i >= 0);
  return window.MarchesDoc.document({ marche: m, analyse: a, reponse: { ...c, pieces_ok }, references: choisies, societe: M.societe(), logos: logos() });
};

// ---------- Lecture d'une pièce (fenêtre commune : lecteur.js) ----------
M.lire = async (pieceId, page) => {
  const p = St().ligne('marches_pieces', pieceId); if (!p) return;
  const T = Dc().TYPES[p.type] || Dc().TYPES.autre;
  await window.Lecteur.ouvrir({ nom: p.nom_fichier, page, sous: `${T[1]}${p.taille_octets ? `, ${Dc().taille(p.taille_octets)}` : ''}`, lire: () => Dc().lire(p) });
};
const enregistrerPiece = async pieceId => {
  const p = St().ligne('marches_pieces', pieceId); if (!p) return;
  const o = await Dc().lire(p), ext = ((/\.([a-z0-9]{2,7})$/i.exec(p.nom_fichier) || [])[1] || 'pdf').toLowerCase();
  const ch = await window.Natif.enregistrerFichier(p.nom_fichier, o, [{ nom: 'Document', extensions: [ext] }]);
  if (ch) C.toast('Pièce enregistrée');
};

// ---------- Affichage : liste des appels d'offres ----------
const heure = l => { const d = l && l.date_limite ? new Date(l.date_limite) : null; return d && !isNaN(d) ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''; };
const jourLimite = l => { const d = l && l.date_limite ? new Date(l.date_limite) : null; return d && !isNaN(d) ? d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) : ''; };
const affaireDe = id => D.opps.find(o => o._ligne && o._ligne.marche_id != null && String(o._ligne.marche_id) === String(id));
const FILTRES_LISTE = [['tous', 'Tous'], ['nouveaux', 'Nouveaux'], ['comptes', 'Mes comptes'], ['reponses', 'Mes réponses']];
const filtrer = (liste, f) => liste.filter(m => (f === 'nouveaux' ? M.estNouveau(m) : f === 'comptes' ? !!m.lie : f === 'reponses' ? !!M.reponse(m.id) : true));
const etiquettes = m => {
  const n = M.pieces(m.id).length, a = M.analyse(m.id), r = M.reponse(m.id), aff = affaireDe(m.id);
  return [M.estNouveau(m) ? '<span class="pill teal">Nouveau</span>' : '', `<span class="met ${C.mc(m.metier)}">${esc(m.metier)}</span>`,
    m.lie ? `<a class="lie" href="#" data-compte="${esc(m.lie)}">${C.icon('portefeuille')}${esc((C.compte(m.lie) || {}).nom || 'Compte')}</a>` : '',
    n ? `<span class="pill">${C.icon('doc')}DCE, ${pl(n, 'pièce')}</span>` : '', a ? `<span class="pill ok">${C.icon('check')}Analysé</span>` : '',
    r ? `<span class="pill ${r.statut === 'gagnee' ? 'ok' : r.statut === 'perdue' || r.statut === 'abandon' ? '' : 'amb'}">${esc(libStatut(r.statut))}</span>` : '',
    aff ? `<span class="pill">${C.icon('check')}Affaire</span>` : ''].filter(Boolean).join('');
};
const ligneAo = m => { const l = m._ligne || {};
  return `<article class="ao2${M.estNouveau(m) ? ' neuf' : ''}" data-marche="${esc(m.id)}" tabindex="0" aria-label="${esc(m.titre)}">
  <span class="borne ${m.limite.j <= 15 ? 'r' : ''}" style="--borne:var(--${C.mc(m.metier)})"><b>J-${m.limite.j}</b></span>
  <div class="t"><b>${esc(m.titre)}</b><small>${esc(m.acheteur)} · ${esc(m.type)} · ${esc(m.estim)}</small>
    <small class="ao-lim">${C.icon('cal')}Réponse avant le ${esc(jourLimite(l))}${heure(l) ? ` à ${esc(heure(l))}` : ''}</small>
    <span class="ao-tags">${etiquettes(m)}</span></div>
  <span class="ao-acts"><button class="btn sm pri" data-ouvrir="${esc(m.id)}">${C.icon('fleche')}Ouvrir</button>${affaireDe(m.id) ? '' : `<button class="btn sm" data-opp="${esc(m.id)}">${C.icon('ajout')}Affaire</button>`}${peut(m) ? `<button class="btn sm ghost" data-retmarche="${esc(m.id)}" title="Retirer cet appel d'offres de la liste de l'équipe">Retirer</button>` : ''}</span></article>`; };
// Frise des échéances : une barre par appel d'offres, d'aujourd'hui à sa date limite.
const drawEcheances = liste => (W, H) => {
  const l = liste.slice(0, 10); if (!l.length) return '';
  const g = Math.min(230, Math.max(120, W * 0.34)), d = 44, max = Math.max(28, ...l.map(m => m.limite.j)) + 2, X = j => g + (W - g - d) * j / max, h = (H - 26) / l.length;
  // Graduations : une par semaine, ou toutes les deux à trois semaines quand la place manque (téléphone).
  const etroit = W < 520, pasPx = (W - g - d) * 7 / max, pas = 7 * Math.max(1, Math.ceil((etroit ? 40 : 52) / pasPx)), car = Math.max(8, Math.floor((g - 14) / 6.6));
  let o = '';
  for (let j = 0; j <= max; j += pas) { const x = X(j), dt = new Date(); dt.setDate(dt.getDate() + j);
    o += `<line class="grid" x1="${x}" x2="${x}" y1="18" y2="${H}"/><text x="${x}" y="11" text-anchor="middle" font-size="11" fill="var(--mute)">${j ? esc(dt.toLocaleDateString('fr-FR', etroit ? { day: 'numeric', month: 'numeric' } : { day: 'numeric', month: 'short' })) : "auj."}</text>`; }
  o += `<rect x="${X(0)}" y="18" width="${X(15) - X(0)}" height="${H - 18}" fill="var(--bad-soft)" opacity=".55"/>`;
  l.forEach((m, i) => { const y = 22 + i * h, bh = Math.min(16, h - 6), cy = y + h / 2 - 2;
    const nom = m.acheteur.length > car ? m.acheteur.slice(0, car - 1).trimEnd() + '…' : m.acheteur;
    o += `<text x="${g - 10}" y="${cy}" text-anchor="end" dominant-baseline="middle" font-size="12.5" fill="var(--ink)">${esc(nom)}</text>
      <g class="${C.mc(m.metier)}"><rect x="${X(0)}" y="${cy - bh / 2}" width="${Math.max(3, X(m.limite.j) - X(0))}" height="${bh}" rx="4" style="fill:var(--mc)" opacity=".85"/></g>
      <text x="${X(m.limite.j) + 6}" y="${cy}" dominant-baseline="middle" font-size="12" font-weight="700" fill="${m.limite.j <= 15 ? 'var(--bad)' : 'var(--ink2)'}">J-${m.limite.j}</text>`; });
  return o + `<line class="today" x1="${X(0)}" x2="${X(0)}" y1="16" y2="${H}"/>`;
};
const calendrier = () => { const ev = [[0, 8, 'Arbitrages budgétaires', 'Les mairies arbitrent leurs dépenses : ton projet doit être chiffré.'], [1, 15, "Débat d'orientation budgétaire", 'Communes de 3 500 habitants et plus.'], [3, 15, 'Vote du budget', 'Date limite. Après, un projet non inscrit attend souvent un an.'], [8, 15, 'Préparation du budget suivant', 'Les services remontent leurs besoins.']];
  const pos = (m, j) => (m + (j - 1) / 30) / 12 * 100, auj = new Date(), pa = pos(auj.getMonth(), auj.getDate());
  return `<div class="cal"><div class="cal-m">${['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'].map(m => `<span>${m}</span>`).join('')}</div>
    <div class="cal-r">${ev.map(([m, j, l, x], i) => `<span class="ev ${i % 2 ? 'b' : ''}" style="left:${pos(m, j)}%" tabindex="0" data-tip="${l}\n${x}"><i></i><b>${l}</b></span>`).join('')}<span class="nowc" style="left:${pa}%" data-tip="Aujourd'hui, ${auj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}" tabindex="0"></span></div></div>`; };
const veilleTexte = () => {
  const s = C.pilotage && C.pilotage.suiviMarches ? C.pilotage.suiviMarches() : {}, d = s.derniere ? new Date(s.derniere) : null;
  if (C.estDemo()) return 'Veille automatique toutes les 3 heures';
  if (!d) return 'Veille automatique des avis publiés';
  return `Veille automatique${s.departements && s.departements.length ? ` (${esc(s.departements.join(', '))})` : ''}, dernière recherche le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};

C.screens.radar = { render() {
  const f = S.aoFiltre || 'tous', mets = M.metiers(), suivis = D.marches.filter(M.suivi), liste = filtrer(suivis, f);
  const neufs = suivis.filter(M.estNouveau).length, urg = suivis.filter(m => m.limite.j <= 15).length;
  const tousC = C.mesComptes();
  const renouv = tousC.flatMap(c => (c.contrats || []).filter(k => k.fin).map(k => ({ c, k, d: C.rel(k.fin) }))).sort((a, b) => a.d - b.d)
    .filter(x => x.c.type !== 'Entreprise' && C.mois(x.d) > 0 && C.mois(x.d) <= 18);
  const aucun = !D.marches.length ? (C.isAdmin() ? `<p class="empty">Aucun appel d'offres ouvert. La veille cherche toute seule dans tes départements ; une consultation repérée ailleurs se crée à la main.</p>`
    : `<p class="empty">Aucun appel d'offres ouvert pour le moment : la veille de l'équipe les ajoute ici dès leur publication. Une consultation repérée ailleurs se crée à la main.</p>`)
    : `<p class="empty">Rien ${f === 'nouveaux' ? 'de nouveau' : 'ici'} pour ${mets.length === C.METIERS.length ? 'le moment' : 'les métiers choisis'}.</p>`;
  return `<div class="head"><div><h1>${pl(suivis.length, "appel d'offres ouvert", "appels d'offres ouverts")}</h1>
    <p>${neufs ? `<b class="ao-neufs">${pl(neufs, 'nouveau', 'nouveaux')}</b> depuis ta dernière visite, ` : ''}${pl(urg, 'réponse', 'réponses')} à rendre sous 15 jours</p></div>
    <div class="acts">${prod() ? `<button class="btn" id="aoveille">${C.icon('refresh')}Chercher maintenant</button>` : ''}${C.isAdmin() ? `<button class="btn" id="boamp">${C.icon('globe')}Départements</button>` : ''}<button class="btn pri" id="addmarche">${C.icon('ajout')}Créer une consultation</button></div></div>
  <div class="grid g2">
  ${suivis.length ? `<section class="card wide"><div class="bandh"><h2>Échéances</h2><span class="sub">zone rouge : moins de 15 jours</span></div>
    <div class="legend">${C.METIERS.filter(m => mets.includes(m)).map(m => `<span><i class="${C.mc(m)}"></i>${m}</span>`).join('')}</div>
    <div class="fig" id="fig-ao" style="height:${30 + Math.min(10, suivis.length) * 30}px"><svg role="img" aria-label="Temps restant avant la date limite de chaque appel d'offres"></svg></div></section>` : ''}
  <section class="card wide"><div class="bandh"><h2>Appels d'offres</h2><span class="sub">${veilleTexte()}</span></div>
    <div class="ao-filtres"><div class="seg" role="radiogroup" aria-label="Filtre">${FILTRES_LISTE.map(([k, l]) => `<button role="radio" aria-checked="${f === k}" data-aof="${k}">${l}${k === 'nouveaux' && neufs ? ` <span class="ao-n">${neufs}</span>` : ''}</button>`).join('')}</div>
      <div class="chips" aria-label="Métiers suivis">${C.METIERS.map(m => `<button class="chip" aria-pressed="${mets.includes(m)}" data-aom="${esc(m)}"><span class="met ${C.mc(m)}">${m}</span></button>`).join('')}</div>
      ${neufs ? '<button class="btn sm ghost" id="aotoutvu">Tout marquer comme vu</button>' : ''}</div>
    ${liste.map(ligneAo).join('') || aucun}</section>
  <section class="card wide"><div class="bandh"><h2>Calendrier budgétaire des collectivités</h2><span class="sub">budget ${new Date().getFullYear() + (new Date().getMonth() > 3 ? 1 : 0)}</span></div>${calendrier()}</section>
  <section class="card wide"><div class="bandh"><h2>Renouvellements à préparer</h2><span class="sub" tabindex="0" data-tip="Avant un marché, l'acheteur peut consulter des fournisseurs pour préparer son besoin (sourcing) : c'est le moment d'être connu.">sourcing possible ${C.icon('info')}</span></div>
    ${renouv.map(x => `<div class="row"><span class="met ${C.mc(x.k.type)}">${esc(x.k.type)}</span><div class="t"><a href="#" data-compte="${esc(x.c.id)}"><b>${esc(x.c.nom)}</b></a><br><small>Fin le ${C.fdate(x.d)}</small>${x.k.source ? `<span class="src">${C.icon('globe')}${esc(x.k.source)}</span>` : ''}</div>${C.pillMois(x.d)}</div>`).join('') || '<p class="empty">Aucun contrat public ne finit dans les 18 mois.</p>'}</section></div>`;
}, after() {
  const liste = D.marches.filter(M.suivi);
  if (document.getElementById('fig-ao')) C.fig('fig-ao', drawEcheances(liste));
  M.badge();
} };

// ---------- Affichage : dossier d'un appel d'offres ----------
const ONGLETS = [['pieces', 'Pièces'], ['exigences', 'Exigences']];
const LIB_METIER = { copieurs: 'Copieurs', telephonie: 'Téléphonie', internet: 'Internet', informatique: 'Informatique' };
const metierLot = c => (LIB_METIER[c] ? `<span class="met ${C.mc(LIB_METIER[c])}">${LIB_METIER[c]}</span>` : esc(c === 'autre' ? 'Autre' : c || ''));
const NIVEAUX = { souhaitee: ['Souhaitée', 'amb'], information: ['Information', ''] }; // sans mention : obligatoire
const fdateIso = s => { const d = s ? new Date(s + (s.length === 10 ? 'T12:00:00' : '')) : null; return d && !isNaN(d) ? d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long' }) : ''; };

const ongletPieces = m => {
  const ps = M.pieces(m.id), t = M.travail(m.id), url = m.url && /^https:\/\//i.test(m.url) ? m.url : null, peut = p => C.isAdmin() || String(p.created_by) === String(S.as);
  const dce = M.dceUrl(m.id);
  return `<section class="card wide"><div class="bandh"><h2>Pièces du DCE</h2><span class="bandh-acts">
    <button class="btn sm pri" id="aodce" ${t ? 'disabled' : ''}>${C.icon('refresh')}${t === 'dce' ? 'Récupération…' : 'Récupérer le DCE'}</button>
    <button class="btn sm" id="aoimport" ${t ? 'disabled' : ''}>${C.icon('upload')}${t === 'import' ? 'Import…' : 'Importer des fichiers'}</button>
    ${url ? `<a class="btn sm ghost" href="${esc(url)}" target="_blank" rel="noopener">${C.icon('globe')}${saisie(m) ? 'Voir la consultation' : "Voir l'avis"}</a>` : ''}</span></div>
    ${S.aoManuel && S.aoManuel.id === m.id ? `<div class="alerte warn mb">${C.icon('alerte')}<div><b>${S.aoManuel.partiel ? 'Il manque le cahier des charges.' : 'À toi de lancer le téléchargement.'}</b><p>${esc(S.aoManuel.raison || '')}</p>
      ${!S.aoManuel.page ? '' : fenetre() ? `<p>La plateforme s'ouvre dans une fenêtre Co'Pro : télécharge le dossier, il se range ici tout seul.</p><p><button class="btn sm pri" id="aofenetre">${C.icon('globe')}Ouvrir la plateforme</button></p>`
        : `<p><a href="${esc(S.aoManuel.page)}" target="_blank" rel="noopener">${C.icon('globe')}Ouvrir la page de la plateforme</a>, télécharge le DCE (souvent un zip) puis importe-le ici.</p>`}
      <form id="aourl_f" class="ao-url"><input type="url" id="aourl" maxlength="500" placeholder="Lien direct du DCE (https://…), si tu l'as" aria-label="Lien direct du DCE"><button class="btn sm" type="submit">Essayer ce lien</button></form></div></div>` : ''}
    <div class="ao-depot" id="aodepot" tabindex="0" role="button" aria-label="Déposer ou choisir les pièces du DCE">${C.icon('upload')}<span><b>Dépose ici le zip du DCE ou ses pièces</b><small>PDF, Word, Excel, PowerPoint, courriels, images ; le zip est ouvert et chaque pièce reconnue (RC, CCTP, CCAP…)</small></span></div>
    ${ps.length ? `<div class="ao-pieces">${ps.map(p => { const T = Dc().TYPES[p.type] || Dc().TYPES.autre;
      return `<div class="ao-piece"><span class="ao-sigle t-${esc(p.type)}">${esc(T[0])}</span><div class="t"><button class="lienb" data-lire="${esc(p.id)}"><b>${esc(p.nom_fichier)}</b></button><small>${esc(T[1])}${p.taille_octets ? ` · ${esc(Dc().taille(p.taille_octets))}` : ''}${p.source === 'plateforme' ? ' · récupérée sur la plateforme' : ''}</small></div>
        <span class="ao-acts"><button class="btn sm" data-lire="${esc(p.id)}">${C.icon('eye')}Lire</button><button class="btn sm ghost ico" data-aodl="${esc(p.id)}" title="Enregistrer sur ce poste" aria-label="Enregistrer ${esc(p.nom_fichier)}">${C.icon('import')}</button>${peut(p) ? `<button class="btn sm ghost ico" data-aopret="${esc(p.id)}" title="Retirer la pièce" aria-label="Retirer ${esc(p.nom_fichier)}">${C.icon('trash')}</button>` : ''}</span></div>`; }).join('')}</div>`
      : '<p class="empty">Aucune pièce pour le moment. « Récupérer le DCE » le télécharge quand il est en accès libre, sinon ouvre la plateforme à la bonne page.</p>'}
    <p class="foot-note">${C.icon('info')}Les pièces sont rangées dans l'espace privé de l'équipe : chacun les retrouve ici sans les retélécharger.${dce ? ' Lien du DCE connu.' : ''} Beaucoup de plateformes exigent un geste de ta part (conditions à accepter, captcha, inscription) : ${fenetre() ? "Co'Pro les ouvre dans une fenêtre et range ce que tu y télécharges." : 'télécharge alors le dossier sur leur site, puis importe-le ici.'}</p></section>`;
};

// Exigences : à gauche l'essentiel, la liste à vérifier et les questions, à droite ce qui se prépare
// (points à surveiller, pièces à fournir, dates, notation, lots). Écran étroit : une partie à la fois (data-v : e essentiel, x exigences, f à fournir).
const CONFIANCE = { haute: ['Lecture fiable', 'ok'], moyenne: ['Lecture à confirmer', 'amb'], faible: ['Lecture peu sûre', 'red'] };
const vueAx = id => (S.ax && S.ax.id === String(id) ? S.ax : (S.ax = { id: String(id), q: '', f: 'toutes', lot: '', vue: 'e' }));
const numLot = l => String(l.numero || '').replace(/^lot\s*(n°)?\s*/i, '').trim().toUpperCase();
// Lots visés par une exigence (« 2 », « 1 et 3 », « 1 à 4 ») ; aucun lot reconnu : elle vaut pour tous.
const lotsDe = (e, nums) => { const t = String(e.lot || '').toUpperCase(), s = /(\d+)\s*(?:À|-)\s*(\d+)/.exec(t), mots = t.split(/[^A-Z0-9]+/);
  return nums.filter(n => n && (mots.includes(n) || (s && +n >= +s[1] && +n <= +s[2]))); };
// Pièce du dossier citée par une source (« CCTP art. 4.2 », « RC p. 3 ») ; plusieurs possibles : celle du lot, sinon aucune.
const pieceCitee = (m, source, lot) => {
  const t = Dc().typeDePiece(source), l = t === 'autre' ? [] : M.pieces(m.id).filter(p => p.type === t); if (l.length < 2) return l[0] || null;
  const n = (/lot\s*(?:n°)?\s*(\d+)/i.exec(source) || /^\s*(\d+)\s*$/.exec(lot || '') || [])[1], k = n ? l.filter(p => new RegExp(`lot[\\s_n°-]*0*${n}(?!\\d)`, 'i').test(p.nom_fichier)) : [];
  return k.length === 1 ? k[0] : null;
};
const sourceHtml = (m, source, lot) => {
  if (!source) return '';
  const p = pieceCitee(m, source, lot), page = (/\bp(?:ages?|\.)?\s*(\d{1,3})\b/i.exec(source) || [])[1];
  return p ? `<button type="button" class="ax-src" data-lire="${esc(p.id)}"${page ? ` data-page="${page}"` : ''} title="Ouvrir ${esc(p.nom_fichier)}">${C.icon('doc')}${esc(source)}</button>` : `<span>${esc(source)}</span>`;
};
const exVisibles = (m, a, c) => {
  const x = vueAx(m.id), nums = (a.lots || []).map(numLot), mots = O.norm(x.q).split(' ').filter(Boolean);
  return (a.exigences || []).filter(e => { const l = x.lot ? lotsDe(e, nums) : [];
    return (!l.length || l.includes(x.lot)) && (x.f !== 'obligatoires' || !NIVEAUX[e.niveau]) && (x.f !== 'verifier' || !verifiee(c, e))
      && (!mots.length || (t => mots.every(w => t.includes(w)))(O.norm(`${e.theme || ''} ${e.exigence} ${e.source || ''}`))); });
};
const listeEx = m => {
  const a = M.analyse(m.id) || {}, c = M.contenu(m.id), x = vueAx(m.id), l = exVisibles(m, a, c), plusieurs = (a.lots || []).length > 1, themes = new Map();
  if (!l.length) return `<p class="empty">${x.f === 'verifier' && !x.q && !x.lot ? 'Tout est vérifié.' : 'Aucune exigence ne correspond.'}</p>`;
  l.forEach(e => { const t = e.theme || 'Autres'; if (themes.has(t)) themes.get(t).push(e); else themes.set(t, [e]); });
  return [...themes].map(([t, es]) => `<section class="ax-g"><h3>${esc(t)}</h3><div>${es.map(e => { const ok = verifiee(c, e), N = NIVEAUX[e.niveau];
    const plus = [sourceHtml(m, e.source, e.lot), plusieurs && e.lot ? `<span>${/^lot/i.test(e.lot) ? '' : 'Lot '}${esc(e.lot)}</span>` : '', N ? `<span class="pill ${N[1]}">${N[0]}</span>` : ''].join('');
    return `<div class="ax-e${ok ? ' ok' : ''}"><label class="check"><input type="checkbox" data-axok="${esc(e.id)}" ${ok ? 'checked' : ''}><span>${esc(e.exigence)}</span></label>${plus ? `<div class="ax-m">${plus}</div>` : ''}</div>`; }).join('')}</div></section>`).join('');
};
const compteEx = m => { const a = M.analyse(m.id) || {}, c = M.contenu(m.id), ex = a.exigences || [], ps = a.pieces_a_fournir || [];
  return { v: ex.filter(e => verifiee(c, e)).length, n: ex.length, p: ps.filter((p, i) => prete(c, p, i)).length, np: ps.length }; };
// Après une coche, une recherche ou un filtre : seuls les compteurs et la liste changent (le champ garde la main).
const majCompteurs = m => { const k = compteEx(m);
  [['v', `${k.v} / ${k.n}`], ['p', `${k.p} / ${k.np}`]].forEach(([q, t]) => document.querySelectorAll(`[data-axn="${q}"]`).forEach(el => { el.textContent = t; }));
  const b = document.getElementById('axbarre'); if (b) b.style.width = `${k.n ? k.v / k.n * 100 : 0}%`; };
const majListe = m => { const l = document.getElementById('axl'), x = vueAx(m.id); if (l) l.innerHTML = listeEx(m);
  document.querySelectorAll('[data-axf]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.axf === x.f))); };
// Le DCE et l'avis ne donnent pas la même date limite : à signaler, une offre en retard est rejetée.
const ecartDate = (m, a) => {
  const l = m._ligne || {}, d = l.date_limite ? new Date(l.date_limite) : null, h = /^\d{1,2}:\d{2}$/.test(a.heure_limite || '') ? a.heure_limite.padStart(5, '0') : '';
  if (!a.date_limite || !d || isNaN(d) || (O.jourISO(d) === String(a.date_limite).slice(0, 10) && (!h || h === heure(l)))) return '';
  return `<div class="alerte warn mt">${C.icon('alerte')}<div><b>Date limite à vérifier</b><p>Le DCE indique le ${esc(fdateIso(a.date_limite))}${h ? ` à ${esc(h)}` : ''}, l'appel d'offres le ${esc(jourLimite(l))} à ${esc(heure(l))}.</p></div></div>`;
};

const ongletExigences = m => {
  const a = M.analyse(m.id), t = M.travail(m.id), ps = M.pieces(m.id), c = M.contenu(m.id);
  if (!a) return `<section class="card mt"><div class="bandh"><h2>Exigences du DCE</h2></div>
    <p>L'IA lit le règlement de consultation, le CCTP et le CCAP et relève : les lots, les dates, les critères de jugement et leur poids, les pièces à fournir et chaque exigence technique, avec sa source.</p>
    <div class="acts mt"><button class="btn pri" id="aoanalyse" ${!ps.length || t ? 'disabled' : ''}>${C.icon('assistant')}${t === 'analyse' ? 'Analyse en cours… (1 à 2 minutes)' : 'Analyser le DCE'}</button>${ps.length ? '' : '<button class="btn" data-aotab="pieces">Ajouter d\'abord les pièces</button>'}</div>
    <p class="foot-note">${C.icon('info')}Compte sur ton budget d'assistant ; l'analyse est ensuite partagée avec toute l'équipe.</p></section>`;
  const x = vueAx(m.id), k = compteEx(m), ex = a.exigences || [], fournir = a.pieces_a_fournir || [], lots = a.lots || [], nums = lots.map(numLot), conf = CONFIANCE[a.confiance] || CONFIANCE.moyenne, lues = a.pieces || [];
  const filtreLot = lots.length > 1 && ex.some(e => lotsDe(e, nums).length), nuance = ex.some(e => NIVEAUX[e.niveau]), vis = a.visite || {};
  const visite = vis.obligatoire === 'oui' ? `<span class="pill red">Obligatoire</span>${vis.detail ? ` ${esc(vis.detail)}` : ''}` : esc(vis.detail || '');
  // Titre, acheteur, procédure, montant et date limite sont déjà en tête de page : ici, seulement ce qui s'y ajoute.
  const faits = [['Durée', esc(a.duree || '')], ['Montant estimé', /non communiqu/i.test(m.estim) ? esc(a.montant_estime || '') : ''], ['Procédure', /non précis/i.test(m.type) ? esc(a.procedure || '') : ''], ['Sites', esc(a.sites || '')], ['Variantes', esc(a.variantes || '')], ['Visite', visite]].filter(f => f[1]);
  const bloc = (v, titre, droite, corps, classe = '') => `<section class="card${classe}" data-v="${v}"><div class="bandh"><h2>${titre}</h2>${droite}</div>${corps}</section>`;
  const VUES = [['e', 'Essentiel', ''], ['x', 'Exigences', `<span class="ao-n">${ex.length}</span>`], ...(fournir.length ? [['f', 'À fournir', `<span class="ao-n" data-axn="p">${k.p} / ${k.np}</span>`]] : [])];
  return `<div class="ax-c mt"><div class="ax" data-vue="${x.vue}">
  <div class="seg ax-nav" role="radiogroup" aria-label="Partie affichée">${VUES.map(([v, l, n]) => `<button role="radio" aria-checked="${x.vue === v}" data-axvue="${v}">${l}${n ? ` ${n}` : ''}</button>`).join('')}</div>
  <div class="ax-main">
    ${bloc('e', "L'essentiel", `<span class="bandh-acts"><span class="pill ${conf[1]}">${conf[0]}</span><button class="btn sm ghost" id="aoanalyse" title="Relire les pièces du dossier" ${t ? 'disabled' : ''}>${C.icon('refresh')}${t === 'analyse' ? 'Analyse…' : 'Relancer'}</button></span>`,
      `${a.resume ? `<p class="ao-resume">${esc(a.resume)}</p>` : ''}${faits.length ? `<dl class="ax-faits">${faits.map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}${ecartDate(m, a)}
      ${(a.non_lues || []).length ? `<div class="alerte warn mt">${C.icon('alerte')}<div><b>Pièces non lues</b><p>${a.non_lues.map(p => `${esc(p.nom)} (${esc(p.raison)})`).join(' ; ')}</p></div></div>` : ''}
      ${lues.length ? `<p class="foot-note" tabindex="0" data-tip="${esc(lues.join('\n'))}">${C.icon('info')}Lu dans ${pl(lues.length, 'pièce')}${a.le ? ` le ${esc(new Date(a.le).toLocaleDateString('fr-FR'))}` : ''}. Vérifie dans les pièces avant de déposer.</p>` : ''}`)}
    <section class="card ax-x" data-v="x"><div class="bandh"><h2>Exigences</h2><span class="sub"><b data-axn="v">${k.v} / ${k.n}</b> vérifiées</span></div>
      <div class="ao-barre ax-barre"><i id="axbarre" style="width:${k.n ? k.v / k.n * 100 : 0}%"></i></div>
      <div class="ax-outils"><label class="pipe-q"><span class="sr">Chercher une exigence</span>${C.icon('search')}<input type="search" id="axq" placeholder="Délai, maintenance, art. 3…" value="${esc(x.q)}" autocomplete="off"></label>
        ${filtreLot ? `<select id="axlot" aria-label="Lot"><option value="">Tous les lots</option>${lots.map(l => `<option value="${esc(numLot(l))}" ${x.lot === numLot(l) ? 'selected' : ''}>Lot ${esc(numLot(l))}, ${esc(l.intitule)}</option>`).join('')}</select>` : ''}
        <div class="seg" role="radiogroup" aria-label="Exigences affichées">${[['toutes', 'Toutes'], ...(nuance ? [['obligatoires', 'Obligatoires']] : []), ['verifier', 'À vérifier']].map(([f, l]) => `<button role="radio" aria-checked="${x.f === f}" data-axf="${f}">${l}</button>`).join('')}</div></div>
      <div id="axl">${listeEx(m)}</div></section>
    ${(a.questions_acheteur || []).length ? bloc('e', "Questions à l'acheteur", `<button class="btn sm ghost" id="axcopier">${C.icon('copy')}Copier</button>`, `<ul class="ao-ul">${a.questions_acheteur.map(q => `<li>${esc(q)}</li>`).join('')}</ul>`, ' ax-fin') : ''}
  </div>
  <div class="ax-cote">
    ${(a.points_attention || []).length ? bloc('e', 'À surveiller', '', `<ul class="ax-pts">${a.points_attention.map(p => `<li>${C.icon('alerte')}<span>${esc(p)}</span></li>`).join('')}</ul>`) : ''}
    ${fournir.length ? bloc('f', 'À fournir', `<span class="sub"><b data-axn="p">${k.p} / ${k.np}</b> prêtes</span>`, fournir.map((p, i) => `<label class="check ao-check"><input type="checkbox" data-aopiece="${i}" ${prete(c, p, i) ? 'checked' : ''}><span>${esc(p.piece)}${p.detail ? `<small>${esc(p.detail)}</small>` : ''}</span></label>`).join('')) : ''}
    ${(a.dates || []).length ? bloc('e', 'Dates', '', `<ul class="ax-dates">${a.dates.slice().sort((p, q) => String(p.date || '9').localeCompare(String(q.date || '9'))).map(d => `<li><b>${esc(fdateIso(d.date)) || 'Date à préciser'}${d.heure ? ` à ${esc(d.heure)}` : ''}</b><span>${esc(d.libelle)}</span><div class="ax-m">${sourceHtml(m, d.source)}</div></li>`).join('')}</ul>`) : ''}
    ${(a.criteres || []).length ? bloc('e', 'Notation', '', a.criteres.map(q => `<div class="ao-crit"><div class="ao-crit-l"><b>${esc(q.libelle)}</b><span>${q.poids != null ? `${esc(q.poids)} %` : ''}</span></div>${q.poids != null ? `<div class="ao-barre"><i style="width:${Math.max(2, Math.min(100, +q.poids || 0))}%"></i></div>` : ''}${(q.sous_criteres || []).length ? `<small>${q.sous_criteres.map(esc).join('<br>')}</small>` : ''}</div>`).join('')) : ''}
    ${lots.length ? bloc('e', lots.length > 1 ? `${lots.length} lots` : 'Lot unique', '', `<ul class="ax-lots">${lots.map(l => `<li>${lots.length > 1 ? `<span class="ax-num">${esc(numLot(l))}</span>` : ''}<div><b>${esc(l.intitule)}</b>${l.description ? `<small>${esc(l.description)}</small>` : ''}<small>${[metierLot(l.metier), esc(l.quantites || '')].filter(Boolean).join(' · ')}</small></div></li>`).join('')}</ul>`) : ''}
  </div></div></div>`;
};
// Où en est la réponse, et l'affaire du pipeline : à côté des onglets.
const suiviAo = m => { const r = M.reponse(m.id);
  return `<div class="ao-suivi"><label><span>Suivi</span><select id="aostatut">${STATUTS.map(([k, l]) => `<option value="${k}" ${(r ? r.statut : 'a_etudier') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    ${affaireDe(m.id) ? `<button class="btn" data-go="pipeline">${C.icon('check')}Affaire</button>` : `<button class="btn" data-opp="${esc(m.id)}">${C.icon('ajout')}Créer l'affaire</button>`}</div>`; };

C.screens.marche = { render() {
  const m = M.marche(S.marche);
  if (!m) return `<div class="head"><div><h1>Appel d'offres introuvable</h1><p>Il a pu être retiré, ou sa date limite est passée.</p></div></div><section class="card"><div class="acts"><button class="btn" data-go="radar">${C.icon('fleche')}Revenir aux marchés publics</button></div></section>`;
  const o = S.mOnglet === 'exigences' ? 'exigences' : 'pieces', l = m._ligne || {}, n = M.pieces(m.id).length, a = M.analyse(m.id);
  return `<p class="ao-retour"><a href="#radar">← Marchés publics</a></p>
  <div class="head ao-head"><div><h1>${esc(m.titre)}</h1><p>${esc(m.acheteur)} · ${esc(m.type)} · ${esc(m.estim)}${m.lie ? ` · <a href="#" data-compte="${esc(m.lie)}">${esc((C.compte(m.lie) || {}).nom || 'compte')}</a>` : ''}</p>${saisie(m) && peut(m) ? `<p><button class="btn sm ghost" data-modmarche="${esc(m.id)}">${C.icon('fiche')}Modifier la consultation</button></p>` : ''}</div>
    <div class="ao-lim-g"><span class="borne ${m.limite.j <= 15 ? 'r' : ''}" style="--borne:var(--${C.mc(m.metier)})"><b>J-${m.limite.j}</b></span><span><small>Réponse avant le</small><b>${esc(jourLimite(l))}${heure(l) ? ` à ${esc(heure(l))}` : ''}</b></span></div></div>
  <div class="ao-entre"><div class="seg ao-onglets" role="tablist">${ONGLETS.map(([k, t]) => `<button role="tab" aria-checked="${o === k}" aria-selected="${o === k}" data-aotab="${k}">${t}${k === 'pieces' && n ? ` <span class="ao-n">${n}</span>` : k === 'exigences' && a ? ` <span class="ao-n">${(a.exigences || []).length}</span>` : ''}</button>`).join('')}</div>${suiviAo(m)}</div>
  ${o === 'exigences' ? ongletExigences(m) : `<div class="grid g2 mt">${ongletPieces(m)}</div>`}`;
}, after() {
  document.querySelectorAll('[data-r="radar"]').forEach(a => a.setAttribute('aria-current', 'page'));
  const m = M.marche(S.marche); if (m) M.marquerVu(m.id).then(M.badge);
  const z = document.getElementById('aodepot');
  if (z && m) {
    z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('sur'); });
    z.addEventListener('dragleave', () => z.classList.remove('sur'));
    z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('sur');
      const fs = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (fs.length) importerFichiers(m.id, fs.map(f => ({ nom: f.name, lire: () => f.arrayBuffer().then(b => new Uint8Array(b)) }))); });
  }
} };
M.ouvrir = (id, onglet) => { S.marche = String(id); S.mOnglet = onglet || 'pieces'; S.aoManuel = null; if (location.hash === '#marche') C.render(); else C.go('marche'); };

// ---------- Actions ----------
const importerFichiers = async (id, sources) => {
  occupe(id, 'import');
  try {
    const fichiers = []; for (const s of sources) fichiers.push({ nom: s.nom, octets: await s.lire() });
    const l = await M.importer(id, fichiers);
    if (S.aoManuel && S.aoManuel.id === String(id) && aLeCahier(id)) S.aoManuel = null;
    C.toast(l.length ? `${bilan(l, 'pièce ajoutée', 'pièces ajoutées')} au dossier` : 'Ces pièces sont déjà dans le dossier');
  } catch (e) { C.toast(message(e)); } finally { occupe(id, null); }
};
const choisirEtImporter = async id => {
  const N = window.Natif; if (!N) return;
  const ch = await N.choisirFichiers({ filtres: FILTRES, titre: 'Pièces du DCE' }); if (!ch.length) return;
  importerFichiers(id, ch.map(c => ({ nom: N.nomFichier(c), lire: () => N.lireFichier(c) })));
};
const recuperer = async (id, url) => {
  occupe(id, 'dce'); S.aoManuel = null;
  try {
    const r = await M.recuperer(id, url), n = (r.pieces || []).length;
    if (n) C.toast(pl(n, 'pièce récupérée', 'pièces récupérées'));
    if (r.manuel || (r.partiel && !aLeCahier(id))) {
      // Sans lien vers le dossier, l'avis lui-même : il renvoie vers la plateforme.
      const avis = (M.marche(id) || {}).url, page = r.page || (prod() && /^https:\/\//i.test(avis || '') ? avis : null);
      S.aoManuel = { id: String(id), page, partiel: !r.manuel, raison: r.manuel ? r.raison : 'La plateforme ne laisse en accès libre que certaines pièces, souvent le règlement.' };
      if (page && fenetre()) await fenetre().ouvrir(page, id);
    } else if (!n) C.toast('Aucune nouvelle pièce');
  } catch (e) { C.toast(message(e)); } finally { occupe(id, null); }
};
const analyser = async id => {
  occupe(id, 'analyse');
  try { const a = await M.analyser(id); C.toast(`DCE analysé : ${pl((a.exigences || []).length, 'exigence relevée', 'exigences relevées')}`); S.mOnglet = 'exigences'; }
  catch (e) { C.toast(message(e)); } finally { occupe(id, null); }
};
const ecrire = (p, ok) => Promise.resolve(p).then(() => { if (ok) C.toast(ok); }).catch(e => C.toast(message(e)));

document.addEventListener('click', e => {
  const t0 = e.target; if (!t0.closest) return;
  const art = t0.closest('.ao2');
  if (art && !t0.closest('a, button')) { M.ouvrir(art.dataset.marche); return; }
  const t = t0.closest('button, [role=button]'); if (!t) return;
  const id = S.marche;
  if (t.dataset.ouvrir) M.ouvrir(t.dataset.ouvrir);
  if (t.dataset.modmarche && C.modifierMarche) C.modifierMarche(t.dataset.modmarche);
  else if (t.dataset.aof) { S.aoFiltre = t.dataset.aof; C.rafraichir(); }
  else if (t.dataset.aom) M.basculerMetier(t.dataset.aom).then(() => { C.rafraichir(); M.badge(); });
  else if (t.id === 'aotoutvu') M.toutVu().then(() => { C.rafraichir(); M.badge(); });
  else if (t.id === 'aoveille') { t.disabled = true; t.textContent = 'Recherche…';
    M.veille({ force: true }).then(r => C.toast(!r ? 'Recherche déjà en cours' : r.fait ? `${pl(r.retenus || 0, 'avis retenu')} : ${pl(r.nouveaux || 0, 'nouveau', 'nouveaux')}` : r.en_cours ? 'Une recherche est déjà en cours pour l\'équipe' : r.raison === 'aucun_departement' ? "Aucun département suivi : l'administrateur le règle" : r.raison ? 'Recherche indisponible pour le moment' : 'Recherche faite il y a moins de 10 minutes'))
      .catch(err => C.toast(message(err))).finally(() => C.rafraichir()); }
  else if (t.dataset.aotab) { S.mOnglet = t.dataset.aotab; C.rafraichir(); }
  else if (t.id === 'aodce' && id) recuperer(id);
  else if (t.id === 'aofenetre' && S.aoManuel && fenetre()) fenetre().ouvrir(S.aoManuel.page, S.aoManuel.id).catch(err => C.toast(message(err)));
  else if ((t.id === 'aoimport' || t.id === 'aodepot') && id && !M.travail(id)) choisirEtImporter(id).catch(err => C.toast(message(err)));
  else if (t.dataset.lire) M.lire(t.dataset.lire, +t.dataset.page || 0);
  else if (t.dataset.aodl) enregistrerPiece(t.dataset.aodl).catch(err => C.toast(message(err)));
  else if (t.dataset.aopret) {
    if (t.dataset.confirme !== '1') { t.dataset.confirme = '1'; t.classList.remove('ico'); t.textContent = 'Confirmer'; return; }
    ecrire(St().supprimer('marches_pieces', t.dataset.aopret), 'Pièce retirée du dossier');
  }
  else if (t.id === 'aoanalyse' && id) analyser(id);
  else if (t.dataset.axvue && id) { vueAx(id).vue = t.dataset.axvue; t.closest('.ax').dataset.vue = t.dataset.axvue;
    document.querySelectorAll('[data-axvue]').forEach(b => b.setAttribute('aria-checked', String(b === t))); }
  else if (t.dataset.axf && id) { vueAx(id).f = t.dataset.axf; majListe(M.marche(id)); }
  else if (t.id === 'axcopier' && id) C.suivi.copier((M.analyse(id).questions_acheteur || []).join('\n')).then(ok => C.toast(ok ? 'Questions copiées' : "La copie n'est pas autorisée ici"));
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const t = e.target;
  if (t && t.classList && t.classList.contains('ao2')) { e.preventDefault(); M.ouvrir(t.dataset.marche); }
  else if (t && t.id === 'aodepot') { e.preventDefault(); t.click(); }
});
document.addEventListener('change', e => {
  const t = e.target, id = S.marche; if (!id || !t.closest || !t.closest('#view')) return;
  if (t.id === 'aostatut') ecrire(M.enregistrerReponse(id, { statut: t.value }), 'Statut enregistré');
  else if (t.id === 'axlot') { vueAx(id).lot = t.value; majListe(M.marche(id)); }
  else if (t.dataset.axok || t.dataset.aopiece) {
    const piece = !!t.dataset.aopiece, l = t.closest('.ax-e'); if (l) l.classList.toggle('ok', t.checked);
    ecrire(M.cocher(id, piece ? 'piece' : 'exigence', piece ? +t.dataset.aopiece : t.dataset.axok, t.checked).then(() => { const m = M.marche(id); if (m) majCompteurs(m); }));
  }
});
document.addEventListener('input', e => { if (e.target.id !== 'axq' || !S.marche) return; const m = M.marche(S.marche); if (m) { vueAx(m.id).q = e.target.value; majListe(m); } });
document.addEventListener('submit', e => {
  if (e.target.id !== 'aourl_f') return;
  e.preventDefault();
  const v = (document.getElementById('aourl') || {}).value || '';
  if (!/^https:\/\/\S+$/i.test(v.trim())) { C.toast('Le lien doit commencer par https://'); return; }
  if (S.marche) recuperer(S.marche, v.trim());
});
}
