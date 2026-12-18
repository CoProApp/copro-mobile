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
  const sig = jour(f.date, 'La date de signature prévue'); if (sig) ligne.date_signature_prevue = sig;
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
// Rôles et visibilité. Le directeur voit d'office toute l'équipe et peut modifier ; un commercial voit son
// portefeuille, ou en plus celui de collègues choisis (lecture seule sauf case cochée). L'administrateur voit tout.
P.ROLES = { commercial: 'Commercial', directeur: 'Directeur', admin: 'Administrateur' };
P.VISIBILITES = { portefeuille: 'Son portefeuille', choix: 'Des collègues choisis', equipe: "Toute l'équipe" };
P.visibiliteParDefaut = role => (role === 'commercial' ? { visibilite: 'portefeuille', modifie: false } : { visibilite: 'equipe', modifie: true });
// Résumé d'une ligne de profil, pour le tableau des utilisateurs.
P.resumeVisibilite = p => { if (!p) return '';
  if (p.role === 'admin') return 'Tout, modifie tout';
  const v = p.visibilite || 'portefeuille', n = (p.voit || []).length, mod = p.modifie_visibles ? ', modifie' : ', lecture seule';
  return v === 'equipe' ? `Toute l'équipe${mod}` : v === 'choix' && n ? `${pl(n, 'collègue')}${mod}` : 'Son portefeuille'; };
// f : { nom (« Présenté par » des offres), role, visibilite, voit (identifiants), modifie (booléen), secteur, quota (plafond IA en dollars, vide = défaut),
// objectif (€ par mois, vide = défaut) }.
P.modifierProfil = async (id, f = {}) => {
  exigerAdmin(); const p = profil(id), l = { id: String(p.id) };
  if ('nom' in f) {
    const n = texte(f.nom, 120) || '';
    if (!n && p.nom_complet) throw erreur('Indique le prénom et le nom : ils figurent sur les offres.');
    if (n !== (p.nom_complet || '')) l.nom_complet = n;
  }
  if ('role' in f && f.role !== p.role) {
    if (!P.ROLES[f.role]) throw erreur('Rôle inconnu.');
    if (String(p.id) === droits().moi) throw erreur('Ton propre rôle se change par un autre administrateur.');
    l.role = f.role;
  }
  if ('visibilite' in f) {
    if (!P.VISIBILITES[f.visibilite]) throw erreur('Visibilité inconnue.');
    const connus = new Set(St().lignes('profils').map(x => String(x.id)));
    const voit = f.visibilite === 'choix' ? [...new Set((f.voit || []).map(String))].filter(x => x !== String(p.id) && connus.has(x)).sort() : [];
    if (f.visibilite === 'choix' && !voit.length) throw erreur('Coche au moins un collègue, ou choisis « Son portefeuille ».');
    if (f.visibilite !== (p.visibilite || 'portefeuille')) l.visibilite = f.visibilite;
    if (voit.join(',') !== (p.voit || []).map(String).sort().join(',')) l.voit = voit;
  }
  if ('modifie' in f && !!f.modifie !== !!p.modifie_visibles) l.modifie_visibles = !!f.modifie;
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
  marge_cible: "Marge visée sur le prix d'achat, en %", questionnaire: "Fiche de prospection : sections et questions (sans les conditions d'affichage)",
  logo: 'Logo en tête des documents remis au client : { image: PNG en data URL, 600 x 200 px au plus }',
  marches: "Appels d'offres : départements suivis sur le BOAMP et dernière recherche",
  societe: 'Société : nom, présentation, coordonnées, sur les documents remis au client',
  logos: 'Logos du bandeau des documents (marques, partenaires) : { images: [{ image: PNG en data URL, nom }] }',
  rachat: 'Rachat de contrat : pénalité par défaut, en % des loyers restants (penalite_pct)',
  offre_modele: "Modèle des offres : textes, partenaires, références, fiches des machines ; lots : réglages qui portent ses images" };
const LOT_OFFRE = /^offre_images_\d{1,2}$/, descriptionDe = cle => PARAMS[cle] || (LOT_OFFRE.test(cle) ? "Images du modèle des offres (PNG ou JPEG en data URL), préparées par l'import du modèle" : undefined);
P.param = cle => { const l = St().ligne('parametres', cle); return l && !l.deleted_at ? O.copie(l.valeur) : null; };
// Logo : PNG redessiné dans l'appli (jamais l'image d'origine, donc ni script SVG ni métadonnées), 400 Ko au plus.
const LOGO = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/, LOGO_MAX = 400000;
P.logo = () => { const l = St().ligne('parametres', 'logo'), v = l && !l.deleted_at && l.valeur && typeof l.valeur === 'object' ? l.valeur.image : null;
  return typeof v === 'string' && v.length <= LOGO_MAX && LOGO.test(v) ? v : null; };
P.definirLogo = async image => {
  if (image == null) return ecrireParam('logo', {});
  if (typeof image !== 'string' || image.length > LOGO_MAX || !LOGO.test(image)) throw erreur('Logo illisible : choisis une image PNG, JPEG, WebP ou SVG.');
  return ecrireParam('logo', { image, maj: O.jourISO() });
};
// Image choisie -> PNG d'au plus 600 x 200 px.
P.preparerLogo = (fichier, o = {}) => new Promise((ok, ko) => { const W = o.w || 600, H = o.h || 200, MAX = o.max || LOGO_MAX;
  if (!fichier) return ko(erreur('Aucun fichier choisi.'));
  if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(fichier.type || '')) return ko(erreur('Choisis une image PNG, JPEG, WebP ou SVG.'));
  if (fichier.size > 5e6) return ko(erreur('Image trop lourde : 5 Mo au plus.'));
  const url = URL.createObjectURL(fichier), img = new Image();
  const fin = () => URL.revokeObjectURL(url);
  img.onload = () => {
    try {
      const w0 = img.naturalWidth || W, h0 = img.naturalHeight || H, k = Math.min(1, W / w0, H / h0), cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      const d = cv.toDataURL('image/png'); fin();
      if (d.length > MAX) return ko(erreur('Logo trop détaillé : essaie une image plus simple.'));
      ok(d);
    } catch (e) { fin(); ko(erreur('Image illisible.')); }
  };
  img.onerror = () => { fin(); ko(erreur('Image illisible.')); };
  img.src = url;
});
// En-tête des documents remis au client : le logo s'il est réglé ; sinon rien (le cadre « Ta société » reste en démonstration).
C.logoHTML = () => { const l = P.logo(); return l ? `<img class="logo-doc" src="${l}" alt="">` : C.estDemo() ? '<span class="logo-ste" title="Logo de ta société, réglé dans Administration">Ta société</span>' : ''; };
// Logos du bandeau (marques, partenaires) : PNG redessinés comme le logo principal, plus petits, 8 au plus.
const LOGOS_MAX = 8, BANDE = { w: 360, h: 120, max: 150000 };
P.logosBande = () => { const v = objet(P.param('logos')), L = Array.isArray(v.images) ? v.images : [];
  return L.filter(x => x && typeof x.image === 'string' && x.image.length <= LOGO_MAX && LOGO.test(x.image)).slice(0, LOGOS_MAX).map(x => ({ image: x.image, nom: texte(x.nom, 80) || '' })); };
P.ajouterLogos = async liste => {
  const L = P.logosBande(), n = (liste || []).filter(x => x && typeof x.image === 'string' && x.image.length <= LOGO_MAX && LOGO.test(x.image)).map(x => ({ image: x.image, nom: texte(x.nom, 80) || '' }));
  if (!n.length) throw erreur('Logo illisible : choisis une image PNG, JPEG, WebP ou SVG.');
  if (L.length + n.length > LOGOS_MAX) throw erreur(`${LOGOS_MAX} logos au plus dans le bandeau : retire-en d'abord.`);
  return ecrireParam('logos', { images: [...L, ...n] }); };
P.retirerLogo = async i => { const L = P.logosBande(); if (!(i >= 0 && i < L.length)) return null; L.splice(i, 1); return ecrireParam('logos', { images: L }); };
P.preparerLogoBande = fichier => P.preparerLogo(fichier, BANDE);
C.logos = () => ({ principal: P.logo(), autres: P.logosBande().map(x => x.image) });
// 'tete' : le logo principal (comme C.logoHTML) ; 'bande' : les autres logos, ou rien ; sans argument : les deux.
C.logosHTML = partie => { const b = P.logosBande(), bande = b.length ? `<div class="logos-bande">${b.map(x => `<img src="${x.image}" alt="${esc(x.nom)}">`).join('')}</div>` : '';
  return partie === 'tete' ? C.logoHTML() : partie === 'bande' ? bande : C.logoHTML() + bande; };
// Société : nom, présentation et coordonnées des documents remis au client. Toujours des chaînes ('' si non réglé) ;
// sans adresse propre, celle de l'agence. Présentation : paragraphes séparés par une ligne vide.
const SOC = { nom: 80, presentation: 3000, adresse: 200, cp: 10, ville: 120, telephone: 30, email: 120, site: 200, siret: 20 };
const paragraphes = (v, max) => (vide(v) ? '' : String(v).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max));
const champSoc = (k, v) => (k === 'presentation' ? paragraphes(v, SOC[k]) : texte(v, SOC[k]) || '');
P.societe = () => { const v = objet(P.param('societe')), a = objet(P.param('agence')), r = {};
  Object.keys(SOC).forEach(k => { r[k] = champSoc(k, v[k]); });
  if (!r.adresse && !r.cp && !r.ville) ['adresse', 'cp', 'ville'].forEach(k => { r[k] = champSoc(k, a[k]); });
  return r; };
P.definirSociete = async champs => {
  const v = objet(P.param('societe')), r = {};
  Object.keys(SOC).forEach(k => { const x = champSoc(k, champs && k in champs ? champs[k] : v[k]); if (x) r[k] = x; });
  if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(r.email)) throw erreur('Adresse e-mail invalide.', 'email');
  if (r.telephone && !/^\+?[\d .()-]{6,}$/.test(r.telephone)) throw erreur('Numéro de téléphone invalide.', 'telephone');
  if (r.siret) { const d = r.siret.replace(/\s/g, ''); if (!/^\d{14}$/.test(d)) throw erreur('Le SIRET compte 14 chiffres.', 'siret'); r.siret = d; }
  if (r.site && !/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(r.site)) throw erreur('Adresse du site invalide.', 'site');
  if (r.cp && !/^\d{5}$/.test(r.cp)) throw erreur('Code postal sur 5 chiffres.', 'cp');
  return ecrireParam('societe', r); };
C.societe = () => P.societe();
// Rachat de contrat : pénalité proposée par défaut (en % des loyers restants), null si non réglée.
P.penaliteRachat = () => { const v = objet(P.param('rachat')).penalite_pct; return v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };
P.definirPenaliteRachat = async v => { const ancien = objet(P.param('rachat')), r = { ...ancien };
  if (vide(v)) delete r.penalite_pct;
  else { const n = Number(String(v).replace(',', '.')); if (!Number.isFinite(n) || n < -50 || n > 100) throw erreur('Pénalité entre −50 % et 100 %.', 'penrachat'); r.penalite_pct = Math.round(n * 100) / 100; }
  return ecrireParam('rachat', r); };
const ecrireParam = async (cle, valeur) => {
  exigerAdmin();
  const avant = St().ligne('parametres', cle);
  if (avant && !avant.deleted_at && O.memeValeur(avant.valeur, valeur)) return avant;
  return St().enregistrer('parametres', { cle, valeur, description: descriptionDe(cle), deleted_at: null });
};
// Modèle des offres (voir js/offre.js) : les lots d'images d'abord, puis le modèle qui les cite. Tant qu'il n'est pas écrit,
// l'ancien reste en place ; les lots en trop sont vidés à la fin.
P.definirModeleOffre = async (modele, lots) => {
  exigerAdmin();
  if (!modele || typeof modele !== 'object' || !Array.isArray(lots) || lots.length > window.Offre.LOTS_MAX) throw erreur("Modèle d'offre illisible.");
  const ancien = objet(P.param('offre_modele')), avant = (Array.isArray(ancien.lots) ? ancien.lots : []).filter(k => LOT_OFFRE.test(k));
  // Numéros libres : on n'écrit jamais par-dessus les images du modèle en place.
  const cles = []; for (let i = 1; cles.length < lots.length; i++) if (!avant.includes('offre_images_' + i)) cles.push('offre_images_' + i);
  for (let i = 0; i < lots.length; i++) await ecrireParam(cles[i], { images: lots[i] });
  const r = await ecrireParam('offre_modele', { ...modele, lots: cles, le: O.jourISO() });
  for (const k of avant) await ecrireParam(k, {});
  return r; };
P.retirerModeleOffre = async () => { exigerAdmin(); const v = objet(P.param('offre_modele')), r = await ecrireParam('offre_modele', {});
  for (const k of (Array.isArray(v.lots) ? v.lots : []).filter(x => LOT_OFFRE.test(x))) await ecrireParam(k, {});
  return r; };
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

