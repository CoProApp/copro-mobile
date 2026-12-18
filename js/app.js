// Coquille de l'appli (reprise de la maquette) : outils communs des écrans (window.Copro), routeur,
// barre du haut avec la pastille de synchronisation, reconstruction de D quand le Store change.
// Les écrans de connexion sont dans connexion.js.
{
const O = window.Outils;
const $ = (s, r = document) => r.querySelector(s);
const esc = O.esc;
// « Aujourd'hui » : relu à chaque affichage (l'appli peut rester ouverte plusieurs jours).
let now = new Date();
let dernierEcran = null;
const rel = r => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12); if (r.m) d.setMonth(d.getMonth() + r.m); if (r.j) d.setDate(d.getDate() + r.j); return d; };
const mois = d => Math.round((d - now) / 2629800000);
const fdate = d => d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fjour = d => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmois = d => d.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
const eur = n => Math.round(n).toLocaleString('fr-FR') + ' €';
const eur2 = n => (Math.round(n * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const keur = n => Math.abs(n) >= 1000 ? (n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' k€' : Math.round(n) + ' €';
const ini = n => String(n || '').split(' ').map(w => w[0] || '').join('').slice(0, 2);
const ICON = {
  accueil: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  portefeuille: 'M4 7h16v13H4zM9 7V4h6v3M4 12h16',
  fiche: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
  tournee: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 15V9a3 3 0 0 1 3-3h7M18 9v6a3 3 0 0 1-3 3H8',
  import: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  contrats: 'M7 3h10v18H7zM10 8h4M10 12h4M10 16h2',
  radar: 'M12 12m-8 0a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 12m-4 0a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 12l6-6',
  pipeline: 'M3 12h3M10 12h4M18 12h3M8 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM16 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM20 9l3 3-3 3',
  tableau: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  simulateur: 'M6 3h12v18H6zM9 7h6M9 11h2M13 11h2M9 15h2M13 15h2',
  admin: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  assistant: 'M12 21l-3.1-3.6H7a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v5.4a4 4 0 0 1-4 4h-1.9zM8 9.5h8M8 13h5',
  pin: 'M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  tel: 'M5 4h3l1.5 4-2 1.2a11 11 0 0 0 5.3 5.3l1.2-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z',
  replier: 'M4 5v14M17 7l-5 5 5 5',
  deplier: 'M4 5v14M11 7l5 5-5 5',
  phoning: 'M5 4h3l1.5 4-2 1.2a11 11 0 0 0 5.3 5.3l1.2-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2zM14 3a7 7 0 0 1 7 7M14 6.5a3.5 3.5 0 0 1 3.5 3.5',
  nav: 'M3 11l18-8-8 18-2-8z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  fleche: 'M5 12h14M13 6l6 6-6 6',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  mairie: 'M3 10l9-6 9 6M5 10v9M19 10v9M9.5 10v9M14.5 10v9M3 21h18',
  entreprise: 'M3 21V10l6 4V10l6 4V5h6v16zM3 21h18',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18',
  cal: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
  alerte: 'M12 4l9 16H3zM12 10v4M12 17.5v.5',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  merge: 'M6 3v5a6 6 0 0 0 6 6 6 6 0 0 1 6 6v1M18 3v5a6 6 0 0 1-3.5 5.4',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  elu: 'M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z',
  fibre: 'M13 3L5 14h6l-1 7 8-11h-6z',
  euro: 'M17 6.5A7 7 0 1 0 17 17.5M4 10h9M4 14h9',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  ajout: 'M12 5v14M5 12h14',
  moins: 'M5 12h14',
  filtre: 'M3 5h18l-7 8v6l-4 2v-8z',
  copieur: 'M4 10h16v8H4zM7 10V5h10v5M8 14h5M6 18v2M18 18v2',
  ecran: 'M3 5h18v11H3zM9 20h6M12 16v4',
  outil: 'M14.5 6.5a4 4 0 0 1 5-1l-2.6 2.6 1.5 1.5L21 7a4 4 0 0 1-5.4 5L8 19.6a2 2 0 0 1-2.8-2.8L12.8 9a4 4 0 0 1 1.7-2.5z',
  casque: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z',
  mobile: 'M7 3h10v18H7zM11 18h2',
  wifi: 'M3 9a13 13 0 0 1 18 0M6 12.5a8.5 8.5 0 0 1 12 0M9 16a4.2 4.2 0 0 1 6 0M12 19.2v.3',
  serveur: 'M4 4h16v7H4zM4 13h16v7H4zM7.5 7.5h.5M7.5 16.5h.5M12 7.5h5M12 16.5h5',
  camera: 'M3 7h12v10H3zM15 11l6-3v8l-6-3z',
  lien: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  cadenas: 'M6 11h12v10H6zM9 11V7a3 3 0 0 1 6 0v4',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  send: 'M4 12l16-8-6 16-2.5-6.5zM13.5 13.5L20 4',
  doc: 'M6 3h9l4 4v14H6zM14 3v5h5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  plus: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  x: 'M6 6l12 12M18 6L6 18',
  grip: 'M7.8 6a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0M13.8 6a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0M7.8 12a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0M13.8 12a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0M7.8 18a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0M13.8 18a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'
};
const ROUTES = [
  { id: 'accueil', l: 'Ma journée', s: 'Journée', g: 'Terrain' }, { id: 'portefeuille', l: 'Portefeuille', s: 'Comptes', g: 'Terrain' },
  { id: 'fiche', l: 'Fiche de prospection', s: 'Fiche', g: 'Terrain' }, { id: 'tournee', l: 'Tournée', s: 'Tournée', g: 'Terrain' },
  { id: 'phoning', l: 'Phoning', s: 'Phoning', g: 'Terrain' },
  { id: 'import', l: 'Import Excel', g: 'Terrain' },
  { id: 'contrats', l: 'Échéances', g: 'Anticiper' }, { id: 'radar', l: 'Marchés publics', g: 'Anticiper' },
  { id: 'pipeline', l: 'Pipeline', g: 'Piloter' }, { id: 'tableau', l: 'Tableau de bord', g: 'Piloter' }, { id: 'simulateur', l: 'Simulateur', g: 'Piloter' },
  { id: 'assistant', l: 'Assistant', g: 'Piloter' },
  { id: 'admin', l: 'Administration', g: 'Admin', admin: true }
];
const TABS = ['accueil', 'portefeuille', 'fiche', 'tournee'];
// Menu « Plus » : d'abord ce qui sert sur le terrain, l'import et l'administration à la fin.
const ORDRE_PLUS = ['pipeline', 'contrats', 'phoning', 'radar', 'assistant', 'tableau', 'simulateur', 'import', 'admin'];
// S : état de l'interface (pas les données). S.as = identifiant de l'utilisateur connecté.
const S = { logged: false, as: null, offline: false, pending: 0, q: '', filtre: 'Tous', compte: null, A: {}, sec: 0, menu: false, find: false, theme: null };
const C = window.Copro = { S, $, esc, rel, mois, fdate, fjour, fmois, eur, eur2, keur, ini, screens: {} };
C.ROUTES = ROUTES;

// ---------- Données et droits ----------
let etat = null, adminAvant = null;
const St = () => window.Store;
C.estDemo = () => !St() || St().mode !== 'production';
C.etat = () => etat || (St() && St().pret ? St().etat() : {});
C.me = () => D.equipe.find(u => u.id === S.as) || { id: S.as, nom: (C.etat().utilisateur || {}).email || 'Moi', role: 'Commercial', secteur: 'non défini', statut: 'actif', mfa: null, email: '' };
// Droits d'administrateur : rôle admin, profil actif et double authentification validée dans la session (aal2).
C.isAdmin = () => !!C.etat().admin;
// Visibilité réglée par l'administrateur (rôle Directeur, collègues choisis…), effective avec la double
// authentification validée. Le serveur applique les mêmes règles : ici, elles ne servent qu'à l'affichage.
const moiStr = () => String(S.as || '');
C.voitTout = () => !!C.etat().voitTout;
C.voitEquipe = () => C.voitTout() || (C.etat().owners || []).length > 1;
C.voit = owner => C.voitTout() || String(owner || '') === moiStr() || (C.etat().owners || []).includes(String(owner || ''));
C.peutModifierOwner = owner => !!C.etat().modifTout || String(owner || '') === moiStr() || (C.etat().ownersModif || []).includes(String(owner || ''));
// Double authentification exigée : administrateur, ou visibilité plus large que son portefeuille.
C.mfaExigee = p => !!p && (p.role === 'admin' || (p.visibilite || 'portefeuille') !== 'portefeuille');
// Téléphone (écran de 700 px au plus) : certains écrans changent de présentation ; on redessine au passage de la limite.
const ecranTel = matchMedia('(max-width:700px)');
C.tel = () => ecranTel.matches;
const auPassageTel = () => { if (S.logged && document.querySelector('#view')) C.rafraichir(); };
if (ecranTel.addEventListener) ecranTel.addEventListener('change', auPassageTel); else if (ecranTel.addListener) ecranTel.addListener(auPassageTel);
// Identifiants courts de la maquette (« valjoli ») : reconnus en démonstration seulement.
C.id = slug => (C.estDemo() && window.Demo ? window.Demo.id(slug) : null);
C.compte = id => { if (id == null) return undefined; const s = String(id), a = C.id(s); return D.comptes.find(c => c.id === s) || (a ? D.comptes.find(c => c.id === a) : undefined); };
C.mesComptes = () => D.comptes.filter(c => C.voit(c.owner));
// Comptes du quotidien (Ma journée, rappels des relances) : les siens ; l'administrateur garde l'équipe, comme avant.
C.mesPropres = () => (C.isAdmin() ? C.mesComptes() : D.comptes.filter(c => String(c.owner || '') === moiStr()));
// Compte par défaut d'un écran qui en demande un : celui demandé s'il existe, sinon le premier des miens.
C.compteDefaut = slug => (slug != null && C.compte(slug)) || C.mesComptes()[0] || null;
C.defaut = slug => (C.compteDefaut(slug) || {}).id || null;
C.nomUser = id => (D.equipe.find(u => u.id === id) || {}).nom || '';
C.echeance = c => { const f = c.contrats.filter(k => k.fin).map(k => ({ ...k, d: rel(k.fin) })).sort((a, b) => a.d - b.d); return f[0] || null; };
C.pillMois = d => { const m = mois(d); return m < 0 ? `<span class="pill red">dépassée</span>` : m <= 6 ? `<span class="pill red">${m} mois</span>` : m <= 18 ? `<span class="pill amb">${m} mois</span>` : `<span class="pill">${m} mois</span>`; };
C.public = c => ['Mairie', 'Intercommunalité', 'Syndicat', 'Action sociale', 'Établissement public'].includes(c.type);
// Métiers : une couleur fixe chacun (palette vérifiée pour le daltonisme, clair et nuit).
C.METIERS = ['Copieurs', 'Téléphonie', 'Internet', 'Informatique'];
C.mc = m => 'm' + (Math.max(0, C.METIERS.indexOf(m)) + 1);
C.met = m => `<span class="met ${C.mc(m)}">${esc(m)}</span>`;
// Lieux : l'agence, le domicile, une adresse enregistrée ou un compte (positions GPS réelles, x et y sur la carte).
C.pt = id => id === 'agence' ? D.agence : id === 'domicile' ? D.domicile : D.adresses.find(a => a.id === id) || C.compte(id) || null;
C.lieu = id => { const p = C.pt(id); if (!p) return null; const c = D.comptes.includes(p) ? p : null;
  return { id, nom: p.nom, ville: p.ville || '', adresse: p.adresse || (p.cp ? `${p.cp} ${p.ville}` : ''), compte: !!c, tel: c ? c.tel : '', horaires: c ? c.horaires : '', ouv: c ? c.ouv : null, type: c ? c.type : id === 'agence' || id === 'domicile' ? 'lieu' : 'adresse' }; };
C.geo = p => (p && p.lat != null && p.lon != null ? `${(+p.lat).toFixed(5)},${(+p.lon).toFixed(5)}` : '');
// Sans position GPS, les liens de guidage partent de l'adresse écrite.
const texteLieu = p => { if (!p) return ''; const a = p.adresse || ''; return (a && p.ville && !a.includes(p.ville) ? `${a} ${p.ville}` : a || `${p.nom || ''} ${p.ville || ''}`).trim(); };
C.km = (a, b) => window.Vue.distance(C.pt(a), C.pt(b));
C.kmParUnite = () => window.Vue.kmParUnite();
C.waze = p => { const g = C.geo(p); return g ? `https://waze.com/ul?ll=${g}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(texteLieu(p))}&navigate=yes`; };
// Google Maps accepte jusqu'à 9 arrêts dans un seul lien (appli Google Maps). Sans point de départ dans le lien,
// le guidage part de là où se trouve le téléphone : c'est ce qu'on veut quand on scanne au moment de partir.
C.gmaps = (arrets, fin) => { const v = p => C.geo(p) || encodeURIComponent(texteLieu(p));
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${v(fin)}${arrets.length ? '&waypoints=' + arrets.map(v).join('%7C') : ''}`; };
C.marque = (taille = 30) => `<img src="icone.svg" alt="" width="${taille}" height="${taille}">`;
// En-tête des documents imprimés. Documents internes : l'icône Co'Pro. Documents remis au client : le logo de ta société (réglé par l'admin).
// client : document remis au client (logo de la société, réglé dans Administration) ; 'neutre' : sans logo ni marque.
C.entete = (titre, droite, client) => `<div class="ph"><span class="phm">${client === 'neutre' ? '' : client ? (C.logoHTML ? C.logoHTML() : '') : C.marque(22)}<b>${titre}</b></span><span>${droite}</span></div>`;
// Fichier lâché hors d'une zone prévue : sans cette garde, la fenêtre de l'appli s'ouvrirait dessus.
['dragover', 'drop'].forEach(t => window.addEventListener(t, e => {
  if (e.defaultPrevented || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files') || (e.target.matches && e.target.matches('input[type=file]'))) return;
  e.preventDefault(); if (t === 'dragover') e.dataTransfer.dropEffect = 'none';
}));
C.icon = id => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[id] || ICON.info}"/></svg>`;
C.toast = msg => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(C._t); C._t = setTimeout(() => t.hidden = true, 3200); };
C.modal = (html, large) => {
  if ($('#modal').hidden) C._back = document.activeElement;
  $('#sheet').className = 'sheet' + (large ? ' large' : '');
  $('#sheet').innerHTML = `<button class="btn ghost ico x" data-close aria-label="Fermer">${C.icon('x')}</button>` + html;
  $('#modal').hidden = false; $('#sheet').scrollTop = 0; $('#sheet .x').focus();
};
// Boutons d'une feuille (.paper) ouverte dans la fenêtre, seule partie imprimée (ecrans.css, @media print). nom : morceaux du nom du fichier (« Offre copieur »,
// commune, date) ; second : boutons discrets, quand la fenêtre a déjà son action principale.
C.boutonsPapier = (nom, { second = false } = {}) => {
  const n = [].concat(nom).map(x => (x instanceof Date ? x.toLocaleDateString('fr-FR').replace(/\//g, '-') : String(x || '').trim())).filter(Boolean).join(' - '), cl = second ? 'btn' : 'btn pri';
  return window.Natif.pdfDirect ? `<button class="${cl}" data-papier="pdf" data-nom="${esc(n)}">${C.icon('doc')}Enregistrer en PDF</button><button class="btn" data-papier="imp" data-nom="${esc(n)}">${C.icon('print')}Imprimer</button>`
    : `<button class="${cl}" data-papier="imp" data-nom="${esc(n)}">${C.icon('print')}Imprimer ou PDF</button>`; };
const sortirPapier = async b => {
  if (!$('#modal .paper')) { C.toast('Rien à imprimer ici'); return; }
  const N = window.Natif, pdf = b.dataset.papier === 'pdf'; b.disabled = true;
  try { if (!pdf) await N.imprimer(b.dataset.nom); else if (await N.enregistrerPdf(b.dataset.nom)) C.toast('PDF enregistré'); }
  catch (err) { C.toast((err && err.message) || String(err || (pdf ? 'PDF impossible' : 'Impression impossible'))); }
  finally { b.disabled = false; } };
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-papier]'); if (b) sortirPapier(b); });
C.close = () => { if ($('#modal').hidden) return; $('#modal').hidden = true; C.hideTip(); if (C._back && C._back.isConnected) C._back.focus(); };
// Action qui demande un serveur (analyse IA, import, création) : vrai si elle n'est pas encore disponible ici.
C.pasEncore = quoi => { if (C.estDemo()) return false; C.toast(`${quoi} : pas encore disponible dans cette version`); return true; };
C.go = id => { location.hash = id; };

// ---------- Graphiques : outils communs ----------
// Les graphiques SVG sont dessinés à leur vraie taille en pixels et redessinés quand leur boîte change.
C.figs = {};
C.fig = (id, draw) => {
  const box = $('#' + id); if (!box) return;
  const svg = box.querySelector('svg'); if (!svg) return;
  const go = () => { const W = svg.clientWidth, H = svg.clientHeight; if (W > 0 && H > 0) svg.innerHTML = draw(W, H); };
  if (C.figs[id]) C.figs[id].disconnect();
  const obs = new ResizeObserver(go); obs.observe(box); C.figs[id] = obs; go();
};
C.ring = (v, max, size = 120, ep = 12) => { const r = (size - ep) / 2, c = 2 * Math.PI * r, p = max > 0 ? Math.max(0, Math.min(1, v / max)) : 0, m = size / 2;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="var(--brand-soft)" stroke-width="${ep}"/><circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="var(--brand)" stroke-width="${ep}" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${m} ${m})"/></svg>`; };
C.spark = (vals, w = 112, h = 30) => { if (vals.length < 2) vals = [vals[0] || 0, vals[0] || 0];
  const mx = Math.max(...vals), mn = Math.min(...vals), sx = (w - 6) / (vals.length - 1), y = v => h - 4 - (v - mn) / ((mx - mn) || 1) * (h - 8);
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${(3 + i * sx).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--mute)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${3 + (vals.length - 1) * sx}" cy="${y(vals[vals.length - 1])}" r="3.5" fill="var(--brand)" stroke="var(--surface)" stroke-width="2"/></svg>`; };
// Infobulle unique : tout élément avec data-tip l'affiche au survol et au focus clavier.
const tipEl = () => $('#tip');
C.hideTip = () => { const t = tipEl(); if (t) t.hidden = true; C._tipOn = null; };
const placeTip = (x, y) => { const t = tipEl(), r = t.getBoundingClientRect(); let L = x + 14, T = y - r.height - 12; if (L + r.width > innerWidth - 8) L = x - r.width - 14; if (T < 8) T = y + 18; t.style.left = Math.max(8, L) + 'px'; t.style.top = T + 'px'; };
const showTip = (el, x, y) => { const t = tipEl(); t.textContent = el.dataset.tip; t.hidden = false; C._tipOn = el; placeTip(x, y); };
document.addEventListener('pointerover', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el && el !== C._tipOn) showTip(el, e.clientX, e.clientY); });
document.addEventListener('pointermove', e => { if (C._tipOn) placeTip(e.clientX, e.clientY); });
document.addEventListener('pointerout', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el && !el.contains(e.relatedTarget)) C.hideTip(); });
document.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); showTip(el, r.left + r.width / 2, r.top); } });
document.addEventListener('focusout', () => C.hideTip());
// Un repère focusable sans nom (point, segment, barre) prend le texte de son infobulle comme nom,
// pour qu'un lecteur d'écran annonce ce que la souris affiche.
C.nommer = () => document.querySelectorAll('[data-tip][tabindex]:not([aria-label]):not([role]):not(a):not(button):not(input):not(select):not(textarea)').forEach(el => {
  const txt = el.textContent.trim(), tip = el.dataset.tip.replace(/\n/g, ', ');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', txt && !tip.includes(txt) ? `${txt} : ${tip}` : tip);
});
new MutationObserver(C.nommer).observe(document.documentElement, { childList: true, subtree: true });
addEventListener('scroll', () => C.hideTip(), { passive: true });

