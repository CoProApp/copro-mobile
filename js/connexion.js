// Connexion, inscription (code à 6 chiffres), mot de passe oublié, attente de validation,
// accès suspendu, double authentification des administrateurs, et choix du mode de démonstration.
// La session « Rester connecté » n'est gardée que dans le coffre-fort du système (clé « session »).
{
const C = window.Copro, S = C.S, esc = C.esc;
const Supa = () => window.Supa, St = () => window.Store, Natif = window.Natif;
let ecran = 'chargement', donnees = {}, garder = false, enCours = false;

// Le panneau bleu : courbes de niveau d'une carte de terrain et une route jalonnée de repères (repris de la maquette).
const courbes = () => { let s = 7, o = ''; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  [[640, 300, 15], [250, 560, 9]].forEach(([cx, cy, n]) => { const ph = rnd() * 6, ph2 = rnd() * 6;
    for (let k = 1; k <= n; k++) { const r = 26 * k; let d = ''; for (let a = 0; a <= 64; a++) { const t = a / 64 * Math.PI * 2, rr = r * (1 + .13 * Math.sin(3 * t + ph + k * .15) + .07 * Math.sin(5 * t + ph2)); d += (a ? 'L' : 'M') + (cx + rr * Math.cos(t)).toFixed(1) + ' ' + (cy + rr * .78 * Math.sin(t)).toFixed(1); }
      o += `<path d="${d}Z" fill="none" stroke="#fff" stroke-opacity="${k % 5 ? .14 : .28}" stroke-width="${k % 5 ? 1 : 1.6}"/>`; } });
  const pinS = (x, y, k) => `<g transform="translate(${x} ${y})"><path d="M0 0c-9-11-14-17-14-24a14 14 0 0 1 28 0c0 7-5 13-14 24z" fill="${k ? '#fff' : 'var(--pin)'}"/><circle cy="-24" r="5.5" fill="${k ? 'var(--side)' : '#fff'}"/></g>`;
  return `<svg viewBox="0 0 900 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><radialGradient id="fondu" cx=".62" cy=".42" r=".62"><stop offset=".55" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient><mask id="mq"><rect width="900" height="900" fill="url(#fondu)"/></mask></defs><g mask="url(#mq)">${o}</g>
    <path d="M640 905 C 600 790, 500 700, 470 560 S 640 380, 760 250" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="1 12" stroke-linecap="round" opacity=".9"/>
    ${pinS(470, 560, 1)}${pinS(612, 420, 1)}${pinS(760, 250, 0)}</svg>`; };

// ---------- Écrans ----------
const champCode = (id = 'code') => `<label class="f">Code à 6 chiffres<input id="${id}" class="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>`;
const erreur = () => donnees.message ? `<p class="err" role="alert">${esc(donnees.message)}</p>` : '';
const info = () => donnees.info ? `<p class="ok" role="status">${esc(donnees.info)}</p>` : '';
const ECRANS = {
  chargement: () => `<h1>Co'Pro</h1><p class="sub" role="status">Ouverture en cours…</p>`,
  // Sans adresse de serveur (appli non configurée, ou page ouverte dans un navigateur) : démonstration seulement.
  accueil: () => `<h1>Bienvenue</h1><p class="sub">Cette copie de Co'Pro n'est pas reliée à la base de ton équipe. Tu peux la découvrir avec des données fictives : rien de ce que tu fais ne quitte ce poste.</p>
    <div class="choix"><button class="btn pri" id="demo">${C.icon('fleche')}<span>Découvrir avec des données fictives<small>Mairies, contacts et tournées inventés, remis à zéro chaque jour</small></span></button></div>${erreur()}`,
  connexion: () => `<h1>Connexion</h1>${info()}
    <form id="f-connexion" class="grid" novalidate><label class="f">E-mail professionnel<input id="cmail" type="email" autocomplete="username" required value="${esc(donnees.email || '')}"></label>
    <label class="f">Mot de passe<input id="cpass" type="password" autocomplete="current-password" required></label>
    <label class="check"><input id="garder" type="checkbox"${garder ? ' checked' : ''}> Rester connecté sur cet appareil</label>
    ${erreur()}<button class="btn pri" type="submit">Se connecter</button></form>
    <div class="liens"><a href="#" id="versoubli">Mot de passe oublié ?</a>${Natif.estMobile ? `<a href="#" id="verstelephone">Avec le code de l'ordinateur</a>` : '<a href="#" id="versinscription">Demander un accès</a>'}</div>`,
  inscription: () => `<h1>Demander un accès</h1><p class="sub">L'administrateur valide ton compte : tu n'as accès à aucune donnée avant.</p>
    <form id="f-inscription" class="grid" novalidate><label class="f">Prénom et nom<input id="inom" type="text" autocomplete="name" required value="${esc(donnees.nom || '')}"></label>
    <label class="f">E-mail professionnel<input id="imail" type="email" autocomplete="email" required value="${esc(donnees.email || '')}"></label>
    <label class="f">Mot de passe (12 caractères minimum)<input id="ipass" type="password" autocomplete="new-password" minlength="12" required></label>
    ${erreur()}<button class="btn pri" type="submit">Envoyer la demande</button></form>
    <div class="liens"><a href="#" id="versconnexion">J'ai déjà un compte</a></div>`,
  code: () => `<h1>${donnees.type === 'recovery' ? 'Mot de passe oublié' : 'Confirme ton adresse'}</h1>
    <p class="sub">Entre le code à 6 chiffres reçu par e-mail à <b>${esc(donnees.email || '')}</b>.</p>${info()}
    <form id="f-code" class="grid" novalidate>${champCode()}${erreur()}<button class="btn pri" type="submit">Valider</button></form>
    <div class="liens"><a href="#" id="renvoyer">Renvoyer le code</a><a href="#" id="versconnexion">Retour à la connexion</a></div>`,
  oubli: () => `<h1>Mot de passe oublié</h1><p class="sub">Tu reçois un code à 6 chiffres par e-mail pour choisir un nouveau mot de passe.</p>
    <form id="f-oubli" class="grid" novalidate><label class="f">E-mail professionnel<input id="omail" type="email" autocomplete="username" required value="${esc(donnees.email || '')}"></label>
    ${erreur()}<button class="btn pri" type="submit">Recevoir un code</button></form>
    <div class="liens"><a href="#" id="versconnexion">Retour à la connexion</a></div>`,
  nouveau: () => `<h1>Nouveau mot de passe</h1><p class="sub">12 caractères au moins. Tu restes connecté ensuite.</p>
    <form id="f-nouveau" class="grid" novalidate><label class="f">Nouveau mot de passe<input id="npass" type="password" autocomplete="new-password" minlength="12" required></label>
    <label class="f">Encore une fois<input id="npass2" type="password" autocomplete="new-password" minlength="12" required></label>
    ${erreur()}<button class="btn pri" type="submit">Enregistrer</button></form>`,
  attente: () => `<h1>Demande envoyée</h1><p class="sub">L'administrateur doit valider ton compte. Tu n'as accès à aucune donnée avant.</p>${info()}${erreur()}
    <div class="choix"><button class="btn pri" id="reverifier">${C.icon('refresh')}Vérifier à nouveau</button><button class="btn" id="quitter">Se déconnecter</button></div>`,
  suspendu: () => `<h1>Accès suspendu</h1><p class="sub">L'administrateur a suspendu ton accès. Les données de Co'Pro ont été effacées de ce poste. Rapproche-toi de lui pour le rétablir.</p>
    <div class="choix"><button class="btn" id="versconnexion">Retour à la connexion</button></div>`,
  horsligne: () => `<h1>Serveur injoignable</h1><p class="sub">Pour une première connexion sur ce poste, Co'Pro a besoin du réseau. Ensuite, il fonctionne aussi hors connexion.</p>${erreur()}
    <div class="choix"><button class="btn pri" id="reessayer">${C.icon('refresh')}Réessayer</button><button class="btn" id="quitter">Se déconnecter</button></div>`,
  erreur: () => `<h1>Co'Pro n'a pas pu démarrer</h1>${erreur()}<div class="choix"><button class="btn pri" id="recharger">${C.icon('refresh')}Recommencer</button></div>`,
  // Version téléphone, sans session : le compte s'ouvre avec le code affiché par l'ordinateur.
  telephone: () => `<h1>Co'Pro sur ton téléphone</h1>
    <ol class="etapes-tel"><li>Sur ton ordinateur, ouvre Co'Pro, touche ton avatar en haut à droite puis <b>Ouvrir sur mon téléphone</b>.</li><li>Scanne le QR code avec l'appareil photo, ou tape ici le code affiché.</li></ol>
    <form id="f-jumelage" class="grid" novalidate><label class="f">Code affiché sur l'ordinateur<input id="jcode" class="code" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="9" placeholder="XXXX-XXXX" required value="${esc(donnees.code ? formatCode(donnees.code) : '')}"></label>
    ${erreur()}<button class="btn pri" type="submit">Ouvrir mon compte</button></form>
    <div class="liens"><a href="#" id="versconnexion">Avec mon mot de passe</a><a href="#" id="demo">Voir la démonstration</a></div>`,
  // iPhone, page ouverte dans Safari par le QR code : on propose d'abord l'icône sur l'écran d'accueil
  // (stockage à part, gardé par le système, et marche hors connexion), le code sert alors dans l'icône.
  installer: () => `<h1>Installer Co'Pro</h1><p class="sub">Pour l'avoir comme une appli sur ton iPhone, qui marche aussi sans réseau :</p>
    <ol class="etapes-tel"><li>Touche <b>Partager</b> en bas de Safari, puis <b>Sur l'écran d'accueil</b>.</li><li>Ouvre l'icône <b>Co'Pro</b> et tape ce code :<span class="code-j">${esc(formatCode(donnees.code))}</span></li></ol>
    <p class="sub">Le code sert une seule fois et reste valable 10 minutes.</p>
    <div class="choix"><button class="btn" id="jsafari">Continuer dans Safari</button></div>`
};
const pied = () => Supa().configure ? 'Connexion sécurisée à la base de ton équipe' : 'Démonstration : données fictives';
function afficher(nom, d = {}) {
  ecran = ECRANS[nom] ? nom : 'erreur'; donnees = d;
  if (S.logged) return;
  if (!document.getElementById('authbox')) {
    C.$('#root').innerHTML = `<div class="auth"><div class="auth-art">${courbes()}<div class="brand">${C.marque(44)}<span>Co'Pro</span></div><p>Ta journée de terrain, prête avant de partir.</p></div>
      <div class="auth-col"><div class="auth-top">${C.themeBtn()}</div><div class="auth-box" id="authbox"></div><p class="auth-foot" id="authpied"></p></div></div>`;
  }
  C.$('#authbox').innerHTML = ECRANS[ecran]();
  C.$('#authpied').textContent = pied();
  // Le curseur va dans le premier champ vide (sinon le premier champ, sinon le premier bouton).
  const champs = [...C.$('#authbox').querySelectorAll('input:not([type=checkbox])')];
  const f = champs.find(i => !i.value) || champs[0] || C.$('#authbox .choix .btn');
  if (f) f.focus({ preventScroll: true });
}
C.screens.connexion = { render() { afficher(ecran, donnees); } };
const occupe = (form, oui) => { const b = form && form.querySelector('button[type=submit]'); if (b) { b.disabled = oui; b.setAttribute('aria-busy', String(oui)); } };

// ---------- Session ----------
// Garder la session dans le coffre-fort (et la tenir à jour : le jeton de rafraîchissement change à chaque usage).
Supa().surSession((s, raison) => {
  if (s && garder) Natif.secret.ecrire('session', JSON.stringify(s)).catch(e => console.warn('Coffre-fort indisponible', e.message));
  if (!s) {
    Natif.secret.effacer('session').catch(() => {});
    if (raison === 'expiree' && S.logged && St().mode === 'production') {
      St().arreter(); C.fermer(); afficher(premierEcran(), { message: 'Session expirée : reconnecte-toi. Tes modifications en attente sont gardées sur cet appareil.' });
    }
  }
});

// ---------- Téléphone : code de jumelage ----------
// 8 caractères sans 0, 1, I ni O (pas de confusion à la saisie). Il arrive dans le lien du QR code
// (#j=…, jamais envoyé au serveur de la page) ou tapé à la main ; il est retiré de l'adresse aussitôt lu.
const CODE_JUMELAGE = /^[2-9A-HJ-NP-Z]{8}$/;
const normaliserCode = v => String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const formatCode = c => (c && c.length === 8 ? c.slice(0, 4) + '-' + c.slice(4) : String(c || ''));
const codeDuLien = (() => {
  if (!Natif.estMobile) return null;
  const m = /^#j=([0-9A-Za-z-]{1,20})$/.exec(location.hash);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return normaliserCode(m[1]);
})();
const iPhoneDansSafari = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
const premierEcran = () => (Natif.estMobile ? 'telephone' : 'connexion');
async function jumeler(code) {
  if (!CODE_JUMELAGE.test(code)) return afficher('telephone', { code, message: 'Le code fait 8 caractères (lettres et chiffres), comme affiché sur l\'ordinateur.' });
  afficher('chargement');
  try {
    const r = await Supa().appeler('jumelage', { action: 'utiliser', code }, { auth: false });
    if (!r || !r.token_hash) throw new Error('Réponse inattendue du serveur : réessaie avec un nouveau code.');
    garder = true; // la session du téléphone est gardée : c'est tout l'intérêt
    await Supa().verifierJeton(r.token_hash, r.type);
    await Natif.secret.ecrire('session', JSON.stringify(Supa().session)).catch(() => {});
    await entrer();
    if (S.logged) C.toast('Compte ouvert sur ce téléphone');
  } catch (err) {
    garder = false;
    const m = err.statut === 404 ? "L'ouverture sur téléphone n'est pas encore installée sur le serveur : préviens l'administrateur."
      : err.statut >= 400 && err.statut < 500 && err.detail ? err.detail : err.message || String(err);
    afficher('telephone', { code, message: m });
  }
}

async function demarrer() {
  afficher('chargement');
  const cfg = await Natif.config();
  if (!cfg) return afficher('accueil');
  Supa().configurer(cfg);
  if (codeDuLien) return iPhoneDansSafari() ? afficher('installer', { code: codeDuLien }) : jumeler(codeDuLien);
  let gardee = null;
  try { gardee = JSON.parse(await Natif.secret.lire('session') || 'null'); } catch (e) { gardee = null; }
  if (gardee && gardee.access_token && gardee.user && gardee.user.id) { garder = true; Supa().restaurer(gardee); return entrer(); }
  afficher(premierEcran());
}

// Session ouverte : cache de l'utilisateur, puis profil (relu sur le serveur s'il n'est pas encore actif).
async function entrer() {
  const s = Supa().session; if (!s) return afficher('connexion');
  afficher('chargement');
  await St().demarrer({ mode: 'production', utilisateur: { id: s.user.id, email: s.user.email } });
  let p = St().etat().profil;
  if (!p || p.statut !== 'actif') {
    try { p = await St().rafraichirProfil(); } catch (e) {
      if (e.statut === 401) { await Supa().deconnecter(); return afficher('connexion', { message: e.message }); }
      if (!p) return afficher('horsligne', { message: e.message });
    }
  }
  if (!p) return afficher('attente', { message: "Ton profil n'est pas encore créé sur le serveur : réessaie dans un instant." });
  return selonProfil(p);
}
function selonProfil(p) {
  if (p.statut === 'en_attente') return afficher('attente');
  if (p.statut === 'suspendu') return suspendre();
  if (S.logged) return;
  C.ouvrir(p.id);
  // Administrateur, ou vue au-delà de son portefeuille : la double authentification est proposée dès la connexion.
  if (C.mfaExigee(p) && Supa().niveau() !== 'aal2') setTimeout(() => { if (S.logged) mfa(); }, 400);
}
async function suspendre() {
  if (enCours) return; enCours = true;
  try {
    if (S.logged) C.fermer();
    await St().effacer(); St().arreter();
    garder = false; await Supa().deconnecter();
    afficher('suspendu');
  } finally { enCours = false; }
}
async function deconnecter() {
  const demo = C.estDemo();
  if (St().pret) St().arreter();
  if (!demo) { garder = false; await Supa().deconnecter(); }
  C.fermer();
  afficher(Supa().configure ? premierEcran() : 'accueil');
  C.toast(demo ? 'Démonstration fermée' : 'Déconnecté, session effacée de cet appareil');
}
async function demo() {
  afficher('chargement');
  const id = window.Demo.id('cr'), u = window.Demo.utilisateurs().find(x => x.id === id);
  await St().demarrer({ mode: Natif.estTauri ? 'demo-appli' : 'demo-navigateur', utilisateur: { id, email: u.email } });
  C.ouvrir(id);
}
// Changement de profil reçu par la synchronisation : validé, suspendu, remis en attente.
// Écouté dès le chargement : l'écran d'attente passe seul à l'appli quand l'administrateur valide le compte.
window.Store.on('etat', e => surEtat(e));
function surEtat(e) {
  if (!St().pret || St().mode !== 'production' || enCours) return;
  const p = e.profil; if (!p) return;
  if (!S.logged && ecran === 'attente' && p.statut === 'actif') return selonProfil(p);
  if (S.logged && p.statut === 'suspendu') return suspendre();
  if (S.logged && p.statut === 'en_attente') { C.fermer(); afficher('attente'); }
}

// ---------- Double authentification (administrateurs) ----------
const groupes = s => String(s || '').replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
let mfaEnCours = false;
const CLE_ENROLEMENT = 'mfa_enrolement';
async function mfa() {
  if (C.estDemo()) return C.toast('En démonstration, la double authentification est simulée');
  // Fenêtre fermée : elle est seulement masquée, le formulaire reste dans la page ; on ne bloque que si elle est visible.
  if (mfaEnCours || (C.$('#f-mfa') && !C.$('#modal').hidden)) return;
  mfaEnCours = true;
  C.modal(`<h2>Double authentification</h2><p class="sub" role="status">Préparation…</p>`);
  try {
    const facteurs = await Supa().mfa.facteurs();
    const f = facteurs.find(x => x.status === 'verified');
    if (f) { formulaireMfa(f.id, `<p class="sub">Entre le code à 6 chiffres affiché par ton application d'authentification.</p>`); return; }
    // Fenêtre fermée avant la fin : on réaffiche le même QR code (déjà scanné peut-être), sinon le code
    // de l'application ne correspondrait plus. Gardé dans le coffre-fort du poste jusqu'à la validation.
    let e = null;
    try {
      const g = JSON.parse(await Natif.secret.lire(CLE_ENROLEMENT) || 'null');
      if (g && g.id && g.uri && facteurs.some(x => x.id === g.id && x.status !== 'verified')) e = { id: g.id, totp: { uri: g.uri, secret: g.secret }, reprise: true };
    } catch (x) { e = null; }
    if (!e) {
      e = await Supa().mfa.enroler();
      await Natif.secret.ecrire(CLE_ENROLEMENT, JSON.stringify({ id: e.id, uri: e.totp.uri, secret: e.totp.secret })).catch(() => {});
    }
    const note = e.reprise
      ? `<p class="sub"><b>Même QR code que tout à l'heure</b> : si tu l'as déjà scanné, entre simplement le code affiché par ton application.</p>`
      : `<p class="sub">Si ton application contient déjà une entrée « Co'Pro » qui ne marche pas, supprime-la avant de scanner.</p>`;
    formulaireMfa(e.id, `<p class="sub">Les droits d'administrateur et la vue des comptes de l'équipe demandent un second facteur. À faire une fois sur ton téléphone :</p>
      <ol><li>Ouvre ton application d'authentification (celle de ton choix).</li><li>Scanne ce QR code, ou saisis la clé à la main.</li><li>Entre le code à 6 chiffres qu'elle affiche.</li></ol>${note}
      <div class="mfa-qr"><div class="q">${window.QR.svg(e.totp.uri, 180)}</div><div><small class="sub">Clé à saisir</small><code>${esc(groupes(e.totp.secret))}</code></div></div>`);
  } catch (err) { C.modal(`<h2>Double authentification</h2><p class="err" role="alert">${esc(err.message)}</p><div class="acts"><button class="btn" data-close>Fermer</button></div>`); }
  finally { mfaEnCours = false; }
}
const formulaireMfa = (facteurId, intro) => {
  C.modal(`<h2>Double authentification</h2><div class="mfa">${intro}<form id="f-mfa" class="grid" data-facteur="${esc(facteurId)}" novalidate>${champCode('mfacode')}<p class="err" id="mfaerr" role="alert" hidden></p><button class="btn pri" type="submit">Valider</button></form></div>`);
  const c = C.$('#mfacode'); if (c) c.focus();
};


// ---------- Ordinateur : ouvrir son compte sur le téléphone ----------
// Le serveur (fonction « jumelage ») donne un code à usage unique valable 10 minutes ; le QR code mène à la
// version téléphone avec ce code après le #. Le téléphone l'échange contre sa propre session.
const URL_MOBILE = 'https://coproapp.github.io/copro-mobile/';
let minuteurJumelage = null;
const resteJumelage = fin => {
  const el = C.$('#jum-reste'), boite = C.$('#jumelage');
  if (!el || !boite || C.$('#modal').hidden) { clearInterval(minuteurJumelage); minuteurJumelage = null; return; }
  const s = Math.round((fin - Date.now()) / 1000);
  if (s <= 0) { clearInterval(minuteurJumelage); minuteurJumelage = null; boite.classList.add('expire'); el.textContent = 'Code expiré : demande un nouveau code.'; return; }
  el.textContent = `Valable encore ${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s, une seule fois.`;
};
async function telephone(nouveau) {
  if (C.estDemo()) return C.toast("En démonstration, l'ouverture sur le téléphone n'est pas disponible");
  if (!nouveau && C.$('#jumelage') && !C.$('#modal').hidden) return;
  C.modal(`<h2>Ouvrir sur mon téléphone</h2><p class="sub" role="status">Préparation du code…</p>`);
  try {
    const r = await Supa().appeler('jumelage', { action: 'creer' });
    if (!r || !CODE_JUMELAGE.test(r.code || '')) throw new Error('Réponse inattendue du serveur.');
    const fin = Date.parse(r.expire_le) || Date.now() + 600000, lien = URL_MOBILE + '#j=' + r.code;
    C.modal(`<div id="jumelage"><h2>Ouvrir sur mon téléphone</h2>
      <p class="sub">Tes comptes, ta tournée et le simulateur sur ton téléphone, même sans réseau. Le téléphone garde sa propre connexion : tu la fermes depuis son menu.</p>
      <div class="jum"><div class="jum-qr">${window.QR.svg(lien, 200, 'M')}</div>
      <div><ol><li>Scanne ce QR code avec l'appareil photo du téléphone.</li><li><b>iPhone</b> : suis les indications pour mettre Co'Pro sur l'écran d'accueil, puis tape le code dans l'icône.<br><b>Android</b> : le compte s'ouvre ; menu de Chrome, « Installer l'application » pour avoir l'icône.</li></ol>
      <p class="jum-code">Code<b>${esc(formatCode(r.code))}</b></p><p class="sub" id="jum-reste" role="timer" aria-live="off"></p></div></div>
      <div class="acts"><button class="btn" id="jumnouveau">${C.icon('refresh')}Nouveau code</button><button class="btn pri" data-close>Fermer</button></div></div>`);
    clearInterval(minuteurJumelage); resteJumelage(fin); minuteurJumelage = setInterval(() => resteJumelage(fin), 1000);
  } catch (err) {
    const m = err.statut === 404 ? "L'ouverture sur téléphone n'est pas encore installée sur le serveur : l'administrateur doit lancer la mise à jour du serveur."
      : err.detail && err.statut >= 400 && err.statut < 500 ? err.detail : err.message || String(err);
    C.modal(`<h2>Ouvrir sur mon téléphone</h2><p class="err" role="alert">${esc(m)}</p><div class="acts"><button class="btn" data-close>Fermer</button></div>`);
  }
}
document.addEventListener('click', e => { const b = e.target.closest('#jumnouveau'); if (b) telephone(true); });
// ---------- Formulaires ----------
const valeur = id => (C.$('#' + id) ? C.$('#' + id).value.trim() : '');
const mailOk = m => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m);
const code6 = v => v.replace(/\D/g, '');
document.addEventListener('submit', async e => {
  const f = e.target, id = f.id; if (!/^f-(connexion|inscription|code|oubli|nouveau|mfa|jumelage)$/.test(id)) return;
  e.preventDefault();
  const refaire = (nom, d) => afficher(nom, d);
  occupe(f, true);
  try {
    if (id === 'f-jumelage') return await jumeler(normaliserCode(valeur('jcode')));
    if (id === 'f-connexion') {
      const email = valeur('cmail'), mdp = C.$('#cpass').value;
      if (!mailOk(email) || !mdp) return refaire('connexion', { email, message: 'Entre ton e-mail et ton mot de passe.' });
      garder = C.$('#garder').checked;
      if (!garder) await Natif.secret.effacer('session').catch(() => {});
      try { await Supa().connecter(email, mdp); } catch (err) {
        if (err.code === 'email_not_confirmed') return refaire('code', { type: 'signup', email, message: err.message });
        return refaire('connexion', { email, message: err.message });
      }
      if (garder) await Natif.secret.ecrire('session', JSON.stringify(Supa().session)).catch(err => C.toast('Session non mémorisée : ' + err.message));
      await entrer();
      if (S.logged) C.toast(garder ? 'Connecté, session mémorisée sur cet appareil' : 'Connecté');
    }
    if (id === 'f-inscription') {
      const nom = valeur('inom'), email = valeur('imail'), mdp = C.$('#ipass').value;
      if (!nom || !mailOk(email)) return refaire('inscription', { nom, email, message: 'Entre ton nom et une adresse e-mail valide.' });
      if (mdp.length < 12) return refaire('inscription', { nom, email, message: 'Le mot de passe doit faire 12 caractères au moins.' });
      let r;
      try { r = await Supa().inscrire(email, mdp, nom); } catch (err) { return refaire('inscription', { nom, email, message: err.message }); }
      garder = false;
      // Confirmation des e-mails activée : un code arrive. Sinon la session est ouverte, le compte attend l'administrateur.
      if (r.aConfirmer) return refaire('code', { type: 'signup', email });
      await entrer();
    }
    if (id === 'f-code') {
      const c = code6(valeur('code')), d = donnees;
      if (c.length !== 6) return refaire('code', { ...d, info: '', message: 'Le code fait 6 chiffres.' });
      try { await Supa().verifierCode(d.email, c, d.type === 'recovery' ? 'recovery' : 'signup'); } catch (err) { return refaire('code', { ...d, info: '', message: err.message }); }
      if (d.type === 'recovery') return refaire('nouveau', { email: d.email });
      await entrer();
    }
    if (id === 'f-oubli') {
      const email = valeur('omail');
      if (!mailOk(email)) return refaire('oubli', { email, message: 'Entre une adresse e-mail valide.' });
      try { await Supa().motDePasseOublie(email); } catch (err) { return refaire('oubli', { email, message: err.message }); }
      refaire('code', { type: 'recovery', email, info: 'Si un compte existe avec cette adresse, un code vient de partir.' });
    }
    if (id === 'f-nouveau') {
      const a = C.$('#npass').value, b = C.$('#npass2').value;
      if (a.length < 12) return refaire('nouveau', { ...donnees, message: 'Le mot de passe doit faire 12 caractères au moins.' });
      if (a !== b) return refaire('nouveau', { ...donnees, message: 'Les deux mots de passe sont différents.' });
      try { await Supa().changerMotDePasse(a); } catch (err) { return refaire('nouveau', { ...donnees, message: err.message }); }
      C.toast('Mot de passe changé');
      await entrer();
    }
    if (id === 'f-mfa') {
      const c = code6(valeur('mfacode')), err = C.$('#mfaerr');
      const montrer = m => { err.textContent = m; err.hidden = false; C.$('#mfacode').focus(); };
      if (c.length !== 6) return montrer('Le code fait 6 chiffres.');
      try { await Supa().mfa.valider(f.dataset.facteur, c); } catch (x) { return montrer(x.message); }
      Natif.secret.effacer(CLE_ENROLEMENT).catch(() => {});
      const pr = (St().etat() || {}).profil;
      C.close(); C.toast(pr && pr.role !== 'admin' ? "Double authentification validée : comptes de l'équipe visibles" : "Double authentification validée : droits d'administrateur actifs");
      St().synchroniser();
    }
  } catch (err) {
    console.error(err);
    if (id === 'f-mfa') { const x = C.$('#mfaerr'); if (x) { x.textContent = err.message; x.hidden = false; } } else afficher(ecran, { ...donnees, message: err.message });
  } finally { if (f.isConnected) occupe(f, false); }
});
document.addEventListener('click', async e => {
  if (S.logged) return;
  const t = e.target.closest('button[id],a[id]'); if (!t || !t.closest('#authbox')) return;
  const aller = (nom, d) => { e.preventDefault(); afficher(nom, d); };
  if (t.id === 'versconnexion') aller('connexion', { email: donnees.email });
  if (t.id === 'versinscription') aller('inscription', { email: valeur('cmail') });
  if (t.id === 'versoubli') aller('oubli', { email: valeur('cmail') });
  if (t.id === 'verstelephone') aller('telephone');
  if (t.id === 'jsafari') { e.preventDefault(); jumeler(donnees.code); }
  if (t.id === 'demo') { e.preventDefault(); demo().catch(err => { console.error(err); afficher('accueil', { message: err.message }); }); }
  if (t.id === 'renvoyer') { e.preventDefault(); const d = donnees;
    try { if (d.type === 'recovery') await Supa().motDePasseOublie(d.email); else await Supa().renvoyerCode(d.email); afficher('code', { ...d, message: '', info: 'Nouveau code envoyé.' }); }
    catch (err) { afficher('code', { ...d, info: '', message: err.message }); } }
  if (t.id === 'reverifier') { e.preventDefault(); t.disabled = true;
    try { const p = await St().rafraichirProfil(); if (p && p.statut !== 'en_attente') selonProfil(p); else afficher('attente', { info: 'Toujours en attente de validation.' }); }
    catch (err) { afficher('attente', { message: err.message }); } }
  if (t.id === 'reessayer') { e.preventDefault(); entrer().catch(err => afficher('horsligne', { message: err.message })); }
  if (t.id === 'quitter') { e.preventDefault(); deconnecter(); }
  if (t.id === 'recharger') { e.preventDefault(); location.reload(); }
});

window.Connexion = { demarrer, afficher, deconnecter, mfa, telephone, surEtat, get ecran() { return ecran; } };
}
