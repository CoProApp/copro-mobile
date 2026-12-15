// Client Supabase minimal écrit sur fetch : Auth, REST (PostgREST), Functions (flux SSE), Storage.
// En-têtes : toujours « apikey: <clé publique> » ; « Authorization: Bearer <jeton> » seulement
// quand une session existe (une clé « publishable » n'est pas un jeton et ne part jamais en Bearer).
// Erreurs : objets { statut, code, message } avec un message en français.
{
const O = window.Outils;
let url = null, cle = null, session = null, enCours = null;
const ecouteurs = new Set();

// ---------- Erreurs ----------
const MESSAGES = {
  reseau: 'Pas de connexion au serveur. Vérifie le réseau.',
  non_configure: "Co'Pro n'est pas relié à la base de l'équipe.",
  session: 'Session expirée : reconnecte-toi.',
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  email_not_confirmed: 'Adresse pas encore confirmée : entre le code reçu par e-mail.',
  user_already_exists: 'Un compte existe déjà avec cette adresse.',
  email_exists: 'Un compte existe déjà avec cette adresse.',
  weak_password: 'Mot de passe trop faible : 12 caractères au moins, avec des lettres et des chiffres.',
  over_email_send_rate_limit: "Trop d'e-mails envoyés, réessaie dans une heure ou demande à l'administrateur",
  over_request_rate_limit: 'Trop de tentatives, réessaie dans quelques minutes.',
  over_sms_send_rate_limit: 'Trop de tentatives, réessaie dans quelques minutes.',
  otp_expired: 'Code expiré ou incorrect : vérifie-le ou demande un nouveau code.',
  signup_disabled: "Les inscriptions sont fermées : demande un accès à l'administrateur.",
  email_address_invalid: 'Adresse e-mail invalide.',
  email_address_not_authorized: "Cette adresse ne peut pas recevoir d'e-mail du serveur : préviens l'administrateur.",
  validation_failed: 'Informations incomplètes ou invalides.',
  same_password: "Choisis un mot de passe différent de l'ancien.",
  reauthentication_needed: 'Reconnecte-toi avant de changer ton mot de passe.',
  mfa_verification_failed: 'Code incorrect : entre le code affiché maintenant dans ton application.',
  mfa_verification_rejected: 'Code refusé : réessaie avec un nouveau code.',
  mfa_challenge_expired: 'Code expiré : réessaie avec le code affiché maintenant.',
  mfa_factor_name_conflict: 'Une double authentification est déjà en cours de création : réessaie.',
  mfa_totp_enroll_not_enabled: "La double authentification n'est pas activée sur le serveur : préviens l'administrateur.",
  mfa_totp_verify_not_enabled: "La double authentification n'est pas activée sur le serveur : préviens l'administrateur.",
  too_many_enrolled_mfa_factors: "Trop de facteurs enregistrés : demande à l'administrateur d'en retirer.",
  user_banned: 'Accès suspendu.',
  user_not_found: 'Utilisateur introuvable.',
  session_not_found: 'Session expirée : reconnecte-toi.',
  refresh_token_not_found: 'Session expirée : reconnecte-toi.',
  refresh_token_already_used: 'Session expirée : reconnecte-toi.',
  bad_jwt: 'Session expirée : reconnecte-toi.',
  no_authorization: 'Session expirée : reconnecte-toi.',
  '42501': 'Action refusée : tes droits ne le permettent pas.',
  '23505': 'Cette donnée existe déjà.',
  '23503': 'Élément lié introuvable.',
  '23514': 'Valeur refusée par la base (format ou valeur hors limites).',
  '23502': 'Une information obligatoire manque.',
  '22P02': 'Format de donnée invalide.',
  '22007': 'Date invalide.',
  '22008': 'Date invalide.',
  PGRST116: 'Ligne introuvable.',
  PGRST204: "Colonne inconnue du serveur : mets l'appli à jour.",
  PGRST301: 'Session expirée : reconnecte-toi.',
  PGRST302: 'Session expirée : reconnecte-toi.',
  PGRST303: 'Session expirée : reconnecte-toi.'
};
class ErreurSupa extends Error {
  constructor(statut, code, message, detail) { super(message); this.statut = statut; this.code = code; this.detail = detail || ''; }
}
const erreurDe = async r => {
  let d = {}; try { const t = await r.text(); d = t ? JSON.parse(t) : {}; } catch (e) { d = {}; }
  // GoTrue : error_code / msg ; ancien GoTrue : error / error_description ; PostgREST : code / message.
  let code = d.error_code || (typeof d.code === 'string' ? d.code : '') || d.error || '';
  const brut = d.msg || d.message || d.error_description || '';
  if (code === 'invalid_grant' && /invalid login credentials/i.test(brut)) code = 'invalid_credentials';
  if (code === 'invalid_grant' && /email not confirmed/i.test(brut)) code = 'email_not_confirmed';
  if (!code && r.status === 429) code = 'over_request_rate_limit';
  let message = MESSAGES[code];
  if (!message) message = r.status === 401 ? MESSAGES.session : r.status === 403 ? MESSAGES['42501'] : r.status === 404 ? 'Introuvable sur le serveur.'
    : r.status === 409 ? MESSAGES['23505'] : r.status === 429 ? MESSAGES.over_request_rate_limit : r.status >= 500 ? 'Le serveur ne répond pas correctement, réessaie plus tard.' : `Requête refusée par le serveur (${r.status}).`;
  return new ErreurSupa(r.status, code || String(r.status), message, brut);
};

// ---------- Session ----------
const sessionDe = d => {
  if (!d || !d.access_token) return null;
  const exp = Number(d.expires_at) || Math.floor(Date.now() / 1000) + (Number(d.expires_in) || 3600);
  const u = d.user || {};
  return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: exp, user: { id: u.id, email: u.email } };
};
const definirSession = (s, raison) => { session = s; ecouteurs.forEach(f => { try { f(session, raison); } catch (e) { console.error(e); } }); };
const expireBientot = () => !!(session && session.expires_at && Date.now() / 1000 > session.expires_at - 60);
// Contenu du jeton (sans vérification : le serveur vérifie, ici on lit seulement « aal »).
const contenuJeton = () => {
  if (!session) return {};
  try { const p = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(decodeURIComponent(escape(atob(p + '==='.slice((p.length + 3) % 4))))); } catch (e) { return {}; }
};

