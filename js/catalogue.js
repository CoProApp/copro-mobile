// Catalogue du simulateur : window.CAT, lu par le simulateur, l'assistant et l'administration.
//
// Deux sources, même forme :
//  - « exemple » : le catalogue ci-dessous (même structure que les fichiers TARIFS, prix inventés), en
//    démonstration et tant que la base de l'équipe n'a aucun produit actif ;
//  - « base » : reconstruit à partir des tables catalogue_produits, catalogue_paliers, catalogue_compatibilites,
//    catalogue_regles, grilles_location et grilles_location_tranches du Store, à chaque changement.
// window.CAT est modifié sur place : les écrans gardent la même référence.
//
// Forme :
//  source ('exemple' | 'base'), version (augmente à chaque reconstruction), maj ({ j } : jours depuis la mise à jour),
//  majLe (ISO ou null), nbProduits, margeCible (%, paramètre « marge_cible » sinon 25), majoration (1,02),
//  familles [[clé, libellé, métier]], durees [trimestres proposés], regles [...],
//  produits [{ id, f (clé de famille), g (groupe), nom, d, pa, pv, per, fin, opts, optPrix, min, paliers, paliersPa,
//    fas, internet, acces, max, poste, famille, image, specs }], options { id: { nom, pa, pv, per, g, d, cat, image } },
//  location { clé: { nom, note, majoration, tranches, durees { trimestres: [coef par tranche] }, tranchesL } }.
// pa : prix d'achat HT (on ajoute sa marge). pv : prix de vente HT fixé par le tarif. paliers : prix selon la quantité.
// per : 'u' une fois (matériel ou frais), 'mois', 'trim', 'an'. fin : peut entrer dans le financement (location).
// maint : forfait de maintenance des copieurs (contrat distinct de la location).
// Options : g = groupe exclusif (un seul choix dans le groupe) ; optPrix = prix propre à un modèle
// (pa et pv à 0 ou vides : option incluse). d : description ; cat : nature (papier, meuble, finition, connectivite,
// securite, logiciels) ; image : photo { chemin, source } dans le stockage privé « catalogue » (configurateur, offre).
// Calculs : CAT.calc(ligne), CAT.loyer(financement, montant), CAT.copies(lignes, volumes, coûts copie), CAT.parMois.
{
const O = window.Outils;

// ---------- Catalogue d'exemple (prix inventés) ----------
const EX_PRODUITS = [
  // Copieurs Ricoh : prix moteur, options compatibles, minimums de coût copie et de forfait SAV.
  { id: 'imc300', f: 'copieurs', g: 'Multifonctions A4', nom: 'Ricoh IM C300', d: 'A4 couleur, 30 pages/min', pa: 1390, per: 'u', fin: 1, opts: ['bac550', 'fax', 'socle'], min: { nb: 0.0045, coul: 0.045, sav: 36, engNb: 1500, engCoul: 300 } },
  { id: 'imc400', f: 'copieurs', g: 'Multifonctions A4', nom: 'Ricoh IM C400', d: 'A4 couleur, 40 pages/min', pa: 1790, per: 'u', fin: 1, opts: ['bac550', 'fax', 'socle'], min: { nb: 0.0042, coul: 0.042, sav: 42, engNb: 2000, engCoul: 400 } },
  { id: 'imc2010', f: 'copieurs', g: 'Multifonctions A3', nom: 'Ricoh IM C2010', d: 'A3 couleur, 20 pages/min', pa: 2590, per: 'u', fin: 1, opts: ['socle', 'socle1', 'socle2', 'k7', 'agrint', 'agrext', 'agrbro', 'fax'], min: { nb: 0.004, coul: 0.04, sav: 45, engNb: 3000, engCoul: 600 } },
  { id: 'imc2010a', f: 'copieurs', g: 'Multifonctions A3', nom: 'Ricoh IM C2010A', d: 'A3 couleur, 20 pages/min, chargeur recto-verso', pa: 2790, per: 'u', fin: 1, opts: ['socle', 'socle1', 'socle2', 'k7', 'agrint', 'agrext', 'agrbro', 'fax'], min: { nb: 0.004, coul: 0.04, sav: 45, engNb: 3000, engCoul: 600 } },
  { id: 'imc2510', f: 'copieurs', g: 'Multifonctions A3', nom: 'Ricoh IM C2510', d: 'A3 couleur, 25 pages/min', pa: 2990, per: 'u', fin: 1, opts: ['socle', 'socle1', 'socle2', 'k7', 'agrint', 'agrext', 'agrbro', 'fax'], min: { nb: 0.0038, coul: 0.038, sav: 48, engNb: 3000, engCoul: 600 } },
  { id: 'imc3010', f: 'copieurs', g: 'Multifonctions A3', nom: 'Ricoh IM C3010', d: 'A3 couleur, 30 pages/min', pa: 3290, per: 'u', fin: 1, opts: ['socle', 'socle1', 'socle2', 'k7', 'agrint', 'agrext', 'agrbro', 'fax'], min: { nb: 0.0036, coul: 0.036, sav: 54, engNb: 4500, engCoul: 900 } },
  { id: 'imc3010a', f: 'copieurs', g: 'Multifonctions A3', nom: 'Ricoh IM C3010A', d: 'A3 couleur, 30 pages/min, chargeur recto-verso', pa: 3490, per: 'u', fin: 1, opts: ['socle', 'socle1', 'socle2', 'k7', 'agrint', 'agrext', 'agrbro', 'fax'], min: { nb: 0.0036, coul: 0.036, sav: 54, engNb: 4500, engCoul: 900 } },
  { id: 'traceur', f: 'copieurs', g: 'Traceurs et projection', nom: 'Traceur grand format A1', d: 'Plans et affiches, encres incluses dans le Pack IT', pa: 1190, per: 'u', fin: 1, opts: ['packit'] },
  { id: 'ebfh52', f: 'copieurs', g: 'Traceurs et projection', nom: 'Vidéoprojecteur Full HD', d: 'Salle de conseil ou de réunion', pa: 540, per: 'u', fin: 1, opts: ['supportvp', 'installvp'] },
  { id: 'eb725', f: 'copieurs', g: 'Traceurs et projection', nom: 'Vidéoprojecteur interactif', d: 'Écriture au stylet, pour les écoles', pa: 1490, per: 'u', fin: 1, opts: ['supportvp', 'installvp', 'tactile'] },
  { id: 'livr', f: 'copieurs', g: 'Services copieurs', nom: 'Livraison et installation', d: 'Paramétrage jusqu\'à 5 postes', pa: 140, per: 'u', fin: 1 },
  { id: 'reprise', f: 'copieurs', g: 'Services copieurs', nom: 'Reprise du copieur concurrent', d: 'Enlèvement et retour au bailleur', pa: 120, per: 'u', fin: 1 },
  { id: 'maintcop', f: 'copieurs', g: 'Services copieurs', nom: 'Maintenance copieur', d: 'Par copieur et par mois', pv: 25, per: 'mois', maint: 1 },
  { id: 'postesup', f: 'copieurs', g: 'Services copieurs', nom: 'Poste supplémentaire paramétré', d: 'Au-delà de 5 postes', pa: 22, per: 'u', fin: 1 },
  // Téléphonie : Yeastar et 3CX au prix d'achat public, postes, casques, Centrex et trunk au tarif de revente.
  { id: 'p520', f: 'telephonie', g: 'Standards Yeastar', nom: 'Yeastar P520', d: 'Jusqu\'à 20 utilisateurs', pa: 620, per: 'u', fin: 1, opts: ['p520e', 'p520u'], internet: 1, max: 20 },
  { id: 'p550', f: 'telephonie', g: 'Standards Yeastar', nom: 'Yeastar P550', d: 'Jusqu\'à 50 utilisateurs', pa: 960, per: 'u', fin: 1, opts: ['p550e', 'p550u'], internet: 1, max: 50 },
  { id: 'p560', f: 'telephonie', g: 'Standards Yeastar', nom: 'Yeastar P560', d: 'Jusqu\'à 100 utilisateurs', pa: 1350, per: 'u', fin: 1, opts: ['p560e', 'p560u'], internet: 1, max: 100 },
  { id: 'p570', f: 'telephonie', g: 'Standards Yeastar', nom: 'Yeastar P570', d: 'Jusqu\'à 300 utilisateurs', pa: 2240, per: 'u', fin: 1, opts: ['p570e', 'p570u'], max: 300 },
  { id: 'ycloud', f: 'telephonie', g: 'Standards Yeastar', nom: 'Yeastar Cloud', d: 'Standard hébergé, par utilisateur', paliersPa: [[1, 4.9], [11, 4.4], [51, 3.9]], per: 'mois' },
  { id: 'cx_mut', f: 'telephonie', g: '3CX', nom: '3CX hébergé mutualisé', d: 'Par utilisateur', pa: 3.4, per: 'mois' },
  { id: 'cx_8', f: 'telephonie', g: '3CX', nom: '3CX 8 appels simultanés', d: 'Licence annuelle', pa: 390, per: 'an' },
  { id: 'cx_16', f: 'telephonie', g: '3CX', nom: '3CX 16 appels simultanés', d: 'Licence annuelle', pa: 690, per: 'an' },
  { id: 't34w', f: 'telephonie', g: 'Postes', nom: 'Yealink T34W', d: 'Poste de bureau couleur, Wi-Fi', pa: 68, per: 'u', fin: 1 },
  { id: 't73w', f: 'telephonie', g: 'Postes', nom: 'Yealink T73W', d: 'Poste 4 lignes, Wi-Fi', pa: 88, per: 'u', fin: 1 },
  { id: 't74w', f: 'telephonie', g: 'Postes', nom: 'Yealink T74W', d: 'Poste écran couleur, Wi-Fi', pa: 106, per: 'u', fin: 1 },
  { id: 't85w', f: 'telephonie', g: 'Postes', nom: 'Yealink T85W', d: 'Poste direction, écran tactile', pa: 155, per: 'u', fin: 1 },
  { id: 't88w', f: 'telephonie', g: 'Postes', nom: 'Yealink T88W', d: 'Poste vidéo, écran 7 pouces', pa: 225, per: 'u', fin: 1 },
  { id: 'w73p', f: 'telephonie', g: 'Postes', nom: 'Yealink W73P', d: 'Base DECT et combiné sans fil', pa: 125, per: 'u', fin: 1 },
  { id: 'w56h', f: 'telephonie', g: 'Postes', nom: 'Yealink W56H', d: 'Combiné DECT supplémentaire', pa: 76, per: 'u', fin: 1 },
  { id: 'w80b', f: 'telephonie', g: 'Postes', nom: 'Yealink W80B', d: 'Base DECT multicellule (grands bâtiments)', pa: 265, per: 'u', fin: 1 },
  { id: 'cp925', f: 'telephonie', g: 'Postes', nom: 'Yealink CP925', d: 'Pieuvre de conférence', pa: 370, per: 'u', fin: 1 },
  { id: 'uh34', f: 'telephonie', g: 'Casques', nom: 'Casque filaire UH34', d: 'USB, deux oreilles', pa: 41, per: 'u', fin: 1 },
  { id: 'wh62', f: 'telephonie', g: 'Casques', nom: 'Casque DECT WH62', d: 'Sans fil, une oreille', pa: 118, per: 'u', fin: 1 },
  { id: 'bh76', f: 'telephonie', g: 'Casques', nom: 'Casque Bluetooth BH76', d: 'Réduction de bruit', pa: 146, per: 'u', fin: 1 },
  { id: 'centrex', f: 'telephonie', g: 'Centrex et trunk', nom: 'Centrex', d: 'Standard dans le cloud, par utilisateur', paliers: [[1, 15.9], [4, 13.9], [16, 11.9]], per: 'mois' },
  { id: 'fas_centrex', f: 'telephonie', g: 'Centrex et trunk', nom: 'Mise en service Centrex', d: 'Par utilisateur', pv: 29, per: 'u' },
  { id: 'trunk', f: 'telephonie', g: 'Centrex et trunk', nom: 'Trunk SIP', d: 'Par canal, pour un standard sur site', paliers: [[1, 14.9], [3, 11.9], [7, 9.9], [13, 7.9]], per: 'mois' },
  { id: 'porta', f: 'telephonie', g: 'Centrex et trunk', nom: 'Portabilité', d: 'Garder ses numéros, par numéro', pv: 19, per: 'u' },
  { id: 'sda', f: 'telephonie', g: 'Centrex et trunk', nom: 'Numéros directs (SDA)', d: 'Tranche de 10 numéros', pv: 5, per: 'mois' },
  { id: 'inst3', f: 'telephonie', g: 'Installation', nom: 'Installation jusqu\'à 3 postes', d: 'Standard ou Centrex, paramétrage compris', pv: 180, per: 'u' },
  { id: 'inst10', f: 'telephonie', g: 'Installation', nom: 'Installation de 4 à 10 postes', d: 'Standard ou Centrex, paramétrage compris', pv: 360, per: 'u' },
  { id: 'maint', f: 'telephonie', g: 'Installation', nom: 'Maintenance téléphonie', d: 'Par poste', pv: 2.5, per: 'mois' },
  { id: 'studio', f: 'telephonie', g: 'Installation', nom: 'Studio : messages d\'accueil', d: 'Voix professionnelle, 3 messages', pv: 139, per: 'u' },
  // Internet et mobiles : tarifs de revente.
  { id: 'ftth1', f: 'internet', g: 'Fibre', nom: 'Fibre pro 1 Gb/s', d: 'Débit garanti, IP fixe', pv: 59, per: 'mois', acces: 1 },
  { id: 'ftth2', f: 'internet', g: 'Fibre', nom: 'Fibre pro 2 Gb/s', d: 'Débit garanti, IP fixe', pv: 67, per: 'mois', acces: 1 },
  { id: 'fas_ftth', f: 'internet', g: 'Fibre', nom: 'Frais d\'accès fibre', d: 'Raccordement et mise en service', pv: 190, per: 'u' },
  { id: 'secours4g', f: 'internet', g: 'Fibre', nom: 'Secours 4G', d: 'Bascule automatique si la fibre tombe', pv: 15, per: 'mois' },
  { id: 'routeur', f: 'internet', g: 'Fibre', nom: 'Routeur pro', d: 'Wi-Fi 6, pare-feu intégré', pa: 165, per: 'u', fin: 1 },
  { id: 'mob0', f: 'internet', g: 'Mobiles', nom: 'Forfait mobile sans data', d: 'Appels et SMS illimités', pv: 9, per: 'mois' },
  { id: 'mob50', f: 'internet', g: 'Mobiles', nom: 'Forfait mobile 50 Go', d: 'Appels et SMS illimités', pv: 19, per: 'mois' },
  { id: 'mob200', f: 'internet', g: 'Mobiles', nom: 'Forfait mobile 200 Go', d: 'Appels et SMS illimités', pv: 29, per: 'mois' },
  { id: 'data200', f: 'internet', g: 'Mobiles', nom: 'Forfait data seule 200 Go', d: 'Pour tablette ou routeur', pv: 25, per: 'mois' },
  // Informatique : prix d'achat et prix de vente au tarif, marge modifiable.
  { id: 'nable', f: 'informatique', g: 'Services', nom: 'Supervision et antivirus géré', d: 'Par poste', pa: 3.2, pv: 7.9, per: 'mois' },
  { id: 'backup', f: 'informatique', g: 'Services', nom: 'Sauvegarde externalisée 100 Go', d: 'Copie chiffrée hors site, testée chaque mois', pa: 11, pv: 29, per: 'mois' },
  { id: 'illimite', f: 'informatique', g: 'Services', nom: 'Contrat illimité', d: 'Assistance et interventions, par poste', pa: 18, pv: 39, per: 'mois' },
  { id: 'm365b', f: 'informatique', g: 'Microsoft 365', nom: 'Microsoft 365 Business Basic', d: 'Messagerie pro, par utilisateur', pa: 5.1, pv: 6.9, per: 'mois' },
  { id: 'm365s', f: 'informatique', g: 'Microsoft 365', nom: 'Microsoft 365 Business Standard', d: 'Messagerie et Office, par utilisateur', pa: 10.6, pv: 13.9, per: 'mois' },
  { id: 'nas', f: 'informatique', g: 'Matériel', nom: 'NAS 2 disques', d: 'Stockage partagé, 2 × 4 To', pa: 410, pv: 590, per: 'u', fin: 1 },
  { id: 'firewall', f: 'informatique', g: 'Matériel', nom: 'Pare-feu', d: 'Jusqu\'à 25 postes', pa: 530, pv: 790, per: 'u', fin: 1 },
  { id: 'pcfixe', f: 'informatique', g: 'Matériel', nom: 'PC fixe Terra', d: 'Windows 11 Pro, 16 Go', pa: 600, pv: 829, per: 'u', fin: 1 },
  { id: 'pcport', f: 'informatique', g: 'Matériel', nom: 'PC portable Terra', d: 'Windows 11 Pro, 16 Go', pa: 680, pv: 949, per: 'u', fin: 1 }
];
const EX_OPTIONS = {
  socle: { nom: 'Socle simple', pa: 130, g: 'socle', d: 'Meuble bas qui met la machine à bonne hauteur, avec rangement.' },
  socle1: { nom: 'Socle 1 bac 550 f.', pa: 280, g: 'socle', d: 'Meuble avec un magasin papier supplémentaire de 550 feuilles.' },
  socle2: { nom: 'Socle 2 bacs 550 f.', pa: 380, g: 'socle', d: 'Meuble avec deux magasins de 550 feuilles : deux formats chargés en permanence.' },
  k7: { nom: 'Grande capacité', pa: 510, g: 'socle', d: 'Meuble avec un magasin grande capacité, pour les gros volumes en A4.' },
  bac550: { nom: 'Bac 550 f.', pa: 200, d: 'Magasin papier supplémentaire de 550 feuilles.' },
  agrint: { nom: 'Agrafage interne', pa: 330, g: 'fin', d: 'Finisseur intégré sous le scanner : agrafage des documents, sans encombrement.' },
  agrext: { nom: 'Agrafage externe', pa: 440, g: 'fin', d: 'Finisseur sur le côté : agrafage en plusieurs points, grande capacité de sortie.' },
  agrbro: { nom: 'Agrafage brochure', pa: 870, g: 'fin', d: 'Finisseur sur le côté qui plie et agrafe en livret (bulletins, programmes).' },
  fax: { nom: 'Carte fax', pa: 250, d: 'Envoi et réception de fax sur une ligne analogique.' },
  packit: { nom: 'Pack IT', pa: 19, per: 'mois', d: 'Encres et assistance comprises, facturées chaque mois.' },
  supportvp: { nom: 'Support plafond', pa: 85, d: 'Fixation au plafond, réglable.' }, installvp: { nom: 'Pose', pa: 160, d: 'Pose et réglage sur place.' },
  tactile: { nom: 'Module tactile', pa: 290, d: 'Écriture au doigt sur l’image projetée.' },
  p520e: { nom: 'Forfait Entreprise', pa: 90, per: 'an', g: 'forfait' }, p520u: { nom: 'Forfait Ultime', pa: 140, per: 'an', g: 'forfait' },
  p550e: { nom: 'Forfait Entreprise', pa: 150, per: 'an', g: 'forfait' }, p550u: { nom: 'Forfait Ultime', pa: 230, per: 'an', g: 'forfait' },
  p560e: { nom: 'Forfait Entreprise', pa: 210, per: 'an', g: 'forfait' }, p560u: { nom: 'Forfait Ultime', pa: 320, per: 'an', g: 'forfait' },
  p570e: { nom: 'Forfait Entreprise', pa: 380, per: 'an', g: 'forfait' }, p570u: { nom: 'Forfait Ultime', pa: 560, per: 'an', g: 'forfait' }
};
// Location : coefficient trimestriel (% du montant financé HT) selon la tranche de montant et la durée en trimestres.
const EX_LOCATION = {
  A: { nom: 'Bailleur A', tranches: [1000, 7000, 15000, 30000, 100000], durees: { 12: [9.42, 9.31, 9.22, 9.15], 16: [7.38, 7.27, 7.18, 7.11], 20: [6.16, 6.06, 5.97, 5.91], 21: [5.92, 5.82, 5.74, 5.68], 22: [5.7, 5.61, 5.53, 5.47] } },
  B: { nom: 'Bailleur B', tranches: [300, 3000, 10000, 25000, 100000], durees: { 12: [9.55, 9.38, 9.27, 9.18], 16: [7.52, 7.35, 7.24, 7.15], 20: [6.31, 6.14, 6.03, 5.95], 21: [6.05, 5.89, 5.79, 5.71] } }
};
// Règles d'exemple entre options (configurateur) : une option en impose une autre, ou ne va pas avec elle.
const EX_REGLES = [
  { sujetProduit: 'agrbro', regle: 'requiert', cibleProduit: 'socle2', message: 'requis par l’agrafage brochure : le finisseur se pose sur le socle 2 bacs' },
  { sujetProduit: 'agrext', regle: 'incompatible', cibleProduit: 'socle', message: 'le finisseur externe demande un socle à tiroirs, à sa hauteur' },
  { sujetProduit: 'fax', regle: 'recommande', cibleProduit: 'socle1', message: 'conseillé : un second bac pour le papier des fax reçus' }
];
// Postes comptés comme utilisateurs (comparés à la capacité du standard).
const EX_POSTES = ['t34w', 't73w', 't74w', 't85w', 't88w', 'w56h', 'w73p'];

// ---------- Correspondances avec la base ----------
const TABLES = ['catalogue_produits', 'catalogue_paliers', 'catalogue_compatibilites', 'catalogue_regles', 'grilles_location', 'grilles_location_tranches'];
// [clé, onglet du catalogue, métier des totaux (C.METIERS)] ; « Logiciels et solutions » (attribut metier 'solutions') compte
// avec les copieurs et n'apparaît que s'il a des produits.
const FAMILLES_METIER = [['copieurs', 'Copieurs', 'Copieurs'], ['telephonie', 'Téléphonie', 'Téléphonie'], ['internet', 'Internet et mobiles', 'Internet'], ['informatique', 'Informatique', 'Informatique'],
  ['solutions', 'Logiciels et solutions', 'Copieurs']];
const famillesDe = produits => FAMILLES_METIER.filter(f => f[0] !== 'solutions' || produits.some(p => p.f === 'solutions')).map(f => f.slice());
// Famille de la base : [famille du simulateur, groupe par défaut, matériel finançable]
const FAMILLES = {
  copieur: ['copieurs', 'Copieurs', 1], option_copieur: ['copieurs', 'Options', 1], traceur: ['copieurs', 'Traceurs', 1], videoprojecteur: ['copieurs', 'Vidéoprojecteurs', 1],
  ipbx: ['telephonie', 'Standards', 1], licence_annuelle: ['telephonie', 'Licences', 0], poste_fixe: ['telephonie', 'Postes', 1], dect: ['telephonie', 'Postes sans fil', 1],
  casque: ['telephonie', 'Casques', 1], centrex_utilisateur: ['telephonie', 'Centrex', 0], canal_trunk_sip: ['telephonie', 'Trunk SIP', 0], numeros: ['telephonie', 'Numéros', 0],
  fibre: ['internet', 'Fibre', 0], routeur: ['internet', 'Routeurs', 1], forfait_mobile: ['internet', 'Mobiles', 0],
  service_informatique: ['informatique', 'Services', 0], nas: ['informatique', 'Stockage', 1], pare_feu: ['informatique', 'Sécurité', 1],
  microsoft_365: ['informatique', 'Microsoft 365', 0], materiel_occasion: ['copieurs', 'Occasion', 1]
};
const PER = { unique: 'u', mois: 'mois', trimestre: 'trim', annee: 'an' };
const COLL = new Intl.Collator('fr');
const num = v => (v === null || v === undefined || v === '' || !isFinite(+v) ? null : +v);
const nf = n => Math.round(n).toLocaleString('fr-FR');
const attr = r => (r && r.attributs && typeof r.attributs === 'object' && !Array.isArray(r.attributs) ? r.attributs : {});
// Photo d'un produit (configurateur, offre) : attributs.image = { chemin dans le stockage privé « catalogue », source, vue si elle montre des modules }.
const imageDe = a => a.image && typeof a.image === 'object' && typeof a.image.chemin === 'string' && a.image.chemin ? { chemin: a.image.chemin, source: String(a.image.source || ''), ...(a.image.vue ? { vue: a.image.vue } : {}) } : null;
// Caractéristiques clés d'un modèle (offre) : attributs.caracteristiques, liste de textes courts.
const specsDe = a => Array.isArray(a.caracteristiques) ? a.caracteristiques.map(String).map(x => x.trim()).filter(Boolean).slice(0, 8) : null;

// Grille d'exemple : bornes [début, fin de la 1re tranche, fin de la 2e…] ; une tranche commence 1 € après la précédente.
const grilleTableau = (nom, t, durees, majoration) => ({ nom, note: '', majoration, tranches: t.slice(), durees: JSON.parse(JSON.stringify(durees)),
  tranchesL: t.slice(0, -1).map((x, i) => ({ i, min: i ? t[i] + 1 : t[0], max: t[i + 1], de: i ? t[i] + 1 : t[0], a: t[i + 1] })) });
// Grille de la base : tranches (montant_min, montant_max) communes à toutes les durées ; coefficient absent = non financé.
const grilleBase = (g, lignes) => {
  const tr = lignes.filter(t => num(t.coefficient_pct) > 0 && num(t.duree_trimestres) > 0 && num(t.montant_min) != null);
  if (!tr.length) return null;
  const vues = new Map();
  tr.forEach(t => { const min = num(t.montant_min), max = num(t.montant_max) == null ? Infinity : num(t.montant_max); vues.set(min + '|' + max, { min, max }); });
  const tranchesL = [...vues.values()].sort((a, b) => a.min - b.min || a.max - b.max).map((c, i) => ({ i, min: c.min, max: c.max, de: c.min, a: c.max === Infinity ? null : c.max }));
  const durees = {};
  tr.forEach(t => {
    const d = +t.duree_trimestres, min = num(t.montant_min), max = num(t.montant_max) == null ? Infinity : num(t.montant_max);
    const i = tranchesL.findIndex(c => c.min === min && c.max === max);
    (durees[d] = durees[d] || tranchesL.map(() => null))[i] = num(t.coefficient_pct);
  });
  return { nom: String(g.bailleur || 'Bailleur'), note: g.libelle ? String(g.libelle) : '', majoration: num(g.majoration_hors_prelevement) || 1.02,
    tranches: [tranchesL[0].min, ...tranchesL.map(c => c.max)], durees, tranchesL };
};

const exemple = () => {
  const location = {};
  Object.entries(EX_LOCATION).forEach(([k, b]) => { location[k] = grilleTableau(b.nom, b.tranches, b.durees, 1.02); });
  const produits = EX_PRODUITS.map(p => ({ ...p, opts: p.opts ? p.opts.slice() : undefined, min: p.min ? { ...p.min } : undefined,
    paliers: p.paliers ? p.paliers.map(x => x.slice()) : undefined, paliersPa: p.paliersPa ? p.paliersPa.map(x => x.slice()) : undefined, ...(EX_POSTES.includes(p.id) ? { poste: 1 } : {}) }));
  const options = {}; Object.entries(EX_OPTIONS).forEach(([k, o]) => { options[k] = { ...o }; });
  return { source: 'exemple', maj: { j: -24 }, majLe: null, nbProduits: produits.length, margeCible: 25, majoration: 1.02,
    familles: famillesDe(produits), durees: [12, 16, 20, 21, 22], regles: EX_REGLES.map(r => ({ sujetFamille: null, cibleFamille: null, condition: null, ...r })), produits, options, location };
};

// Lignes des tables (non supprimées) -> catalogue ; null s'il n'y a aucun produit actif (on garde alors l'exemple).
const construire = (t, { maintenant = new Date() } = {}) => {
  const jour = O.jourISO(maintenant);
  const vivant = r => r && !r.deleted_at;
  const valide = r => vivant(r) && r.actif !== false && (!r.valide_du || String(r.valide_du) <= jour) && (!r.valide_au || String(r.valide_au) >= jour);
  const prods = (t.catalogue_produits || []).filter(r => valide(r) && FAMILLES[r.famille] && String(r.libelle || '').trim());
  if (!prods.length) return null;
  const parId = new Map(prods.map(r => [String(r.id), r]));
  const ordre = r => { const o = num(attr(r).ordre); return o == null ? 1e9 : o; };
  const tri = (a, b) => ordre(a) - ordre(b) || COLL.compare(String(a.libelle), String(b.libelle));
  const estOption = r => r.famille === 'option_copieur' || attr(r).option === true;
  const compat = (t.catalogue_compatibilites || []).filter(c => vivant(c) && parId.has(String(c.modele_id)) && parId.has(String(c.option_id)));
  // Index par produit : des milliers de produits et d'options sans parcours répété.
  const grouper = (l, cle) => { const m = new Map(); l.forEach(x => { const k = String(x[cle]); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; };
  const paliers = (t.catalogue_paliers || []).filter(x => vivant(x) && parId.has(String(x.produit_id)) && num(x.qte_min) != null);
  const compatPar = grouper(compat, 'modele_id'), paliersPar = grouper(paliers, 'produit_id');
  const optionDe = r => { const a = attr(r), per = PER[r.periodicite] || 'u';
    return { nom: String(r.libelle), pa: num(r.pa), pv: num(r.pv), ...(per !== 'u' ? { per } : {}), ...(a.groupe_exclusif ? { g: String(a.groupe_exclusif) } : {}),
      ...(a.description ? { d: String(a.description) } : {}), ...(a.categorie ? { cat: String(a.categorie) } : {}), ...(imageDe(a) ? { image: imageDe(a) } : {}) }; };
  const options = {};
  prods.filter(estOption).sort(tri).forEach(r => { options[String(r.id)] = optionDe(r); });
  compat.forEach(c => { const o = parId.get(String(c.option_id)); if (!options[String(o.id)]) options[String(o.id)] = optionDe(o); });
  const produits = prods.filter(r => !estOption(r) || attr(r).vendable_seul).sort((a, b) => {
    const fa = FAMILLES_METIER.findIndex(f => f[0] === FAMILLES[a.famille][0]), fb = FAMILLES_METIER.findIndex(f => f[0] === FAMILLES[b.famille][0]);
    return fa - fb || tri(a, b);
  }).map(r => {
    const a = attr(r), fam = FAMILLES[r.famille], per = PER[r.periodicite] || 'u', id = String(r.id);
    const f = FAMILLES_METIER.some(x => x[0] === a.metier) ? a.metier : fam[0];
    const p = { id, f, g: String(a.groupe || fam[1]), nom: String(r.libelle), d: String(a.description || ''), pa: num(r.pa), pv: num(r.pv), per,
      fin: a.financable != null ? (a.financable ? 1 : 0) : (per === 'u' && fam[2] ? 1 : 0), famille: r.famille, reference: r.reference || null, marque: r.marque || null };
    const mesOpts = (compatPar.get(id) || []).map(c => ({ c, o: parId.get(String(c.option_id)) })).sort((x, y) => tri(x.o, y.o));
    if (mesOpts.length) { p.opts = mesOpts.map(x => String(x.o.id)); p.optPrix = {}; mesOpts.forEach(x => { p.optPrix[String(x.o.id)] = { pa: num(x.c.pa), pv: num(x.c.pv) }; }); }
    const mins = [r.cout_page_min_nb, r.cout_page_min_couleur, r.pack_sav_min_trimestre, r.volume_min_trimestre_nb, r.volume_min_trimestre_couleur].map(num);
    if (r.famille === 'copieur' || a.copies || mins.some(v => v != null)) p.min = { nb: mins[0] || 0, coul: mins[1] || 0, sav: mins[2] || 0, engNb: mins[3] || 0, engCoul: mins[4] || 0 };
    const pal = (paliersPar.get(id) || []).slice().sort((x, y) => num(x.qte_min) - num(y.qte_min));
    const pv = pal.filter(x => num(x.pv) != null).map(x => [num(x.qte_min), num(x.pv)]), pa = pal.filter(x => num(x.pa) != null).map(x => [num(x.qte_min), num(x.pa)]);
    if (pa.length) { p.paliersPa = pa; p.pa = null; }
    if (pv.length) { p.paliers = pv; p.pv = null; }
    if (num(r.fas_pa) != null || num(r.fas_pv) != null) p.fas = { pa: num(r.fas_pa), pv: num(r.fas_pv) };
    if (a.requiert_acces_internet) p.internet = 1;
    if (r.famille === 'fibre' || a.acces_internet) p.acces = 1;
    if (num(a.max_utilisateurs)) p.max = num(a.max_utilisateurs);
    if (a.poste) p.poste = 1;
    // Forfait de maintenance des copieurs : proposé à part, jamais financé avec le matériel.
    if (a.maintenance_copieur) { p.maint = 1; p.fin = 0; }
    if (imageDe(a)) p.image = imageDe(a);
    if (specsDe(a)) p.specs = specsDe(a);
    return p;
  });
  const regles = (t.catalogue_regles || []).filter(r => vivant(r) && ['requiert', 'incompatible', 'recommande'].includes(r.regle)
    && (!r.sujet_produit_id || parId.has(String(r.sujet_produit_id))) && (!r.cible_produit_id || parId.has(String(r.cible_produit_id))))
    .map(r => ({ sujetProduit: r.sujet_produit_id ? String(r.sujet_produit_id) : null, sujetFamille: r.sujet_famille || null, regle: r.regle,
      cibleProduit: r.cible_produit_id ? String(r.cible_produit_id) : null, cibleFamille: r.cible_famille || null, condition: r.condition || null, message: r.message || '' }));
  const location = {};
  const tranches = (t.grilles_location_tranches || []).filter(vivant);
  (t.grilles_location || []).filter(valide).sort((a, b) => String(a.bailleur).localeCompare(String(b.bailleur), 'fr')).forEach(g => {
    const b = grilleBase(g, tranches.filter(x => String(x.grille_id) === String(g.id))); if (b) location[String(g.id)] = b;
  });
  const durees = [...new Set(Object.values(location).flatMap(b => Object.keys(b.durees).map(Number)))].sort((a, b) => a - b);
  const dates = [...prods, ...compat, ...paliers, ...(t.grilles_location || []).filter(vivant), ...tranches].map(r => r.updated_at).filter(Boolean).sort();
  const majLe = dates.length ? dates[dates.length - 1] : null, j = majLe ? O.joursEntre(majLe, maintenant) : 0;
  return { source: 'base', maj: { j: j || 0 }, majLe, nbProduits: produits.length, margeCible: 25, majoration: 1.02,
    familles: famillesDe(produits), durees, regles, produits, options, location };
};

// ---------- Rayons du sélecteur de produits ----------
// Chaque famille est rangée en rayons, puis en sections. Un groupe « Rayon · Section » dont le rayon est connu donne les
// deux ; sinon le premier motif qui convient au groupe et au nom du produit donne le rayon, et le groupe donne la section.
const RAYONS = {
  copieurs: { ordre: [['Multifonctions', 'copieur'], ['Imprimantes', 'print'], ['Grand format', 'simulateur'], ['Vidéoprojecteurs', 'ecran'], ['Occasion', 'refresh'], ['Services et maintenance', 'outil']],
    motifs: [[/^occasion/, 'Occasion'], [/^services|^options|maintenance|^livraison|^reprise/, 'Services et maintenance'], [/projecteur/, 'Vidéoprojecteurs'], [/traceur|grand format/, 'Grand format'], [/imprimante/, 'Imprimantes'], [/./, 'Multifonctions']] },
  telephonie: { ordre: [['Standards', 'tel'], ['Postes fixes', 'phoning'], ['Postes sans fil', 'phoning'], ['Casques', 'casque'], ['Salles de réunion', 'user'], ['Centrex et trunk SIP', 'globe'], ['Numéros', 'qr'], ['Installation et maintenance', 'outil']],
    motifs: [[/installation|maintenance|studio/, 'Installation et maintenance'], [/casque|headset/, 'Casques'], [/reunion|conference/, 'Salles de réunion'], [/numero|portabilite|\bsda\b/, 'Numéros'], [/centrex|trunk/, 'Centrex et trunk SIP'],
      [/standard|3cx|yeastar|licence/, 'Standards'], [/^postes? fixes?/, 'Postes fixes'], [/sans fil|\bdect\b/, 'Postes sans fil'], [/./, 'Postes fixes']] },
  internet: { ordre: [['Fibre', 'fibre'], ['Forfaits mobiles', 'mobile'], ['Forfaits data', 'mobile'], ['Routeurs', 'wifi']],
    motifs: [[/routeur/, 'Routeurs'], [/^forfaits? mobiles?/, 'Forfaits mobiles'], [/forfaits? data|secours 4g/, 'Forfaits data'], [/mobile/, 'Forfaits mobiles'], [/./, 'Fibre']] },
  informatique: { ordre: [['Antivirus et sécurité', 'admin'], ['Sauvegarde et reprise', 'refresh'], ['Microsoft 365 et messagerie', 'mail'], ['Ordinateurs', 'ecran'], ['Serveurs et cloud', 'serveur'], ['Contrats et maintenance', 'contrats'],
    ['Réseau et Wi-Fi', 'wifi'], ['Sites web et fichiers', 'globe'], ['Écrans interactifs et affichage', 'ecran'], ['Alarme et caméras', 'camera'], ['Accessoires', 'copieur'], ["Installation et frais d'accès", 'outil'], ['Autres', 'portefeuille']],
    motifs: [[/^frais d acces|^prestations? |^installation|^mise en service/, "Installation et frais d'accès"], [/^assistance|contrat|prix pour le parc/, 'Contrats et maintenance'], [/sauvegarde|reprise d activite/, 'Sauvegarde et reprise'], [/antivirus|anti virus|pare ?feu|protections? info|supervision|antispam/, 'Antivirus et sécurité'],
      [/\b365\b|microsoft 365|exchange|messagerie/, 'Microsoft 365 et messagerie'], [/\bnas\b|serveur/, 'Serveurs et cloud'], [/tp ?link|\bwi ?fi\b|switch|cable ethernet/, 'Réseau et Wi-Fi'], [/\bpc\b|portable/, 'Ordinateurs'], [/accessoire|onduleur|ecran|clavier|webcam|casque/, 'Accessoires'], [/./, 'Autres']] },
  solutions: { ordre: [['Gestion des impressions', 'print'], ['GED et signature', 'doc'], ['Scanners', 'copieur'], ['PDF, OCR et dictée', 'fiche'], ['Numérisation et capture', 'eye'], ['Envoi de courrier', 'mail'], ['Fax', 'tel'], ['Lecteurs de badges', 'cadenas'], ['Cyber Box', 'admin'],
    ['Accessoires Cartadis', 'portefeuille'], ['Packs DocuWare', 'doc'], ["Flux d'impression", 'fleche'], ['Impression mobile', 'mobile'], ['Autres', 'portefeuille']],
    motifs: [[/^gestion impressions?\b|^gestion des impressions/, 'Gestion des impressions'], [/^ged\b/, 'GED et signature'], [/^scanners?\b/, 'Scanners'], [/^trait/, 'PDF, OCR et dictée'], [/^capture\b/, 'Numérisation et capture'], [/^courrier\b/, 'Envoi de courrier'], [/^fax\b/, 'Fax'],
      [/^lecteurs?\b/, 'Lecteurs de badges'], [/^cyber/, 'Cyber Box'], [/^accessoires/, 'Accessoires Cartadis'], [/^packages?\b/, 'Packs DocuWare'], [/^flux/, "Flux d'impression"], [/^mobilite/, 'Impression mobile'], [/./, 'Autres']] }
};
// Sections dont le nom vient tel quel d'un classeur : un nom lisible.
const SECTIONS = [[/^bluetooth headset/, 'Bluetooth'], [/^dect head.* base/, 'Sans fil DECT, avec base'], [/^dect portable/, 'Sans fil DECT, portables'], [/^usb headset/, 'Filaires USB'], [/^yhs headset/, 'Filaires pour poste'], [/^salle de reunion/, 'Salles de réunion'],
  [/^postes sans fil/, 'Postes sans fil'], [/^serveurs? nas/, 'Serveurs NAS'], [/^pare ?feu$/, 'Pare-feu à l\'achat'], [/^protections info prix/, 'Contrats pour le parc'], [/^protections info/, 'Supervision et antivirus N-Able'], [/^assistance prix/, 'Contrats illimités'], [/^sauvegarde$/, 'Sauvegarde N-Able'],
  [/^abonnement 365/, 'Abonnements Microsoft 365'], [/^achat 365/, 'Logiciels et création de comptes'], [/^prestations? info/, 'Prestations'], [/^mini pc fixe/, 'Mini PC'], [/^pc fixe/, 'PC fixes'], [/^pc portable 15/, 'PC portables 15 pouces'], [/^pc portable 17/, 'PC portables 17 pouces'],
  [/\b(image|mage) scanner$|^scanner fuji/, 'Scanners']];
// Petits mots laissés en capitales par le classeur : « Extensions DE garantie ».
const PETITS = /\b(DE|DES|DU|LE|LA|LES|ET|EN|OU|AU|AUX|PAR|SUR|ON|FOR|ANS|AVEC|POUR)\b/g;
const rayonDe = p => { const R = RAYONS[p.f] || RAYONS.informatique, g = String(p.g || ''), i = g.indexOf(' · '), tete = i > 0 ? g.slice(0, i) : g, suite = i > 0 ? g.slice(i + 3) : '';
  const connu = R.ordre.some(([x]) => x === tete), t = `${O.norm(g)} ${O.norm(p.nom)} ${p.famille || ''}`.trim();
  const rayon = connu && i > 0 ? tete : (R.motifs.find(([re]) => re.test(t)) || [null, 'Autres'])[1];
  // « Ricoh · Multifonctions couleur A3 » : la marque n'est pas un rayon, sa suite fait la section.
  let s = (suite || tete).replace(/^(Multifonctions|Imprimantes) (?=\S)/, '').replace(/\s*\(descendant \/ montant\)/i, '').replace(/^ftth ([a-z]+)(.*)$/i, (m, a, b) => /\//.test(b) ? 'FTTH Bouygues, Axione et Covage' : `FTTH ${/^(sfr|tdf)$/i.test(a) ? a.toUpperCase() : a.charAt(0).toUpperCase() + a.slice(1)}`);
  const ns = O.norm(s), beau = SECTIONS.find(([re]) => re.test(ns)); if (beau) s = beau[1]; else if (p.f === 'solutions') s = s.replace(PETITS, x => x.toLowerCase());
  if (rayon === 'Réseau et Wi-Fi' && s === 'Accessoires') s = 'Switchs, bornes et câbles';
  s = s ? s.charAt(0).toUpperCase() + s.slice(1) : rayon;
  return { rayon, section: s }; };
// Rayons d'une famille, calculés une fois par version du catalogue : [{ nom, icone, n, sections: [{ nom, produits }] }].
// Sections dans l'ordre du catalogue, celles des tarifs de l'équipe (groupe sans « · ») d'abord ; les logiciels, par ordre alphabétique.
let rayonsDe = null, rayonsV = 0;
const rangerRayons = () => { if (rayonsDe && rayonsV === CAT.version) return rayonsDe;
  const F = new Map(), place = new Map();
  CAT.produits.forEach(p => { const { rayon, section } = rayonDe(p); place.set(p.id, { rayon, section }); if (!F.has(p.f)) F.set(p.f, new Map());
    const R = F.get(p.f); if (!R.has(rayon)) R.set(rayon, new Map()); const S = R.get(rayon); if (!S.has(section)) S.set(section, { nom: section, produits: [], tete: !/ · |^achat 365/i.test(p.g || '') }); S.get(section).produits.push(p); });
  const par = new Map(); F.forEach((R, f) => { const ordre = (RAYONS[f] || RAYONS.informatique).ordre;
    par.set(f, ordre.filter(([nom]) => R.has(nom)).map(([nom, icone]) => { const sections = [...R.get(nom).values()];
      if (f === 'solutions') sections.sort((a, b) => (b.nom === 'Scanners') - (a.nom === 'Scanners') || COLL.compare(a.nom, b.nom)); else sections.sort((a, b) => b.tete - a.tete);
      return { nom, icone, n: sections.reduce((t, s) => t + s.produits.length, 0), sections }; })); });
  rayonsV = CAT.version; return (rayonsDe = { par, place }); };

// ---------- Recherche ----------
// Tous les mots doivent se trouver dans le nom, la description, le groupe, le rayon ou la référence, dans n'importe quel
// ordre ; l'index comprend les autres façons de dire (« anti-virus », « téléphone portable », « headset »…).
const SYNONYMES = [[/\bantivirus\b|ransomware|\bedr\b/, 'antivirus anti virus securite'], [/\bpare ?feu\b/, 'pare feu parefeu firewall utm securite'], [/\bantispam\b/, 'antispam anti spam antivirus mail'], [/forfaits? (mobile|data)|\bsms\b/, 'telephone portable smartphone carte sim gsm mobile'],
  [/\bcasque|headset/, 'casque headset micro oreillette'], [/\bwi ?fi\b/, 'wifi wi fi borne'], [/\b365\b|exchange/, 'office outlook word excel teams mail messagerie'], [/sauvegarde/, 'backup'], [/\bpc\b|terra mobile/, 'pc ordinateur'], [/terra mobile|pc portable/, 'laptop portable'],
  [/multifonctions?\b/, 'copieur photocopieur imprimante'], [/ecran interactif/, 'tableau blanc tni tbi vpi'], [/alarme et cameras/, 'securite surveillance intrusion'], [/\bcamera|dome ip/, 'videosurveillance camera video'], [/standard|\bipbx\b/, 'pabx autocom standard'], [/mots? de passe/, 'coffre fort'], [/\bdect\b/, 'sans fil']];
const textes = new WeakMap();
const texteDe = p => { let t = textes.get(p); if (t == null) { const r = rangerRayons().place.get(p.id) || {};
  t = ` ${O.norm(`${p.nom} ${p.d} ${p.g} ${r.rayon || ''} ${r.section || ''} ${p.reference || ''} ${p.marque || ''}`)}`; t += ' ' + SYNONYMES.filter(([re]) => re.test(t)).map(x => x[1]).join(' '); textes.set(p, t); } return t; };
// Mots cherchés : sans pluriel, « wi-fi », « anti-virus » et « pare-feu » en un mot ; un mot de 3 lettres ou moins compte en début de mot.
const unMot = t => O.norm(t).replace(/\bwi fi\b/g, 'wifi').replace(/\banti (virus|spam)/g, 'anti$1').replace(/\bpare feu/g, 'parefeu');
const motsDe = q => unMot(q).split(' ').filter(Boolean).map(m => (m.length > 3 ? m.replace(/[sx]$/, '') : ' ' + m));
const contient = (t, mots) => mots.every(m => t.includes(m));
// Le rayon qui porte les mots cherchés passe devant, puis l'ordre des familles, puis les produits dont le nom commence par le premier mot, puis ceux dont le nom les porte.
const chercher = q => { const mots = motsDe(q); if (!mots.length) return []; const R = rangerRayons().place;
  return CAT.produits.filter(p => contient(texteDe(p), mots)).map(p => { const r = (R.get(p.id) || {}).rayon;
    const nom = ' ' + unMot(p.nom), n = !contient(nom, mots) ? 0 : nom.trim().startsWith(mots[0].trim()) ? 2 : 1;
    return { p, r: contient(' ' + unMot(r), mots) && r !== 'Impression mobile', f: CAT.familles.findIndex(x => x[0] === p.f), n }; }).sort((a, b) => b.r - a.r || a.f - b.f || b.n - a.n).map(x => x.p); };

// ---------- window.CAT ----------
let index = new Map(), n = 0;
const CAT = window.CAT = {
  TABLES,
  produit: id => index.get(String(id)),
  // Sélecteur : rayons d'une famille, place d'un produit { rayon, section }, recherche dans tout le catalogue.
  rayons: f => rangerRayons().par.get(f) || [],
  placeDe: p => rangerRayons().place.get(p.id) || rayonDe(p),
  chercher,
  metierDe: p => (CAT.familles.find(f => f[0] === p.f) || CAT.familles[0])[2],
  palier: (pal, q) => pal.reduce((v, [min, prix]) => q >= min ? prix : v, pal[0][1]),
  parMois: (montant, per) => per === 'mois' ? montant : per === 'trim' ? montant / 3 : per === 'an' ? montant / 12 : 0,
  // Prix d'une option pour un modèle : celui du modèle (optPrix) s'il existe, sinon celui de l'option.
  prixOption(p, id) {
    const o = CAT.options[id]; if (!o) return null;
    const c = p && p.optPrix && p.optPrix[id];
    if (!c) return { ...o, id };
    if (!c.pa && !c.pv) return { ...o, id, pa: 0, pv: 0, inclus: true };
    return { ...o, id, pa: c.pa != null ? c.pa : o.pa, pv: c.pv ? c.pv : c.pa != null ? null : o.pv };
  },
  // Une ligne de proposition { ref, q, mu ('%' | '€'), mv, opts } : prix unitaires, total, marge.
  // Options à prix d'achat : ajoutées au prix d'achat (la marge de la ligne s'applique) ; options à prix de vente
  // sans prix d'achat : ajoutées telles quelles ; options récurrentes : à part (rec).
  calc(l) {
    const p = CAT.produit(l.ref), ops = (l.opts || []).map(o => CAT.prixOption(p, o)).filter(Boolean);
    const uniques = ops.filter(o => !o.per), recs = ops.filter(o => o.per), marge = CAT.margeCible;
    const coutOpts = uniques.reduce((s, o) => s + (o.pa != null ? o.pa : 0), 0);
    const fixeOpts = uniques.reduce((s, o) => s + (o.pa == null && o.pv != null ? o.pv : 0), 0);
    const margeOpts = uniques.reduce((s, o) => s + (o.pa != null && o.pv ? o.pv - o.pa : 0), 0);
    const base = p.pa != null ? p.pa : p.paliersPa ? CAT.palier(p.paliersPa, l.q) : null;
    const paU = base != null ? base + coutOpts : null;
    let pvU;
    if (paU != null) pvU = (l.mu === '%' ? paU * (1 + l.mv / 100) : paU + l.mv + margeOpts) + fixeOpts;
    else pvU = (p.paliers ? CAT.palier(p.paliers, l.q) : p.pv || 0) + fixeOpts + uniques.reduce((s, o) => s + (o.pa != null ? (o.pv ? o.pv : o.pa * (1 + marge / 100)) : 0), 0);
    const rec = recs.map(o => { const pa = (o.pa || 0) * l.q; return { nom: o.nom, per: o.per, pa, pv: o.pv ? o.pv * l.q : pa * (1 + (l.mu === '%' ? l.mv : marge) / 100) }; });
    const fas = p.fas ? { pa: p.fas.pa != null ? p.fas.pa * l.q : null, pv: (p.fas.pv != null ? p.fas.pv : (p.fas.pa || 0) * (1 + marge / 100)) * l.q } : null;
    const pvMarge = pvU - fixeOpts;
    return { p, paU, pvU, taux: paU ? (pvMarge - paU) / paU * 100 : null, per: p.per, total: pvU * l.q, marge: paU != null ? (pvMarge - paU) * l.q : 0,
      achat: paU != null ? paU * l.q : 0, rec, fas, m: CAT.metierDe(p) };
  },
  // Loyer trimestriel HT = montant × coefficient / 100, × majoration (virement ou mandat administratif).
  loyer(fin, montant) {
    const b = CAT.location[fin.bailleur];
    if (!b) return { ok: false, msg: "Aucune grille de location : passe en achat ou demande à l'administrateur d'importer les taux" };
    const k = b.durees[fin.duree];
    if (!k) return { ok: false, msg: `${b.nom} ne finance pas sur ${fin.duree} trimestres` };
    const L = b.tranchesL, bas = L[0].min, haut = L[L.length - 1].max;
    if (montant < bas || montant > haut) return { ok: false, msg: `${nf(montant)} € : hors des tranches de ${b.nom} (${haut === Infinity ? 'à partir de ' + nf(bas) : nf(bas) + ' à ' + nf(haut)} €)` };
    const t = L.find(x => montant <= x.max), coef = k[t.i];
    if (coef == null) return { ok: false, msg: `${b.nom} ne finance pas ${nf(montant)} € sur ${fin.duree} trimestres` };
    const majoration = fin.mandat ? b.majoration || CAT.majoration : 1, trim = montant * coef / 100 * majoration;
    return { ok: true, coef, de: t.de, a: t.a, trim, mois: trim / 3, majoration };
  },
  // Coût copie par mois : volumes au-dessus des engagements, forfait SAV minimum (minimums par trimestre).
  copies(lignes, v, c) {
    const cop = lignes.map(l => ({ l, p: CAT.produit(l.ref) })).filter(x => x.p && x.p.min);
    if (!cop.length) return { has: false, total: 0 };
    const som = k => cop.reduce((t, x) => t + (x.p.min[k] || 0) * x.l.q, 0);
    const engNb = som('engNb') / 3, engCoul = som('engCoul') / 3, sav = som('sav') / 3, fNb = Math.max(v.nb, engNb), fCoul = Math.max(v.coul, engCoul);
    let total = fNb * c.nb + fCoul * c.coul; const forfait = total < sav; if (forfait) total = sav;
    return { has: true, total, fNb, fCoul, engNb, engCoul, sav, forfait, minNb: Math.max(...cop.map(x => x.p.min.nb || 0)), minCoul: Math.max(...cop.map(x => x.p.min.coul || 0)) };
  },
  construire,
  exemple,
  // Remplace le contenu (données seulement ; les fonctions restent).
  appliquer(d) { Object.assign(CAT, d); index = new Map(d.produits.map(p => [p.id, p])); CAT.version = ++n; return CAT; },
  reconstruire() {
    const St = window.Store; let d = null;
    if (St && St.pret) {
      const t = {}; TABLES.forEach(nom => { t[nom] = St.lignes(nom); });
      try { d = construire(t); } catch (e) { console.error(e); d = null; }
    }
    d = d || exemple();
    const m = St && St.pret ? St.ligne('parametres', 'marge_cible') : null, v = m && !m.deleted_at ? m.valeur : null;
    const pct = num(v && typeof v === 'object' ? (v.pct != null ? v.pct : v.valeur) : v);
    if (pct != null && pct >= 0 && pct <= 200) d.margeCible = pct;
    return CAT.appliquer(d);
  }
};
CAT.reconstruire();
// Reconstruit après un changement des tables du catalogue, et quand le Store démarre ou change d'utilisateur.
if (window.Store) {
  const plusTard = O.antiRebond(() => CAT.reconstruire(), 120);
  window.Store.on('change', e => { if (!e || e.table === '*' || e.table === 'parametres' || TABLES.includes(e.table)) plusTard(); });
  let vu = '';
  window.Store.on('etat', e => { const k = `${e.pret}|${e.mode}|${e.utilisateur ? e.utilisateur.id : ''}`; if (k !== vu) { vu = k; CAT.reconstruire(); } });
}
}
