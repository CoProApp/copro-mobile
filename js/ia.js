// Assistant IA et analyses de comptes : window.Copro.ia (fichier de l'agent « assistant »).
// Relais : fonction serveur « assistant » (supabase/functions/assistant), flux SSE lu par Supa.fonction.
//
// Contrat
//   actif()                       vrai avec les vraies données (Store démarré en production)
//   analyser(compteId, { refaire, surProgres, signal }) -> Promise<{ analyse, ligne }>
//       Rejette avec une Error au message en français (err.code). Une seule analyse à la fois par compte :
//       un second appel rejoint la première. Sans « refaire », une analyse existante est rendue sans appel.
//       surProgres({ etape, texte }) : etape de 0 à 6 (les six étapes de l'écran du compte), texte court.
//       Le serveur enregistre l'analyse (analyses_ia) ; s'il n'a pas pu (id nul), elle part par Store.enregistrer.
//   enCours(compteId)             vrai pendant l'analyse de ce compte
//   rendreAnalyse(a)              HTML sûr : entrée de D.analyses (lue par _ligne), ligne analyses_ia ou « analyse » de fin
//   Conversations : historique exact (messages de l'API) gardé sur le poste : SQLite dans l'appli, mémoire ailleurs.
//   conversations()               -> Promise<[{ id, titre, compte_id, cree_le, maj_le }]>, la plus récente d'abord
//   creer({ titre, compte_id }), renommer(id, titre), supprimer(id) -> Promise
//   charger(id) -> Promise<messages> ; messages(id) : messages déjà chargés (synchrone, [] sinon)
//   envoyer(id, contenu, { surEvenement, signal })  contenu : texte, ou blocs [{ type: 'text', text }]
//   reprendre(id, { surEvenement, signal })         renvoie l'historique (après délai, erreur, coupure, arrêt)
//       -> Promise<{ arret, code?, message?, reprise?, texte? }>, jamais rejetée.
//          arret : fin | quota | refus | max_tokens | delai | interrompu | erreur
//          reprise : 'reessayer' (appeler reprendre) | 'suite' (envoyer une relance) | null
//          texte (refus) : la question retirée de l'historique, à reformuler
//       surEvenement(type, donnees) : debut, texte, reflexion, outil, repli, fin (flux du serveur) ;
//          outil { client: true } (outil exécuté ici), historique (messages ajoutés), relance (suite automatique)
//   peutReprendre(id), tours(messages) (modèle d'affichage), markdown(texte, sources), sources(liste) (HTML sûr)
//   Documents (outil creer_document) : documents(convId), document(convId, docId), modifierDocument(docId, { titre, sections }),
//       rendreDocument(doc) (feuille .paper), texteDocument(doc), exporter(doc, 'docx' | 'md') -> chemin ou null
//   consommation()                dernière consommation reçue { requete_usd, mois_usd, plafond_usd, mois } ou null
'use strict';
{
const O = window.Outils, esc = O.esc;
const C = window.Copro || (window.Copro = {});
const St = () => window.Store;
// Dictionnaires lus avec des clés venues du serveur ou du modèle : sans prototype (« constructor » n'y est pas).
const dict = o => Object.freeze(Object.assign(Object.create(null), o));

// ---------- Réglages ----------
const MAX_MESSAGES = 400;      // limite du serveur
const MAX_CORPS = 3800000;     // le serveur refuse les requêtes de plus de 4 Mo
const MAX_RESULTAT = 150000;   // caractères par résultat d'outil (le serveur en accepte 200 000)
const SUITES_AUTO = 4;         // reprises automatiques après « delai » pour une même demande
const OUTILS_MAX = 40;         // outils de l'application exécutés pour une même demande
const VERSION = 2;             // outils connus de cette version de l'appli : le serveur propose la liste correspondante
const ROLES = ['user', 'assistant', 'system'];
const PUBLICS = ['mairie', 'intercommunalite', 'syndicat', 'etablissement_public', 'action_sociale'];
const METIERS = dict({ copieurs: 'Copieurs', telephonie: 'Téléphonie', internet: 'Internet', mobile: 'Mobile', informatique: 'Informatique', autre: 'Autre' });
const TYPES_DOC = dict({ proposition: 'Proposition commerciale', courrier_resiliation: 'Courrier de résiliation', email_relance: 'E-mail de relance',
  compte_rendu: 'Compte rendu de rendez-vous', briefing_rdv: 'Préparation de rendez-vous', reponse_mapa: 'Réponse au MAPA',
  email: 'E-mail', courrier: 'Courrier', note: 'Note interne', argumentaire: 'Argumentaire', comparatif: 'Comparatif' });

const transportServeur = (corps, surEvenement, signal) => window.Supa.fonction('assistant', corps, surEvenement, { signal });
let transport = transportServeur;

// ---------- Erreurs (messages en français, « tu ») ----------
class ErreurIA extends Error { constructor(code, message, reprise) { super(message); this.code = code; this.reprise = !!reprise; } }
const MESSAGES = dict({
  reseau: "Pas de connexion : l'assistant a besoin d'internet. Réessaie quand le réseau revient.",
  coupure: "La connexion s'est coupée pendant la réponse. Réessaie.",
  interrompu: 'Réponse arrêtée.',
  non_configure: "Co'Pro n'est pas relié au serveur de l'équipe : l'assistant n'est pas disponible.",
  quota: "Plafond mensuel de l'assistant atteint : vois avec l'administrateur.",
  trop_rapide: 'Trop de demandes en peu de temps : patiente une minute.',
  non_connecte: 'Session expirée : reconnecte-toi.',
  non_active: "Ton compte n'est pas encore activé par un administrateur.",
  configuration: "Service d'IA mal configuré : préviens l'administrateur.",
  requete_refusee: "Conversation refusée par le service d'IA (trop longue ou invalide) : commence-en une nouvelle.",
  surcharge: 'Trop de demandes en ce moment : réessaie dans une minute.',
  indisponible: "Service d'IA momentanément indisponible : réessaie.",
  analyse_incomplete: "L'analyse n'a pas abouti : relance-la.",
  interne: "Erreur inattendue du serveur : réessaie ; si elle persiste, préviens l'administrateur.",
  refus: "Demande refusée par les filtres de sécurité du service d'IA : reformule ta question.",
  max_tokens: 'Réponse coupée car trop longue : demande une version plus courte, ou la suite.',
  delai: 'La réponse prend plus de temps que prévu : tu peux la continuer.',
  trop_long: 'Conversation trop longue : commence-en une nouvelle.',
  origine: "Le serveur refuse cette fenêtre : l'assistant ne marche que dans l'appli Co'Pro."
});
const estMail = t => t === 'email_relance' || t === 'email';
const PASSAGERES = ['trop_rapide', 'surcharge', 'indisponible', 'interne'];
const traduire = (e, signal) => {
  if (e instanceof ErreurIA) return e;
  if ((signal && signal.aborted) || (e && e.name === 'AbortError')) return new ErreurIA('interrompu', MESSAGES.interrompu, true);
  const Supa = window.Supa;
  if (Supa && typeof Supa.ErreurSupa === 'function' && e instanceof Supa.ErreurSupa) {
    if (e.statut === 0) return e.code === 'non_configure' ? new ErreurIA('non_configure', MESSAGES.non_configure) : new ErreurIA('reseau', MESSAGES.reseau, true);
    if (e.code === 'quota_atteint') return new ErreurIA('quota', MESSAGES.quota);
    if (e.statut === 413) return new ErreurIA('trop_long', MESSAGES.trop_long);
    if (MESSAGES[e.code]) return new ErreurIA(e.code, MESSAGES[e.code], PASSAGERES.includes(e.code));
    if (e.statut === 401) return new ErreurIA('non_connecte', MESSAGES.non_connecte);
    const detail = e.detail ? String(e.detail).slice(0, 300) : '';
    return new ErreurIA(e.code || 'serveur', detail ? `Demande refusée par le serveur : ${detail}` : e.message, e.statut >= 500 || e.statut === 429);
  }
  return new ErreurIA('coupure', MESSAGES.coupure, true); // lecture du flux interrompue (réseau)
};

// ---------- Consommation ----------
let conso = null;
const noterConso = c => {
  if (!c || typeof c !== 'object' || !Number.isFinite(Number(c.mois_usd))) return;
  conso = { requete_usd: Number(c.requete_usd) || 0, mois_usd: Number(c.mois_usd) || 0, plafond_usd: Number(c.plafond_usd) || 0, mois: O.jourISO().slice(0, 7) };
};

// Un appel en flux : relaie les événements, rend la charge utile de « fin ».
async function appeler(corps, surEvenement, signal) {
  let fin = null, erreur = null;
  const relai = (type, d) => {
    if (type === 'fin') fin = d && typeof d === 'object' ? d : null;
    else if (type === 'erreur' || (type === 'message' && d && typeof d === 'object' && d.code)) erreur = d || {};
    if ((type === 'debut' || type === 'fin') && d) noterConso(d.consommation);
    if (surEvenement) { try { surEvenement(type, d); } catch (e) { console.error(e); } }
  };
  try { await transport(corps, relai, signal); } catch (e) { throw traduire(e, signal); }
  if (signal && signal.aborted) throw new ErreurIA('interrompu', MESSAGES.interrompu, true);
  if (erreur) { const code = String(erreur.code || 'interne'); throw new ErreurIA(code, MESSAGES[code] || String(erreur.message || MESSAGES.interne), true); }
  if (!fin) throw new ErreurIA('coupure', MESSAGES.coupure, true);
  return fin;
}

// ---------- Données visibles (cache du Store, déjà filtré par les droits) ----------
const utilisateur = () => { const s = St(); if (!s || !s.pret || s.mode !== 'production') return null; const u = s.etat().utilisateur; return u ? u.id : null; };
const L = t => (St() && St().pret ? St().lignes(t) : []);
const ligne = (t, id) => { if (id == null || !St() || !St().pret) return null; const l = St().ligne(t, String(id)); return l && !l.deleted_at ? l : null; };
const duCompte = (t, id) => L(t).filter(x => String(x.compte_id) === String(id));
const temps = s => { const d = O.lireDate(s); return d ? d.getTime() : 0; };
const coupe = (v, n = 1500) => (v == null ? null : String(v).length > n ? String(v).slice(0, n) + '…' : String(v));
const jsonCourt = (v, n = 1500) => (v == null ? null : coupe(typeof v === 'string' ? v : JSON.stringify(v), n));
const sansVide = o => { const r = {}; Object.entries(o).forEach(([k, v]) => { if (v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)) r[k] = v; }); return r; };
const nb = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const r2 = x => Math.round(x * 100) / 100;
const eurTxt = n => `${r2(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € HT`;
const lienOk = h => typeof h === 'string' && /^(https:\/\/|mailto:|tel:)/i.test(h) && !/[\s"'<>\\]/.test(h);
const hote = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const frDate = s => { const d = O.lireDate(s); return d ? d.toLocaleDateString('fr-FR') : String(s || ''); };
const nomContact = k => [k.civilite, k.prenom, k.nom].filter(Boolean).join(' ') + (k.fonction ? `, ${k.fonction}` : '');

// ---------- Outils exécutés ici, avec les droits du commercial (schémas : supabase/functions/assistant/outils.ts) ----------
const PARTIES = ['contacts', 'contrats', 'interactions', 'rdv', 'relances', 'opportunites', 'documents', 'simulations', 'analyses'];
const MOTS_VIDES = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'et', 'a', 'au', 'aux', 'en', 'sur', 'mairie', 'commune', 'ville']);
const normNom = s => O.norm(s).replace(/\bsainte\b/g, 'ste').replace(/\bsaint\b/g, 'st');
const FAMILLES = dict({ copieurs: ['copieur', 'option_copieur', 'traceur', 'videoprojecteur'], telephonie: ['ipbx', 'licence_annuelle', 'poste_fixe', 'dect', 'casque', 'centrex_utilisateur', 'canal_trunk_sip', 'numeros'],
  internet: ['fibre', 'routeur'], mobile: ['forfait_mobile'], informatique: ['service_informatique', 'nas', 'pare_feu', 'microsoft_365'] });
const PAR_MOIS = dict({ mois: 1, trimestre: 3, semestre: 6, annee: 12 });
const enVigueur = (l, j) => l.actif !== false && (!l.valide_du || String(l.valide_du) <= j) && (!l.valide_au || String(l.valide_au) >= j);
const volumesDe = v => { if (!v || typeof v !== 'object') return null; const n = nb(v.noir ?? v.nb ?? v.pages_noir), c = nb(v.couleur ?? v.coul ?? v.pages_couleur); return n == null && c == null ? null : { noir: n || 0, couleur: c || 0 }; };

// ---------- Actions : outils qui écrivent dans Co'Pro ----------
// Chaque action est notée sur le poste (réglage local « ia_actions », par appel d'outil) avec de quoi l'annuler.
// Les lignes créées ont un identifiant tiré de l'appel d'outil : une demande rejouée ne crée pas de doublon.
const ACTIONS = new Set(['creer_tournee', 'planifier_rdv', 'creer_relance', 'noter_echange', 'ajouter_contact', 'modifier_compte',
  'modifier_rdv', 'modifier_relance', 'enregistrer_affaire', 'creer_compte', 'classer_document']);
