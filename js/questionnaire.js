// Fiche de prospection guidée : la trame papier de l'équipe (t: true) complétée par métier (t absent = ajout).
// Types : txt, num, eur, date, oui (oui/non), ch (choix unique), multi (choix multiples), long (texte libre).
// show : condition d'affichage, si : la même condition en clair pour l'éditeur admin.
//
// Questionnaire de l'administrateur : paramètre « questionnaire » (table parametres, colonne valeur, JSON), lu par
// Copro.questionnaire() (ecrans-terrain.js) ; s'il est absent ou illisible, la fiche ci-dessous (window.Q) s'applique.
//   valeur = { sections: [ { id, titre, qs: [ question… ] } ] }   (ou directement le tableau des sections)
//   question = { id: 'tel_analog' (minuscules, chiffres, _), l: 'Libellé', ty: un des types ci-dessus,
//                o: ['Choix'…] (ch, multi ; oui : ['Oui', 'Non'] par défaut), t: true (question de la fiche papier),
//                aide: 'texte', cond: { q: 'id d'une autre question', op: 'egal' | 'different' | 'superieur' | 'rempli', v: 'valeur' },
//                si: 'condition en clair' (facultatif, sinon écrite d'après cond) }
// Une fonction ne passe pas en JSON : une question reprise d'ici avec le même id garde sa condition show, sauf « cond »: null.
// Les réponses sont enregistrées par id de question (interactions.reponses) ; les pistes ci-dessous lisent ces id.
{
const OUI = ['Oui', 'Non'];
const OK = ['Oui', 'Moyen', 'Non'];
window.Q = [
  { id: 'structure', titre: 'Structure et interlocuteurs', qs: [
    { id: 'raison', l: 'Raison sociale', ty: 'txt', t: true },
    { id: 'adresse', l: 'Adresse', ty: 'txt', t: true },
    { id: 'tel', l: 'Numéro de téléphone', ty: 'txt', t: true },
    { id: 'contact', l: 'Nom et fonction du contact', ty: 'txt', t: true },
    { id: 'type', l: 'Type de structure', ty: 'ch', o: ['Mairie', 'Intercommunalité', 'Syndicat', 'École', 'EHPAD / médico-social', 'CCAS', 'Entreprise', 'Association'] },
    { id: 'taille', l: 'Habitants ou effectif', ty: 'num' },
    { id: 'sites', l: 'Nombre de sites à équiper (mairie, école, ateliers, salle des fêtes…)', ty: 'num' },
    { id: 'horaires', l: "Jours et horaires d'ouverture", ty: 'txt', aide: 'Les petites mairies ouvrent parfois deux demi-journées par semaine : utile pour planifier les tournées.' },
    { id: 'decideur', l: 'Qui décide et qui signe ?', ty: 'multi', o: ['Maire / président', 'Conseil municipal (délibération)', 'DGS / directeur', 'Secrétaire de mairie', 'Adjoint en charge', 'Gérant'] }
  ] },
  { id: 'impression', titre: 'Impression', qs: [
    { id: 'imp_marque', l: 'MFP : marque et modèle', ty: 'txt', t: true },
    { id: 'imp_presta', l: 'Prestataire', ty: 'txt', t: true },
    { id: 'imp_ok', l: 'Tout se passe bien ?', ty: 'ch', o: OK, t: true },
    { id: 'imp_ko', l: "Qu'est-ce qui ne va pas ?", ty: 'multi', o: ['Pannes', "Délais d'intervention", 'Prix', 'Pas d\'interlocuteur', 'Qualité'], show: a => a.imp_ok && a.imp_ok !== 'Oui', si: 'Si « Tout se passe bien ? » ≠ Oui' },
    { id: 'imp_nb', l: 'Nombre de copieurs', ty: 'num' },
    { id: 'imp_format', l: 'Format et couleur', ty: 'multi', o: ['A4 noir', 'A4 couleur', 'A3 noir', 'A3 couleur'] },
    { id: 'imp_mode', l: 'Location ou achat', ty: 'ch', o: ['Location', 'Achat'], t: true },
    { id: 'imp_loyer', l: 'Loyer mensuel', ty: 'eur', show: a => a.imp_mode === 'Location', si: 'Si « Location »' },
    { id: 'imp_cout', l: 'Coût (contrat de maintenance)', ty: 'eur', t: true },
    { id: 'imp_vol', l: 'Volumes par mois : noir / couleur', ty: 'txt', aide: 'Relevé des compteurs, par ex. 4 000 / 900. Sert au simulateur d\'économies.' },
    { id: 'imp_cc', l: 'Coût copie noir / couleur', ty: 'txt', aide: 'Par ex. 0,0065 € / 0,065 €' },
    { id: 'imp_debut', l: 'Date de début de contrat', ty: 'date', t: true },
    { id: 'imp_duree', l: "Durée d'engagement (mois)", ty: 'num', t: true },
    { id: 'imp_indiv', l: 'Imprimantes individuelles à cartouches ?', ty: 'oui', o: OUI }
  ] },
  { id: 'telephonie', titre: 'Téléphonie', qs: [
    { id: 'tel_presta', l: 'Prestataire', ty: 'txt', t: true },
    { id: 'tel_op', l: 'Opérateur des lignes', ty: 'ch', o: ['Orange', 'SFR', 'Bouygues', 'Free Pro', 'Autre'] },
    { id: 'tel_ok', l: 'Tout se passe bien ?', ty: 'ch', o: OK, t: true },
    { id: 'tel_comm', l: 'Commercial dédié', ty: 'oui', o: OUI, t: true },
    { id: 'tel_budget', l: 'Budget mensuel', ty: 'eur', t: true },
    { id: 'tel_loc', l: 'Location du matériel ?', ty: 'oui', o: OUI, t: true },
    { id: 'tel_std', l: 'Type de standard', ty: 'ch', o: ['Aucun / lignes simples', 'Standard sur site ancien', 'Standard sur site récent', 'Standard dans le cloud'] },
    { id: 'tel_postes', l: 'Postes : standards / fixes / sans-fil / mobiles', ty: 'txt', t: true, aide: 'Par ex. 1 / 4 / 2 / 3' },
    { id: 'tel_analog', l: 'Lignes analogiques (cuivre) restantes', ty: 'num', aide: 'Le réseau cuivre ferme commune par commune jusqu\'en 2030.' },
    { id: 'tel_usages', l: 'Usages de ces lignes', ty: 'multi', o: ['Téléphone', 'Fax', 'Alarme', 'Ascenseur', 'Terminal de paiement'], show: a => +a.tel_analog > 0, si: 'Si lignes analogiques > 0' },
    { id: 'tel_fin', l: "Date de fin d'engagement", ty: 'date' },
    { id: 'tel_audit', l: 'Accepte de nous confier ses factures pour un audit ?', ty: 'oui', o: OUI }
  ] },
  { id: 'internet', titre: 'Internet et fibre', qs: [
    { id: 'net_lien', l: 'Lien internet', ty: 'ch', o: ['ADSL', 'VDSL', 'SDSL', 'Fibre', '4G / 5G', 'Satellite'], t: true },
    { id: 'net_fibre', l: "Fibre disponible à l'adresse ?", ty: 'ch', o: ['Oui', 'Non', 'Ne sait pas'], show: a => a.net_lien && a.net_lien !== 'Fibre', si: 'Si le lien n\'est pas la fibre' },
    { id: 'net_ok', l: 'Débit satisfaisant ?', ty: 'ch', o: OK },
    { id: 'net_secours', l: 'Lien de secours ?', ty: 'oui', o: OUI },
    { id: 'net_wifi', l: 'Wi-Fi public à prévoir (salle des fêtes, médiathèque) ?', ty: 'oui', o: OUI }
  ] },
  { id: 'informatique', titre: 'Informatique et cybersécurité', qs: [
    { id: 'it_presta', l: 'Prestataire', ty: 'txt', t: true },
    { id: 'it_ok', l: 'Tout se passe bien ?', ty: 'ch', o: OK, t: true },
    { id: 'it_mat', l: 'Matériel', ty: 'txt', t: true },
    { id: 'it_marque', l: 'Marque', ty: 'txt', t: true },
    { id: 'it_engag', l: 'Engagement', ty: 'txt', t: true },
    { id: 'it_postes', l: 'Nombre de postes', ty: 'num' },
    { id: 'it_w10', l: 'Des postes encore sous Windows 10 ?', ty: 'oui', o: OUI, aide: 'Plus de mises à jour de sécurité gratuites depuis octobre 2025.' },
    { id: 'it_logiciel', l: 'Logiciel métier (état civil, comptabilité, paie)', ty: 'txt' },
    { id: 'it_mail', l: 'Messagerie', ty: 'ch', o: ['Nom de domaine propre', 'Adresse orange / wanadoo', 'Gmail ou autre gratuit'] },
    { id: 'it_save', l: 'Sauvegarde', ty: 'ch', o: ['Externalisée et testée', 'Existe, jamais testée', 'Aucune'] },
    { id: 'it_incident', l: 'Déjà victime d\'un piratage ou d\'un rançongiciel ?', ty: 'oui', o: OUI },
    { id: 'it_dpo', l: 'Délégué à la protection des données désigné ?', ty: 'oui', o: OUI },
    { id: 'it_note', l: 'Note', ty: 'long', t: true }
  ] },
  { id: 'achat', titre: 'Achat public et budget', qs: [
    { id: 'ach_mode', l: "Comment achète-t-elle d'habitude ?", ty: 'multi', o: ['Devis simple', 'Procédure adaptée (MAPA)', "Appel d'offres", 'UGAP ou centrale d\'achat'] },
    { id: 'ach_marche', l: 'Un marché est-il en cours sur un de nos métiers ?', ty: 'oui', o: OUI },
    { id: 'ach_fin', l: 'Fin du marché en cours', ty: 'date', show: a => a.ach_marche === 'Oui', si: 'Si marché en cours' },
    { id: 'ach_budget', l: 'Date du vote du budget', ty: 'date', aide: 'Le budget est voté au plus tard le 15 avril : il faut être passé avant les arbitrages.' },
    { id: 'ach_projets', l: 'Projets à venir (école, déménagement, fusion…)', ty: 'long' },
    { id: 'ach_equipe', l: 'Nouvelle équipe municipale depuis 2026 ?', ty: 'oui', o: OUI }
  ] },
  { id: 'suite', titre: 'Notes et suite', qs: [
    { id: 'notes', l: 'Notes', ty: 'long', t: true },
    { id: 'rdv', l: 'RDV le', ty: 'date', t: true },
    { id: 'rdv_contact', l: 'Contact et service', ty: 'txt', t: true },
    { id: 'rdv_coord', l: 'Coordonnées directes (téléphone, email)', ty: 'txt', t: true },
    { id: 'action', l: 'Prochaine action', ty: 'ch', o: ['Rappeler', 'Envoyer une documentation', 'Faire un audit', 'Envoyer une proposition', 'Rien pour le moment'] },
    { id: 'relance', l: 'Date de relance', ty: 'date' },
    { id: 'docs', l: 'Documents récupérés', ty: 'multi', o: ['Factures télécom', 'Contrat copieurs', 'Relevé de compteurs', 'Inventaire informatique'] }
  ] }
];

// Pistes détectées automatiquement à partir des réponses.
const moisAvant = d => d ? Math.round((new Date(d + 'T12:00') - new Date()) / 2629800000) : null;
const finImp = a => { if (!a.imp_debut || !a.imp_duree) return null; const d = new Date(a.imp_debut + 'T12:00'); d.setMonth(d.getMonth() + +a.imp_duree); return Math.round((d - new Date()) / 2629800000); };
window.PISTES = [
  { m: 'Copieurs', p: 1, si: a => { const f = finImp(a); return f !== null && f <= 18; }, x: a => `Fin d'engagement copieurs dans ${finImp(a)} mois : préparer une offre` },
  { m: 'Copieurs', p: 1, si: a => a.imp_ok === 'Non', x: () => 'Client mécontent de son prestataire copieurs' },
  { m: 'Copieurs', p: 2, si: a => !!a.imp_vol, x: () => 'Volumes connus : lancer le simulateur d\'économies' },
  { m: 'Copieurs', p: 3, si: a => a.imp_indiv === 'Oui', x: () => 'Imprimantes à cartouches : centraliser sur le copieur' },
  { m: 'Téléphonie', p: 1, si: a => +a.tel_analog > 0, x: a => `Fin du cuivre : ${a.tel_analog} ligne(s) analogique(s) à migrer` + (a.tel_usages && a.tel_usages.includes('Alarme') ? ', dont une alarme' : '') },
  { m: 'Téléphonie', p: 2, si: a => a.tel_std === 'Standard sur site ancien', x: () => 'Standard ancien : proposer le standard dans le cloud' },
  { m: 'Téléphonie', p: 1, si: a => { const f = moisAvant(a.tel_fin); return f !== null && f <= 12; }, x: a => `Engagement opérateur terminé dans ${moisAvant(a.tel_fin)} mois` },
  { m: 'Téléphonie', p: 2, si: a => a.tel_audit === 'Oui', x: () => 'Audit gratuit des factures télécom accepté' },
  { m: 'Internet', p: 1, si: a => ['ADSL', 'VDSL', 'SDSL'].includes(a.net_lien) && a.net_fibre === 'Oui', x: () => 'Fibre disponible : proposer le passage à la fibre' },
  { m: 'Internet', p: 3, si: a => a.net_secours === 'Non' && +a.sites > 1, x: () => 'Plusieurs sites sans lien de secours' },
  { m: 'Informatique', p: 1, si: a => a.it_save && a.it_save !== 'Externalisée et testée', x: () => 'Sauvegarde absente ou jamais testée : priorité cybersécurité' },
  { m: 'Informatique', p: 1, si: a => a.it_w10 === 'Oui', x: () => 'Postes sous Windows 10 : renouvellement ou migration' },
  { m: 'Informatique', p: 2, si: a => a.it_mail && a.it_mail !== 'Nom de domaine propre', x: () => 'Messagerie pro avec nom de domaine' },
  { m: 'Achat public', p: 1, si: a => a.ach_marche === 'Oui' && moisAvant(a.ach_fin) !== null && moisAvant(a.ach_fin) <= 18, x: a => `Marché en cours terminé dans ${moisAvant(a.ach_fin)} mois : se faire connaître pour le sourcing` },
  { m: 'Achat public', p: 2, si: a => { const f = moisAvant(a.ach_budget); return f !== null && f >= 0 && f <= 5; }, x: () => 'Vote du budget proche : chiffrer avant les arbitrages' },
  { m: 'Achat public', p: 2, si: a => a.ach_equipe === 'Oui', x: () => 'Nouvelle équipe municipale : présenter l\'offre globale' }
];
}