// Mode nuit / mode normal : par défaut on suit le réglage de l'ordinateur, le bouton force l'un ou l'autre.
const nuitSysteme = matchMedia('(prefers-color-scheme: dark)');
C.dark = () => S.theme ? S.theme === 'dark' : nuitSysteme.matches;
C.themeBtn = () => { const d = C.dark(); return `<button class="ib theme" id="theme" aria-label="Passer en mode ${d ? 'normal' : 'nuit'}" title="Passer en mode ${d ? 'normal' : 'nuit'}">${C.icon(d ? 'sun' : 'moon')}</button>`; };
nuitSysteme.addEventListener('change', () => { const b = $('#theme'); if (!S.theme && b) b.outerHTML = C.themeBtn(); });

// ---------- Pastille de synchronisation ----------
const heure = iso => { const d = O.lireDate(iso); return d ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''; };
const syncHTML = () => {
  const e = C.etat(), demo = C.estDemo(), refus = (e.refusees || []).length, att = e.enAttente || 0, enLigne = e.enLigne !== false;
  let cls = '', txt;
  if (!enLigne) { cls = 'off'; txt = `Hors-ligne${att ? `, ${att} en attente` : ''}`; }
  else if (refus) { cls = 'err'; txt = `${refus} modification${refus > 1 ? 's' : ''} refusée${refus > 1 ? 's' : ''}`; }
  else if (e.envoi) { cls = 'envoi'; txt = 'Envoi en cours'; }
  else txt = att ? `${att} en attente` : 'Synchronisé';
  const aide = demo ? `Cliquer pour simuler ${enLigne ? 'une coupure réseau' : 'le retour du réseau'}`
    : refus ? 'Voir les modifications refusées' : `Synchroniser maintenant${e.derniereSynchro ? `, dernière synchronisation à ${heure(e.derniereSynchro)}` : ''}`;
  return `<button class="sync ${cls}" id="sync" title="${esc(aide)}" aria-label="${esc(`${txt}. ${aide}`)}"><b></b><span>${esc(txt)}</span></button>`;
};
C.majSync = () => { const b = $('#sync'); if (b) b.outerHTML = syncHTML(); };
// Modifications refusées par le serveur (droits, contrainte) : on montre pourquoi et on peut revenir à la version du serveur.
const NOMS_TABLES = { comptes: 'Compte', contacts: 'Contact', contrats: 'Contrat', interactions: 'Échange', rdv: 'Rendez-vous', relances: 'Relance', opportunites: 'Affaire', tournees: 'Tournée', simulations: 'Simulation', parametres: 'Paramètre', profils: 'Profil' };
const refusHTML = () => { const l = C.etat().refusees || [];
  return `<h2>Modifications refusées</h2><p class="sub">Le serveur les a refusées : elles restent sur ce poste tant que tu ne les annules pas.</p>
  ${l.map(r => { const ligne = St().ligne(r.table, r.ligne_id), nom = ligne && (ligne.nom || ligne.titre || ligne.motif || ligne.objet) || '';
    return `<div class="refus"><b>${esc(NOMS_TABLES[r.table] || r.table)}${nom ? ' : ' + esc(nom) : ''}</b><small class="sub">${r.operation === 'insert' ? 'Création' : 'Modification'} de ${esc(Object.keys(r.donnees || {}).filter(k => k !== 'id').join(', ') || 'la ligne')}</small><span>${esc(r.message)}</span>
    <div class="acts"><button class="btn sm" data-annuler="${esc(r.id)}">Annuler la modification</button></div></div>`; }).join('') || '<p class="empty">Aucune modification refusée.</p>'}
  <div class="acts"><button class="btn" data-close>Fermer</button></div>`; };

