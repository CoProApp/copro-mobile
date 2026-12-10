// Mises à jour de l'appli de bureau : vérification discrète après la connexion, puis toutes les
// heures et quand on revient dans la fenêtre (20 min au moins après la précédente) ; pastille
// « Mise à jour » dans la barre du haut, entrée dans le menu du compte, installation guidée
// (téléchargement, installation, redémarrage).
// Rien ici pour la version téléphone (elle se met à jour seule) ni pour la démonstration.
(() => {
'use strict';
const C = window.Copro, esc = C.esc, N = window.Natif;
const PERIODE = 3600 * 1000, PREMIERE = 15 * 1000, AU_RETOUR = 20 * 60 * 1000;
const M = { info: null, version: null, enCours: false, minuteur: null, installation: false, derniere: 0 };

const actif = () => N.maj.disponible && !C.estDemo() && C.S.logged && !!window.Supa.session;
const rafraichirBarre = () => { if (C.S.logged) C.topbar(); };

async function verifier({ silencieux = false } = {}) {
  if (!actif() || M.enCours || M.installation) return null;
  M.enCours = true; M.derniere = Date.now();
  try {
    const info = await N.maj.verifier(await window.Supa.jetonFrais());
    const avant = M.info && M.info.version;
    M.info = info || null;
    if (info && info.actuelle) M.version = info.actuelle;
    if ((M.info && M.info.version) !== avant) rafraichirBarre();
    if (!silencieux) C.toast(info ? `Version ${info.version} disponible` : `Co'Pro est à jour${M.version ? ` (version ${M.version})` : ''}`);
    return M.info;
  } catch (e) {
    if (!silencieux) C.toast(String((e && e.message) || e));
    return null;
  } finally { M.enCours = false; }
}

const pourcent = (recu, total) => (total ? Math.min(100, Math.round(recu * 100 / total)) : null);
const mo = n => (n / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Mo';

function fenetre(message) {
  const i = M.info;
  C.modal(`<div class="maj"><h2>Mettre à jour Co'Pro</h2>
    <p>Version <b>${esc(i.version)}</b> disponible${i.actuelle ? ` (tu as la ${esc(i.actuelle)})` : ''}.</p>
    ${i.notes ? `<p class="sub maj-notes">${esc(i.notes)}</p>` : ''}
    <p class="sub">Co'Pro se ferme puis se rouvre tout seul, en moins d'une minute. Tes données restent sur l'ordinateur ; ce qui n'est pas encore envoyé partira au redémarrage.</p>
    <div class="maj-suivi" id="majsuivi" ${message ? '' : 'hidden'}><div class="prog on" aria-hidden="true"><i style="width:0%"></i></div><small class="sub" id="majtexte" role="status">${esc(message || '')}</small></div>
    <div class="acts"><button class="btn pri" id="majgo">${C.icon('refresh')}Installer maintenant</button><button class="btn" data-close>Plus tard</button></div></div>`);
}

async function installer() {
  if (M.installation) return;
  if (!M.info) { await verifier(); if (!M.info) return; }
  const suivi = C.$('#majsuivi'), texte = C.$('#majtexte'), barre = C.$('#majsuivi .prog i'), bouton = C.$('#majgo');
  const afficher = (t, p) => { if (suivi) suivi.hidden = false; if (texte) texte.textContent = t; if (barre && p != null) barre.style.width = p + '%'; };
  M.installation = true;
  if (bouton) bouton.disabled = true;
  try {
    // Les modifications en attente partent d'abord quand c'est possible (sinon elles attendent sur le disque).
    if (C.etat && C.etat().enLigne !== false && window.Store && window.Store.synchroniser) {
      afficher('Envoi des modifications en attente…', 0);
      try { await window.Store.synchroniser(); } catch (e) { /* elles restent dans la file locale */ }
    }
    afficher('Téléchargement…', 0);
    await N.maj.installer(m => {
      if (m && m.etape === 'telechargement') {
        const p = pourcent(m.recu, m.total);
        afficher(p == null ? `Téléchargement… ${mo(m.recu)}` : `Téléchargement… ${p} % (${mo(m.total)})`, p);
      } else if (m && m.etape === 'installation') afficher('Installation… Co\'Pro va redémarrer.', 100);
    });
  } catch (e) {
    M.installation = false;
    // La mise à jour trouvée a été consommée : on la recherche à nouveau pour pouvoir réessayer.
    M.info = null;
    await verifier({ silencieux: true });
    if (M.info) fenetre(String((e && e.message) || e) + ' Réessaie.');
    else { C.close(); C.toast(String((e && e.message) || e)); }
    rafraichirBarre();
  }
}

function demarrer() {
  arreter();
  if (!N.maj.disponible || C.estDemo()) return;
  N.maj.version().then(v => { if (v) { M.version = v; } });
  M.minuteur = setTimeout(function tour() {
    verifier({ silencieux: true }).finally(() => { if (M.minuteur) M.minuteur = setTimeout(tour, PERIODE); });
  }, PREMIERE);
}
function arreter() { if (M.minuteur) clearTimeout(M.minuteur); M.minuteur = null; M.info = null; }
// Retour dans la fenêtre (Co'Pro restée ouverte toute la journée) : nouvelle vérification si la dernière est ancienne.
const auRetour = () => { if (M.minuteur && document.visibilityState === 'visible' && Date.now() - M.derniere > AU_RETOUR) verifier({ silencieux: true }); };
window.addEventListener('focus', auRetour);
document.addEventListener('visibilitychange', auRetour);

window.Maj = {
  demarrer, arreter, verifier, installer,
  get info() { return M.info; },
  // Pastille dans la barre du haut, seulement quand une version est prête.
  pastilleHTML: () => (actif() && M.info ? `<button class="majdispo" id="majdispo" title="Installer la version ${esc(M.info.version)}" aria-label="Mise à jour disponible : version ${esc(M.info.version)}">${C.icon('refresh')}<span>Mise à jour</span></button>` : ''),
  menuHTML: () => (!N.maj.disponible || C.estDemo() ? ''
    : `<button class="btn${M.info ? ' pri' : ''}" id="majmenu">${C.icon('refresh')}${M.info ? `Installer la version ${esc(M.info.version)}` : 'Rechercher une mise à jour'}</button>${M.version ? `<small class="sub maj-version">Co'Pro ${esc(M.version)}</small>` : ''}`)
};

document.addEventListener('click', e => {
  const t = e.target.closest('#majdispo,#majmenu,#majgo');
  if (!t) return;
  if (t.id === 'majgo') { installer(); return; }
  C.S.menu = false; C.topbar();
  if (M.info) fenetre(); else verifier().then(i => { if (i) fenetre(); });
});
})();