// ---------- Requête ----------
// Durée maximale d'un appel, lecture de la réponse comprise. Sans elle, une requête suspendue par la mise en veille
// du poste ne répond jamais, et tout ce qui l'attend (la synchronisation en premier) reste bloqué jusqu'au redémarrage.
const DELAIS = { defaut: 60e3, fonction: 200e3, fichier: 300e3, silence: 120e3 };
const delaiDe = chemin => (chemin.startsWith('/functions/') ? DELAIS.fonction : chemin.startsWith('/storage/v1/object/') ? DELAIS.fichier : DELAIS.defaut);
// Attend une promesse au plus « ms » ; au-delà, coupe la requête (surDelai) et rend une erreur de réseau.
const auPlus = (promesse, ms, surDelai) => {
  let minuterie;
  const echeance = new Promise((_, ko) => { minuterie = setTimeout(() => { try { surDelai(); } catch (e) { /* déjà coupée */ } ko(new ErreurSupa(0, 'delai', MESSAGES.reseau)); }, ms); });
  return Promise.race([promesse, echeance]).finally(() => clearTimeout(minuterie));
};
const REFAIRE = {};
const requete = async (chemin, opts = {}) => {
  const { methode = 'GET', corps, entetes = {}, auth = true, brut = false, nouvelEssai = true, signal, delai = delaiDe(chemin) } = opts;
  if (!url) throw new ErreurSupa(0, 'non_configure', MESSAGES.non_configure);
  if (auth && session && expireBientot()) { try { await rafraichir(); } catch (e) { if (!session) throw e; } }
  const h = { apikey: cle, ...entetes };
  if (auth && session) h.Authorization = 'Bearer ' + session.access_token;
  let body = corps;
  if (corps !== undefined && corps !== null && !(corps instanceof Uint8Array) && !(corps instanceof ArrayBuffer) && !(corps instanceof Blob) && typeof corps !== 'string') {
    body = JSON.stringify(corps); if (!h['Content-Type']) h['Content-Type'] = 'application/json';
  }
  const arret = new AbortController();
  if (signal) { if (signal.aborted) arret.abort(); else signal.addEventListener('abort', () => arret.abort(), { once: true }); }
  const rep = await auPlus((async () => {
    try {
      const r = await fetch(url + chemin, { method: methode, headers: h, body, signal: arret.signal });
      if (r.status === 401 && auth && session && nouvelEssai) return REFAIRE;
      if (!r.ok) throw await erreurDe(r);
      return brut ? r : await r.text();
    } catch (e) { if (e instanceof ErreurSupa || (e && e.name === 'AbortError')) throw e; throw new ErreurSupa(0, 'reseau', MESSAGES.reseau); }
  })(), delai, () => arret.abort());
  if (rep === REFAIRE) {
    await rafraichir();
    return requete(chemin, { ...opts, nouvelEssai: false });
  }
  if (brut) return rep;
  if (!rep) return null;
  try { return JSON.parse(rep); } catch (e) { return rep; }
};