// ---------- Barre du haut et coquille ----------
const menuHTML = me => {
  const demo = C.estDemo(), e = C.etat(), aal1 = !demo && C.mfaExigee(e.profil) && e.aal !== 'aal2';
  return `<div class="menu" id="menu"><div><b>${esc(me.nom)}</b><br><small class="sub">${esc(me.role)}, secteur ${esc(me.secteur)}</small>${!demo && me.email ? `<br><small class="sub">${esc(me.email)}</small>` : ''}</div>
    ${demo ? `<div class="demo"><label class="f">Voir la démo en tant que<select id="as">${D.equipe.filter(u => u.statut === 'actif').map(u => `<option value="${esc(u.id)}" ${u.id === S.as ? 'selected' : ''}>${esc(u.nom)} (${esc(u.role.toLowerCase())})</option>`).join('')}</select></label>
      <button class="btn" id="demoraz">${C.icon('refresh')}Remettre la démo à zéro</button></div>` : ''}
    ${aal1 ? `<button class="btn" id="mfa">${C.icon('cadenas')}Double authentification</button>` : ''}
    ${!demo && !window.Natif.estMobile ? `<button class="btn" id="ouvrirtel">${C.icon('qr')}Ouvrir sur mon téléphone</button>` : ''}
    <button class="btn" id="reglages">${C.icon('admin')}Mes réglages</button>
    ${window.Maj ? window.Maj.menuHTML() : ''}
    ${!demo ? `<button class="btn" id="effposte">${C.icon('refresh')}Effacer les données de ce poste</button>` : ''}
    <button class="btn" id="logout">${demo ? 'Quitter la démonstration' : 'Se déconnecter'}</button></div>`;
};
C.topbar = () => {
  const el = $('#top'); if (!el) return;
  const me = C.me();
  const ici = (location.hash.slice(1) || 'accueil') === 'assistant';
  el.innerHTML = `<a class="brand" href="#accueil" aria-label="Co'Pro, ma journée">${C.marque()}<span>Co'Pro</span></a>
    <div class="search ${S.find ? 'open' : ''}">${C.icon('search')}<input id="recherche" type="search" placeholder="Mairie, contact, ville… (Ctrl+K)" value="${esc(S.q)}" aria-label="Rechercher" autocomplete="off"></div>
    ${syncHTML()}
    ${window.Maj ? window.Maj.pastilleHTML() : ''}
    <button class="ib" id="searchbtn" aria-label="Rechercher" aria-expanded="${S.find}">${C.icon('search')}</button>

    ${C.themeBtn()}
    <button class="avatar" id="me" aria-label="Mon compte : ${esc(me.nom)}" aria-expanded="${S.menu}">${esc(ini(me.nom))}</button>
    ${S.menu ? menuHTML(me) : ''}`;
  const fab = $('#fabia'); if (fab) fab.hidden = ici;
};

