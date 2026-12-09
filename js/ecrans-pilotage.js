// Écrans « pilotage » : échéances, marchés publics, pipeline, tableau de bord, administration.
// Enregistrements : window.Copro.pilotage (fonctions sans affichage, appelées par les écrans et par tests-pilotage.js).
// Tout passe par le Store (cache local, file d'envoi) et suit les règles RLS du serveur : affaires des comptes du
// commercial (toutes pour l'administrateur) ; profils et paramètres pour l'administrateur dont la double
// authentification est validée (aal2). Paramètres écrits (table parametres, clé -> valeur) :
//   objectifs { defaut, <id de profil> } (marge visée par mois, en €) ; ia { quota_mensuel_usd } ;
//   marge_cible (nombre, en %, appliqué au catalogue par catalogue.js) ; agence { nom, adresse, cp, ville, lat, lon } ;
//   page_tournee_url (https seulement) ; questionnaire { sections: [{ id, titre, qs: [{ id, l, ty, o?, t?, aide?, si? }] }] }
//   (format décrit dans questionnaire.js, lu par ecrans-terrain.js : sans les conditions show, reprises de window.Q par id).
{
const C = window.Copro, S = C.S, esc = C.esc, O = window.Outils;
const St = () => window.Store;
const nf = n => Math.round(n).toLocaleString('fr-FR');
const pl = (n, s, p) => `${n} ${n > 1 ? p || s + 's' : s}`;
const usd = n => `${(Math.round(n * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
const tous = () => C.mesComptes().flatMap(c => c.contrats.filter(k => k.fin).map(k => ({ c, k, d: C.rel(k.fin) }))).sort((a, b) => a.d - b.d);
// Colonne à bouts arrondis (4 px) posée sur la ligne de base.
const col = (x, y, w, h, r = 4) => { if (h <= 0) return ''; r = Math.min(r, h, w / 2); return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`; };
const pas = max => { const p = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000]; return p.find(s => max / s <= 4) || 100000; };
// Chaque graphique a sa vue tableau, pour lire les valeurs exactes.
const jumeau = id => `<button class="btn sm ghost twinb" data-twin="${id}" aria-pressed="false" aria-controls="${id} t-${id}">${C.icon('filtre')}Tableau</button>`;
const tableau = (id, tete, lignes) => `<div class="scroll twin" id="t-${id}" hidden><table><thead><tr>${tete.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${lignes.map(l => `<tr>${l.map((v, i) => `<td${i ? ' class="num"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

// ---------- Enregistrements (window.Copro.pilotage) ----------
const P = C.pilotage = C.pilotage || {};
// Erreur attendue (saisie, droits) : message pour l'utilisateur, pas de trace dans la console.
const erreur = (message, champ) => Object.assign(new Error(message), { champ, attendue: true });
const vide = v => v == null || String(v).trim() === '';
const texte = (v, max) => (vide(v) ? null : String(v).trim().replace(/\s+/g, ' ').slice(0, max));
// « 12 500,50 » -> 12500.5 ; vide -> null. Deux décimales, comme les colonnes numeric(…, 2).
const nombre = (v, nom, { min = 0, max = 1e10 } = {}) => {
  if (vide(v)) return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[\s  ]/g, '').replace(',', '.'));
  if (!Number.isFinite(n)) throw erreur(`${nom} : nombre illisible.`);
  if (n < min) throw erreur(min === 0 ? `${nom} ne peut pas être négatif.` : `${nom} est trop petit.`);
  if (n >= max) throw erreur(`${nom} est trop grand.`);
  return Math.round(n * 100) / 100;
};
const jour = (v, nom) => { if (vide(v)) return null; const s = String(v).trim(), d = O.lireDate(s);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !d || O.jourISO(d) !== s) throw erreur(`${nom} : date illisible.`); return s; };
const objet = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
// Droits lus dans le Store (source de vérité) : administrateur effectif = rôle admin, actif, aal2.
const droits = () => { const e = St().etat(); return { admin: !!e.admin, moi: e.utilisateur ? String(e.utilisateur.id) : null }; };
const exigerAdmin = () => { if (!droits().admin) throw erreur('Réservé à un administrateur, double authentification validée.'); };

// Affaires : libellés des écrans ou codes de la base.
const OUVERTES = ['decouverte', 'etude_audit', 'proposition', 'negociation'];
const METIERS_BASE = ['copieurs', 'telephonie', 'internet', 'mobile', 'informatique', 'autre'];
const codeEtape = x => ([...OUVERTES, 'gagne', 'perdu'].includes(x) ? x : window.Vue.code('etape', x));
const codeMetier = x => (METIERS_BASE.includes(x) ? x : window.Vue.code('metier', x) || 'autre');
const libMetier = code => window.Vue.LIBELLES.METIERS[code] || 'Autre';
// Le commercial modifie les affaires de ses comptes, l'administrateur toutes.
const affaire = id => {
  const o = vide(id) ? null : St().ligne('opportunites', id);
  if (!o || o.deleted_at) throw erreur('Affaire introuvable.');
  const d = droits(), c = St().ligne('comptes', o.compte_id);
  if (!d.admin && !(c && String(c.owner) === d.moi)) throw erreur("Cette affaire n'est pas dans ton portefeuille.");
  return o;
};
P.changerEtape = async (id, etape) => {
  const o = affaire(id), e = codeEtape(etape);
  if (!OUVERTES.includes(e)) throw erreur('Étape inconnue.');
  return St().enregistrer('opportunites', { id: String(o.id), etape: e });
};
// Gagnée : la marge compte dans le tableau de bord au mois de la signature (date_signature_prevue).
P.gagner = async (id, f = {}) => {
  const o = affaire(id);
  return St().enregistrer('opportunites', { id: String(o.id), etape: 'gagne', marge: nombre(f.marge, 'La marge', { min: -1e10 }),
    date_signature_prevue: jour(f.date, 'La date de signature') || O.jourISO() });
};
// Perdue : la ligne reste (historique), les écrans ne l'affichent plus.
P.perdre = async (id, motif) => { const o = affaire(id); return St().enregistrer('opportunites', { id: String(o.id), etape: 'perdu', motif_perte: texte(motif, 300) }); };
P.modifierAffaire = async (id, f = {}) => {
  const o = affaire(id), l = { id: String(o.id) };
  if ('titre' in f) { l.titre = texte(f.titre, 200); if (!l.titre) throw erreur("Donne un titre à l'affaire.", 'titre'); }
  if ('montant' in f) l.montant = nombre(f.montant, 'Le montant');
  // Même libellé (mobile et téléphonie s'affichent pareil) : le code de la base ne change pas.
  if ('metier' in f) { const m = codeMetier(f.metier); if (libMetier(m) !== libMetier(o.metier)) l.metier = m; }
  if ('date' in f) l.date_signature_prevue = jour(f.date, 'La date de signature prévue');
  if ('marge' in f) l.marge = nombre(f.marge, 'La marge', { min: -1e10 });
  return St().enregistrer('opportunites', l);
};
P.creerAffaire = async (f = {}) => {
  const d = droits(), c = vide(f.compteId) ? null : St().ligne('comptes', f.compteId);
  if (!c || c.deleted_at) throw erreur("Choisis le compte où rattacher l'affaire.", 'compte');
  if (!d.admin && String(c.owner) !== d.moi) throw erreur("Ce compte n'est pas dans ton portefeuille.", 'compte');
  const titre = texte(f.titre, 200); if (!titre) throw erreur("Donne un titre à l'affaire.", 'titre');
  const etape = codeEtape(f.etape || 'decouverte'); if (!OUVERTES.includes(etape)) throw erreur('Étape inconnue.');
  const ligne = { compte_id: String(c.id), titre, metier: codeMetier(f.metier || 'autre'), montant: nombre(f.montant, 'Le montant'), etape };
  if (!vide(f.marcheId)) { const m = St().ligne('marches', f.marcheId); if (!m || m.deleted_at) throw erreur("Appel d'offres introuvable."); ligne.marche_id = String(m.id); }
  return St().enregistrer('opportunites', ligne);
};

// Profils (administrateur). Le serveur garde la main : déclencheur proteger_profil (valide_par et valide_le
// remis à jour à l'activation, au moins un administrateur actif).
const profil = id => { const p = vide(id) ? null : St().ligne('profils', id); if (!p) throw erreur('Utilisateur introuvable.'); return p; };
P.validerProfil = async id => {
  exigerAdmin(); const p = profil(id);
  if (p.statut !== 'en_attente') throw erreur("Ce compte n'attend pas de validation.");
  return St().enregistrer('profils', { id: String(p.id), statut: 'actif', valide_par: droits().moi, valide_le: O.maintenantISO() });
};
P.bloquerProfil = async id => {
  exigerAdmin(); const p = profil(id);
  if (String(p.id) === droits().moi) throw erreur('Tu ne peux pas bloquer ton propre compte.');
  if (p.statut === 'suspendu') return p;
  return St().enregistrer('profils', { id: String(p.id), statut: 'suspendu' });
};
P.reactiverProfil = async id => {
  exigerAdmin(); const p = profil(id);
  if (p.statut !== 'suspendu') throw erreur("Ce compte n'est pas bloqué.");
  return St().enregistrer('profils', { id: String(p.id), statut: 'actif', valide_par: droits().moi, valide_le: O.maintenantISO() });
};
const valObjectif = v => { const n = nombre(v, "L'objectif", { max: 1e9 }); if (n === 0) throw erreur("L'objectif doit dépasser 0 € (vide : objectif par défaut)."); return n; };
// f : { role, secteur, quota (plafond IA en dollars, vide = défaut), objectif (€ par mois, vide = défaut) }.
P.modifierProfil = async (id, f = {}) => {
  exigerAdmin(); const p = profil(id), l = { id: String(p.id) };
  if ('role' in f && f.role !== p.role) {
    if (!['commercial', 'admin'].includes(f.role)) throw erreur('Rôle inconnu.');
    if (String(p.id) === droits().moi) throw erreur('Ton propre rôle se change par un autre administrateur.');
    l.role = f.role;
  }
  if ('secteur' in f) l.secteur = texte(f.secteur, 60);
  if ('quota' in f) l.quota_ia_mensuel_usd = nombre(f.quota, "Le plafond de l'assistant", { max: 1e8 });
  if ('objectif' in f) valObjectif(f.objectif);
  const r = await St().enregistrer('profils', l);
  if ('objectif' in f) await P.definirObjectif(p.id, f.objectif);
  return r;
};

// Paramètres communs (lecture : tous les actifs ; écriture : administrateur).
const PARAMS = { agence: 'Point de départ des tournées', page_tournee_url: 'Page publique de la tournée pour Waze',
  objectifs: 'Objectifs mensuels de marge en euros : defaut et par profil', ia: 'Assistant IA : plafond mensuel par personne (quota_mensuel_usd, en dollars)',
  marge_cible: "Marge visée sur le prix d'achat, en %", questionnaire: "Fiche de prospection : sections et questions (sans les conditions d'affichage)" };
P.param = cle => { const l = St().ligne('parametres', cle); return l && !l.deleted_at ? O.copie(l.valeur) : null; };
const ecrireParam = async (cle, valeur) => {
  exigerAdmin();
  const avant = St().ligne('parametres', cle);
  if (avant && !avant.deleted_at && O.memeValeur(avant.valeur, valeur)) return avant;
  return St().enregistrer('parametres', { cle, valeur, description: PARAMS[cle], deleted_at: null });
};
P.objectifs = () => objet(P.param('objectifs'));
P.plafondEquipe = () => { const v = objet(P.param('ia')).quota_mensuel_usd; return v != null && Number.isFinite(+v) ? +v : null; };
// Marge visée : le paramètre (nombre, ou { pct } comme l'accepte catalogue.js), sinon celle du catalogue.
P.margeCible = () => { const v = P.param('marge_cible'), n = typeof v === 'number' ? v : v && typeof v === 'object' ? Number(v.pct != null ? v.pct : v.valeur) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 200 ? n : window.CAT && window.CAT.margeCible != null ? window.CAT.margeCible : null; };
// Vide : retour à la page par défaut. Sinon https seulement (lien du QR code ouvert par le téléphone).
P.definirPageTournee = async url => {
  exigerAdmin();
  const v = String(url == null ? '' : url).trim();
  if (!v) { const l = St().ligne('parametres', 'page_tournee_url'); return l && !l.deleted_at ? St().supprimer('parametres', 'page_tournee_url') : null; }
  let u = null; try { u = new URL(v); } catch (e) { u = null; }
  if (!u || u.protocol !== 'https:' || !u.hostname || u.username || u.password || /\s/.test(v) || v.length > 500) {
    throw erreur("Adresse refusée : elle doit commencer par https:// (par exemple https://exemple.github.io/tournee/).", 'url');
  }
  return ecrireParam('page_tournee_url', u.href);
};
// r : un résultat d'Adresses.chercher ({ label, adresse, cp, ville, lat, lon, type }).
P.definirAgence = async r => {
  exigerAdmin();
  const lat = r ? Number(r.lat) : NaN, lon = r ? Number(r.lon) : NaN;
  if (!r || vide(r.lat) || vide(r.lon) || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) throw erreur("Choisis l'adresse dans la liste proposée.");
  const ancien = objet(P.param('agence'));
  return ecrireParam('agence', { nom: texte(ancien.nom, 80) || 'Agence', adresse: r.type === 'municipality' ? '' : texte(r.adresse, 200) || '',
    cp: texte(r.cp, 10) || '', ville: texte(r.ville, 120) || '', lat, lon });
};
// qui : identifiant de profil ou 'defaut' ; montant vide : la clé est retirée.
P.definirObjectif = async (qui, montant) => {
  exigerAdmin();
  const n = valObjectif(montant), k = qui === 'defaut' ? 'defaut' : String(profil(qui).id);
  const avant = P.param('objectifs'), v = objet(avant);
  if (n == null) delete v[k]; else v[k] = n;
  if (!avant && n == null) return null;
  return ecrireParam('objectifs', v);
};
P.definirPlafondIA = async montant => {
  exigerAdmin();
  const n = nombre(montant, "Le plafond de l'assistant", { max: 1e8 }), avant = P.param('ia'), v = objet(avant);
  if (n == null) delete v.quota_mensuel_usd; else v.quota_mensuel_usd = n;
  if (!avant && n == null) return null;
  return ecrireParam('ia', v);
};
P.definirMargeCible = async pct => {
  exigerAdmin();
  const n = nombre(pct, 'La marge visée', { max: 1e6 });
  if (n == null || n > 200) throw erreur('La marge visée va de 0 à 200 %.');
  return ecrireParam('marge_cible', n);
};
// Questionnaire : celui de l'équipe (paramètre, lu aussi par ecrans-terrain.js) s'il existe, sinon celui de l'appli (window.Q).
const CHAMPS_Q = ['id', 'l', 'ty', 'o', 't', 'aide', 'cond', 'si'];
P.serialiserQ = sections => (Array.isArray(sections) ? sections : []).map(s => ({ id: String(s.id), titre: String(s.titre || ''),
  qs: (Array.isArray(s.qs) ? s.qs : []).map(q => { const x = {}; CHAMPS_Q.forEach(k => { if (q[k] != null && typeof q[k] !== 'function') x[k] = O.copie(q[k]); }); return x; }) }));
// { sections: [...] } ou directement le tableau des sections (les deux formats de questionnaire.js).
const sectionsDe = v => { const s = Array.isArray(v) ? v : v && Array.isArray(v.sections) ? v.sections : null;
  return s && s.length && s.every(x => x && typeof x === 'object' && Array.isArray(x.qs)) ? s : null; };
P.questionnaire = () => sectionsDe(P.param('questionnaire')) || P.serialiserQ(window.Q);
P.ajouterQuestion = async ({ section, libelle, type } = {}) => {
  exigerAdmin();
  const l = texte(libelle, 200); if (!l) throw erreur('Écris la question.', 'libelle');
  if (!['oui', 'txt', 'num', 'date'].includes(type)) throw erreur('Type de réponse inconnu.', 'type');
  const avant = P.param('questionnaire'), Q = P.questionnaire(), s = Q.find(x => String(x.id) === section);
  if (!s) throw erreur('Section inconnue.', 'section');
  const ids = new Set(Q.flatMap(x => x.qs.map(q => q && q.id)));
  let id; do { id = 'x_' + O.uuid().replace(/-/g, '').slice(0, 10); } while (ids.has(id));
  const q = type === 'oui' ? { id, l, ty: type, o: ['Oui', 'Non'] } : { id, l, ty: type };
  s.qs.push(q);
  // Le format déjà enregistré est gardé (tableau, ou objet et ses autres clés).
  await ecrireParam('questionnaire', Array.isArray(avant) && sectionsDe(avant) ? Q : { ...(sectionsDe(avant) ? objet(avant) : {}), sections: Q });
  return { section: String(s.id), question: O.copie(q) };
};

// Export : les lignes que ce poste voit (droits du serveur), en JSON non chiffré.
P.donneesExport = () => {
  const e = St().etat(), tables = {};
  St().TABLES.forEach(t => { const l = St().lignes(t); if (l.length) tables[t] = l; });
  return { application: "Co'Pro", format: 1, exporte_le: O.maintenantISO(), donnees: e.mode === 'production' ? 'equipe' : 'demonstration',
    utilisateur: e.utilisateur ? e.utilisateur.email : null, tables };
};
P.exporter = () => window.Natif.enregistrerFichier(`copro-export-${O.jourISO()}.json`, new TextEncoder().encode(JSON.stringify(P.donneesExport(), null, 1)),
  [{ nom: 'Données JSON', extensions: ['json'] }]);

// Dépense IA du mois de chaque personne active (administrateur, rpc ia_consommation_mois), relue au plus toutes les 10 min.
let iaCache = { t: 0, val: null, enCours: null };
P.iaEquipe = (forcer = false) => {
  if (C.estDemo() || !droits().admin || !window.Supa || !window.Supa.session) return Promise.resolve(null);
  if (!forcer && iaCache.val && Date.now() - iaCache.t < 10 * 60 * 1000) return Promise.resolve(iaCache.val);
  if (iaCache.enCours) return iaCache.enCours;
  const ids = St().lignes('profils').filter(p => p.statut === 'actif').map(p => String(p.id));
  iaCache.enCours = Promise.all(ids.map(id => window.Supa.rpc('ia_consommation_mois', { p_user_id: id }).then(v => [id, Number(v) || 0], () => [id, null])))
    .then(l => { iaCache = { t: Date.now(), val: Object.fromEntries(l), enCours: null }; return iaCache.val; });
  return iaCache.enCours;
};

// ---------- Messages ----------
const enLigne = () => !S.offline && C.etat().enLigne !== false && navigator.onLine !== false;
const dit = msg => C.toast(enLigne() ? msg : `${msg} (hors-ligne : part au retour du réseau)`);
const echec = err => { if (!err || !err.attendue) console.error(err); C.toast(err && err.message ? err.message : "L'enregistrement n'a pas abouti"); };
// travail : fonction qui écrit ; msg : texte (ou fonction du résultat) ; apres / sinon : suites en cas de réussite ou d'échec.
const ecrire = (travail, msg, apres, sinon) => Promise.resolve().then(travail).then(r => { if (msg) dit(typeof msg === 'function' ? msg(r) : msg); if (apres) apres(r); return r; },
  err => { echec(err); if (sinon) sinon(err); return null; });

// ---------- Échéances ----------
const trimestres = () => { const l = tous(), now = new Date(), q0 = Math.floor(now.getMonth() / 3);
  return Array.from({ length: 8 }, (_, i) => { const qa = q0 + i, q = qa % 4, y = now.getFullYear() + Math.floor(qa / 4);
    const deb = new Date(y, q * 3, 1), fin = new Date(y, q * 3 + 3, 1);
    return { l: `T${q + 1} ${String(y).slice(2)}`, long: `${['1er', '2e', '3e', '4e'][q]} trimestre ${y}`, n: C.METIERS.map(m => l.filter(x => x.k.type === m && x.d >= deb && x.d < fin).length) }; }); };
const drawTrim = (W, H) => { const T = trimestres(), l = 30, r = 6, t = 12, b = 26, mx = Math.max(2, ...T.map(q => q.n.reduce((s, v) => s + v, 0))), Y = v => t + (H - t - b) * (1 - v / mx), band = (W - l - r) / T.length, bw = Math.min(24, band * .5);
  let o = ''; for (let v = 0; v <= mx; v++) o += `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? 'grid' : 'axis'}"/><text x="${l - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  T.forEach((q, i) => { const x = l + band * i + (band - bw) / 2; let acc = 0; const top = q.n.reduce((s, v, k) => v ? k : s, -1);
    q.n.forEach((v, k) => { if (!v) return; const y0 = Y(acc), y1 = Y(acc + v), gap = acc ? 2 : 0; o += k === top ? `<path d="${col(x, y1, bw, y0 - y1 - gap)}" class="m${k + 1} bar" tabindex="0" data-tip="${q.long}\n${C.METIERS[k]} : ${v} contrat${v > 1 ? 's' : ''}"/>` : `<rect x="${x}" y="${y1}" width="${bw}" height="${Math.max(0, y0 - y1 - gap)}" class="m${k + 1} bar" tabindex="0" data-tip="${q.long}\n${C.METIERS[k]} : ${v} contrat${v > 1 ? 's' : ''}"/>`; acc += v; });
    o += `<text x="${l + band * i + band / 2}" y="${H - 6}" text-anchor="middle">${q.l}</text>`; });
  return o; };
C.screens.contrats = { render() {
  const l = tous(), six = l.filter(x => C.mois(x.d) <= 6).length, T = trimestres(), f = D.fichier;
  const titre = C.estDemo() ? 'Dans ton fichier Excel' : C.isAdmin() ? "Dans les comptes de l'équipe" : 'Dans ton portefeuille';
  return `<div class="head"><div><h1>${pl(six, 'contrat')} à traiter dans les 6 mois</h1><p>${l.length ? `${pl(l.length, 'contrat')} avec une date de fin connue` : 'Aucune date de fin de contrat connue pour le moment'}</p></div></div>
  <div class="grid ech"><section class="card"><div class="bandh"><h2>Fins de contrat par trimestre</h2>${jumeau('fig-trim')}</div>
      <div class="legend">${C.METIERS.map(m => `<span><i class="${C.mc(m)}"></i>${m}</span>`).join('')}</div>
      <div class="fig h220" id="fig-trim"><svg role="img" aria-label="Nombre de contrats qui finissent par trimestre et par métier"></svg></div>
      ${tableau('fig-trim', ['Trimestre', ...C.METIERS], T.map(q => [q.long, ...q.n]))}</section>
    <section class="card fichier"><div class="bandh"><h2>${titre}</h2></div><div class="kpi">${f.fin18}</div><div class="kl">${f.fin18 > 1 ? 'contrats finissent' : 'contrat finit'} dans les 18 mois</div><div class="kpi mt2">${f.depassees}</div><div class="kl">${f.depassees > 1 ? 'échéances déjà dépassées' : 'échéance déjà dépassée'}, à vérifier</div></section>
    <section class="card wide"><div class="bandh"><h2>Contrat par contrat</h2>${l.length ? '<span class="legend"><span><i class="win"></i>période idéale pour approcher</span></span>' : ''}</div>${l.length ? C.frise(l)
      : `<p class="empty">Les dates de fin arrivent avec l'import Excel ou la fiche de prospection.</p><div class="acts"><button class="btn" data-go="import">${C.icon('import')}Importer un Excel</button></div>`}</section></div>`;
}, after() { C.fig('fig-trim', drawTrim); } };

// ---------- Marchés publics ----------
const calendrier = () => { const ev = [[0, 8, 'Rendez-vous', 'Les mairies arbitrent leurs dépenses : ton projet doit être chiffré.'], [1, 15, "Débat d'orientation budgétaire", 'Communes de 3 500 habitants et plus.'], [3, 15, 'Vote du budget', 'Date limite. Après, un projet non inscrit attend souvent un an.'], [8, 15, 'Préparation du budget suivant', 'Les services remontent leurs besoins.']];
  const pos = (m, j) => (m + (j - 1) / 30) / 12 * 100, auj = new Date(), pa = pos(auj.getMonth(), auj.getDate());
  return `<div class="cal"><div class="cal-m">${['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'].map(m => `<span>${m}</span>`).join('')}</div>
    <div class="cal-r">${ev.map(([m, j, l, x], i) => `<span class="ev ${i % 2 ? 'b' : ''}" style="left:${pos(m, j)}%" tabindex="0" data-tip="${l}\n${x}"><i></i><b>${l}</b></span>`).join('')}<span class="nowc" style="left:${pa}%" data-tip="Aujourd'hui" tabindex="0"></span></div></div>`; };
const affaireDuMarche = id => D.opps.find(o => o._ligne && o._ligne.marche_id != null && String(o._ligne.marche_id) === String(id));
const ligneMarche = m => { const aff = affaireDuMarche(m.id), url = m.url && /^https:\/\//i.test(m.url) ? m.url : null;
  return `<div class="ao"><span class="borne ${m.limite.j <= 15 ? 'r' : ''}" data-tip="Réponse avant le ${C.fdate(C.rel(m.limite))}"><b>J-${m.limite.j}</b></span><div class="t"><b>${esc(m.titre)}</b><small>${esc(m.acheteur)}, ${esc(m.type.charAt(0).toLowerCase() + m.type.slice(1))}, ${esc(m.estim)}</small>${m.lie ? `<a class="lie" href="#" data-compte="${esc(m.lie)}">${C.icon('portefeuille')}${C.isAdmin() ? "Dans les comptes de l'équipe" : 'Dans ton portefeuille'}</a>` : ''}${url ? `<a class="lie" href="${esc(url)}">${C.icon('globe')}Voir l'avis</a>` : ''}</div><span class="met ${C.mc(m.metier)}">${esc(m.metier)}</span>${aff ? `<button class="btn sm" data-go="pipeline">${C.icon('check')}Dans le pipeline</button>` : `<button class="btn sm" data-opp="${esc(m.id)}">${C.icon('ajout')}Affaire</button>`}</div>`; };
C.screens.radar = { render() {
  const demo = C.estDemo(), renouv = tous().filter(x => x.c.type !== 'Entreprise' && C.mois(x.d) > 0 && C.mois(x.d) <= 18), n = D.marches.length, urg = D.marches.filter(m => m.limite.j <= 25).length;
  const sources = [...new Set(D.marches.map(m => m.source))];
  return `<div class="head"><div><h1>${urg} appel${urg > 1 ? 's' : ''} d'offres à rendre sous 25 jours</h1><p>${demo ? `${n} ouverts sur tes métiers` : `${n} ouvert${n > 1 ? 's' : ''}`}, ${pl(renouv.length, 'renouvellement')} à préparer</p></div>
    <div class="chips">${C.METIERS.map(m => `<span class="pill"><span class="met ${C.mc(m)}">${m}</span></span>`).join('')}${demo ? '<span class="pill">Vosges (88)</span>' : ''}</div></div>
  <div class="grid g2"><section class="card wide"><div class="bandh"><h2>Appels d'offres ouverts</h2><span class="sub">${demo ? 'BOAMP, chaque nuit' : sources.length ? `Source${sources.length > 1 ? 's' : ''} : ${esc(sources.join(', '))}` : ''}</span></div>
    ${D.marches.map(ligneMarche).join('') || `<p class="empty">Aucun appel d'offres ouvert${demo ? ' sur tes métiers' : ''} pour le moment.</p>`}</section>
    <section class="card wide"><div class="bandh"><h2>Calendrier budgétaire des collectivités</h2><span class="sub">${new Date().getFullYear() + (new Date().getMonth() > 3 ? 1 : 0)}</span></div>${calendrier()}</section>
    <section class="card wide"><div class="bandh"><h2>Renouvellements à préparer</h2><span class="sub" tabindex="0" data-tip="Avant un marché, l'acheteur peut consulter des fournisseurs pour préparer son besoin (sourcing) : c'est le moment d'être connu.">sourcing possible ${C.icon('info')}</span></div>
      ${renouv.map(x => `<div class="row"><span class="met ${C.mc(x.k.type)}">${esc(x.k.type)}</span><div class="t"><a href="#" data-compte="${esc(x.c.id)}"><b>${esc(x.c.nom)}</b></a><br><small>Fin le ${C.fdate(x.d)}</small>${x.k.source ? `<span class="src">${C.icon('globe')}${esc(x.k.source)}</span>` : ''}</div>${C.pillMois(x.d)}</div>`).join('') || '<p class="empty">Aucun contrat public ne finit dans les 18 mois.</p>'}</section></div>`;
} };

// ---------- Pipeline ----------
const mesOpps = () => D.opps.filter(x => C.isAdmin() || x.owner === S.as);
const proba = e => (D.etapes.find(x => x[0] === e) || [e, 0])[1];
const drawStations = (W, H) => { const o = mesOpps(), E = D.etapes, n = E.length, l = 16, r = 16, band = (W - l - r) / n, base = H - 58, top = 30;
  const tot = E.map(([e]) => o.filter(x => x.etape === e).reduce((s, x) => s + x.montant, 0)), mx = Math.max(...tot, 1), bw = Math.min(24, band * .3);
  let s = `<line x1="${l + band / 2}" x2="${W - r - band / 2}" y1="${base}" y2="${base}" class="road"/><line x1="${l + band / 2}" x2="${W - r - band / 2}" y1="${base}" y2="${base}" class="road-c"/>`;
  E.forEach(([e, p], i) => { const cx = l + band * i + band / 2, h = tot[i] / mx * (base - top - 18), nb = o.filter(x => x.etape === e).length;
    s += `<path d="${col(cx - bw / 2, base - 12 - h, bw, h)}" class="bar ${e === 'Gagné' ? 'won' : ''}" tabindex="0" data-tip="${e} : ${nb} affaire${nb > 1 ? 's' : ''}\n${C.eur(tot[i])}, pondéré ${C.eur(tot[i] * p)}"/>`
      + `<text x="${cx}" y="${base - 18 - h}" text-anchor="middle" class="val">${tot[i] ? C.keur(tot[i]) : ''}</text>`
      + `<circle cx="${cx}" cy="${base}" r="9" class="stn ${e === 'Gagné' ? 'won' : ''}"/>`
      + `<text x="${cx}" y="${base + 28}" text-anchor="middle" class="lab">${W / n < 110 && e.length > 10 ? e.split(' ')[0] : e}</text><text x="${cx}" y="${base + 46}" text-anchor="middle">${band >= 110 ? `${nb} affaire${nb > 1 ? 's' : ''}` : nb}</text>`; });
  return s; };
C.screens.pipeline = { render() {
  const o = mesOpps(), cours = o.filter(x => x.etape !== 'Gagné'), pond = cours.reduce((s, x) => s + x.montant * proba(x.etape), 0);
  const head = o.length ? `<h1>${C.eur(cours.reduce((s, x) => s + x.montant, 0))} en cours, ${C.eur(pond)} pondérés</h1><p>${pl(cours.length, 'affaire ouverte', 'affaires ouvertes')}${C.isAdmin() ? ", toute l'équipe" : ''}</p>`
    : "<h1>Aucune affaire en cours</h1><p>Crée une affaire depuis un appel d'offres (Marchés publics), une fiche de prospection ou le simulateur.</p>";
  return `<div class="head"><div>${head}</div></div>
  <section class="card mb"><div class="bandh"><h2>De la découverte à la signature</h2>${jumeau('fig-stn')}</div><div class="fig h240" id="fig-stn"><svg role="img" aria-label="Montant des affaires à chaque étape du pipeline"></svg></div>
    ${tableau('fig-stn', ['Étape', 'Affaires', 'Montant', 'Probabilité'], D.etapes.map(([e, p]) => { const l = o.filter(x => x.etape === e); return [e, l.length, C.eur(l.reduce((s, x) => s + x.montant, 0)), Math.round(p * 100) + ' %']; }))}</section>
  <div class="kan">${D.etapes.map(([e]) => { const c = o.filter(x => x.etape === e); return `<section class="col" data-etape="${esc(e)}" aria-label="${esc(e)}"><div class="colh"><b>${esc(e)}</b><span class="sub">${C.eur(c.reduce((s, x) => s + x.montant, 0))}</span></div>
    ${c.map(x => { const k = C.compte(x.compte); return `<article class="kc" draggable="true" data-opp-id="${esc(x.id)}" tabindex="0" aria-haspopup="dialog"><b>${esc(x.titre)}</b>${k ? `<a href="#" data-compte="${esc(k.id)}" class="sub">${esc(k.nom)}</a>` : ''}<div class="kf"><span class="met ${C.mc(x.metier)}">${esc(x.metier)}</span><b class="num">${C.eur(x.montant)}</b></div></article>`; }).join('') || '<p class="empty">Glisse une affaire ici</p>'}</section>`; }).join('')}</div>
  ${o.length ? `<p class="foot-note">${C.icon('info')}Clique sur une affaire (ou Entrée) pour la modifier, la classer gagnée ou perdue.</p>` : ''}`;
}, after() { C.fig('fig-stn', drawStations); } };

// ---------- Tableau de bord ----------
const MOIS = () => Array.from({ length: 12 }, (_, i) => C.rel({ m: i - 11 }));
// Objectif réglé (paramètre « objectifs ») pour chacun : sinon pas de pourcentage inventé.
const objectifsDefinis = ids => { if (C.estDemo()) return true; const o = P.objectifs(); return ids.length > 0 && ids.every(id => o[id] != null || o.defaut != null); };
const drawMarge = objOk => (W, H) => { const m = C.margeDe(), M = MOIS(), l = 44, r = objOk ? 74 : 10, t = 14, b = 26, mx = Math.max(objOk ? m.objectif : 0, ...m.mois) * 1.12 || 1000, st = pas(mx), Y = v => t + (H - t - b) * (1 - v / mx), band = (W - l - r) / 12, bw = Math.min(24, band * .56);
  let o = ''; for (let v = 0; v <= mx; v += st) o += `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? 'grid' : 'axis'}"/><text x="${l - 8}" y="${Y(v) + 4}" text-anchor="end">${C.keur(v).replace(' €', '')}</text>`;
  m.mois.forEach((v, i) => { const x = l + band * i + (band - bw) / 2, cur = i === 11, d = M[i];
    o += `<path d="${col(x, Y(v), bw, Y(0) - Y(v))}" class="bar ${cur ? 'cur' : ''}" tabindex="0" data-tip="${d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}${cur ? ' (en cours)' : ''}\n${C.eur(v)}${objOk ? `, ${Math.round(v / m.objectif * 100)} % de l'objectif` : ''}"/>`;
    if (W > 560 || i % 2 === 1) o += `<text x="${x + bw / 2}" y="${H - 7}" text-anchor="middle">${d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</text>`; });
  if (objOk) o += `<line x1="${l}" x2="${W - r}" y1="${Y(m.objectif)}" y2="${Y(m.objectif)}" class="obj"/><text x="${W - r + 6}" y="${Y(m.objectif) + 4}" class="objl">objectif ${C.keur(m.objectif)}</text>`;
  return o; };
const drawActivite = (W, H) => { const a = C.activiteDe(), l = 26, r = 6, t = 12, b = 26, mx = Math.max(...a.rdv, ...a.fiches) + 1, Y = v => t + (H - t - b) * (1 - v / mx), band = (W - l - r) / 8, bw = Math.min(16, band * .3);
  let o = ''; for (let v = 0; v <= mx; v += 2) o += `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? 'grid' : 'axis'}"/><text x="${l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  a.rdv.forEach((v, i) => { const x = l + band * i + band / 2, f = a.fiches[i], sem = i === 7 ? 'cette semaine' : `il y a ${7 - i} semaine${7 - i > 1 ? 's' : ''}`;
    o += `<path d="${col(x - bw - 1, Y(v), bw, Y(0) - Y(v))}" class="m1 bar" tabindex="0" data-tip="${sem}\nRendez-vous : ${v}"/><path d="${col(x + 1, Y(f), bw, Y(0) - Y(f))}" class="m2 bar" tabindex="0" data-tip="${sem}\nFiches remplies : ${f}"/>`;
    o += `<text x="${x}" y="${H - 7}" text-anchor="middle">${i === 7 ? 'auj.' : 'S-' + (7 - i)}</text>`; });
  return o; };
let objTableau = true;
C.screens.tableau = { render() {
  const admin = C.isAdmin(), m = C.margeDe(), a = C.activiteDe(), cur = m.mois[11], M = MOIS();
  const objOk = objTableau = objectifsDefinis(admin ? Object.keys(D.marge) : [S.as]) && m.objectif > 0, pct = objOk ? Math.round(cur / m.objectif * 100) : 0;
  const o = mesOpps(), cours = o.filter(x => x.etape !== 'Gagné'), enCours = cours.reduce((s, x) => s + x.montant, 0);
  const met = C.METIERS.map(x => [x, cours.filter(y => y.metier === x).reduce((s, y) => s + y.montant, 0)]), mxm = Math.max(...met.map(x => x[1]), 1), ecart = a.rdv[7] - a.rdv[6];
  // Pas d'historique du pipeline dans la base : la courbe n'est montrée qu'en démonstration.
  const kpis = [['Marge du mois', C.eur(cur), objOk ? `${pct} % de l'objectif` : admin ? 'objectif à régler dans Administration' : 'objectif non défini', m.mois.slice(0, 11), 'Marge signée par mois'],
    ['Rendez-vous', a.rdv[7], `${ecart >= 0 ? '+' : ''}${ecart} sur la semaine d'avant`, a.rdv, 'Rendez-vous par semaine'], ['Fiches remplies', a.fiches[7], 'cette semaine', a.fiches, 'Fiches par semaine'],
    ['Pipeline en cours', C.eur(enCours), pl(cours.length, 'affaire'), C.estDemo() ? [22, 26, 24, 31, 29, 33, 35, enCours / 1000] : null, 'Pipeline en fin de semaine (k€)']];
  const equipe = D.equipe.filter(u => u.role === 'Commercial' && D.marge[u.id]), vus = admin ? equipe : equipe.filter(u => u.id === S.as);
  const titre = objOk ? (pct >= 100 ? 'Objectif de marge atteint ce mois-ci' : `${pct} % de l'objectif de marge, ${C.eur(m.objectif - cur)} à signer`) : cur > 0 ? `${C.eur(cur)} de marge signée ce mois-ci` : 'Pas encore de marge signée ce mois-ci';
  return `<div class="head"><div><h1>${titre}</h1><p>${admin ? "Toute l'équipe" : esc(C.me().nom)}, ${new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</p></div></div>
  <div class="grid g4 mb">${kpis.map(([l, v, s, sp, tip]) => `<div class="card kpic"><div class="kl">${l}</div><div class="kpi">${v}</div><div class="kpir"><span class="sub">${esc(s)}</span>${sp ? `<span data-tip="${tip}, 8 à 11 dernières périodes" tabindex="0">${C.spark(sp, 84, 26)}</span>` : ''}</div></div>`).join('')}</div>
  <div class="grid tb"><section class="card wide2"><div class="bandh"><h2>Marge signée, mois par mois</h2>${jumeau('fig-marge')}</div><div class="fig h260" id="fig-marge"><svg role="img" aria-label="Marge signée sur 12 mois${objOk ? " comparée à l'objectif" : ''}"></svg></div>
      ${tableau('fig-marge', objOk ? ['Mois', 'Marge', 'Objectif'] : ['Mois', 'Marge'], m.mois.map((v, i) => { const mo = M[i].toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return objOk ? [mo, C.eur(v), Math.round(v / m.objectif * 100) + ' %'] : [mo, C.eur(v)]; }))}</section>
    <section class="card"><div class="bandh"><h2>Pipeline par métier</h2></div>${cours.length ? `<div class="hbars">${met.map(([x, v]) => `<div class="hb" tabindex="0" data-tip="${x} : ${C.eur(v)} en cours"><span class="met ${C.mc(x)}">${x}</span><div class="hbt"><i class="${C.mc(x)}" style="width:${v / mxm * 100}%"></i></div><b>${C.keur(v)}</b></div>`).join('')}</div>` : '<p class="empty">Aucune affaire en cours.</p>'}</section>
    <section class="card wide2"><div class="bandh"><h2>Rendez-vous et fiches, semaine par semaine</h2>${jumeau('fig-act')}</div><div class="legend"><span><i class="m1"></i>Rendez-vous</span><span><i class="m2"></i>Fiches remplies</span></div><div class="fig h220" id="fig-act"><svg role="img" aria-label="Rendez-vous et fiches remplies sur 8 semaines"></svg></div>
      ${tableau('fig-act', ['Semaine', 'Rendez-vous', 'Fiches'], a.rdv.map((v, i) => [i === 7 ? 'Cette semaine' : `Il y a ${7 - i} sem.`, v, a.fiches[i]]))}</section>
    <section class="card"><div class="bandh"><h2>${admin ? "L'équipe ce mois-ci" : 'Toi ce mois-ci'}</h2></div>${vus.map(u => { const g = D.marge[u.id], ok = objectifsDefinis([u.id]) && g.objectif > 0, p = ok ? g.mois[11] / g.objectif : 0;
      return `<div class="eq"><div class="av">${esc(C.ini(u.nom))}</div><div class="t"><b>${esc(u.nom)}</b>${ok ? `<div class="bar"><i style="width:${Math.min(100, p * 100)}%"></i></div><small>${C.eur(g.mois[11])} sur ${C.eur(g.objectif)}</small>` : `<br><small>${C.eur(g.mois[11])} signés, objectif non défini</small>`}</div>${ok ? `<b class="pc">${Math.round(p * 100)} %</b>` : ''}</div>`; }).join('')
      || `<p class="empty">${admin ? 'Aucun commercial actif pour le moment.' : 'Rien à afficher pour le moment.'}</p>`}</section></div>`;
}, after() { C.fig('fig-marge', drawMarge(objTableau)); C.fig('fig-act', drawActivite); } };

