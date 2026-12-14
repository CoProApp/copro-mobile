{
const C = window.Copro, S = C.S, esc = C.esc, O = window.Outils, V = window.Vue;
const St = () => window.Store;
const cap = s => s.replace(/^./, x => x.toUpperCase());
const hm = m => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}`;
const minutes = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const ilya = j => j === 0 ? "aujourd'hui" : j === -1 ? 'hier' : `il y a ${-j} j`;
// Texte d'une donnée affichée (une analyse IA peut contenir autre chose qu'une chaîne).
const txt = v => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
// Jours ouvrés restants dans le mois, après aujourd'hui (fériés fixes retirés).
// Pâques (algorithme de Meeus) : lundi de Pâques, Ascension et lundi de Pentecôte en découlent.
const paques = a => { const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), h = Math.floor((c - g + 1) / 3),
  i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451), x = i + m - 7 * n + 114;
  return new Date(a, Math.floor(x / 31) - 1, (x % 31) + 1); };
const feriesDe = a => { const p = paques(a); return ['1-1', '5-1', '5-8', '7-14', '8-15', '11-1', '11-11', '12-25', ...[1, 39, 50].map(j => { const x = new Date(a, p.getMonth(), p.getDate() + j); return `${x.getMonth() + 1}-${x.getDate()}`; })]; };
const joursOuvres = () => { const d = new Date(), fin = new Date(d.getFullYear(), d.getMonth() + 1, 0), feries = feriesDe(d.getFullYear()); let n = 0;
  for (let x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); x <= fin; x.setDate(x.getDate() + 1)) { const w = x.getDay(); if (w > 0 && w < 6 && !feries.includes(`${x.getMonth() + 1}-${x.getDate()}`)) n++; } return n; };
// Marge et activité : les siennes pour un commercial, celles de l'équipe pour l'admin.
C.margeDe = () => { const ids = Object.keys(D.marge).filter(C.voit), l = ids.map(id => D.marge[id]).filter(Boolean);
  return { objectif: l.reduce((s, m) => s + m.objectif, 0), mois: l[0] ? l[0].mois.map((_, i) => l.reduce((s, m) => s + m.mois[i], 0)) : new Array(12).fill(0) }; };
C.activiteDe = () => { const ids = Object.keys(D.activite).filter(C.voit), l = ids.map(id => D.activite[id]).filter(Boolean), som = k => l[0] ? l[0][k].map((_, i) => l.reduce((s, a) => s + a[k][i], 0)) : new Array(8).fill(0);
  return { rdv: som('rdv'), fiches: som('fiches'), km: som('km') }; };

// ---------- Enregistrements ----------
// Fonctions sans affichage, appelées par les écrans terrain et par tests-terrain.js. Tout passe par le Store
// (cache local, file d'envoi) : hors connexion, la modification attend le réseau.
const T = C.terrain = C.terrain || {};
const vide = v => v == null || String(v).trim() === '';
const net = (v, max) => (vide(v) ? null : String(v).trim().replace(/\s+/g, ' ').slice(0, max));
const CP = /^[0-9][0-9AB][0-9]{3}$/, SIRET = /^[0-9]{14}$/, EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const erreur = (message, champ) => Object.assign(new Error(message), { champ });
const enLigne = () => !S.offline && C.etat().enLigne !== false && navigator.onLine !== false;
// Droits (règles RLS) : le commercial modifie ses comptes, l'administrateur (double authentification validée) tous.
const peutModifier = c => !!c && C.peutModifierOwner(c.owner);
T.peutModifier = peutModifier;
T.feries = feriesDe;
// Message après une écriture ; hors connexion, elle part au retour du réseau.
const dit = msg => C.toast(enLigne() ? msg : `${msg} (hors-ligne : part au retour du réseau)`);
const echec = err => { console.error(err); C.toast(err && err.message ? err.message : "L'enregistrement n'a pas abouti"); };
T.dit = dit;

// Nom simplifié pour repérer les doublons, comme normaliser_nom() côté serveur : sans accents, espaces ni ponctuation.
T.normNom = s => String(s || '').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/æ/g, 'ae').replace(/Æ/g, 'AE')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// Formulaire -> colonnes de comptes (seulement les champs donnés). Vide -> null ; mêmes contrôles que la base.
T.colonnesCompte = f => {
  const l = {}, TYPES = V.LIBELLES.TYPES, STATUTS = V.LIBELLES.STATUTS;
  l.nom = net(f.nom, 200); if (!l.nom) throw erreur('Donne le nom de la structure.', 'nom');
  if ('type' in f) l.type = TYPES[f.type] ? f.type : 'autre';
  if ('statut' in f) l.statut = STATUTS[f.statut] ? f.statut : 'prospect';
  [['adresse', 200], ['ville', 120], ['telephone', 40], ['horaires', 300], ['effectif', 60]].forEach(([k, n]) => { if (k in f) l[k] = net(f[k], n); });
  if ('code_postal' in f) { const v = vide(f.code_postal) ? null : String(f.code_postal).replace(/\s/g, '').toUpperCase(); if (v && !CP.test(v)) throw erreur('Le code postal compte 5 caractères, par exemple 88130 ou 2A004.', 'code_postal'); l.code_postal = v; }
  if ('siret' in f) { const v = vide(f.siret) ? null : String(f.siret).replace(/\s/g, ''); if (v && !SIRET.test(v)) throw erreur('Le SIRET compte 14 chiffres.', 'siret'); l.siret = v; }
  if ('email' in f) { const v = net(f.email, 200); if (v && !EMAIL.test(v)) throw erreur('Adresse e-mail incomplète.', 'email'); l.email = v; }
  if ('site_web' in f) { let v = net(f.site_web, 300); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v; l.site_web = v; }
  if ('ne_pas_contacter' in f) { l.ne_pas_contacter = !!f.ne_pas_contacter; l.ne_pas_contacter_motif = l.ne_pas_contacter ? net(f.ne_pas_contacter_motif, 300) : null; }
  if ('population' in f) { const v = vide(f.population) ? null : Number(String(f.population).replace(/\s/g, '')); if (v != null && !(Number.isInteger(v) && v >= 0)) throw erreur("Le nombre d'habitants est un nombre entier.", 'population'); l.population = v; }
  return l;
};
// Position d'un compte (API Adresse) : en production et en ligne seulement. undefined = pas tenté, null = adresse non trouvée.
const geocoder = async l => {
  if (C.estDemo() || !enLigne() || !window.Adresses || !(l.adresse || l.ville || l.code_postal)) return undefined;
  const ctrl = new AbortController(), minuteur = setTimeout(() => ctrl.abort(), 8000);
  try { return await window.Adresses.geocoder({ adresse: l.adresse, cp: l.code_postal, ville: l.ville }, { signal: ctrl.signal }); } catch (e) { return null; } finally { clearTimeout(minuteur); }
};
const position = g => ({ lat: g ? g.lat : null, lon: g ? g.lon : null });
const insee = g => (g && CP.test(g.citycode || '') ? g.citycode : null);

// Nouveau compte : propriétaire = moi, secteur de mon profil, position si l'adresse est trouvée.
T.creerCompte = async f => {
  const p = St().etat().profil;
  const ligne = { ...T.colonnesCompte({ type: 'mairie', statut: 'prospect', ...f }), owner: S.as || undefined, secteur: p && p.secteur ? p.secteur : null };
  const g = await geocoder(ligne);
  if (g) Object.assign(ligne, position(g), { code_insee: insee(g) });
  return { ligne: await St().enregistrer('comptes', ligne), localise: !!g, tente: g !== undefined };
};
// Modification : seules les colonnes changées partent. Adresse changée : nouvelle position (hors connexion, plus de position).
T.modifierCompte = async (id, f) => {
  const avant = St().ligne('comptes', id); if (!avant) throw erreur('Compte introuvable.');
  const l = T.colonnesCompte(f), ligne = { id: String(id), ...l };
  const change = k => k in l && (l[k] || null) !== (avant[k] || null);
  const adresse = ['adresse', 'code_postal', 'ville'].some(change);
  let g;
  if (adresse) {
    g = await geocoder({ ...avant, ...l });
    if (g || !C.estDemo()) Object.assign(ligne, position(g));
    if (g) ligne.code_insee = insee(g); else if (!C.estDemo() && (change('code_postal') || change('ville'))) ligne.code_insee = null;
  }
  return { ligne: await St().enregistrer('comptes', ligne), adresse, localise: !!g, tente: g !== undefined };
};
T.localiser = async id => {
  const l = St().ligne('comptes', id); if (!l) throw erreur('Compte introuvable.');
  const g = await geocoder(l);
  return g ? St().enregistrer('comptes', { id: String(id), ...position(g), code_insee: insee(g) || l.code_insee || null }) : null;
};

// Doublons sur ce poste : même SIRET, ou même nom simplifié dans le même code postal (ou sans code postal connu).
T.doublonsLocaux = l => {
  const n = T.normNom(l.nom), voit = C.voit;
  if (!n && !l.siret) return [];
  return St().lignes('comptes').filter(x => (l.siret && x.siret === l.siret) || (n && T.normNom(x.nom) === n && (!l.code_postal || !x.code_postal || x.code_postal === l.code_postal)))
    .slice(0, 5).map(x => { const aMoi = String(x.owner || '') === String(S.as || '');
      return { compte_id: aMoi || voit(x.owner) ? String(x.id) : null, nom: x.nom, ville: x.ville || '', est_a_moi: aMoi, suivi_par: C.nomUser(x.owner) || 'un collègue', siret: !!(l.siret && x.siret === l.siret) }; });
};
const rpcDoublon = args => Promise.race([window.Supa.rpc('chercher_doublon_compte', { p_siret: null, p_nom: null, p_code_postal: null, ...args }),
  new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('Serveur trop lent'), { statut: 0 })), 8000))]);
// En ligne : le serveur cherche dans les comptes de toute l'équipe (rpc chercher_doublon_compte), complété par les
// comptes créés sur ce poste et pas encore envoyés. Hors connexion ou serveur injoignable : ce poste seulement.
T.doublons = async f => {
  const l = { nom: net(f.nom, 200), code_postal: vide(f.code_postal) ? null : String(f.code_postal).replace(/\s/g, '').toUpperCase(), siret: vide(f.siret) ? null : String(f.siret).replace(/\s/g, '') };
  const locaux = T.doublonsLocaux(l);
  if (C.estDemo()) return { liste: locaux, serveur: false };
  if (!enLigne() || !window.Supa || !window.Supa.configure) return { liste: locaux, serveur: false, horsLigne: true };
  try {
    const [parNom, parSiret] = await Promise.all([l.nom && l.code_postal ? rpcDoublon({ p_nom: l.nom, p_code_postal: l.code_postal }) : [], l.siret ? rpcDoublon({ p_siret: l.siret }) : []]);
    const liste = [];
    const ajouter = (x, siret) => {
      const k = x.compte_id ? 'id:' + x.compte_id : `nom:${T.normNom(x.nom)}|${x.ville || ''}|${x.suivi_par || ''}`, d = liste.find(y => y.k === k);
      if (d) { d.siret = d.siret || siret; return; }
      liste.push({ k, compte_id: x.compte_id ? String(x.compte_id) : null, nom: x.nom || '', ville: x.ville || '', est_a_moi: !!x.est_a_moi, suivi_par: x.suivi_par || 'un collègue', siret });
    };
    (Array.isArray(parNom) ? parNom : []).forEach(x => ajouter(x, false));
    (Array.isArray(parSiret) ? parSiret : []).forEach(x => ajouter(x, true));
    locaux.forEach(x => ajouter(x, x.siret));
    return { liste: liste.slice(0, 5).map(({ k, ...x }) => x), serveur: true };
  } catch (err) { console.warn('Doublons : vérification sur ce poste seulement', err.message); return { liste: locaux, serveur: false, erreur: err.message }; }
};

// Contacts
T.colonnesContact = f => {
  const l = { civilite: ['Mme', 'M.'].includes(f.civilite) ? f.civilite : null, prenom: net(f.prenom, 80), nom: net(f.nom, 120), fonction: net(f.fonction, 120), telephone: net(f.telephone, 40), email: net(f.email, 200) };
  if (!l.nom) throw erreur('Donne au moins le nom du contact.', 'nom');
  if (l.email && !EMAIL.test(l.email)) throw erreur('Adresse e-mail incomplète.', 'email');
  if ('mobile' in f) l.mobile = net(f.mobile, 40); // saisi au phoning (la fiche contact ne le propose pas encore)
  if ('ne_pas_contacter' in f) l.ne_pas_contacter = !!f.ne_pas_contacter;
  return l;
};
T.enregistrerContact = async (compteId, f, id) => {
  const l = T.colonnesContact(f);
  if (id) {
    const avant = St().ligne('contacts', id); if (!avant) throw erreur('Contact introuvable.');
    // Opposition à la prospection (RGPD) : la date est gardée tant qu'elle dure.
    if ('ne_pas_contacter' in l) l.opposition_le = l.ne_pas_contacter ? (avant.ne_pas_contacter && avant.opposition_le ? avant.opposition_le : O.jourISO()) : null;
    return St().enregistrer('contacts', { id: String(id), ...l });
  }
  if (!St().ligne('comptes', compteId)) throw erreur('Compte introuvable.');
  const premier = !St().par('contacts', 'compte_id', compteId).length;
  if (l.ne_pas_contacter) l.opposition_le = O.jourISO();
  return St().enregistrer('contacts', { compte_id: String(compteId), ...l, principal: premier, source: "Saisie dans Co'Pro" });
};
T.supprimerContact = id => St().supprimer('contacts', String(id));

T.relanceFaite = id => St().enregistrer('relances', { id: String(id), faite: true, faite_le: O.maintenantISO() });

// Échanges, relances, rendez-vous et contrats saisis depuis la page d'un compte : mêmes contrôles que la base
// (types, statuts et métiers permis, fin après le début, montants positifs). Validation complète avant toute écriture.
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const TYPES_ECHANGE = ['appel', 'email', 'visite', 'rdv', 'courrier', 'salon', 'note'];
const STATUTS_RDV = ['prevu', 'fait', 'annule', 'reporte'];
const METIERS_CONTRAT = ['copieurs', 'telephonie', 'internet', 'mobile', 'informatique', 'autre'];
const PERIODES = ['mois', 'trimestre', 'semestre', 'annee'];
const long = (v, max) => (vide(v) ? null : String(v).trim().slice(0, max));
const leCompte = id => {
  const c = vide(id) ? null : St().ligne('comptes', id); if (!c || c.deleted_at) throw erreur('Compte introuvable.');
  if (!C.peutModifierOwner(c.owner)) throw erreur(C.voit(c.owner) ? 'Tu peux consulter ce compte, pas le modifier : demande à ton administrateur.' : "Ce compte n'est pas dans ton portefeuille.");
  return c;
};
const leContact = (compteId, id) => {
  if (vide(id)) return null;
  const k = St().ligne('contacts', id);
  if (!k || k.deleted_at || String(k.compte_id) !== String(compteId)) throw erreur("Ce contact n'est pas dans ce compte.", 'contact');
  return String(k.id);
};
const leJour = (v, champ, quoi) => { if (vide(v)) return null; if (!JOUR.test(v) || isNaN(new Date(`${v}T12:00:00`))) throw erreur(`${quoi} illisible.`, champ); return v; };
T.colonnesRelance = (compteId, f) => {
  const motif = net(f.motif, 500); if (!motif) throw erreur('Dis pourquoi relancer.', 'motif');
  const echeance = leJour(f.echeance, 'echeance', 'Date de relance'); if (!echeance) throw erreur('Choisis le jour de la relance.', 'echeance');
  if (O.joursEntre(echeance) < 0) throw erreur('La relance tombe dans le passé.', 'echeance');
  return { compte_id: String(compteId), echeance, motif };
};
T.prevoirRelance = async (compteId, f) => { leCompte(compteId); return St().enregistrer('relances', T.colonnesRelance(compteId, f)); };
// Relance reportée : nouveau jour (pas dans le passé), motif éventuellement reformulé.
T.reporterRelance = async (id, f) => {
  const r = St().ligne('relances', id);
  if (!r || r.deleted_at || r.faite) throw erreur('Relance introuvable ou déjà faite.');
  leCompte(r.compte_id);
  const col = T.colonnesRelance(r.compte_id, { motif: f.motif == null ? r.motif : f.motif, echeance: f.echeance });
  return St().enregistrer('relances', { id: String(id), echeance: col.echeance, motif: col.motif });
};
// Premier jour ouvré (ni week-end ni férié) à partir de dans n jours.
T.jourOuvre = (n, depuis = new Date()) => {
  const d = new Date(depuis.getFullYear(), depuis.getMonth(), depuis.getDate() + n, 12);
  while (d.getDay() === 0 || d.getDay() === 6 || feriesDe(d.getFullYear()).includes(`${d.getMonth() + 1}-${d.getDate()}`)) d.setDate(d.getDate() + 1);
  return O.jourISO(d);
};
T.noterEchange = async (compteId, f) => {
  leCompte(compteId);
  const texte = long(f.texte, 4000); if (!texte) throw erreur("Écris ce qui s'est dit, même en deux mots.", 'texte');
  const jour = leJour(f.date, 'date', 'Date');
  if (jour && O.joursEntre(jour) > 0) throw erreur("Un échange se note une fois passé : pour plus tard, prévois une relance ou un rendez-vous.", 'date');
  // Aujourd'hui : l'heure de la saisie ; un jour passé : midi, faute de mieux.
  const quand = jour && O.joursEntre(jour) < 0 ? new Date(`${jour}T12:00:00`) : new Date();
  const ligne = { compte_id: String(compteId), type: TYPES_ECHANGE.includes(f.type) ? f.type : 'note', date_interaction: quand.toISOString(), texte, contact_id: leContact(compteId, f.contact) };
  const relance = f.relance ? T.colonnesRelance(compteId, f.relance) : null;
  const r = await St().enregistrer('interactions', ligne);
  if (relance) await St().enregistrer('relances', relance);
  return r;
};
T.enregistrerRdv = async (compteId, f, id) => {
  leCompte(compteId);
  const avant = id ? St().ligne('rdv', id) : null; if (id && (!avant || avant.deleted_at)) throw erreur('Rendez-vous introuvable.');
  const jour = leJour(f.date, 'date', 'Date'); if (!jour) throw erreur('Choisis le jour du rendez-vous.', 'date');
  if (vide(f.heure) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(f.heure).slice(0, 5))) throw erreur("Choisis l'heure du rendez-vous.", 'heure');
  const debut = new Date(`${jour}T${String(f.heure).slice(0, 5)}:00`);
  const duree = vide(f.duree) ? 60 : Number(f.duree);
  if (!Number.isInteger(duree) || duree < 5 || duree > 720) throw erreur('La durée va de 5 minutes à 12 heures.', 'duree');
  const ligne = { debut: debut.toISOString(), duree_minutes: duree, objet: net(f.objet, 200) || 'Rendez-vous', lieu: net(f.lieu, 300), contact_id: leContact(compteId, f.contact) };
  if ('statut' in f) ligne.statut = STATUTS_RDV.includes(f.statut) ? f.statut : 'prevu';
  if ('compte_rendu' in f) ligne.compte_rendu = long(f.compte_rendu, 4000);
  return St().enregistrer('rdv', id ? { id: String(id), ...ligne } : { compte_id: String(compteId), statut: 'prevu', ...ligne });
};
T.supprimerRdv = id => St().supprimer('rdv', String(id));
// Fin d'un contrat : début + durée, la veille du même jour (du 1er mars 2024 sur 36 mois au 28 février 2027).
T.finContrat = (debut, mois) => { const [a, m, j] = debut.split('-').map(Number); return O.jourISO(new Date(a, m - 1 + mois, j - 1)); };
T.colonnesContrat = f => {
  const l = { metier: METIERS_CONTRAT.includes(f.metier) ? f.metier : 'autre', est_notre_contrat: !!f.est_notre_contrat };
  l.prestataire = l.est_notre_contrat ? null : net(f.prestataire, 120);
  l.detail = net(f.detail, 300);
  l.debut = leJour(f.debut, 'debut', 'Date de début');
  l.fin = leJour(f.fin, 'fin', 'Date de fin');
  if (vide(f.duree_mois)) l.duree_mois = null;
  else { const n = Number(f.duree_mois); if (!Number.isInteger(n) || n <= 0 || n > 240) throw erreur('La durée se compte en mois entiers, de 1 à 240.', 'duree_mois'); l.duree_mois = n; }
  if (!l.fin && l.debut && l.duree_mois) l.fin = T.finContrat(l.debut, l.duree_mois);
  if (l.debut && l.fin && l.fin < l.debut) throw erreur('La fin tombe avant le début.', 'fin');
  if (vide(f.loyer)) l.loyer = null;
  else { const n = Number(String(f.loyer).replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(n) || n < 0) throw erreur('Le loyer est un montant positif.', 'loyer'); l.loyer = Math.round(n * 100) / 100; }
  l.periodicite = l.loyer != null && PERIODES.includes(f.periodicite) ? f.periodicite : null;
  l.notes = long(f.notes, 2000);
  return l;
};
T.enregistrerContrat = async (compteId, f, id) => {
  leCompte(compteId);
  const l = T.colonnesContrat(f);
  if (id) { const avant = St().ligne('contrats', id); if (!avant || avant.deleted_at) throw erreur('Contrat introuvable.'); return St().enregistrer('contrats', { id: String(id), ...l }); }
  return St().enregistrer('contrats', { compte_id: String(compteId), ...l, source: "Saisie dans Co'Pro" });
};
T.supprimerContrat = id => St().supprimer('contrats', String(id));

// Réattribution, vers un utilisateur actif : administrateur, ou personne qui peut modifier les comptes de l'ancien et
// du nouveau suivi (visibilité réglée dans Administration), double authentification validée (aal2).
T.reattribuer = async (id, owner) => {
  const e = St().etat(), c0 = St().ligne('comptes', id), mod = o => e.modifTout || (e.ownersModif || []).includes(String(o || ''));
  if (!c0) throw erreur('Compte introuvable.');
  if (e.aal !== 'aal2' || !mod(c0.owner) || !mod(owner)) throw erreur('Réattribution réservée à un administrateur, ou à qui peut modifier les comptes des deux personnes (double authentification validée).');
  if (!D.equipe.some(u => u.id === String(owner) && u.statut === 'actif')) throw erreur('Cet utilisateur n\'est pas actif.');
  return St().enregistrer('comptes', { id: String(id), owner: String(owner) });
};

// Rendu d'un écran déjà affiché (données relues après un enregistrement) : le focus revient sur le même contrôle.
const ATTRS_FOCUS = ['data-q', 'data-v', 'data-sec', 'data-fait', 'data-f', 'data-compte', 'data-contact', 'data-voirfiche', 'data-print'];
let focusNote = null;
T.noterFocus = ecran => {
  focusNote = null;
  const a = document.activeElement;
  if (!a || a === document.body || !a.closest || !a.closest('#view') || !document.querySelector(`#view [data-ecran="${ecran}"]`)) return;
  const sel = a.id ? '#' + CSS.escape(a.id) : ATTRS_FOCUS.filter(n => a.hasAttribute(n)).map(n => `[${n}="${CSS.escape(a.getAttribute(n))}"]`).join('');
  if (sel) focusNote = { ecran, sel: a.id ? sel : a.tagName.toLowerCase() + sel };
};
T.rendreFocus = ecran => { const f = focusNote; focusNote = null; if (!f || f.ecran !== ecran) return; const el = document.querySelector('#view ' + f.sel); if (el) el.focus({ preventScroll: true }); };