// ---------- Appels d'offres (administrateur) : import du BOAMP et saisie à la main ----------
// Paramètre « marches » : { departements: ['88', …], derniere: date ISO, vus, retenus }.
const deptDuCp = cp => { const s = String(cp || ''); if (/^20\d{3}$/.test(s)) return +s < 20200 ? '2A' : '2B'; return /^97/.test(s) ? s.slice(0, 3) : s.slice(0, 2); };
P.suiviMarches = () => {
  const v = objet(P.param('marches')), B = window.Boamp, deps = B ? B.departements(v.departements || []) : [];
  const derniere = typeof v.derniere === 'string' && !isNaN(Date.parse(v.derniere)) ? v.derniere : null;
  // Proposés par défaut : le département de l'agence (paramètre, sinon adresse affichée).
  const cp = objet(P.param('agence')).cp || ((window.D && D.agence && /\b(\d{5})\b/.exec(D.agence.adresse || '')) || [])[1];
  return { departements: deps, proposes: deps.length || !B ? deps : B.departements(deptDuCp(cp)), derniere,
    retenus: Number.isFinite(Number(v.retenus)) ? Number(v.retenus) : null };
};
const cleMarche = l => `${l.source}|${l.reference}`;
const MAJ_MARCHE = ['titre', 'acheteur_nom', 'acheteur_siret', 'type_procedure', 'metier', 'date_limite', 'url'];
// Avis ouverts du BOAMP sur nos métiers : ajoutés, ou mis à jour (rectificatif, date repoussée). Un avis retiré ne revient pas.
P.importerBoamp = async deps => {
  exigerAdmin();
  const B = window.Boamp;
  if (!B) throw erreur('Recherche BOAMP indisponible.');
  const d = B.departements(deps);
  if (!d.length) throw erreur('Indique au moins un département suivi (par exemple 88).', 'departements');
  let r;
  try { r = await B.chercher(d); } catch (e) { if (e && e.name === 'AbortError') throw e; throw erreur(e.message); }
  const connus = new Map(St().toutes('marches').map(l => [cleMarche(l), l]));
  let nouveaux = 0, maj = 0;
  for (const l of r.lignes) {
    const a = connus.get(cleMarche(l));
    if (!a) { await St().enregistrer('marches', l); nouveaux++; continue; }
    if (a.deleted_at) continue;
    const champs = {};
    MAJ_MARCHE.forEach(k => { if (l[k] == null) return; if (k === 'date_limite' ? Date.parse(a[k]) !== Date.parse(l[k]) : !O.memeValeur(a[k], l[k])) champs[k] = l[k]; });
    if (Object.keys(champs).length) { await St().enregistrer('marches', { id: a.id, ...champs }); maj++; }
  }
  await ecrireParam('marches', { departements: d, derniere: new Date().toISOString(), vus: r.vus, retenus: r.lignes.length });
  return { vus: r.vus, retenus: r.lignes.length, nouveaux, maj };
};
// Consultation repérée hors du BOAMP (plateforme, courrier, relation), créée à la main : f = { titre, acheteur, date, heure, metier, source, procedure, montant, url, siret, reference }.
// Chacun crée, corrige et retire les siennes ; l'administrateur, toutes. Un avis du BOAMP ne se corrige pas : la veille le tient à jour.
P.peutMarche = l => { const d = droits(); return !!l && (d.admin || (l.source !== 'boamp' && !!d.moi && String(l.created_by || '') === d.moi)); };
const champsMarche = f => {
  const titre = texte(f.titre, 500), acheteur = texte(f.acheteur, 200);
  if (!acheteur) throw erreur('Acheteur manquant.', 'acheteur');
  if (!titre) throw erreur('Objet du marché manquant.', 'titre');
  const j = jour(f.date, 'Date limite');
  if (!j) throw erreur('Date limite de réponse manquante.', 'date');
  const h = vide(f.heure) ? '12:00' : String(f.heure).trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(h)) throw erreur('Heure limite illisible.', 'heure');
  const [a, m, jj] = j.split('-').map(Number), [hh, mi] = h.split(':').map(Number), limite = new Date(a, m - 1, jj, hh, mi);
  if (limite.getTime() <= Date.now()) throw erreur('La date limite est déjà passée.', 'date');
  let url = null;
  if (!vide(f.url)) {
    let u; try { u = new URL(String(f.url).trim()); } catch (e) { throw erreur('Lien de la consultation illisible.', 'url'); }
    if (u.protocol !== 'https:' || u.username || u.password) throw erreur('Le lien de la consultation doit commencer par https://.', 'url');
    url = u.href;
  }
  const siret = vide(f.siret) ? null : String(f.siret).replace(/\s/g, '');
  if (siret && !/^\d{14}$/.test(siret)) throw erreur("SIRET de l'acheteur : 14 chiffres.", 'siret');
  return { source: ['profil_acheteur', 'autre'].includes(f.source) ? f.source : 'autre', titre, acheteur_nom: acheteur, acheteur_siret: siret, type_procedure: texte(f.procedure, 120),
    metier: METIERS_BASE.includes(f.metier) ? f.metier : codeMetier(f.metier), date_limite: limite.toISOString(), montant_estime: nombre(f.montant, 'Montant estimé'), url };
};
P.ajouterMarche = async f => {
  const champs = champsMarche(f), reference = texte(f.reference, 60) || 'saisie-' + O.uuid().slice(0, 8), pareil = k => O.norm(k || '');
  if (St().toutes('marches').some(l => l.source === champs.source && l.reference === reference)) throw erreur('Cette référence est déjà enregistrée.', 'reference');
  if (St().lignes('marches').some(l => pareil(l.titre) === pareil(champs.titre) && pareil(l.acheteur_nom) === pareil(champs.acheteur_nom) && Date.parse(l.date_limite) > Date.now()))
    throw erreur('Cette consultation est déjà dans la liste.', 'titre');
  return St().enregistrer('marches', { reference, ...champs, details: { saisi: true } });
};
P.modifierMarche = async (id, f) => {
  const l = St().ligne('marches', id);
  if (!l || l.deleted_at) throw erreur("Appel d'offres introuvable.");
  if (l.source === 'boamp') throw erreur('Un avis du BOAMP est tenu à jour par la veille : il ne se modifie pas ici.');
  if (!P.peutMarche(l)) throw erreur('Seul son auteur ou un administrateur peut modifier cette consultation.');
  // La provenance ne change plus : avec la référence, elle identifie la consultation.
  const { source, ...champs } = champsMarche(f);
  return St().enregistrer('marches', { id: l.id, ...champs });
};
P.retirerMarche = async id => {
  const l = St().ligne('marches', id);
  if (!l || l.deleted_at) throw erreur("Appel d'offres introuvable.");
  if (!P.peutMarche(l)) throw erreur(l.source === 'boamp' ? 'Réservé à un administrateur, double authentification validée.' : 'Seul son auteur ou un administrateur peut retirer cette consultation.');
  return St().supprimer('marches', id);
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
// Éditeur : modifier, retirer, déplacer. Les questions de la fiche de base (window.Q, sauf ajouts x_…) gardent leurs choix,
// lus par les pistes ; une question dont une autre dépend (condition) ne se retire pas.
const TYPES_LIB = { oui: 'Oui / non', ch: 'Un choix', multi: 'Plusieurs choix', txt: 'Texte court', long: 'Texte long', num: 'Nombre', eur: 'Montant en €', date: 'Date' };
const choixDe = v => [...new Set((Array.isArray(v) ? v : String(v == null ? '' : v).split(/\n|;/)).map(x => texte(x, 120)).filter(Boolean))].slice(0, 30);
const baseQ = () => new Map((Array.isArray(window.Q) ? window.Q : []).flatMap(s => (s && Array.isArray(s.qs) ? s.qs : [])).filter(q => q && !/^x_/.test(q.id)).map(q => [q.id, q]));
const ecrireQ = Q => { const avant = P.param('questionnaire');
  return ecrireParam('questionnaire', Array.isArray(avant) && sectionsDe(avant) ? Q : { ...(sectionsDe(avant) ? objet(avant) : {}), sections: Q }); };
const trouverQ = (Q, id) => { for (const s of Q) { const i = s.qs.findIndex(q => q && q.id === id); if (i >= 0) return { s, i, q: s.qs[i] }; } throw erreur('Question introuvable.'); };
const dependantsDe = (Q, id) => { const base = baseQ(), re = new RegExp(`\\ba\\.${id}\\b`);
  return Q.flatMap(s => s.qs).filter(q => q && q.id !== id && (q.cond && typeof q.cond === 'object' ? q.cond.q === id : !('cond' in q) && base.has(q.id) && typeof base.get(q.id).show === 'function' && re.test(String(base.get(q.id).show)))); };
P.modifierQuestion = async (id, { libelle, aide, options } = {}) => {
  exigerAdmin();
  const Q = P.questionnaire(), { q } = trouverQ(Q, String(id));
  const l = texte(libelle, 200); if (!l) throw erreur('Écris la question.', 'libelle');
  q.l = l;
  const a = texte(aide, 400); if (a) q.aide = a; else delete q.aide;
  if (['ch', 'multi'].includes(q.ty)) {
    const o = choixDe(options);
    if (o.length < 2) throw erreur('Au moins deux choix, un par ligne.', 'options');
    const b = baseQ().get(q.id), manque = b && Array.isArray(b.o) ? b.o.filter(x => !o.includes(x)) : [];
    if (manque.length) throw erreur(`Choix de la fiche de base, lus par les pistes : garde ${manque.map(x => `« ${x} »`).join(', ')}.`, 'options');
    q.o = o;
  }
  await ecrireQ(Q);
  return O.copie(q);
};
P.supprimerQuestion = async id => {
  exigerAdmin();
  const Q = P.questionnaire(), { s, i, q } = trouverQ(Q, String(id)), d = dependantsDe(Q, q.id);
  if (d.length) throw erreur(`« ${d[0].l} » ne s'affiche que selon cette question : retire-la d'abord.`);
  if (Q.flatMap(x => x.qs).length <= 1) throw erreur('Le questionnaire garde au moins une question.');
  s.qs.splice(i, 1);
  await ecrireQ(Q);
  return O.copie(q);
};
// sens < 0 : vers le haut. En bout de section, la question passe dans la section voisine.
P.deplacerQuestion = async (id, sens) => {
  exigerAdmin();
  const Q = P.questionnaire(), { s, i, q } = trouverQ(Q, String(id)), d = Number(sens) < 0 ? -1 : 1, j = i + d;
  let cible = s;
  if (j >= 0 && j < s.qs.length) { s.qs.splice(i, 1); s.qs.splice(j, 0, q); }
  else { cible = Q[Q.indexOf(s) + d]; if (!cible) return null; s.qs.splice(i, 1); if (d < 0) cible.qs.push(q); else cible.qs.unshift(q); }
  await ecrireQ(Q);
  return { section: String(cible.id), index: cible.qs.indexOf(q) };
};
// Retour à la fiche de l'appli : le paramètre est effacé (suppression douce), la fiche de base s'applique.
P.reinitialiserQuestionnaire = async () => {
  exigerAdmin();
  const l = St().ligne('parametres', 'questionnaire');
  if (!l || l.deleted_at) return null;
  return St().supprimer('parametres', 'questionnaire');
};
P.ajouterQuestion = async ({ section, libelle, type, options, aide } = {}) => {
  exigerAdmin();
  const l = texte(libelle, 200); if (!l) throw erreur('Écris la question.', 'libelle');
  if (!TYPES_LIB[type]) throw erreur('Type de réponse inconnu.', 'type');
  const Q = P.questionnaire(), s = Q.find(x => String(x.id) === section);
  if (!s) throw erreur('Section inconnue.', 'section');
  const ids = new Set(Q.flatMap(x => x.qs.map(q => q && q.id)));
  let id; do { id = 'x_' + O.uuid().replace(/-/g, '').slice(0, 10); } while (ids.has(id));
  const q = { id, l, ty: type };
  if (type === 'oui') q.o = ['Oui', 'Non'];
  if (['ch', 'multi'].includes(type)) { q.o = choixDe(options); if (q.o.length < 2) throw erreur('Au moins deux choix, un par ligne.', 'options'); }
  const a = texte(aide, 400); if (a) q.aide = a;
  s.qs.push(q);
  // Le format déjà enregistré est gardé (tableau, ou objet et ses autres clés).
  await ecrireQ(Q);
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
// Téléphone : la liste des contrats, du plus proche au plus lointain (le graphique et la frise restent sur ordinateur).
const contratsTel = (l, six) => `<div class="head"><div><h1>${pl(six, 'contrat')} à traiter dans les 6 mois</h1><p>${l.length ? `${pl(l.length, 'contrat')} avec une date de fin connue` : 'Aucune date de fin de contrat connue pour le moment'}</p></div></div>
  <section class="card">${l.length ? l.map(x => `<div class="row"><div class="t"><a href="#" data-compte="${esc(x.c.id)}"><b>${esc(x.c.nom)}</b></a><br><small><span class="met ${C.mc(x.k.type)}">${esc(x.k.type)}</span> ${x.k.prestataire === 'Nous' ? 'chez nous' : 'chez ' + esc(x.k.prestataire)}, fin le ${esc(C.fdate(x.d))}</small></div>${C.pillMois(x.d)}</div>`).join('')
    : `<p class="empty">Les dates de fin arrivent avec l'import Excel ou la fiche de prospection.</p>`}</section>`;
C.screens.contrats = { render() {
  const l = tous(), six = l.filter(x => C.mois(x.d) <= 6).length, T = trimestres(), f = D.fichier;
  if (C.tel()) return contratsTel(l, six);
  const titre = C.estDemo() ? 'Dans ton fichier Excel' : C.voitEquipe() ? "Dans les comptes de l'équipe" : 'Dans ton portefeuille';
  return `<div class="head"><div><h1>${pl(six, 'contrat')} à traiter dans les 6 mois</h1><p>${l.length ? `${pl(l.length, 'contrat')} avec une date de fin connue` : 'Aucune date de fin de contrat connue pour le moment'}</p></div></div>
  <div class="grid ech"><section class="card"><div class="bandh"><h2>Fins de contrat par trimestre</h2>${jumeau('fig-trim')}</div>
      <div class="legend">${C.METIERS.map(m => `<span><i class="${C.mc(m)}"></i>${m}</span>`).join('')}</div>
      <div class="fig h220" id="fig-trim"><svg role="img" aria-label="Nombre de contrats qui finissent par trimestre et par métier"></svg></div>
      ${tableau('fig-trim', ['Trimestre', ...C.METIERS], T.map(q => [q.long, ...q.n]))}</section>
    <section class="card fichier"><div class="bandh"><h2>${titre}</h2></div><div class="kpi">${f.fin18}</div><div class="kl">${f.fin18 > 1 ? 'contrats finissent' : 'contrat finit'} dans les 18 mois</div><div class="kpi mt2">${f.depassees}</div><div class="kl">${f.depassees > 1 ? 'échéances déjà dépassées' : 'échéance déjà dépassée'}, à vérifier</div></section>
    <section class="card wide"><div class="bandh"><h2>Contrat par contrat</h2>${l.length ? '<span class="legend"><span><i class="win"></i>période idéale pour approcher</span></span>' : ''}</div>${l.length ? C.frise(l)
      : `<p class="empty">Les dates de fin arrivent avec l'import Excel ou la fiche de prospection.</p><div class="acts"><button class="btn" data-go="import">${C.icon('import')}Importer un Excel</button></div>`}</section></div>`;
}, after() { if (C.$('#fig-trim')) C.fig('fig-trim', drawTrim); } };

// ---------- Marchés publics ----------
const calendrier = () => { const ev = [[0, 8, 'Arbitrages budgétaires', 'Les mairies arbitrent leurs dépenses : ton projet doit être chiffré.'], [1, 15, "Débat d'orientation budgétaire", 'Communes de 3 500 habitants et plus.'], [3, 15, 'Vote du budget', 'Date limite. Après, un projet non inscrit attend souvent un an.'], [8, 15, 'Préparation du budget suivant', 'Les services remontent leurs besoins.']];
  const pos = (m, j) => (m + (j - 1) / 30) / 12 * 100, auj = new Date(), pa = pos(auj.getMonth(), auj.getDate());
  return `<div class="cal"><div class="cal-m">${['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'].map(m => `<span>${m}</span>`).join('')}</div>
    <div class="cal-r">${ev.map(([m, j, l, x], i) => `<span class="ev ${i % 2 ? 'b' : ''}" style="left:${pos(m, j)}%" tabindex="0" data-tip="${l}\n${x}"><i></i><b>${l}</b></span>`).join('')}<span class="nowc" style="left:${pa}%" data-tip="Aujourd'hui, ${auj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}" tabindex="0"></span></div></div>`; };
const affaireDuMarche = id => D.opps.find(o => o._ligne && o._ligne.marche_id != null && String(o._ligne.marche_id) === String(id));
const ligneMarche = m => { const aff = affaireDuMarche(m.id), url = m.url && /^https:\/\//i.test(m.url) ? m.url : null;
  return `<div class="ao"><span class="borne ${m.limite.j <= 15 ? 'r' : ''}" data-tip="Réponse avant le ${C.fdate(C.rel(m.limite))}"><b>J-${m.limite.j}</b></span><div class="t"><b>${esc(m.titre)}</b><small>${esc(m.acheteur)}, ${esc(m.type.charAt(0).toLowerCase() + m.type.slice(1))}, ${esc(m.estim)}</small>${m.lie ? `<a class="lie" href="#" data-compte="${esc(m.lie)}">${C.icon('portefeuille')}${C.isAdmin() ? "Dans les comptes de l'équipe" : 'Dans ton portefeuille'}</a>` : ''}${url ? `<a class="lie" href="${esc(url)}">${C.icon('globe')}Voir l'avis</a>` : ''}</div><span class="met ${C.mc(m.metier)}">${esc(m.metier)}</span><span class="ao-acts">${aff ? `<button class="btn sm" data-go="pipeline">${C.icon('check')}Dans le pipeline</button>` : `<button class="btn sm" data-opp="${esc(m.id)}">${C.icon('ajout')}Affaire</button>`}${C.isAdmin() ? `<button class="btn sm ghost" data-retmarche="${esc(m.id)}" title="Retirer cet appel d'offres de la liste de l'équipe">Retirer</button>` : ''}</span></div>`; };
// Sous-titre de la liste : départements suivis et dernière recherche BOAMP.
const sousMarches = (demo, sources) => {
  const s = P.suiviMarches();
  if (s.derniere) { const d = new Date(s.derniere); return `BOAMP ${esc(s.departements.join(', '))}, vu le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`; }
  return demo ? 'BOAMP, Vosges (88)' : sources.length ? `Source${sources.length > 1 ? 's' : ''} : ${esc(sources.join(', '))}` : '';
};
const actsMarches = () => (C.isAdmin() ? `<button class="btn sm" id="boamp">${C.icon('refresh')}BOAMP</button><button class="btn sm" id="addmarche">${C.icon('ajout')}Ajouter</button>` : '');
// Recherche BOAMP automatique : à l'ouverture du radar par l'administrateur, au plus une fois toutes les 20 heures.
let boampEnCours = false;
const boampAuto = () => {
  const s = P.suiviMarches();
  if (!C.isAdmin() || C.estDemo() || boampEnCours || !s.departements.length || navigator.onLine === false) return;
  if (s.derniere && Date.now() - Date.parse(s.derniere) < 20 * 3600e3) return;
  boampEnCours = true;
  P.importerBoamp(s.departements).then(r => { if (r.nouveaux) dit(`BOAMP : ${pl(r.nouveaux, "nouvel appel d'offres", "nouveaux appels d'offres")}`); })
    .catch(() => {}).finally(() => { boampEnCours = false; });
};
C.screens.radar = { render() {
  const demo = C.estDemo(), renouv = tous().filter(x => x.c.type !== 'Entreprise' && C.mois(x.d) > 0 && C.mois(x.d) <= 18), n = D.marches.length, urg = D.marches.filter(m => m.limite.j <= 25).length;
  const sources = [...new Set(D.marches.map(m => m.source))];
  const aucun = C.isAdmin() ? `<p class="empty">Aucun appel d'offres ouvert. Cherche sur le BOAMP dans tes départements, ou ajoute un avis repéré ailleurs.</p>`
    : `<p class="empty">Aucun appel d'offres ouvert${demo ? ' sur tes métiers' : ''} pour le moment : l'administrateur les ajoute au radar de l'équipe.</p>`;
  return `<div class="head"><div><h1>${urg} appel${urg > 1 ? 's' : ''} d'offres à rendre sous 25 jours</h1><p>${demo ? `${n} ouverts sur tes métiers` : `${n} ouvert${n > 1 ? 's' : ''}`}, ${pl(renouv.length, 'renouvellement')} à préparer</p></div>
    <div class="chips">${C.METIERS.map(m => `<span class="pill"><span class="met ${C.mc(m)}">${m}</span></span>`).join('')}${demo ? '<span class="pill">Vosges (88)</span>' : ''}</div></div>
  <div class="grid g2"><section class="card wide"><div class="bandh"><h2>Appels d'offres ouverts</h2><span class="bandh-acts"><span class="sub">${sousMarches(demo, sources)}</span>${actsMarches()}</span></div>
    ${D.marches.map(ligneMarche).join('') || aucun}</section>
    <section class="card wide"><div class="bandh"><h2>Calendrier budgétaire des collectivités</h2><span class="sub">budget ${new Date().getFullYear() + (new Date().getMonth() > 3 ? 1 : 0)}</span></div>${calendrier()}</section>
    <section class="card wide"><div class="bandh"><h2>Renouvellements à préparer</h2><span class="sub" tabindex="0" data-tip="Avant un marché, l'acheteur peut consulter des fournisseurs pour préparer son besoin (sourcing) : c'est le moment d'être connu.">sourcing possible ${C.icon('info')}</span></div>
      ${renouv.map(x => `<div class="row"><span class="met ${C.mc(x.k.type)}">${esc(x.k.type)}</span><div class="t"><a href="#" data-compte="${esc(x.c.id)}"><b>${esc(x.c.nom)}</b></a><br><small>Fin le ${C.fdate(x.d)}</small>${x.k.source ? `<span class="src">${C.icon('globe')}${esc(x.k.source)}</span>` : ''}</div>${C.pillMois(x.d)}</div>`).join('') || '<p class="empty">Aucun contrat public ne finit dans les 18 mois.</p>'}</section></div>`;
}, after: boampAuto };

// ---------- Pipeline ----------
// Affaires en colonnes (glisser-déposer, boutons « étape suivante » et « Gagnée ») ou en liste triable.
// Filtres : recherche, métier, vigilance (signature dépassée ou proche, sans date, sans action prévue, immobiles).
// Chaque carte montre la signature prévue et la prochaine action du compte (relance ou rendez-vous).
// Colonne « Gagné » : les 90 derniers jours ; la liste montre aussi toutes les gagnées et les perdues (rouvrables).
const mesOpps = () => D.opps.filter(x => C.voit(x.owner));
const proba = e => (D.etapes.find(x => x[0] === e) || [e, 0])[1];
const ouvertesE = () => D.etapes.map(([e]) => e).filter(e => e !== 'Gagné');
const CALME = 30, RECENT = 90;
const pv = () => S.pipe || (S.pipe = { vue: 'colonnes', q: '', metier: '', vigie: '', statut: 'ouvertes', tri: 'signature', sens: 1 });
const depuis = iso => { const d = O.lireDate(iso); return d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / 864e5)) : null; };
const jourCourt = iso => { const d = O.lireDate(iso); return d ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''; };
// Prochaine action de chaque compte : la relance non faite ou le rendez-vous à venir le plus proche.
const suitesParCompte = () => {
  const m = new Map(), garde = (id, x) => { const a = m.get(id); if (!a || x.t < a.t) m.set(id, x); };
  D.relances.forEach(r => { const ech = r._ligne && r._ligne.echeance, d = O.lireDate(ech), j = r.quand && r.quand.j; if (!d || j == null) return;
    garde(r.compte, { t: d.getTime(), retard: j < 0, rdv: false, detail: r.x || '',
      lib: j < 0 ? `Relance en retard de ${pl(-j, 'jour')}` : j === 0 ? "Relance aujourd'hui" : j === 1 ? 'Relance demain' : `Relance le ${jourCourt(ech)}` }); });
  const seuil = Date.now() - 36e5;
  St().lignes('rdv').forEach(r => { const d = O.lireDate(r.debut); if (!d || r.deleted_at || (r.statut && r.statut !== 'prevu') || d.getTime() < seuil) return;
    garde(String(r.compte_id), { t: d.getTime(), retard: false, rdv: true, detail: r.objet || '', lib: `RDV le ${jourCourt(r.debut)} à ${O.hhmm(O.minutesDuJour(r.debut))}` }); });
  return m;
};
const estOuverte = o => o.etape !== 'Gagné' && o.etape !== 'Perdu';
const enrichir = (o, suites) => { const l = o._ligne || {}, sig = l.date_signature_prevue || null, k = C.compte(o.compte);
  return { ...o, sig, j: sig ? O.joursEntre(sig) : null, pond: o.etape === 'Gagné' ? o.montant : o.etape === 'Perdu' ? 0 : o.montant * proba(o.etape),
    calme: depuis(l.updated_at || l.created_at), suite: suites.get(o.compte) || null, compteNom: k ? k.nom : '', ville: k ? k.ville || '' : '' }; };
// Points de vigilance d'une affaire ouverte : signature dépassée, immobile depuis 30 jours, aucune action prévue.
const alertes = o => { if (!estOuverte(o)) return []; const a = [];
  if (o.j != null && o.j < 0) a.push('retard'); if (o.calme != null && o.calme >= CALME) a.push('calme'); if (!o.suite) a.push('sansSuite'); return a; };
const recente = o => o.etape === 'Gagné' && (o.j != null ? o.j >= -RECENT : o.calme == null || o.calme <= RECENT);
// Perdues (absentes de D.opps) : relues dans le Store, mêmes droits que les autres affaires.
const perdues = () => St().lignes('opportunites').filter(l => l.etape === 'perdu' && !l.deleted_at).map(l => {
  const k = C.compte(String(l.compte_id)), brut = St().ligne('comptes', String(l.compte_id));
  if (!k || !brut || !C.voit(brut.owner)) return null;
  return { id: String(l.id), compte: String(l.compte_id), metier: libMetier(l.metier), titre: l.titre, montant: Number(l.montant) || 0, etape: 'Perdu', owner: String(brut.owner), marge: null, _ligne: l };
}).filter(Boolean);
const VIGIES = [['', 'Toutes les affaires'], ['alerte', 'À reprendre en main'], ['retard', 'Signature dépassée'], ['mois', 'Signature sous 30 jours'],
  ['sans', 'Sans date de signature'], ['sansSuite', 'Sans action prévue'], ['calme', `Immobiles depuis ${CALME} jours`]];
const passeVigie = (o, v) => { if (!v) return true; if (!estOuverte(o)) return false; const a = alertes(o);
  return v === 'alerte' ? a.length > 0 : v === 'mois' ? o.j != null && o.j >= 0 && o.j <= 30 : v === 'sans' ? !o.sig : a.includes(v); };
const filtrerAffaires = (l, p) => { const q = O.norm(p.q || '').trim();
  return l.filter(o => (!p.metier || o.metier === p.metier) && (!q || O.norm(`${o.titre} ${o.compteNom} ${o.ville}`).includes(q)) && passeVigie(o, p.vigie)); };
const TRIS = { titre: o => O.norm(o.titre), etape: o => [...ouvertesE(), 'Gagné', 'Perdu'].indexOf(o.etape), montant: o => o.montant, pond: o => o.pond,
  signature: o => o.sig || '9999-12-31', suite: o => (o.suite ? o.suite.t : Infinity), calme: o => (o.calme == null ? -1 : o.calme) };
const trierAffaires = (l, col, sens) => { const f = TRIS[col] || TRIS.signature;
  return l.slice().sort((a, b) => { const x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : 0) * sens || b.montant - a.montant; }); };

