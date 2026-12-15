// Données de démonstration, toutes fictives (personnes, structures, adresses, e-mails en .example),
// au format des tables Supabase. Ce sont celles de la maquette ; les dates sont relatives à aujourd'hui.
// Identifiants stables : de300000-0000-4000-8000-TTTTTTNNNNNN (T = table, N = rang).
{
const O = window.Outils;
const VERSION = '2026-12-14.2';
const ID = (t, n) => `de300000-0000-4000-8000-${String(t).padStart(6, '0')}${String(n).padStart(6, '0')}`;
// Position de la carte de la maquette (x sur 1000, y sur 640) -> coordonnées GPS fictives.
const lat = y => +(48.42 - y / 640 * 0.36).toFixed(5);
const lon = x => +(6.18 + x / 1000 * 0.72).toFixed(5);
const rel = r => { const d = O.midi(new Date()); if (r.m) d.setMonth(d.getMonth() + r.m); if (r.j) d.setDate(d.getDate() + r.j); return d; };
const jour = r => O.jourISO(rel(r));
const aHeure = (r, hhmm) => { const d = rel(r), [h, m] = hhmm.split(':').map(Number); d.setHours(h, m, 0, 0); return d.toISOString(); };
const JOURS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];

// ---------- Équipe ----------
const EQUIPE = [
  { s: 'cr', nom: 'Camille Roussel', role: 'commercial', secteur: 'VOS2', statut: 'actif', mfa: true },
  { s: 'jm', nom: 'Julien Mathis', role: 'commercial', secteur: 'VOS1', statut: 'actif', mfa: true },
  { s: 'sl', nom: 'Sophie Laurent', role: 'admin', secteur: 'Tous', statut: 'actif', mfa: true },
  { s: 'tn', nom: 'Thomas Noël', role: 'commercial', secteur: 'VOS3', statut: 'en_attente', mfa: false },
  // Directeur : voit les comptes et les actions de toute l'équipe, et peut les modifier.
  { s: 'ml', nom: 'Marc Lefèvre', role: 'directeur', secteur: 'Tous', statut: 'actif', mfa: true, visibilite: 'equipe', modifie: true }
];
EQUIPE.forEach((u, i) => { u.id = ID(1, i + 1); u.email = O.norm(u.nom).replace(' ', '.') + '@copro.example'; });