// Barre de gauche réduite aux icônes : réglage de ce poste, gardé d'une ouverture à l'autre.
const barreReduite = () => { try { return localStorage.getItem('copro:barre') === 'reduite'; } catch (e) { return false; } };
const boutonBarre = r => `<button type="button" class="replier" id="replier" aria-expanded="${!r}" aria-label="${r ? 'Afficher les noms des écrans' : 'Réduire la barre'}" title="${r ? 'Afficher les noms des écrans' : 'Réduire la barre'}">${C.icon(r ? 'deplier' : 'replier')}<span>Réduire la barre</span></button>`;
C.shell = () => {
  let g = '';
  const nav = ROUTES.filter(r => !r.admin || C.isAdmin()).map(r => { const h = r.g !== g ? `<div class="grp">${r.g}</div>` : ''; g = r.g; return h + `<a href="#${r.id}" data-r="${r.id}" title="${r.l}" aria-label="${r.l}">${C.icon(r.id)}<span>${r.l}</span></a>`; }).join('');
  const tabs = TABS.map(id => `<a href="#${id}" data-r="${id}">${C.icon(id)}<span>${ROUTES.find(r => r.id === id).s}</span></a>`).join('');
  const r = barreReduite();
  $('#root').innerHTML = `<div class="app${r ? ' replie' : ''}"><aside class="side"><a class="brand" href="#accueil" aria-label="Co'Pro, ma journée">${C.marque(34)}<span>Co'Pro</span></a>
    <nav class="nav" aria-label="Navigation">${nav}</nav><div class="side-bas"><div class="foot">${C.estDemo() ? 'Démonstration, données fictives' : 'Données de ton équipe'}</div>${boutonBarre(r)}</div></aside>
    <div class="main"><header class="top" id="top"></header><main class="view" id="view"></main></div></div>
    <nav class="tabbar" aria-label="Navigation rapide">${tabs}<button type="button" id="plus" aria-label="Autres écrans">${C.icon('plus')}<span>Plus</span></button></nav>
    <a class="fab-ia" id="fabia" href="#assistant" aria-label="Ouvrir l'assistant" title="Assistant">${C.icon('assistant')}</a>`;
  C.topbar();
};