const JOUR = /^\d{4}-\d{2}-\d{2}$/, HEURE = /^([01]?\d|2[0-3]):[0-5]\d$/, DATE_HEURE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;
const TYPES_ECHANGE = dict({ appel: 'Appel', email: 'E-mail', rdv: 'Rendez-vous', visite: 'Visite', salon: 'Salon', courrier: 'Courrier', note: 'Note' });
const CHAMPS_COMPTE = ['adresse', 'code_postal', 'ville', 'telephone', 'email', 'site_web', 'horaires'];
const LIB_CHAMPS = dict({ adresse: 'adresse', code_postal: 'code postal', ville: 'ville', telephone: 'téléphone', email: 'e-mail', site_web: 'site web', horaires: 'horaires', notes: 'notes' });
const minutesDe = h => { const m = /^(\d{1,2}):(\d{2})/.exec(String(h || '')); return m ? +m[1] * 60 + +m[2] : null; };
const frJour = iso => { const d = O.lireDate(iso); return d ? d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : String(iso || ''); };
const frDateHeure = d => `${frJour(d)} à ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
let geoTest = null;
// Adresse postale -> meilleur résultat de l'API Adresse ({ label, adresse, cp, ville, lat, lon }), ou null.
const situer = async t => {
  try {
    const r = geoTest ? await geoTest(t) : window.Adresses && navigator.onLine !== false ? await window.Adresses.chercher(String(t), { limite: 1 }) : [];
    const g = Array.isArray(r) ? r[0] : null;
    return g && g.lat != null && !(g.score != null && g.score < 0.4) ? g : null;
  } catch (e) { return null; }
};
const situerCompte = async a => {
  try { if (geoTest) return (await geoTest([a.adresse, a.cp, a.ville].filter(Boolean).join(' ')))[0] || null; return window.Adresses && navigator.onLine !== false ? await window.Adresses.geocoder(a) : null; } catch (e) { return null; }
};
const idAction = async (appel, quoi) => {
  if (!appel || !(window.crypto && crypto.subtle)) return O.uuid();
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`copro-ia:${appel}:${quoi}`))).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x40; h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
};
const journal = () => { const j = St() && St().pret ? St().local.lire('ia_actions') : null; return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; };
const noterAction = async (appel, a) => {
  if (!appel || !St() || !St().pret) return;
  const j = journal(); j[appel] = { ...a, le: O.maintenantISO() };
  const cles = Object.keys(j).sort((x, y) => String(j[y].le).localeCompare(String(j[x].le)));
  cles.slice(150).forEach(k => { delete j[k]; });
  await St().local.ecrire('ia_actions', j);
};
const garderResultat = async (appel, t) => { const j = journal(); if (!j[appel]) return; j[appel] = { ...j[appel], resultat: t }; await St().local.ecrire('ia_actions', j); };
// État d'une action pour l'écran : 'faite', 'annulee', ou null (faite sur un autre poste).
const etatAction = appel => { const a = journal()[appel]; return a ? (a.annulee ? 'annulee' : 'faite') : null; };
async function annulerAction(appel) {
  const j = journal(), a = j[appel];
  if (!a) throw new Error("Action faite sur un autre poste : annule-la depuis l'écran concerné.");
  if (a.annulee) return false;
  if (a.genre === 'tournee') await C.tournee.restaurer(a.date, a.avant);
  else if (a.genre === 'creation') { const l = St().ligne(a.table, a.id); if (l && !l.deleted_at) await St().supprimer(a.table, a.id); }
  else if (a.genre === 'modification') await St().enregistrer(a.table, { id: a.id, ...a.avant });
  j[appel] = { ...a, annulee: O.maintenantISO() };
  await St().local.ecrire('ia_actions', j);
  return true;
}

const OUTILS = {
  chercher_comptes(e) {
    const q = normNom(e.texte), chiffres = String(e.texte || '').replace(/\s+/g, '');
    const tous = q.split(' ').filter(Boolean), mots = tous.filter(m => !MOTS_VIDES.has(m)), cles = mots.length ? mots : tous;
    const r = [];
    L('comptes').forEach(c => {
      if ((e.type && c.type !== e.type) || (e.statut && c.statut !== e.statut)) return;
      const nom = normNom(c.nom), tout = `${nom} ${normNom(c.ville)} ${c.code_postal || ''} ${c.siret || ''} ${c.siren || ''}`;
      let s = 0;
      if (/^\d{9,14}$/.test(chiffres) && ((c.siret && c.siret.startsWith(chiffres)) || (c.siren && chiffres.startsWith(c.siren)))) s = 100;
      else if (cles.length) {
        const n = cles.filter(m => tout.includes(m)).length;
        if (n === cles.length) s = nom === q ? 90 : nom.includes(q) ? 80 : 60;
        else if (n / cles.length >= 0.5 && cles.some(m => m.length >= 4 && nom.includes(m))) s = 30;
      }
      if (s) r.push({ c, s });
    });
    r.sort((a, b) => b.s - a.s || String(a.c.nom).localeCompare(String(b.c.nom), 'fr'));
    const lim = Math.min(25, Math.max(1, e.limite || 10));
    return { resultats: r.slice(0, lim).map(({ c }) => sansVide({ id: String(c.id), nom: c.nom, type: c.type, statut: c.statut, ville: c.ville, code_postal: c.code_postal, ne_pas_contacter: c.ne_pas_contacter ? true : null })),
      total: r.length, ...(r.length ? {} : { message: 'Aucun compte du portefeuille ne correspond : essayer une partie du nom, la ville ou le code postal.' }) };
  },

  lire_compte(e) {
    const c = ligne('comptes', e.compte_id); if (!c) return { erreur: 'Compte introuvable dans le portefeuille (supprimé ou non visible).' };
    const id = String(c.id), P = new Set(Array.isArray(e.parties) && e.parties.length ? e.parties : PARTIES), r = {};
    r.compte = sansVide({ id, nom: c.nom, type: c.type, statut: c.statut, siret: c.siret, siren: c.siren, naf: c.naf, adresse: c.adresse, code_postal: c.code_postal, ville: c.ville, code_insee: c.code_insee,
      telephone: c.telephone, email: c.email, site_web: c.site_web, horaires: c.horaires, population: c.population, effectif: c.effectif, pole: c.pole, numero_client: c.numero_client, secteur: c.secteur,
      notes: coupe(c.notes, 3000), ne_pas_contacter: c.ne_pas_contacter ? true : null, ne_pas_contacter_motif: c.ne_pas_contacter ? c.ne_pas_contacter_motif || 'opposition à la prospection' : null });
    if (c.ne_pas_contacter) r.avertissement = 'Compte marqué « ne pas contacter » : pas de démarchage.';
    if (P.has('contacts')) r.contacts = duCompte('contacts', id).sort((a, b) => (b.principal ? 1 : 0) - (a.principal ? 1 : 0)).slice(0, 40).map(k => (k.ne_pas_contacter
      ? sansVide({ id: String(k.id), civilite: k.civilite, prenom: k.prenom, nom: k.nom, fonction: k.fonction, ne_pas_contacter: true, opposition_le: k.opposition_le, mention: "S'est opposé à la prospection (RGPD) : ne pas le démarcher." })
      : sansVide({ id: String(k.id), civilite: k.civilite, prenom: k.prenom, nom: k.nom, fonction: k.fonction, telephone: k.telephone, mobile: k.mobile, email: k.email, principal: k.principal || null, notes: coupe(k.notes, 500) })));
    if (P.has('contrats')) r.contrats = duCompte('contrats', id).sort((a, b) => temps(a.fin) - temps(b.fin)).slice(0, 30).map(k => sansVide({ id: String(k.id), metier: k.metier,
      prestataire: k.est_notre_contrat ? 'nous (notre contrat)' : k.prestataire, detail: coupe(k.detail, 500), debut: k.debut, fin: k.fin, duree_mois: k.duree_mois, loyer_ht: k.loyer,
      periodicite: k.periodicite, volumes: k.volumes, cout_page_nb: k.cout_page_nb, cout_page_couleur: k.cout_page_couleur, source: k.source, notes: coupe(k.notes, 500) }));
    if (P.has('interactions')) r.interactions = duCompte('interactions', id).sort((a, b) => temps(b.date_interaction) - temps(a.date_interaction)).slice(0, 20)
      .map(x => sansVide({ date: x.date_interaction, type: x.type, contact_id: x.contact_id, texte: coupe(x.texte), reponses_fiche: jsonCourt(x.reponses) }));
    if (P.has('rdv')) r.rdv = duCompte('rdv', id).sort((a, b) => temps(b.debut) - temps(a.debut)).slice(0, 15)
      .map(x => sansVide({ id: String(x.id), debut: x.debut, duree_minutes: x.duree_minutes, objet: x.objet, lieu: x.lieu, statut: x.statut, contact_id: x.contact_id, compte_rendu: coupe(x.compte_rendu) }));
    if (P.has('relances')) r.relances = duCompte('relances', id).sort((a, b) => (a.faite ? 1 : 0) - (b.faite ? 1 : 0) || temps(a.echeance) - temps(b.echeance)).slice(0, 20)
      .map(x => sansVide({ id: String(x.id), echeance: x.echeance, motif: coupe(x.motif, 500), faite: x.faite || null }));
    if (P.has('opportunites')) r.opportunites = duCompte('opportunites', id).slice(0, 20).map(x => sansVide({ id: String(x.id), titre: x.titre, metier: x.metier, etape: x.etape,
      montant_ht: x.montant, marge_ht: x.marge, date_signature_prevue: x.date_signature_prevue, motif_perte: x.motif_perte }));
    if (P.has('documents')) r.documents = duCompte('documents', id).sort((a, b) => temps(b.created_at) - temps(a.created_at)).slice(0, 20)
      .map(x => sansVide({ id: String(x.id), type: x.type, nom_fichier: x.nom_fichier, date: x.created_at, extraction: jsonCourt(x.extraction, 2000) }));
    if (P.has('simulations')) r.simulations = duCompte('simulations', id).sort((a, b) => temps(b.updated_at) - temps(a.updated_at)).slice(0, 10)
      .map(x => sansVide({ id: String(x.id), titre: x.titre, statut: x.statut, mise_a_jour: x.updated_at, totaux: jsonCourt(x.totaux) }));
    if (P.has('analyses')) {
      const a = duCompte('analyses_ia', id).sort((x, y) => temps(y.created_at) - temps(x.created_at))[0], t = (a && a.contenu) || {};
      if (a) r.analyse = sansVide({ date: a.created_at, resume: t.resume, angles: t.angles, questions: t.questions, sources: Array.isArray(a.sources) ? a.sources.length : 0,
        signaux: (Array.isArray(t.signaux) ? t.signaux : []).map(s => sansVide({ titre: s.titre, detail: coupe(s.detail, 500), fenetre: s.fenetre, date: s.date })),
        decideurs: (Array.isArray(t.decideurs) ? t.decideurs : []).map(d => sansVide({ nom: d.nom, fonction: d.fonction, date: d.date })),
        vigilance: (Array.isArray(t.vigilance) ? t.vigilance : []).map(v => v && v.point).filter(Boolean) });
    }
    return r;
  },

  lire_simulation(e) {
    const s = ligne('simulations', e.simulation_id), c = s && ligne('comptes', s.compte_id);
    if (!s || !c) return { erreur: 'Simulation introuvable (supprimée ou non visible).' };
    return sansVide({ id: String(s.id), compte_id: String(c.id), compte: c.nom, titre: s.titre, statut: s.statut, mise_a_jour: s.updated_at, situation_actuelle: s.situation_actuelle,
      offre: s.offre, totaux: s.totaux, avertissement: "Prix d'achat et marges : à usage interne, jamais dans un document pour le client." });
  },

  // Chiffrage à partir des tarifs importés (catalogue, paliers, grilles de location). Aucun prix inventé :
  // ce qui manque est dit, et le résultat renvoie au simulateur pour les options et le prix à la page.
  calculer_offre(e) {
    const j = O.jourISO(), manquant = [], hypotheses = [], avertissements = [];
    const compte = e.compte_id ? ligne('comptes', e.compte_id) : null;
    if (e.compte_id && !compte) return { erreur: 'Compte introuvable dans le portefeuille.' };
    const base = { metier: e.metier, compte: compte ? { id: String(compte.id), nom: compte.nom } : null, enregistre: false,
      a_verifier: "Chiffrage simplifié à partir du catalogue et des grilles importés par l'administrateur : options, règles de configuration et prix à la page se confirment dans le simulateur avant tout envoi au client." };
    const produits = L('catalogue_produits').filter(p => enVigueur(p, j));
    if (!produits.length) return { ...base, calcul_possible: false, manquant: ["Aucun tarif en vigueur dans Co'Pro : l'administrateur doit importer le catalogue (et les grilles de location)."] };
    const fam = FAMILLES[e.metier] || [], paliers = L('catalogue_paliers'), lignes = [];
    (Array.isArray(e.articles) ? e.articles : []).forEach(a => {
      const q = Math.max(1, Math.round(nb(a.quantite) || 1)); let p = null;
      if (a.reference) {
        const ref = O.norm(a.reference), c = produits.filter(x => x.reference && O.norm(x.reference) === ref);
        p = c.find(x => fam.includes(x.famille)) || c[0] || null;
        if (!p) { manquant.push(`Référence « ${coupe(a.reference, 80)} » absente du catalogue en vigueur.`); return; }
      } else if (a.description) {
        const mots = O.norm(a.description).split(' ').filter(m => m.length > 1);
        const c = mots.length ? produits.filter(x => { const t = O.norm([x.libelle, x.marque, x.modele, x.reference].filter(Boolean).join(' ')); return mots.every(m => t.includes(m)); }) : [];
        if (c.length !== 1) { manquant.push(c.length ? `« ${coupe(a.description, 80)} » : plusieurs produits possibles, préciser la référence (${c.slice(0, 5).map(x => `${x.reference || 'sans réf.'} : ${x.libelle}`).join(' ; ')}).` : `« ${coupe(a.description, 80)} » : aucun produit du catalogue ne correspond, préciser la référence.`); return; }
        p = c[0]; hypotheses.push(`« ${coupe(a.description, 80)} » rapproché de ${p.libelle}${p.reference ? ` (réf. ${p.reference})` : ''}.`);
      } else { manquant.push('Article sans référence ni désignation.'); return; }
      const pal = paliers.filter(x => String(x.produit_id) === String(p.id) && nb(x.qte_min) <= q && (x.qte_max == null || nb(x.qte_max) >= q)).sort((x, y) => nb(y.qte_min) - nb(x.qte_min))[0];
      const pv = nb(pal && pal.pv != null ? pal.pv : p.pv), pa = nb(pal && pal.pa != null ? pal.pa : p.pa);
      if (pv == null) { manquant.push(`${p.libelle} : prix de vente absent du catalogue.`); return; }
      lignes.push({ p, q, pv, pa, fas: nb(p.fas_pv) || 0, fasPa: nb(p.fas_pa), per: PAR_MOIS[p.periodicite] ? p.periodicite : 'unique', palier: !!pal });
    });
    if (!(Array.isArray(e.articles) && e.articles.length)) manquant.push('Articles à chiffrer (références du catalogue et quantités).');
    const publicC = !!(compte && PUBLICS.includes(compte.type)), paiement = e.paiement || (publicC ? 'mandat_administratif' : 'prelevement');
    if (!e.paiement) hypotheses.push(publicC ? 'Paiement par mandat administratif (collectivité ou établissement public).' : 'Paiement par prélèvement (non précisé).');
    const financement = e.financement || 'achat', uniques = lignes.filter(x => x.per === 'unique');
    if (!e.financement && uniques.length) hypotheses.push("Financement non précisé : matériel chiffré à l'achat.");
    const finances = financement === 'location' ? uniques.filter(x => x.p.famille !== 'service_informatique') : [];
    const montant = finances.reduce((t, x) => t + x.pv * x.q, 0);
    let location = null, autres = [];
    if (financement === 'location') {
      if (!e.duree_mois) manquant.push('Durée de location (duree_mois) à préciser.');
      else if (e.duree_mois % 3) manquant.push('Durée de location à donner en trimestres entiers (multiple de 3 mois).');
      else if (montant <= 0) manquant.push('Aucun matériel à financer parmi les articles.');
      else {
        const d = e.duree_mois / 3, grilles = L('grilles_location').filter(g => enVigueur(g, j)), tranches = L('grilles_location_tranches');
        if (!grilles.length) manquant.push("Aucune grille de location en vigueur : l'administrateur doit l'importer.");
        const opts = grilles.map(g => {
          const t = tranches.find(x => String(x.grille_id) === String(g.id) && nb(x.duree_trimestres) === d && nb(x.montant_min) <= montant && (x.montant_max == null || montant <= nb(x.montant_max)));
          if (!t) return null;
          // Loyer trimestriel HT = montant financé × coefficient / 100, majoré hors prélèvement (règle des grilles_location).
          const maj = paiement === 'prelevement' ? 1 : nb(g.majoration_hors_prelevement) || 1, trim = montant * nb(t.coefficient_pct) / 100 * maj;
          return { grille_id: String(g.id), bailleur: g.bailleur, duree_trimestres: d, montant_finance_ht: r2(montant), coefficient_pct: nb(t.coefficient_pct), majoration_hors_prelevement: maj, loyer_trimestriel_ht: r2(trim), loyer_mensuel_ht: r2(trim / 3) };
        }).filter(Boolean).sort((x, y) => x.loyer_trimestriel_ht - y.loyer_trimestriel_ht);
        if (grilles.length && !opts.length) manquant.push(`Aucune grille ne finance ${eurTxt(montant)} sur ${d} trimestres.`);
        location = opts[0] || null; autres = opts.slice(1, 4);
      }
    }
    let copie = null;
    const cop = lignes.filter(x => x.p.famille === 'copieur' || x.p.famille === 'traceur');
    if (cop.length) {
      const v = e.volumes_mensuels || null, pN = Math.max(0, ...cop.map(x => nb(x.p.cout_page_min_nb) || 0)), pC = Math.max(0, ...cop.map(x => nb(x.p.cout_page_min_couleur) || 0));
      const engN = cop.reduce((t, x) => t + (nb(x.p.volume_min_trimestre_nb) || 0) * x.q, 0) / 3, engC = cop.reduce((t, x) => t + (nb(x.p.volume_min_trimestre_couleur) || 0) * x.q, 0) / 3;
      const sav = cop.reduce((t, x) => t + (nb(x.p.pack_sav_min_trimestre) || 0) * x.q, 0) / 3;
      if (!v || (v.noir == null && v.couleur == null)) manquant.push('Volumes mensuels (pages noir et couleur) à préciser pour le coût copie.');
      else if (!pN && !pC) manquant.push('Prix à la page plancher absent du catalogue pour ces copieurs.');
      else {
        const fN = Math.max(v.noir || 0, engN), fC = Math.max(v.couleur || 0, engC); let m = fN * pN + fC * pC; const forfait = sav > 0 && m < sav; if (forfait) m = sav;
        copie = sansVide({ prix_page_noir_plancher_ht: pN, prix_page_couleur_plancher_ht: pC, pages_facturees_noir: Math.round(fN), pages_facturees_couleur: Math.round(fC), cout_mensuel_ht: r2(m), forfait_sav_minimum_applique: forfait || null });
        hypotheses.push('Coût copie au prix plancher du catalogue (minimum autorisé) : le prix à la page réel se fixe dans le simulateur.');
      }
    }
    let actuel = null, possibles = null, mensuelActuel = null, contrat = null;
    if (e.contrat_actuel_id) {
      const k = ligne('contrats', e.contrat_actuel_id);
      if (!k || !ligne('comptes', k.compte_id) || (compte && String(k.compte_id) !== String(compte.id))) manquant.push('Contrat actuel introuvable pour ce compte.'); else actuel = k;
    } else if (compte) {
      const ks = duCompte('contrats', compte.id).filter(k => k.metier === e.metier && !k.est_notre_contrat);
      if (ks.length === 1) { actuel = ks[0]; hypotheses.push(`Comparaison avec le seul contrat ${(METIERS[e.metier] || e.metier).toLowerCase()} connu du compte.`); }
      else if (ks.length > 1) { possibles = ks.map(k => sansVide({ id: String(k.id), prestataire: k.prestataire, fin: k.fin, loyer_ht: k.loyer, periodicite: k.periodicite })); hypotheses.push('Plusieurs contrats possibles : préciser contrat_actuel_id pour comparer.'); }
    }
    if (actuel) {
      const loyer = nb(actuel.loyer), per = PAR_MOIS[actuel.periodicite], vol = e.volumes_mensuels ? volumesDe(e.volumes_mensuels) : volumesDe(actuel.volumes);
      if (!e.volumes_mensuels && vol) hypotheses.push('Volumes du contrat actuel supposés mensuels.');
      const loyerM = loyer != null && per ? loyer / per : null, cN = nb(actuel.cout_page_nb), cC = nb(actuel.cout_page_couleur);
      if (loyer != null && !per) manquant.push('Périodicité du loyer actuel inconnue.');
      const copieM = (cN != null || cC != null) && vol ? vol.noir * (cN || 0) + vol.couleur * (cC || 0) : null;
      if ((cN != null || cC != null) && !vol) manquant.push('Volumes mensuels à préciser pour le coût copie actuel.');
      if (loyerM != null || copieM != null) mensuelActuel = (loyerM || 0) + (copieM || 0); else manquant.push('Loyer ou coûts du contrat actuel inconnus : comparaison impossible.');
      contrat = sansVide({ id: String(actuel.id), prestataire: actuel.est_notre_contrat ? 'nous' : actuel.prestataire, fin: actuel.fin, loyer_ht: loyer, periodicite: actuel.periodicite,
        cout_page_nb: cN, cout_page_couleur: cC, mensuel_ht: mensuelActuel != null ? r2(mensuelActuel) : null });
    }
    const mensuelL = lignes.filter(x => x.per !== 'unique').reduce((t, x) => t + x.pv * x.q / PAR_MOIS[x.per], 0);
    const ponctuel = uniques.filter(x => !finances.includes(x)).reduce((t, x) => t + x.pv * x.q, 0) + lignes.reduce((t, x) => t + x.fas * x.q, 0);
    const mensuel = mensuelL + (location ? location.loyer_mensuel_ht : 0) + (copie ? copie.cout_mensuel_ht : 0);
    const margeP = uniques.reduce((t, x) => t + (x.pa != null ? (x.pv - x.pa) * x.q : 0), 0) + lignes.reduce((t, x) => t + (x.fasPa != null ? (x.fas - x.fasPa) * x.q : 0), 0);
    const margeM = lignes.filter(x => x.per !== 'unique').reduce((t, x) => t + (x.pa != null ? (x.pv - x.pa) * x.q / PAR_MOIS[x.per] : 0), 0);
    // Règles du catalogue : « requiert », « incompatible », « recommande ».
    const ids = new Set(lignes.map(x => String(x.p.id))), fams = new Set(lignes.map(x => x.p.famille)), qte = id => lignes.filter(x => String(x.p.id) === id).reduce((t, x) => t + x.q, 0);
    const cible = r => { const p = r.cible_produit_id && produits.find(x => String(x.id) === String(r.cible_produit_id)); return p ? p.libelle : r.cible_famille || 'un autre produit'; };
    L('catalogue_regles').forEach(r => {
      if (!(r.sujet_produit_id ? ids.has(String(r.sujet_produit_id)) : fams.has(r.sujet_famille))) return;
      const qmin = r.condition && typeof r.condition === 'object' ? nb(r.condition.quantite_min) : null;
      if (qmin && r.sujet_produit_id && qte(String(r.sujet_produit_id)) < qmin) return;
      const present = r.cible_produit_id ? ids.has(String(r.cible_produit_id)) : fams.has(r.cible_famille);
      if (r.regle === 'requiert' && !present) avertissements.push(r.message || `Requiert aussi : ${cible(r)}.`);
      if (r.regle === 'incompatible' && present) avertissements.push(r.message || `Incompatible avec : ${cible(r)}.`);
      if (r.regle === 'recommande' && !present) avertissements.push(r.message || `Recommandé : ${cible(r)}.`);
    });
    const economie = mensuelActuel != null && lignes.length ? mensuelActuel - mensuel : null;
    return sansVide({ ...base, calcul_possible: !manquant.length, financement, paiement, duree_mois: e.duree_mois,
      lignes: lignes.map(x => sansVide({ reference: x.p.reference, libelle: x.p.libelle, famille: x.p.famille, quantite: x.q, prix_unitaire_ht: x.pv, periodicite: x.per, total_ht: r2(x.pv * x.q),
        frais_acces_ht: x.fas ? r2(x.fas * x.q) : null, palier_quantite: x.palier || null, finance_en_location: finances.includes(x) || null })),
      location, autres_bailleurs: autres, cout_copie: copie, mensuel_propose_ht: lignes.length ? r2(mensuel) : null, ponctuel_ht: lignes.length ? r2(ponctuel) : null,
      contrat_actuel: contrat, contrats_possibles: possibles, mensuel_actuel_ht: mensuelActuel != null ? r2(mensuelActuel) : null,
      economie_mensuelle_ht: economie != null ? r2(economie) : null, economie_annuelle_ht: economie != null ? r2(economie * 12) : null,
      interne: lignes.some(x => x.pa != null) ? { marge_ponctuelle_ht: r2(margeP), marge_mensuelle_ht: r2(margeM), avertissement: "Confidentiel : prix d'achat et marge ne figurent jamais dans un document pour le client." } : null,
      hypotheses, manquant, avertissements,
      note_enregistrement: e.enregistrer ? "Pas d'enregistrement depuis l'assistant : le commercial enregistre la simulation dans le simulateur de Co'Pro." : null });
  },

  // Le document lui-même reste dans l'historique (entrée de l'appel) : l'écran le montre pour relecture et export.
  creer_document(e, ctx) {
    const compte = e.compte_id ? ligne('comptes', e.compte_id) : null;
    if (e.compte_id && !compte) return { erreur: 'Compte introuvable dans le portefeuille.' };
    let k = null;
    if (e.contact_id) {
      k = ligne('contacts', e.contact_id);
      if (!k || !ligne('comptes', k.compte_id)) return { erreur: 'Destinataire introuvable : choisir un contact du compte (lire_compte).' };
      if (compte && String(k.compte_id) !== String(compte.id)) return { erreur: "Ce contact n'appartient pas au compte indiqué." };
    }
    const c = compte || (k ? ligne('comptes', k.compte_id) : null);
    if (e.simulation_id) { const s = ligne('simulations', e.simulation_id); if (!s || (c && String(s.compte_id) !== String(c.id))) return { erreur: 'Simulation introuvable pour ce compte.' }; }
    const opposition = !!((k && k.ne_pas_contacter) || (c && c.ne_pas_contacter));
    if (opposition && (e.type === 'email_relance' || (e.type === 'email' && !(c && c.statut === 'client')))) return { erreur: "Opposition à la prospection (RGPD) : pas d'e-mail de relance pour ce contact ou ce compte." };
    const avertissements = [];
    if (opposition) avertissements.push('Opposition à la prospection : ne pas utiliser ce document pour démarcher.');
    if (estMail(e.type) && k && !k.email) avertissements.push("Le contact n'a pas d'adresse e-mail dans Co'Pro.");
    return sansVide({ document_id: ctx.id || null, statut: "Document affiché au commercial pour relecture, modification et export. Rien n'est envoyé.", type: e.type, titre: e.titre,
      compte: c ? c.nom : null, destinataire: k ? nomContact(k) : null, avertissements });
  },

  // ---------- Actions dans Co'Pro : écritures avec les droits du commercial, annulables depuis la conversation ----------
  lire_tournee(e) {
    if (!C.tournee) return { erreur: "L'écran Tournée n'est pas disponible." };
    const date = e.date || C.tournee.prochaine();
    if (!JOUR.test(date)) return { erreur: 'Date attendue au format AAAA-MM-JJ.' };
    return C.tournee.apercu(date);
  },

  async creer_tournee(e, ctx) {
    if (!C.tournee) return { erreur: "L'écran Tournée n'est pas disponible." };
    if (!JOUR.test(e.date || '')) return { erreur: 'Date attendue au format AAAA-MM-JJ.' };
    if (e.date < O.jourISO()) return { erreur: "Date passée : une tournée se prépare pour aujourd'hui ou un jour à venir." };
    const ignores = [], avertissements = [], arrets = [];
    for (const a of Array.isArray(e.arrets) ? e.arrets : []) {
      const plus = { heure: HEURE.test(a.heure || '') ? a.heure : null, duree: a.duree_minutes, note: a.note };
      if (a.compte_id) {
        const c = ligne('comptes', a.compte_id);
        if (!c) { ignores.push({ compte_id: a.compte_id, raison: 'Compte introuvable dans le portefeuille.' }); continue; }
        if (c.ne_pas_contacter && c.statut !== 'client') { ignores.push({ nom: c.nom, raison: 'Compte marqué « ne pas contacter » : pas de visite de prospection.' }); continue; }
        arrets.push({ compte_id: String(c.id), ...plus });
      } else if (a.adresse) {
        const g = await situer(a.adresse);
        if (!g) avertissements.push(`« ${coupe(a.adresse, 120)} » : adresse non trouvée, arrêt ajouté sans position GPS.`);
        arrets.push({ lieu: { nom: coupe(a.nom || a.adresse, 120), adresse: g ? g.adresse : coupe(a.adresse, 200), cp: g ? g.cp : null, ville: g ? g.ville : null, lat: g ? g.lat : null, lon: g ? g.lon : null }, ...plus });
      } else ignores.push({ raison: 'Arrêt sans compte ni adresse.' });
    }
    if (!arrets.length) return { erreur: `Aucun arrêt utilisable${ignores.length ? ' : ' + ignores.map(x => `${x.nom || x.compte_id || 'arrêt'} (${x.raison})`).join(' ; ') : '.'}` };
    const lieuDe = async (v, quoi) => {
      if (v == null || v === '') return undefined;
      const k = O.norm(v);
      if (k === 'agence' || k === 'domicile') {
        const p = window.D && window.D[k];
        if (!p || p.lat == null) avertissements.push(k === 'agence' ? "Adresse de l'agence non réglée (Administration) : distances et heures approximatives." : 'Domicile non réglé (Mon compte) : distances et heures approximatives.');
        return k;
      }
      const g = await situer(v);
      if (!g) { avertissements.push(`${quoi} « ${coupe(v, 120)} » introuvable : départ de l'agence.`); return 'agence'; }
      return { nom: g.label || v, adresse: g.adresse, cp: g.cp, ville: g.ville, lat: g.lat, lon: g.lon };
    };
    const depart = await lieuDe(e.depart, 'Départ'), arrivee = await lieuDe(e.retour, 'Retour'), h = HEURE.test(e.heure_depart || '') ? minutesDe(e.heure_depart) : null;
    const r = await C.tournee.remplir(e.date, { depart, arrivee, heure: h, arrets, remplacer: !!e.remplacer });
    await noterAction(ctx.id, { genre: 'tournee', date: e.date, avant: r.avant });
    return sansVide({ action: 'tournee', fait: true, date: e.date, resume: `Tournée du ${frJour(e.date)} enregistrée : ${r.apres.resume.charAt(0).toLowerCase()}${r.apres.resume.slice(1)}.`,
      tournee: r.apres, ignores, avertissements, annulable: true,
      note: "Heures d'arrivée estimées par Co'Pro (trajets et durées de visite) : les annoncer plutôt que des heures fixes. Le commercial voit et annule la tournée depuis la conversation." });
  },

  async planifier_rdv(e, ctx) {
    const c = ligne('comptes', e.compte_id); if (!c) return { erreur: 'Compte introuvable dans le portefeuille.' };
    const k = e.contact_id ? ligne('contacts', e.contact_id) : null;
    if (e.contact_id && (!k || String(k.compte_id) !== String(c.id))) return { erreur: "Ce contact n'appartient pas au compte : choisir un contact lu avec lire_compte." };
    const d = DATE_HEURE.test(e.debut || '') ? O.lireDate(e.debut) : null;
    if (!d) return { erreur: 'Début attendu au format AAAA-MM-JJTHH:MM (heure de Paris).' };
    if (d.getTime() < Date.now() - 864e5) return { erreur: 'Date passée : un rendez-vous se planifie pour plus tard.' };
    const id = await idAction(ctx.id, 'rdv');
    await St().enregistrer('rdv', sansVide({ id, compte_id: String(c.id), contact_id: k ? String(k.id) : null, debut: d.toISOString(), duree_minutes: Math.round(nb(e.duree_minutes) || 60),
      objet: coupe(e.objet, 300), lieu: coupe(e.lieu, 300), statut: 'prevu' }));
    await noterAction(ctx.id, { genre: 'creation', table: 'rdv', id, compte_id: String(c.id) });
    return sansVide({ action: 'rdv', fait: true, id, compte_id: String(c.id), resume: `Rendez-vous le ${frDateHeure(d)} : ${c.nom}${k ? ', avec ' + nomContact(k) : ''}${e.objet ? ` (${coupe(e.objet, 80)})` : ''}.`,
      avertissements: c.ne_pas_contacter && c.statut !== 'client' ? ['Compte marqué « ne pas contacter » : à garder seulement si le rendez-vous a été demandé par le client.'] : null, annulable: true });
  },

  async creer_relance(e, ctx) {
    const c = ligne('comptes', e.compte_id); if (!c) return { erreur: 'Compte introuvable dans le portefeuille.' };
    if (!JOUR.test(e.echeance || '')) return { erreur: 'Échéance attendue au format AAAA-MM-JJ.' };
    const motif = String(e.motif || '').trim().slice(0, 500); if (!motif) return { erreur: 'Motif de la relance manquant.' };
    const id = await idAction(ctx.id, 'relance');
    await St().enregistrer('relances', { id, compte_id: String(c.id), echeance: e.echeance, motif });
    await noterAction(ctx.id, { genre: 'creation', table: 'relances', id, compte_id: String(c.id) });
    return { action: 'relance', fait: true, id, compte_id: String(c.id), resume: `Relance le ${frDate(e.echeance)} : ${c.nom}, ${coupe(motif, 120)}`, annulable: true };
  },

  async noter_echange(e, ctx) {
    const c = ligne('comptes', e.compte_id); if (!c) return { erreur: 'Compte introuvable dans le portefeuille.' };
    const k = e.contact_id ? ligne('contacts', e.contact_id) : null;
    if (e.contact_id && (!k || String(k.compte_id) !== String(c.id))) return { erreur: "Ce contact n'appartient pas au compte." };
    const texte = String(e.texte || '').trim(); if (!texte) return { erreur: "Texte de l'échange manquant." };
    const quand = e.date ? O.lireDate(e.date) : new Date(); if (!quand) return { erreur: 'Date attendue au format AAAA-MM-JJ ou AAAA-MM-JJTHH:MM.' };
    const id = await idAction(ctx.id, 'echange');
    await St().enregistrer('interactions', sansVide({ id, compte_id: String(c.id), contact_id: k ? String(k.id) : null, type: e.type, date_interaction: quand.toISOString(), texte: texte.slice(0, 5000) }));
    await noterAction(ctx.id, { genre: 'creation', table: 'interactions', id, compte_id: String(c.id) });
    return { action: 'echange', fait: true, id, compte_id: String(c.id), resume: `Échange ajouté à la fiche ${c.nom} (${(TYPES_ECHANGE[e.type] || 'note').toLowerCase()}).`, annulable: true };
  },

  async ajouter_contact(e, ctx) {
    const c = ligne('comptes', e.compte_id); if (!c) return { erreur: 'Compte introuvable dans le portefeuille.' };
    const nom = String(e.nom || '').trim(); if (!nom) return { erreur: 'Nom du contact manquant.' };
    const meme = duCompte('contacts', c.id).find(k => O.norm(k.nom) === O.norm(nom) && O.norm(k.prenom || '') === O.norm(e.prenom || ''));
    if (meme) return { erreur: `${nomContact(meme)} existe déjà sur la fiche ${c.nom} (contact_id ${meme.id}).` };
    const id = await idAction(ctx.id, 'contact');
    await St().enregistrer('contacts', sansVide({ id, compte_id: String(c.id), civilite: e.civilite, prenom: coupe(e.prenom, 80), nom: nom.slice(0, 120), fonction: coupe(e.fonction, 120),
      telephone: coupe(e.telephone, 40), mobile: coupe(e.mobile, 40), email: coupe(e.email, 200), principal: e.principal === true ? true : null, source: 'Assistant' }));
    await noterAction(ctx.id, { genre: 'creation', table: 'contacts', id, compte_id: String(c.id) });
    return { action: 'contact', fait: true, id, compte_id: String(c.id), resume: `Contact ajouté sur la fiche ${c.nom} : ${nomContact({ civilite: e.civilite, prenom: e.prenom, nom, fonction: e.fonction })}.`, annulable: true };
  },

  async modifier_compte(e, ctx) {
    const c = ligne('comptes', e.compte_id); if (!c) return { erreur: 'Compte introuvable dans le portefeuille.' };
    if (!(C.peutModifierOwner ? C.peutModifierOwner(c.owner) : String(c.owner || '') === String(utilisateur() || (C.S && C.S.as) || ''))) return { erreur: "Seuls le commercial du compte, l'administrateur et qui a le droit de modifier ce compte peuvent modifier cette fiche." };
    const maj = {}, avant = {};
    CHAMPS_COMPTE.forEach(k => { if (e[k] != null && String(e[k]).trim() !== String(c[k] || '')) { maj[k] = String(e[k]).trim().slice(0, 300); avant[k] = c[k] == null ? null : c[k]; } });
    if (e.note_a_ajouter) { const n = `${frDate(O.jourISO())} (assistant) : ${String(e.note_a_ajouter).trim().slice(0, 2000)}`; maj.notes = c.notes ? `${c.notes}\n\n${n}` : n; avant.notes = c.notes == null ? null : c.notes; }
    if (!Object.keys(maj).length) return { erreur: 'Rien à changer : les valeurs données sont déjà sur la fiche.' };
    const avertissements = [];
    if ('adresse' in maj || 'code_postal' in maj || 'ville' in maj) {
      const g = await situerCompte({ adresse: maj.adresse ?? c.adresse, cp: maj.code_postal ?? c.code_postal, ville: maj.ville ?? c.ville });
      ['lat', 'lon'].forEach(k => { avant[k] = c[k] == null ? null : c[k]; maj[k] = g ? g[k] : null; });
      if (!g) avertissements.push('Nouvelle adresse non localisée : à corriger dans la fiche pour la tournée.');
    }
    await St().enregistrer('comptes', { id: String(c.id), ...maj });
    await noterAction(ctx.id, { genre: 'modification', table: 'comptes', id: String(c.id), avant, compte_id: String(c.id) });
    const champs = Object.keys(maj).filter(k => k !== 'lat' && k !== 'lon').map(k => LIB_CHAMPS[k] || k);
    return sansVide({ action: 'compte', fait: true, compte_id: String(c.id), resume: `Fiche ${c.nom} mise à jour : ${champs.join(', ')}.`, avertissements, annulable: true });
  }
};