// ---------- Frise des échéances (partagée avec l'écran Échéances) ----------
// Une ligne par contrat sur H mois à partir d'aujourd'hui : fenêtre d'approche (18 à 6 mois avant la fin) et date de fin.
// Le nom d'un contrat (prestataire) devient un bouton qui l'ouvre quand on peut le modifier (page du compte).
const lienContrat = k => `<button type="button" class="nom-lien" data-contrat="${esc(k.id)}" aria-haspopup="dialog" aria-label="Modifier le contrat ${esc(k.type.toLowerCase())} ${k.prestataire === 'Nous' ? 'chez nous' : 'chez ' + esc(k.prestataire)}">${esc(k.prestataire)}</button>`;
C.frise = (items, H = 24, avecCompte = true, modifiable = false) => {
  const pas = H > 12 ? 3 : 2, ticks = Array.from({ length: Math.floor(H / pas) + 1 }, (_, i) => i * pas);
  const pc = m => Math.max(0, Math.min(H, m)) / H * 100;
  return `<div class="tl"><div class="tl-axis" aria-hidden="true"><span></span><div>${ticks.map(m => `<span style="left:${pc(m)}%">${C.rel({ m }).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })}</span>`).join('')}</div></div>
    ${items.map(x => { const m = C.mois(x.d), p = pc(m), w0 = pc(m - 18), w1 = pc(m - 6), mc = C.mc(x.k.type), hors = m > H;
      return `<div class="tl-row"><div class="tl-l"><span class="met ${mc}">${esc(x.k.type)}</span>${avecCompte ? `<a href="#" data-compte="${esc(x.c.id)}"><b>${esc(x.c.nom)}</b></a>` : modifiable ? lienContrat(x.k) : `<b>${esc(x.k.prestataire)}</b>`}<small>${esc(avecCompte ? x.k.prestataire : x.k.detail)}</small></div>
        <div class="tl-t">${ticks.map(t => `<i class="tl-g" style="left:${pc(t)}%"></i>`).join('')}${w1 > w0 ? `<i class="tl-win" style="left:${w0}%;width:${w1 - w0}%" data-tip="Période idéale pour l'approcher : de 18 à 6 mois avant la fin du contrat"></i>` : ''}
        ${hors ? `<span class="tl-hors">fin le ${C.fdate(x.d)} ›</span>` : `<i class="tl-end ${mc} ${m <= 6 ? 'urg' : ''}" style="left:${p}%" tabindex="0" data-tip="${esc(x.k.type)} ${x.k.prestataire === 'Nous' ? 'chez nous' : 'chez ' + esc(x.k.prestataire)}\nFin le ${C.fdate(x.d)}${m < 0 ? ' (dépassée)' : ` (dans ${m} mois)`}"></i><span class="tl-d" style="left:${p}%">${m < 0 ? 'dépassée' : C.fmois(x.d)}</span>`}</div></div>`; }).join('')}</div>`;
};

// ---------- Ma journée ----------
// Départ et retour : en démonstration les heures de la maquette ; sinon calculés depuis les trajets (55 km/h, 10 min de marge).
// Arrêts du jour : rendez-vous, plus les visites de la tournée préparée pour aujourd'hui (heure d'arrivée estimée).
const arretsDuJour = () => {
  const rdvs = D.rdv.map(r => ({ h: minutes(r.h), c: C.compte(r.compte), objet: r.objet, duree: r.duree })).filter(a => a.c);
  const tr = C.tournee && C.tournee.duJour ? C.tournee.duJour(O.jourISO()) : null;
  const visites = tr ? tr.arrets.filter(a => a.compte && C.compte(a.compte) && !rdvs.some(r => r.c.id === a.compte))
    .map(a => ({ h: Math.round(a.arr / 5) * 5, c: C.compte(a.compte), objet: 'Visite de la tournée', duree: a.duree, tour: true })) : [];
  return [...rdvs, ...visites].sort((a, b) => a.h - b.h);
};
const resumeJour = () => { const a = arretsDuJour(), v = a.filter(x => x.tour).length, r = a.length - v;
  return [r ? `${r} rendez-vous` : v ? '' : 'Aucun rendez-vous', v ? `${v} visite${v > 1 ? 's' : ''} de tournée` : ''].filter(Boolean).join(', '); };