// Un seul rafraîchissement à la fois. Jeton refusé : la session est fermée.
const rafraichir = () => {
  if (!session || !session.refresh_token) return Promise.reject(new ErreurSupa(401, 'session_absente', MESSAGES.session));
  if (!enCours) enCours = (async () => {
    try {
      const d = await requete('/auth/v1/token?grant_type=refresh_token', { methode: 'POST', corps: { refresh_token: session.refresh_token }, auth: false });
      definirSession(sessionDe(d), 'rafraichie');
      return session;
    } catch (e) {
      if (e.statut >= 400 && e.statut < 500) definirSession(null, 'expiree');
      throw e;
    } finally { enCours = null; }
  })();
  return enCours;
};

const auth = (chemin, corps) => requete('/auth/v1/' + chemin, { methode: 'POST', corps, auth: false });
const filtreCle = (colonne, valeur) => `${colonne}=eq.${encodeURIComponent(valeur)}`;
const cheminStockage = chemin => String(chemin).split('/').map(encodeURIComponent).join('/');

const Supa = {
  ErreurSupa, DELAIS,
  configurer(c) { url = String(c.url || '').replace(/\/+$/, ''); cle = c.cleAnon; },
  get configure() { return !!url; },
  get session() { return session; },
  // Session relue du coffre-fort au démarrage (« Rester connecté »).
  restaurer(s) { definirSession(s && s.access_token ? s : null, 'restauree'); },
  surSession(fn) { ecouteurs.add(fn); return () => ecouteurs.delete(fn); },
  niveau() { return contenuJeton().aal === 'aal2' ? 'aal2' : 'aal1'; },

  // Inscription : sans confirmation d'e-mail la réponse est une session, sinon un utilisateur seul.
  async inscrire(email, motDePasse, nomComplet) {
    const d = await auth('signup', { email, password: motDePasse, data: { nom_complet: nomComplet } });
    const s = sessionDe(d);
    if (s) definirSession(s, 'connexion');
    return { session: s, utilisateur: s ? s.user : (d && (d.user || d)) || null, aConfirmer: !s };
  },
  async connecter(email, motDePasse) {
    const s = sessionDe(await auth('token?grant_type=password', { email, password: motDePasse }));
    definirSession(s, 'connexion'); return s;
  },
  // Code à 6 chiffres reçu par e-mail : type « signup » (confirmation) ou « recovery » (mot de passe oublié).
  async verifierCode(email, code, type = 'signup') {
    const s = sessionDe(await auth('verify', { type, email, token: String(code).replace(/\s+/g, '') }));
    if (!s) throw new ErreurSupa(400, 'otp_expired', MESSAGES.otp_expired);
    definirSession(s, 'connexion'); return s;
  },
  // Jeton de connexion à usage unique remis par la fonction « jumelage » (ouverture sur le téléphone).
  async verifierJeton(tokenHash, type = 'magiclink') {
    const s = sessionDe(await auth('verify', { type, token_hash: tokenHash }));
    if (!s) throw new ErreurSupa(400, 'otp_expired', MESSAGES.otp_expired);
    definirSession(s, 'connexion'); return s;
  },
  async renvoyerCode(email) { await auth('resend', { type: 'signup', email }); },
  async motDePasseOublie(email) { await auth('recover', { email }); },
  async changerMotDePasse(nouveau) { return requete('/auth/v1/user', { methode: 'PUT', corps: { password: nouveau } }); },
  rafraichir,
  // Jeton de session valide au moins une minute (rafraîchi si besoin), pour un appel hors de ce module.
  async jetonFrais() {
    if (!session) throw new ErreurSupa(401, 'session_absente', MESSAGES.session);
    if (expireBientot()) await rafraichir();
    return session.access_token;
  },
  async deconnecter() {
    if (session) { try { await requete('/auth/v1/logout?scope=local', { methode: 'POST', nouvelEssai: false }); } catch (e) { /* hors connexion : la session locale est effacée quand même */ } }
    definirSession(null, 'deconnexion');
  },
  utilisateur() { return requete('/auth/v1/user'); },

  mfa: {
    async facteurs() { const u = await requete('/auth/v1/user'); return ((u && u.factors) || []).filter(f => f.factor_type === 'totp'); },
    // Enrôlement TOTP : les essais non terminés sont retirés d'abord (nom en double sinon).
    async enroler() {
      for (const f of await Supa.mfa.facteurs()) if (f.status !== 'verified') { try { await requete('/auth/v1/factors/' + f.id, { methode: 'DELETE' }); } catch (e) { /* on tente quand même */ } }
      const suffixe = Math.random().toString(36).slice(2, 6);
      const d = await requete('/auth/v1/factors', { methode: 'POST', corps: { factor_type: 'totp', issuer: "Co'Pro", friendly_name: `Co'Pro ${new Date().toISOString().slice(0, 19)} ${suffixe}` } });
      return { id: d.id, totp: { uri: d.totp && d.totp.uri, secret: d.totp && d.totp.secret } };
    },
    async valider(facteurId, code) {
      const ch = await requete(`/auth/v1/factors/${encodeURIComponent(facteurId)}/challenge`, { methode: 'POST', corps: {} });
      const s = sessionDe(await requete(`/auth/v1/factors/${encodeURIComponent(facteurId)}/verify`, { methode: 'POST', corps: { challenge_id: ch.id, code: String(code).replace(/\s+/g, '') } }));
      if (!s) throw new ErreurSupa(400, 'mfa_verification_failed', MESSAGES.mfa_verification_failed);
      definirSession(s, 'mfa'); return s;
    }
  },

  // ---------- REST ----------
  lire(table, req = '') { return requete(`/rest/v1/${table}${req ? '?' + req : ''}`); },
  async inserer(table, ligne) {
    const d = await requete(`/rest/v1/${table}`, { methode: 'POST', corps: ligne, entetes: { Prefer: 'return=representation' } });
    return Array.isArray(d) ? d[0] || null : d;
  },
  // Plusieurs lignes en une requête (une seule instruction : tout passe ou rien). Les colonnes absentes
  // d'une ligne prennent leur valeur par défaut (columns + missing=default), jamais null.
  async insererLot(table, lignes) {
    const cols = [...new Set(lignes.flatMap(l => Object.keys(l)))];
    if (!cols.every(c => /^[a-z_][a-z0-9_]*$/.test(c))) throw new ErreurSupa(400, 'colonne', 'Nom de colonne invalide');
    const d = await requete(`/rest/v1/${table}?columns=${cols.join(',')}`, { methode: 'POST', corps: lignes, entetes: { Prefer: 'return=representation,missing=default' } });
    return Array.isArray(d) ? d : [];
  },
  // Renvoie la ligne modifiée, ou null si aucune ligne ne correspond (absente ou invisible pour les règles RLS).
  async modifier(table, id, champs, colonneCle = 'id') {
    const d = await requete(`/rest/v1/${table}?${filtreCle(colonneCle, id)}`, { methode: 'PATCH', corps: champs, entetes: { Prefer: 'return=representation' } });
    return Array.isArray(d) ? d[0] || null : d;
  },
  rpc(nom, args = {}) { return requete(`/rest/v1/rpc/${nom}`, { methode: 'POST', corps: args }); },

  // ---------- Functions : réponse JSON simple. auth : false pour un appel sans session (téléphone pas encore jumelé). ----------
  appeler(nom, corps, { auth: avecSession = true } = {}) { return requete(`/functions/v1/${nom}`, { methode: 'POST', corps, auth: avecSession }); },

  // ---------- Functions : flux SSE (« event: x », « data: {...} », lignes « : » ignorées) ----------
  async fonction(nom, corps, surEvenement, { signal } = {}) {
    const r = await requete(`/functions/v1/${nom}`, { methode: 'POST', corps, entetes: { Accept: 'text/event-stream' }, brut: true, signal });
    const type = r.headers.get('content-type') || '';
    if (!type.includes('text/event-stream')) { const t = await r.text(); let d = t; try { d = JSON.parse(t); } catch (e) { /* texte */ } if (surEvenement) surEvenement('message', d); return; }
    const lecteur = r.body.getReader(), dec = new TextDecoder();
    let tampon = '';
    const bloc = b => {
      let ev = 'message'; const data = [];
      for (const l of b.split(/\r?\n/)) { if (!l || l[0] === ':') continue; const i = l.indexOf(':'), k = i < 0 ? l : l.slice(0, i), v = i < 0 ? '' : l.slice(i + 1).replace(/^ /, ''); if (k === 'event') ev = v; else if (k === 'data') data.push(v); }
      if (!data.length) return;
      let d = data.join('\n'); try { d = JSON.parse(d); } catch (e) { /* texte brut */ }
      if (surEvenement) surEvenement(ev, d);
    };
    for (;;) {
      const { value, done } = await auPlus(lecteur.read(), DELAIS.silence, () => lecteur.cancel().catch(() => {})); // le serveur écrit au moins toutes les 15 s
      if (done) break;
      tampon += dec.decode(value, { stream: true });
      let k; while ((k = tampon.search(/\r?\n\r?\n/)) >= 0) { const m = tampon.match(/\r?\n\r?\n/); bloc(tampon.slice(0, k)); tampon = tampon.slice(k + m[0].length); }
    }
    tampon += dec.decode(); if (tampon.trim()) bloc(tampon);
  },

  // ---------- Storage : seau privé « documents » (chemin <compte_id>/<fichier>) ; « catalogue » pour les photos des produits ----------
  deposer(chemin, octets, typeMime, seau = 'documents') {
    return requete(`/storage/v1/object/${seau}/` + cheminStockage(chemin), { methode: 'POST', corps: octets, entetes: { 'Content-Type': typeMime || 'application/octet-stream', 'x-upsert': 'false' } });
  },
  // Suppression groupée : les règles du stockage ne laissent passer que ce que l'utilisateur peut supprimer.
  supprimerFichiers(chemins) {
    return requete('/storage/v1/object/documents', { methode: 'DELETE', corps: { prefixes: chemins } });
  },
  async lienSigne(chemin, secondes = 300, seau = 'documents') {
    const d = await requete(`/storage/v1/object/sign/${seau}/` + cheminStockage(chemin), { methode: 'POST', corps: { expiresIn: secondes } });
    const s = d && (d.signedURL || d.signedUrl);
    return s ? url + '/storage/v1' + (s[0] === '/' ? s : '/' + s) : null;
  }
};
window.Supa = Supa;
}