// ---------- Administration ----------
// Unité de D.ia : € en démonstration, $ dans l'appli (le plafond du serveur est en dollars).
const drawIA = budget => (W, H) => { const v = D.ia.mois, u = D.ia.unite, l = 30, r = 60, t = 10, b = 24, mx = Math.max(budget, ...v) * 1.15 || 10, st = mx > 60 ? pas(mx) : 10, Y = x => t + (H - t - b) * (1 - x / mx), band = (W - l - r) / v.length, bw = Math.min(24, band * .5);
  let o = ''; for (let x = 0; x <= mx; x += st) o += `<line x1="${l}" x2="${W - r}" y1="${Y(x)}" y2="${Y(x)}" class="${x ? 'grid' : 'axis'}"/><text x="${l - 6}" y="${Y(x) + 4}" text-anchor="end">${x}</text>`;
  v.forEach((x, i) => { const d = C.rel({ m: i - 5 }), cx = l + band * i + (band - bw) / 2; o += `<path d="${col(cx, Y(x), bw, Y(0) - Y(x))}" class="bar ${i === 5 ? 'cur' : ''}" tabindex="0" data-tip="${d.toLocaleDateString('fr-FR', { month: 'long' })}${i === 5 ? ' (en cours)' : ''} : ${x.toLocaleString('fr-FR')} ${u}"/><text x="${cx + bw / 2}" y="${H - 6}" text-anchor="middle">${d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</text>`; });
  o += `<line x1="${l}" x2="${W - r}" y1="${Y(budget)}" y2="${Y(budget)}" class="obj"/><text x="${W - r + 6}" y="${Y(budget) + 4}" class="objl">plafond ${budget.toLocaleString('fr-FR')} ${u}</text>`;
  return o; };