// Un texte coupé au milieu d'un émoji serait refusé par l'API : on répare avant l'envoi.
const enJson = o => JSON.stringify(o, (k, v) => (typeof v === 'string' && v.toWellFormed ? v.toWellFormed() : v));
async function executerOutil(nom, entree, ctx = {}) {
  try {
    const f = Object.prototype.hasOwnProperty.call(OUTILS, nom) ? OUTILS[nom] : null;
    if (!f) return { contenu: `Outil inconnu : ${nom}`, erreur: true };
    // Action déjà faite pour cet appel (demande rejouée) : même réponse, rien de refait ; annulée : on ne la refait pas.
    const deja = ACTIONS.has(nom) && ctx.id ? journal()[ctx.id] : null;
    if (deja && deja.annulee) return { contenu: "Action déjà faite puis annulée par le commercial : ne pas la refaire sans qu'il le redemande.", erreur: true };
    if (deja && deja.resultat) return { contenu: deja.resultat, erreur: false };
    const r = await f(entree && typeof entree === 'object' ? entree : {}, ctx);
    if (r && r.erreur) return { contenu: String(r.erreur), erreur: true };
    // Document à montrer au modèle (PDF, photo) : le serveur remplace la référence par le fichier.
    if (r && r.piece) { const { piece, ...reste } = r; return { contenu: [{ type: 'text', text: JSON.stringify(reste) }, { type: 'piece_jointe', chemin: piece.chemin, nom: piece.nom }], erreur: false }; }
    let t = enJson(r);
    if (t.length > MAX_RESULTAT) t = enJson({ tronque: true, note: 'Résultat trop long : demander moins de parties ou une recherche plus précise.', debut: t.slice(0, MAX_RESULTAT / 2) });
    if (ACTIONS.has(nom) && ctx.id && r && r.fait) await garderResultat(ctx.id, t.length <= 8000 ? t : JSON.stringify(sansVide({ action: r.action, fait: true, date: r.date, compte_id: r.compte_id, resume: r.resume, annulable: true })));
    return { contenu: t, erreur: false };
  } catch (e) {
    if (e && (e.attendue || e instanceof ErreurIA)) return { contenu: e.message, erreur: true };
    console.error(e); return { contenu: `Erreur de l'application pendant l'outil ${nom} : ${e.message}`, erreur: true };
  }
}