// ---------- Comptes (taille : population ou effectif) ----------
const COMPTES = [
  { s: 'valjoli', nom: 'Mairie de Val-Joli', type: 'mairie', statut: 'prospect', population: 1850, ville: 'Val-Joli', cp: '88130', rue: '2 place de la Mairie', x: 300, y: 250, owner: 'cr', tel: '03 29 00 41 12', horaires: 'Lun, mar, jeu 9h-12h ; ven 14h-17h', ouv: { 1: [540, 720], 2: [540, 720], 4: [540, 720], 5: [840, 1020] },
    contacts: [['Mme', 'Delphine', 'Marchal', 'Secrétaire de mairie', '03 29 00 41 12', 'mairie@val-joli.example'], ['M.', 'Patrick', 'Thiéry', 'Maire (élu en 2026)', '06 00 00 18 44', '']],
    contrats: [['copieurs', 'Concurrent A', '1 MFP A3 couleur, location', { m: 5 }, 'Fiche de prospection'], ['telephonie', 'Opérateur historique', '3 lignes analogiques + 1 box ADSL', { m: 2 }, 'Fiche de prospection']],
    histo: [[-21, 'appel', 'Secrétaire intéressée par une étude copieurs. Rappeler après le conseil municipal.'], [-3, 'email', 'Envoi de la plaquette fibre + téléphonie cloud.']] },
  { s: 'sapinville', nom: 'Mairie de Sapinville', type: 'mairie', statut: 'client', population: 3400, ville: 'Sapinville', cp: '88210', rue: '1 place du Général-Leclerc', x: 560, y: 210, owner: 'cr', tel: '03 29 00 52 30', horaires: 'Du lundi au vendredi 8h30-12h et 13h30-17h',
    contacts: [['M.', 'Laurent', 'Didier', 'DGS', '03 29 00 52 31', 'dgs@sapinville.example']],
    contrats: [['copieurs', 'Nous', '4 MFP (mairie, école, médiathèque)', { m: 4 }, 'Import Excel'], ['informatique', 'Concurrent B', '12 postes, sauvegarde non testée', { m: 14 }, 'Fiche de prospection']],
    histo: [[-40, 'rdv', 'Point annuel : satisfaits des copieurs, inquiets pour la cybersécurité.']] },
  { s: 'hautesvallees', nom: 'CC des Hautes-Vallées', type: 'intercommunalite', statut: 'prospect', effectif: '24 communes', ville: 'Sapinville', cp: '88210', rue: '14 rue de la Résistance', x: 590, y: 240, owner: 'cr', tel: '03 29 00 60 00', horaires: 'Du lundi au vendredi 8h30-17h',
    contacts: [['Mme', 'Nadia', 'Benali', 'Responsable des achats', '03 29 00 60 14', 'achats@cc-hv.example']],
    contrats: [['copieurs', 'Concurrent A', 'Marché attribué il y a 4 ans pour 5 ans', { m: 11 }, 'Marchés attribués (données publiques)']],
    histo: [[-60, 'salon', 'Rencontre au salon des maires. A demandé à être recontacté avant le budget.']] },
  { s: 'lacvert', nom: 'Mairie de Lac-Vert', type: 'mairie', statut: 'prospect', population: 620, ville: 'Lac-Vert', cp: '88340', rue: '3 rue du Lac', x: 210, y: 420, owner: 'cr', tel: '03 29 00 33 05', horaires: 'Mar 14h-18h ; sam 9h-11h', ouv: { 2: [840, 1080], 6: [540, 660] },
    contacts: [['Mme', 'Sylvie', 'Gérard', 'Secrétaire de mairie', '03 29 00 33 05', 'mairie.lacvert@fai.example']],
    contrats: [['telephonie', 'Opérateur historique', 'Ligne analogique + ADSL, fibre arrivée en 2026', { m: 1 }, 'Fiche de prospection']],
    histo: [] },
  { s: 'myrtilles', nom: 'EHPAD Les Myrtilles', type: 'ehpad', statut: 'prospect', effectif: '68 lits', ville: 'Val-Joli', cp: '88130', rue: '40 rue des Myrtilles', x: 330, y: 280, owner: 'cr', tel: '03 29 00 41 80', horaires: '24h/24, accueil 9h-17h', ouv: { 0: [540, 1020], 1: [540, 1020], 2: [540, 1020], 3: [540, 1020], 4: [540, 1020], 5: [540, 1020], 6: [540, 1020] },
    contacts: [['M.', 'Bruno', 'Collin', 'Directeur', '03 29 00 41 81', 'direction@myrtilles.example']],
    contrats: [['telephonie', 'Concurrent C', 'Standard de 2014, 40 postes, DECT', { m: 7 }, 'Fiche de prospection']],
    histo: [[-12, 'appel', 'Pannes du standard. RDV pris pour un audit.']] },
  { s: 'pierrefeuille', nom: 'Mairie de Pierrefeuille', type: 'mairie', statut: 'prospect', population: 2300, ville: 'Pierrefeuille', cp: '88400', rue: '5 place de la République', x: 700, y: 400, owner: 'cr', tel: '03 29 00 74 20', horaires: 'Lun-ven 9h-12h', ouv: { 1: [540, 720], 2: [540, 720], 3: [540, 720], 4: [540, 720], 5: [540, 720] },
    contacts: [['Mme', 'Hélène', 'Petitjean', 'Adjointe au numérique', '06 00 00 74 21', '']],
    contrats: [['copieurs', 'Concurrent B', 'Marché de 2023 sur 4 ans', { m: 9 }, 'Marchés attribués (données publiques)']],
    histo: [] },
  { s: 'sivom', nom: 'SIVOM du Haut-Ruisseau', type: 'syndicat', statut: 'prospect', effectif: '6 communes', ville: 'Roche-Haute', cp: '88520', rue: '6 rue du Moulin', x: 820, y: 280, owner: 'cr', tel: '03 29 00 88 10', horaires: 'Lun-jeu 8h-12h',
    contacts: [['M.', 'Éric', 'Vautrin', 'Président', '03 29 00 88 10', 'sivom.hr@fai.example']], contrats: [], histo: [] },
  { s: 'rochehaute', nom: 'Mairie de Roche-Haute', type: 'mairie', statut: 'prospect', population: 980, ville: 'Roche-Haute', cp: '88520', rue: '1 place de la Mairie', x: 800, y: 250, owner: 'jm', tel: '03 29 00 88 00', horaires: 'Lun, mer 14h-17h',
    contacts: [['M.', 'Gilles', 'Perrin', 'Maire', '03 29 00 88 00', '']], contrats: [], histo: [] },
  { s: 'menuiserie', nom: 'Menuiserie des Trois Sapins', type: 'entreprise', statut: 'client', effectif: '12', ville: 'Pierrefeuille', cp: '88400', rue: 'Zone artisanale des Prés, lot 4', x: 680, y: 440, owner: 'cr', tel: '03 29 00 74 90', horaires: 'Lun-ven 7h30-17h', ouv: { 1: [450, 1020], 2: [450, 1020], 3: [450, 1020], 4: [450, 1020], 5: [450, 1020] },
    contacts: [['M.', 'Romain', 'Grandjean', 'Gérant', '06 00 00 74 91', 'contact@trois-sapins.example']],
    contrats: [['telephonie', 'Nous', 'Standard cloud 6 postes + 5 mobiles', { m: 19 }, 'Import Excel']], histo: [] },
  { s: 'col', nom: 'Garage du Col', type: 'entreprise', statut: 'prospect', effectif: '5', ville: 'Lac-Vert', cp: '88340', rue: '62 route du Col', x: 250, y: 470, owner: 'cr', tel: '03 29 00 33 70', horaires: 'Lun-sam 8h-18h', ouv: { 1: [480, 1080], 2: [480, 1080], 3: [480, 1080], 4: [480, 1080], 5: [480, 1080], 6: [480, 1080] },
    contacts: [['Mme', 'Aurélie', 'Mougel', 'Gérante', '03 29 00 33 70', 'garageducol@messagerie.example']], contrats: [], histo: [] },
  { s: 'ccas', nom: 'CCAS de Sapinville', type: 'action_sociale', statut: 'client', effectif: '9 agents', ville: 'Sapinville', cp: '88210', rue: '7 rue Pasteur', x: 545, y: 235, owner: 'cr', tel: '03 29 00 52 40', horaires: 'Lun-ven 9h-12h', ouv: { 1: [540, 720], 2: [540, 720], 3: [540, 720], 4: [540, 720], 5: [540, 720] },
    contacts: [['Mme', 'Céline', 'Antoine', 'Responsable', '03 29 00 52 40', 'ccas@sapinville.example']],
    contrats: [['copieurs', 'Nous', '1 MFP A4', { m: -1 }, 'Import Excel']], histo: [] },
  { s: 'tourisme', nom: 'Office de tourisme des Hautes-Vallées', type: 'association', statut: 'prospect', effectif: '4', ville: 'Lac-Vert', cp: '88340', rue: '1 quai du Lac', x: 190, y: 380, owner: 'jm', tel: '03 29 00 33 90', horaires: 'Tous les jours 10h-18h',
    contacts: [], contrats: [], histo: [] }
];
COMPTES.forEach((c, i) => { c.id = ID(2, i + 1); });
const ALIAS = {};
EQUIPE.forEach(u => { ALIAS[u.s] = u.id; });
COMPTES.forEach(c => { ALIAS[c.s] = c.id; });
const U = s => ALIAS[s];