// Administrateur, ou visibilité plus large que son portefeuille, sans double authentification dans cette session :
// droits de commercial sur son seul portefeuille, bandeau pour la valider.
const bandeau = () => { const e = C.etat();
  if (C.estDemo() || !C.mfaExigee(e.profil) || e.aal === 'aal2') return '';
  const pour = e.profil.role === 'admin' ? "retrouver les droits d'administrateur" : "voir les comptes de l'équipe";
  return `<div class="bandeau" role="status">${C.icon('cadenas')}<span class="t">Valide ta double authentification pour ${pour}.</span><button class="btn sm pri" id="mfavalider">Valider</button></div>`; };
const VIDE = { fiche: ['Fiche de prospection', 'La fiche se remplit pour un de tes comptes.'], phoning: ['Phoning', "Tes sessions d'appels, pour enchaîner les prospects sans rappeler les mêmes."], simulateur: ['Simulateur', "Le simulateur chiffre une offre pour un de tes comptes."] };
const ecranVide = id => `<div class="head"><div><h1>${VIDE[id][0]}</h1><p>${VIDE[id][1]}</p></div></div><section class="card"><p class="empty">Aucun compte pour le moment : importe ton fichier Excel ou attends la fin de la première synchronisation.</p><div class="acts"><button class="btn" data-go="import">${C.icon('import')}Importer un Excel</button></div></section>`;