const pillSig = o => {
  if (!o.sig) return estOuverte(o) ? '<span class="pill" data-tip="Aucune date de signature prévue">Sans date</span>' : '';
  const ret = estOuverte(o) && o.j < 0, proche = estOuverte(o) && o.j >= 0 && o.j <= 30, d = O.lireDate(o.sig);
  return `<span class="pill${ret ? ' red' : proche ? ' amb' : o.etape === 'Gagné' ? ' ok' : ''}" data-tip="${o.etape === 'Gagné' ? 'Signée le' : 'Signature prévue le'} ${esc(d ? C.fdate(d) : o.sig)}">${ret ? 'Dépassée, ' : ''}${esc(jourCourt(o.sig))}</span>`; };
const suiteHTML = o => (o.suite
  ? `<span class="ks-a${o.suite.retard ? ' bad' : ''}"${o.suite.detail ? ` data-tip="${esc(o.suite.detail)}"` : ''}>${C.icon(o.suite.rdv ? 'cal' : 'refresh')}${esc(o.suite.lib)}</span>`
  : `<span class="ks-a warn">${C.icon('alerte')}Aucune action prévue</span>`);
const carteAffaire = o => {
  const court = !C.tel();
  const ouv = estOuverte(o), E = ouvertesE(), i = E.indexOf(o.etape), suiv = ouv && i >= 0 && i < E.length - 1 ? E[i + 1] : null;
  return `<article class="kc${alertes(o).length ? ' alerte' : ''}" draggable="true" data-opp-id="${esc(o.id)}" tabindex="0" aria-haspopup="dialog">
    <div class="kt"><b>${esc(o.titre)}</b><b class="num">${C.eur(o.montant)}</b></div>
    ${o.compteNom ? `<a href="#" data-compte="${esc(o.compte)}" class="sub">${esc(o.compteNom)}</a>` : ''}
    <div class="kf"><span class="met ${C.mc(o.metier)}">${esc(o.metier)}</span>${pillSig(o)}</div>
    ${ouv ? `<div class="ks">${suiteHTML(o)}${o.calme != null && o.calme >= CALME ? `<span class="ks-a warn">${C.icon('info')}Immobile depuis ${o.calme} jours</span>` : ''}</div>
    <div class="ka">${suiv ? `<button type="button" class="btn sm ghost" data-pav="${esc(o.id)}" aria-label="Passer « ${esc(o.titre)} » en ${esc(suiv)}">${C.icon('fleche')}${esc(suiv)}</button>` : ''}<button type="button" class="btn sm ghost${suiv && court ? ' ico' : ''}" data-pgagne="${esc(o.id)}" aria-label="Classer « ${esc(o.titre)} » gagnée"${suiv && court ? ' data-tip="Classer gagnée"' : ''}>${C.icon('check')}${suiv && court ? '' : 'Gagnée'}</button></div>` : ''}</article>`; };
const colonne = (e, l) => { const gagne = e === 'Gagné', tot = l.reduce((s, x) => s + x.montant, 0), p = proba(e);
  return `<section class="col${gagne ? ' won' : ''}" data-etape="${esc(e)}" aria-label="${esc(e)} : ${pl(l.length, 'affaire')}, ${esc(C.eur(tot))}">
    <div class="colh"><b>${esc(e)}<span class="nb">${l.length}</span></b><span class="sub">${gagne ? `${RECENT} derniers jours` : `${Math.round(p * 100)} %`}</span></div>
    <div class="colm"><b class="num">${C.eur(tot)}</b>${gagne ? '' : `<span class="sub" data-tip="Montant × probabilité de l'étape">pondéré ${C.eur(tot * p)}</span>`}</div>
    <div class="colc">${l.map(carteAffaire).join('') || `<p class="empty">${gagne ? 'Aucune affaire signée récemment' : 'Glisse une affaire ici'}</p>`}</div></section>`; };

const LISTE = [['titre', 'Affaire'], ['etape', 'Étape'], ['montant', 'Montant'], ['pond', 'Pondéré'], ['signature', 'Signature'], ['suite', 'Prochaine action'], ['calme', 'Sans mouvement']];
const STATUTS = [['ouvertes', 'En cours'], ['gagnees', 'Gagnées'], ['perdues', 'Perdues'], ['toutes', 'Toutes']];
const entetePipe = (k, lib, p) => { const on = p.tri === k;
  return `<th${['montant', 'pond'].includes(k) ? ' class="num"' : ''} aria-sort="${on ? (p.sens > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="tri" data-ptri="${k}">${lib}<i aria-hidden="true">${on ? (p.sens > 0 ? '▲' : '▼') : '↕'}</i></button></th>`; };