const RDV = [['09:30', 'myrtilles', 'Audit du standard téléphonique', 60], ['11:00', 'valjoli', 'Découverte complète avec la secrétaire', 60], ['14:30', 'pierrefeuille', 'Présentation copieurs avant le budget 2027', 45]];
const RELANCES = [['hautesvallees', 0, 'Rappeler Mme Benali : calendrier du futur marché copieurs'], ['lacvert', -2, "Envoyer l'étude fibre + téléphonie cloud"], ['sapinville', 3, 'Proposer un diagnostic cybersécurité au DGS']];
const MARCHES = [
  ['Location et maintenance de copieurs multifonctions (4 lots)', 'Commune de Bois-le-Comte', "Appel d'offres ouvert", 37, '120 000 € HT sur 4 ans', 120000, 'copieurs'],
  ['Services de télécommunications fixes, mobiles et accès internet', 'Mairie de Pierrefeuille', 'Procédure adaptée (MAPA)', 13, '38 000 € HT sur 3 ans', 38000, 'telephonie'],
  ['Maintenance du parc informatique et sauvegarde externalisée', 'SIVOM du Haut-Ruisseau', 'Procédure adaptée (MAPA)', 24, '15 000 € HT par an', 15000, 'informatique']
];
const OPPS = [
  ['myrtilles', 'telephonie', 'Remplacement du standard + DECT', 14800, 'etude_audit'], ['valjoli', 'copieurs', '1 MFP A3 couleur + coût copie', 3900, 'decouverte'],
  ['valjoli', 'internet', 'Passage à la fibre pro', 1150, 'proposition'], ['sapinville', 'informatique', 'Sauvegarde + antivirus géré', 6200, 'proposition'],
  ['hautesvallees', 'copieurs', 'Futur marché copieurs (sourcing)', 30000, 'decouverte'], ['lacvert', 'telephonie', 'Fin du cuivre : migration ligne + fibre', 1700, 'negociation'],
  ['menuiserie', 'informatique', 'Suite bureautique + messagerie pro', 2400, 'gagne'], ['rochehaute', 'copieurs', 'Copieur A4 couleur', 2100, 'proposition'],
  ['tourisme', 'internet', 'Wi-Fi public + fibre', 1800, 'decouverte']
];
// Analyses IA d'exemple, au format de la fonction serveur (chaque fait renvoie à ses sources).
// identite : paires [libellé, valeur] ; signaux : [texte, source] ; angles : [métier, score, argument].
const ANALYSES = [
  { s: 'valjoli', jours: 0, resume: 'Commence par la téléphonie : 3 lignes cuivre et une alarme à migrer, et un nouveau maire qui veut regrouper les contrats.',
    identite: [['Population', '1 850 habitants'], ['Intercommunalité', 'CC des Hautes-Vallées'], ['Maire', 'Patrick Thiéry, élu en mars 2026'], ['Agents', '9'], ['Budget de fonctionnement', '1,4 M€']],
    signaux: [['Nouvelle équipe municipale depuis mars 2026', "Annuaire de l'administration"], ["Rénovation de l'école votée au budget 2026", 'Compte rendu du conseil municipal'], ['Vente des lignes cuivre arrêtée sur la commune', 'Calendrier de fermeture du cuivre (Arcep)'], ['Aucun marché copieurs publié depuis 2021', 'Marchés publics attribués (DECP)']],
    angles: [['telephonie', 86, "Lignes cuivre + alarme de l'école"], ['copieurs', 74, 'Fin de contrat dans 5 mois'], ['internet', 61, 'Fibre raccordable'], ['informatique', 32, 'Rien de connu sur la sauvegarde']],
    questions: ["Qui gère la ligne d'alarme de l'école ?", 'Le maire veut-il un seul prestataire pour tout ?', 'Date du prochain conseil municipal ?'], autres: ['Site de la commune', 'Annuaire des entreprises'], cout: 0.06 },
  { s: 'myrtilles', jours: -3, resume: "Le standard de 2014 tombe en panne et n'est plus suivi par le constructeur : un remplacement est attendu avant l'été.",
    identite: [['Capacité', '68 lits'], ['Statut', 'Établissement public autonome'], ['Directeur', 'Bruno Collin'], ['Effectif', '52 agents'], ['Financeur', 'ARS et Département']],
    signaux: [['Standard de 2014 : fin de support constructeur', 'Site du constructeur'], ["Contrat d'objectifs signé en 2026 avec un volet numérique", "Rapport d'activité 2025"], ['Recrute un agent administratif', "Offre d'emploi publique"]],
    angles: [['telephonie', 91, 'Standard + DECT en panne'], ['informatique', 58, 'Volet numérique financé'], ['internet', 44, 'Lien unique, pas de secours'], ['copieurs', 30, 'Aucune info']],
    questions: ['Combien de combinés DECT dans les étages ?', 'Le budget numérique est-il déjà affecté ?', "Qui signe : directeur ou conseil d'administration ?"], autres: ['Annuaire des entreprises', 'Annuaire sanitaire et social'], cout: 0.05 },
  { s: 'hautesvallees', jours: 0, resume: "Le marché copieurs finit en 2027 : c'est le moment d'être reçu pour le sourcing, avant la rédaction du cahier des charges.",
    identite: [['Communes membres', '24'], ['Population', '19 400 habitants'], ['Président', 'Élu en 2026'], ['Agents', '86'], ['Achats', 'Procédures formalisées au-delà de 90 000 €']],
    signaux: [['Marché copieurs attribué en 2022 pour 5 ans', 'Marchés publics attribués (DECP)'], ['Groupement de commandes avec les communes envisagé', 'Délibération du conseil communautaire'], ['Nouvelle responsable des achats depuis 2025', "Annuaire de l'administration"]],
    angles: [['copieurs', 84, 'Marché à renouveler en 2027'], ['telephonie', 52, '24 mairies concernées par le cuivre'], ['informatique', 40, 'Service commun informatique ?'], ['internet', 35, 'Sites intercommunaux à fibrer']],
    questions: ['Le groupement de commandes inclura-t-il les mairies ?', 'Calendrier de rédaction du cahier des charges ?', "Volumes d'impression actuels par site ?"], autres: ['Site de la communauté de communes', 'Annuaire des entreprises', 'Recueil des actes administratifs', 'Presse locale'], cout: 0.07 },
  { s: 'sivom', jours: 0, resume: 'Le SIVOM consulte pour sa maintenance informatique : réponds au MAPA et mets en avant la sauvegarde externalisée, son point faible cité dans la consultation.',
    identite: [['Communes membres', '6'], ['Compétences', 'Eau, assainissement, écoles'], ['Président', 'Éric Vautrin'], ['Agents', '14'], ['Siège', 'Roche-Haute']],
    signaux: [['MAPA maintenance informatique et sauvegarde, réponse dans 24 jours', 'BOAMP'], ['Sauvegarde actuelle sur disque USB, citée comme un risque', 'Règlement de la consultation'], ["Adresse e-mail d'un fournisseur d'accès : pas de messagerie pro", 'Site de la commune siège']],
    angles: [['informatique', 88, 'MAPA en cours'], ['internet', 46, 'Messagerie pro à proposer'], ['telephonie', 40, 'Standard inconnu'], ['copieurs', 25, 'Aucune info']],
    questions: ['Combien de postes et de sites ?', "Qui assure la maintenance aujourd'hui ?", 'Quelles données sensibles sauvegarder (eau, écoles) ?'], autres: ['Annuaire des entreprises', "Annuaire de l'administration", 'Marchés publics attribués (DECP)'], cout: 0.06 },
  { s: 'menuiserie', jours: 0, resume: "Client en croissance avec un deuxième site : étends la téléphonie et la sauvegarde au nouvel atelier.",
    identite: [['Activité', 'Menuiserie (NAF 16.23Z)'], ['Effectif', '12 salariés'], ["Chiffre d'affaires", '1,9 M€ en 2025'], ['Création', '2004'], ['Dirigeant', 'Romain Grandjean, gérant']],
    signaux: [['Nouvel établissement ouvert à Lac-Vert', 'BODACC'], ['Comptes 2025 déposés, activité en hausse', 'BODACC'], ['Recrute 2 menuisiers poseurs', "Site de l'entreprise"]],
    angles: [['telephonie', 72, '2e site à raccorder au standard'], ['informatique', 66, 'Sauvegarde des plans et devis'], ['internet', 55, "Fibre pour l'atelier"], ['copieurs', 28, 'Petit volume']],
    questions: ['Combien de personnes sur le nouveau site ?', 'Où sont sauvegardés les plans ?', "Besoin d'un traceur pour les plans ?"], autres: ['Annuaire des entreprises', 'Base SIRENE', 'Presse locale'], cout: 0.05 }
];
const ADRESSES = [
  ['adr1', '12 rue des Écoles', '88130', 'Val-Joli', 312, 262], ['adr2', '4 chemin du Moulin', '88130', 'Val-Joli', 286, 238],
  ['adr3', '27 avenue de la Libération', '88210', 'Sapinville', 572, 222], ['adr4', '5 rue du Stade', '88210', 'Sapinville', 548, 198],
  ['adr5', '18 route de la Gare', '88340', 'Lac-Vert', 222, 410], ['adr6', 'Centre commercial du Col', '88340', 'Lac-Vert', 240, 456],
  ['adr7', 'Zone artisanale des Prés', '88400', 'Pierrefeuille', 722, 418], ['adr8', '3 impasse des Tilleuls', '88400', 'Pierrefeuille', 688, 386],
  ['adr9', "1 place de l'Église", '88520', 'Roche-Haute', 806, 262], ['adr10', '15 rue de la Fontaine', '88520', 'Roche-Haute', 790, 236],
  ['adr11', 'Hôtel de ville', '88600', 'Bois-le-Comte', 380, 140], ['adr12', '22 rue Jean-Jaurès', '88600', 'Bois-le-Comte', 396, 128]
];