C.render = () => {
  C.hideTip();
  const auj = new Date(); if (O.jourISO(auj) !== O.jourISO(now)) { now = auj; C.reconstruire(); } else now = auj;
  if (!S.logged) { C.screens.connexion.render(); return; }
  let id = location.hash.slice(1) || 'accueil';
  if (!C.screens[id] || id === 'connexion' || (id === 'admin' && !C.isAdmin())) id = 'accueil';
  if (id === 'compte' && !C.compte(S.compte)) id = 'portefeuille';
  if (!$('#view')) C.shell();
  const actif = id === 'compte' ? 'portefeuille' : id;
  document.querySelectorAll('[data-r]').forEach(a => a.dataset.r === actif ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#plus').classList.toggle('on', !TABS.includes(actif));
  C.topbar();
  Object.values(C.figs).forEach(o => o.disconnect()); C.figs = {};
  const vide = VIDE[id] && !C.compteDefaut();
  let html;
  try { html = vide ? ecranVide(id) : C.screens[id].render(); } catch (err) {
    console.error(err);
    html = `<section class="card"><p class="empty">Cet écran n'a pas pu s'afficher. Recharge l'appli ; si ça recommence, préviens l'administrateur.</p></section>`;
  }
  // Même écran redessiné (synchronisation, fin d'une réponse, panneau ouvert…) : on garde la position et pas d'animation
  // d'entrée ; nouvel écran : en haut de page.
  const cle = id + '|' + (id === 'compte' ? S.compte : ''), meme = cle === dernierEcran, y = window.scrollY, de = document.documentElement; dernierEcran = cle;
  // Lus par les écrans (assistant) : suivre la fin du fil seulement à l'ouverture ou si on y était déjà.
  C.memeEcran = meme; C.etaitEnBas = meme && innerHeight + y >= de.scrollHeight - 48;
  $('#view').innerHTML = `${bandeau()}<div class="${meme ? '' : 'fade'}">${html}</div>`; window.scrollTo(0, meme ? y : 0);
  if (!vide && C.screens[id].after) { try { C.screens[id].after(); } catch (err) { console.error(err); } }
};

// ---------- Ouverture, mise à jour et fermeture de la session de travail ----------
C.reconstruire = () => { if (!St() || !St().pret) return; window.Vue.construire({ utilisateurId: S.as }); S.pageTournee = D.pageTournee; };
// Nouveau rendu après un changement de données, sans déranger : pas pendant une saisie, une fenêtre ouverte ou un glisser.
let reprise = null;
const occupe = () => { const a = document.activeElement;
  return !$('#modal').hidden || !!document.querySelector('.drag') || !!(a && a.matches && a.matches('input,select,textarea,[contenteditable="true"]') && a.closest('#view,#top')); };
C.rafraichir = () => {
  clearTimeout(reprise);
  if (!S.logged) return;
  if (occupe()) { reprise = setTimeout(C.rafraichir, 2000); return; }
  const y = window.scrollY; C.render(); const f = $('#view > .fade'); if (f) f.classList.remove('fade'); window.scrollTo(0, y);
};
const surChange = O.antiRebond(() => { if (!S.logged) return; C.reconstruire(); C.rafraichir(); }, 200);
const surEtat = e => {
  etat = e; S.offline = e.enLigne === false; S.pending = e.enAttente || 0;
  C.majSync();
  if (S.logged && !!e.admin !== adminAvant) { adminAvant = !!e.admin; C.shell(); C.render(); }
  else if (S.logged && C.attenteDonnees && (e.derniereSynchro || e.enLigne === false)) C.rafraichir(); // première synchronisation finie
};
let branche = false;
// Appelé par connexion.js une fois le Store démarré pour cet utilisateur.
C.ouvrir = id => {
  if (!branche) { St().on('change', surChange); St().on('etat', surEtat); branche = true; }
  etat = St().etat(); adminAvant = !!etat.admin; S.offline = etat.enLigne === false;
  S.as = String(id); S.logged = true; S.menu = false;
  C.reconstruire(); C.shell(); C.render();
  if (window.Maj) window.Maj.demarrer();
  if (C.suivi) C.suivi.demarrerRappels();
};
// Fin de session : l'état de l'interface lié à l'utilisateur est oublié.
C.fermer = () => {
  S.logged = false; S.menu = false; S.as = null; S.q = ''; S.compte = null; S.A = {}; S.sec = 0; S.find = false;
  ['ficheCompte', 'simCompte', 'tourPour', 'tourOpti', 'autour', 'askPrompt', 'csv', 'csvNom', 'csvLignes', 'impEtat', 'impP', 'impMsg'].forEach(k => { delete S[k]; });
  S.ia = {}; S.chat = { msgs: [], titre: '' }; S.chatPj = []; S.chatDocs = {}; S.sims = {}; S.simImport = null; S.impEtape = 0;
  etat = null; C.close(); window.Vue.vider();
  if (window.Maj) window.Maj.arreter();
  if (C.suivi) C.suivi.arreterRappels();
};

// ---------- Événements ----------
// Les formulaires ne partent jamais vers une adresse : chaque écran traite son envoi.
document.addEventListener('submit', e => e.preventDefault());
// Liens externes : https, tel:, callto: et mailto: seulement, ouverts par le système.
// Exception : le téléchargement préparé par Natif.enregistrerFichier dans le navigateur
// (lien « download » vers un blob de cette page).
// Numéros de téléphone : le clic part vers le logiciel d'appel choisi sur ce poste (réglage local
// « telephonie ») : lien tel: (appelé directement par 3CX s'il est installé, voir Natif.appeler ; sinon l'appli
// de téléphone), callto: (ancienne application 3CX) ou client web 3CX ouvert sur le numéro (adresse https
// du serveur 3CX).
const MODES_TEL = ['tel', 'callto', 'web'];
// Ce que 3CX a fait du numéro (src-tauri/src/appel.rs).
const DE_3CX = { appel: 'Appel lancé dans 3CX', affiche: 'Numéro affiché dans 3CX : appuie sur le bouton vert pour appeler', occupe: "3CX est déjà en communication : raccroche avant d'appeler" };
C.telephonie = () => {
  const t = (window.Store && window.Store.pret && window.Store.local.lire('telephonie')) || {};
  return { mode: MODES_TEL.includes(t.mode) ? t.mode : 'tel', adresse: typeof t.adresse === 'string' && /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(t.adresse) ? t.adresse : '' };
};
C.adresse3cx = v => {
  let s = String(v || '').trim(); if (!s) return '';
  if (!/^[a-z]+:\/\//i.test(s)) s = 'https://' + s;
  let u; try { u = new URL(s); } catch (e) { return null; }
  return u.protocol === 'https:' && !u.username && !u.password && /^[a-z0-9.-]+$/i.test(u.hostname) && u.hostname.includes('.') ? u.origin : null;
};
C.lienAppel = h => {
  const m = /^(?:tel|callto):(.*)$/i.exec(String(h || '')); if (!m) return h;
  let n = m[1]; try { n = decodeURIComponent(n); } catch (e) { /* tel brut */ }
  n = n.replace(/[^\d+]/g, ''); if (!/\d/.test(n)) return h;
  const t = C.telephonie();
  if (t.mode === 'callto') return 'callto:' + n;
  if (t.mode === 'web' && t.adresse) return `${t.adresse}/webclient/#/call?phone=${encodeURIComponent(n)}`;
  return 'tel:' + n;
};
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
  const h = a.getAttribute('href') || '';
  if (a.hasAttribute('download') && h.startsWith(`blob:${location.origin}/`)) return;
  if (window.Natif.lienAutorise(h)) { e.preventDefault(); window.Natif.appeler(C.lienAppel(h), () => C.toast('3CX appelle…')).then(r => { if (DE_3CX[r]) C.toast(DE_3CX[r]); }).catch(err => C.toast(err.message || String(err))); }
  else if (/^[a-z][a-z0-9+.-]*:/i.test(h)) { e.preventDefault(); C.toast('Lien refusé : seuls les liens https, tel:, callto: et mailto: sont ouverts'); }
}, true);
document.addEventListener('click', e => {
  if (S.menu && !e.target.closest('#menu,#me')) { S.menu = false; C.topbar(); }
  const t = e.target.closest('[id],[data-close],[data-go],[data-compte],[data-annuler]'); if (!t) return;
  if (t.id === 'sync') {
    const ee = C.etat();
    if (C.estDemo()) { St().simulerHorsLigne(ee.enLigne !== false).then(() => { if (ee.enLigne === false) C.toast('Réseau retrouvé'); }); }
    else if ((ee.refusees || []).length) C.modal(refusHTML());
    else if (ee.enLigne === false || navigator.onLine === false) C.toast('Hors connexion : tes modifications partiront au retour du réseau');
    else { C.toast('Synchronisation…'); St().synchroniser().then(() => { const n = C.etat(); C.toast(n.erreur ? n.erreur : n.enLigne === false ? 'Hors connexion : envoi au retour du réseau' : 'Synchronisé'); }).catch(err => C.toast(err && err.message ? err.message : 'Synchronisation impossible')); }
  }
  if (t.dataset.annuler) { St().annuler(Number(t.dataset.annuler) || t.dataset.annuler).then(ok => { C.toast(ok ? 'Modification annulée : version du serveur rétablie' : 'Déjà traitée'); if ((C.etat().refusees || []).length) C.modal(refusHTML()); else C.close(); })
    .catch(err => C.toast(err.message)); }
  if (t.id === 'me') { S.menu = !S.menu; C.topbar(); if (S.menu) { const f = $('#menu select, #menu button'); if (f) f.focus(); } }
  if (t.id === 'theme') { S.theme = C.dark() ? 'light' : 'dark'; document.documentElement.dataset.theme = S.theme; $('#theme').outerHTML = C.themeBtn(); $('#theme').focus(); }
  if (t.id === 'searchbtn') { S.find = !S.find; C.topbar(); if (S.find) $('#recherche').focus(); }
  if (t.id === 'replier') { const r = !barreReduite(); try { localStorage.setItem('copro:barre', r ? 'reduite' : 'complete'); } catch (e) { /* stockage interdit : pour cette fois */ } const a = $('.app'); if (a) a.classList.toggle('replie', r); t.outerHTML = boutonBarre(r); const b = $('#replier'); if (b) b.focus(); }
  if (t.id === 'demoraz') { S.menu = false; St().reinitialiserDemo().then(() => { C.toast('Démonstration remise à zéro'); }); }
  if (t.id === 'mfa' || t.id === 'mfavalider') { S.menu = false; C.topbar(); window.Connexion.mfa(); }
  if (t.id === 'ouvrirtel') { S.menu = false; C.topbar(); window.Connexion.telephone(); }
  if (t.id === 'logout') {
    const n = C.etat().enAttente || 0;
    if (!C.estDemo() && n) C.modal(`<h2>Te déconnecter ?</h2><p>${n} modification${n > 1 ? 's attendent' : ' attend'} encore le réseau. Elle${n > 1 ? 's restent' : ' reste'} sur ce poste et partir${n > 1 ? 'ont' : 'a'} à ta prochaine connexion avec ce compte.</p>
      <div class="acts"><button class="btn pri" id="logoutok">Me déconnecter</button><button class="btn" data-close>Rester connecté</button></div>`);
    else window.Connexion.deconnecter();
  }
  if (t.id === 'logoutok') window.Connexion.deconnecter();
  if (t.id === 'effposte') {
    S.menu = false; C.topbar();
    const n = C.etat().enAttente || 0;
    C.modal(`<h2>Effacer les données de ce poste ?</h2><p>Co'Pro efface sa copie locale (comptes, fiches, tournées, réglages de ce poste) et tes conversations avec l’assistant (gardées seulement ici), puis recharge depuis le serveur tout ce qui s'y trouve encore. Rien n'est effacé sur le serveur, et tu restes connecté.</p>
      ${n ? `<div class="alerte warn">${C.icon('alerte')}<span>${n} modification${n > 1 ? 's' : ''} pas encore envoyée${n > 1 ? 's' : ''} ser${n > 1 ? 'ont perdues' : 'a perdue'}. Mieux vaut attendre le réseau.</span></div>` : ''}
      <div class="acts"><button class="btn iadanger" id="effposteok">Effacer et recharger</button><button class="btn" data-close>Annuler</button></div>`);
  }
  if (t.id === 'effposteok') { t.disabled = true; Promise.resolve().then(() => St().effacer()).then(() => { C.close(); C.go('accueil'); C.toast('Données de ce poste effacées : rechargement depuis le serveur'); return St().synchroniser(); }, err => { t.disabled = false; C.toast(`Effacement impossible : ${err.message || err}`); }); }
  if (t.id === 'plus') C.modal(`<h2>Autres écrans</h2><nav class="links" aria-label="Autres écrans">${ROUTES.filter(r => !TABS.includes(r.id) && (!r.admin || C.isAdmin())).sort((a, b) => ORDRE_PLUS.indexOf(a.id) - ORDRE_PLUS.indexOf(b.id)).map(r => `<a href="#${r.id}">${C.icon(r.id)}<span>${r.l}</span></a>`).join('')}</nav>`);
  if (t.hasAttribute('data-close') || t.id === 'modal') C.close();
  if (t.dataset.go) { e.preventDefault(); C.go(t.dataset.go); }
  if (t.dataset.compte && !e.target.closest('select,input,label.sel')) { e.preventDefault(); S.compte = t.dataset.compte; const deja = location.hash === '#compte'; C.go('compte'); if (deja) C.render(); }
});
document.addEventListener('change', e => { if (e.target.id === 'as') { S.as = e.target.value; S.menu = false; St().changerUtilisateurDemo(S.as); C.reconstruire(); C.shell(); C.render(); } });
document.addEventListener('input', e => { if (e.target.id === 'recherche') { S.q = e.target.value; if ((location.hash || '#accueil') !== '#portefeuille') C.go('portefeuille'); else C.renderList && C.renderList(); } });
document.addEventListener('input', e => { if (e.target.id === 'pf_q') { S.q = e.target.value; const r = $('#recherche'); if (r) r.value = S.q; if (C.renderList) C.renderList(); } });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('#modal').hidden) C.close();
  else if (S.menu) { S.menu = false; C.topbar(); $('#me').focus(); }
  else if (S.find) { S.find = false; C.topbar(); $('#searchbtn').focus(); }
});
window.addEventListener('hashchange', () => { C.close(); C.render(); });
C.start = () => { window.Connexion.demarrer().catch(err => { console.error(err); window.Connexion.afficher('erreur', { message: err.message }); }); };
}