// ---------- Historique local ----------
let base = null, basePour = null, baseTest = null, convs = null;
const cache = new Map(), modifs = new Map(), verrous = new Set();
const oublier = () => { cache.clear(); modifs.clear(); convs = null; };
async function ouvrirBase() {
  if (baseTest) return baseTest;
  const u = utilisateur();
  if (!u) throw new ErreurIA('demo', "L'historique de l'assistant n'existe qu'avec les vraies données.");
  if (!base || basePour !== u) {
    oublier();
    base = await window.Stockage.ouvrir({ type: window.Natif && window.Natif.estTauri ? 'sqlite' : 'memoire', persister: false });
    basePour = u;
  }
  return base;
}
// Poste effacé (profil suspendu, autre utilisateur) : rien ne reste en mémoire.
if (St() && St().on) St().on('change', d => { if (d && d.table === '*' && d.origine === 'local') { oublier(); if (base && base.type === 'memoire') base.iaVider(); } });

const propreTitre = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 120);
async function conversations() { const b = await ouvrirBase(); convs = await b.iaConversations(); return convs.map(x => ({ ...x })); }
async function trouverConv(id) { const l = convs || (await conversations()); return l.find(x => x.id === id) || (convs = null, (await conversations()).find(x => x.id === id)) || null; }
async function creer({ titre, compte_id } = {}) {
  const b = await ouvrirBase(), m = O.maintenantISO();
  const c = { id: O.uuid(), titre: propreTitre(titre) || 'Nouvelle conversation', compte_id: compte_id ? String(compte_id) : null, cree_le: m, maj_le: m };
  await b.iaConversationEcrire(c); cache.set(c.id, []); convs = null;
  return { ...c };
}
async function renommer(id, titre) {
  const c = await trouverConv(id); if (!c) throw new ErreurIA('introuvable', 'Conversation introuvable.');
  const n = { ...c, titre: propreTitre(titre) || c.titre }; await (await ouvrirBase()).iaConversationEcrire(n); convs = null; return n;
}
async function supprimer(id) {
  if (verrous.has(id)) throw new ErreurIA('occupe', 'Attends la fin de la réponse avant de supprimer cette conversation.');
  const pj = (await charger(id)).flatMap(m => (m.role === 'user' ? piecesDe(m).flatMap(cheminsDe) : []));
  await (await ouvrirBase()).iaConversationSupprimer(id); cache.delete(id); convs = null;
  oublierPieces(pj);
}
const messages = id => cache.get(id) || [];
async function charger(id) {
  const b = await ouvrirBase();
  if (!cache.has(id)) { cache.set(id, (await b.iaMessages(id)).map(x => x.message)); await reparer(id); }
  return cache.get(id);
}
// Ajout seul, au rang suivant, avec le même utilisateur qu'au départ de la demande.
async function ajouter(conv, nouveaux, uid) {
  if (!baseTest && utilisateur() !== uid) throw new ErreurIA('session', 'Session changée : réponse abandonnée.');
  if (!cache.has(conv.id)) throw new ErreurIA('session', 'Historique effacé sur ce poste : réponse abandonnée.');
  if (nouveaux.some(m => !m || !ROLES.includes(m.role))) throw new ErreurIA('interne', MESSAGES.interne);
  const b = await ouvrirBase(), l = cache.get(conv.id) || [];
  await b.iaMessagesAjouter(conv.id, nouveaux.map((m, i) => ({ rang: l.length + i, role: m.role, message: m })));
  l.push(...nouveaux); cache.set(conv.id, l);
  conv.maj_le = O.maintenantISO(); await b.iaConversationEcrire(conv); convs = null;
}
async function tronquer(conv, depuis) { await (await ouvrirBase()).iaMessagesTronquer(conv.id, depuis); const l = cache.get(conv.id); if (l) l.length = Math.min(l.length, depuis); }
// Appli fermée entre une demande d'outils et ses résultats : l'historique est complété pour rester valide.
async function reparer(id) {
  const l = messages(id), d = l[l.length - 1];
  const ids = d && d.role === 'assistant' && Array.isArray(d.content) ? d.content.filter(b => b && b.type === 'tool_use' && b.id).map(b => b.id) : [];
  if (!ids.length) return;
  const conv = await trouverConv(id); if (!conv) return;
  await ajouter(conv, [{ role: 'user', content: ids.map(x => ({ type: 'tool_result', tool_use_id: x, is_error: true, content: "Résultat perdu : l'application s'est fermée avant la fin. Relancer l'outil si besoin." })) }], utilisateur());
}