const ligneAffaire = o => `<tr class="click pl-row" data-opp-id="${esc(o.id)}"${o.etape === 'Perdu' ? ' data-perdue="1"' : ''} tabindex="0">
  <td><b>${esc(o.titre)}</b><br><small class="sub">${esc(o.compteNom)}${o.ville ? `, ${esc(o.ville)}` : ''}</small> <span class="met ${C.mc(o.metier)}">${esc(o.metier)}</span></td>
  <td data-l="Étape"><span class="pill${o.etape === 'Gagné' ? ' ok' : o.etape === 'Perdu' ? ' red' : ''}">${esc(o.etape)}</span></td>
  <td data-l="Montant" class="num">${C.eur(o.montant)}</td><td data-l="Pondéré" class="num">${estOuverte(o) ? C.eur(o.pond) : ''}</td>
  <td data-l="Signature">${pillSig(o)}</td>
  <td data-l="Prochaine action">${estOuverte(o) ? suiteHTML(o) : o.etape === 'Perdu' && o._ligne.motif_perte ? `<small class="sub">${esc(o._ligne.motif_perte)}</small>` : ''}</td>
  <td data-l="Sans mouvement">${o.calme == null ? '' : `<span class="${estOuverte(o) && o.calme >= CALME ? 'warn-t' : 'sub'}">${o.calme ? pl(o.calme, 'jour') : "aujourd'hui"}</span>`}</td></tr>`;
const filtreActif = p => !!(p.q || p.metier || p.vigie);
const videPipe = p => `<p class="empty pad">${filtreActif(p) ? 'Aucune affaire ne correspond. <a href="#" id="pipe-raz">Effacer les filtres</a>' : p.vue === 'liste' && p.statut === 'perdues' ? 'Aucune affaire perdue.' : p.vue === 'liste' && p.statut === 'gagnees' ? 'Aucune affaire gagnée pour le moment.' : 'Aucune affaire ici.'}</p>`;
const resultatsPipe = () => {
  const p = pv(), suites = suitesParCompte(), base = mesOpps().map(o => enrichir(o, suites));
  if (p.vue === 'liste') {
    const garde = { ouvertes: estOuverte, gagnees: o => o.etape === 'Gagné', perdues: o => o.etape === 'Perdu', toutes: () => true }[p.statut] || estOuverte;
    const src = ['perdues', 'toutes'].includes(p.statut) ? [...base, ...perdues().map(o => enrichir(o, suites))] : base;
    const l = trierAffaires(filtrerAffaires(src.filter(garde), p), p.tri, p.sens), tot = l.reduce((s, x) => s + x.montant, 0);
    return `<div class="pipe-st"><div class="chips" role="group" aria-label="Affaires montrées">${STATUTS.map(([k, lib]) => `<button type="button" class="chip" data-pstat="${k}" aria-pressed="${p.statut === k}">${lib}</button>`).join('')}</div>
      <span class="sub" role="status">${pl(l.length, 'affaire')}, ${C.eur(tot)}</span></div>
      ${l.length ? `<section class="card flush"><div class="scroll"><table class="stack pipe-l"><thead><tr>${LISTE.map(([k, lib]) => entetePipe(k, lib, p)).join('')}</tr></thead><tbody>${l.map(ligneAffaire).join('')}</tbody></table></div></section>` : videPipe(p)}`;
  }
  const l = filtrerAffaires(base, p);
  const par = e => trierAffaires(l.filter(o => o.etape === e && (e !== 'Gagné' || recente(o))), 'signature', e === 'Gagné' ? -1 : 1);
  // Téléphone : une étape à la fois (pastilles avec le nombre d'affaires), carte pleine largeur ; on change d'étape avec les boutons des cartes.
  if (C.tel()) {
    const E = [...ouvertesE(), 'Gagné'], nbE = e => par(e).length;
    if (!E.includes(p.etapeTel)) p.etapeTel = E.find(e => nbE(e)) || E[0];
    return `<div class="chips pipe-et" role="group" aria-label="Étape">${E.map(e => `<button type="button" class="chip" data-petape="${esc(e)}" aria-pressed="${p.etapeTel === e}">${esc(e)}<span class="nb">${nbE(e)}</span></button>`).join('')}</div>
      <div class="pipe-k pipe-kt">${colonne(p.etapeTel, par(p.etapeTel))}</div>${filtreActif(p) && !l.length ? videPipe(p) : ''}`;
  }
  return `<div class="kan pipe-k">${[...ouvertesE(), 'Gagné'].map(e => colonne(e, par(e))).join('')}</div>${filtreActif(p) && !l.length ? videPipe(p) : ''}`;
};
const kpisPipe = () => {
  const p = pv(), suites = suitesParCompte(), l = mesOpps().map(o => enrichir(o, suites)), ouv = l.filter(estOuverte), som = a => a.reduce((s, x) => s + x.montant, 0);
  const bientot = ouv.filter(o => o.j != null && o.j >= 0 && o.j <= 30), alerte = ouv.filter(o => alertes(o).length), gag = l.filter(recente);
  const tuile = (v, lib, val, sous, cls = '') => `<button type="button" class="card kpic pk${cls}${v && p.vigie === v ? ' on' : ''}" data-pvigie="${v}"${v ? ` aria-pressed="${p.vigie === v}"` : ''}><span class="kl">${lib}</span><span class="kpi">${val}</span><span class="sub">${sous}</span></button>`;
  return `<div class="grid g4 mb pk-l">
    ${tuile('', 'En cours', C.eur(som(ouv)), `${pl(ouv.length, 'affaire')}, pondéré ${C.eur(ouv.reduce((s, x) => s + x.pond, 0))}`)}
    ${tuile('mois', 'À signer sous 30 jours', C.eur(som(bientot)), pl(bientot.length, 'affaire'))}
    ${tuile('alerte', 'À reprendre en main', String(alerte.length), alerte.length ? 'signature dépassée, immobiles ou sans action prévue' : 'toutes les affaires sont suivies', alerte.length ? ' warn' : '')}
    <div class="card kpic pk"><span class="kl">Gagné sur ${RECENT} jours</span><span class="kpi">${C.eur(som(gag))}</span><span class="sub">${pl(gag.length, 'affaire signée', 'affaires signées')}</span></div></div>`; };
const barrePipe = () => { const p = pv();
  return `<div class="pipe-bar"><label class="pipe-q"><span class="sr">Chercher une affaire</span>${C.icon('search')}<input type="search" id="pipe-q" placeholder="Affaire, compte ou ville" value="${esc(p.q)}" autocomplete="off"></label>
    <div class="chips" role="group" aria-label="Métier"><button type="button" class="chip" data-pmet="" aria-pressed="${!p.metier}">Tous</button>${METIERS_ECRAN.map(m => `<button type="button" class="chip" data-pmet="${m}" aria-pressed="${p.metier === m}"><span class="met ${C.mc(m)}">${m}</span></button>`).join('')}</div>
    <label class="pipe-v"><span class="sr">Vigilance</span><select id="pipe-vigie">${VIGIES.map(([k, lib]) => `<option value="${k}"${p.vigie === k ? ' selected' : ''}>${lib}</option>`).join('')}</select></label>
  </div>`; };
const vuePipe = () => { const p = pv();
  return `<div class="seg" role="radiogroup" aria-label="Présentation">${[['colonnes', 'Colonnes', 'pipeline'], ['liste', 'Liste', 'fiche']].map(([k, lib, ic]) => `<button type="button" role="radio" aria-checked="${p.vue === k}" data-pvue="${k}">${C.icon(ic)}<span>${lib}</span></button>`).join('')}</div>`; };
C.screens.pipeline = { render() {
  const o = mesOpps(), ouv = o.filter(x => x.etape !== 'Gagné'), avecPerdues = o.length || perdues().length;
  const head = avecPerdues ? `<h1>Pipeline</h1><p>${pl(ouv.length, 'affaire en cours', 'affaires en cours')}${C.voitEquipe() ? ", toute l'équipe" : ''}</p>`
    : "<h1>Aucune affaire en cours</h1><p>Crée une affaire ici, depuis un compte, un appel d'offres, une fiche de prospection ou le simulateur.</p>";
  return `<div class="head"><div>${head}</div><div class="acts">${avecPerdues ? vuePipe() : ''}<button class="btn pri" id="nouvaff">${C.icon('ajout')}Nouvelle affaire</button></div></div>
  ${o.length ? kpisPipe() : ''}${avecPerdues ? `${barrePipe()}<div id="pipe-res">${resultatsPipe()}</div>` : ''}
  ${o.length ? `<p class="foot-note">${C.icon('info')}${pv().vue === 'liste' ? 'Clique sur une ligne (ou Entrée) pour modifier l\'affaire, la classer gagnée ou perdue, ou rouvrir une affaire perdue.' : C.tel() ? 'Les pastilles changent d\'étape ; les boutons de la carte la font avancer. Touche la carte pour la modifier ou la classer perdue.' : 'Glisse une carte d\'une colonne à l\'autre ou utilise ses boutons ; clique dessus (ou Entrée) pour la modifier, la classer gagnée ou perdue.'}</p>` : ''}`;
} };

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
  const admin = C.isAdmin(), vueEq = C.voitEquipe(), m = C.margeDe(), a = C.activiteDe(), cur = m.mois[11], M = MOIS();
  const objOk = objTableau = objectifsDefinis(Object.keys(D.marge).filter(C.voit)) && m.objectif > 0, pct = objOk ? Math.round(cur / m.objectif * 100) : 0;
  const o = mesOpps(), cours = o.filter(x => x.etape !== 'Gagné'), enCours = cours.reduce((s, x) => s + x.montant, 0);
  const met = C.METIERS.map(x => [x, cours.filter(y => y.metier === x).reduce((s, y) => s + y.montant, 0)]), mxm = Math.max(...met.map(x => x[1]), 1), ecart = a.rdv[7] - a.rdv[6];
  // Pas d'historique du pipeline dans la base : la courbe n'est montrée qu'en démonstration.
  const kpis = [['Marge du mois', C.eur(cur), objOk ? `${pct} % de l'objectif` : admin ? 'objectif à régler dans Administration' : 'objectif non défini', m.mois.slice(0, 11), 'Marge signée par mois'],
    ['Rendez-vous', a.rdv[7], `${ecart >= 0 ? '+' : ''}${ecart} sur la semaine d'avant`, a.rdv, 'Rendez-vous par semaine'], ['Fiches remplies', a.fiches[7], 'cette semaine', a.fiches, 'Fiches par semaine'],
    ['Pipeline en cours', C.eur(enCours), pl(cours.length, 'affaire'), C.estDemo() ? [22, 26, 24, 31, 29, 33, 35, enCours / 1000] : null, 'Pipeline en fin de semaine (k€)']];
  const equipe = D.equipe.filter(u => u.role !== 'Directeur' && D.marge[u.id]), vus = equipe.filter(u => C.voit(u.id));
  const titre = objOk ? (pct >= 100 ? 'Objectif de marge atteint ce mois-ci' : `${pct} % de l'objectif de marge, ${C.eur(m.objectif - cur)} à signer`) : cur > 0 ? `${C.eur(cur)} de marge signée ce mois-ci` : 'Pas encore de marge signée ce mois-ci';
  return `<div class="head"><div><h1>${titre}</h1><p>${C.voitTout() ? "Toute l'équipe" : vueEq ? 'Toi et les collègues que tu suis' : esc(C.me().nom)}, ${new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</p></div>${C.suivi ? `<div class="acts"><button class="btn" data-recap="${C.suivi.semaineParDefaut()}">${C.icon('send')}Récap de la semaine</button></div>` : ''}</div>
  <div class="grid g4 mb">${kpis.map(([l, v, s, sp, tip]) => `<div class="card kpic"><div class="kl">${l}</div><div class="kpi">${v}</div><div class="kpir"><span class="sub">${esc(s)}</span>${sp ? `<span data-tip="${tip}, 8 à 11 dernières périodes" tabindex="0">${C.spark(sp, 84, 26)}</span>` : ''}</div></div>`).join('')}</div>
  ${C.suivi ? C.suivi.carteTransfo() : ''}
  <div class="grid tb"><section class="card wide2"><div class="bandh"><h2>Marge signée, mois par mois</h2>${jumeau('fig-marge')}</div><div class="fig h260" id="fig-marge"><svg role="img" aria-label="Marge signée sur 12 mois${objOk ? " comparée à l'objectif" : ''}"></svg></div>
      ${tableau('fig-marge', objOk ? ['Mois', 'Marge', 'Objectif'] : ['Mois', 'Marge'], m.mois.map((v, i) => { const mo = M[i].toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return objOk ? [mo, C.eur(v), Math.round(v / m.objectif * 100) + ' %'] : [mo, C.eur(v)]; }))}</section>
    <section class="card"><div class="bandh"><h2>Pipeline par métier</h2></div>${cours.length ? `<div class="hbars">${met.map(([x, v]) => `<div class="hb" tabindex="0" data-tip="${x} : ${C.eur(v)} en cours"><span class="met ${C.mc(x)}">${x}</span><div class="hbt"><i class="${C.mc(x)}" style="width:${v / mxm * 100}%"></i></div><b>${C.keur(v)}</b></div>`).join('')}</div>` : '<p class="empty">Aucune affaire en cours.</p>'}</section>
    <section class="card wide2"><div class="bandh"><h2>Rendez-vous et fiches, semaine par semaine</h2>${jumeau('fig-act')}</div><div class="legend"><span><i class="m1"></i>Rendez-vous</span><span><i class="m2"></i>Fiches remplies</span></div><div class="fig h220" id="fig-act"><svg role="img" aria-label="Rendez-vous et fiches remplies sur 8 semaines"></svg></div>
      ${tableau('fig-act', ['Semaine', 'Rendez-vous', 'Fiches'], a.rdv.map((v, i) => [i === 7 ? 'Cette semaine' : `Il y a ${7 - i} sem.`, v, a.fiches[i]]))}</section>
    <section class="card"><div class="bandh"><h2>${vueEq ? "L'équipe ce mois-ci" : 'Toi ce mois-ci'}</h2></div>${vus.map(u => { const g = D.marge[u.id], ok = objectifsDefinis([u.id]) && g.objectif > 0, p = ok ? g.mois[11] / g.objectif : 0;
      return `<div class="eq"><div class="av">${esc(C.ini(u.nom))}</div><div class="t"><b>${esc(u.nom)}</b>${ok ? `<div class="bar"><i style="width:${Math.min(100, p * 100)}%"></i></div><small>${C.eur(g.mois[11])} sur ${C.eur(g.objectif)}</small>` : `<br><small>${C.eur(g.mois[11])} signés, objectif non défini</small>`}</div>${ok ? `<b class="pc">${Math.round(p * 100)} %</b>` : ''}</div>`; }).join('')
      || `<p class="empty">${vueEq ? 'Aucun commercial actif pour le moment.' : 'Rien à afficher pour le moment.'}</p>`}</section></div>
  ${carteActions()}`;
}, after() { C.fig('fig-marge', drawMarge(objTableau)); C.fig('fig-act', drawActivite); } };

