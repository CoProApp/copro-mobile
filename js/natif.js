// Accès à Tauri (window.__TAURI__, exposé par withGlobalTauri) avec un repli
// navigateur pour la démo et les tests. Rien d'autre ne parle à __TAURI__.
{
const T = window.__TAURI__;
const estTauri = !!(T && T.core && typeof T.core.invoke === 'function');
const invoke = (commande, args) => {
  if (!estTauri) return Promise.reject(new Error(`Commande « ${commande} » disponible seulement dans l'appli`));
  return T.core.invoke(commande, args);
};

// Version téléphone : page web publiée par scripts\publier-mobile.ps1, qui porte
// <meta name="copro-plateforme" content="mobile"> et un config.json à côté d'elle.
const estMobile = !estTauri && !!document.querySelector('meta[name="copro-plateforme"][content="mobile"]');

// Adresse et clé publique Supabase intégrées à la compilation (ou config.json de la version
// téléphone) ; null si absentes (mode démo).
const ADRESSE_SUPABASE = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;
const config = async () => {
  if (estMobile) {
    try {
      const c = await (await fetch('config.json')).json();
      return c && ADRESSE_SUPABASE.test(c.url || '') && c.cleAnon ? { url: c.url, cleAnon: c.cleAnon } : null;
    } catch (e) { console.warn('config.json illisible', e); return null; }
  }
  if (!estTauri) return null;
  try {
    const c = await invoke('config_supabase');
    return c && c.url && c.cle_anon ? { url: c.url, cleAnon: c.cle_anon } : null;
  } catch (e) { console.warn('Configuration Supabase illisible', e); return null; }
};

// Coffre-fort du système (Gestionnaire d'identification Windows, Trousseau macOS).
// Version téléphone : localStorage, gardé tant que l'appli est installée (la page n'exécute que ses
// propres scripts : CSP). Autre navigateur : sessionStorage, effacé à la fermeture de l'onglet.
const CLE_OK = /^[a-z0-9_-]{1,64}$/;
const verifier = cle => { if (!CLE_OK.test(cle)) throw new Error('Nom de clé invalide'); };
const stockageWeb = () => (estMobile ? localStorage : sessionStorage);
const secret = {
  async lire(cle) { verifier(cle); if (estTauri) return (await invoke('secret_get', { cle })) ?? null; try { return stockageWeb().getItem('copro:secret:' + cle); } catch (e) { return null; } },
  async ecrire(cle, valeur) { verifier(cle); if (estTauri) return invoke('secret_set', { cle, valeur: String(valeur) }); try { stockageWeb().setItem('copro:secret:' + cle, String(valeur)); } catch (e) { /* stockage plein ou interdit */ } },
  async effacer(cle) { verifier(cle); if (estTauri) return invoke('secret_delete', { cle }); try { stockageWeb().removeItem('copro:secret:' + cle); } catch (e) { /* rien */ } }
};

// Liens externes : https, tel:, callto: (logiciel de téléphonie, 3CX par exemple) et mailto: seulement (même liste que les droits de l'appli).
const lienAutorise = url => /^(https:\/\/|tel:|callto:|mailto:)/i.test(String(url || ''));
const ouvrirLien = async url => {
  if (!lienAutorise(url)) throw new Error('Lien refusé : https, tel:, callto: ou mailto: seulement');
  if (estTauri) return T.opener.openUrl(url);
  // Téléphone : appel et e-mail ouvrent directement le téléphone ou la messagerie (une fenêtre
  // vide resterait ouverte, ou l'appli installée la bloquerait).
  if (estMobile && /^(tel|callto|mailto):/i.test(url)) { location.href = url; return; }
  window.open(url, '_blank', 'noopener');
};
// Appel : sous Windows, 3CX appelle directement le numéro s'il est installé (src-tauri/src/appel.rs), sans
// dépendre de l'application choisie pour les liens TEL. Sinon, ou si 3CX refuse, le lien s'ouvre comme les autres.
// Rend ce que 3CX en a fait (« appel », « affiche », « occupe », « repete »), ou null si le lien est parti ailleurs.
const a3cx = async () => { if (!estTauri) return false; try { return (await invoke('appel_3cx_present')) === true; } catch (e) { return false; } };
const appeler = async (lien, surEnvoi) => {
  if (estTauri && /^tel:/i.test(lien) && await a3cx()) {
    if (surEnvoi) surEnvoi(); // 3CX met une à trois secondes à réagir
    try { return await invoke('appel_3cx', { numero: lien.slice(4) }); } catch (e) { console.warn('3CX', e); }
  }
  await ouvrirLien(lien); return null;
};

// Fichiers : seulement ceux que l'utilisateur choisit. En navigateur, le fichier choisi
// est gardé en mémoire et désigné par un pseudo-chemin « navigateur:N ».
const fichiersNavigateur = new Map();
let nFichier = 0;
const choisirFichier = ({ filtres = [], titre } = {}) => {
  if (estTauri) return T.dialog.open({ multiple: false, directory: false, title: titre, filters: filtres.map(f => ({ name: f.nom, extensions: f.extensions })) });
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file';
    // Téléphone : sans HEIC dans la liste, l'iPhone convertit ses photos en JPEG (lisible par la lecture automatique).
    inp.accept = filtres.flatMap(f => f.extensions.filter(x => !(estMobile && /^hei[cf]$/i.test(x))).map(x => '.' + x)).join(',');
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; if (!f) return resolve(null); const ch = 'navigateur:' + (++nFichier); fichiersNavigateur.set(ch, f); resolve(ch); });
    inp.addEventListener('cancel', () => resolve(null));
    inp.click();
  });
};
// Plusieurs fichiers d'un coup (factures et contrats du simulateur) : tableau de chemins, vide si rien n'est choisi.
const choisirFichiers = async ({ filtres = [], titre } = {}) => {
  if (estTauri) { const r = await T.dialog.open({ multiple: true, directory: false, title: titre, filters: filtres.map(f => ({ name: f.nom, extensions: f.extensions })) }); return !r ? [] : Array.isArray(r) ? r : [r]; }
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true;
    inp.accept = filtres.flatMap(f => f.extensions.filter(x => !(estMobile && /^hei[cf]$/i.test(x))).map(x => '.' + x)).join(',');
    inp.addEventListener('change', () => resolve([...(inp.files || [])].map(f => { const ch = 'navigateur:' + (++nFichier); fichiersNavigateur.set(ch, f); return ch; })));
    inp.addEventListener('cancel', () => resolve([]));
    inp.click();
  });
};
const nomFichier = chemin => { const f = fichiersNavigateur.get(chemin); return f ? f.name : String(chemin || '').split(/[\\/]/).pop(); };
const lireFichier = async chemin => {
  if (estTauri) return T.fs.readFile(chemin);
  const f = fichiersNavigateur.get(chemin);
  if (!f) throw new Error('Fichier introuvable');
  return new Uint8Array(await f.arrayBuffer());
};
const enregistrerFichier = async (nomPropose, octets, filtres = []) => {
  if (estTauri) {
    const chemin = await T.dialog.save({ defaultPath: nomPropose, filters: filtres.map(f => ({ name: f.nom, extensions: f.extensions })) });
    if (!chemin) return null;
    await T.fs.writeFile(chemin, octets);
    return chemin;
  }
  const url = URL.createObjectURL(new Blob([octets]));
  const a = document.createElement('a'); a.href = url; a.download = nomPropose; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return nomPropose;
};
// Ouverture d'un fichier que l'utilisateur vient d'enregistrer (agenda .ics, classeur) par le logiciel du système.
// Droits de l'appli : documents, téléchargements et bureau, extensions de cette liste seulement.
const ouvrirFichier = async chemin => {
  if (!estTauri || !/\.(ics|xlsx|csv|pdf|docx)$/i.test(String(chemin || ''))) return false;
  await T.opener.openPath(chemin);
  return true;
};