const blocsDe = m => (typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : Array.isArray(m.content) ? m.content.filter(b => b && typeof b === 'object') : []);
const textesDe = m => blocsDe(m).filter(b => b.type === 'text' && typeof b.text === 'string' && b.text.trim()).map(b => b.text);
const peutReprendre = id => {
  const l = messages(id).filter(m => m.role !== 'system'), d = l[l.length - 1];
  if (!d) return false;
  if (d.role === 'user') return true;
  const b = blocsDe(d); return d.role === 'assistant' && b.length > 0 && b[b.length - 1].type === 'server_tool_use';
};
const derniereQuestion = l => { for (let i = l.length - 1; i >= 0; i--) if (l[i].role === 'user' && textesDe(l[i]).length) return i; return -1; };
// ---------- Pièces jointes (tout type de fichier) ----------
// PDF et photos : déposés tels quels dans le stockage privé (ia/<utilisateur>/<uuid>.<pdf|jpg>) et montrés au modèle.
// Les autres (Excel, Word, PowerPoint, courriel, texte…) sont lus sur le poste (extrait.js) : le modèle reçoit leur texte
// (<uuid>.txt) et l'original est gardé à côté (« source ») pour le rouvrir et interroger les grands tableaux en entier.
// Le message ne garde que les chemins : la fonction « assistant » relit le fichier avec le jeton de l'utilisateur.
const PJ_MAX = 10 * 1024 * 1024, PJ_MAX_DOC = 25 * 1024 * 1024, PJ_PX = 1600, PJ_PAR_CONV = 20;
const UUID_PJ = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CHEMIN_PJ = new RegExp(`^ia/[^/]+/${UUID_PJ}\\.(pdf|jpg|png|txt)$`), CHEMIN_SOURCE = new RegExp(`^ia/[^/]+/${UUID_PJ}\\.[a-z0-9]{1,7}$`);
const pieceDe = b => ({ chemin: b.chemin, nom: String(b.nom || 'document'), ...(typeof b.source === 'string' ? { source: b.source } : {}) });
const estPiece = b => b && b.type === 'piece_jointe' && typeof b.chemin === 'string';
const piecesDe = m => blocsDe(m).filter(estPiece).map(pieceDe);
const cheminsDe = p => [p.chemin, p.source].filter(Boolean);
const estPdf = o => o.length >= 4 && o[0] === 0x25 && o[1] === 0x50 && o[2] === 0x44 && o[3] === 0x46; // %PDF
const extraits = new Map(); // chemin du texte -> contenu lu (extrait.js), refait depuis l'original si besoin
const garderExtrait = (ch, x) => { extraits.delete(ch); extraits.set(ch, x); while (extraits.size > 12) extraits.delete(extraits.keys().next().value); return x; };
const IMAGE = /\.(jpe?g|png|heic|heif|webp|gif|bmp|avif|svg|tiff?)$/i;
// Photo (y compris HEIC si l'appareil sait la lire) réduite à 1 600 px et réencodée en JPEG.
async function preparerImage(f, nom) {
  let img; try { img = await createImageBitmap(f); } catch (e) { throw new ErreurIA('piece', `${nom} : image illisible sur cet appareil (essaie en JPEG ou PNG).`); }
  const k = Math.min(1, PJ_PX / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h); if (img.close) img.close();
  const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
  if (!b) throw new ErreurIA('piece', `${nom} : conversion de l'image impossible.`);
  return { nom, ext: 'jpg', type: 'image/jpeg', octets: new Uint8Array(await b.arrayBuffer()) };
}
async function preparerPiece(f) {
  const nom = String((f && f.name) || 'document').slice(0, 120);
  if (!f || typeof f.arrayBuffer !== 'function') throw new ErreurIA('piece', 'Fichier illisible.');
  if (!f.size) throw new ErreurIA('piece', `${nom} : fichier vide.`);
  if (estPdf(new Uint8Array(await f.slice(0, 4).arrayBuffer()))) {
    if (f.size > PJ_MAX) throw new ErreurIA('piece', `${nom} : PDF trop lourd (10 Mo au plus).`);
    return { nom, ext: 'pdf', type: 'application/pdf', octets: new Uint8Array(await f.arrayBuffer()) };
  }
  if (/^image\//.test(f.type || '') || IMAGE.test(nom)) return preparerImage(f, nom);
  if (f.size > PJ_MAX_DOC) throw new ErreurIA('piece', `${nom} : fichier trop lourd (25 Mo au plus).`);
  const octets = new Uint8Array(await f.arrayBuffer());
  let x; try { x = await window.Extrait.lire(octets, nom); } catch (e) { throw new ErreurIA('piece', e.attendue ? e.message : `${nom} : lecture impossible.`); }
  const ext = ((/\.([a-z0-9]{1,7})$/i.exec(nom) || [])[1] || 'txt').toLowerCase(), mime = window.Dce && window.Dce.MIME[ext];
  return { nom, ext: 'txt', type: 'text/plain', octets: new TextEncoder().encode(window.Extrait.pourIA(x)), extrait: x, original: { ext, type: mime || 'text/plain', octets } };
}
async function joindre(fichier) {
  const uid = utilisateur(); if (!uid) throw new ErreurIA('demo', "L'assistant répond seulement avec les vraies données.");
  const p = await preparerPiece(fichier);
  if (p.octets.length > PJ_MAX) throw new ErreurIA('piece', `${p.nom} : fichier trop lourd (10 Mo au plus).`);
  const chemin = `ia/${uid}/${O.uuid()}.${p.ext}`;
  try { await window.Supa.deposer(chemin, p.octets, p.type); }
  catch (e) { throw new ErreurIA('piece', e && e.code === 'reseau' ? `${p.nom} : envoi impossible, vérifie la connexion.` : `${p.nom} : envoi refusé (${(e && e.message) || 'erreur'}).`); }
  const b = { type: 'piece_jointe', chemin, nom: p.nom };
  if (p.extrait) {
    garderExtrait(chemin, p.extrait);
    // L'original sert à rouvrir le fichier plus tard : son échec n'empêche pas de poser la question.
    const source = `ia/${uid}/${O.uuid()}.${p.original.ext}`;
    try { await window.Supa.deposer(source, p.original.octets, p.original.type); b.source = source; } catch (e) { console.warn('Original non gardé', p.nom, e); }
  }
  return b;
}
// Archive zip ou courriel -> un fichier par document ; tout autre fichier revient seul.
async function ouvrirFichier(f) {
  try { return await window.Extrait.developper(f); } catch (e) { throw new ErreurIA('piece', e.attendue ? (e.message.includes(f.name) ? e.message : `${f.name} : ${e.message}`) : `${f.name} : archive illisible.`); }
}
// Sans attendre ni bloquer : un fichier resté sur le serveur ne gêne personne (dossier privé).
const oublierPieces = chemins => {
  const uid = utilisateur(), l = [...new Set(chemins)].filter(c => uid && c && c.startsWith(`ia/${uid}/`));
  l.forEach(c => extraits.delete(c));
  if (l.length && window.Supa && window.Supa.supprimerFichiers) window.Supa.supprimerFichiers(l).catch(e => console.warn('Pièces jointes gardées sur le serveur', e));
};
// Documents d'une conversation : joints par l'utilisateur, ou ouverts par un outil (lire_document).
const piecesOutils = m => blocsDe(m).filter(b => b.type === 'tool_result' && Array.isArray(b.content)).flatMap(b => b.content.filter(estPiece).map(pieceDe));
const nbPieces = id => messages(id).reduce((n, m) => n + (m.role === 'user' ? piecesDe(m).length + piecesOutils(m).length : 0), 0);
const toutesPieces = id => messages(id).flatMap(m => (m.role === 'user' ? piecesDe(m) : []));
function pieceNommee(convId, nom) {
  const l = toutesPieces(convId), n = window.Extrait.normal(nom);
  if (!l.length) throw new ErreurIA('piece', 'Aucun fichier joint dans cette conversation.');
  const p = l.filter(x => x.nom === nom).pop() || l.filter(x => window.Extrait.normal(x.nom) === n).pop() || (n && l.filter(x => window.Extrait.normal(x.nom).includes(n)).pop());
  if (!p) throw new ErreurIA('piece', `Pièce jointe « ${nom} » introuvable. Pièces jointes : ${l.map(x => x.nom).join(', ')}.`);
  return p;
}
async function extraitPiece(convId, nom) {
  const p = pieceNommee(convId, nom);
  if (!/\.txt$/.test(p.chemin)) throw new ErreurIA('piece', `« ${p.nom} » est un PDF ou une image : son contenu est déjà dans la conversation.`);
  if (extraits.has(p.chemin)) return garderExtrait(p.chemin, extraits.get(p.chemin));
  return garderExtrait(p.chemin, await window.Extrait.lire(await window.Lecteur.duServeur(p.source || p.chemin), p.source ? p.nom : 'document.txt'));
}
// Deux fichiers du même nom dans une conversation : le second est renommé (« parc (2).xls »), pour ne pas les confondre.
const nomUnique = (nom, pris) => { let n = nom, k = 2; while (pris.has(n.toLowerCase())) { n = /\.[^.]+$/.test(nom) ? nom.replace(/(\.[^.]+)$/, ` (${k})$1`) : `${nom} (${k})`; k++; } pris.add(n.toLowerCase()); return n; };
const messageUtilisateur = (c, pris = new Set()) => {
  if (typeof c === 'string') { const t = c.trim().slice(0, 20000); return t ? { role: 'user', content: t } : null; }
  if (Array.isArray(c)) {
    const pj = c.filter(x => x && x.type === 'piece_jointe' && CHEMIN_PJ.test(String(x.chemin))).map(x => ({ type: 'piece_jointe', chemin: x.chemin, nom: nomUnique(String(x.nom || 'document').slice(0, 110), pris), ...(CHEMIN_SOURCE.test(String(x.source || '')) ? { source: x.source } : {}) }));
    let b = c.filter(x => x && x.type === 'text' && typeof x.text === 'string' && x.text.trim()).map(x => ({ type: 'text', text: x.text.slice(0, 20000) }));
    if (pj.length && !b.length) b = [{ type: 'text', text: pj.length > 1 ? 'Voici les documents joints.' : 'Voici le document joint.' }];
    return b.length ? { role: 'user', content: [...pj, ...b] } : null;
  }
  return null;
};

// ---------- Moteur de conversation ----------
const envoyer = (id, contenu, opts) => tour(id, contenu == null ? '' : contenu, opts);
const reprendre = (id, opts) => tour(id, null, opts);
async function tour(id, contenu, { surEvenement, signal } = {}) {
  const uid = utilisateur();
  if (!uid && !baseTest) return { arret: 'erreur', code: 'demo', message: "L'assistant répond seulement avec les vraies données." };
  if (verrous.has(id)) return { arret: 'erreur', code: 'occupe', message: 'Une réponse est déjà en cours dans cette conversation.' };
  verrous.add(id);
  const evt = (t, d) => { if (surEvenement) { try { surEvenement(t, d); } catch (e) { console.error(e); } } };
  const avec = (r, raison) => ({ ...r, reprise: raison || (peutReprendre(id) ? 'reessayer' : null) });
  try {
    const conv = await trouverConv(id); if (!conv) return { arret: 'erreur', code: 'introuvable', message: 'Conversation introuvable.' };
    const msgs = await charger(id);
    let debut = null;
    if (contenu !== null) {
      const m = messageUtilisateur(contenu, new Set(toutesPieces(id).map(p => p.nom.toLowerCase()))); if (!m) return { arret: 'erreur', code: 'vide', message: 'Message vide.' };
      debut = msgs.length; await ajouter(conv, [m], uid); evt('historique', { conversation: id });
    } else if (!peutReprendre(id)) return { arret: 'erreur', code: 'rien', message: 'Rien à reprendre : pose une nouvelle question.' };
    let suites = 0, outils = 0;
    for (;;) {
      const corps = { mode: 'assistant', messages: msgs, actions: true, version: VERSION };
      if (msgs.length > MAX_MESSAGES || JSON.stringify(corps).length > MAX_CORPS) return { arret: 'erreur', code: 'trop_long', message: MESSAGES.trop_long, reprise: null };
      let fin;
      try { fin = await appeler(corps, evt, signal); } catch (e) {
        const x = traduire(e, signal), arret = x.code === 'interrompu' ? 'interrompu' : x.code === 'quota' ? 'quota' : 'erreur';
        return x.reprise ? avec({ arret, code: x.code, message: x.message }) : { arret, code: x.code, message: x.message, reprise: null };
      }
      if (!baseTest && utilisateur() !== uid) return { arret: 'interrompu', code: 'session', message: 'Session changée : réponse abandonnée.', reprise: null };
      const nouveaux = (Array.isArray(fin.nouveaux_messages) ? fin.nouveaux_messages : []).filter(m => m && ROLES.includes(m.role));
      if (fin.arret === 'refus') {
        // La demande refusée sort de l'historique : la question revient dans la saisie, à reformuler.
        const k = debut !== null ? debut : derniereQuestion(msgs), texte = k >= 0 ? textesDe(msgs[k])[0] || '' : '', pieces = k >= 0 ? piecesDe(msgs[k]) : [];
        if (k >= 0) { await tronquer(conv, k); evt('historique', { conversation: id }); }
        return { arret: 'refus', code: 'refus', message: MESSAGES.refus, texte, pieces, reprise: null };
      }
      if (nouveaux.length) { await ajouter(conv, nouveaux, uid); evt('historique', { conversation: id }); }
      switch (fin.arret) {
        case 'fin': return { arret: 'fin' };
        case 'outils_client': {
          // Résultats dans UN message « user » : d'abord ceux du serveur, puis ceux de l'application, dans l'ordre demandé.
          const res = [];
          for (const d of Array.isArray(fin.outils_client) ? fin.outils_client : []) {
            if (!d || typeof d.id !== 'string') continue;
            evt('outil', { nom: d.nom, etat: 'en_cours', client: true });
            const r = ++outils > OUTILS_MAX ? { contenu: "Trop d'outils pour une seule demande : répondre avec ce qui est déjà connu.", erreur: true } : await executerOutil(d.nom, d.entree, { id: d.id, conversation: id });
            res.push(r.erreur ? { type: 'tool_result', tool_use_id: d.id, content: r.contenu, is_error: true } : { type: 'tool_result', tool_use_id: d.id, content: r.contenu });
            evt('outil', { nom: d.nom, etat: r.erreur ? 'erreur' : 'termine', client: true });
          }
          const attente = Array.isArray(fin.resultats_en_attente) ? fin.resultats_en_attente : [];
          if (attente.length || res.length) { await ajouter(conv, [{ role: 'user', content: [...attente, ...res] }], uid); evt('historique', { conversation: id }); }
          if (signal && signal.aborted) return avec({ arret: 'interrompu', code: 'interrompu', message: MESSAGES.interrompu });
          continue;
        }
        case 'delai': case 'iterations_max': case 'interrompu':
          if (++suites > SUITES_AUTO || !peutReprendre(id) || (signal && signal.aborted)) return avec({ arret: 'delai', code: 'delai', message: MESSAGES.delai });
          evt('relance', { conversation: id, n: suites });
          continue;
        case 'quota': return { arret: 'quota', code: 'quota', message: MESSAGES.quota, reprise: null };
        case 'max_tokens': return avec({ arret: 'max_tokens', code: 'max_tokens', message: MESSAGES.max_tokens }, peutReprendre(id) ? 'reessayer' : 'suite');
        case 'erreur': { const e = fin.erreur || {}, code = String(e.code || 'interne'); return avec({ arret: 'erreur', code, message: MESSAGES[code] || String(e.message || MESSAGES.interne) }); }
        default: return avec({ arret: 'erreur', code: 'interne', message: MESSAGES.interne });
      }
    }
  } catch (e) {
    console.error(e);
    return { arret: 'erreur', code: e.code || 'interne', message: e instanceof ErreurIA ? e.message : `Erreur de l'application : ${e.message}`, reprise: null };
  } finally { verrous.delete(id); }
}

// ---------- Analyses de comptes ----------
const analyses = new Map();
const ETAPE_OUTIL = dict({ fiche_entreprise: 0, annonces_bodacc: 1, marches_publics: 2, annuaire_mairie: 3, population_commune: 3, web_fetch: 4 });
const LIBELLE_OUTIL = dict({ fiche_entreprise: 'Annuaire des entreprises', annonces_bodacc: 'Annonces légales (BODACC)', marches_publics: 'Marchés publics attribués',
  annuaire_mairie: "Annuaire de l'administration", population_commune: 'Données de la commune', web_fetch: 'Site web du compte' });
const derniereAnalyse = id => duCompte('analyses_ia', id).sort((a, b) => temps(b.created_at) - temps(a.created_at))[0] || null;
function analyser(compteId, { refaire = false, surProgres, signal } = {}) {
  const id = String(compteId == null ? '' : compteId), deja = analyses.get(id);
  if (deja) { if (surProgres) deja.ecouteurs.add(surProgres); return deja.promesse; }
  const ecouteurs = new Set(surProgres ? [surProgres] : []);
  let etape = 0, webs = 0;
  const progres = (k, texte) => { if (k != null) etape = Math.max(etape, k); ecouteurs.forEach(f => { try { f({ etape, texte }); } catch (e) { console.error(e); } }); };
  const surEv = (type, d) => {
    if (type === 'outil' && d && d.etat === 'en_cours') {
      if (d.nom === 'web_search') { webs++; progres(webs > 1 ? 5 : 4, 'Recherche web…'); }
      else progres(ETAPE_OUTIL[d.nom] != null ? ETAPE_OUTIL[d.nom] : null, `${LIBELLE_OUTIL[d.nom] || 'Source publique'}…`);
    } else if (type === 'texte' && !surEv.redaction) { surEv.redaction = true; progres(null, "Rédaction de l'analyse…"); }
    else if (type === 'outil') surEv.redaction = false;
  };
  const promesse = (async () => {
    if (!utilisateur()) throw new ErreurIA('demo', "L'analyse IA demande les vraies données de l'équipe.");
    const c = ligne('comptes', id); if (!c) throw new ErreurIA('introuvable', "Compte introuvable : il n'est plus dans ton portefeuille.");
    if (!refaire) { const a = derniereAnalyse(id); if (a) { progres(6, 'Analyse déjà disponible'); return { analyse: { id: String(a.id), contenu: a.contenu, sources: a.sources, modele: a.modele }, ligne: a }; } }
    if (navigator.onLine === false) throw new ErreurIA('reseau', MESSAGES.reseau);
    progres(0, `Recherche en cours sur ${c.nom}…`);
    let msgs = [], suites = 0;
    for (;;) {
      const corps = { mode: 'analyse_compte', compte_id: id }; if (msgs.length) corps.messages = msgs;
      const fin = await appeler(corps, surEv, signal);
      if (Array.isArray(fin.nouveaux_messages) && fin.nouveaux_messages.length) msgs = msgs.concat(fin.nouveaux_messages);
      if (fin.arret === 'fin') {
        const a = fin.analyse;
        if (!a || typeof a !== 'object' || !a.contenu || typeof a.contenu !== 'object') throw new ErreurIA('analyse_incomplete', MESSAGES.analyse_incomplete);
        progres(6, "Enregistrement de l'analyse…");
        let l = null;
        if (a.id) { l = ligne('analyses_ia', a.id); if (!l) { try { await St().synchroniser(); } catch (e) { /* elle arrivera au prochain passage */ } l = ligne('analyses_ia', a.id); } }
        else l = await St().enregistrer('analyses_ia', { compte_id: id, contenu: a.contenu, sources: Array.isArray(a.sources) ? a.sources : [], modele: String(a.modele || 'inconnu') });
        progres(6, 'Analyse terminée');
        return { analyse: a, ligne: l };
      }
      if (['delai', 'iterations_max', 'interrompu'].includes(fin.arret)) {
        if (++suites <= SUITES_AUTO && !(signal && signal.aborted)) { progres(null, 'Analyse longue : elle continue…'); continue; }
        throw new ErreurIA('delai', "L'analyse a pris trop de temps : relance-la.");
      }
      if (fin.arret === 'quota') throw new ErreurIA('quota', MESSAGES.quota);
      if (fin.arret === 'refus') throw new ErreurIA('refus', "Analyse refusée par les filtres de sécurité du service d'IA.");
      if (fin.arret === 'max_tokens') throw new ErreurIA('max_tokens', "L'analyse était trop longue pour être mise en forme : relance-la.");
      const e = fin.erreur || {}, code = String(e.code || 'interne');
      throw new ErreurIA(code, MESSAGES[code] || String(e.message || MESSAGES.interne));
    }
  })();
  analyses.set(id, { promesse, ecouteurs });
  const fini = () => { const x = analyses.get(id); if (x && x.promesse === promesse) analyses.delete(id); };
  promesse.then(fini, fini);
  return promesse;
}

function rendreAnalyse(a) {
  const l = a && a._ligne ? a._ligne : a;
  if (!l || typeof l !== 'object') return '';
  const c = l.contenu && typeof l.contenu === 'object' ? l.contenu : {}, sources = (Array.isArray(l.sources) ? l.sources : []).filter(s => s && typeof s === 'object');
  const t = v => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v));
  const arr = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
  const src = new Map(sources.filter(s => Number.isInteger(s.numero)).map(s => [s.numero, s]));
  const refs = liste => [...new Set(Array.isArray(liste) ? liste : [])].filter(n => src.has(n)).map(n => { const s = src.get(n);
    return lienOk(s.url) ? `<a class="src-k" href="${esc(s.url)}" title="${esc(t(s.titre) || hote(s.url))}">${n}</a>` : `<span class="src-k">${n}</span>`; }).join('');
  // Dates ISO (2026-12-09) affichées à la française ; une période en clair (« printemps 2027 ») reste telle quelle.
  const jour = v => (/^\d{4}-\d{2}-\d{2}/.test(t(v)) ? frDate(t(v)) : t(v));
  const date = d => (t(d) ? ` <small class="sub">(${esc(jour(d))})</small>` : '');
  const idt = c.identite && typeof c.identite === 'object' ? c.identite : {};
  const kv = [['Nom', idt.nom], ['SIREN', idt.siren], ['Type', idt.type], ['Adresse', idt.adresse], ['Activité', idt.activite]].filter(([, v]) => t(v));
  const chiffres = arr(c.chiffres_cles), signaux = arr(c.signaux), dec = arr(c.decideurs), angles = arr(c.angles), vig = arr(c.vigilance);
  const questions = (Array.isArray(c.questions) ? c.questions : []).map(t).filter(Boolean);
  const g = [];
  if (kv.length || chiffres.length) g.push(`<div><h3>Identité</h3><dl class="kv">${kv.map(([k, v], i) => `<dt>${esc(k)}</dt><dd>${esc(t(v))}${i === kv.length - 1 ? refs(idt.sources) : ''}</dd>`).join('')}${chiffres.map(x => `<dt>${esc(t(x.libelle))}</dt><dd>${esc(t(x.valeur))}${date(x.date)}${refs(x.sources)}</dd>`).join('')}</dl></div>`);
  if (signaux.length) g.push(`<div><h3>Signaux</h3>${signaux.map(s => `<div class="isig"><b>${esc(t(s.titre))}${refs(s.sources)}</b>${t(s.detail) ? `<span>${esc(t(s.detail))}</span>` : ''}${t(s.fenetre) || t(s.date) ? `<small class="sub">${esc([t(s.fenetre), jour(s.date)].filter(Boolean).join(' · '))}</small>` : ''}</div>`).join('')}</div>`);
  if (angles.length) g.push(`<div><h3>Angle d'attaque</h3>${angles.map(x => { const m = METIERS[x.metier] || 'Autre', sc = Math.max(0, Math.min(100, Math.round(Number(x.score) || 0))), cl = C.mc ? C.mc(m) : 'm1';
    return `<div class="score" tabindex="0" data-tip="${esc(m)} : ${esc(t(x.argument))}"><span class="met ${cl}">${esc(m)}</span><div class="bar"><i class="${cl}" style="width:${sc}%"></i></div><b>${sc}</b><small>${esc(t(x.argument))}${t(x.premiere_action) ? ` Première action : ${esc(t(x.premiere_action))}` : ''}${refs(x.sources)}</small></div>`; }).join('')}</div>`);
  if (dec.length) g.push(`<div><h3>Décideurs</h3><dl class="kv">${dec.map(x => `<dt>${esc(t(x.fonction) || 'Fonction non précisée')}</dt><dd>${esc(t(x.nom))}${date(x.date)}${refs(x.sources)}</dd>`).join('')}</dl></div>`);
  const vide = !g.length && !t(c.resume) && !questions.length;
  return `<div class="ia-rendu">${t(c.resume) ? `<p class="verdict">${esc(t(c.resume))}</p>` : ''}${g.length ? `<div class="ia-g">${g.join('')}</div>` : ''}`
    + (questions.length ? `<div class="ia-q"><h3>À demander en rendez-vous</h3><ol>${questions.map(q => `<li>${esc(q)}</li>`).join('')}</ol></div>` : '')
    + (vig.length ? `<div class="ia-q"><h3>Points de vigilance</h3><ul class="faits">${vig.map(v => `<li>${esc(t(v.point))}${refs(v.sources)}</li>`).join('')}</ul></div>` : '')
    + (sources.length ? `<details class="ia-q ia-src"><summary>Sources (${sources.length})</summary><ol>${sources.map(s => `<li${Number.isInteger(s.numero) ? ` value="${s.numero}"` : ''}>${lienOk(s.url) ? `<a href="${esc(s.url)}">${esc(t(s.titre) || hote(s.url))}</a>` : esc(t(s.titre) || t(s.url))}<small class="sub"> ${esc(hote(s.url))}${t(s.date_page) ? `, page du ${esc(jour(s.date_page))}` : ''}${t(s.consulte_le) ? `, consultée le ${esc(frDate(s.consulte_le))}` : ''}</small></li>`).join('')}</ol></details>` : '')
    + (vide ? '<p class="empty">Analyse vide : relance-la.</p>' : '') + '</div>';
}