// Ce que fait l'équipe (qui voit au-delà de son portefeuille) : échanges notés, rendez-vous pris, relances faites,
// affaires créées ou gagnées, sur les comptes visibles, ces 14 derniers jours. Auteur : created_by de la ligne.
const TYPES_ACT = { appel: 'Appel', email: 'E-mail', rdv: 'Rendez-vous', visite: 'Visite', salon: 'Salon', courrier: 'Courrier', note: 'Note' };
S.actQui = S.actQui || '';
P.actionsEquipe = (jours = 14) => {
  const depuis = Date.now() - jours * 864e5, fin = Date.now() + 864e5, L = t => St().lignes(t).filter(l => !l.deleted_at), r = [];
  const ajout = (quand, qui, compte, quoi, detail) => { const q = O.lireDate(quand);
    if (q && +q >= depuis && +q <= fin && C.compte(String(compte || ''))) r.push({ q, qui: String(qui || ''), compte: String(compte), quoi, detail: detail || '' }); };
  L('interactions').forEach(l => ajout(l.date_interaction, l.created_by, l.compte_id, TYPES_ACT[l.type] || 'Échange', l.texte));
  L('rdv').forEach(l => ajout(l.created_at, l.created_by, l.compte_id, 'Rendez-vous pris', `pour le ${C.fdate(O.lireDate(l.debut))}${l.objet ? ', ' + l.objet : ''}`));
  L('relances').filter(l => l.faite && l.faite_le).forEach(l => ajout(l.faite_le, l.created_by, l.compte_id, 'Relance faite', l.motif));
  L('opportunites').forEach(l => { ajout(l.created_at, l.created_by, l.compte_id, 'Affaire créée', `${l.titre}${+l.montant ? ', ' + C.eur(+l.montant) : ''}`);
    if (l.etape === 'gagne') ajout(l.updated_at, l.created_by, l.compte_id, 'Affaire gagnée', l.titre); });
  return r.sort((a, b) => b.q - a.q);
};
const carteActions = () => { if (!C.voitEquipe()) return '';
  const tout = P.actionsEquipe(), ids = new Set(tout.map(x => x.qui)), qui = D.equipe.filter(u => ids.has(u.id));
  if (S.actQui && !ids.has(S.actQui)) S.actQui = '';
  const l = tout.filter(x => !S.actQui || x.qui === S.actQui).slice(0, 40);
  return `<section class="card mt act-eq"><div class="bandh"><h2>Ce que fait l'équipe</h2><label><span class="sr">Personne</span><select id="act_qui"><option value="">Tout le monde</option>${qui.map(u => `<option value="${esc(u.id)}"${u.id === S.actQui ? ' selected' : ''}>${esc(u.nom)}</option>`).join('')}</select></label></div>
    ${l.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Quand</th><th>Qui</th><th>Quoi</th><th>Compte</th></tr></thead><tbody>${l.map(x => { const k = C.compte(x.compte);
      return `<tr><td data-l="Quand" class="nowrap">${esc(C.fdate(x.q))}</td><td data-l="Qui">${esc(C.nomUser(x.qui) || 'Ancien utilisateur')}</td><td data-l="Quoi"><b>${esc(x.quoi)}</b>${x.detail ? `<br><small class="sub">${esc(String(x.detail).slice(0, 140))}</small>` : ''}</td><td data-l="Compte"><a href="#" data-compte="${esc(k.id)}">${esc(k.nom)}</a></td></tr>`; }).join('')}</tbody></table></div>`
      : '<p class="empty">Aucune action notée ces 14 derniers jours.</p>'}
    <p class="foot-note">${C.icon('info')}Échanges notés, rendez-vous pris, relances faites et affaires, sur les comptes que tu vois, depuis 14 jours.</p></section>`; };
document.addEventListener('change', e => { if (!e.target || e.target.id !== 'act_qui') return; S.actQui = e.target.value; if (C.rafraichir) C.rafraichir(); });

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
  <div class="grid g2 adm"><section class="card flush wide"><div class="bandh pad"><h2>Utilisateurs</h2><span class="sub">${attente ? `<span class="pill amb">${pl(attente, 'compte')} en attente</span> ` : ''}${D.equipe.length}</span></div><div class="scroll"><table class="stack"><thead><tr><th>Nom</th><th>Rôle</th><th>Voit</th><th>Secteur</th><th>Double authentification</th><th>Statut</th><th></th></tr></thead><tbody>
    ${D.equipe.map(u => `<tr><td><b>${esc(u.nom)}</b>${u.id === S.as ? ' <span class="sub">(toi)</span>' : ''}</td><td>${esc(u.role)}</td><td data-l="Voit">${esc(P.resumeVisibilite(u._ligne))}</td><td>${esc(u.secteur)}</td><td>${mfa(u)}</td><td>${statut(u)}</td><td>${actionsUser(u)}</td></tr>`).join('')}</tbody></table></div>
    <div class="pil-pied"><label class="f">Objectif de marge par mois et par commercial<span class="unit"><input type="number" id="objdefaut" min="0" step="any" value="${obj.defaut != null ? esc(obj.defaut) : ''}" placeholder="non défini"><i>€</i></span></label>
      <p class="foot-note">${C.icon('info')}Objectif du tableau de bord ; un objectif propre à une personne se règle avec Modifier.</p></div></section>
    <section class="card"><div class="bandh"><h2>Catalogue et tarifs</h2><button class="btn sm" id="majtarifs">${C.icon('upload')}Mettre à jour</button></div>
      <div class="kv2"><div><b>${prods.length || cat.produits.length}</b><small>références</small></div>${demo ? `<div><b>${cat.maj ? C.fdate(C.rel(cat.maj)) : '—'}</b><small>dernière mise à jour</small></div>` : majCat ? `<div><b>${C.fdate(majCat)}</b><small>dernière mise à jour</small></div>` : '<div><b>exemple</b><small>prix fictifs, tarifs de l\'équipe à venir</small></div>'}<div><b>${marge != null ? marge.toLocaleString('fr-FR') : '—'} %</b><small>marge visée</small></div></div>
      <label class="f mt2">Marge visée sur le prix d'achat<span class="unit"><input type="number" id="margecible" value="${marge != null ? esc(marge) : ''}" min="0" max="200" step="any"><i>%</i></span></label>
      <p class="foot-note">${C.icon('cadenas')}Prix d'achat visibles par tous les commerciaux</p></section>
    ${carteIA()}
    ${carteSociete()}
    <section class="card"><div class="bandh"><h2>Agence et tournées</h2></div>
      <div class="row"><div class="t"><b>Agence, point de départ</b><br><small>${esc(D.agence.adresse)}</small></div>${D.agence.lat != null ? `<span class="pill ok">${C.icon('check')}localisée</span>` : '<span class="pill amb">à régler</span>'}</div>
      <div class="pil-ac"><label class="f">Nouvelle adresse de l'agence<input type="text" id="agence_q" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="agence_lb" autocomplete="off" spellcheck="false" placeholder="Numéro, rue et ville"></label><ul class="pil-lb" id="agence_lb" role="listbox" aria-label="Adresses trouvées" hidden></ul></div>
      <label class="f mt2">Adresse de la page Tournée (Waze)<input type="text" id="pagetour" inputmode="url" spellcheck="false" value="${esc(D.pageTournee)}"></label>
      <p class="foot-note" tabindex="0" data-tip="Page publique sans aucune donnée : les arrêts voyagent dans le lien du QR code et restent sur le téléphone.">${C.icon('info')}Page à publier une fois, sans donnée client</p></section>
    <section class="card"><div class="bandh"><h2>Questionnaire</h2><span class="bandh-acts"><button class="btn sm" id="editq">Modifier</button><button class="btn sm" id="addq">${C.icon('ajout')}Question</button></span></div>
      <p class="sub">${pl(q.length, 'question')} : ${q.length - aj} de la fiche papier, ${aj} ajoutée${aj > 1 ? 's' : ''}</p>
      ${Q.map(s => `<div class="row"><div class="t"><b>${esc(s.titre || s.id)}</b></div><span class="sub">${s.qs.length}</span></div>`).join('')}</section>
    ${carteListes()}
    <section class="card wide"><div class="bandh"><h2>Sécurité et sauvegardes</h2></div><div class="grid g3 sec3">
      <div class="row"><div class="t"><b>Base de données</b><br><small>${esc(baseTxt)}</small></div>${basePill}</div>
      <div class="row"><div class="t"><b>Export des données</b><br><small>${window.Natif.estTauri ? 'Tout ce que tu vois, dans un fichier JSON (non chiffré)' : "Disponible dans l'appli installée"}</small></div><button class="btn sm" id="save">${C.icon('doc')}Exporter</button></div>
      <div class="row"><div class="t"><b>Journal</b><br><small>${demo ? `${C.fdate(C.rel({ j: -1 }))} : 3 comptes réattribués` : 'Tenu par le serveur à chaque modification'}</small></div>${demo ? '' : `<button class="btn sm" id="journal">${C.icon('doc')}Consulter</button>`}</div></div></section></div>`;
}, after() { if (C.estDemo()) { const d = P.plafondEquipe(); C.fig('fig-ia', drawIA(d != null ? d : D.ia.budget)); } else chargerIA(false); } };