const route = () => {
  const arrets = arretsDuJour();
  if (!arrets.length) return `<div class="bandh"><h2>Route du jour</h2><span class="sub">aucun arrêt</span></div><p class="empty">Aucun rendez-vous aujourd'hui. <a href="#tournee">Prépare la tournée de demain</a></p>`;
  const demo = C.estDemo(), premier = arrets[0], dernier = arrets[arrets.length - 1];
  const trajet = (a, b) => { const k = C.km(a, b); return k ? k / 55 * 60 : 20; };
  const depart = demo ? 8 * 60 + 50 : Math.floor((premier.h - trajet('agence', premier.c.id) - 10) / 5) * 5;
  const fin = demo ? dernier.h + dernier.duree + 30 : Math.ceil((dernier.h + dernier.duree + trajet(dernier.c.id, 'agence')) / 5) * 5;
  const stops = [{ h: depart, dep: 1 }, ...arrets, { h: fin, ret: 1 }];
  const ids = ['agence', ...arrets.map(a => a.c.id), 'agence'], km = ids.slice(1).reduce((s, id, i) => s + C.km(ids[i], id), 0);
  const situes = ids.every(id => { const p = C.pt(id); return p && p.lat != null && p.lon != null; });
  const t = new Date().getHours() * 60 + new Date().getMinutes();
  let k = stops.length - 1, f = 0;
  for (let i = 0; i < stops.length - 1; i++) if (t < stops[i + 1].h) { k = i; f = t <= stops[i].h ? 0 : (t - stops[i].h) / (stops[i + 1].h - stops[i].h); break; }
  const now = `<i class="now" style="--f:${f.toFixed(3)}" tabindex="0" role="img" data-tip="Maintenant, ${hm(t)}" aria-label="Maintenant, ${hm(t)}"></i>`;
  return `<div class="bandh"><h2>Route du jour</h2><span class="sub">${arrets.length} arrêt${arrets.length > 1 ? 's' : ''}${demo || situes ? `, ${Math.round(km)} km` : ''}</span></div>
  <div class="route" style="--n:${stops.length}">${stops.map((s, i) => { const fait = (s.c && t >= s.h + s.duree) || (s.dep && t >= s.h);
    return `<div class="stop ${s.c ? '' : 'ag'} ${fait ? 'fait' : ''}"><b class="h">${hm(s.h)}</b><span class="dot"></span>${i === k ? now : ''}
      ${s.c ? `<a class="nm" href="#" data-compte="${esc(s.c.id)}">${esc(s.c.nom)}</a><small>${esc(s.objet)}</small><a class="wz" href="${esc(C.waze(s.c))}" target="_blank" rel="noopener" aria-label="Waze vers ${esc(s.c.nom)}">${C.icon('nav')}<span>Waze</span></a>` : `<span class="nm">${s.dep ? 'Départ agence' : 'Retour agence'}</span>`}</div>`; }).join('')}</div>`;
};
// Objectif de marge : celui que l'administrateur a fixé (paramètre « objectifs ») ; sans objectif fixé, pas de chiffre inventé.
const objectifConnu = () => {
  if (C.estDemo()) return true;
  const l = St().ligne('parametres', 'objectifs'), o = l && !l.deleted_at && l.valeur && typeof l.valeur === 'object' ? l.valeur : null;
  if (!o) return false;
  const ids = Object.keys(D.marge).filter(C.voit);
  return o.defaut != null || (ids.length > 0 && ids.every(id => o[id] != null));
};
const objectif = () => {
  const m = C.margeDe(), cur = m.mois[11], obj = m.objectif, reste = obj - cur, passe = m.mois.slice(0, 11), moy = passe.reduce((s, x) => s + x, 0) / passe.length;
  const titre = `<div class="bandh"><h2>Marge de ${new Date().toLocaleDateString('fr-FR', { month: 'long' })}</h2>${C.voitEquipe() ? '<span class="sub">équipe</span>' : ''}</div>`;
  const trend = passe.some(x => x) ? `<div class="trend" data-tip="Marge signée chaque mois, de ${C.rel({ m: -11 }).toLocaleDateString('fr-FR', { month: 'long' })} à ${C.rel({ m: -1 }).toLocaleDateString('fr-FR', { month: 'long' })}">${C.spark(passe, 120, 30)}<span><b>${C.keur(moy)}</b> par mois en moyenne sur 11 mois</span></div>` : '';
  if (!objectifConnu()) return `${titre}<div class="obj"><div><div class="kpi">${C.eur(cur)}</div><div class="kl">signés ce mois-ci (affaires gagnées)</div><div class="obj-r">Pas encore d'objectif : l'administrateur le fixe pour l'équipe.</div></div></div>${trend}`;
  return `${titre}<div class="obj"><div class="ringw">${C.ring(cur, obj, 124, 13)}<b>${obj ? Math.round(cur / obj * 100) : 0}<small>%</small></b></div>
    <div><div class="kpi">${C.eur(cur)}</div><div class="kl">sur ${C.eur(obj)} d'objectif</div><div class="obj-r">${reste > 0 ? `<b>${C.eur(reste)}</b> à signer en ${joursOuvres()} jours ouvrés` : '<b>Objectif atteint</b>'}</div></div></div>
  ${trend}`;
};
const horizonItems = () => {
  const mes = C.mesComptes();
  const ct = mes.flatMap(c => c.contrats.filter(k => k.fin).map(k => ({ c, k, d: C.rel(k.fin) }))).filter(x => C.mois(x.d) >= 0 && C.mois(x.d) <= 12);
  const ao = D.marches.map(m => ({ m, d: C.rel(m.limite) }));
  return { ct, ao };
};
const drawHorizon = (W, H) => {
  const { ct, ao } = horizonItems(), x0 = 8, x1 = W - 12, jours = 365, X = d => x0 + Math.max(0, Math.min(1, (d - new Date()) / 864e5 / jours)) * (x1 - x0);
  const y1 = 38, y2 = 96, base = H - 22, step = W < 520 ? 2 : 1;
  let o = `<text x="0" y="13" class="lane">Fins de contrat</text><text x="0" y="${y2 - 25}" class="lane">Appels d'offres</text>`;
  for (let i = 0; i <= 12; i++) { const d = C.rel({ m: i }), x = X(new Date(d.getFullYear(), d.getMonth(), 1)); if (i === 0) continue;
    o += `<line x1="${x}" x2="${x}" y1="22" y2="${base}" class="grid"/>${i % step === 0 ? `<text x="${x}" y="${H - 4}" text-anchor="middle">${d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</text>` : ''}`; }
  o += `<line x1="${x0}" x2="${x0}" y1="22" y2="${base}" class="today"/><line x1="${x0}" x2="${x1}" y1="${base}" y2="${base}" class="axis"/>`;
  const placer = (l, y) => { let px = -99, alt = 0; return l.sort((a, b) => a.d - b.d).map(it => { const x = X(it.d); alt = x - px < 15 ? alt + 1 : 0; px = x; return { it, x, y: y + (alt % 2 ? 15 : 0) - (alt && alt % 2 === 0 ? 15 : 0) }; }); };
  placer(ct, y1).forEach(({ it, x, y }) => { o += `<circle cx="${x}" cy="${y}" r="7" class="mk ${C.mc(it.k.type)}" tabindex="0" data-tip="${esc(it.c.nom)}\n${esc(it.k.type)} chez ${esc(it.k.prestataire)}\nFin le ${C.fdate(it.d)}"/>`; });
  placer(ao, y2).forEach(({ it, x, y }) => { o += `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" transform="rotate(45 ${x} ${y})" class="mk ${C.mc(it.m.metier)}" tabindex="0" data-tip="${esc(it.m.acheteur)}\n${esc(it.m.titre)}\nRéponse avant le ${C.fdate(it.d)}"/>`; });
  return o;
};
const anticiper = () => {
  const { ct, ao } = horizonItems(), six = ct.filter(x => C.mois(x.d) <= 6).length;
  const metiers = C.METIERS.filter(m => ct.some(x => x.k.type === m) || ao.some(x => x.m.metier === m));
  const proches = [...ct.map(x => ({ d: x.d, html: `<a href="#" data-compte="${esc(x.c.id)}">${esc(x.c.nom)}</a><small>${esc(x.k.type)} chez ${esc(x.k.prestataire)}</small>`, p: C.pillMois(x.d) })),
    ...ao.map(x => ({ d: x.d, html: `<a href="#radar">${esc(x.m.acheteur)}</a><small>Appel d'offres ${esc(x.m.metier.toLowerCase())}</small>`, p: `<span class="pill ${C.mois(x.d) < 1 ? 'red' : 'amb'}">J-${x.m.limite.j}</span>` }))].sort((a, b) => a.d - b.d).slice(0, 3);
  const titre = six === 0 ? "Aucun contrat ne finit d'ici 6 mois" : six === 1 ? "1 contrat finit d'ici 6 mois" : `${six} contrats finissent d'ici 6 mois`;
  if (!ct.length && !ao.length) return `<div class="bandh"><h2>${titre}</h2><a href="#contrats">Toutes les échéances</a></div>
    <p class="empty">Aucune fin de contrat ni date limite connue sur 12 mois : la fiche de prospection, l'import et le radar des marchés les font apparaître ici.</p>`;
  return `<div class="bandh"><h2>${titre}</h2><a href="#contrats">Toutes les échéances</a></div>
  <div class="legend">${metiers.map(m => `<span><i class="${C.mc(m)}"></i>${esc(m)}</span>`).join('')}<span><i class="rond"></i>fin de contrat</span><span><i class="losange"></i>date limite</span></div>
  <div class="fig horizon" id="fig-horizon"><svg role="img" aria-label="Fins de contrat et dates limites d'appels d'offres sur 12 mois"></svg></div>
  <div class="proches">${proches.map(x => `<div class="pr">${x.p}<div class="t">${x.html}</div></div>`).join('')}</div>`;
};
// Tâche « Mail à envoyer » (phoning) : bouton pour l'écrire avec un modèle, puis la marquer envoyée.
const ecrireMail = r => (C.suivi && C.suivi.mailDeRelance(r) ? `<button class="btn sm ghost ico" data-ecrire="${esc(r.id)}" aria-label="Écrire le mail : ${esc(r.x)}" data-tip="Écrire le mail">${C.icon('mail')}</button>` : '');
// Texte d'une relance : un mail à envoyer s'affiche en court (destinataire et objet), l'adresse passe dessous.
const texteRelance = (r, c) => { const m = C.suivi && C.suivi.mailDeRelance(r), lien = `<a href="#" data-compte="${esc(c.id)}">${esc(c.nom)}</a>`;
  return m ? `<b class="rel-q">Mail à ${esc(m.qui)}</b> : ${esc(m.objet)}<br><small>${lien}<span class="rel-mail">${esc(m.email)}</span></small>` : `${esc(r.x)}<br><small>${lien}</small>`; };
const relances = rel => `<div class="bandh"><h2>Relances</h2><span class="sub">${rel.length}</span></div>
  ${rel.map(r => { const c = C.compte(r.compte), j = r.quand.j || 0; return `<div class="row rel"><button class="okbtn" data-fait="${esc(r.id)}" aria-label="Marquer comme faite : ${esc(r.x)}">${C.icon('check')}</button><div class="t">${texteRelance(r, c)}</div><span class="pill ${j < 0 ? 'red' : j === 0 ? 'amb' : ''}">${j < 0 ? 'en retard' : j === 0 ? "aujourd'hui" : 'dans ' + j + ' j'}</span>${ecrireMail(r)}<button class="btn sm ghost ico" data-reporter="${esc(r.id)}" aria-label="Reporter : ${esc(r.x)}" data-tip="Reporter">${C.icon('cal')}</button></div>`; }).join('') || '<p class="empty">Aucune relance.</p>'}`;
const signaux = () => { const l = D.signaux.filter(s => C.mesComptes().some(c => c.id === s.compte));
  return `<div class="bandh"><h2>Ce qui a bougé chez tes comptes</h2><span class="sub">trouvé par l'analyse IA</span></div>
  ${l.map(s => { const c = C.compte(s.compte); return `<div class="row sig"><span class="sq ${C.mc(s.m)}" aria-hidden="true"></span><div class="t"><b>${esc(s.x)}</b><br><small><a href="#" data-compte="${esc(c.id)}" data-ia="1">${esc(c.nom)}</a><span class="src">${C.icon('globe')}${esc(s.src)}</span></small></div><small class="sub nowrap">${ilya(s.j)}</small></div>`; }).join('') || '<p class="empty">Rien de nouveau.</p>'}`; };
const semaine = () => { const a = C.activiteDe(), l = [['Rendez-vous', a.rdv], ['Fiches remplies', a.fiches], ['Kilomètres', a.km]];
  return `<div class="bandh"><h2>Cette semaine</h2>${C.suivi ? C.suivi.boutonRecap() : '<span class="sub">8 semaines</span>'}</div>
  ${l.map(([lab, v]) => `<div class="wk"><span>${lab}</span><b>${v[7].toLocaleString('fr-FR')}</b>${C.spark(v, 96, 28)}</div>`).join('')}`; };

// Compte réel sans aucune donnée : pas de tableau de bord vide, la première étape est l'import.
// Tant que la première synchronisation n'a pas répondu, on attend (des données arrivent peut-être).
const premiereEtape = () => {
  const e = C.etat();
  C.attenteDonnees = !e.derniereSynchro && e.enLigne !== false;
  if (C.attenteDonnees) return `<div class="head" data-ecran="accueil"><div><h1>Bienvenue</h1><p>Récupération de tes données…</p></div></div>
    <section class="card"><p class="empty">Co'Pro télécharge les données de ton équipe : un instant.</p></section>`;
  return `<div class="head" data-ecran="accueil"><div><h1>Bienvenue dans Co'Pro</h1><p>Aucune donnée pour le moment : on commence par ton fichier.</p></div></div>
    <section class="card premiere"><span class="pe-num" aria-hidden="true">1</span><div><h2>Importe tes données</h2>
      <p>Ton fichier Excel (.xlsx) ou CSV : mairies, entreprises, contacts, contrats en cours. Co'Pro reconnaît les colonnes, écarte les doublons et les entreprises fermées, puis remplit ton portefeuille. Ton tableau de bord s'affiche dès que l'import est fait.</p>
      <div class="acts"><button class="btn pri" data-go="import">${C.icon('import')}Importer mon fichier</button></div></div></section>`;
};
// ---------- Ma journée sur téléphone ----------
// L'essentiel d'abord : prochain arrêt (Waze, appel, fiche), arrêts du jour, comptes rendus et relances dues.
// Le reste (relances à venir, comptes à relancer, échéances, marge, semaine, signaux) est replié ; ce qui est ouvert le reste.
S.plis = S.plis || new Set();
const nb = (n, s, p) => `${n} ${n > 1 ? p || s + 's' : s}`;
const minutesMaint = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const telDe = c => { if (!c || c.npc) return ''; const k = c.contacts.find(x => x.tel && !(x._ligne && x._ligne.ne_pas_contacter)); return String(c.tel || (k && k.tel) || '').replace(/[^\d+]/g, ''); };
const lienTel = (c, cls = 'btn') => { const t = telDe(c); return t ? `<a class="${cls}" href="tel:${esc(t)}" aria-label="Appeler ${esc(c.nom)}">${C.icon('tel')}<span>Appeler</span></a>` : ''; };
const lienWaze = (c, cls = 'btn') => `<a class="${cls}" href="${esc(C.waze(c))}" target="_blank" rel="noopener" aria-label="Waze vers ${esc(c.nom)}">${C.icon('nav')}<span>Waze</span></a>`;
const dansTexte = m => (m <= 0 ? 'en cours' : m < 60 ? `dans ${m} min` : `dans ${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`);
const carteProchain = () => {
  const a = arretsDuJour(), t = minutesMaint(), p = a.find(x => x.h + (x.duree || 60) > t);
  if (!a.length) return `<section class="card nx nx-vide"><p class="empty">Aucun rendez-vous aujourd'hui.</p><a class="btn" href="#tournee">${C.icon('tournee')}Préparer une tournée</a></section>`;
  if (!p) return `<section class="card nx nx-vide"><p class="empty">Journée de route terminée : ${nb(a.length, 'arrêt')}.</p></section>`;
  const dans = p.h - t;
  return `<section class="card nx" aria-label="${dans > 0 ? 'Prochain arrêt' : 'Arrêt en cours'}"><div class="nx-h"><span class="kl">${dans > 0 ? 'Prochain arrêt' : 'En ce moment'}</span><span class="pill${dans > 0 && dans <= 30 ? ' amb' : dans <= 0 ? ' ok' : ''}">${dansTexte(dans)}</span></div>
    <div class="nx-t"><b class="nx-heure">${hm(p.h)}</b><div class="nx-q"><a href="#" data-compte="${esc(p.c.id)}">${esc(p.c.nom)}</a><small>${esc(p.objet || '')}${p.c.ville ? `, ${esc(p.c.ville)}` : ''}</small></div></div>
    <div class="nx-acts">${lienWaze(p.c, 'btn pri')}${lienTel(p.c)}<a class="btn" href="#" data-compte="${esc(p.c.id)}">${C.icon('fiche')}<span>Fiche</span></a></div></section>`;
};
const arretsTel = () => {
  const a = arretsDuJour(), t = minutesMaint(); if (a.length < 2) return '';
  return `<section class="card"><div class="bandh"><h2>Aujourd'hui</h2><span class="sub">${nb(a.length, 'arrêt')}</span></div>
    ${a.map(x => `<div class="row jr${x.h + (x.duree || 60) <= t ? ' passe' : ''}"><b class="jr-h">${hm(x.h)}</b><div class="t"><a href="#" data-compte="${esc(x.c.id)}"><b>${esc(x.c.nom)}</b></a><br><small>${esc(x.objet || '')}</small></div>${lienWaze(x.c, 'btn ghost ico')}</div>`).join('')}</section>`;
};
// Section repliée : titre, chiffre clé, contenu (son propre titre est masqué, ses liens et boutons restent).
const pli = (id, titre, cle, contenu) => `<details class="card pli" data-pli="${id}"${S.plis.has(id) ? ' open' : ''}><summary><span class="pli-t">${titre}</span>${cle ? `<span class="pli-k">${cle}</span>` : ''}</summary><div class="pli-c">${contenu}</div></details>`;
const echeancesTel = () => {
  const { ct, ao } = horizonItems(), l = [...ct.map(x => ({ d: x.d, html: `<a href="#" data-compte="${esc(x.c.id)}"><b>${esc(x.c.nom)}</b></a><br><small>${esc(x.k.type)} chez ${esc(x.k.prestataire)}</small>`, p: C.pillMois(x.d) })),
    ...ao.map(x => ({ d: x.d, html: `<a href="#radar"><b>${esc(x.m.acheteur)}</b></a><br><small>Appel d'offres ${esc(x.m.metier.toLowerCase())}</small>`, p: `<span class="pill ${C.mois(x.d) < 1 ? 'red' : 'amb'}">J-${x.m.limite.j}</span>` }))].sort((a, b) => a.d - b.d);
  return `<div class="bandh"><h2>Échéances</h2><a href="#contrats">Toutes les échéances</a></div>${l.slice(0, 5).map(x => `<div class="row"><div class="t">${x.html}</div>${x.p}</div>`).join('') || '<p class="empty">Aucune fin de contrat ni date limite connue sur 12 mois.</p>'}`;
};
const accueilTel = (mes, rel, retard) => {
  const dues = rel.filter(r => (r.quand.j || 0) <= 0), venir = rel.filter(r => (r.quand.j || 0) > 0);
  const cr = C.suivi ? C.suivi.carteCR() : '', surv = C.suivi ? C.suivi.aSurveiller() : null, nSurv = surv ? surv.affaires.length + surv.comptes.length : 0;
  const { ct } = horizonItems(), six = ct.filter(x => C.mois(x.d) <= 6).length, m = C.margeDe(), sig = D.signaux.filter(s => mes.some(c => c.id === s.compte)).length;
  return `<div class="head tel-head" data-ecran="accueil"><div><h1>${cap(C.fjour(new Date()))}</h1><p>${resumeJour()}${retard ? `, ${retard} relance${retard > 1 ? 's' : ''} en retard` : ''}</p></div>
    <div class="acts"><button class="btn pri" data-go="fiche">${C.icon('ajout')}Nouvelle fiche</button></div></div>
  <div class="tel-pile">
    ${carteProchain()}
    ${arretsTel()}
    ${cr}
    ${dues.length ? `<section class="card">${relances(dues).replace('<h2>Relances</h2>', `<h2>Relances à faire</h2>`)}</section>` : ''}
    ${!cr && !dues.length ? `<section class="card ok-c"><p class="empty">${C.icon('check')}Rien en retard : aucune relance due ni compte rendu en attente.</p></section>` : ''}
    ${venir.length ? pli('venir', 'Relances à venir', String(venir.length), relances(venir)) : ''}
    ${C.suivi ? pli('surveiller', 'À relancer', nSurv ? String(nSurv) : 'à jour', `<div id="surveiller">${C.suivi.carteSurveiller()}</div>`) : ''}
    ${pli('echeances', 'Échéances', six ? `${six} sous 6 mois` : '', echeancesTel())}
    ${pli('marge', `Marge de ${new Date().toLocaleDateString('fr-FR', { month: 'long' })}`, C.eur(m.mois[11]), objectif())}
    ${pli('semaine', 'Cette semaine', '', semaine())}
    ${sig ? pli('signaux', 'Ce qui a bougé', String(sig), signaux()) : ''}
  </div>`;
};
document.addEventListener('toggle', e => { const d = e.target; if (!d.matches || !d.matches('details[data-pli]')) return; if (d.open) S.plis.add(d.dataset.pli); else S.plis.delete(d.dataset.pli); }, true);
C.screens.accueil = { render() {
  if (!C.estDemo() && !D.comptes.length) return premiereEtape();
  C.attenteDonnees = false;
  T.noterFocus('accueil');
  const mes = C.mesPropres(), rel = D.relances.filter(r => mes.some(c => c.id === r.compte)), retard = rel.filter(r => (r.quand.j || 0) < 0).length;
  if (C.tel()) return accueilTel(mes, rel, retard);
  return `<div class="head" data-ecran="accueil"><div><h1>${cap(C.fjour(new Date()))}</h1><p>${resumeJour()}${retard ? `, ${retard} relance${retard > 1 ? 's' : ''} en retard` : ''}</p></div>
    <div class="acts"><button class="btn" data-go="tournee">${C.icon('tournee')}Tournée de demain</button><button class="btn pri" data-go="fiche">${C.icon('ajout')}Nouvelle fiche</button></div></div>
  ${C.suivi ? C.suivi.carteCR() : ''}
  <div class="grid acc">
    <section class="card span2 routec">${route()}</section>
    <section class="card">${objectif()}</section>
    <section class="card span2">${anticiper()}</section>
    <section class="card">${relances(rel)}</section>
    ${C.suivi ? `<section class="card span2" id="surveiller">${C.suivi.carteSurveiller()}</section>` : ''}
    <section class="card">${semaine()}</section>
    <section class="card${C.suivi ? ' wide' : ' span2'}">${signaux()}</section>
  </div>`;
}, after() { if (C.estDemo() || D.comptes.length) { if (C.$('#fig-horizon')) C.fig('fig-horizon', drawHorizon); T.rendreFocus('accueil'); } } };

// ---------- Portefeuille ----------
// Pour chaque métier : équipé par nous, chez un concurrent (échéance connue) ou à découvrir.
const etat = (c, m) => { const k = c.contrats.find(x => x.type === m); return !k ? { e: 'inc' } : k.prestataire === 'Nous' ? { e: 'nous', k } : { e: 'conc', k }; };
const ETATS = { nous: 'Équipé par nous', conc: 'Chez un concurrent', inc: 'À découvrir' };
const couverture = c => `<span class="cov" role="img" aria-label="${C.METIERS.map(m => m + ' : ' + ETATS[etat(c, m).e].toLowerCase()).join(', ')}">${C.METIERS.map(m => { const s = etat(c, m);
  return `<i class="${s.e}" data-tip="${m} : ${ETATS[s.e].toLowerCase()}${s.k ? (s.k.prestataire !== 'Nous' ? ' (' + esc(s.k.prestataire) + ')' : '') + (s.k.fin ? '\nFin le ' + C.fdate(C.rel(s.k.fin)) : '') : ''}"></i>`; }).join('')}</span>`;
const FILTRES = ['Tous', 'Prospects', 'Clients', 'Secteur public', 'Entreprises', 'Échéance < 12 mois'];
// « Prospects » comprend les suspects (comptes pas encore qualifiés).
const garde = (c, f) => f === 'Tous' || (f === 'Prospects' && c.statut !== 'Client') || (f === 'Clients' && c.statut === 'Client') || (f === 'Entreprises' && c.type === 'Entreprise') || (f === 'Secteur public' && c.type !== 'Entreprise' && c.type !== 'Association') || (f === 'Échéance < 12 mois' && C.echeance(c) && C.mois(C.echeance(c).d) <= 12);
// Réattribution : utilisateurs actifs dont on peut modifier les comptes ; le suivi actuel reste affiché s'il n'en fait plus partie.
// Qui voit l'équipe filtre le portefeuille par personne (seulement les personnes dont il voit des comptes).
const filtreSuivi = () => { if (!C.voitEquipe()) return '';
  const ids = new Set(C.mesComptes().map(c => String(c.owner || ''))), l = D.equipe.filter(u => ids.has(u.id));
  if (S.suiviPar && !ids.has(S.suiviPar)) S.suiviPar = '';
  return `<label><span class="sr">Suivi par</span><select id="f_suivi"><option value="">Toute l'équipe</option>${l.map(u => `<option value="${esc(u.id)}"${u.id === S.suiviPar ? ' selected' : ''}>${esc(u.nom)}${u.id === S.as ? ' (moi)' : ''}</option>`).join('')}</select></label>`; };
const peutReattribuer = c => { const e = C.etat(); return !!(e.modifTout || ((e.ownersModif || []).length > 1 && e.ownersModif.includes(String(c.owner || '')))); };
const choixSuivi = c => { const e = C.etat(), l = D.equipe.filter(u => u.statut === 'actif' && (e.modifTout || (e.ownersModif || []).includes(u.id))), connu = l.some(u => u.id === c.owner);
  return `${connu ? '' : `<option value="" selected disabled>${c.owner ? esc(C.nomUser(c.owner) || 'Ancien utilisateur') + ' (inactif)' : 'Non attribué'}</option>`}${l.map(u => `<option value="${esc(u.id)}" ${u.id === c.owner ? 'selected' : ''}>${esc(u.nom)}${u.role === 'Admin' ? ' (admin)' : ''}</option>`).join('')}`; };
// Filtres en plus des pastilles : ville, et suivi (dernier contact, prochaine étape) quand le module de suivi est là.
S.sel = S.sel || new Set(); S.ville = S.ville || ''; S.suiviPar = S.suiviPar || ''; S.dernier = S.dernier || ''; S.tri = S.tri || null;
const DERNIER = [['', 'Tous les suivis'], ['30', 'Sans contact depuis 1 mois'], ['90', 'Sans contact depuis 3 mois'], ['jamais', 'Jamais contactés'], ['sans', 'Sans prochaine étape'], ['retard', 'Relance en retard']];
const DOUBLONS = 'Doublons possibles';
const dernierOk = c => {
  if (!S.dernier || !C.suivi) return true;
  const j = C.suivi.joursSansContact(c.id), p = C.suivi.prochaineEtape(c.id);
  if (S.dernier === 'jamais') return j == null;
  if (S.dernier === 'sans') return !p;
  if (S.dernier === 'retard') return !!(p && p.retard);
  return j == null || j >= Number(S.dernier);
};
const doublonsIds = () => (C.suivi ? new Set(C.suivi.doublonsPossibles().flatMap(p => [p.a.id, p.b.id])) : new Set());
const visibles = () => {
  const q = S.q.trim().toLowerCase(), dbl = S.filtre === DOUBLONS ? doublonsIds() : null;
  return C.mesComptes().filter(c => (dbl ? dbl.has(c.id) : garde(c, S.filtre))).filter(c => !S.ville || c.ville === S.ville).filter(c => !S.suiviPar || String(c.owner || '') === S.suiviPar).filter(dernierOk)
    .filter(c => !q || [c.nom, c.ville, c.type, ...c.contacts.map(k => k.nom)].join(' ').toLowerCase().includes(q));
};
// Tri par colonne (clic sur l'en-tête, deuxième clic : sens inverse) ; sans tri choisi, l'ordre du portefeuille.
const CLES = { nom: c => T.normNom(c.nom), ville: c => T.normNom(c.ville) || '~', statut: c => c.statut,
  echeance: c => { const e = C.echeance(c); return e ? e.d.getTime() : Infinity; },
  contact: c => { const d = C.suivi && C.suivi.dernierContact(c.id); return d ? d.d.getTime() : -Infinity; } };
const trier = l => { if (!S.tri || !CLES[S.tri.col]) return l; const k = CLES[S.tri.col], s = S.tri.sens;
  return l.map(c => [k(c), c]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0) * s || a[1].nom.localeCompare(b[1].nom, 'fr')).map(x => x[1]); };