// ---------- Markdown simple (texte du modèle, jamais de HTML brut) ----------
const RE_IN = /(`[^`\n]+`)|\[([^\]\n]{1,300})\]\(([^()\s]{1,2000})\)|(https:\/\/[^\s<>"'`]+)|\*\*([^\n]+?)\*\*|__([^\n]+?)__|\*([^*\n]+?)\*/g;
function inline(t, f = {}, prof = 0) {
  const out = [], re = new RegExp(RE_IN.source, 'g'), texte = v => { if (v) out.push({ ...f, v }); };
  let i = 0, m;
  while ((m = re.exec(t))) {
    texte(t.slice(i, m.index));
    if (m[1]) out.push({ ...f, v: m[1].slice(1, -1), code: true });
    else if (m[2] !== undefined) out.push({ ...f, v: m[2], href: m[3] });
    else if (m[4]) { const p = /[.,;:!?)\]]+$/.exec(m[4]), u = p ? m[4].slice(0, -p[0].length) : m[4]; out.push({ ...f, v: u, href: u }); texte(p ? p[0] : ''); }
    else if (m[5] !== undefined || m[6] !== undefined) { const x = m[5] !== undefined ? m[5] : m[6]; if (prof < 3) out.push(...inline(x, { ...f, b: true }, prof + 1)); else texte(x); }
    else if (m[7] !== undefined) { if (prof < 3) out.push(...inline(m[7], { ...f, i: true }, prof + 1)); else texte(m[7]); }
    i = re.lastIndex;
  }
  texte(t.slice(i));
  return out;
}
const RE_BLOC = /^\s*(```|~~~|#{1,6}\s|>|[-*+•]\s|\d{1,3}[.)]\s)/;
const estTable = (l, s) => /^\s*\|.*\|\s*$/.test(l) && s !== undefined && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(s);
function blocsMd(src) {
  const lignes = String(src || '').replace(/\r\n?/g, '\n').split('\n'), out = [];
  const cellules = s => s.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(x => x.trim());
  let i = 0, m;
  while (i < lignes.length) {
    const l = lignes[i];
    if (!l.trim()) { i++; continue; }
    if ((m = /^\s*(```|~~~)/.exec(l))) { const code = []; i++; while (i < lignes.length && !lignes[i].trim().startsWith(m[1])) code.push(lignes[i++]); i++; out.push({ type: 'code', texte: code.join('\n') }); continue; }
    if ((m = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l))) { out.push({ type: 'h', niveau: m[1].length, texte: m[2] }); i++; continue; }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push({ type: 'hr' }); i++; continue; }
    if (estTable(l, lignes[i + 1])) { const entetes = cellules(l), rangs = []; i += 2; while (i < lignes.length && /^\s*\|.*\|\s*$/.test(lignes[i])) rangs.push(cellules(lignes[i++])); out.push({ type: 'table', entetes, lignes: rangs }); continue; }
    if (/^\s*>/.test(l)) { const q = []; while (i < lignes.length && /^\s*>/.test(lignes[i])) q.push(lignes[i++].replace(/^\s*>\s?/, '')); out.push({ type: 'quote', lignes: q }); continue; }
    if ((m = /^\s*([-*+•]|\d{1,3}[.)])\s+/.exec(l))) {
      const ord = /\d/.test(m[1]), items = [];
      while (i < lignes.length) {
        const x = lignes[i], mm = ord ? /^\s*\d{1,3}[.)]\s+(.*)$/.exec(x) : /^\s*[-*+•]\s+(.*)$/.exec(x);
        if (mm) { items.push(mm[1]); i++; } else if (items.length && /^\s{2,}\S/.test(x) && !RE_BLOC.test(x)) { items[items.length - 1] += '\n' + x.trim(); i++; } else break;
      }
      out.push({ type: ord ? 'ol' : 'ul', items, debut: ord ? parseInt(m[1], 10) || 1 : 1 }); continue;
    }
    const p = [];
    while (i < lignes.length && lignes[i].trim() && !RE_BLOC.test(lignes[i]) && !estTable(lignes[i], lignes[i + 1])) p.push(lignes[i++]);
    if (!p.length) p.push(lignes[i++]);
    out.push({ type: 'p', lignes: p });
  }
  return out;
}
function markdown(src, sources) {
  const ref = h => (Array.isArray(sources) ? h.replace(/(\d+)/g, (x, n) => { const s = sources[n - 1];
    return s ? `<sup class="iaref"><a href="${esc(s.url)}" title="${esc(s.titre || hote(s.url))}">${n}</a></sup>` : ''; }) : h.replace(/[]/g, ''));
  const In = t => ref(inline(t).map(x => {
    let h = esc(x.v).replace(/\n/g, '<br>');
    if (x.code) h = `<code>${h}</code>`;
    if (x.href) h = lienOk(x.href) ? `<a href="${esc(x.href)}">${h}</a>` : h + (x.v !== x.href ? ` (${esc(x.href)})` : '');
    if (x.i) h = `<em>${h}</em>`;
    if (x.b) h = `<strong>${h}</strong>`;
    return h;
  }).join(''));
  return blocsMd(src).map(b => {
    switch (b.type) {
      case 'h': return `<h4>${In(b.texte)}</h4>`;
      case 'p': return `<p>${b.lignes.map(In).join('<br>')}</p>`;
      case 'ul': return `<ul>${b.items.map(x => `<li>${In(x)}</li>`).join('')}</ul>`;
      case 'ol': return `<ol${b.debut > 1 ? ` start="${b.debut}"` : ''}>${b.items.map(x => `<li>${In(x)}</li>`).join('')}</ol>`;
      case 'quote': return `<blockquote>${b.lignes.map(In).join('<br>')}</blockquote>`;
      case 'code': return `<pre><code>${esc(b.texte)}</code></pre>`;
      case 'hr': return '<hr>';
      case 'table': return `<div class="iatab"><table><thead><tr>${b.entetes.map(x => `<th>${In(x)}</th>`).join('')}</tr></thead><tbody>${b.lignes.map(r => `<tr>${b.entetes.map((x, k) => `<td>${In(r[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    return '';
  }).join('');
}
const texteIn = t => inline(t).map(x => (x.href && x.href !== x.v ? `${x.v} (${x.href})` : x.v)).join('');
const texteMd = src => blocsMd(src).map(b => {
  switch (b.type) {
    case 'h': return texteIn(b.texte).toUpperCase();
    case 'p': return b.lignes.map(texteIn).join('\n');
    case 'ul': return b.items.map(x => `- ${texteIn(x)}`).join('\n');
    case 'ol': return b.items.map((x, k) => `${b.debut + k}. ${texteIn(x)}`).join('\n');
    case 'quote': return b.lignes.map(x => `> ${texteIn(x)}`).join('\n');
    case 'code': return b.texte;
    case 'hr': return '---';
    case 'table': return [b.entetes, ...b.lignes].map(r => r.map(texteIn).join(' | ')).join('\n');
  }
  return '';
}).join('\n\n');
const sourcesHTML = l => (l && l.length ? `<details class="iasrc"><summary>Sources (${l.length})</summary><ol>${l.map(s => `<li><a href="${esc(s.url)}">${esc(s.titre || hote(s.url))}</a> <small class="sub">${esc(hote(s.url))}</small></li>`).join('')}</ol></details>` : '');

// ---------- Modèle d'affichage d'un historique ----------
const citations = (b, sources) => {
  const n = [];
  (Array.isArray(b.citations) ? b.citations : []).forEach(c => {
    if (!c || !/^https:\/\//i.test(c.url || '') || !lienOk(c.url)) return;
    let i = sources.findIndex(s => s.url === c.url);
    if (i < 0) { if (sources.length >= 40) return; sources.push({ url: c.url, titre: typeof c.title === 'string' ? c.title.slice(0, 200) : '' }); i = sources.length - 1; }
    if (!n.includes(i + 1)) n.push(i + 1);
  });
  return n;
};
const detailOutil = (nom, e) => {
  e = e && typeof e === 'object' ? e : {};
  const s = v => (typeof v === 'string' ? v.slice(0, 120) : '');
  switch (nom) {
    case 'chercher_comptes': return e.texte ? `« ${s(e.texte)} »` : '';
    case 'lire_compte': { const c = ligne('comptes', e.compte_id); return c ? c.nom : ''; }
    case 'lire_simulation': { const x = ligne('simulations', e.simulation_id); return x ? x.titre || 'simulation enregistrée' : ''; }
    case 'calculer_offre': return METIERS[e.metier] || '';
    case 'lire_tournee': return e.date ? frJour(e.date) : '';
    case 'creer_tournee': return e.date ? `${frJour(e.date)}, ${Array.isArray(e.arrets) ? e.arrets.length : 0} arrêt${Array.isArray(e.arrets) && e.arrets.length > 1 ? 's' : ''}` : '';
    case 'planifier_rdv': case 'creer_relance': case 'noter_echange': case 'ajouter_contact': case 'modifier_compte': { const c = ligne('comptes', e.compte_id); return c ? c.nom : ''; }
    case 'creer_document': return s(e.titre) || TYPES_DOC[e.type] || '';
    case 'fiche_entreprise': return s(e.recherche);
    case 'annonces_bodacc': case 'marches_publics': return [s(e.siren), s(e.mot_cle)].filter(Boolean).join(', ');
    case 'annuaire_mairie': return s(e.code_insee);
    case 'population_commune': return s(e.nom) || s(e.code_postal) || s(e.code_insee);
    case 'web_search': return e.query ? `« ${s(e.query)} »` : '';
    case 'web_fetch': return e.url ? hote(s(e.url)) : '';
    default: { const f = C.iaOutils && C.iaOutils.details && C.iaOutils.details[nom]; if (f) { try { return String(f(e) || '').slice(0, 160); } catch (x) { return ''; } } }
  }
  return '';
};
const docDe = b => {
  const e = b.input && typeof b.input === 'object' ? b.input : {}, ch = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const sections = (Array.isArray(e.sections) ? e.sections : []).slice(0, 30).filter(s => s && typeof s === 'object').map(s => ({ titre: ch(s.titre, 200), contenu: ch(s.contenu, 20000) }));
  if (!TYPES_DOC[e.type] || !sections.length) return null;
  const id = v => (typeof v === 'string' ? v : null);
  return { id: String(b.id), type: e.type, titre: ch(e.titre, 200) || TYPES_DOC[e.type], compte_id: id(e.compte_id), contact_id: id(e.contact_id), simulation_id: id(e.simulation_id), sections };
};
// Classeur préparé (creer_tableur) : { id, titre, feuilles: [{ nom, lignes }] } ; le contenu est recalculé à l'enregistrement.
const jsonResultat = contenu => { try { return JSON.parse(typeof contenu === 'string' ? contenu : (Array.isArray(contenu) ? contenu : []).map(x => (x && typeof x.text === 'string' ? x.text : '')).join('')); } catch (e) { return null; } };
const tableurDe = (b, contenu) => {
  const r = jsonResultat(contenu), e = b.input && typeof b.input === 'object' ? b.input : {}; if (!r || !Array.isArray(r.feuilles)) return null;
  return { id: String(b.id), titre: String(e.titre || 'Tableau').slice(0, 200), feuilles: r.feuilles.slice(0, 20).map(f => ({ nom: String((f && f.nom) || 'Feuille').slice(0, 60), lignes: Number(f && f.lignes) || 0 })) };
};
// Action faite (résultat d'un outil d'action) -> carte de la conversation : { id, nom, genre, resume, date, compte_id, avertissements }.
const actionDe = (b, contenu) => {
  let r = null;
  try { const t = typeof contenu === 'string' ? contenu : Array.isArray(contenu) ? contenu.map(x => (x && typeof x.text === 'string' ? x.text : '')).join('') : ''; r = JSON.parse(t); } catch (e) { r = null; }
  if (!r || typeof r !== 'object' || !r.fait) return null;
  const ch = (v, n) => (typeof v === 'string' ? v.slice(0, n) : null), l = v => (Array.isArray(v) ? v : []);
  return { id: String(b.id), nom: b.name, genre: ch(r.action, 20), resume: ch(r.resume, 400) || 'Action faite.', date: JOUR.test(r.date || '') ? r.date : null,
    compte_id: ch(r.compte_id, 40), avertissements: [...l(r.avertissements), ...l(r.ignores).map(x => x && `${x.nom || 'Arrêt'} non ajouté : ${x.raison || ''}`)].filter(x => typeof x === 'string').slice(0, 8).map(x => x.slice(0, 300)) };
};
function tours(msgs) {
  const res = new Map(), contenus = new Map(), out = [];
  (msgs || []).forEach(m => { if (m && m.role === 'user') blocsDe(m).forEach(b => { if (b.type === 'tool_result') { res.set(b.tool_use_id, !!b.is_error); contenus.set(b.tool_use_id, b.content); } }); });
  let ia = null, texte = null;
  (msgs || []).forEach((m, rang) => {
    if (!m || m.role === 'system') return;
    if (m.role === 'user') { const t = textesDe(m); if (t.length) { ia = null; texte = null; out.push({ role: 'me', texte: t[0], joint: t.slice(1), pj: piecesDe(m), rang }); } return; }
    if (m.role !== 'assistant') return;
    if (!ia) { ia = { role: 'ia', rang, etapes: [], parts: [], sources: [], reflexion: '', repli: false }; out.push(ia); }
    let nouveau = true;
    blocsDe(m).forEach(b => {
      if (b.type === 'text' && typeof b.text === 'string') {
        const n = citations(b, ia.sources), t = b.text.replace(/[]/g, '') + n.map(x => `${x}`).join('');
        if (!texte) { texte = { type: 'texte', texte: '' }; ia.parts.push(texte); } else if (nouveau) texte.texte += '\n\n';
        texte.texte += t; nouveau = false;
      } else if (b.type === 'thinking' && typeof b.thinking === 'string') ia.reflexion += (ia.reflexion ? '\n\n' : '') + b.thinking;
      else if (b.type === 'tool_use') {
        const etat = res.has(b.id) ? (res.get(b.id) ? 'erreur' : 'ok') : 'attente';
        ia.etapes.push({ nom: b.name, detail: detailOutil(b.name, b.input), etat });
        if (b.name === 'creer_document' && etat === 'ok') { const d = docDe(b); if (d) { ia.parts.push({ type: 'document', doc: d }); texte = null; } }
        if (b.name === 'creer_tableur' && etat === 'ok') { const d = tableurDe(b, contenus.get(b.id)); if (d) { ia.parts.push({ type: 'tableur', tableur: d }); texte = null; } }
        if (ACTIONS.has(b.name) && etat === 'ok') { const a = actionDe(b, contenus.get(b.id)); if (a) { ia.parts.push({ type: 'action', action: a }); texte = null; } }
      } else if (b.type === 'server_tool_use') ia.etapes.push({ nom: b.name || 'web_search', detail: detailOutil(b.name || 'web_search', b.input), etat: 'ok' });
      else if (/_tool_result$/.test(b.type || '') && b.type !== 'tool_result') {
        const d = ia.etapes[ia.etapes.length - 1];
        if (d) { if (Array.isArray(b.content)) d.detail += `${d.detail ? ', ' : ''}${b.content.length} résultat${b.content.length > 1 ? 's' : ''}`; else if (b.content && typeof b.content === 'object') d.etat = 'erreur'; }
      } else if (b.type === 'fallback') ia.repli = true;
    });
  });
  return out;
}

// ---------- Documents préparés (creer_document) ----------
function documents(convId) {
  const msgs = messages(convId), ok = new Map(), l = [];
  msgs.forEach(m => { if (m.role === 'user') blocsDe(m).forEach(b => { if (b.type === 'tool_result') ok.set(b.tool_use_id, !b.is_error); }); });
  msgs.forEach(m => { if (m.role === 'assistant') blocsDe(m).forEach(b => { if (b.type === 'tool_use' && b.name === 'creer_document' && ok.get(b.id)) { const d = docDe(b); if (d) l.push(d); } }); });
  return l;
}
const destinataire = d => {
  const k = d.contact, c = d.compte, l = [];
  if (k) l.push(nomContact(k));
  if (c) { l.push(c.nom); const a = [c.adresse, [c.code_postal, c.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '); if (a) l.push(a); }
  return l;
};
const corpsMail = d => { const t = d.sections.map(s => texteMd(s.contenu)).join('\n\n'); return t.length > 1800 ? t.slice(0, 1800) + '…' : t; };
function documentDe(convId, docId) {
  const d = documents(convId).find(x => x.id === docId); if (!d) return null;
  const m = modifs.get(docId), r = { ...d, ...(m || {}), modifie: !!m, libelle: TYPES_DOC[d.type] };
  const k = r.contact_id ? ligne('contacts', r.contact_id) : null, c = (r.compte_id && ligne('comptes', r.compte_id)) || (k && ligne('comptes', k.compte_id)) || null;
  r.contact = k; r.compte = c; r.avertissements = [];
  const opposition = !!((k && k.ne_pas_contacter) || (c && c.ne_pas_contacter));
  if (opposition) r.avertissements.push('Opposition à la prospection : ne pas utiliser ce document pour démarcher.');
  if (r.type === 'proposition' || r.type === 'reponse_mapa') r.avertissements.push('Montants à vérifier dans le simulateur avant envoi.');
  r.mailto = estMail(r.type) && k && !opposition && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(k.email || '')
    ? `mailto:${encodeURIComponent(k.email).replace(/%40/g, '@')}?subject=${encodeURIComponent(r.titre)}&body=${encodeURIComponent(corpsMail(r))}` : null;
  return r;
}
const modifierDocument = (docId, m) => { modifs.set(docId, { titre: propreTitre(m.titre).slice(0, 200), sections: (Array.isArray(m.sections) ? m.sections : []).map(s => ({ titre: String(s.titre || '').slice(0, 200), contenu: String(s.contenu || '').slice(0, 20000) })) }); };
function rendreDocument(d) {
  // Le courrier de résiliation part de la collectivité vers son prestataire : en-tête neutre, sans notre logo.
  const client = d.type === 'courrier_resiliation' ? 'neutre' : ['proposition', 'reponse_mapa', 'email_relance', 'email', 'courrier', 'comparatif'].includes(d.type), lettre = ['courrier_resiliation', 'courrier'].includes(d.type) || estMail(d.type);
  const jour = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const tete = C.entete ? C.entete(esc(d.libelle), esc(jour), client) : `<div class="ph"><b>${esc(d.libelle)}</b><span>${esc(jour)}</span></div>`;
  const k = d.contact, dest = destinataire(d);
  const haut = estMail(d.type) ? `<p class="pm">À : ${k && d.mailto ? esc(k.email) : 'adresse à compléter'}<br>Objet : <b>${esc(d.titre)}</b></p>`
    : dest.length ? `<p class="pm">${dest.map((x, i) => (i ? esc(x) : `<b>${esc(x)}</b>`)).join('<br>')}</p>` : '';
  return `<div class="paper iadoc">${tete}${estMail(d.type) ? '' : `<h3 class="rt">${esc(d.titre)}</h3>`}${haut}`
    + d.sections.map(s => `${s.titre ? (lettre ? `<p class="iads"><b>${esc(s.titre)}</b></p>` : `<div class="pb">${esc(s.titre)}</div>`) : ''}<div class="iamd">${markdown(s.contenu)}</div>`).join('')
    + (d.type === 'proposition' ? '<p class="rpied">Prix HT. Montants issus du chiffrage de Co\'Pro, à vérifier dans le simulateur avant envoi.</p>' : '') + '</div>';
}
const texteDocument = d => [d.titre, destinataire(d).join('\n'), ...d.sections.map(s => [s.titre, texteMd(s.contenu)].filter(Boolean).join('\n\n'))].filter(Boolean).join('\n\n');
const mdDocument = d => [`# ${d.titre}`, destinataire(d).map(x => x + '  ').join('\n'), ...d.sections.map(s => `${s.titre ? `## ${s.titre}\n\n` : ''}${s.contenu}`)].filter(Boolean).join('\n\n') + '\n';

// Word minimal : paquet zip non compressé (CRC32), styles simples, listes et tableaux en clair.
const TABLE_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(fichiers) {
  const enc = new TextEncoder(), d = new Date(), heure = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), jour = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const locaux = [], centraux = []; let off = 0;
  for (const [nom, data] of fichiers) {
    const n = enc.encode(nom), crc = crc32(data), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(10, heure, true); h.setUint16(12, jour, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, heure, true); c.setUint16(14, jour, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    locaux.push(new Uint8Array(h.buffer), n, data); centraux.push(new Uint8Array(c.buffer), n);
    off += 30 + n.length + data.length;
  }
  const taille = centraux.reduce((s, x) => s + x.length, 0), fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true); fin.setUint32(12, taille, true); fin.setUint32(16, off, true);
  const parts = [...locaux, ...centraux, new Uint8Array(fin.buffer)], out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
  let p = 0; for (const x of parts) { out.set(x, p); p += x.length; }
  return out;
}
const xml = s => String(s ?? '').replace(/[^\x09\x0A\x0D\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', RELS = 'http://schemas.openxmlformats.org/package/2006/relationships', OFF = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const runsW = (t, f = {}) => inline(t).map(x => {
  const rpr = (x.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>' : '') + (x.b || f.b ? '<w:b/>' : '') + (x.i || f.i ? '<w:i/>' : '') + (x.href ? '<w:color w:val="2453D4"/><w:u w:val="single"/>' : '');
  const v = x.href && x.href !== x.v ? `${x.v} (${x.href})` : x.v;
  return String(v).split('\n').map((s, k) => `${k ? '<w:r><w:br/></w:r>' : ''}<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(s)}</w:t></w:r>`).join('');
}).join('');
const pW = (runs, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${runs}</w:p>`;
const blocsW = src => blocsMd(src).map(b => {
  switch (b.type) {
    case 'h': return pW(runsW(b.texte), '<w:pStyle w:val="Heading2"/>');
    case 'p': return pW(runsW(b.lignes.join('\n')));
    case 'ul': case 'ol': return b.items.map((x, k) => pW(runsW(`${b.type === 'ul' ? '•' : `${b.debut + k}.`} ${x}`), '<w:ind w:left="567" w:hanging="283"/>')).join('');
    case 'quote': return pW(runsW(b.lignes.join('\n'), { i: true }), '<w:ind w:left="567"/>');
    case 'code': return pW(`<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/></w:rPr>${b.texte.split('\n').map((s, k) => `${k ? '<w:br/>' : ''}<w:t xml:space="preserve">${xml(s)}</w:t>`).join('')}</w:r>`);
    case 'hr': return pW('', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="C9D0DA"/></w:pBdr>');
    case 'table': {
      const n = Math.max(1, b.entetes.length), w = Math.floor(9638 / n), cell = (t, f) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${pW(runsW(t, f))}</w:tc>`;
      return `<w:tbl><w:tblPr><w:tblStyle w:val="Grille"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>${b.entetes.map(() => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`
        + `<w:tr>${b.entetes.map(x => cell(x, { b: true })).join('')}</w:tr>${b.lignes.map(r => `<w:tr>${b.entetes.map((x, k) => cell(r[k] || '')).join('')}</w:tr>`).join('')}</w:tbl>${pW('')}`;
    }
  }
  return '';
}).join('');
function docx(d) {
  const enc = new TextEncoder(), jour = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const corps = [pW(runsW(`${d.libelle || TYPES_DOC[d.type] || 'Document'} · ${jour}`), '<w:pStyle w:val="Subtitle"/>'), pW(runsW(d.titre), '<w:pStyle w:val="Title"/>'),
    ...destinataire(d).map((x, i) => pW(runsW(x, { b: i === 0 }))),
    ...d.sections.map(s => (s.titre ? pW(runsW(s.titre), '<w:pStyle w:val="Heading1"/>') : '') + blocsW(s.contenu))].join('');
  const style = (id, nom, ppr, rpr) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nom}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}<w:rPr>${rpr}</w:rPr></w:style>`;
  const bord = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(x => `<w:${x} w:val="single" w:sz="4" w:space="0" w:color="C9D0DA"/>`).join('');
  const f = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${RELS}"><Relationship Id="rId1" Type="${OFF}/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${RELS}"><Relationship Id="rId1" Type="${OFF}/styles" Target="styles.xml"/></Relationships>`],
    ['word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
      + style('Title', 'Title', '<w:spacing w:after="240"/>', '<w:b/><w:sz w:val="36"/><w:szCs w:val="36"/>')
      + style('Subtitle', 'Subtitle', '', '<w:color w:val="5B6366"/>')
      + style('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/>', '<w:b/><w:color w:val="2453D4"/><w:sz w:val="28"/><w:szCs w:val="28"/>')
      + style('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/>', '<w:b/><w:sz w:val="24"/><w:szCs w:val="24"/>')
      + `<w:style w:type="table" w:styleId="Grille"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${bord}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`],
    ['word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body>${corps}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`]
  ];
  return zip(f.map(([n, t]) => [n, enc.encode(t)]));
}
const nomFichier = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 _-]+/g, ' ').trim().replace(/\s+/g, '-').slice(0, 60) || 'document';
async function exporter(d, format) {
  const nom = nomFichier(d.titre);
  if (format === 'md') return window.Natif.enregistrerFichier(`${nom}.md`, new TextEncoder().encode(mdDocument(d)), [{ nom: 'Markdown', extensions: ['md'] }]);
  if (format === 'docx') return window.Natif.enregistrerFichier(`${nom}.docx`, docx(d), [{ nom: 'Document Word', extensions: ['docx'] }]);
  throw new ErreurIA('format', 'Format inconnu.');
}
// Classeur préparé par l'assistant : refait à partir de la demande (données du moment), puis enregistré sur l'ordinateur.
const appelDe = (convId, appel) => { for (const m of messages(convId)) if (m.role === 'assistant') { const b = blocsDe(m).find(x => x.type === 'tool_use' && x.id === appel); if (b) return b; } return null; };
async function classeur(convId, appel) {
  const b = appelDe(convId, appel); if (!b || b.name !== 'creer_tableur') throw new ErreurIA('introuvable', 'Tableau introuvable.');
  return { titre: String(b.input.titre || 'Tableau'), feuilles: await C.iaOutils.feuilles(b.input, convId) };
}
async function exporterTableur(convId, appel) {
  const c = await classeur(convId, appel);
  return window.Natif.enregistrerFichier(`${nomFichier(c.titre)}.xlsx`, window.Xlsx.ecrire(c.feuilles.map(f => [f.nom, [f.colonnes, ...f.lignes]]), { tableau: true }), [{ nom: 'Classeur Excel', extensions: ['xlsx'] }]);
}