// ---------- Lignes au format des tables ----------
function lignes() {
  const maint = O.maintenantISO(), base = { created_at: maint, updated_at: maint };
  const par = (s, extra) => ({ ...base, created_by: U(s), deleted_at: null, ...extra });
  const t = { profils: [], parametres: [], comptes: [], contacts: [], contrats: [], interactions: [], rdv: [], relances: [], marches: [], opportunites: [], tournees: [], simulations: [], analyses_ia: [] };
  t.profils = EQUIPE.map(u => ({ ...base, id: u.id, email: u.email, nom_complet: u.nom, role: u.role, statut: u.statut, secteur: u.secteur, quota_ia_mensuel_usd: null, valide_par: null, valide_le: null,
    visibilite: u.visibilite || 'portefeuille', voit: [], modifie_visibles: !!u.modifie }));
  t.parametres = [
    { ...base, deleted_at: null, cle: 'agence', valeur: { nom: 'Agence', adresse: "Zone d'activités du Pré-Fleuri", cp: '', ville: '', lat: lat(360), lon: lon(470) }, description: "Point de départ des tournées" },
    { ...base, deleted_at: null, cle: 'page_tournee_url', valeur: 'https://coproapp.github.io/copro-tournee/', description: 'Page publique de la tournée pour Waze' },
    // Démonstration : valeurs inventées (la pénalité réelle et la présentation se règlent dans Administration).
    { ...base, deleted_at: null, cle: 'rachat', valeur: { penalite_pct: 5 }, description: 'Rachat de contrat : pénalité par défaut' },
    { ...base, deleted_at: null, cle: 'societe', valeur: { nom: 'Ta société', presentation: "Nous accompagnons les mairies et les organismes publics dans leurs équipements de communication et d'impression : téléphonie, internet et fibre, informatique et cybersécurité, copieurs et impression, maintenance.\n\nUn interlocuteur unique, une agence proche de chez vous, et un objectif : réduire vos coûts sans rien perdre en qualité de service.", telephone: '03 00 00 00 00', email: 'contact@exemple.fr', site: 'www.exemple.fr' }, description: 'Société des documents remis au client' }
  ];
  let nc = 0, nk = 0, ni = 0;
  COMPTES.forEach(c => {
    const ho = c.ouv ? Object.fromEntries(Object.entries(c.ouv).map(([j, p]) => [JOURS[j], [p]])) : null;
    t.comptes.push(par(c.owner, { id: c.id, nom: c.nom, type: c.type, statut: c.statut, siret: null, siren: null, naf: null, adresse: c.rue, code_postal: c.cp, ville: c.ville, code_insee: null,
      lat: lat(c.y), lon: lon(c.x), telephone: c.tel, email: null, site_web: null, horaires: c.horaires, horaires_ouverture: ho, population: c.population || null, effectif: c.effectif || null,
      chiffre_affaires: null, pole: null, numero_client: null, owner: U(c.owner), secteur: null, groupe_id: null, ne_pas_contacter: false, ne_pas_contacter_motif: null, notes: null }));
    c.contacts.forEach(([civ, prenom, nom, fonction, tel, email], i) => t.contacts.push(par(c.owner, { id: ID(3, ++nc), compte_id: c.id, civilite: civ, prenom, nom, fonction,
      telephone: tel.startsWith('06') ? null : tel, mobile: tel.startsWith('06') ? tel : null, email: email || null, principal: i === 0, ne_pas_contacter: false, opposition_le: null, source: 'Démonstration', notes: null })));
    c.contrats.forEach(([metier, presta, detail, fin, source]) => t.contrats.push(par(c.owner, { id: ID(4, ++nk), compte_id: c.id, metier, prestataire: presta === 'Nous' ? null : presta,
      est_notre_contrat: presta === 'Nous', detail, debut: null, fin: jour(fin), duree_mois: null, loyer: null, periodicite: null, volumes: null, cout_page_nb: null, cout_page_couleur: null, source, document_id: null, notes: null })));
    c.histo.forEach(([j, type, texte]) => t.interactions.push(par(c.owner, { id: ID(5, ++ni), compte_id: c.id, contact_id: null, type, date_interaction: aHeure({ j }, '10:00'), texte, reponses: null })));
  });
  RDV.forEach(([h, s, objet, duree], i) => t.rdv.push(par('cr', { id: ID(6, i + 1), compte_id: U(s), contact_id: null, debut: aHeure({}, h), duree_minutes: duree, objet, lieu: null, statut: 'prevu', compte_rendu: null })));
  RELANCES.forEach(([s, j, motif], i) => t.relances.push(par('cr', { id: ID(7, i + 1), compte_id: U(s), echeance: jour({ j }), motif, faite: false, faite_le: null })));
  MARCHES.forEach(([titre, acheteur, procedure, j, estimation, montant, metier], i) => t.marches.push({ ...base, deleted_at: null, id: ID(8, i + 1), source: 'boamp', reference: `DEMO-${i + 1}`, titre,
    acheteur_nom: acheteur, acheteur_siret: null, type_procedure: procedure, metier, date_publication: jour({ j: -10 }), date_limite: aHeure({ j }, '12:00'), montant_estime: montant, url: null, details: { estimation } }));
  OPPS.forEach(([s, metier, titre, montant, etape], i) => t.opportunites.push(par(COMPTES.find(c => c.s === s).owner, { id: ID(9, i + 1), compte_id: U(s), titre, metier, etape, montant,
    marge: null, date_signature_prevue: null, source: null, marche_id: null, motif_perte: null })));
  t.tournees.push({ ...base, deleted_at: null, id: ID(10, 1), owner: U('cr'), date_tournee: jour({ j: 1 }), titre: null,
    arrets: ['valjoli', 'myrtilles', 'lacvert', 'col', 'pierrefeuille', 'menuiserie'].map(s => ({ compte_id: U(s), heure: null, duree: 45, note: null })),
    depart: { lieu: 'agence', heure: '08:45', arrivee: 'agence' } });
  t.simulations.push(par('cr', { id: ID(11, 1), compte_id: U('valjoli'), opportunite_id: null, titre: 'Étude Val-Joli', statut: 'brouillon', grille_id: null, totaux: {},
    situation_actuelle: {
      docs: [{ id: 'd1', nom: 'Facture opérateur novembre 2026.pdf', type: 'Facture', pages: 4, lignes: 3 }, { id: 'd2', nom: 'Contrat de location du copieur.pdf', type: 'Contrat', pages: 6, lignes: 3 }],
      // Loyer, pages et maintenance viennent des deux contrats copieur (location et maintenance, distincts) :
      // le simulateur en fait les lignes « Aujourd'hui ».
      actuel: [
        { id: 'a4', m: 'Téléphonie', l: '3 lignes analogiques', v: 114, src: 'd1' },
        { id: 'a5', m: 'Téléphonie', l: 'Communications et options', v: 21.4, src: 'd1' }, { id: 'a6', m: 'Internet', l: 'Box ADSL', v: 49, src: 'd1' }],
      contrat: { bailleur: 'Bailleur Exemple', fin: jour({ m: 9 }), taxe: 'ht', loyer: 567, perLoyer: 'trimestre', terme: 'a_echoir', src: 'd2',
        fournisseur: 'Bureautique Exemple', finMaint: jour({ m: 9 }), taxeM: 'ht', maintenance: null, perMaint: 'trimestre', cpcNb: 0.0065, cpcCoul: 0.065, srcM: 'd2' },
      volumes: { nb: 4000, coul: 900 } },
    offre: { type: 'rachat',
      lignes: [{ ref: 'imc2510', q: 1, opts: ['socle1', 'agrint'] }, { ref: 'livr' }, { ref: 'reprise' }, { ref: 'centrex', q: 3 }, { ref: 'fas_centrex', q: 3 },
        { ref: 't34w', q: 3, mv: 30 }, { ref: 'porta', q: 3 }, { ref: 'inst3' }, { ref: 'ftth1' }, { ref: 'fas_ftth' }],
      fin: { mode: 'loc', modes: { telephonie: 'achat' }, bailleur: 'A', duree: 20, rachat: true }, cpc: { nb: 0.0042, coul: 0.042 } } }));
  ANALYSES.forEach((a, i) => {
    // Sources numérotées comme dans la fonction serveur ; chaque fait renvoie à au moins une source.
    const quand = rel({ j: a.jours }).toISOString(), sources = [];
    const num = titre => { let s = sources.find(x => x.titre === titre); if (!s) { s = { numero: sources.length + 1, url: null, titre, date_page: null, consulte_le: quand }; sources.push(s); } return s.numero; };
    a.autres.forEach(num);
    const contenu = {
      resume: a.resume,
      identite: { nom: COMPTES.find(c => c.s === a.s).nom, siren: '', type: '', adresse: '', activite: '', sources: [1] },
      chiffres_cles: a.identite.map(([libelle, valeur]) => ({ libelle, valeur, date: '', sources: [1] })),
      signaux: a.signaux.map(([titre, src]) => ({ titre, detail: '', fenetre: '', date: jour({ j: a.jours }), sources: [num(src)] })),
      decideurs: [],
      angles: a.angles.map(([metier, score, argument]) => ({ metier, score, argument, premiere_action: '', sources: [] })),
      questions: a.questions,
      vigilance: []
    };
    t.analyses_ia.push({ id: ID(12, i + 1), compte_id: U(a.s), contenu, sources, modele: 'demonstration', created_by: U('cr'), created_at: quand, updated_at: quand, deleted_at: null });
  });
  return t;
}