const entete = (col, label) => { const on = S.tri && S.tri.col === col;
  return `<th aria-sort="${on ? (S.tri.sens > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="tri" data-tri="${col}">${label}<i aria-hidden="true">${on ? (S.tri.sens > 0 ? '▲' : '▼') : '↕'}</i></button></th>`; };
const dernierCell = c => {
  const j = C.suivi.joursSansContact(c.id), p = C.suivi.prochaineEtape(c.id);
  const quand = j == null ? '<span class="sub">jamais</span>' : j === 0 ? "aujourd'hui" : j === 1 ? 'hier' : `il y a ${j} j`;
  return `<span class="nowrap${j != null && j >= 30 ? ' froid' : ''}">${quand}</span><br>${p ? `<small class="sub${p.retard ? ' retard' : ''}">${p.type === 'rdv' ? 'RDV' : p.retard ? 'Relance en retard' : 'Relance'} ${esc(C.fdate(p.d))}</small>` : '<small class="sans-etape">sans prochaine étape</small>'}`;
};
// Téléphone : une carte par compte (nom, ville, statut, échéance, prochaine étape) et le bouton d'appel ; toute la carte ouvre le compte.
const carteCompteTel = c => {
  const e = C.echeance(c), p = C.suivi && C.suivi.prochaineEtape(c.id), j = C.suivi ? C.suivi.joursSansContact(c.id) : null, t = telDe(c);
  const suite = !C.suivi ? '' : p ? `<small class="${p.retard ? 'retard' : 'sub'}">${p.type === 'rdv' ? 'RDV' : p.retard ? 'Relance en retard' : 'Relance'} ${esc(C.fdate(p.d))}</small>`
    : `<small class="sub">${j == null ? 'jamais contacté' : j === 0 ? "contacté aujourd'hui" : `sans contact depuis ${j} j`}</small>`;
  return `<div class="pfc"><div class="pfc-m"><a href="#" class="pfc-a" data-compte="${esc(c.id)}"><b>${esc(c.nom)}</b></a>
      <small class="sub">${esc(c.type)}${c.ville ? `, ${esc(c.ville)}` : ''}</small>
      <div class="pfc-i"><span class="pill ${c.statut === 'Client' ? 'ok' : ''}">${esc(c.statut)}</span>${c.npc ? '<span class="pill red">ne pas démarcher</span>' : ''}${e ? `<span class="pfc-e">${esc(e.type)} ${C.pillMois(e.d)}</span>` : ''}</div>${suite}</div>
    ${t ? `<a class="btn ico pfc-tel" href="tel:${esc(t)}" aria-label="Appeler ${esc(c.nom)}">${C.icon('tel')}</a>` : ''}</div>`;
};
C.renderList = () => {
  const q = S.q.trim().toLowerCase(), l = trier(visibles()), suivi = !!C.suivi;
  const el = C.$('#liste'); if (!el) return;
  if (S.filtre === DOUBLONS && suivi) {
    const paires = C.suivi.doublonsPossibles(), carte = c => `<a href="#" data-compte="${esc(c.id)}"><b>${esc(c.nom)}</b></a>${c.ville ? ', ' + esc(c.ville) : ''}`;
    el.innerHTML = paires.length ? paires.map(p => `<div class="row pad-x"><div class="t">${carte(p.a)} <span class="sub">et</span> ${carte(p.b)}<br><small class="sub">${esc(p.pourquoi)}</small></div><button class="btn sm" data-fusion="${esc(p.a.id)}|${esc(p.b.id)}">${C.icon('merge')}Fusionner</button></div>`).join('')
      : '<p class="empty pad">Aucun doublon repéré dans ton portefeuille.</p>';
    C.$('#nb').textContent = `${paires.length} doublon${paires.length > 1 ? 's' : ''} possible${paires.length > 1 ? 's' : ''}`;
    majSelection(); return;
  }
  if (C.tel()) { el.innerHTML = l.length ? `<div class="pf-tel">${l.map(carteCompteTel).join('')}</div>` : q ? `<p class="empty pad">Aucun compte ne correspond à « ${esc(S.q)} ». <a href="#" id="raz">Effacer la recherche</a></p>` : `<p class="empty pad">${C.mesComptes().length ? 'Aucun compte dans ce filtre.' : 'Aucun compte pour le moment.'}</p>`; C.$('#nb').textContent = l.length + ' compte' + (l.length > 1 ? 's' : ''); return; }
  el.innerHTML = l.length ? `<div class="scroll"><table class="stack pf"><thead><tr><th class="selc"><label class="sel"><input type="checkbox" id="sel_tout" aria-label="Tout sélectionner"></label></th>${entete('nom', 'Compte')}${entete('ville', 'Ville')}<th><span class="covh" role="img" aria-label="Métiers : copieurs, téléphonie, internet, informatique">${C.METIERS.map(m => `<i data-tip="${m}">${m.slice(0, 3)}</i>`).join('')}</span></th>${entete('echeance', 'Prochaine échéance')}${suivi ? entete('contact', 'Dernier contact') : ''}${entete('statut', 'Statut')}${C.voitEquipe() ? '<th>Suivi par</th>' : ''}</tr></thead><tbody>
    ${l.map(c => { const e = C.echeance(c), pris = S.sel.has(c.id); return `<tr class="click${pris ? ' choisi' : ''}" data-compte="${esc(c.id)}"><td class="selc"><label class="sel"><input type="checkbox" data-sel="${esc(c.id)}"${pris ? ' checked' : ''} aria-label="Sélectionner ${esc(c.nom)}"></label></td><td><b>${esc(c.nom)}</b>${c.npc ? ' <span class="pill red" data-tip="Opposition à la prospection">ne pas démarcher</span>' : ''}<br><small class="sub">${esc(c.type)}, ${esc(c.taille)}</small></td><td data-l="Ville">${esc(c.ville)}</td><td data-l="Métiers">${couverture(c)}</td>
      <td data-l="Échéance">${e ? `<span class="nowrap">${esc(e.type)} ${C.pillMois(e.d)}</span>` : '<span class="sub">inconnue</span>'}</td>${suivi ? `<td data-l="Dernier contact">${dernierCell(c)}</td>` : ''}<td data-l="Statut"><span class="pill ${c.statut === 'Client' ? 'ok' : ''}">${esc(c.statut)}</span></td>
      ${!C.voitEquipe() ? '' : peutReattribuer(c) ? `<td data-l="Suivi par"><select class="reatt" data-id="${esc(c.id)}" aria-label="Réattribuer ${esc(c.nom)}">${choixSuivi(c)}</select></td>` : `<td data-l="Suivi par">${esc(C.nomUser(c.owner) || 'personne')}</td>`}</tr>`; }).join('')}
    </tbody></table></div>` : q ? `<p class="empty pad">Aucun compte ne correspond à « ${esc(S.q)} ». <a href="#" id="raz">Effacer la recherche</a></p>`
    : `<p class="empty pad">${C.mesComptes().length ? 'Aucun compte dans ce filtre.' : 'Aucun compte pour le moment : importe ton fichier Excel ou crée ton premier compte.'}</p>`;
  C.$('#nb').textContent = l.length + ' compte' + (l.length > 1 ? 's' : '');
  majSelection();
};
// Barre des comptes sélectionnés : tournée, statut, export.
const majSelection = () => {
  const b = C.$('#selbar'); if (!b) return;
  const mes = new Set(C.mesComptes().map(c => c.id)); [...S.sel].forEach(id => { if (!mes.has(id)) S.sel.delete(id); });
  const n = S.sel.size, pl = n > 1 ? 's' : '';
  b.hidden = !n;
  b.innerHTML = n ? `<b>${n} compte${pl} sélectionné${pl}</b>${C.tournee ? `<button class="btn sm" id="sel_tournee">${C.icon('tournee')}Ajouter à la tournée</button>` : ''}
    <label class="sel-statut">Statut <select id="sel_statut"><option value="">changer…</option>${Object.entries(V.LIBELLES.STATUTS).map(([k, x]) => `<option value="${k}">${esc(x)}</option>`).join('')}</select></label>
    ${C.suivi ? `<button class="btn sm" id="sel_export">${C.icon('upload')}Exporter</button>` : ''}<button class="btn sm ghost" id="sel_aucun">Tout désélectionner</button>` : '';
  const tout = C.$('#sel_tout'); if (tout) { const v = visibles(), k = v.filter(c => S.sel.has(c.id)).length; tout.checked = k > 0 && k === v.length; tout.indeterminate = k > 0 && k < v.length; }
};
const ajouterSelection = async t => {
  const ids = [...S.sel]; if (!ids.length) return;
  t.disabled = true; let n = 0, deja = 0;
  try {
    for (const id of ids) { if (await C.tournee.ajouterArret(id)) n++; else deja++; }
    dit(`${n} compte${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''} à ta prochaine tournée${deja ? `, ${deja} y ${deja > 1 ? 'étaient' : 'était'} déjà` : ''}`);
  } catch (err) { echec(err); } finally { t.disabled = false; }
};
const villes = () => [...new Set(C.mesComptes().map(c => c.ville).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
const filtres = () => { const n = C.suivi && C.mesComptes().length ? C.suivi.doublonsPossibles().length : 0;
  if (!n && S.filtre === DOUBLONS) S.filtre = 'Tous';
  return [...FILTRES.map(f => [f, f]), ...(n ? [[DOUBLONS, `${DOUBLONS} (${n})`]] : [])]; };
const barresCouverture = () => { const mes = C.mesComptes(), n = mes.length;
  return C.METIERS.map(m => { const v = { nous: 0, conc: 0, inc: 0 }; mes.forEach(c => v[etat(c, m).e]++);
    return `<div class="cvb"><span class="met ${C.mc(m)}">${m}</span><div class="seg3">${['nous', 'conc', 'inc'].filter(k => v[k]).map(k => `<i class="${k}" style="flex:${v[k]}" tabindex="0" data-tip="${m}, ${ETATS[k].toLowerCase()} : ${v[k]} compte${v[k] > 1 ? 's' : ''} sur ${n}">${v[k] / n >= 0.12 ? v[k] : ''}</i>`).join('')}</div></div>`; }).join(''); };
C.screens.portefeuille = { render() {
  T.noterFocus('portefeuille');
  const autres = D.comptes.length - C.mesComptes().length, tel = C.tel();
  return `<div class="head" data-ecran="portefeuille"><div><h1>${C.voitEquipe() ? "Portefeuille de l'équipe" : 'Mon portefeuille'}</h1><p><span id="nb"></span>, secteur ${esc(C.me().secteur)}${!C.voitTout() && autres ? `, <span data-tip="${autres} compte(s) du fichier sont suivis par un collègue. Co'Pro te prévient si tu en crées un en double." tabindex="0">${autres} chez un collègue</span>` : ''}</p></div>
    <div class="acts">${tel ? '' : `<button class="btn" data-go="import">${C.icon('import')}Importer un Excel</button>${C.suivi && C.mesComptes().length ? `<button class="btn" id="exporter">${C.icon('upload')}Exporter (Excel)</button>` : ''}`}<button class="btn pri" id="nouveau">${C.icon('ajout')}Nouveau compte</button></div></div>
  ${tel && C.mesComptes().length ? `<label class="pf-q"><span class="sr">Chercher un compte</span>${C.icon('search')}<input type="search" id="pf_q" placeholder="Nom, ville, interlocuteur" value="${esc(S.q)}" autocomplete="off" enterkeyhint="search"></label>` : ''}
  ${C.mesComptes().length && !tel ? `<section class="card mb"><div class="bandh"><h2>Où tu en es, métier par métier</h2><div class="legend">${['nous', 'conc', 'inc'].map(k => `<span><i class="cv ${k}"></i>${ETATS[k]}</span>`).join('')}</div></div><div class="cvbs">${barresCouverture()}</div></section>` : ''}
  <div class="pf-filtres"><div class="chips filters">${filtres().map(([f, l]) => `<button class="chip" data-f="${f}" aria-pressed="${f === S.filtre}">${esc(l)}</button>`).join('')}</div>
    ${C.mesComptes().length ? `<div class="pf-sel">${filtreSuivi()}<label><span class="sr">Ville</span><select id="f_ville"><option value="">Toutes les villes</option>${villes().map(v => `<option${v === S.ville ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
    ${C.suivi ? `<label><span class="sr">Suivi</span><select id="f_contact">${DERNIER.map(([v, x]) => `<option value="${v}"${v === S.dernier ? ' selected' : ''}>${x}</option>`).join('')}</select></label>` : ''}</div>` : ''}</div>
  <div class="selbar" id="selbar" role="region" aria-label="Comptes sélectionnés" hidden></div>
  <div class="card flush" id="liste"></div>`;
}, after() { C.renderList(); T.rendreFocus('portefeuille'); } };

// ---------- Fiche compte et analyse IA ----------
S.ia = S.ia || {};
const ETAPES_IA = [['Annuaire des entreprises', 'identité, effectif, dirigeants'], ['Annonces légales (BODACC)', 'créations, ventes, procédures'], ['Marchés publics attribués', 'contrats en cours et leurs dates'],
  ["Annuaire de l'administration", 'élus, horaires, intercommunalité'], ['Site web du compte', 'actualités, comptes rendus'], ['Recherche web', 'presse locale, offres d\'emploi']];
// Analyse affichée : celle enregistrée (analyses_ia). L'exemple inventé de la maquette n'existe qu'en démonstration ;
// avec les vraies données, sans analyse, une analyse vide (rien d'inventé) pour les autres écrans qui la lisent.
const analyseDe = c => D.analyses[c.id] || (C.estDemo() ? {
  verdict: C.public(c) ? `Fais-toi connaître avant le prochain budget : aucun contrat connu, tout reste à découvrir sur place.` : `Petite structure : vise un rendez-vous court avec le dirigeant sur le métier qui le gêne le plus.`,
  identite: [['Type', c.type], ['Taille', c.taille], ['Commune', c.ville], ['Standard', c.tel]],
  signaux: [{ x: 'Aucun changement récent trouvé', src: 'Annuaire des entreprises et BODACC' }],
  angles: C.METIERS.map((m, i) => [m, [48, 42, 37, 30][i], c.contrats.some(k => k.type === m) ? 'Contrat connu' : 'À découvrir']), questions: ['Qui décide des contrats ?', 'Quels contrats finissent cette année ?', 'Quel est le principal irritant aujourd\'hui ?'], sources: 4, cout: 0.03 }
  : { verdict: '', identite: [], signaux: [], angles: [], questions: [], decideurs: [], vigilance: [], sources: 0, cout: null, vide: true });
C.analyseDe = analyseDe;
// Avancement d'une analyse lancée par Copro.ia.analyser (rappel surProgres) et dernière erreur, par compte.
let iaS = S.ia, prog = {}, errIA = {};
const iaEtat = () => { if (S.ia !== iaS) { iaS = S.ia; prog = {}; errIA = {}; } };
const progres = (id, p) => {
  const g = prog[id] || (prog[id] = { k: 0, texte: '' });
  if (typeof p === 'number' && isFinite(p)) g.k = p;
  else if (typeof p === 'string') g.texte = p;
  else if (p && typeof p === 'object') {
    const k = [p.etape, p.index, p.k, p.pas].find(v => typeof v === 'number' && isFinite(v)); if (k != null) g.k = k;
    const t = [p.texte, p.message, p.libelle, p.label, p.titre].find(v => typeof v === 'string' && v.trim()); if (t) g.texte = t.trim().slice(0, 200);
  }
};
const quandIA = a => (!a.j ? "aujourd'hui" : a.j === -1 ? 'hier' : `il y a ${-a.j} jours`);
const iaPanel = c => {
  iaEtat();
  const vraie = D.analyses[c.id], st = S.ia[c.id] === 'run' ? 'run' : vraie || (C.estDemo() && S.ia[c.id] === 'done') ? 'done' : null;
  const tete = (sous, droite) => `<div class="ia-h"><span class="ia-ic">${C.icon('assistant')}</span><div class="t"><h2>Analyse IA</h2><small class="sub">${sous}</small></div>${droite}</div>`;
  if (st === 'run') {
    const g = prog[c.id], k = Math.max(0, Math.min(ETAPES_IA.length, Math.floor(g ? g.k : S.iaK || 0)));
    return tete(g && g.texte ? esc(g.texte) : `Recherche en cours sur ${esc(c.nom)}…`, '') + `<ol class="ia-steps">${ETAPES_IA.map(([l, d], i) => `<li class="${i < k ? 'ok' : i === k ? 'run' : ''}"><span class="s">${i < k ? C.icon('check') : ''}</span><b>${l}</b><small>${d}</small></li>`).join('')}</ol>`;
  }
  if (!st) return tete('Annuaire des entreprises, BODACC, marchés publics, annuaire de l\'administration, site web', `<button class="btn pri" id="analyser">${C.icon('search')}Analyser</button>`)
    + (errIA[c.id] ? `<div class="alerte bad mt2" role="alert">${C.icon('alerte')}<div>${esc(errIA[c.id])}</div></div>` : '');
  const a = vraie || analyseDe(c);
  // Date de l'analyse enregistrée (a.j, en jours) ; son coût n'est connu qu'en démonstration.
  const quand = vraie ? quandIA(a) : "à l'instant";
  const entete = tete(`Mise à jour ${quand}, ${a.sources} source${a.sources > 1 ? 's' : ''}${a.cout != null ? `, ${a.cout.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €` : ''}`, `<div class="acts"><button class="btn sm" id="iaredo">${C.icon('refresh')}Actualiser</button><button class="btn sm" id="iaask">${C.icon('assistant')}Préparer le RDV</button></div>`)
    + (errIA[c.id] ? `<div class="alerte bad mt2" role="alert">${C.icon('alerte')}<div>${esc(errIA[c.id])}</div></div>` : '');
  // Rendu de l'assistant (HTML sûr) quand il existe, sinon celui de la maquette.
  if (vraie && C.ia && typeof C.ia.rendreAnalyse === 'function') {
    try { const h = C.ia.rendreAnalyse(vraie); if (typeof h === 'string' && h) return entete + h; } catch (e) { console.error(e); }
  }
  const dec = (a.decideurs || []).filter(x => x && (x.nom || x.fonction)), vig = (a.vigilance || []).map(x => (x && typeof x === 'object' ? x.point : x)).filter(Boolean);
  return entete + `${a.verdict ? `<p class="verdict">${esc(a.verdict)}</p>` : ''}
  <div class="ia-g">${a.identite.length ? `<div><h3>Identité</h3><dl class="kv">${a.identite.map(([k, v]) => `<dt>${esc(txt(k))}</dt><dd>${esc(txt(v))}</dd>`).join('')}</dl></div>` : ''}
    ${a.signaux.length ? `<div><h3>Signaux</h3>${a.signaux.map(s => `<div class="isig"><b>${esc(txt(s.x))}</b><span class="src">${C.icon('globe')}${esc(txt(s.src))}</span></div>`).join('')}</div>` : ''}
    ${a.angles.length ? `<div><h3>Angle d'attaque</h3>${a.angles.map(([m, sc, x]) => `<div class="score" data-tip="${esc(m)} : ${esc(txt(x))}" tabindex="0"><span class="met ${C.mc(m)}">${esc(m)}</span><div class="bar"><i class="${C.mc(m)}" style="width:${Math.max(0, Math.min(100, +sc || 0))}%"></i></div><b>${Math.round(+sc || 0)}</b><small>${esc(txt(x))}</small></div>`).join('')}</div>` : ''}
    ${dec.length ? `<div><h3>Décideurs</h3><dl class="kv">${dec.map(x => `<dt>${esc(txt(x.fonction))}</dt><dd>${esc(txt(x.nom))}</dd>`).join('')}</dl></div>` : ''}</div>
  ${a.questions.length ? `<div class="ia-q"><h3>À demander en rendez-vous</h3><ol>${a.questions.map(q => `<li>${esc(txt(q))}</li>`).join('')}</ol></div>` : ''}
  ${vig.length ? `<div class="ia-q"><h3>Points de vigilance</h3><ul class="faits">${vig.map(x => `<li>${esc(txt(x))}</li>`).join('')}</ul></div>` : ''}`;
};
const majIA = id => { const el = C.$('#ia'), c = C.compte(S.compte); if (el && c && c.id === id && location.hash === '#compte') el.innerHTML = iaPanel(c); };
// Démonstration : l'analyse de la maquette, simulée étape par étape.
const runIA = id => {
  S.ia[id] = 'run'; S.iaK = 0; const el = () => C.$('#ia');
  const tick = () => { if (C.compte(S.compte) !== C.compte(id) || !el()) { S.ia[id] = 'done'; return; } S.iaK++; if (S.iaK > ETAPES_IA.length) { S.ia[id] = 'done'; el().innerHTML = iaPanel(C.compte(id)); el().classList.add('fade'); return; } el().innerHTML = iaPanel(C.compte(id)); setTimeout(tick, 420); };
  el().innerHTML = iaPanel(C.compte(id)); setTimeout(tick, 420);
};
// Analyse par l'assistant (Copro.ia.analyser, fonction serveur) : l'analyse enregistrée arrive par la synchronisation.
const lancerIA = (id, refaire) => {
  const ia = C.ia && typeof C.ia.analyser === 'function' ? C.ia : null;
  if (!ia || C.estDemo()) { if (C.estDemo()) runIA(id); else C.pasEncore("L'analyse IA"); return; }
  iaEtat();
  if (S.ia[id] === 'run') return;
  const c = C.compte(id), avant = D.analyses[id] && D.analyses[id]._ligne ? D.analyses[id]._ligne.id : null;
  S.ia[id] = 'run'; prog[id] = { k: 0, texte: '' }; delete errIA[id]; majIA(id);
  Promise.resolve().then(() => ia.analyser(id, { refaire: !!refaire, surProgres: p => { progres(id, p); majIA(id); } }))
    .then(async () => {
      C.reconstruire();
      const nouvelle = () => D.analyses[id] && D.analyses[id]._ligne && D.analyses[id]._ligne.id !== avant;
      if (!nouvelle()) { try { await St().synchroniser(); } catch (e) { /* elle arrivera au prochain passage */ } C.reconstruire(); }
      delete S.ia[id];
      if (!D.analyses[id]) errIA[id] = "Analyse terminée, mais pas encore reçue : elle s'affichera à la prochaine synchronisation.";
      majIA(id); C.toast(`Analyse de ${c ? c.nom : 'ce compte'} terminée`);
    })
    .catch(err => { delete S.ia[id]; errIA[id] = err && err.message ? err.message : "L'analyse n'a pas abouti."; majIA(id); C.toast(errIA[id]); });
};

// Historique du compte : échanges (dont les fiches), rendez-vous, relances faites, affaires gagnées ou perdues, débuts de contrat.
const ISSUES = { gagne: 'Gagnée', perdu: 'Perdue' };
const ETATS_RDV = { fait: 'fait', annule: 'annulé', reporte: 'reporté' };
const jourDe = d => { const j = O.joursEntre(d); return j === 0 ? "aujourd'hui" : j === 1 ? 'demain' : j === -1 ? 'hier' : C.fdate(d); };
const historique = c => {
  const ev = [], par = t => St().par(t, 'compte_id', c.id), metier = m => (V.LIBELLES.METIERS[m] || 'autre').toLowerCase();
  c.histo.forEach(h => { const l = h._ligne || {}, d = O.lireDate(l.date_interaction); if (d) ev.push({ d, pill: h.t, x: h.x || 'Échange', fiche: l.reponses ? h.id : null }); });
  par('rdv').forEach(r => { const d = O.lireDate(r.debut); if (d) ev.push({ d, pill: 'RDV', x: r.objet || 'Rendez-vous', meta: [ETATS_RDV[r.statut], r.compte_rendu].filter(Boolean).join(' : '), heure: true, rdv: String(r.id) }); });
  par('relances').filter(r => r.faite).forEach(r => { const d = O.lireDate(r.faite_le) || O.lireDate(r.echeance); if (d) ev.push({ d, pill: 'Relance', x: r.motif, meta: 'faite' }); });
  par('opportunites').filter(o => ISSUES[o.etape]).forEach(o => { const d = O.lireDate(o.date_signature_prevue) || O.lireDate(o.updated_at);
    if (d) ev.push({ d, pill: 'Affaire', x: `${ISSUES[o.etape]} : ${o.titre}`, meta: [o.montant != null ? C.eur(+o.montant) : '', o.etape === 'perdu' ? o.motif_perte : ''].filter(Boolean).join(', ') }); });
  par('contrats').filter(k => k.debut).forEach(k => { const d = O.lireDate(k.debut);
    if (d) ev.push({ d, pill: 'Contrat', x: `Début du contrat ${metier(k.metier)} ${k.est_notre_contrat ? 'chez nous' : k.prestataire ? 'chez ' + k.prestataire : ''}`.trim(), meta: k.detail || '' }); });
  const maint = new Date(), l = [...ev.filter(e => e.d > maint).sort((a, b) => a.d - b.d), ...ev.filter(e => e.d <= maint).sort((a, b) => b.d - a.d)];
  const tout = S.histoTout === c.id, vus = tout ? l : l.slice(0, 8), edit = peutModifier(c);
  const titre = e => (e.rdv && edit ? `<button type="button" class="nom-lien leger" data-rdv="${esc(e.rdv)}" aria-haspopup="dialog">${esc(e.x)}</button>` : esc(e.x));
  return `<div class="bandh"><h2>Historique${l.length ? ` <span class="sub">${l.length}</span>` : ''}</h2>${edit ? `<span class="bandh-acts"><button class="btn sm" id="addh">${C.icon('ajout')}Noter</button><button class="btn sm" id="addrdv">${C.icon('cal')}Rendez-vous</button></span>` : ''}</div>
  ${vus.map(e => `<div class="row"><span class="pill">${esc(e.pill)}</span><div class="t">${titre(e)}${e.meta ? `<br><small>${esc(e.meta)}</small>` : ''}${e.fiche ? `<br><small><a href="#" data-voirfiche="${esc(e.fiche)}">Voir la fiche</a></small>` : ''}</div><small class="sub nowrap">${e.d > maint ? 'à venir, ' : ''}${jourDe(e.d)}${e.heure ? ', ' + heure(e.d) : ''}</small></div>`).join('') || '<p class="empty">Aucun échange pour le moment.</p>'}
  ${l.length > vus.length ? `<button class="btn sm wide-btn" id="histotout">Tout l'historique (${l.length})</button>` : ''}`;
};
const coordonnees = c => {
  const l = c._ligne || {}, edit = peutModifier(c), nr = t => `<span class="sub">${t}</span>`;
  const site = l.site_web ? (/^https:\/\//i.test(l.site_web) ? `<a href="${esc(l.site_web)}" target="_blank" rel="noopener">${esc(l.site_web.replace(/^https:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</a>` : esc(l.site_web)) : '';
  const situe = c.lat != null && c.lon != null;
  const loc = !situe && (c.adresse || c.ville) ? `<br><small class="sub">Pas encore situé sur la carte</small>${edit && !C.estDemo() && enLigne() ? ` <button class="btn sm" id="localiser">${C.icon('pin')}Situer</button>` : ''}` : '';
  return `<div class="bandh"><h2>Coordonnées</h2>${edit ? `<span class="bandh-acts">${C.suivi ? `<button class="btn sm ghost" data-fusion="${esc(c.id)}" data-tip="Regrouper avec une fiche en double">${C.icon('merge')}Fusionner</button>` : ''}<button class="btn sm" id="editc">Modifier</button></span>` : ''}</div>
  <dl class="kv"><dt>Standard</dt><dd>${c.tel ? `<a href="tel:${esc(c.tel.replace(/[^\d+]/g, ''))}">${esc(c.tel)}</a>` : nr('non renseigné')}</dd><dt>Ouverture</dt><dd>${c.horaires ? esc(c.horaires) : nr('non renseignée')}</dd>
    <dt>Adresse</dt><dd>${c.adresse ? esc(c.adresse) : nr('non renseignée')}${loc}</dd>${c.email ? `<dt>E-mail</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>` : ''}${site ? `<dt>Site</dt><dd>${site}</dd>` : ''}</dl>`;
};
const contacts = c => { const edit = peutModifier(c);
  return `<div class="bandh"><h2>Contacts</h2>${edit ? `<button class="btn sm" id="addc">${C.icon('ajout')}Ajouter</button>` : ''}</div>
  ${c.contacts.map(k => { const npc = !!(k._ligne && k._ligne.ne_pas_contacter), bloque = npc || c.npc, nom = `${k.civ ? esc(k.civ) + ' ' : ''}${esc(k.nom)}`;
    return `<div class="row"><div class="av" aria-hidden="true">${esc(C.ini(k.nom))}</div><div class="t">${edit ? `<button type="button" class="nom-lien" data-contact="${esc(k.id)}" aria-haspopup="dialog" aria-label="Modifier ${esc(k.nom)}">${nom}</button>` : `<b>${nom}</b>`}<br><small>${esc(k.fonction)}</small>${npc ? ' <span class="pill red" tabindex="0" data-tip="S\'est opposé à la prospection (RGPD) : ne pas le démarcher">ne pas démarcher</span>' : ''}</div>
      ${!bloque && k.tel ? `<a class="btn sm ico" href="tel:${esc(k.tel.replace(/[^\d+]/g, ''))}" aria-label="Appeler ${esc(k.nom)}" data-tip="${esc(k.tel)}">${C.icon('tel')}</a>` : ''}${!bloque && k.email ? `<a class="btn sm ico" href="mailto:${esc(k.email)}" aria-label="Écrire à ${esc(k.nom)}" data-tip="${esc(k.email)}">${C.icon('mail')}</a>` : ''}</div>`; }).join('') || '<p class="empty">Aucun contact : à compléter lors de la visite.</p>'}`; };
const ETAPES = D.etapes.map(e => e[0]);
// Page du compte : l'essentiel en haut (bandeau de suivi), le reste en onglets. On revient sur « Synthèse » en changeant de compte.
const ONGLETS = [['synthese', 'Synthèse'], ['histo', 'Historique'], ['ia', 'Analyse IA']];
const ongletDe = c => { if (S.ongletPour !== c.id) { S.ongletPour = c.id; S.ongletCompte = 'synthese'; } return ONGLETS.some(([k]) => k === S.ongletCompte) ? S.ongletCompte : 'synthese'; };
const nbHisto = c => c.histo.length + St().par('rdv', 'compte_id', c.id).filter(r => !r.deleted_at).length;
const montrerOnglet = (k, focus) => {
  S.ongletCompte = k;
  ONGLETS.forEach(([x]) => { const b = C.$('#og_' + x), p = C.$('#op_' + x); if (b) { b.setAttribute('aria-selected', x === k); b.tabIndex = x === k ? 0 : -1; } if (p) p.hidden = x !== k; });
  if (focus) { const b = C.$('#og_' + k); if (b) b.focus(); }
};
// Doublon probable de ce compte (même nom, SIRET ou téléphone) : proposition de fusion.
const doublonsDe = c => {
  if (!C.suivi || !peutModifier(c)) return '';
  const l = C.suivi.doublonsPossibles().filter(p => p.a.id === c.id || p.b.id === c.id).slice(0, 2);
  return l.map(p => { const o = p.a.id === c.id ? p.b : p.a;
    return `<div class="alerte warn mb" role="note">${C.icon('merge')}<div><b>Doublon probable (${esc(p.pourquoi)}) : ${esc(o.nom)}${o.ville ? ', ' + esc(o.ville) : ''}</b><p>Regroupe les deux fiches pour ne garder qu'un historique.</p><button class="btn sm mt" data-fusion="${esc(c.id)}|${esc(o.id)}">${C.icon('merge')}Fusionner</button> <a href="#" class="btn sm ghost mt" data-compte="${esc(o.id)}">Voir l'autre fiche</a></div></div>`; }).join('');
};
// Puces d'en-tête : standard (appel, copie), adresse (Waze), horaires, e-mail, interlocuteurs, ajout d'un interlocuteur.
const puces = (c, edit) => {
  const npc = c.npc, l = c._ligne || {}, tel = c.tel ? c.tel.replace(/[^\d+]/g, '') : '';
  const p = [];
  if (c.tel) p.push(`<span class="puce">${C.icon('tel')}${npc ? esc(c.tel) : `<a href="tel:${esc(tel)}">${esc(c.tel)}</a>`}<button type="button" class="puce-b" data-copier="${esc(c.tel)}" aria-label="Copier le numéro" title="Copier">${C.icon('copy')}</button></span>`);
  else if (edit) p.push(`<button type="button" class="puce vide" data-act="modifier">${C.icon('tel')}Ajouter le standard</button>`);
  if (c.adresse) p.push(`<a class="puce" href="${esc(C.waze(c))}" target="_blank" rel="noopener" title="Itinéraire Waze">${C.icon('pin')}${esc(c.adresse)}</a>`);
  if (c.horaires) p.push(`<span class="puce" title="Ouverture">${C.icon('cal')}${esc(c.horaires)}</span>`);
  else if (edit) p.push(`<button type="button" class="puce vide" data-act="modifier">${C.icon('cal')}Ajouter des horaires</button>`);
  if (l.email && !npc) p.push(`<button type="button" class="puce" data-mail="${esc(c.id)}" title="Écrire">${C.icon('mail')}${esc(l.email)}</button>`);
  const prin = x => (x._ligne && x._ligne.principal ? 1 : 0), k = c.contacts.slice().sort((a, b) => prin(b) - prin(a)).slice(0, 4).map(x => {
    const n = `<span class="puce-av" aria-hidden="true">${esc(C.ini(x.nom))}</span>${esc([x.civ, x.nom].filter(Boolean).join(' '))}${x.fonction ? `<small>${esc(x.fonction)}</small>` : ''}`;
    return edit ? `<button type="button" class="puce" data-contact="${esc(x.id)}" title="Voir ou modifier">${n}</button>` : `<span class="puce">${n}</span>`; });
  if (edit) k.push(`<button type="button" class="puce vide" data-act="contact">${C.icon('user')}Interlocuteur</button>`);
  return `<div class="hero-puces">${p.join('')}</div>${k.length ? `<div class="hero-puces">${k.join('')}</div>` : ''}`;
};
// Téléphone : les gestes du terrain en tuiles sous le nom du compte (appeler, Waze, noter, relance, RDV, mail, fiche, tournée).
// Le simulateur reste dans « Plus » : sur le terrain, il encombre plus qu'il ne sert.
const tuilesCompte = (c, edit) => {
  const t = telDe(c), mail = !c.npc && (c.email || c.contacts.some(x => x.email));
  const tu = (ic, l, attrs, cls = '') => { const lien = attrs.startsWith('href'); return `<${lien ? 'a' : 'button type="button"'} class="tuile${cls}" ${attrs}>${C.icon(ic)}<span>${l}</span></${lien ? 'a' : 'button'}>`; };
  const l = [t ? tu('tel', 'Appeler', `href="tel:${esc(t)}"`, ' pri') : '', tu('nav', 'Waze', `href="${esc(C.waze(c))}" target="_blank" rel="noopener"`),
    ...(edit && C.suivi ? [tu('ajout', 'Noter', 'data-act="noter"'), tu('refresh', 'Relance', `data-relancer="${esc(c.id)}"`), tu('cal', 'RDV', 'data-act="rdv"'), mail ? tu('mail', 'Mail', `data-mail="${esc(c.id)}"`) : ''] : []),
    tu('fiche', 'Fiche', 'id="tofiche"'), tu('tournee', 'Tournée', 'id="totour"')].filter(Boolean);
  const n = l.length, cols = n <= 4 ? n : n <= 6 ? 3 : 4;
  return `<div class="tuiles" style="--cols:${cols}" role="group" aria-label="Actions sur ${esc(c.nom)}">${l.join('')}</div>`;
};
C.screens.compte = { render() {
  T.noterFocus('compte');
  const c = C.compte(S.compte), opps = D.opps.filter(o => o.compte === c.id), mk = D.marches.filter(m => m.lie === c.id), edit = peutModifier(c), og = ongletDe(c);
  const ct = c.contrats.filter(k => k.fin).map(k => ({ c, k, d: C.rel(k.fin) })).sort((a, b) => a.d - b.d);
  return `<div class="head${C.suivi ? ' cpt-hero' : ''}" data-ecran="compte"><div class="hero-id">${C.suivi ? `<span class="hero-av" aria-hidden="true">${esc(C.ini(c.nom))}</span>` : ''}<div><p class="crumb"><a href="#portefeuille">Portefeuille</a> › ${esc(c.type)}</p><h1>${esc(c.nom)}</h1>
    <p class="meta">${couverture(c)}<span>${esc(c.taille)}${c.ville ? ', ' + esc(c.ville) : ''}</span><span class="pill ${c.statut === 'Client' ? 'ok' : ''}">${esc(c.statut)}</span>${c.npc ? '<span class="pill red">Ne pas démarcher</span>' : ''}${C.voitEquipe() ? `<span class="sub">suivi par ${esc(C.nomUser(c.owner) || 'personne')}</span>` : ''}</p></div></div>
    ${C.tel() ? tuilesCompte(c, edit) : `<div class="acts"><a class="btn" href="${esc(C.waze(c))}" target="_blank" rel="noopener">${C.icon('nav')}Waze</a><button class="btn" id="totour">${C.icon('tournee')}Tournée</button><button class="btn" id="tosim">${C.icon('simulateur')}Simuler</button><button class="btn pri" id="tofiche">${C.icon('fiche')}Remplir une fiche</button></div>`}
    ${C.suivi ? puces(c, edit) : ''}</div>
  ${c.npc ? `<div class="alerte bad mb" role="note">${C.icon('alerte')}<div><b>La structure s'oppose à la prospection${c.npcMotif ? ' : ' + esc(c.npcMotif) : ''}.</b> Pas d'appel, d'e-mail ni de visite commerciale ; tu peux répondre à ses demandes.</div></div>` : ''}
  ${C.suivi ? C.suivi.resumeCompte(c) : ''}
  ${doublonsDe(c)}
  ${C.suivi ? `<div class="onglets" role="tablist" aria-label="Sections du compte">${ONGLETS.map(([k, l]) => `<button type="button" role="tab" id="og_${k}" data-onglet="${k}" aria-controls="op_${k}" aria-selected="${k === og}" tabindex="${k === og ? 0 : -1}">${l}${k === 'histo' && nbHisto(c) ? ` <span class="sub">${nbHisto(c)}</span>` : ''}</button>`).join('')}</div>` : ''}
  <div class="cpt"${C.suivi ? ` role="tabpanel" id="op_synthese" aria-labelledby="og_synthese"${og === 'synthese' ? '' : ' hidden'}` : ''}>
    <div class="grid">
      ${C.suivi ? '' : `<section class="card ia" id="ia" aria-live="polite">${iaPanel(c)}</section>`}
      <section class="card"><div class="bandh"><h2>Contrats en place${c.contrats.length ? ` <span class="sub">${c.contrats.length}</span>` : ''}</h2>${edit ? `<button class="btn sm" id="addk">${C.icon('ajout')}Ajouter</button>` : ''}</div>${ct.length ? C.frise(ct, 24, false, edit) : ''}
        ${c.contrats.filter(k => !k.fin).map(k => `<div class="row"><span class="met ${C.mc(k.type)}">${esc(k.type)}</span><div class="t">${edit ? lienContrat(k) : esc(k.prestataire)}<br><small>${esc(k.detail)}</small></div><span class="sub">fin inconnue</span></div>`).join('')}
        ${c.contrats.length ? '' : `<p class="empty">Aucun contrat connu : la fiche de prospection${edit ? ', l\'import ou « Ajouter »' : ' ou l\'import'} les fera apparaître.</p>`}</section>
      ${C.suivi ? '' : `<section class="card" id="histo">${historique(c)}</section>`}
    </div>
    <div class="grid">
      <section class="card">${coordonnees(c)}</section>
      <section class="card">${contacts(c)}</section>
      <section class="card"><div class="bandh"><h2>Affaires en cours</h2><span class="bandh-acts"><a href="#pipeline">Pipeline</a>${edit && C.nouvelleAffaire ? `<button class="btn sm" id="addopp">${C.icon('ajout')}Nouvelle</button>` : ''}</span></div>${opps.map(o => { const k = ETAPES.indexOf(o.etape);
        return `<div class="row opp"><div class="t">${edit && C.ouvrirAffaire ? `<button type="button" class="nom-lien" data-ouvriraff="${esc(o.id)}" aria-haspopup="dialog">${esc(o.titre)}</button>` : `<b>${esc(o.titre)}</b>`}<span class="stn" role="img" aria-label="Étape : ${esc(o.etape)}" data-tip="${esc(o.etape)}">${ETAPES.map((e, i) => `<i class="${i <= k ? 'on' : ''}"></i>`).join('')}</span></div>${o._ligne && o._ligne.montant == null ? '<span class="sub nowrap">à chiffrer</span>' : `<b class="num">${C.eur(o.montant)}</b>`}</div>`; }).join('') || '<p class="empty">Aucune affaire.</p>'}</section>
      ${mk.length ? `<section class="card"><div class="bandh"><h2>Appel d'offres en cours</h2></div>${mk.map(m => `<div class="row"><span class="borne ${m.limite.j <= 15 ? 'r' : ''}"><b>J-${m.limite.j}</b></span><div class="t"><b>${esc(m.titre)}</b><br><small>${esc(m.estim)}</small></div></div>`).join('')}</section>` : ''}
    </div>
  </div>
  ${C.suivi ? `<div role="tabpanel" id="op_histo" aria-labelledby="og_histo"${og === 'histo' ? '' : ' hidden'}><section class="card" id="histo">${historique(c)}</section></div>
  <div role="tabpanel" id="op_ia" aria-labelledby="og_ia"${og === 'ia' ? '' : ' hidden'}><section class="card ia" id="ia" aria-live="polite">${iaPanel(c)}</section></div>` : ''}`;
}, after() {
  T.rendreFocus('compte');
  if (!S.iaAuto) return;
  S.iaAuto = false;
  if (C.suivi) montrerOnglet('ia');
  const c = C.compte(S.compte);
  // Lien d'un signal : en démonstration l'analyse se rejoue ; sinon on montre l'analyse enregistrée (jamais de nouvelle analyse payante sans clic).
  if (C.estDemo() && !S.ia[S.compte]) runIA(S.compte); else { const el = C.$('#ia'); if (el && c && D.analyses[c.id]) el.scrollIntoView({ block: 'nearest' }); }
} };

// ---------- Fenêtres : compte, contact ----------
const options = (paires, choisi) => paires.map(([v, l]) => `<option value="${esc(v)}" ${v === choisi ? 'selected' : ''}>${esc(l)}</option>`).join('');
const champ = (id, label, valeur, attrs = '', cls = '') => `<label class="f${cls ? ' ' + cls : ''}">${label}<input type="text" id="${id}" value="${esc(valeur == null ? '' : valeur)}" ${attrs}></label>`;
const val = id => { const el = C.$('#' + id); return el ? el.value : undefined; };
const montrer = (boite, err, champs) => {
  const b = C.$('#' + boite); if (!b) { echec(err); return; }
  b.innerHTML = `${C.icon('alerte')}<div>${esc(err && err.message ? err.message : "L'enregistrement n'a pas abouti")}</div>`; b.hidden = false;
  const el = err && err.champ && champs[err.champ] && C.$('#' + champs[err.champ]); if (el) el.focus();
};
const occuper = (form, oui, texte) => {
  form.querySelectorAll('button:not([data-close])').forEach(b => { b.disabled = oui; });
  const ok = form.querySelector('[type=submit]'); if (!ok) return;
  if (!ok.dataset.l) ok.dataset.l = ok.textContent;
  ok.textContent = oui && texte ? texte : ok.dataset.l;
};
const CHAMPS_COMPTE = { nom: 'cf_nom', code_postal: 'cf_cp', siret: 'cf_siret', email: 'cf_email', population: 'cf_pop' };
const formCompte = (v, id) => `<form id="cf_form" class="grid g2" novalidate${id ? ` data-id="${esc(id)}"` : ''}>
  ${champ('cf_nom', 'Nom de la structure', v.nom, 'maxlength="200" autocomplete="off" placeholder="Mairie de…"', 'wide')}
  <label class="f">Type<select id="cf_type">${options(Object.entries(V.LIBELLES.TYPES), v.type || 'mairie')}</select></label>
  <label class="f">Statut<select id="cf_statut">${options([['prospect', 'Prospect'], ['client', 'Client'], ['suspect', 'Suspect (à qualifier)']], v.statut || 'prospect')}</select></label>
  ${champ('cf_adresse', 'Adresse', v.adresse, 'maxlength="200" autocomplete="off" placeholder="2 place de la Mairie"', 'wide')}
  ${champ('cf_cp', 'Code postal', v.code_postal, 'maxlength="5" inputmode="numeric" autocomplete="off"')}
  ${champ('cf_ville', 'Ville', v.ville, 'maxlength="120" autocomplete="off"')}
  ${champ('cf_tel', 'Téléphone du standard', v.telephone, 'maxlength="40" inputmode="tel" autocomplete="off"')}
  ${champ('cf_siret', 'SIRET, facultatif', v.siret, 'maxlength="17" inputmode="numeric" autocomplete="off"')}
  ${id ? `${champ('cf_horaires', "Jours et horaires d'ouverture", v.horaires, 'maxlength="300"', 'wide')}
    ${champ('cf_pop', 'Habitants', v.population, 'maxlength="9" inputmode="numeric"')}
    ${champ('cf_eff', 'Effectif', v.effectif, 'maxlength="60" placeholder="12 salariés"')}
    <label class="f">E-mail<input type="email" id="cf_email" value="${esc(v.email || '')}" maxlength="200" autocomplete="off"></label>
    ${champ('cf_site', 'Site web', v.site_web, 'maxlength="300" inputmode="url" placeholder="https://"')}
    <label class="check wide"><input type="checkbox" id="cf_npc" ${v.ne_pas_contacter ? 'checked' : ''}>La structure s'oppose à la prospection (RGPD) : ne plus la démarcher</label>
    ${champ('cf_npc_motif', 'Motif, facultatif', v.ne_pas_contacter_motif, 'maxlength="300" placeholder="Demande du secrétariat, liste d’opposition…"', 'wide')}` : ''}
  <div class="alerte bad wide" id="cf_err" role="alert" hidden></div>
  <div class="acts wide" id="cf_acts"><button class="btn pri" type="submit">${id ? 'Enregistrer' : 'Créer le compte'}</button><button class="btn" type="button" data-close>Annuler</button></div>
</form>`;
const lireCompte = () => { const f = { nom: val('cf_nom'), type: val('cf_type'), statut: val('cf_statut'), adresse: val('cf_adresse'), code_postal: val('cf_cp'), ville: val('cf_ville'), telephone: val('cf_tel'), siret: val('cf_siret') };
  if (C.$('#cf_horaires')) Object.assign(f, { horaires: val('cf_horaires'), population: val('cf_pop'), effectif: val('cf_eff'), email: val('cf_email'), site_web: val('cf_site') });
  if (C.$('#cf_npc')) Object.assign(f, { ne_pas_contacter: C.$('#cf_npc').checked, ne_pas_contacter_motif: val('cf_npc_motif') });
  return f; };
let verifie = null, enCours = false;
const cleForm = f => [T.normNom(f.nom), String(f.code_postal || '').replace(/\s/g, '').toUpperCase(), String(f.siret || '').replace(/\s/g, '')].join('|');
const modalCompte = () => {
  verifie = null;
  // Démonstration : l'exemple de la maquette, déjà suivi par un collègue, pour voir l'alerte de doublon.
  const v = C.estDemo() ? { nom: 'Mairie de Roche-Haute', code_postal: '88520', ville: 'Roche-Haute' } : {};
  C.modal(`<h2>Nouveau compte</h2><p class="sub">Co'Pro vérifie d'abord qu'un collègue ne le suit pas déjà.</p>${formCompte(v)}`);
  const n = C.$('#cf_nom'); if (n) n.focus();
  // Démonstration : l'alerte s'affiche tout de suite, comme dans la maquette.
  if (C.estDemo()) T.doublons(v).then(r => { if (C.$('#cf_form') && !verifie && r.liste.length && cleForm(lireCompte()) === cleForm(v)) { verifie = { cle: cleForm(v), ...r }; afficherDoublons(r); } });
};
const modalModifier = c => {
  const l = c._ligne || {};
  verifie = null;
  C.modal(`<h2>Modifier le compte</h2><p class="sub">${esc(c.nom)}</p>${formCompte(l, c.id)}`);
};
const afficherDoublons = r => {
  const form = C.$('#cf_form'), acts = C.$('#cf_acts'); if (!form || !acts) return;
  const siret = r.liste.some(x => x.siret), ouvrir = x => (x.compte_id && C.compte(x.compte_id) ? `<button type="button" class="btn sm mt" data-compte="${esc(x.compte_id)}">Ouvrir le compte</button>` : '');
  const html = r.liste.map(x => x.est_a_moi
    ? `<div class="alerte info">${C.icon('info')}<div><b>Déjà dans ton portefeuille</b><p>${esc(x.nom)}${x.ville ? ', ' + esc(x.ville) : ''}</p>${ouvrir(x)}</div></div>`
    : `<div class="alerte warn">${C.icon('alerte')}<div><b>Déjà suivi par ${esc(x.suivi_par)}</b><p>${esc(x.nom)}${x.ville ? ', ' + esc(x.ville) : ''}. Demande-lui avant de démarcher, ou demande une réattribution à l'admin.</p>${ouvrir(x)}</div></div>`).join('')
    + (siret ? `<div class="alerte bad">${C.icon('alerte')}<div><b>Ce SIRET est déjà suivi</b><p>Un même établissement ne peut être suivi qu'une fois : corrige le SIRET ou ouvre le compte existant.</p></div></div>`
      : `<p class="sub">${r.horsLigne ? 'Vérifié sur ce poste seulement (hors connexion). ' : r.erreur ? 'Vérifié sur ce poste seulement (serveur injoignable). ' : ''}Si c'est bien une autre structure, crée-la quand même.</p>`);
  let box = C.$('#cf_doublons');
  if (!box) { acts.insertAdjacentHTML('beforebegin', '<div class="wide doublons" id="cf_doublons" aria-live="polite"></div>'); box = C.$('#cf_doublons'); }
  box.innerHTML = html;
  const ok = form.querySelector('[type=submit]'); ok.dataset.l = siret ? 'Créer le compte' : 'Créer quand même'; ok.textContent = ok.dataset.l; ok.disabled = siret;
};
// Champs modifiés après une alerte de doublon : nouvelle vérification au prochain envoi.
const oublierDoublons = () => {
  if (!verifie) return; verifie = null;
  const box = C.$('#cf_doublons'); if (box) box.remove();
  const ok = C.$('#cf_form [type=submit]'); if (ok) { ok.dataset.l = 'Créer le compte'; ok.textContent = ok.dataset.l; ok.disabled = false; }
};
const soumettreCompte = async () => {
  const form = C.$('#cf_form'); if (!form || enCours) return;
  const id = form.dataset.id, f = lireCompte(), boite = C.$('#cf_err'); if (boite) boite.hidden = true;
  let l; try { l = T.colonnesCompte(f); } catch (err) { montrer('cf_err', err, CHAMPS_COMPTE); return; }
  enCours = true;
  try {
    if (id) {
      occuper(form, true, 'Enregistrement…');
      const r = await T.modifierCompte(id, f);
      C.close();
      dit(r.adresse && r.tente ? (r.localise ? 'Compte modifié, nouvelle adresse située sur la carte' : 'Compte modifié, nouvelle adresse introuvable sur la carte') : 'Compte modifié');
      return;
    }
    const cle = cleForm(f);
    if (!verifie || verifie.cle !== cle) {
      occuper(form, true, 'Vérification…');
      const r = await T.doublons(l);
      verifie = { cle, ...r };
      occuper(form, false);
      if (r.liste.length) { afficherDoublons(r); return; }
    } else if (verifie.liste.some(x => x.siret)) return;
    occuper(form, true, 'Création…');
    const r = await T.creerCompte(f);
    C.close(); C.reconstruire();
    S.compte = r.ligne.id; const deja = location.hash === '#compte'; C.go('compte'); if (deja) C.render();
    dit(r.tente && !r.localise ? 'Compte créé, adresse introuvable sur la carte' : 'Compte créé');
  } catch (err) { occuper(form, false); montrer('cf_err', err, CHAMPS_COMPTE); }
  finally { enCours = false; }
};

const CHAMPS_CONTACT = { nom: 'ct_nom', email: 'ct_email' };
const modalContact = (c, id) => {
  const k = id ? St().ligne('contacts', id) : null; if (id && !k) return;
  const v = k || {};
  C.modal(`<h2>${k ? 'Modifier le contact' : 'Nouveau contact'}</h2><p class="sub">${esc(c.nom)}</p>
  <form id="ct_form" class="grid g2" novalidate data-cpt="${esc(c.id)}"${k ? ` data-id="${esc(k.id)}"` : ''}>
    <label class="f">Civilité<select id="ct_civ">${options([['', '—'], ['Mme', 'Mme'], ['M.', 'M.']], v.civilite || '')}</select></label>
    ${champ('ct_prenom', 'Prénom', v.prenom, 'maxlength="80" autocomplete="off"')}
    ${champ('ct_nom', 'Nom', v.nom, 'maxlength="120" autocomplete="off"')}
    ${champ('ct_fn', 'Fonction', v.fonction, 'maxlength="120" autocomplete="off" placeholder="Secrétaire de mairie"')}
    ${champ('ct_tel', 'Téléphone', v.telephone || v.mobile, 'maxlength="40" inputmode="tel" autocomplete="off"')}
    <label class="f">E-mail<input type="email" id="ct_email" value="${esc(v.email || '')}" maxlength="200" autocomplete="off"></label>
    <label class="check wide"><input type="checkbox" id="ct_npc" ${v.ne_pas_contacter ? 'checked' : ''}>S'oppose à la prospection (RGPD) : ne plus le démarcher</label>
    <div class="alerte bad wide" id="ct_err" role="alert" hidden></div>
    <div class="acts wide" id="ct_acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Annuler</button>${k ? `<button class="btn ghost" type="button" id="ct_suppr">${C.icon('trash')}Supprimer</button>` : ''}</div>
  </form>`);
  const n = C.$(k ? '#ct_prenom' : '#ct_civ'); if (n) n.focus();
};
const soumettreContact = async () => {
  const form = C.$('#ct_form'); if (!form || enCours) return;
  const f = { civilite: val('ct_civ'), prenom: val('ct_prenom'), nom: val('ct_nom'), fonction: val('ct_fn'), telephone: val('ct_tel'), email: val('ct_email') };
  const npc = C.$('#ct_npc'); if (npc) f.ne_pas_contacter = npc.checked;
  try { T.colonnesContact(f); } catch (err) { montrer('ct_err', err, CHAMPS_CONTACT); return; }
  enCours = true; occuper(form, true, 'Enregistrement…');
  try {
    await T.enregistrerContact(form.dataset.cpt, f, form.dataset.id || null);
    C.close(); dit(form.dataset.id ? 'Contact modifié' : 'Contact ajouté');
  } catch (err) { occuper(form, false); montrer('ct_err', err, CHAMPS_CONTACT); }
  finally { enCours = false; }
};

// Échange, rendez-vous, contrat : fenêtres de la page du compte.
const optsContacts = (c, choisi = '') => `<option value="">Personne en particulier</option>${c.contacts.map(k => `<option value="${esc(k.id)}" ${k.id === choisi ? 'selected' : ''}>${esc(k.nom)}${k.fonction ? ', ' + esc(k.fonction) : ''}</option>`).join('')}`;
const dansJours = n => O.jourISO(new Date(Date.now() + n * 864e5));
const modalEchange = c => {
  const auj = O.jourISO();
  C.modal(`<h2>Noter un échange</h2><p class="sub">${esc(c.nom)}</p>
  <form id="hx_form" class="grid g2" novalidate data-cpt="${esc(c.id)}">
    <label class="f">Type<select id="hx_type">${options([['appel', 'Appel'], ['visite', 'Visite'], ['email', 'E-mail'], ['rdv', 'Rendez-vous'], ['courrier', 'Courrier'], ['salon', 'Salon'], ['note', 'Note']], 'appel')}</select></label>
    <label class="f">Jour<input type="date" id="hx_date" value="${auj}" max="${auj}"></label>
    ${c.contacts.length ? `<label class="f wide">Avec<select id="hx_contact">${optsContacts(c)}</select></label>` : ''}
    <label class="f wide">Ce qui s'est dit<textarea id="hx_texte" rows="4" maxlength="4000" placeholder="Rappel de la secrétaire : devis copieur attendu avant le conseil de mars."></textarea></label>
    <label class="check wide"><input type="checkbox" id="hx_rel">Prévoir une relance</label>
    <div class="grid g2 wide" id="hx_relz" hidden>
      <label class="f">Le<input type="date" id="hx_rel_date" value="${dansJours(7)}" min="${auj}"></label>
      ${champ('hx_rel_motif', 'Pour', '', 'maxlength="500" autocomplete="off" placeholder="Envoyer le devis"')}
    </div>
    <div class="alerte bad wide" id="hx_err" role="alert" hidden></div>
    <div class="acts wide"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Annuler</button></div>
  </form>`);
  const t = C.$('#hx_texte'); if (t) t.focus();
};
const DUREES = [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h'], [240, '4 h']];
const modalRdv = (c, id, init = {}) => {
  const r = id ? St().ligne('rdv', id) : null; if (id && (!r || r.deleted_at)) return;
  const v = r || {}, d = r ? O.lireDate(r.debut) : null, duree = String(v.duree_minutes || 60);
  const durees = DUREES.map(([m, l]) => [String(m), l]); if (!durees.some(([m]) => m === duree)) durees.push([duree, `${duree} min`]);
  C.modal(`<h2>${r ? 'Rendez-vous' : 'Nouveau rendez-vous'}</h2><p class="sub">${esc(c.nom)}</p>
  <form id="rv_form" class="grid g2" novalidate data-cpt="${esc(c.id)}"${r ? ` data-id="${esc(r.id)}"` : ''}>
    ${champ('rv_objet', 'Objet', r ? v.objet : init.objet, 'maxlength="200" autocomplete="off" placeholder="Présentation de l\'offre copieurs"', 'wide')}
    <label class="f">Jour<input type="date" id="rv_date" value="${d ? O.jourISO(d) : esc(init.date || dansJours(1))}"></label>
    <label class="f">Heure<input type="time" id="rv_heure" value="${d ? O.hhmm(O.minutesDuJour(r.debut)) : '09:00'}" step="300"></label>
    <label class="f">Durée<select id="rv_duree">${options(durees, duree)}</select></label>
    ${c.contacts.length ? `<label class="f">Avec<select id="rv_contact">${optsContacts(c, v.contact_id ? String(v.contact_id) : '')}</select></label>` : ''}
    ${champ('rv_lieu', 'Lieu', r ? v.lieu : c.adresse, 'maxlength="300" autocomplete="off" placeholder="Adresse, ou « en visio »"', 'wide')}
    ${r ? `<label class="f">Statut<select id="rv_statut">${options([['prevu', 'Prévu'], ['fait', 'Fait'], ['reporte', 'Reporté'], ['annule', 'Annulé']], v.statut || 'prevu')}</select></label>
    <label class="f wide">Compte rendu<textarea id="rv_cr" rows="3" maxlength="4000" placeholder="Décisions, prochaines étapes…">${esc(v.compte_rendu || '')}</textarea></label>` : ''}
    <p class="foot-note wide">${C.icon('info')}Le rendez-vous du jour s'affiche dans « Ma journée », avec la route et Waze.</p>
    <div class="alerte bad wide" id="rv_err" role="alert" hidden></div>
    <div class="acts wide" id="rv_acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Annuler</button>${r && C.suivi ? `<button class="btn" type="button" data-agenda="${esc(r.id)}">${C.icon('cal')}Ajouter à mon agenda</button>` : ''}${r ? `<button class="btn ghost" type="button" id="rv_suppr">${C.icon('trash')}Supprimer</button>` : ''}</div>
  </form>`);
};
// Depuis la fiche de prospection : rendez-vous pré-rempli (jour, objet).
C.planifierRdv = (id, init) => { const c = C.compte(id); if (c && peutModifier(c)) modalRdv(c, null, init); };
const modalContrat = (c, id) => {
  const k = id ? St().ligne('contrats', id) : null; if (id && (!k || k.deleted_at)) return;
  const v = k || {}, nous = !!v.est_notre_contrat;
  C.modal(`<h2>${k ? 'Modifier le contrat' : 'Nouveau contrat'}</h2><p class="sub">${esc(c.nom)}</p>
  <form id="kt_form" class="grid g2" novalidate data-cpt="${esc(c.id)}"${k ? ` data-id="${esc(k.id)}"` : ''}>
    <label class="f">Métier<select id="kt_metier">${options([['copieurs', 'Copieurs'], ['telephonie', 'Téléphonie fixe'], ['mobile', 'Téléphonie mobile'], ['internet', 'Internet'], ['informatique', 'Informatique'], ['autre', 'Autre']], v.metier || 'copieurs')}</select></label>
    ${champ('kt_presta', 'Prestataire', nous ? '' : v.prestataire, `maxlength="120" autocomplete="off" placeholder="Opérateur, loueur…"${nous ? ' disabled' : ''}`)}
    <label class="check wide"><input type="checkbox" id="kt_nous" ${nous ? 'checked' : ''}>C'est notre contrat : le client est équipé par nous</label>
    ${champ('kt_detail', 'Matériel ou détail', v.detail, 'maxlength="300" autocomplete="off" placeholder="Copieur A3 couleur, 3 lignes analogiques…"', 'wide')}
    <label class="f">Début<input type="date" id="kt_debut" value="${esc(v.debut || '')}"></label>
    <label class="f">Fin<input type="date" id="kt_fin" value="${esc(v.fin || '')}"></label>
    <label class="f">Durée<span class="unit"><input type="number" id="kt_duree" min="1" max="240" step="1" value="${v.duree_mois != null ? esc(v.duree_mois) : ''}"><i>mois</i></span></label>
    <label class="f">Loyer<span class="unit"><input type="number" id="kt_loyer" min="0" step="any" value="${v.loyer != null ? esc(v.loyer) : ''}"><i>€</i></span></label>
    <label class="f">Payé par<select id="kt_per">${options([['mois', 'mois'], ['trimestre', 'trimestre'], ['semestre', 'semestre'], ['annee', 'an']], v.periodicite || 'mois')}</select></label>
    <label class="f wide">Notes<textarea id="kt_notes" rows="2" maxlength="2000">${esc(v.notes || '')}</textarea></label>
    <p class="foot-note wide">${C.icon('info')}Sans fin saisie, elle se calcule avec le début et la durée. La fin place le contrat dans les échéances et la frise.</p>
    <div class="alerte bad wide" id="kt_err" role="alert" hidden></div>
    <div class="acts wide" id="kt_acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Annuler</button>${k ? `<button class="btn ghost" type="button" id="kt_suppr">${C.icon('trash')}Supprimer</button>` : ''}</div>
  </form>`);
};
// Envoi commun : nombre mal saisi signalé, contrôles avant écriture, bouton occupé pendant l'enregistrement.
const soumettreFenetre = async (formId, boite, champs, lire, travail, message, apres) => {
  const form = C.$('#' + formId); if (!form || enCours) return;
  const mauvais = [...form.querySelectorAll('input[type="number"]')].find(x => x.validity && x.validity.badInput);
  if (mauvais) { montrer(boite, erreur('Nombre illisible : corrige le champ.'), {}); mauvais.focus(); return; }
  enCours = true; occuper(form, true, 'Enregistrement…');
  try { const f = lire(), res = await travail(form, f); C.close(); dit(message(form, f)); if (apres) apres(res, form, f); }
  catch (err) { occuper(form, false); montrer(boite, err, champs); }
  finally { enCours = false; }
};
const CHAMPS_ECHANGE = { texte: 'hx_texte', date: 'hx_date', contact: 'hx_contact', motif: 'hx_rel_motif', echeance: 'hx_rel_date' };
const CHAMPS_RDV = { date: 'rv_date', heure: 'rv_heure', duree: 'rv_duree', contact: 'rv_contact' };
const CHAMPS_CONTRAT = { debut: 'kt_debut', fin: 'kt_fin', duree_mois: 'kt_duree', loyer: 'kt_loyer' };
const soumettreEchange = () => soumettreFenetre('hx_form', 'hx_err', CHAMPS_ECHANGE, () => {
  const rel = C.$('#hx_rel');
  return { type: val('hx_type'), date: val('hx_date'), contact: val('hx_contact'), texte: val('hx_texte'), relance: rel && rel.checked ? { echeance: val('hx_rel_date'), motif: val('hx_rel_motif') } : null };
}, (form, f) => T.noterEchange(form.dataset.cpt, f), (form, f) => (f.relance ? 'Échange noté, relance prévue' : 'Échange noté'));
const soumettreRdv = () => soumettreFenetre('rv_form', 'rv_err', CHAMPS_RDV, () => {
  const f = { objet: val('rv_objet'), date: val('rv_date'), heure: val('rv_heure'), duree: val('rv_duree'), contact: val('rv_contact'), lieu: val('rv_lieu') };
  if (C.$('#rv_statut')) { f.statut = val('rv_statut'); f.compte_rendu = val('rv_cr'); }
  return f;
}, (form, f) => T.enregistrerRdv(form.dataset.cpt, f, form.dataset.id || null), form => (form.dataset.id ? 'Rendez-vous modifié' : 'Rendez-vous planifié'),
// Nouveau rendez-vous : proposition de l'ajouter à l'agenda (Outlook, Google…).
(res, form) => { if (!form.dataset.id && res && res.id && C.suivi) C.suivi.proposerAgenda(String(res.id), 'Rendez-vous planifié : à ton agenda ?'); });
// Fenêtres réutilisées par la recherche rapide (Ctrl+K) et les cartes de suivi, hors de la page du compte.
C.fenetres = { echange: c => modalEchange(c), rdv: (c, init) => modalRdv(c, null, init), contact: c => modalContact(c), compte: () => modalCompte() };
// Changement de statut de plusieurs comptes (portefeuille) : comptes que je peux modifier, statut permis par la base.
T.changerStatut = async (ids, statut) => {
  if (!V.LIBELLES.STATUTS[statut]) throw erreur('Statut inconnu.');
  const l = ids.map(id => St().ligne('comptes', id)).filter(x => x && !x.deleted_at && peutModifier(C.compte(x.id)) && x.statut !== statut);
  for (const x of l) await St().enregistrer('comptes', { id: String(x.id), statut });
  return l.length;
};
const soumettreContrat = () => soumettreFenetre('kt_form', 'kt_err', CHAMPS_CONTRAT, () => ({
  metier: val('kt_metier'), prestataire: val('kt_presta'), est_notre_contrat: !!(C.$('#kt_nous') && C.$('#kt_nous').checked), detail: val('kt_detail'),
  debut: val('kt_debut'), fin: val('kt_fin'), duree_mois: val('kt_duree'), loyer: val('kt_loyer'), periodicite: val('kt_per'), notes: val('kt_notes')
}), (form, f) => T.enregistrerContrat(form.dataset.cpt, f, form.dataset.id || null), form => (form.dataset.id ? 'Contrat modifié' : 'Contrat ajouté'));
// Reporter une relance : choix rapides (jours ouvrés) ou jour au choix.
const jourCourt = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const modalReporter = r => {
  const c = C.compte(r.compte), auj = O.jourISO(), lundi = (8 - new Date().getDay()) % 7 || 7;
  const choix = [['Demain', T.jourOuvre(1)], ['Semaine prochaine', T.jourOuvre(lundi)], ['Dans 15 jours', T.jourOuvre(14)], ['Dans un mois', T.jourOuvre(30)]];
  C.modal(`<h2>Reporter la relance</h2><p class="sub">${esc(c ? c.nom : '')}</p>
  <form id="rp_form" class="grid g2" novalidate data-id="${esc(r.id)}">
    <div class="wide chips" role="group" aria-label="Choix rapides">${choix.map(([l, d]) => `<button class="btn sm" type="button" data-rpj="${d}">${l}<small class="sub"> ${jourCourt(d)}</small></button>`).join('')}</div>
    <label class="f">Le<input type="date" id="rp_date" value="${T.jourOuvre(1)}" min="${auj}"></label>
    ${champ('rp_motif', 'Pour', r.x, 'maxlength="500" autocomplete="off"')}
    <div class="alerte bad wide" id="rp_err" role="alert" hidden></div>
    <div class="acts wide"><button class="btn pri" type="submit">${C.icon('cal')}Reporter</button><button class="btn" type="button" data-close>Annuler</button></div>
  </form>`);
};
const soumettreReport = () => soumettreFenetre('rp_form', 'rp_err', { echeance: 'rp_date', motif: 'rp_motif' }, () => ({ echeance: val('rp_date'), motif: val('rp_motif') }),
  (form, f) => T.reporterRelance(form.dataset.id, f), (form, f) => `Relance reportée au ${jourCourt(f.echeance)}`);
// Suppression confirmée dans la fenêtre même (comme pour un contact).
const confirmerSuppression = (actsId, question, okId) => {
  const acts = C.$('#' + actsId); if (!acts) return;
  acts.innerHTML = `<p class="wide">${question}</p><button class="btn pri" type="button" id="${okId}">${C.icon('trash')}Supprimer</button><button class="btn" type="button" data-close>Annuler</button>`;
  const ok = C.$('#' + okId); if (ok) ok.focus();
};
const supprimerDepuis = (formId, okBtn, travail, message) => {
  const form = C.$('#' + formId); if (!form) return; okBtn.disabled = true;
  travail(form.dataset.id).then(() => { C.close(); dit(message); }).catch(err => { okBtn.disabled = false; echec(err); });
};

// ---------- Actions ----------
const compteOuvert = () => C.compte(S.compte);
const relanceFaite = t => {
  if (t.disabled) return; t.disabled = true;
  const r = t.closest('.rel'); if (r) r.classList.add('done');
  T.relanceFaite(t.dataset.fait).then(() => dit('Relance faite')).catch(err => { if (r) r.classList.remove('done'); t.disabled = false; echec(err); });
};
// Prochaine tournée : par l'écran Tournée (Copro.tournee.ajouterArret). Le message (avec le bon jour : demain ou la date
// choisie dans l'écran Tournée) vient de ajouterArret.
const ajouterTournee = c => Promise.resolve().then(() => C.tournee.ajouterArret(c.id)).catch(echec);
const localiser = (c, b) => {
  b.disabled = true;
  T.localiser(c.id).then(r => { if (r) dit('Compte situé sur la carte'); else { b.disabled = false; C.toast('Adresse introuvable : vérifie-la avec « Modifier »'); } }).catch(err => { b.disabled = false; echec(err); });
};

document.addEventListener('click', e => {
  const t = e.target.closest('button,a'); if (!t) return;
  if (t.dataset.f) { S.filtre = t.dataset.f; document.querySelectorAll('.chip[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === S.filtre)); C.renderList(); }
  if (t.dataset.ia) S.iaAuto = true;
  if (t.id === 'raz') { e.preventDefault(); S.q = ''; C.topbar(); const pq = C.$('#pf_q'); if (pq) pq.value = ''; C.renderList(); }
  if (t.id === 'tofiche') { const id = (compteOuvert() || {}).id || S.compte; if (C.ficheNouvelle) C.ficheNouvelle(id); else { S.ficheCompte = id; S.A = {}; S.sec = 0; } C.go('fiche'); }
  if (t.id === 'tosim') { S.simCompte = S.compte; C.go('simulateur'); }
  if (t.id === 'iaask') { S.askPrompt = 'rdv'; C.go('assistant'); }
  if (t.dataset.fait !== undefined) relanceFaite(t);
  if (t.dataset.reporter) { const r = D.relances.find(x => x.id === t.dataset.reporter); if (r) modalReporter(r); }
  if (t.dataset.rpj) { const i = C.$('#rp_date'); if (i) { i.value = t.dataset.rpj; soumettreReport(); } }
  if (t.id === 'nouveau') modalCompte();
  if (t.id === 'histotout') { const c = compteOuvert(); S.histoTout = c ? c.id : null; const h = C.$('#histo'); if (h && c) { h.innerHTML = historique(c); const r = h.querySelectorAll('.row')[8]; if (r) { r.setAttribute('tabindex', '-1'); r.focus(); } } }
  if (t.dataset.voirfiche) { e.preventDefault(); if (C.ficheVoir) C.ficheVoir(t.dataset.voirfiche); }
  if (t.dataset.tri) { const col = t.dataset.tri; S.tri = { col, sens: S.tri && S.tri.col === col ? -S.tri.sens : 1 }; C.renderList(); const b = C.$(`[data-tri="${col}"]`); if (b) b.focus(); }
  if (t.id === 'sel_aucun') { S.sel.clear(); C.renderList(); }
  if (t.dataset.copier) { const x = t.dataset.copier; (C.suivi ? C.suivi.copier(x) : Promise.resolve(false)).then(ok => C.toast(ok ? `Copié : ${x}` : 'Copie impossible')); }
  if (t.id === 'sel_tournee') ajouterSelection(t);
  if (t.id === 'sel_export' || t.id === 'exporter') { const ids = t.id === 'sel_export' ? [...S.sel] : null; t.disabled = true; C.suivi.exporterExcel(ids).catch(echec).finally(() => { t.disabled = false; }); }
  const c = compteOuvert(); if (!c || location.hash !== '#compte' && !t.closest('#modal')) return;
  if (t.dataset.onglet) montrerOnglet(t.dataset.onglet);
  if (t.id === 'totour') ajouterTournee(c);
  if (t.id === 'analyser' || t.id === 'iaredo') lancerIA(c.id, t.id === 'iaredo');
  if (!peutModifier(c)) return;
  if (t.dataset.act === 'noter' && !t.dataset.regle) modalEchange(c);
  if (t.dataset.act === 'rdv' && !t.dataset.regle) modalRdv(c);
  if (t.dataset.act === 'modifier' && !t.dataset.regle) modalModifier(c);
  if (t.dataset.act === 'contact' && !t.dataset.regle) modalContact(c);
  if (t.id === 'addc') modalContact(c);
  if (t.dataset.contact) modalContact(c, t.dataset.contact);
  if (t.id === 'editc') modalModifier(c);
  if (t.id === 'localiser') localiser(c, t);
  if (t.id === 'addh') modalEchange(c);
  if (t.id === 'addrdv') modalRdv(c);
  if (t.dataset.rdv) modalRdv(c, t.dataset.rdv);
  if (t.id === 'addk') modalContrat(c);
  if (t.dataset.contrat) modalContrat(c, t.dataset.contrat);
  if (t.id === 'addopp' && C.nouvelleAffaire) C.nouvelleAffaire(c.id);
  if (t.dataset.ouvriraff && C.ouvrirAffaire) C.ouvrirAffaire(t.dataset.ouvriraff);
  if (t.id === 'rv_suppr') confirmerSuppression('rv_acts', 'Supprimer ce rendez-vous ?', 'rv_suppr_ok');
  if (t.id === 'rv_suppr_ok') supprimerDepuis('rv_form', t, T.supprimerRdv, 'Rendez-vous supprimé');
  if (t.id === 'kt_suppr') confirmerSuppression('kt_acts', 'Supprimer ce contrat ?', 'kt_suppr_ok');
  if (t.id === 'kt_suppr_ok') supprimerDepuis('kt_form', t, T.supprimerContrat, 'Contrat supprimé');
  if (t.id === 'ct_suppr') {
    const acts = C.$('#ct_acts'), k = St().ligne('contacts', C.$('#ct_form').dataset.id);
    if (acts && k) { acts.innerHTML = `<p class="wide">Supprimer ${esc([k.civilite, k.prenom, k.nom].filter(Boolean).join(' '))} des contacts de ${esc(c.nom)} ?</p><button class="btn pri" type="button" id="ct_suppr_ok">${C.icon('trash')}Supprimer</button><button class="btn" type="button" data-close>Annuler</button>`; C.$('#ct_suppr_ok').focus(); }
  }
  if (t.id === 'ct_suppr_ok') { const id = C.$('#ct_form').dataset.id; t.disabled = true; T.supprimerContact(id).then(() => { C.close(); dit('Contact supprimé'); }).catch(err => { t.disabled = false; echec(err); }); }
});
// Les formulaires des fenêtres partent par « Entrée » comme par le bouton (app.js empêche l'envoi vers une adresse).
document.addEventListener('submit', e => {
  if (e.target.id === 'cf_form') soumettreCompte();
  if (e.target.id === 'ct_form') soumettreContact();
  if (e.target.id === 'hx_form') soumettreEchange();
  if (e.target.id === 'rv_form') soumettreRdv();
  if (e.target.id === 'kt_form') soumettreContrat();
  if (e.target.id === 'rp_form') soumettreReport();
});
document.addEventListener('change', e => {
  if (e.target.id === 'hx_rel') { const z = C.$('#hx_relz'); if (z) z.hidden = !e.target.checked; if (e.target.checked) { const m = C.$('#hx_rel_motif'); if (m) m.focus(); } }
  if (e.target.id === 'kt_nous') { const p = C.$('#kt_presta'); if (p) { p.disabled = e.target.checked; if (e.target.checked) p.value = ''; } }
});
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#cf_form') && !C.$('#cf_form').dataset.id && ['cf_nom', 'cf_cp', 'cf_siret'].includes(e.target.id)) oublierDoublons(); });
// Onglets de la page du compte : flèches gauche et droite, début et fin.
document.addEventListener('keydown', e => {
  const t = e.target; if (!t.dataset || !t.dataset.onglet || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const i = ONGLETS.findIndex(([k]) => k === t.dataset.onglet), n = ONGLETS.length;
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + n) % n;
  montrerOnglet(ONGLETS[j][0], true);
});
// Portefeuille : sélection (cases), filtres ville et dernier contact, statut des comptes sélectionnés.
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset && t.dataset.sel) { if (t.checked) S.sel.add(t.dataset.sel); else S.sel.delete(t.dataset.sel); const tr = t.closest('tr'); if (tr) tr.classList.toggle('choisi', t.checked); majSelection(); }
  if (t.id === 'sel_tout') { visibles().forEach(c => { if (t.checked) S.sel.add(c.id); else S.sel.delete(c.id); }); C.renderList(); const x = C.$('#sel_tout'); if (x) x.focus(); }
  if (t.id === 'f_ville') { S.ville = t.value; C.renderList(); }
  if (t.id === 'f_suivi') { S.suiviPar = t.value; C.renderList(); }
  if (t.id === 'f_contact') { S.dernier = t.value; C.renderList(); }
  if (t.id === 'sel_statut' && t.value) {
    const statut = t.value, ids = [...S.sel]; t.disabled = true;
    T.changerStatut(ids, statut).then(n => { dit(n ? `${n} compte${n > 1 ? 's' : ''} passé${n > 1 ? 's' : ''} en ${V.LIBELLES.STATUTS[statut].toLowerCase()}` : 'Rien à changer'); })
      .catch(echec).finally(() => { t.disabled = false; t.value = ''; });
  }
});
document.addEventListener('change', e => {
  const s = e.target; if (!s.classList || !s.classList.contains('reatt')) return;
  const c = C.compte(s.dataset.id), owner = s.value; if (!c || !owner || owner === c.owner) return;
  s.disabled = true;
  T.reattribuer(c.id, owner).then(() => dit(`${c.nom} réattribué à ${C.nomUser(owner)}`)).catch(err => { s.value = c.owner || ''; echec(err); }).finally(() => { s.disabled = false; });
});
}