// ---------- Fenêtres ----------
const METIERS_ECRAN = ['Copieurs', 'Téléphonie', 'Internet', 'Informatique', 'Autre'];
const optsMetier = sel => METIERS_ECRAN.map(m => `<option value="${m}" ${m === sel ? 'selected' : ''}>${m}</option>`).join('');
const val = v => (v == null ? '' : esc(v));
const modalAffaire = o => {
  const l = o._ligne || {}, k = C.compte(o.compte), gagne = o.etape === 'Gagné';
  const ouv = !gagne, x = ouv ? enrichir(o, suitesParCompte()) : null;
  C.modal(`<h2>${esc(o.titre)}</h2><p class="sub">${k ? esc(k.nom) + ', ' : ''}${esc(o.metier)}</p>
  ${ouv ? `<div class="ks mt">${suiteHTML(x)}${x.calme != null && x.calme >= CALME ? `<span class="ks-a warn">${C.icon('info')}Immobile depuis ${x.calme} jours</span>` : ''}</div>` : ''}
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
// Affaire perdue (liste de la Pipeline) : motif, montant, et retour possible en Découverte.
const modalPerdue = o => {
  const l = o._ligne || {}, k = C.compte(o.compte), d = O.lireDate(l.updated_at);
  C.modal(`<h2>${esc(o.titre)}</h2><p class="sub">${k ? esc(k.nom) + ', ' : ''}${esc(o.metier)}, ${C.eur(o.montant)}</p>
  <p class="mt"><span class="pill red">Perdue</span>${d ? ` <span class="sub">le ${esc(C.fdate(d))}</span>` : ''}</p>
  <p class="mt">${l.motif_perte ? `Motif : ${esc(l.motif_perte)}` : '<span class="sub">Aucun motif noté.</span>'}</p>
  <div class="acts mt2"><button class="btn pri" type="button" data-prouvre="${esc(o.id)}">${C.icon('refresh')}Rouvrir en Découverte</button><button class="btn" type="button" data-close>Fermer</button></div>`);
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
      <label class="f">Montant estimé<span class="unit"><input type="number" id="aff_montant" min="0" step="any" value="${val(montant)}"><i>€</i></span></label>
      <label class="f">Signature prévue, facultatif<input type="date" id="aff_date"></label></div>
    ${lie ? '' : `<p class="foot-note">${C.icon('info')}Aucun compte de ton portefeuille n'a été rapproché de « ${esc(m.acheteur)} » : choisis le bon, ou crée-le d'abord.</p>`}
    <div class="acts"><button class="btn pri" type="submit">${C.icon('ajout')}Créer l'affaire</button><button class="btn" type="button" data-close>Annuler</button></div></form>`);
};
// Appels d'offres (administrateur) : recherche BOAMP et avis saisi à la main.
const modalBoamp = () => {
  const s = P.suiviMarches(), d = s.derniere ? new Date(s.derniere) : null;
  C.modal(`<h2>Chercher sur le BOAMP</h2><p class="sub">Avis de marché encore ouverts, gardés s'ils touchent tes métiers : copieurs, téléphonie, internet, informatique</p>
  <form id="bp_f" class="grid mt2" novalidate><label class="f">Départements suivis<input type="text" id="bp_deps" maxlength="120" value="${esc(s.proposes.join(', '))}" placeholder="88, 54, 70" autocomplete="off"></label>
    <p class="foot-note">${C.icon('info')}Sépare les départements par une virgule. La recherche repart d'elle-même quand tu ouvres le radar, au plus une fois par jour. Un avis que tu retires ne revient pas.${d ? ` Dernière recherche le ${C.fdate(d)} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}${s.retenus != null ? `, ${pl(s.retenus, 'avis retenu')}` : ''}.` : ''}</p>
    <div class="acts"><button class="btn pri" type="submit" id="bp_ok">${C.icon('refresh')}Chercher</button><button class="btn" type="button" data-close>Annuler</button></div></form>`);
  const i = C.$('#bp_deps'); if (i) i.focus();
};
const SOURCES_SAISIE = [['profil_acheteur', "Plateforme (profil d'acheteur)"], ['autre', 'Courrier, relation, presse']];
// Création (sans argument) ou correction d'une consultation saisie à la main.
const modalMarche = l => {
  const n = l || {}, d = n.date_limite ? new Date(n.date_limite) : null, deux = x => String(x).padStart(2, '0'), val = x => esc(x == null ? '' : x);
  C.modal(`<h2>${l ? 'Modifier la consultation' : 'Nouvelle consultation'}</h2><p class="sub">${l ? 'La correction est visible par toute l\'équipe' : 'Repérée hors du BOAMP : toute l\'équipe la verra dans Marchés publics, et tu pourras y déposer le DCE'}</p>
  <form id="am_f" class="grid mt2" ${l ? `data-id="${esc(l.id)}"` : ''} novalidate><label class="f">Acheteur<input type="text" id="am_acheteur" maxlength="200" required list="am_comptes" autocomplete="off" value="${val(n.acheteur_nom)}" placeholder="Ville de …"></label>
    <datalist id="am_comptes">${C.mesComptes().map(c => `<option value="${esc(c.nom)}">`).join('')}</datalist>
    <label class="f">Objet de la consultation<input type="text" id="am_titre" maxlength="500" required value="${val(n.titre)}" placeholder="Location et maintenance de copieurs multifonctions"></label>
    <div class="grid g2"><label class="f">Réponse avant le<input type="date" id="am_date" required min="${O.jourISO(new Date())}" value="${d ? O.jourISO(d) : ''}"></label>
      <label class="f">Heure limite<input type="time" id="am_heure" value="${d ? `${deux(d.getHours())}:${deux(d.getMinutes())}` : '12:00'}"></label>
      <label class="f">Métier<select id="am_metier">${optsMetier(l ? window.Vue.LIBELLES.METIERS[n.metier] || 'Autre' : 'Copieurs')}</select></label>
      ${l ? '' : `<label class="f">Trouvée sur<select id="am_source">${SOURCES_SAISIE.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>`}</div>
    <label class="f">Lien de la consultation, facultatif<input type="text" inputmode="url" id="am_url" maxlength="500" value="${val(n.url)}" placeholder="https://… (page de la plateforme : Co'Pro s'en sert pour récupérer le DCE)"></label>
    <div class="grid g2"><label class="f">Procédure, facultatif<input type="text" id="am_proc" maxlength="120" value="${val(n.type_procedure)}" placeholder="Procédure adaptée"></label>
      <label class="f">Montant estimé, facultatif<span class="unit"><input type="number" id="am_montant" min="0" step="any" value="${val(n.montant_estime)}"><i>€</i></span></label>
      <label class="f">SIRET de l'acheteur, facultatif<input type="text" id="am_siret" maxlength="17" inputmode="numeric" value="${val(n.acheteur_siret)}" placeholder="14 chiffres"></label></div>
    <div class="acts"><button class="btn pri" type="submit">${l ? 'Enregistrer' : `${C.icon('ajout')}Créer la consultation`}</button><button class="btn" type="button" data-close>Annuler</button></div></form>`);
  const t = C.$('#am_acheteur'); if (t && !l) t.focus();
};
C.modifierMarche = id => { const l = St().ligne('marches', id); if (l) modalMarche(l); };
// Nouvelle affaire depuis la page d'un compte (même formulaire, sans appel d'offres), et ouverture d'une affaire existante.
// Sans compte donné (bouton du pipeline) : choix parmi les comptes du portefeuille.
const modalNouvelleAffaire = c => {
  const comptes = c ? [] : C.mesComptes().slice().sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  if (!c && !comptes.length) return C.modal(`<h2>Nouvelle affaire</h2><p class="empty mt">Aucun compte où rattacher l'affaire : crée d'abord le compte.</p>
    <div class="acts"><button class="btn pri" data-go="portefeuille" data-close>Ouvrir le portefeuille</button></div>`);
  C.modal(`<h2>Nouvelle affaire</h2>${c ? `<p class="sub">${esc(c.nom)}</p>` : ''}
  <form id="aff_f" class="grid mt2">${c ? `<input type="hidden" id="aff_compte" value="${esc(c.id)}">`
    : `<label class="f">Compte<select id="aff_compte"><option value="">Choisis le compte</option>${comptes.map(k => `<option value="${esc(k.id)}">${esc(k.nom)}${k.ville ? ` (${esc(k.ville)})` : ''}</option>`).join('')}</select></label>`}
    <label class="f">Titre<input type="text" id="aff_titre" maxlength="200" required placeholder="Renouvellement du copieur de l'accueil"></label>
    <div class="grid g2"><label class="f">Métier<select id="aff_metier">${optsMetier('Copieurs')}</select></label>
      <label class="f">Montant estimé, facultatif<span class="unit"><input type="number" id="aff_montant" min="0" step="any"><i>€</i></span></label>
      <label class="f">Signature prévue, facultatif<input type="date" id="aff_date"></label></div>
    <p class="foot-note">${C.icon('info')}L'affaire démarre en « Découverte » ; tu la fais avancer depuis le pipeline ou depuis ce compte.</p>
    <div class="acts"><button class="btn pri" type="submit">${C.icon('ajout')}Créer l'affaire</button><button class="btn" type="button" data-close>Annuler</button></div></form>`);
  const t = C.$(c ? '#aff_titre' : '#aff_compte'); if (t) t.focus();
};
C.nouvelleAffaire = id => { const c = C.compte(id); if (c) modalNouvelleAffaire(c); };
C.ouvrirAffaire = id => { const o = D.opps.find(x => x.id === id); if (o) modalAffaire(o); };
// ---------- Listes de référence (administrateur) : règles de l'import Excel ----------
const LISTES = {
  opposition: ['Opposition', "Structures, personnes, e-mails ou SIRET à ne pas démarcher : signalés et écartés à l'import", 'Mairie de …, prénom nom, e-mail ou SIRET'],
  groupe: ['Groupes', "Enseignes et groupes privés : signalés à l'import (la décision se prend au siège)", 'Nom du groupe'],
  centrale: ["Centrales d'achat", "Achats centralisés : signalés à l'import", 'Nom de la centrale'],
  naf_hors_cible: ['Activités hors cible', "Codes NAF écartés à l'import, en plus de ceux prévus d'office", '56.10A'] };
P.listes = type => St().lignes('listes_reference').filter(l => l.type === type).sort((a, b) => String(a.valeur).localeCompare(String(b.valeur), 'fr'));
P.ajouterReference = async (type, valeur, notes) => {
  exigerAdmin();
  if (!LISTES[type]) throw erreur('Liste inconnue.');
  let v = texte(valeur, 300);
  if (!v) throw erreur('Valeur manquante.', 'valeur');
  if (type === 'naf_hors_cible') {
    v = v.replace(/\s/g, '').toUpperCase();
    if (!/^\d{2}\.?\d{2}[A-Z]$/.test(v)) throw erreur('Code NAF : quatre chiffres et une lettre, par exemple 56.10A.', 'valeur');
    if (!v.includes('.')) v = `${v.slice(0, 2)}.${v.slice(2)}`;
  }
  const cle = O.norm(v), deja = St().toutes('listes_reference').find(l => l.type === type && O.norm(l.valeur) === cle);
  if (deja && !deja.deleted_at) throw erreur('Déjà dans la liste.', 'valeur');
  if (deja) return St().enregistrer('listes_reference', { id: deja.id, valeur: v, notes: texte(notes, 500), deleted_at: null });
  return St().enregistrer('listes_reference', { type, valeur: v, notes: texte(notes, 500) });
};
P.retirerReference = async id => {
  exigerAdmin();
  const l = St().ligne('listes_reference', id);
  if (!l || l.deleted_at) throw erreur('Valeur introuvable.');
  return St().supprimer('listes_reference', id);
};
const R = { type: 'opposition' };
const corpsListe = () => {
  const l = P.listes(R.type), [, sous, ex] = LISTES[R.type];
  return `<p class="sub">${esc(sous)}</p>
  <form id="lr_f" class="grid g2 mt2" novalidate><label class="f">Ajouter<input type="text" id="lr_v" maxlength="300" placeholder="${esc(ex)}" autocomplete="off"></label>
    <label class="f">Note, facultatif<input type="text" id="lr_n" maxlength="500" autocomplete="off" placeholder="Demande reçue le …"></label>
    <div class="acts wide"><button class="btn pri" type="submit">${C.icon('ajout')}Ajouter</button></div></form>
  <div class="mt2">${l.map(x => `<div class="row"><div class="t"><b>${esc(x.valeur)}</b>${x.notes ? `<br><small>${esc(x.notes)}</small>` : ''}</div><button class="btn sm ghost" type="button" data-lrsuppr="${esc(x.id)}">Retirer</button></div>`).join('') || '<p class="empty">Liste vide.</p>'}</div>`;
};
const modalListes = () => {
  C.modal(`<h2>Listes de l'import</h2><div class="chips mt2" role="group" aria-label="Liste">${Object.entries(LISTES).map(([k, [l]]) => `<button class="chip" type="button" data-lr="${k}" aria-pressed="${k === R.type}">${l} <span class="sub">${P.listes(k).length}</span></button>`).join('')}</div>
    <div id="lr_corps">${corpsListe()}</div><div class="acts"><button class="btn" type="button" data-close>Fermer</button></div>`, true);
  const i = C.$('#lr_v'); if (i) i.focus();
};
const rafraichirListes = () => {
  const b = C.$('#lr_corps'); if (b) b.innerHTML = corpsListe();
  document.querySelectorAll('[data-lr]').forEach(x => { x.setAttribute('aria-pressed', String(x.dataset.lr === R.type)); const s = x.querySelector('.sub'); if (s) s.textContent = P.listes(x.dataset.lr).length; });
  const i = C.$('#lr_v'); if (i) i.focus();
};
const carteListes = () => `<section class="card"><div class="bandh"><h2>Listes de l'import</h2><button class="btn sm" id="listes">${C.icon('filtre')}Gérer</button></div>
  ${Object.entries(LISTES).map(([k, [l]]) => `<div class="row"><div class="t"><b>${l}</b></div><span class="sub">${P.listes(k).length}</span></div>`).join('')}
  <p class="foot-note">${C.icon('info')}Appliquées à chaque import Excel, en plus des règles prévues</p></section>`;
// ---------- Journal des modifications (administrateur, lu sur le serveur, jamais gardé sur le poste) ----------
const TABLES_J = { profils: 'Utilisateur', comptes: 'Compte', contacts: 'Contact', documents: 'Document', catalogue_produits: 'Catalogue', grilles_location: 'Grille de location',
  grilles_location_tranches: 'Tranche de grille', parametres: 'Réglage', listes_reference: 'Liste de référence', imports: 'Import' };
const COLS_J = { owner: 'commercial', ne_pas_contacter: 'opposition', opposition_le: "date d'opposition", role: 'rôle', statut: 'statut', secteur: 'secteur',
  quota_ia_mensuel_usd: 'plafond IA', chemin_storage: 'fichier', pa: "prix d'achat", pv: 'prix de vente', fas_pa: 'FAS achat', fas_pv: 'FAS vente', actif: 'actif',
  majoration_hors_prelevement: 'majoration', coefficient_pct: 'coefficient', montant_min: 'minimum', montant_max: 'maximum', valeur: 'valeur', type: 'type', nom_fichier: 'fichier' };
const FILTRES_J = [['', 'Tout'], ['comptes,contacts,documents', 'Comptes et contacts'], ['profils', 'Utilisateurs'],
  ['catalogue_produits,grilles_location,grilles_location_tranches,imports', 'Tarifs et imports'], ['parametres,listes_reference', 'Réglages']];
P.lireJournal = async ({ tables = '', avant = null, limite = 50 } = {}) => {
  exigerAdmin();
  if (C.estDemo()) return [];
  let q = `select=id,cree_le,auteur,table_nom,operation,ligne_id,colonnes,details&order=id.desc&limit=${Math.max(1, Math.min(200, limite | 0))}`;
  const t = String(tables || '').split(',').filter(x => TABLES_J[x]);
  if (t.length) q += `&table_nom=in.(${t.join(',')})`;
  if (avant != null && Number.isFinite(Number(avant))) q += `&id=lt.${Number(avant)}`;
  // Les images du modèle des offres pèsent plusieurs Mo et ne se lisent pas ici : la ligne « Modèle des offres » suffit.
  q += '&or=(ligne_id.is.null,ligne_id.not.like.offre_images_*)';
  const l = await window.Supa.lire('journal', q);
  return Array.isArray(l) ? l : [];
};
const court = s => (s.length > 80 ? s.slice(0, 77) + '…' : s);
const valJ = (col, v) => {
  if (v == null || v === '') return '—';
  if (col === 'owner') return nomDe(String(v));
  if (col === 'deleted_at') return v ? 'oui' : 'non';
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (typeof v === 'object') { const s = JSON.stringify(v); return s === '{}' || s === '[]' ? '—' : s.includes('data:image') ? 'image' : court(s); }
  const s = String(v);
  if (/^data:/.test(s)) return 'image';
  if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(s)) { const d = new Date(s.length === 10 ? s + 'T12:00:00' : s); return isNaN(d) ? s : C.fdate(d); }
  return court(s);
};
const changeJ = (d, k) => (d && typeof d === 'object' && d[k] && typeof d[k] === 'object' && ('avant' in d[k] || 'apres' in d[k]) ? d[k] : null);
P.actionJournal = j => {
  if (j.operation === 'insert') return 'créé';
  if (j.operation === 'delete') return 'effacé pour de bon';
  const x = changeJ(j.details, 'deleted_at');
  if (x && !x.avant && x.apres) return 'supprimé';
  if (x && x.avant && !x.apres) return 'rétabli';
  return 'modifié';
};
const objetJ = j => {
  const id = j.ligne_id, d = j.details || {}, v = k => { const x = d[k]; return x && typeof x === 'object' && ('apres' in x || 'avant' in x) ? x.apres || x.avant : x; };
  if (j.table_nom === 'comptes') { const l = St().ligne('comptes', id); return l ? l.nom : ''; }
  if (j.table_nom === 'contacts') { const l = St().ligne('contacts', id); return l ? [l.prenom, l.nom].filter(Boolean).join(' ') : ''; }
  if (j.table_nom === 'profils') return nomDe(String(id));
  if (j.table_nom === 'parametres') return PARAMS[id] ? PARAMS[id].split(/ :|,/)[0] : String(id || '');
  if (j.table_nom === 'catalogue_produits') { const l = St().ligne('catalogue_produits', id); return l ? l.libelle : ''; }
  if (j.table_nom === 'imports') return valJ('', v('nom_fichier'));
  if (j.table_nom === 'listes_reference') return [v('type'), v('valeur')].filter(x => x != null && typeof x !== 'object').join(' : ');
  return '';
};
P.detailsJournal = j => {
  const d = j.details || {};
  return (Array.isArray(j.colonnes) ? j.colonnes : []).filter(k => k !== 'deleted_at' && !(j.table_nom === 'parametres' && k === 'valeur' && j.operation !== 'update')).map(k => {
    const x = changeJ(d, k), nom = COLS_J[k] || k;
    return x ? `${nom} : ${valJ(k, x.avant)} → ${valJ(k, x.apres)}` : d[k] == null ? '' : `${nom} : ${valJ(k, d[k])}`;
  }).filter(Boolean).join(' ; ');
};
const J = { lignes: [], filtre: '', fin: false, charge: false };
const ligneJ = j => {
  const d = new Date(j.cree_le), o = objetJ(j), det = P.detailsJournal(j);
  return `<div class="row jr"><div class="t"><b>${esc(TABLES_J[j.table_nom] || j.table_nom)} ${esc(P.actionJournal(j))}</b>${o ? ` : ${esc(o)}` : ''}${det ? `<br><small>${esc(det)}</small>` : ''}</div>
    <small class="sub nowrap">${isNaN(d) ? '' : `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`}<br>${esc(j.auteur ? nomDe(String(j.auteur)) : 'Serveur')}</small></div>`;
};
const chargerJournal = async nouveau => {
  if (J.charge) return;
  J.charge = true;
  if (nouveau) { J.lignes = []; J.fin = false; }
  const boite = () => C.$('#jr_liste'), plus = () => C.$('#jr_plus');
  if (nouveau && boite()) boite().innerHTML = '<p class="sub">Lecture du journal…</p>';
  try {
    const l = await P.lireJournal({ tables: J.filtre, avant: J.lignes.length ? J.lignes[J.lignes.length - 1].id : null, limite: 50 });
    J.lignes.push(...l); J.fin = l.length < 50;
    if (boite()) boite().innerHTML = J.lignes.map(ligneJ).join('') || '<p class="empty">Rien dans le journal pour ce choix.</p>';
    if (plus()) plus().hidden = J.fin;
  } catch (e) {
    if (boite()) boite().innerHTML = `<div class="alerte bad">${esc(e && e.message ? e.message : 'Lecture du journal impossible')}. Vérifie la connexion puis réessaie.</div>`;
  } finally { J.charge = false; }
};
const modalJournal = () => {
  J.filtre = '';
  C.modal(`<h2>Journal des modifications</h2><p class="sub">Tenu par le serveur : rôles, attributions de comptes, oppositions, tarifs, réglages. Personne ne peut le modifier ni l'effacer.</p>
    <div class="chips mt2" role="group" aria-label="Filtrer le journal">${FILTRES_J.map(([v, l]) => `<button class="chip" type="button" data-jf="${v}" aria-pressed="${v === J.filtre}">${l}</button>`).join('')}</div>
    <div id="jr_liste" class="mt2" aria-live="polite"></div>
    <div class="acts"><button class="btn" type="button" id="jr_plus" hidden>Plus ancien</button><button class="btn" type="button" data-close>Fermer</button></div>`, true);
  chargerJournal(true);
};
// Société et offres (Administration) : logos, présentation et coordonnées repris sur les offres, pénalité de rachat par défaut.
const ligneBande = () => { const b = P.logosBande();
  return `<div class="row logos-adm"><div class="t"><b>Logos du bandeau</b><br><small>Marques, partenaires, labels : en bas de la première page des offres (${LOGOS_MAX} au plus)</small>
    ${b.length ? `<div class="logos-vignettes">${b.map((x, i) => `<span class="logo-vign"><img src="${x.image}" alt="${esc(x.nom || 'Logo ' + (i + 1))}"><button class="btn sm ico ghost" data-logoret="${i}" aria-label="Retirer ${esc(x.nom || 'ce logo')}">${C.icon('trash')}</button></span>`).join('')}</div>` : ''}
    <span class="bandh-acts logo-acts">${b.length < LOGOS_MAX ? `<button class="btn sm" id="logosadd">${C.icon('import')}Ajouter</button>` : ''}</span></div><input type="file" id="logosfile" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple hidden></div>`; };