// Notifications : greffon de l'appli de bureau (notification Windows ou macOS) ; ailleurs, API du navigateur
// (téléphone : par le service worker quand il existe). Renvoie false si c'est refusé ou impossible.
const notificationsPossibles = () => (estTauri ? !!(T.notification && T.notification.sendNotification) : 'Notification' in window);
const notifier = async (titre, texte) => {
  try {
    if (estTauri) {
      const n = T.notification; if (!n || !n.sendNotification) return false;
      let ok = await n.isPermissionGranted();
      if (!ok) ok = (await n.requestPermission()) === 'granted';
      if (ok) n.sendNotification({ title: titre, body: texte });
      return !!ok;
    }
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission !== 'granted') return false;
    const reg = navigator.serviceWorker && navigator.serviceWorker.getRegistration ? await navigator.serviceWorker.getRegistration() : null;
    if (reg && reg.showNotification) await reg.showNotification(titre, { body: texte, icon: 'icone.svg', tag: titre });
    else new Notification(titre, { body: texte, icon: 'icone.svg' });
    return true;
  } catch (e) { console.warn('Notification impossible', e); return false; }
};

// Base locale : classe Database du greffon SQL (Database.load('sqlite:copro.db')).
const sql = () => (estTauri && T.sql) || null;

// Impression de la page (documents .paper) : window.print() sous Windows (avec
// aperçu) et dans le navigateur ; la vue web de macOS l'ignore, on passe alors
// par la commande imprimer de l'appli (boîte d'impression du système).
const estMac = /Macintosh|Mac OS X/i.test(navigator.userAgent);
// Feuille prête à sortir : photos du catalogue arrivées (sans cette attente, la page partirait sans elles), et titre
// du document le temps du travail (il devient celui du PDF et le nom proposé par la boîte d'impression).
const avecFeuille = async (nom, faire) => {
  if (window.Config && window.Config.imagesPretes) await window.Config.imagesPretes();
  const titre = document.title; if (nom) document.title = nom;
  try { return await faire(); } finally { document.title = titre; }
};
const imprimer = nom => avecFeuille(nom, () => (estTauri && estMac ? invoke('imprimer') : window.print()));
// PDF écrit par l'appli elle-même (Windows) : elle demande où l'enregistrer, l'écrit et l'ouvre. -> chemin, ou null si
// l'utilisateur annule. Ailleurs (macOS, téléphone, navigateur), la boîte d'impression du système propose le PDF.
const pdfDirect = estTauri && !estMac;
const enregistrerPdf = nom => avecFeuille(nom, () => invoke('enregistrer_pdf', { nom: String(nom || '') }));