// Double authentification : activée, à activer, requise (administrateur dont l'état n'est pas lisible d'ici), non requise (commercial).
const mfa = u => u.mfa === true ? `<span class="pill ok">${C.icon('check')}activée</span>`
  : u.mfa === 'requise' ? `<span class="pill" tabindex="0" data-tip="Exigée par le serveur pour les droits d'administrateur">requise</span>`
  : u.mfa === null ? '<span class="sub">non requise</span>' : '<span class="pill">à activer</span>';
const statut = u => u.statut === 'en attente' ? '<span class="pill amb">en attente</span>' : u.statut === 'bloqué' ? `<span class="pill red">${C.icon('cadenas')}bloqué</span>` : '<span class="pill ok">actif</span>';
const actionsUser = u => { const b = [];
  if (u.statut === 'en attente') b.push(`<button class="btn sm pri" data-valider="${esc(u.id)}">Valider</button>`);
  if (u.statut === 'bloqué') b.push(`<button class="btn sm" data-reactiver="${esc(u.id)}">Réactiver</button>`);
  if (u.id !== S.as && u.statut !== 'bloqué' && u.role !== 'Admin') b.push(`<button class="btn sm" data-bloquer="${esc(u.id)}">Bloquer</button>`);
  b.push(`<button class="btn sm ghost" data-profil="${esc(u.id)}" aria-label="Modifier ${esc(u.nom)}">Modifier</button>`);
  return `<div class="acts pil-acts">${b.join('')}</div>`; };