// Modèle des offres : importé d'un dossier préparé (photos, partenaires, références, fiches des machines).
const ligneModele = () => { const m = window.Offre.modele(), n = Object.keys(m.images).length;
  return `<div class="row"><div class="t"><b>Modèle des offres</b><br><small>${m.importe ? `Importé${m.le ? ` le ${esc(C.fdate(new Date(m.le + 'T12:00:00')))}` : ''} : ${n} image${n > 1 ? 's' : ''}, ${m.fiches.length} fiche${m.fiches.length > 1 ? 's' : ''} de machine` : 'Pas encore importé : les offres sortent avec des pages neutres'}</small>
    <span class="bandh-acts logo-acts">${m.importe ? '<button class="btn sm ghost" id="ofmretirer">Retirer</button>' : ''}<button class="btn sm" id="ofmimport">${C.icon('import')}${m.importe ? 'Remplacer' : 'Importer'}</button></span></div></div>`; };
const carteSociete = () => { const v = objet(P.param('societe')), ag = objet(P.param('agence')), pen = P.penaliteRachat(), c = (k, l, o = '') => `<label class="f">${l}<input type="text" data-soc="${k}" maxlength="${SOC[k]}" value="${val(v[k])}" ${o}></label>`;
  const agTxt = [ag.adresse, [ag.cp, ag.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return `<section class="card wide"><div class="bandh"><h2>Société et offres</h2><span class="sub">en tête des offres et des réponses aux marchés</span></div>
    <div class="grid g2 soc-g"><div>${ligneLogo()}${ligneBande()}${ligneModele()}</div>
    <div class="grid g2 soc-champs">${c('nom', 'Nom de la société', 'placeholder="Raison sociale" autocomplete="organization"')}${c('siret', 'SIRET', 'inputmode="numeric" placeholder="14 chiffres"')}
      ${c('telephone', 'Téléphone', 'inputmode="tel" autocomplete="tel"')}${c('email', 'E-mail', 'inputmode="email" autocomplete="email" spellcheck="false"')}
      ${c('site', 'Site internet', 'inputmode="url" spellcheck="false" placeholder="www.exemple.fr"')}${c('adresse', 'Adresse du siège', `placeholder="${esc(agTxt ? 'vide : ' + agTxt : 'Numéro et rue')}"`)}
      ${c('cp', 'Code postal', 'inputmode="numeric" maxlength="5"')}${c('ville', 'Ville')}</div></div>
    <label class="f mt2 soc-pres">Présentation de la société<textarea data-soc="presentation" rows="6" maxlength="${SOC.presentation}" placeholder="Par exemple : nous accompagnons les mairies et les organismes publics en téléphonie, internet et fibre, informatique et cybersécurité, copieurs et impression, maintenance et optimisation des coûts.">${val(v.presentation)}</textarea><small class="sub">Introduction des offres : métiers, atouts, agences, clients. Une ligne vide sépare deux paragraphes.</small></label>
    <div class="soc-pied"><label class="f">Pénalité de rachat par défaut<span class="unit"><input type="number" id="penrachat" min="-50" max="100" step="any" value="${pen == null ? '' : esc(pen)}" placeholder="aucune"><i>%</i></span></label>
      <p class="foot-note">${C.icon('info')}Proposée dans le calcul du rachat quand le contrat ne précise pas la sienne</p></div></section>`; };
// Logo des documents remis au client (Administration).
const ligneLogo = () => { const l = P.logo();
  return `<div class="row">${l ? `<img class="logo-apercu" src="${l}" alt="Logo actuel">` : '<span class="logo-ste big">Ta société</span>'}<div class="t"><b>Logo des documents</b><br><small>Propositions, études d'économies, réponses aux marchés</small>
    <span class="bandh-acts logo-acts">${l ? '<button class="btn sm ghost" id="logosuppr">Retirer</button>' : ''}<button class="btn sm" id="logo">${C.icon('import')}${l ? 'Changer' : 'Choisir'}</button></span></div><input type="file" id="logofile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></div>`; };
const modalProfil = u => {
  const p = u._ligne || {}, soi = u.id === S.as, obj = P.objectifs(), def = P.plafondEquipe(), unite = C.estDemo() ? D.ia.unite : '$';
  const role = P.ROLES[p.role] ? p.role : 'commercial', vis = p.visibilite || 'portefeuille', voit = new Set((p.voit || []).map(String));
  const autres = D.equipe.filter(x => x.id !== u.id && x.statut !== 'en attente');
  C.modal(`<h2>${esc(u.nom)}</h2><p class="sub">${u.email ? esc(u.email) + ', ' : ''}${esc(u.statut)}</p>
  <form id="pf_f" class="grid mt2" data-id="${esc(u.id)}"><div class="grid g2">
    <label class="f">Prénom et nom<input type="text" id="pf_nom" maxlength="120" autocomplete="off" value="${val(p.nom_complet)}" placeholder="Sur les offres : « Présenté par »"></label>
    <label class="f">Rôle<select id="pf_role" ${soi ? 'disabled' : ''}>${Object.entries(P.ROLES).map(([k, l]) => `<option value="${k}" ${k === role ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f pf-vis" ${role === 'admin' ? 'hidden' : ''}>Voit les comptes et les actions de<select id="pf_vis">${Object.entries(P.VISIBILITES).map(([k, l]) => `<option value="${k}" ${k === vis ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <fieldset class="f pf-voit wide" id="pf_voit" ${role === 'admin' || vis !== 'choix' ? 'hidden' : ''}><legend>Collègues dont il voit les comptes</legend>
      ${autres.length ? `<div class="chips">${autres.map(x => `<label class="chk"><input type="checkbox" name="pf_voit" value="${esc(x.id)}" ${voit.has(x.id) ? 'checked' : ''}>${esc(x.nom)}</label>`).join('')}</div>` : '<p class="sub">Aucun autre utilisateur actif pour le moment.</p>'}</fieldset>
    <label class="chk pf-mod wide" ${role === 'admin' || vis === 'portefeuille' ? 'hidden' : ''}><input type="checkbox" id="pf_mod" ${p.modifie_visibles ? 'checked' : ''}>Peut aussi modifier et réattribuer ces comptes (sinon lecture seule)</label>
    <label class="f">Secteur<input type="text" id="pf_secteur" maxlength="60" value="${val(p.secteur)}" placeholder="Par exemple : VOS2"></label>
    <label class="f">Objectif de marge par mois<span class="unit"><input type="number" id="pf_obj" min="0" step="any" value="${val(obj[u.id])}" placeholder="${obj.defaut != null ? 'défaut : ' + nf(obj.defaut) : 'non défini'}"><i>€</i></span></label>
    <label class="f">Plafond de l'assistant par mois<span class="unit"><input type="number" id="pf_quota" min="0" step="any" value="${val(p.quota_ia_mensuel_usd)}" placeholder="${def != null ? 'défaut : ' + def.toLocaleString('fr-FR') : 'par défaut'}"><i>${unite}</i></span></label></div>
    ${soi ? `<p class="foot-note">${C.icon('info')}Ton propre rôle se change par un autre administrateur.</p>` : `<p class="foot-note">${C.icon('cadenas')}Administrateur : tout, plus les réglages. Voir au-delà de son portefeuille, comme les droits d'administrateur, demande la double authentification : l'appli la propose à la connexion.</p>`}
    <div class="acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Annuler</button></div></form>`);
};
const modalQuestion = retour => { const Q = P.questionnaire();
  C.modal(`<h2>Nouvelle question</h2><p class="sub">Elle s'ajoute à la fiche de prospection de toute l'équipe.</p>
  <form id="nq_f" class="grid mt2" novalidate${retour ? ' data-retour="1"' : ''}><label class="f">Section<select id="nq_s">${Q.map(s => `<option value="${esc(s.id)}">${esc(s.titre)}</option>`).join('')}</select></label>
    <label class="f">Question<input type="text" id="nq_l" maxlength="200" required placeholder="Par exemple : projet de vidéoprotection ?"></label>
    <label class="f">Type de réponse<select id="nq_t">${Object.entries(TYPES_LIB).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <label class="f qe-choix" id="nq_ob" hidden>Choix, un par ligne<textarea id="nq_o" rows="4" maxlength="3000" placeholder="Mairie&#10;École&#10;Ateliers"></textarea></label>
    <label class="f">Aide, facultatif<input type="text" id="nq_a" maxlength="400" placeholder="Affichée sous la question"></label>
    <div class="acts"><button class="btn pri" type="submit" id="nq_ok">Ajouter au questionnaire</button><button class="btn" type="button" ${retour ? 'id="qe_retour"' : 'data-close'}>${retour ? 'Retour' : 'Annuler'}</button></div></form>`, !!retour);
  const l = C.$('#nq_l'); if (l) l.focus(); };
// Éditeur du questionnaire : sections, questions, déplacer, modifier, retirer.
const corpsQE = () => {
  const Q = P.questionnaire(), n = Q.flatMap(s => s.qs).length;
  return Q.map((s, k) => `<h3 class="qe-s">${esc(s.titre || s.id)} <span class="sub">${s.qs.length}</span></h3>
  ${s.qs.map((q, i) => {
    const haut = k === 0 && i === 0, bas = k === Q.length - 1 && i === s.qs.length - 1;
    const meta = [TYPES_LIB[q.ty] || q.ty, Array.isArray(q.o) && q.ty !== 'oui' ? q.o.slice(0, 4).join(', ') + (q.o.length > 4 ? '…' : '') : '', q.t ? 'fiche papier' : '', typeof q.si === 'string' ? q.si : ''].filter(Boolean).join(' · ');
    return `<div class="row qe"><div class="t"><b>${esc(q.l)}</b><br><small>${esc(meta)}</small></div><span class="qe-acts">
      <button class="btn sm ghost ico" type="button" data-qmonte="${esc(q.id)}" aria-label="Monter « ${esc(q.l)} »" data-tip="Monter"${haut ? ' disabled' : ''}>↑</button>
      <button class="btn sm ghost ico" type="button" data-qdescend="${esc(q.id)}" aria-label="Descendre « ${esc(q.l)} »" data-tip="Descendre"${bas ? ' disabled' : ''}>↓</button>
      <button class="btn sm ghost" type="button" data-qmodif="${esc(q.id)}">Modifier</button>
      <button class="btn sm ghost" type="button" data-qsuppr="${esc(q.id)}"${n <= 1 ? ' disabled' : ''}>Retirer</button></span></div>`; }).join('') || '<p class="empty">Aucune question : la section n\'apparaît pas sur la fiche.</p>'}`).join('');
};
const modalQuestionnaire = () => {
  C.modal(`<h2>Questionnaire de l'équipe</h2><p class="sub">La fiche de prospection de toute l'équipe. Les questions de la fiche de base nourrissent les pistes : les retirer les désactive.</p>
  <div id="qe_corps" class="mt2">${corpsQE()}</div>
  <div class="acts"><button class="btn pri" type="button" id="qe_add">${C.icon('ajout')}Question</button>${P.param('questionnaire') ? '<button class="btn ghost" type="button" id="qe_reset">Revenir à la fiche de base</button>' : ''}<button class="btn" type="button" data-close>Fermer</button></div>`, true);
};
const rafraichirQE = () => { const b = C.$('#qe_corps'); if (b) b.innerHTML = corpsQE(); };
const modalModifierQ = id => {
  let q; try { q = trouverQ(P.questionnaire(), String(id)).q; } catch (e) { echec(e); return; }
  const choix = ['ch', 'multi'].includes(q.ty), b = baseQ().get(q.id);
  C.modal(`<h2>Modifier la question</h2><p class="sub">${esc([TYPES_LIB[q.ty] || q.ty, q.t ? 'fiche papier' : '', typeof q.si === 'string' ? q.si : ''].filter(Boolean).join(' · '))}</p>
  <form id="eq_f" class="grid mt2" data-qid="${esc(q.id)}" novalidate>
    <label class="f">Question<input type="text" id="eq_l" maxlength="200" required value="${esc(q.l)}"></label>
    ${choix ? `<label class="f">Choix, un par ligne<textarea id="eq_o" rows="5" maxlength="3000">${esc((q.o || []).join('\n'))}</textarea></label>
    ${b ? `<p class="foot-note">${C.icon('info')}Choix de la fiche de base : tu peux en ajouter ou changer l'ordre, pas en retirer (les pistes les lisent)</p>` : ''}` : ''}
    <label class="f">Aide, facultatif<input type="text" id="eq_a" maxlength="400" value="${esc(q.aide || '')}" placeholder="Affichée sous la question"></label>
    <div class="acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" id="qe_retour">Retour</button></div></form>`, true);
  const l = C.$('#eq_l'); if (l) l.focus();
};
const nomDe = id => (D.equipe.find(u => u.id === id) || {}).nom || 'Utilisateur';

// ---------- Glisser-déposer du pipeline (souris) ; au clavier, Entrée sur une carte ouvre l'affaire ----------
let glisse = null;
const deplacer = (o, etape) => { if (etape === 'Gagné') return modalGagne(o); ecrire(() => P.changerEtape(o.id, etape), `« ${o.titre} » passe en ${etape}`); };
document.addEventListener('dragstart', e => { const k = e.target.closest && e.target.closest('.kc'); if (!k) return; glisse = k.dataset.oppId; e.dataTransfer.setData('text/plain', glisse); e.dataTransfer.effectAllowed = 'move'; k.classList.add('drag'); });
document.addEventListener('dragend', e => { const k = e.target.closest && e.target.closest('.kc'); if (k) k.classList.remove('drag'); glisse = null; document.querySelectorAll('.col.over').forEach(c => c.classList.remove('over')); });
document.addEventListener('dragover', e => { if (!glisse) return; const c = e.target.closest && e.target.closest('.kan .col'); if (!c) return; e.preventDefault(); document.querySelectorAll('.col.over').forEach(x => x !== c && x.classList.remove('over')); c.classList.add('over'); });
document.addEventListener('drop', e => { if (!glisse) return; const c = e.target.closest && e.target.closest('.kan .col'); if (!c) return; e.preventDefault(); c.classList.remove('over');
  const o = D.opps.find(x => x.id === glisse); glisse = null; if (o && o.etape !== c.dataset.etape) deplacer(o, c.dataset.etape); });

// ---------- Pipeline : filtres, présentation, tri, boutons des cartes, lignes de la liste ----------
const majPipe = sel => { C.render(); const b = sel && C.$(sel); if (b) { b.focus({ preventScroll: true }); if (b.closest('.chips')) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } };
const ouvrirLigne = r => {
  const id = r.dataset.oppId;
  if (r.dataset.perdue) { const o = perdues().find(x => x.id === id); if (o) modalPerdue(o); return; }
  const o = D.opps.find(x => x.id === id); if (o) modalAffaire(o);
};
document.addEventListener('click', e => {
  if (!e.target.closest) return;
  if (e.target.closest('#pipe-raz')) { e.preventDefault(); Object.assign(pv(), { q: '', metier: '', vigie: '' }); majPipe('#pipe-q'); return; }
  const r = e.target.closest('.pl-row'); if (r && !e.target.closest('a, button')) { ouvrirLigne(r); return; }
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (d.pvue) { pv().vue = d.pvue; majPipe(`[data-pvue="${d.pvue}"]`); }
  else if (d.pmet !== undefined) { pv().metier = d.pmet; majPipe(`[data-pmet="${d.pmet}"]`); }
  else if (d.pvigie !== undefined) { const p = pv(); p.vigie = d.pvigie && p.vigie !== d.pvigie ? d.pvigie : ''; majPipe(`[data-pvigie="${d.pvigie}"]`); }
  else if (d.pstat) { pv().statut = d.pstat; majPipe(`[data-pstat="${d.pstat}"]`); }
  else if (d.petape) { pv().etapeTel = d.petape; majPipe(`[data-petape="${d.petape}"]`); }
  else if (d.ptri) { const p = pv(); p.sens = p.tri === d.ptri ? -p.sens : 1; p.tri = d.ptri; majPipe(`[data-ptri="${d.ptri}"]`); }
  else if (d.pav) { const o = D.opps.find(x => x.id === d.pav), E = ouvertesE(), i = o ? E.indexOf(o.etape) : -1; if (o && i >= 0 && i < E.length - 1) deplacer(o, E[i + 1]); }
  else if (d.pgagne) { const o = D.opps.find(x => x.id === d.pgagne); if (o) modalGagne(o); }
  else if (d.prouvre) ecrire(() => P.changerEtape(d.prouvre, 'decouverte'), 'Affaire rouverte en Découverte', () => C.close());
});
// Recherche : seuls les résultats sont redessinés (le champ garde le curseur).
document.addEventListener('input', e => { if (e.target.id !== 'pipe-q') return; pv().q = e.target.value; const r = C.$('#pipe-res'); if (r) r.innerHTML = resultatsPipe(); });
document.addEventListener('change', e => { if (e.target.id !== 'pipe-vigie') return; pv().vigie = e.target.value; majPipe('#pipe-vigie'); });
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.classList || !e.target.classList.contains('pl-row')) return; e.preventDefault(); ouvrirLigne(e.target); });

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
  const k = e.target.closest && e.target.closest('.kc'); if (!k || e.key !== 'Enter' || e.target.closest('a, button')) return;
  const o = D.opps.find(x => x.id === k.dataset.oppId); if (o) { e.preventDefault(); modalAffaire(o); }
});