C.ia = {
  actif: () => !!utilisateur(),
  analyser, enCours: id => analyses.has(String(id)), rendreAnalyse,
  conversations, creer, renommer, supprimer, charger, messages, envoyer, reprendre, peutReprendre: id => peutReprendre(id),
  joindre, ouvrirFichier, oublierPieces, nbPieces, PJ_PAR_CONV, classeur, exporterTableur,
  tours, markdown, sources: sourcesHTML, annulerAction, etatAction,
  documents, document: documentDe, modifierDocument, rendreDocument, texteDocument, exporter,
  consommation: () => (conso ? { ...conso } : null),
  // Outils ajoutés par ia-outils.js : table des outils et fonctions communes.
  _interne: { OUTILS, erreur: m => new ErreurIA('outil', m), L, ligne, duCompte, temps, coupe, nb, r2, sansVide, normNom, nomContact, frDate, frJour, frDateHeure, idAction, noterAction, situerCompte, extraitPiece, pieceNommee, nbPieces, utilisateur, MOTS_VIDES, PUBLICS, METIERS, JOUR, DATE_HEURE, HEURE, PJ_MAX, PJ_PAR_CONV },
  // Pour les tests (tests-assistant.js) : faux serveur, base locale, outils, rendu Word.
  _tests: { transport(f) { transport = f || transportServeur; }, geo(f) { geoTest = f || null; }, base(b) { baseTest = b || null; oublier(); }, outil: executerOutil, docx, blocsMd, mdDocument }
};
}