const lignesModele = () => `<div class="row"><div class="t"><b>Modèle</b><br><small>Claude Opus 5.5, réflexion adaptative</small></div></div>
      <div class="row"><div class="t"><b>Clé API</b><br><small>Gardée côté serveur (Supabase), jamais dans l'appli</small></div><span class="pill ok">${C.icon('cadenas')}protégée</span></div>`;
const carteIA = () => {
  const def = P.plafondEquipe();
  if (C.estDemo()) { const u = D.ia.unite, b = def != null ? def : D.ia.budget;
    return `<section class="card"><div class="bandh"><h2>Assistant IA</h2><span class="sub">${D.ia.mois[5].toLocaleString('fr-FR')} ${u} ce mois-ci</span></div>
      <div class="fig h160" id="fig-ia"><svg role="img" aria-label="Dépense de l'assistant IA sur 6 mois et plafond mensuel"></svg></div>
      ${lignesModele()}
      <label class="f mt2">Plafond mensuel<span class="unit"><input type="number" id="plafond" value="${esc(b)}" min="0" step="any"><i>${u}</i></span></label></section>`; }
  // Production : ma dépense du mois (relevée par la synchronisation) et celle de l'équipe (rpc, administrateur).
  const conso = St().local.lire('ia_conso'), moi = conso && conso.mois === O.jourISO().slice(0, 7) ? Number(conso.usd) || 0 : null;
  const me = D.equipe.find(u => u.id === S.as), perso = !!(me && me._ligne && me._ligne.quota_ia_mensuel_usd != null), budget = D.ia.budget;
  const pct = moi != null && budget > 0 ? Math.min(100, moi / budget * 100) : 0;
  return `<section class="card"><div class="bandh"><h2>Assistant IA</h2><button class="btn sm ghost" id="ia_maj">${C.icon('refresh')}Actualiser</button></div>
    <div class="kv2"><div><b id="ia_moi">${moi != null ? usd(moi) : '—'}</b><small>ta dépense ce mois-ci</small></div><div><b>${usd(budget)}</b><small>ton plafond${perso ? '' : ', valeur par défaut'}</small></div></div>
    <div class="bar pil-jauge" role="img" aria-label="Part du plafond déjà dépensée ce mois-ci"><i id="ia_jauge" style="width:${pct}%"></i></div>
    <div class="scroll pil-ia"><table class="stack"><thead><tr><th>Personne</th><th class="num">Ce mois-ci</th><th class="num">Plafond</th></tr></thead><tbody>
      ${D.equipe.filter(u => u.statut === 'actif').map(u => { const q = u._ligne ? u._ligne.quota_ia_mensuel_usd : null;
        return `<tr><td>${esc(u.nom)}</td><td class="num" data-iau="${esc(u.id)}">…</td><td class="num">${q != null ? usd(+q) : def != null ? usd(def) : 'par défaut'}</td></tr>`; }).join('')}</tbody></table></div>
    ${lignesModele()}
    <label class="f mt2">Plafond mensuel par personne<span class="unit"><input type="number" id="plafond" value="${def != null ? esc(def) : ''}" placeholder="par défaut" min="0" step="any"><i>$</i></span></label>
    <p class="foot-note">${C.icon('info')}Plafond propre à une personne : bouton Modifier, dans Utilisateurs.</p></section>`;
};
const remplirIA = val => {
  document.querySelectorAll('[data-iau]').forEach(td => { const v = val ? val[td.dataset.iau] : null; td.textContent = v == null ? '—' : usd(v); });
  const moi = val ? val[S.as] : null; if (moi == null) return;
  const b = C.$('#ia_moi'), j = C.$('#ia_jauge'); if (b) b.textContent = usd(moi); if (j && D.ia.budget > 0) j.style.width = Math.min(100, moi / D.ia.budget * 100) + '%';
};
const chargerIA = forcer => P.iaEquipe(forcer).then(remplirIA, () => remplirIA(null));
const etatBase = () => { const e = C.etat();
  if (C.estDemo()) return ["Supabase, hébergée dans l'UE", `<span class="pill ok">${C.icon('check')}OK</span>`];
  const h = e.derniereSynchro ? O.lireDate(e.derniereSynchro) : null;
  return [`Supabase, hébergée dans l'UE${h ? `, synchronisée à ${h.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}`,
    e.enLigne === false ? '<span class="pill">hors-ligne</span>' : e.erreur ? `<span class="pill amb" tabindex="0" data-tip="${esc(e.erreur)}">à vérifier</span>` : `<span class="pill ok">${C.icon('check')}joignable</span>`]; };
C.screens.admin = { render() {
  const demo = C.estDemo(), Q = P.questionnaire(), q = Q.flatMap(s => s.qs).filter(x => x && typeof x === 'object'), aj = q.filter(x => !x.t).length, cat = window.CAT || { produits: [], margeCible: 25 };
  const marge = P.margeCible(), attente = D.equipe.filter(u => u.statut === 'en attente').length, obj = P.objectifs(), [baseTxt, basePill] = etatBase();
  const prods = demo ? [] : St().lignes('catalogue_produits').filter(p => p.actif !== false);
  const majCat = prods.length ? new Date(Math.max(...prods.map(p => +(O.lireDate(p.updated_at) || 0)))) : null;
  return `<div class="head"><div><h1>Administration</h1><p>Équipe, tarifs, assistant, sécurité</p></div></div>
  <div class="grid g2 adm"><section class="card flush wide"><div class="bandh pad"><h2>Utilisateurs</h2><span class="sub">${attente ? `<span class="pill amb">${pl(attente, 'compte')} en attente</span> ` : ''}${D.equipe.length}</span></div><div class="scroll"><table class="stack"><thead><tr><th>Nom</th><th>Rôle</th><th>Secteur</th><th>Double authentification</th><th>Statut</th><th></th></tr></thead><tbody>
    ${D.equipe.map(u => `<tr><td><b>${esc(u.nom)}</b>${u.id === S.as ? ' <span class="sub">(toi)</span>' : ''}</td><td>${esc(u.role)}</td><td>${esc(u.secteur)}</td><td>${mfa(u)}</td><td>${statut(u)}</td><td>${actionsUser(u)}</td></tr>`).join('')}</tbody></table></div>
    <div class="pil-pied"><label class="f">Objectif de marge par mois et par commercial<span class="unit"><input type="number" id="objdefaut" min="0" step="any" value="${obj.defaut != null ? esc(obj.defaut) : ''}" placeholder="non défini"><i>€</i></span></label>
      <p class="foot-note">${C.icon('info')}Objectif du tableau de bord ; un objectif propre à une personne se règle avec Modifier.</p></div></section>
    <section class="card"><div class="bandh"><h2>Catalogue et tarifs</h2><button class="btn sm" id="majtarifs">${C.icon('upload')}Mettre à jour</button></div>
      <div class="kv2"><div><b>${prods.length || cat.produits.length}</b><small>références</small></div>${demo ? `<div><b>${cat.maj ? C.fdate(C.rel(cat.maj)) : '—'}</b><small>dernière mise à jour</small></div>` : majCat ? `<div><b>${C.fdate(majCat)}</b><small>dernière mise à jour</small></div>` : '<div><b>exemple</b><small>prix fictifs, tarifs de l\'équipe à venir</small></div>'}<div><b>${marge != null ? marge.toLocaleString('fr-FR') : '—'} %</b><small>marge visée</small></div></div>
      <label class="f mt2">Marge visée sur le prix d'achat<span class="unit"><input type="number" id="margecible" value="${marge != null ? esc(marge) : ''}" min="0" max="200" step="any"><i>%</i></span></label>
      <p class="foot-note">${C.icon('cadenas')}Prix d'achat visibles par tous les commerciaux</p></section>
    ${carteIA()}
    <section class="card"><div class="bandh"><h2>${demo ? 'Documents et tournées' : 'Tournées'}</h2></div>
      ${demo ? `<div class="row"><span class="logo-ste big">Ta société</span><div class="t"><b>Logo en en-tête</b><br><small>Propositions, rapports d'économies, courriers</small></div><button class="btn sm" id="logo">${C.icon('upload')}Changer</button></div>` : ''}
      <div class="row"><div class="t"><b>Agence, point de départ</b><br><small>${esc(D.agence.adresse)}</small></div>${D.agence.lat != null ? `<span class="pill ok">${C.icon('check')}localisée</span>` : '<span class="pill amb">à régler</span>'}</div>
      <div class="pil-ac"><label class="f">Nouvelle adresse de l'agence<input type="text" id="agence_q" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="agence_lb" autocomplete="off" spellcheck="false" placeholder="Numéro, rue et ville"></label><ul class="pil-lb" id="agence_lb" role="listbox" aria-label="Adresses trouvées" hidden></ul></div>
      <label class="f mt2">Adresse de la page Tournée (Waze)<input type="text" id="pagetour" inputmode="url" spellcheck="false" value="${esc(D.pageTournee)}"></label>
      <p class="foot-note" tabindex="0" data-tip="Page publique sans aucune donnée : les arrêts voyagent dans le lien du QR code et restent sur le téléphone.">${C.icon('info')}Page à publier une fois, sans donnée client</p></section>
    <section class="card"><div class="bandh"><h2>Questionnaire</h2><button class="btn sm" id="addq">${C.icon('ajout')}Question</button></div>
      <p class="sub">${pl(q.length, 'question')} : ${q.length - aj} de la fiche papier, ${aj} ajoutée${aj > 1 ? 's' : ''}</p>
      ${Q.map(s => `<div class="row"><div class="t"><b>${esc(s.titre || s.id)}</b></div><span class="sub">${s.qs.length}</span></div>`).join('')}</section>
    <section class="card wide"><div class="bandh"><h2>Sécurité et sauvegardes</h2></div><div class="grid g3 sec3">
      <div class="row"><div class="t"><b>Base de données</b><br><small>${esc(baseTxt)}</small></div>${basePill}</div>
      <div class="row"><div class="t"><b>Export des données</b><br><small>${window.Natif.estTauri ? 'Tout ce que tu vois, dans un fichier JSON (non chiffré)' : "Disponible dans l'appli installée"}</small></div><button class="btn sm" id="save">${C.icon('doc')}Exporter</button></div>
      <div class="row"><div class="t"><b>Journal</b><br><small>${demo ? `${C.fdate(C.rel({ j: -1 }))} : 3 comptes réattribués` : 'Tenu par le serveur à chaque modification'}</small></div></div></div></section></div>`;
}, after() { if (C.estDemo()) { const d = P.plafondEquipe(); C.fig('fig-ia', drawIA(d != null ? d : D.ia.budget)); } else chargerIA(false); } };

// ---------- Fenêtres ----------
const METIERS_ECRAN = ['Copieurs', 'Téléphonie', 'Internet', 'Informatique', 'Autre'];
const optsMetier = sel => METIERS_ECRAN.map(m => `<option value="${m}" ${m === sel ? 'selected' : ''}>${m}</option>`).join('');
const val = v => (v == null ? '' : esc(v));
const modalAffaire = o => {
  const l = o._ligne || {}, k = C.compte(o.compte), gagne = o.etape === 'Gagné';
  C.modal(`<h2>${esc(o.titre)}</h2><p class="sub">${k ? esc(k.nom) + ', ' : ''}${esc(o.metier)}</p>
  <div class="chips mt" role="group" aria-label="Étape">${D.etapes.map(([et]) => `<button type="button" class="chip" data-etape-set="${esc(et)}" data-oid="${esc(o.id)}" aria-pressed="${et === o.etape}">${esc(et)}</button>`).join('')}</div>
  <form id="opp_f" class="grid mt2" data-oid="${esc(o.id)}"><label class="f">Titre<input type="text" id="opp_titre" maxlength="200" required value="${esc(o.titre)}"></label>
    <div class="grid g2"><label class="f">Montant<span class="unit"><input type="number" id="opp_montant" min="0" step="any" value="${val(l.montant)}"><i>€</i></span></label>
      <label class="f">Métier<select id="opp_metier">${optsMetier(o.metier)}</select></label>
      <label class="f">Signature prévue<input type="date" id="opp_date" value="${val(l.date_signature_prevue)}"></label>
      <label class="f">${gagne ? 'Marge signée' : 'Marge attendue'}<span class="unit"><input type="number" id="opp_marge" step="any" value="${val(l.marge)}"><i>€</i></span></label></div>
    <div class="acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Annuler</button></div></form>
  <form id="perdue_f" class="grid mt2" data-oid="${esc(o.id)}"><div class="bandh sep"><h2>Affaire perdue ?</h2></div>
    <label class="f">Motif, facultatif<input type="text" id="opp_motif" maxlength="300" placeholder="Prix, concurrent, projet abandonné…"></label>
    <div class="acts"><button class="btn" type="submit">${C.icon('x')}Classer perdue</button></div></form>`);
};
const modalGagne = o => {
  const l = o._ligne || {}, k = C.compte(o.compte), auj = O.jourISO(), d = l.date_signature_prevue && l.date_signature_prevue <= auj ? l.date_signature_prevue : auj;
  C.modal(`<h2>Affaire gagnée</h2><p class="sub">${esc(o.titre)}${k ? ', ' + esc(k.nom) : ''}</p>
  <form id="gagne_f" class="grid mt2" data-oid="${esc(o.id)}"><div class="grid g2"><label class="f">Marge signée<span class="unit"><input type="number" id="g_marge" step="any" value="${val(l.marge)}"><i>€</i></span></label>
    <label class="f">Date de signature<input type="date" id="g_date" required value="${esc(d)}"></label></div>
    <p class="foot-note">${C.icon('info')}La marge compte dans le tableau de bord, au mois de la signature.</p>
    <div class="acts"><button class="btn pri" type="submit">${C.icon('check')}Enregistrer</button><button class="btn" type="button" data-close>Annuler</button></div></form>`);
};
const modalAffaireMarche = m => {
  const comptes = C.mesComptes().slice().sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), lie = m.lie ? comptes.find(c => c.id === m.lie) : null;
  const montant = m._ligne && m._ligne.montant_estime != null ? m._ligne.montant_estime : null;
  if (!comptes.length) return C.modal(`<h2>Nouvelle affaire</h2><p class="sub">${esc(m.titre)}</p><p class="empty mt">Aucun compte où rattacher l'affaire : crée d'abord le compte de l'acheteur (${esc(m.acheteur)}).</p>
    <div class="acts"><button class="btn pri" data-go="portefeuille" data-close>Ouvrir le portefeuille</button></div>`);
  C.modal(`<h2>Nouvelle affaire</h2><p class="sub">Appel d'offres de ${esc(m.acheteur)}</p>
  <form id="aff_f" class="grid mt2" data-marche="${esc(m.id)}"><label class="f">Compte<select id="aff_compte">${lie ? '' : '<option value="">Choisis le compte de l\'acheteur</option>'}${comptes.map(c => `<option value="${esc(c.id)}" ${lie && c.id === lie.id ? 'selected' : ''}>${esc(c.nom)}${c.ville ? ` (${esc(c.ville)})` : ''}</option>`).join('')}</select></label>
    <label class="f">Titre<input type="text" id="aff_titre" maxlength="200" required value="${esc(String(m.titre || '').slice(0, 200))}"></label>
    <div class="grid g2"><label class="f">Métier<select id="aff_metier">${optsMetier(m.metier)}</select></label>
      <label class="f">Montant estimé<span class="unit"><input type="number" id="aff_montant" min="0" step="any" value="${val(montant)}"><i>€</i></span></label></div>
    ${lie ? '' : `<p class="foot-note">${C.icon('info')}Aucun compte de ton portefeuille n'a été rapproché de « ${esc(m.acheteur)} » : choisis le bon, ou crée-le d'abord.</p>`}
    <div class="acts"><button class="btn pri" type="submit">${C.icon('ajout')}Créer l'affaire</button><button class="btn" type="button" data-close>Annuler</button></div></form>`);
};
const modalProfil = u => {
  const p = u._ligne || {}, soi = u.id === S.as, obj = P.objectifs(), def = P.plafondEquipe(), unite = C.estDemo() ? D.ia.unite : '$';
  C.modal(`<h2>${esc(u.nom)}</h2><p class="sub">${u.email ? esc(u.email) + ', ' : ''}${esc(u.statut)}</p>
  <form id="pf_f" class="grid mt2" data-id="${esc(u.id)}"><div class="grid g2">
    <label class="f">Rôle<select id="pf_role" ${soi ? 'disabled' : ''}><option value="commercial" ${p.role !== 'admin' ? 'selected' : ''}>Commercial</option><option value="admin" ${p.role === 'admin' ? 'selected' : ''}>Admin</option></select></label>
    <label class="f">Secteur<input type="text" id="pf_secteur" maxlength="60" value="${val(p.secteur)}" placeholder="Par exemple : VOS2"></label>
    <label class="f">Objectif de marge par mois<span class="unit"><input type="number" id="pf_obj" min="0" step="any" value="${val(obj[u.id])}" placeholder="${obj.defaut != null ? 'défaut : ' + nf(obj.defaut) : 'non défini'}"><i>€</i></span></label>
    <label class="f">Plafond de l'assistant par mois<span class="unit"><input type="number" id="pf_quota" min="0" step="any" value="${val(p.quota_ia_mensuel_usd)}" placeholder="${def != null ? 'défaut : ' + def.toLocaleString('fr-FR') : 'par défaut'}"><i>${unite}</i></span></label></div>
    ${soi ? `<p class="foot-note">${C.icon('info')}Ton propre rôle se change par un autre administrateur.</p>` : `<p class="foot-note">${C.icon('cadenas')}Le rôle Admin ouvre tous les comptes, après double authentification.</p>`}
    <div class="acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Annuler</button></div></form>`);
};
const modalQuestion = () => { const Q = P.questionnaire();
  C.modal(`<h2>Nouvelle question</h2><p class="sub">Elle s'ajoute à la fiche de prospection de toute l'équipe.</p>
  <form id="nq_f" class="grid mt2"><label class="f">Section<select id="nq_s">${Q.map(s => `<option value="${esc(s.id)}">${esc(s.titre)}</option>`).join('')}</select></label>
    <label class="f">Question<input type="text" id="nq_l" maxlength="200" required placeholder="Par exemple : projet de vidéoprotection ?"></label>
    <label class="f">Type de réponse<select id="nq_t"><option value="oui">Oui / non</option><option value="txt">Texte</option><option value="num">Nombre</option><option value="date">Date</option></select></label>
    <div class="acts"><button class="btn pri" type="submit" id="nq_ok">Ajouter au questionnaire</button><button class="btn" type="button" data-close>Annuler</button></div></form>`); };
const nomDe = id => (D.equipe.find(u => u.id === id) || {}).nom || 'Utilisateur';

// ---------- Glisser-déposer du pipeline (souris) ; au clavier, Entrée sur une carte ouvre l'affaire ----------
let glisse = null;
const deplacer = (o, etape) => { if (etape === 'Gagné') return modalGagne(o); ecrire(() => P.changerEtape(o.id, etape), `« ${o.titre} » passe en ${etape}`); };
document.addEventListener('dragstart', e => { const k = e.target.closest && e.target.closest('.kc'); if (!k) return; glisse = k.dataset.oppId; e.dataTransfer.setData('text/plain', glisse); e.dataTransfer.effectAllowed = 'move'; k.classList.add('drag'); });
document.addEventListener('dragend', e => { const k = e.target.closest && e.target.closest('.kc'); if (k) k.classList.remove('drag'); glisse = null; document.querySelectorAll('.col.over').forEach(c => c.classList.remove('over')); });
document.addEventListener('dragover', e => { if (!glisse) return; const c = e.target.closest && e.target.closest('.kan .col'); if (!c) return; e.preventDefault(); document.querySelectorAll('.col.over').forEach(x => x !== c && x.classList.remove('over')); c.classList.add('over'); });
document.addEventListener('drop', e => { if (!glisse) return; const c = e.target.closest && e.target.closest('.kan .col'); if (!c) return; e.preventDefault(); c.classList.remove('over');
  const o = D.opps.find(x => x.id === glisse); glisse = null; if (o && o.etape !== c.dataset.etape) deplacer(o, c.dataset.etape); });

// ---------- Recherche de l'adresse de l'agence (API Adresse, au clavier ou à la souris) ----------
let agRes = [], agSel = -1, agVide = false;
const agCherche = window.Adresses ? window.Adresses.chercheur(250) : null;
const agAfficher = () => { const lb = C.$('#agence_lb'), inp = C.$('#agence_q'); if (!lb || !inp) return;
  lb.innerHTML = agRes.length ? agRes.map((r, i) => `<li role="option" id="agence_o${i}" class="pil-o" data-i="${i}" aria-selected="${i === agSel}">${esc(r.label)}</li>`).join('')
    : agVide ? '<li class="pil-vide" role="presentation">Aucune adresse trouvée (ou pas de réseau).</li>' : '';
  lb.hidden = !agRes.length && !agVide; inp.setAttribute('aria-expanded', String(agRes.length > 0));
  if (agSel >= 0) inp.setAttribute('aria-activedescendant', 'agence_o' + agSel); else inp.removeAttribute('aria-activedescendant'); };
const agFermer = () => { agRes = []; agSel = -1; agVide = false; agAfficher(); };
const choisirAgence = i => { const r = agRes[i]; if (!r) return; const inp = C.$('#agence_q');
  ecrire(() => P.definirAgence(r), `Adresse de l'agence enregistrée : ${r.label}`, () => { if (inp) { inp.value = ''; inp.blur(); } agFermer(); }); };
document.addEventListener('input', e => {
  if (e.target.id !== 'agence_q' || !agCherche) return;
  const q = e.target.value;
  if (q.trim().length < 3) { agCherche(''); agFermer(); return; }
  agCherche(q).then(r => { if (r === null) return; agRes = (r || []).slice(0, 6); agSel = -1; agVide = !agRes.length; agAfficher(); }, () => { agRes = []; agSel = -1; agVide = true; agAfficher(); });
});
document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('#agence_lb')) e.preventDefault(); });
document.addEventListener('focusout', e => { if (e.target.id === 'agence_q') setTimeout(() => { const a = document.activeElement; if (!a || a.id !== 'agence_q') agFermer(); }, 150); });
document.addEventListener('keydown', e => {
  if (e.target.id === 'agence_q') {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && agRes.length) { e.preventDefault(); agSel = e.key === 'ArrowDown' ? (agSel < agRes.length - 1 ? agSel + 1 : 0) : (agSel > 0 ? agSel - 1 : agRes.length - 1); agAfficher(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (agRes.length) choisirAgence(agSel >= 0 ? agSel : 0); }
    else if (e.key === 'Escape') agFermer();
    return;
  }
  const k = e.target.closest && e.target.closest('.kc'); if (!k || e.key !== 'Enter' || e.target.closest('a')) return;
  const o = D.opps.find(x => x.id === k.dataset.oppId); if (o) { e.preventDefault(); modalAffaire(o); }
});