// Réglages du poste de démonstration : domicile et adresses enregistrées.
const reglages = () => ({
  domicile: { nom: 'Domicile', adresse: '9 rue des Myosotis', cp: '88210', ville: 'Sapinville', lat: lat(180), lon: lon(600) },
  adresses: ADRESSES.map(([id, nom, cp, ville, x, y]) => ({ id, nom, cp, ville, lat: lat(y), lon: lon(x) }))
});

// Ce que la maquette montrait sans équivalent dans les tables (ou calculé sur une longue période) :
// le fichier Excel d'exemple, la marge et l'activité passées, les signaux récents, la consommation IA.
const extras = () => ({
  fichier: {
    nom: 'contacts-prospects-clients-exemple.xlsx', lignes: 1541, prospects: 1420, clients: 121, fin18: 21, depassees: 5,
    colonnes: [
      ['Société', 'Nom du compte', 'Nom en double sur 4 groupes (9 lignes) : à fusionner'], ['Statut', 'Statut du compte', 'Prospect 1 420, client 121'],
      ['Pôles', 'Pôle', 'Rempli pour les 121 clients'], ['N° client', 'N° client', '121 numéros'],
      ['Contact', 'Contact (civilité, prénom, nom)', 'Coupé en 3 champs, civilité présente sur 283 lignes'], ['Fonction', 'Fonction du contact', 'Parenthèses retirées, casse unifiée (GERANT, Gérant → Gérant)'],
      ['Téléphone', 'Téléphone du standard', '3 formats différents → 03 29 00 00 00'], ['Mobile', 'Mobile du contact', '54 numéros'],
      ['Email', 'Email du contact', "138 adresses de fournisseurs d'accès : piste messagerie pro"], ['Adresse', 'Adresse', 'Géolocalisée pour la carte et les tournées'],
      ['Code postal', 'Code postal', '1 valeur non numérique'], ['Ville', 'Ville', '221 communes'], ['Secteur', 'Secteur', 'VOS2 pour toutes les lignes'],
      ['SIRET', 'SIRET', '301 SIRET ne passent pas le contrôle de validité'], ['Code NAF', 'Type de structure', '84.11Z → Mairie / intercommunalité (123 lignes)'],
      ['Effectif', 'Effectif', '88 renseignés'], ['CA annuel', "Chiffre d'affaires", '1 renseigné'], ['Contrats actifs', 'Nombre de contrats', 'Recalculé à partir des contrats'],
      ['Types de contrats', 'Métier des contrats', '« Copieurs, Téléphonie » → 2 contrats'], ['Prochaine échéance', 'Date de fin des contrats', '5 dépassées, 21 dans les 18 mois'],
      ['Site web', 'Site web', '776 renseignés']
    ],
    familles: [['Mairies et administrations', 126], ['Enseignement', 25], ['Santé', 18], ['Médico-social et social', 22], ['Entreprises', 1099], ['Sans code NAF', 251]]
  },
  marge: {
    [U('cr')]: { objectif: 12000, mois: [9800, 11200, 12600, 10400, 13900, 12100, 8700, 7600, 12800, 14200, 11900, 5450] },
    [U('jm')]: { objectif: 10000, mois: [7600, 8900, 9400, 8100, 10600, 9900, 6200, 5400, 9700, 11300, 9800, 4100] }
  },
  activite: {
    [U('cr')]: { rdv: [5, 7, 6, 8, 4, 7, 9, 6], fiches: [3, 4, 4, 6, 2, 5, 6, 4], km: [310, 402, 355, 468, 220, 390, 512, 296] },
    [U('jm')]: { rdv: [4, 5, 6, 5, 3, 6, 6, 4], fiches: [2, 3, 3, 4, 2, 4, 4, 2], km: [280, 330, 360, 300, 190, 340, 380, 240] }
  },
  signaux: [
    { compte: U('valjoli'), x: 'Nouvelle équipe municipale depuis mars', src: "Annuaire de l'administration", j: -2, m: 'Téléphonie' },
    { compte: U('lacvert'), x: 'Fibre raccordable à la mairie', src: 'Arcep, Ma connexion internet', j: -5, m: 'Internet' },
    { compte: U('hautesvallees'), x: 'Marché copieurs attribué en 2022 pour 5 ans', src: 'Marchés publics attribués (DECP)', j: -6, m: 'Copieurs' },
    { compte: U('menuiserie'), x: 'Nouvel établissement ouvert à Lac-Vert', src: 'BODACC', j: -9, m: 'Informatique' }
  ],
  ia: { budget: 40, mois: [6.2, 9.8, 12.4, 15.1, 18.7, 11.3] },
  cout: Object.fromEntries(ANALYSES.map(a => [U(a.s), a.cout])),
  mfa: Object.fromEntries(EQUIPE.map(u => [u.id, u.mfa])),
  // Document lu quand on teste l'import d'une facture dans le simulateur.
  simuPlus: { [U('valjoli')]: { doc: { id: 'd3', nom: "Facture ligne d'alarme de l'école.pdf", type: 'Facture', pages: 2, lignes: 1 }, ligne: { id: 'a7', m: 'Téléphonie', l: "Ligne analogique de l'alarme (école)", v: 32, src: 'd3' } } }
});

window.Demo = {
  VERSION,
  utilisateurs: () => EQUIPE.map(u => ({ id: u.id, slug: u.s, nom: u.nom, role: u.role, statut: u.statut, email: u.email })),
  // Identifiants courts de la maquette (« valjoli », « cr »…) -> identifiants des tables.
  id: slug => ALIAS[slug] || null,
  lignes, reglages, extras
};
}