// Mises à jour de l'appli de bureau (src-tauri/src/maj.rs) : la vérification reçoit le jeton
// de session ; l'installation envoie sa progression puis relance Co'Pro.
const maj = {
  disponible: estTauri,
  async version() { try { return estTauri && T.app ? await T.app.getVersion() : null; } catch (e) { return null; } },
  verifier: jeton => invoke('maj_verifier', { jeton }),
  installer(surProgression) {
    const canal = new T.core.Channel();
    canal.onmessage = m => { try { if (surProgression) surProgression(m); } catch (e) { /* affichage seulement */ } };
    return invoke('maj_installer', { progression: canal });
  }
};

// Fenêtre des plateformes de marchés publics (src-tauri/src/plateforme.rs) : l'utilisateur y télécharge le dossier de
// consultation ; chaque fichier reçu est annoncé ({ etat, id, nom, dossier }), lu une fois, puis effacé du disque.
const plateforme = {
  disponible: estTauri,
  ouvrir: (url, dossier) => invoke('plateforme_ouvrir', { url, dossier: String(dossier) }),
  async lire(id) { return new Uint8Array(await invoke('plateforme_lire', { id })); },
  titre: texte => invoke('plateforme_titre', { texte: String(texte) }),
  surFichier: fn => T.event.listen('plateforme', e => fn(e.payload))
};

window.Natif = { estTauri, estMobile, invoke, config, secret, lienAutorise, ouvrirLien, a3cx, appeler, choisirFichier, choisirFichiers, nomFichier, lireFichier, enregistrerFichier, ouvrirFichier, notificationsPossibles, notifier, sql, imprimer, pdfDirect, enregistrerPdf, maj, plateforme };
}