// ---------- Clics ----------
document.addEventListener('click', e => {
  const k = e.target.closest && e.target.closest('.kc');
  if (k && !e.target.closest('a')) { const o = D.opps.find(x => x.id === k.dataset.oppId); if (o) modalAffaire(o); return; }
  const t = e.target.closest && e.target.closest('button, .pil-o'); if (!t) return;
  if (t.classList.contains('pil-o')) { choisirAgence(+t.dataset.i); return; }
  if (t.dataset.twin) { const f = C.$('#' + t.dataset.twin), tb = C.$('#t-' + t.dataset.twin); if (!f || !tb) return; const on = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', on); f.hidden = on; tb.hidden = !on; t.lastChild.textContent = on ? 'Graphique' : 'Tableau'; }
  if (t.dataset.etapeSet) { const o = D.opps.find(x => x.id === t.dataset.oid), et = t.dataset.etapeSet; if (!o) return;
    if (et === 'Gagné') modalGagne(o); else if (et === o.etape) C.close(); else ecrire(() => P.changerEtape(o.id, et), `« ${o.titre} » passe en ${et}`, () => C.close()); }
  if (t.dataset.opp) { const m = D.marches.find(x => x.id === t.dataset.opp); if (m) modalAffaireMarche(m); else C.toast("Appel d'offres introuvable"); }
  if (t.dataset.valider) { const id = t.dataset.valider; ecrire(() => P.validerProfil(id), `Compte de ${nomDe(id)} validé : il peut se connecter`); }
  if (t.dataset.bloquer) { const id = t.dataset.bloquer;
    C.modal(`<h2>Bloquer ${esc(nomDe(id))} ?</h2><p class="mt">Son accès est coupé et la copie locale de ses données est effacée à sa prochaine connexion. Tu pourras le réactiver.</p>
      <div class="acts"><button class="btn pri" data-bloquerok="${esc(id)}">${C.icon('cadenas')}Bloquer</button><button class="btn" data-close>Annuler</button></div>`); }
  if (t.dataset.bloquerok) { const id = t.dataset.bloquerok; ecrire(() => P.bloquerProfil(id), `${nomDe(id)} bloqué : accès coupé, copie locale effacée à sa prochaine connexion`, () => C.close()); }
  if (t.dataset.reactiver) { const id = t.dataset.reactiver; ecrire(() => P.reactiverProfil(id), `${nomDe(id)} réactivé`); }
  if (t.dataset.profil) { const u = D.equipe.find(x => x.id === t.dataset.profil); if (u) modalProfil(u); }
  if (t.id === 'ia_maj') { C.toast('Dépenses relues'); chargerIA(true); }
  if (t.id === 'save') {
    if (!window.Natif.estTauri) C.toast("Export des données : disponible dans l'appli installée");
    else P.exporter().then(chemin => { if (chemin) C.toast('Données exportées'); }).catch(echec);
  }
  if (t.id === 'majtarifs') {
    if (C.tarifs && typeof C.tarifs.ouvrirImport === 'function') Promise.resolve().then(() => C.tarifs.ouvrirImport()).catch(echec);
    else C.toast(C.estDemo() ? "Dans l'appli : choisis les fichiers TARIFS, les prix sont relus et comparés avant d'être appliqués" : 'Mise à jour des tarifs : bientôt disponible');
  }
  if (t.id === 'logo') C.toast("Dans l'appli : choisis l'image du logo (PNG ou SVG)");
  if (t.id === 'addq') modalQuestion();
});

// ---------- Formulaires des fenêtres ----------
document.addEventListener('submit', e => {
  const f = e.target, v = s => { const el = C.$(s); return el ? el.value : ''; };
  if (!f || !['opp_f', 'perdue_f', 'gagne_f', 'aff_f', 'pf_f', 'nq_f'].includes(f.id)) return;
  e.preventDefault();
  // Un nombre mal saisi se lit comme un champ vide : on le signale au lieu d'effacer la valeur.
  const mauvais = [...f.querySelectorAll('input[type="number"]')].find(x => x.validity && x.validity.badInput);
  if (mauvais) { C.toast('Nombre illisible : corrige le champ'); mauvais.focus(); return; }
  const o = f.dataset.oid ? D.opps.find(x => x.id === f.dataset.oid) : null, titre = o ? o.titre : '';
  if (f.id === 'opp_f') ecrire(() => P.modifierAffaire(f.dataset.oid, { titre: v('#opp_titre'), montant: v('#opp_montant'), metier: v('#opp_metier'), date: v('#opp_date'), marge: v('#opp_marge') }), 'Affaire enregistrée', () => C.close());
  if (f.id === 'perdue_f') ecrire(() => P.perdre(f.dataset.oid, v('#opp_motif')), `« ${titre} » classée perdue`, () => C.close());
  if (f.id === 'gagne_f') ecrire(() => P.gagner(f.dataset.oid, { marge: v('#g_marge'), date: v('#g_date') }), `« ${titre} » gagnée : bravo !`, () => C.close());
  if (f.id === 'aff_f') ecrire(() => P.creerAffaire({ compteId: v('#aff_compte'), titre: v('#aff_titre'), metier: v('#aff_metier'), montant: v('#aff_montant'), marcheId: f.dataset.marche }), 'Affaire créée dans le pipeline', () => C.close());
  if (f.id === 'pf_f') { const role = C.$('#pf_role'), champs = { secteur: v('#pf_secteur'), quota: v('#pf_quota'), objectif: v('#pf_obj') };
    if (role && !role.disabled) champs.role = role.value;
    ecrire(() => P.modifierProfil(f.dataset.id, champs), `Profil de ${nomDe(f.dataset.id)} enregistré`, () => C.close()); }
  // En démonstration, la question apparaît aussi tout de suite dans la fiche (window.Q), comme dans la maquette.
  if (f.id === 'nq_f') ecrire(() => P.ajouterQuestion({ section: v('#nq_s'), libelle: v('#nq_l'), type: v('#nq_t') }), 'Question ajoutée au questionnaire', r => {
    if (C.estDemo() && r && Array.isArray(window.Q)) { const s = window.Q.find(x => x.id === r.section); if (s && !s.qs.some(x => x.id === r.question.id)) s.qs.push(O.copie(r.question)); }
    C.close(); });
});

// ---------- Réglages saisis dans l'administration ----------
document.addEventListener('change', e => {
  const el = e.target, v = el.value;
  if (['margecible', 'plafond', 'objdefaut'].includes(el.id) && el.validity && el.validity.badInput) { C.toast('Nombre illisible : corrige le champ'); return; }
  if (el.id === 'margecible') ecrire(() => P.definirMargeCible(v), () => `Marge visée : ${P.margeCible().toLocaleString('fr-FR')} %`, null, () => { const m = P.margeCible(); el.value = m == null ? '' : m; });
  if (el.id === 'plafond') { const u = C.estDemo() ? D.ia.unite : '$';
    ecrire(() => P.definirPlafondIA(v), () => (vide(v) ? "Plafond de l'assistant : valeur par défaut" : `Plafond de l'assistant : ${P.plafondEquipe().toLocaleString('fr-FR')} ${u} par mois et par personne`), null, () => { const d = P.plafondEquipe(); el.value = d == null ? '' : d; }); }
  if (el.id === 'objdefaut') ecrire(() => P.definirObjectif('defaut', v), () => (vide(v) ? 'Objectif par défaut retiré' : `Objectif par défaut : ${C.eur(P.objectifs().defaut)} de marge par mois`), null, () => { const d = P.objectifs().defaut; el.value = d == null ? '' : d; });
  if (el.id === 'pagetour') ecrire(() => P.definirPageTournee(v), vide(v) ? 'Page Tournée par défaut rétablie' : 'Adresse de la page Tournée enregistrée', null, () => { el.value = D.pageTournee; });
});
}