// ---------- Clics ----------
document.addEventListener('click', e => {
  const k = e.target.closest && e.target.closest('.kc');
  if (k && !e.target.closest('a, button')) { const o = D.opps.find(x => x.id === k.dataset.oppId); if (o) modalAffaire(o); return; }
  const t = e.target.closest && e.target.closest('button, .pil-o'); if (!t) return;
  if (t.classList.contains('pil-o')) { choisirAgence(+t.dataset.i); return; }
  if (t.dataset.twin) { const f = C.$('#' + t.dataset.twin), tb = C.$('#t-' + t.dataset.twin); if (!f || !tb) return; const on = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', on); f.hidden = on; tb.hidden = !on; t.lastChild.textContent = on ? 'Graphique' : 'Tableau'; }
  if (t.dataset.etapeSet) { const o = D.opps.find(x => x.id === t.dataset.oid), et = t.dataset.etapeSet; if (!o) return;
    if (et === 'Gagné') modalGagne(o); else if (et === o.etape) C.close(); else ecrire(() => P.changerEtape(o.id, et), `« ${o.titre} » passe en ${et}`, () => C.close()); }
  if (t.id === 'nouvaff') modalNouvelleAffaire(null);
  if (t.id === 'boamp') modalBoamp();
  if (t.id === 'journal') modalJournal();
  if (t.id === 'listes') modalListes();
  if (t.dataset.lr) { R.type = t.dataset.lr; rafraichirListes(); }
  if (t.dataset.lrsuppr) ecrire(() => P.retirerReference(t.dataset.lrsuppr), 'Retiré de la liste', rafraichirListes);
  if (t.dataset.jf !== undefined) { J.filtre = t.dataset.jf; document.querySelectorAll('[data-jf]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.jf === J.filtre))); chargerJournal(true); }
  if (t.id === 'jr_plus') chargerJournal(false);
  if (t.id === 'addmarche') modalMarche();
  // Retrait d'un appel d'offres : second clic pour confirmer.
  if (t.dataset.retmarche) {
    if (t.dataset.confirme !== '1') { t.dataset.confirme = '1'; t.textContent = 'Confirmer le retrait'; t.classList.replace('ghost', 'pri'); return; }
    ecrire(() => P.retirerMarche(t.dataset.retmarche), "Appel d'offres retiré de la liste de l'équipe");
  }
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
  if (t.id === 'majtarifs') Promise.resolve().then(() => C.tarifs.ouvrirImport()).catch(echec);
  if (t.id === 'logo') { const i = C.$('#logofile'); if (i) i.click(); }
  if (t.id === 'logosuppr') ecrire(() => P.definirLogo(null), 'Logo retiré des documents');
  if (t.id === 'ofmimport') window.Offre.ouvrirImport({ retour: () => { C.close(); C.render(); } });
  if (t.id === 'ofmretirer') {
    if (t.dataset.confirme !== '1') { t.dataset.confirme = '1'; t.textContent = 'Confirmer : offres neutres'; t.classList.replace('ghost', 'pri'); return; }
    ecrire(() => P.retirerModeleOffre(), "Modèle d'offre retiré");
  }
  if (t.id === 'logosadd') { const i = C.$('#logosfile'); if (i) i.click(); }
  if (t.dataset.logoret != null) ecrire(() => P.retirerLogo(+t.dataset.logoret), 'Logo retiré du bandeau');
  if (t.id === 'addq') modalQuestion();
  if (t.id === 'editq' || t.id === 'qe_retour') modalQuestionnaire();
  if (t.id === 'qe_add') modalQuestion(true);
  if (t.dataset.qmonte || t.dataset.qdescend) ecrire(() => P.deplacerQuestion(t.dataset.qmonte || t.dataset.qdescend, t.dataset.qmonte ? -1 : 1), null, () => {
    rafraichirQE(); const b = C.$(`[data-q${t.dataset.qmonte ? 'monte' : 'descend'}="${t.dataset.qmonte || t.dataset.qdescend}"]`); if (b && !b.disabled) b.focus(); });
  if (t.dataset.qmodif) modalModifierQ(t.dataset.qmodif);
  if (t.dataset.qsuppr) {
    if (t.dataset.confirme !== '1') { t.dataset.confirme = '1'; t.textContent = 'Confirmer'; t.classList.replace('ghost', 'pri'); return; }
    ecrire(() => P.supprimerQuestion(t.dataset.qsuppr), 'Question retirée du questionnaire', rafraichirQE);
  }
  if (t.id === 'qe_reset') {
    if (t.dataset.confirme !== '1') { t.dataset.confirme = '1'; t.textContent = 'Confirmer : tout revient à la fiche de base'; t.classList.replace('ghost', 'pri'); return; }
    ecrire(() => P.reinitialiserQuestionnaire(), 'Fiche de base rétablie pour toute l\'équipe', modalQuestionnaire);
  }
});

// ---------- Formulaires des fenêtres ----------
document.addEventListener('submit', e => {
  const f = e.target, v = s => { const el = C.$(s); return el ? el.value : ''; };
  if (!f || !['opp_f', 'perdue_f', 'gagne_f', 'aff_f', 'pf_f', 'nq_f', 'eq_f', 'bp_f', 'am_f', 'lr_f'].includes(f.id)) return;
  e.preventDefault();
  // Un nombre mal saisi se lit comme un champ vide : on le signale au lieu d'effacer la valeur.
  const mauvais = [...f.querySelectorAll('input[type="number"]')].find(x => x.validity && x.validity.badInput);
  if (mauvais) { C.toast('Nombre illisible : corrige le champ'); mauvais.focus(); return; }
  const o = f.dataset.oid ? D.opps.find(x => x.id === f.dataset.oid) : null, titre = o ? o.titre : '';
  if (f.id === 'opp_f') ecrire(() => P.modifierAffaire(f.dataset.oid, { titre: v('#opp_titre'), montant: v('#opp_montant'), metier: v('#opp_metier'), date: v('#opp_date'), marge: v('#opp_marge') }), 'Affaire enregistrée', () => C.close());
  if (f.id === 'perdue_f') ecrire(() => P.perdre(f.dataset.oid, v('#opp_motif')), `« ${titre} » classée perdue`, () => C.close());
  if (f.id === 'gagne_f') ecrire(() => P.gagner(f.dataset.oid, { marge: v('#g_marge'), date: v('#g_date') }), `« ${titre} » gagnée : bravo !`, () => C.close());
  if (f.id === 'aff_f') ecrire(() => P.creerAffaire({ compteId: v('#aff_compte'), titre: v('#aff_titre'), metier: v('#aff_metier'), montant: v('#aff_montant'), date: v('#aff_date'), marcheId: f.dataset.marche }), 'Affaire créée dans le pipeline', () => C.close());
  if (f.id === 'lr_f') ecrire(() => P.ajouterReference(R.type, v('#lr_v'), v('#lr_n')), 'Ajouté à la liste', rafraichirListes);
  if (f.id === 'bp_f') {
    const b = C.$('#bp_ok'), lib = b ? b.innerHTML : '';
    if (b) { if (b.disabled) return; b.disabled = true; b.textContent = 'Recherche en cours…'; }
    ecrire(() => P.importerBoamp(v('#bp_deps')), r => `${pl(r.retenus, 'avis retenu')} sur ${pl(r.vus, 'avis ouvert')} : ${pl(r.nouveaux, 'nouveau', 'nouveaux')}, ${pl(r.maj, 'mis à jour', 'mis à jour')}`,
      () => C.close(), () => { if (b) { b.disabled = false; b.innerHTML = lib; } });
  }
  if (f.id === 'am_f') { const id = f.dataset.id, champs = { titre: v('#am_titre'), acheteur: v('#am_acheteur'), siret: v('#am_siret'), date: v('#am_date'), heure: v('#am_heure'),
    metier: v('#am_metier'), montant: v('#am_montant'), procedure: v('#am_proc'), source: v('#am_source'), url: v('#am_url') };
    if (id) ecrire(() => P.modifierMarche(id, champs), 'Consultation modifiée', () => C.close());
    else ecrire(() => P.ajouterMarche(champs), "Consultation créée : dépose son DCE ici quand tu l'as", l => { C.close(); if (C.marches && C.marches.ouvrir) C.marches.ouvrir(l.id); }); }
  if (f.id === 'pf_f') { const role = C.$('#pf_role'), champs = { nom: v('#pf_nom'), secteur: v('#pf_secteur'), quota: v('#pf_quota'), objectif: v('#pf_obj') };
    if (role && !role.disabled) champs.role = role.value;
    if (!role || role.value !== 'admin') Object.assign(champs, { visibilite: v('#pf_vis'), voit: [...f.querySelectorAll('input[name="pf_voit"]:checked')].map(x => x.value),
      modifie: !!(C.$('#pf_mod') || {}).checked && v('#pf_vis') !== 'portefeuille' });
    ecrire(() => P.modifierProfil(f.dataset.id, champs), 'Profil enregistré', () => C.close()); }
  if (f.id === 'nq_f') ecrire(() => P.ajouterQuestion({ section: v('#nq_s'), libelle: v('#nq_l'), type: v('#nq_t'), options: v('#nq_o'), aide: v('#nq_a') }), 'Question ajoutée au questionnaire', () => {
    if (f.dataset.retour) modalQuestionnaire(); else C.close(); });
  if (f.id === 'eq_f') ecrire(() => P.modifierQuestion(f.dataset.qid, { libelle: v('#eq_l'), aide: v('#eq_a'), options: v('#eq_o') }), 'Question enregistrée', modalQuestionnaire);
});

// ---------- Réglages saisis dans l'administration ----------
document.addEventListener('change', e => {
  const el = e.target, v = el.value;
  if (el.id === 'nq_t') { const b = C.$('#nq_ob'); if (b) b.hidden = !['ch', 'multi'].includes(v); return; }
  if (el.id === 'logofile') { const fi = el.files && el.files[0]; el.value = ''; if (fi) ecrire(() => P.preparerLogo(fi).then(P.definirLogo), 'Logo enregistré : il figure sur les documents remis au client'); return; }
  if (el.id === 'logosfile') { const fs = [...(el.files || [])]; el.value = ''; if (!fs.length) return;
    ecrire(() => Promise.all(fs.slice(0, LOGOS_MAX).map(fi => P.preparerLogoBande(fi).then(image => ({ image, nom: (fi.name || '').replace(/\.[a-z0-9]+$/i, '') })))).then(P.ajouterLogos), fs.length > 1 ? `${fs.length} logos ajoutés au bandeau` : 'Logo ajouté au bandeau'); return; }
  if (el.dataset.soc) { const k = el.dataset.soc; ecrire(() => P.definirSociete({ [k]: v }), 'Société : enregistré', null, err => { if (err && err.champ === k) el.focus(); }); return; }
  if (['margecible', 'plafond', 'objdefaut', 'penrachat'].includes(el.id) && el.validity && el.validity.badInput) { C.toast('Nombre illisible : corrige le champ'); return; }
  if (el.id === 'penrachat') ecrire(() => P.definirPenaliteRachat(v), () => (vide(v) ? 'Pénalité de rachat par défaut retirée' : `Pénalité de rachat par défaut : ${P.penaliteRachat().toLocaleString('fr-FR')} %`), null, () => { const p = P.penaliteRachat(); el.value = p == null ? '' : p; });
  if (el.id === 'margecible') ecrire(() => P.definirMargeCible(v), () => `Marge visée : ${P.margeCible().toLocaleString('fr-FR')} %`, null, () => { const m = P.margeCible(); el.value = m == null ? '' : m; });
  if (el.id === 'plafond') { const u = C.estDemo() ? D.ia.unite : '$';
    ecrire(() => P.definirPlafondIA(v), () => (vide(v) ? "Plafond de l'assistant : valeur par défaut" : `Plafond de l'assistant : ${P.plafondEquipe().toLocaleString('fr-FR')} ${u} par mois et par personne`), null, () => { const d = P.plafondEquipe(); el.value = d == null ? '' : d; }); }
  if (el.id === 'objdefaut') ecrire(() => P.definirObjectif('defaut', v), () => (vide(v) ? 'Objectif par défaut retiré' : `Objectif par défaut : ${C.eur(P.objectifs().defaut)} de marge par mois`), null, () => { const d = P.objectifs().defaut; el.value = d == null ? '' : d; });
  if (el.id === 'pagetour') ecrire(() => P.definirPageTournee(v), vide(v) ? 'Page Tournée par défaut rétablie' : 'Adresse de la page Tournée enregistrée', null, () => { el.value = D.pageTournee; });
});

// Fenêtre d'un utilisateur : un rôle propose sa visibilité par défaut ; les champs suivent les choix.
document.addEventListener('change', e => {
  const t = e.target; if (!t || (t.id !== 'pf_role' && t.id !== 'pf_vis')) return;
  const role = C.$('#pf_role'), vis = C.$('#pf_vis'), mod = C.$('#pf_mod'); if (!role || !vis) return;
  if (t.id === 'pf_role' && role.value !== 'admin') { const d = P.visibiliteParDefaut(role.value); vis.value = d.visibilite; if (mod) mod.checked = d.modifie; }
  const admin = role.value === 'admin', cacher = (s, oui) => { const n = C.$(s); if (n) n.hidden = oui; };
  cacher('.pf-vis', admin); cacher('#pf_voit', admin || vis.value !== 'choix'); cacher('.pf-mod', admin || vis.value === 'portefeuille');
});
}
