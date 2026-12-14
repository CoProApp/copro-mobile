// Démonstration des marchés publics : pièces de DCE d'exemple (PDF refaits à la demande), analyses et rédaction
// toutes faites, pour montrer l'écran sans serveur ni IA. Tout est fictif (acheteurs de demo.js).
// Ajoute aux lignes de démonstration (Demo.lignes) les pièces des appels d'offres DEMO-1 et DEMO-2 et l'analyse de DEMO-1.
// window.MarchesDemo : { fichiers(n), analyse(n), rediger(analyse, exigences, marche) } ; Dce.exemple(piece) -> octets du PDF.
{
const P = (nom, type, titre, texte) => ({ nom, type, titre, texte });
const FICHIERS = {
  1: [
    P('RC - Règlement de consultation.pdf', 'rc', 'Règlement de la consultation', [
      "Pouvoir adjudicateur : Commune de Bois-le-Comte (exemple fictif de démonstration).",
      "Objet : location et maintenance de copieurs multifonctions pour les services municipaux, les écoles et la médiathèque. Appel d'offres ouvert.",
      '# Allotissement',
      'Lot 1 : mairie et services administratifs, 6 copieurs A3 couleur. Lot 2 : écoles, 5 copieurs A3 noir et blanc. Lot 3 : médiathèque et centre social, 2 copieurs A3 couleur. Lot 4 : logiciel de gestion des impressions et impression sécurisée.',
      '# Durée',
      'Accord-cadre de 48 mois à compter de la notification, sans reconduction.',
      '# Visite des sites',
      "La visite des sites est obligatoire. Elle est organisée sur rendez-vous auprès des services techniques, au plus tard 10 jours avant la date limite. Une attestation de visite est remise au candidat.",
      '# Critères de jugement des offres',
      "Valeur technique : 50 %, appréciée au vu du mémoire technique (qualité et adéquation du matériel 20 %, organisation de la maintenance et délais d'intervention 20 %, démarche environnementale 10 %). Prix : 40 %. Délai d'installation : 10 %.",
      '# Contenu des offres',
      "DUME ou formulaires DC1 et DC2, attestation d'assurance, acte d'engagement par lot, bordereau des prix unitaires, mémoire technique, attestation de visite.",
      '# Remise des offres',
      "Les offres sont déposées sur le profil d'acheteur avant la date et l'heure limites de l'avis. Les questions sont posées sur la même plateforme au plus tard 8 jours avant la date limite."
    ]),
    P('CCTP - Copieurs multifonctions.pdf', 'cctp', 'Cahier des clauses techniques particulières', [
      '# Article 1 : matériel',
      "Les copieurs sont neufs et commercialisés depuis moins de 12 mois. Vitesse minimale : 30 pages par minute pour les lots 1 et 3, 25 pour le lot 2. Recto verso automatique, chargeur de documents, numérisation couleur vers e-mail et vers les dossiers du réseau.",
      '# Article 2 : installation',
      "Livraison, installation, raccordement au réseau et paramétrage par le titulaire dans un délai de 4 semaines au plus après la commande. Reprise et évacuation des matériels en place à la charge du titulaire.",
      '# Article 3 : maintenance',
      "Maintenance préventive et curative, pièces, main-d'œuvre et déplacements compris. Délai d'intervention sur site : 8 heures ouvrées après l'appel. Matériel de remplacement si la panne dure plus de 48 heures.",
      '# Article 4 : consommables',
      "Fourniture de tous les consommables hors papier, livrés automatiquement. Collecte et recyclage des consommables usagés.",
      '# Article 5 : relevés et suivi',
      "Relevé automatique des compteurs, rapport trimestriel des volumes par appareil, revue annuelle du parc avec la collectivité.",
      '# Article 6 : formation',
      "Formation des utilisateurs à l'installation et remise d'un guide d'utilisation simplifié.",
      '# Article 7 : environnement et sécurité',
      "Matériels économes en énergie, mise en veille paramétrée. Effacement sécurisé des disques en fin de contrat, avec certificat.",
      '# Article 8 : lot 4, gestion des impressions',
      "Logiciel de comptabilisation des impressions par service, impression sécurisée par badge, quotas par utilisateur."
    ]),
    P('CCAP.pdf', 'ccap', 'Cahier des clauses administratives particulières', [
      "Prix : loyer trimestriel par appareil et prix à la page, révisables chaque année selon l'indice indiqué à l'article 6.",
      "Pénalités : 150 € par jour ouvré de retard d'installation ; 50 € par heure de retard d'intervention au-delà du délai contractuel.",
      'Paiement : virement à 30 jours, factures déposées sur Chorus Pro.',
      'Assurances : responsabilité civile professionnelle ; attestation à fournir avant la notification.',
      'Résiliation : conditions du CCAG Fournitures courantes et services.'
    ]),
    P('AE - Acte d\'engagement.pdf', 'ae', "Acte d'engagement", [
      "Le candidat s'engage, sur la base de son offre, à exécuter les prestations du lot pour lequel il soumissionne, aux prix indiqués au bordereau.",
      'Identification du candidat : à compléter. Lot : à compléter. Date et signature.'
    ]),
    P('BPU - Lots 1 à 4.pdf', 'bpu', 'Bordereau des prix unitaires', [
      'Lot 1 : loyer trimestriel par copieur A3 couleur ; prix à la page noir et blanc ; prix à la page couleur.',
      'Lot 2 : loyer trimestriel par copieur A3 noir et blanc ; prix à la page noir et blanc.',
      'Lot 3 : comme le lot 1.',
      'Lot 4 : licence du logiciel, installation, maintenance annuelle, lecteurs de badges.',
      'Prix en euros hors taxes.'
    ])
  ],
  2: [
    P('RC Pierrefeuille télécoms.pdf', 'rc', 'Règlement de consultation', [
      "Procédure adaptée. Objet : services de télécommunications fixes, mobiles et accès internet de la Mairie de Pierrefeuille (exemple fictif de démonstration).",
      "Lot 1 : téléphonie fixe, standard et 25 postes. Lot 2 : 18 lignes mobiles avec terminaux. Lot 3 : accès internet de la mairie et de l'école, avec secours.",
      'Durée : 36 mois.',
      "Critères : valeur technique 60 % (qualité de service et engagements 30 %, accompagnement de la bascule 20 %, assistance 10 %), prix 40 %.",
      'Pièces : DUME, mémoire technique, bordereau des prix, engagement de conservation des numéros.'
    ]),
    P('CCTP Pierrefeuille télécoms.pdf', 'cctp', 'Cahier des clauses techniques particulières', [
      "Lot 1 : téléphonie hébergée ou sur site ; accueil avec horaires et files d'attente ; messagerie vocale vers e-mail. Conservation des numéros (portabilité). Postes IP et 4 combinés DECT.",
      'Lot 2 : forfaits voix illimitée et 20 Go de données, gestion de flotte, terminaux renouvelés à 24 mois.',
      'Lot 3 : fibre, débit de 300 Mbit/s au moins, secours 4G automatique, rétablissement garanti en 4 heures.',
      "Bascule sans interruption de service, planifiée avec la collectivité, en dehors des heures d'ouverture.",
      'Assistance téléphonique du lundi au vendredi de 8 h à 18 h, interlocuteur dédié. Rapport mensuel de disponibilité des liens.'
    ])
  ],
  3: [
    P('Reglement_consultation_SIVOM.pdf', 'rc', 'Règlement de consultation', [
      "Procédure adaptée. Objet : maintenance du parc informatique et sauvegarde externalisée du SIVOM du Haut-Ruisseau (exemple fictif de démonstration).",
      'Marché unique, sans lot. Durée : 12 mois, reconductible 3 fois.',
      'Critères : valeur technique 55 %, prix 45 %.',
      'Pièces : DUME, mémoire technique, bordereau des prix, références de moins de 3 ans.'
    ]),
    P('CCTP_maintenance_informatique.pdf', 'cctp', 'Cahier des clauses techniques particulières', [
      'Parc : 22 postes de travail, 1 serveur de fichiers, 3 imprimantes réseau, sur 2 sites.',
      'Maintenance : assistance à distance sans limite, intervention sur site sous 4 heures ouvrées pour une panne bloquante.',
      'Sauvegarde : quotidienne, copie externalisée chiffrée hébergée en France, conservation 30 jours, test de restauration chaque trimestre.',
      'Sécurité : antivirus géré, mises à jour des postes, inventaire tenu à jour.',
      'Suivi : comité trimestriel et rapport des interventions.'
    ])
  ]
};

const ex = (id, theme, exigence, source, niveau = 'obligatoire', lot = '') => ({ id, theme, exigence, source, niveau, lot });
const ANALYSES = {
  1: {
    resume: "Accord-cadre de 48 mois pour louer et entretenir 13 copieurs (mairie, écoles, médiathèque) et un logiciel de gestion des impressions, en 4 lots. Visite obligatoire ; la valeur technique pèse 50 %, surtout la maintenance et le matériel.",
    objet: 'Location et maintenance de copieurs multifonctions (4 lots)', acheteur: 'Commune de Bois-le-Comte', procedure: "Appel d'offres ouvert",
    duree: '48 mois, sans reconduction', montant_estime: '120 000 € HT sur 4 ans', date_limite: '', heure_limite: '12:00',
    dates: [{ libelle: 'Visite des sites, au plus tard', date: '', heure: '', source: 'RC, visite des sites' }, { libelle: 'Dernières questions sur la plateforme', date: '', heure: '', source: 'RC, remise des offres' }],
    lots: [
      { numero: '1', intitule: 'Mairie et services administratifs', metier: 'copieurs', description: 'Copieurs A3 couleur, 30 pages par minute', quantites: '6 copieurs' },
      { numero: '2', intitule: 'Écoles', metier: 'copieurs', description: 'Copieurs A3 noir et blanc, 25 pages par minute', quantites: '5 copieurs' },
      { numero: '3', intitule: 'Médiathèque et centre social', metier: 'copieurs', description: 'Copieurs A3 couleur', quantites: '2 copieurs' },
      { numero: '4', intitule: 'Gestion des impressions', metier: 'informatique', description: 'Logiciel, impression sécurisée par badge, quotas', quantites: '13 appareils' }
    ],
    criteres: [
      { libelle: 'Valeur technique', poids: 50, sous_criteres: ['Qualité et adéquation du matériel (20 %)', "Organisation de la maintenance et délais d'intervention (20 %)", 'Démarche environnementale (10 %)'] },
      { libelle: 'Prix', poids: 40, sous_criteres: [] },
      { libelle: "Délai d'installation", poids: 10, sous_criteres: [] }
    ],
    pieces_a_fournir: [
      { piece: 'DUME ou formulaires DC1 et DC2', detail: '', obligatoire: 'oui' }, { piece: "Attestation d'assurance", detail: 'Responsabilité civile professionnelle', obligatoire: 'oui' },
      { piece: "Acte d'engagement", detail: 'Un par lot', obligatoire: 'oui' }, { piece: 'Bordereau des prix unitaires', detail: '', obligatoire: 'oui' },
      { piece: 'Mémoire technique', detail: 'Base de la note technique', obligatoire: 'oui' }, { piece: 'Attestation de visite', detail: 'Remise lors de la visite', obligatoire: 'oui' }
    ],
    exigences: [
      ex('E1', 'Matériel', 'Copieurs neufs, commercialisés depuis moins de 12 mois', 'CCTP art. 1'),
      ex('E2', 'Matériel', 'Vitesse de 30 pages par minute au moins (lots 1 et 3), 25 pour le lot 2', 'CCTP art. 1'),
      ex('E3', 'Matériel', 'Recto verso, chargeur de documents, numérisation couleur vers e-mail et dossiers réseau', 'CCTP art. 1'),
      ex('E4', 'Installation', 'Installation et paramétrage dans les 4 semaines suivant la commande', 'CCTP art. 2'),
      ex('E5', 'Installation', 'Reprise et évacuation des matériels en place', 'CCTP art. 2'),
      ex('E6', 'Maintenance', "Intervention sur site sous 8 heures ouvrées après l'appel", 'CCTP art. 3'),
      ex('E7', 'Maintenance', 'Matériel de remplacement si la panne dure plus de 48 heures', 'CCTP art. 3'),
      ex('E8', 'Consommables', 'Consommables hors papier livrés automatiquement, collecte et recyclage des usagés', 'CCTP art. 4'),
      ex('E9', 'Suivi', 'Relevé automatique des compteurs, rapport trimestriel, revue annuelle du parc', 'CCTP art. 5'),
      ex('E10', 'Formation', "Formation des utilisateurs et guide d'utilisation simplifié", 'CCTP art. 6'),
      ex('E11', 'Environnement et sécurité', 'Matériels économes en énergie ; effacement sécurisé des disques en fin de contrat avec certificat', 'CCTP art. 7'),
      ex('E12', 'Gestion des impressions', 'Comptabilisation par service, impression sécurisée par badge, quotas par utilisateur', 'CCTP art. 8', 'obligatoire', '4')
    ],
    visite: { obligatoire: 'oui', detail: 'Sur rendez-vous auprès des services techniques, au plus tard 10 jours avant la date limite' },
    variantes: 'Non autorisées', sites: '5 sites : mairie, 3 écoles, médiathèque',
    points_attention: ["Visite obligatoire : sans attestation, l'offre est irrégulière.", "Pénalités : 50 € par heure de retard d'intervention, 150 € par jour de retard d'installation.", 'Reprise des matériels en place à chiffrer.'],
    questions_acheteur: ["Quels volumes d'impression par site sur les 12 derniers mois ?", 'Les copieurs en place sont-ils en location ? Jusqu\'à quand ?', 'Le lot 4 doit-il couvrir aussi les imprimantes de bureau ?'],
    confiance: 'haute'
  },
  2: {
    resume: "Marché de 36 mois en 3 lots : téléphonie fixe de la mairie (25 postes), 18 lignes mobiles et l'accès internet de deux sites avec secours. La bascule sans coupure et les engagements de service pèsent 50 % de la note.",
    objet: 'Services de télécommunications fixes, mobiles et accès internet', acheteur: 'Mairie de Pierrefeuille', procedure: 'Procédure adaptée (MAPA)',
    duree: '36 mois', montant_estime: '38 000 € HT sur 3 ans', date_limite: '', heure_limite: '12:00', dates: [],
    lots: [
      { numero: '1', intitule: 'Téléphonie fixe', metier: 'telephonie', description: 'Standard, accueil, messagerie vocale', quantites: '25 postes, 4 DECT' },
      { numero: '2', intitule: 'Téléphonie mobile', metier: 'telephonie', description: 'Voix illimitée, 20 Go, gestion de flotte', quantites: '18 lignes' },
      { numero: '3', intitule: 'Accès internet', metier: 'internet', description: 'Fibre 300 Mbit/s, secours 4G', quantites: '2 sites' }
    ],
    criteres: [{ libelle: 'Valeur technique', poids: 60, sous_criteres: ['Qualité de service et engagements (30 %)', 'Accompagnement de la bascule (20 %)', 'Assistance (10 %)'] }, { libelle: 'Prix', poids: 40, sous_criteres: [] }],
    pieces_a_fournir: [{ piece: 'DUME', detail: '', obligatoire: 'oui' }, { piece: 'Mémoire technique', detail: '', obligatoire: 'oui' }, { piece: 'Bordereau des prix', detail: '', obligatoire: 'oui' }, { piece: 'Engagement de conservation des numéros', detail: '', obligatoire: 'oui' }],
    exigences: [
      ex('E1', 'Téléphonie fixe', "Accueil avec horaires et files d'attente, messagerie vocale vers e-mail", 'CCTP lot 1', 'obligatoire', '1'),
      ex('E2', 'Téléphonie fixe', 'Conservation des numéros existants (portabilité)', 'CCTP lot 1', 'obligatoire', '1'),
      ex('E3', 'Téléphonie fixe', 'Postes IP et 4 combinés DECT', 'CCTP lot 1', 'obligatoire', '1'),
      ex('E4', 'Mobile', 'Voix illimitée et 20 Go de données, gestion de flotte', 'CCTP lot 2', 'obligatoire', '2'),
      ex('E5', 'Mobile', 'Terminaux renouvelés à 24 mois', 'CCTP lot 2', 'souhaitee', '2'),
      ex('E6', 'Internet', 'Fibre de 300 Mbit/s au moins et secours 4G automatique', 'CCTP lot 3', 'obligatoire', '3'),
      ex('E7', 'Internet', 'Rétablissement garanti en 4 heures', 'CCTP lot 3', 'obligatoire', '3'),
      ex('E8', 'Bascule', "Bascule sans interruption, planifiée en dehors des heures d'ouverture", 'CCTP'),
      ex('E9', 'Assistance', 'Assistance du lundi au vendredi de 8 h à 18 h, interlocuteur dédié, rapport mensuel de disponibilité', 'CCTP')
    ],
    visite: { obligatoire: 'non', detail: '' }, variantes: '', sites: '2 sites : mairie et école',
    points_attention: ['Délai court : la réponse est à rendre sous deux semaines.', 'La conservation des numéros doit être garantie par écrit.'],
    questions_acheteur: ["Quel est l'opérateur actuel et la date de fin des contrats ?", "L'école a-t-elle déjà la fibre ?"], confiance: 'moyenne'
  },
  3: {
    resume: "Marché d'un an reconductible trois fois pour maintenir 22 postes, un serveur et 3 imprimantes sur 2 sites, avec une sauvegarde externalisée hébergée en France. La valeur technique pèse 55 %.",
    objet: 'Maintenance du parc informatique et sauvegarde externalisée', acheteur: 'SIVOM du Haut-Ruisseau', procedure: 'Procédure adaptée (MAPA)',
    duree: '12 mois, reconductible 3 fois', montant_estime: '15 000 € HT par an', date_limite: '', heure_limite: '12:00', dates: [], lots: [],
    criteres: [{ libelle: 'Valeur technique', poids: 55, sous_criteres: [] }, { libelle: 'Prix', poids: 45, sous_criteres: [] }],
    pieces_a_fournir: [{ piece: 'DUME', detail: '', obligatoire: 'oui' }, { piece: 'Mémoire technique', detail: '', obligatoire: 'oui' }, { piece: 'Bordereau des prix', detail: '', obligatoire: 'oui' }, { piece: 'Références de moins de 3 ans', detail: '', obligatoire: 'oui' }],
    exigences: [
      ex('E1', 'Maintenance', 'Assistance à distance sans limite', 'CCTP'),
      ex('E2', 'Maintenance', 'Intervention sur site sous 4 heures ouvrées pour une panne bloquante', 'CCTP'),
      ex('E3', 'Sauvegarde', 'Sauvegarde quotidienne, copie externalisée chiffrée hébergée en France, 30 jours', 'CCTP'),
      ex('E4', 'Sauvegarde', 'Test de restauration chaque trimestre', 'CCTP'),
      ex('E5', 'Sécurité', 'Antivirus géré et mises à jour des postes', 'CCTP'),
      ex('E6', 'Suivi', 'Inventaire tenu à jour, comité trimestriel et rapport des interventions', 'CCTP')
    ],
    visite: { obligatoire: 'non', detail: '' }, variantes: '', sites: '2 sites',
    points_attention: ['Références de moins de 3 ans exigées : choisis-les dans la réponse.'], questions_acheteur: ['Quel est le volume de données à sauvegarder ?'], confiance: 'moyenne'
  }
};

// Rédaction d'exemple : une réponse type selon le thème, avec ce qui reste à préciser entre crochets.
const MODELES = [
  [/intervention|panne|maintenance|remplacement/i, "Intervention sur site dans le délai demandé, après un diagnostic à distance dès la prise en charge de l'appel. Un technicien attitré suit le parc ; un appareil de prêt est installé si la réparation se prolonge. [à compléter : délai contractuel et nom du centre technique]"],
  [/consommable/i, "Les consommables sont livrés automatiquement à partir des alertes de niveau envoyées par les appareils, sans commande des services. Les consommables usagés sont collectés et recyclés par une filière agréée."],
  [/formation/i, "Formation sur site à l'installation (copie, numérisation, impression sécurisée), guide d'une page affiché près de chaque appareil et séance de rappel à la demande."],
  [/environnement|énergie|effacement|sécurité/i, "Appareils économes en énergie, mise en veille paramétrée, recto verso par défaut. En fin de contrat, les disques sont effacés et un certificat d'effacement est remis. [à compléter : labels environnementaux des modèles proposés]"],
  [/installation|reprise|livraison|bascule/i, "Livraison, installation et paramétrage par nos techniciens, en dehors des heures d'ouverture si besoin ; procès-verbal de mise en service signé site par site. Les matériels en place sont repris et évacués. [à compléter : délai d'installation proposé]"],
  [/portabilit|numéro/i, "Les numéros existants sont conservés par portabilité ; la bascule est planifiée avec la collectivité, en dehors des heures d'accueil, avec un retour arrière prévu."],
  [/fibre|secours|rétablissement|internet/i, "Accès fibre au débit demandé, secours 4G qui prend le relais automatiquement en cas de coupure, supervision du lien et ouverture d'incident par nos soins. [à compléter : garantie de temps de rétablissement]"],
  [/sauvegarde|restauration/i, "Sauvegarde quotidienne sur site et copie externalisée chiffrée, hébergée en France ; test de restauration chaque trimestre avec compte rendu."],
  [/relevé|rapport|suivi|inventaire|comité/i, "Relevés automatiques et rapport périodique des volumes et des interventions, revue annuelle avec la collectivité pour ajuster le parc à l'usage."],
  [/vitesse|neuf|recto|numérisation|postes|dect|matériel/i, "Le matériel proposé est neuf et répond à la caractéristique demandée. [à compléter : modèle proposé et extrait de sa fiche technique]"],
  [/accueil|messagerie|standard/i, "Accueil paramétré selon les horaires de la mairie, files d'attente et messages d'attente personnalisés, messagerie vocale reçue par e-mail."],
  [/forfait|flotte|terminaux|mobile/i, "Forfaits adaptés à chaque usage, gestion de flotte en ligne pour la collectivité, renouvellement des terminaux au rythme demandé. [à compléter : modèles de terminaux proposés]"],
  [/assistance|interlocuteur/i, "Assistance joignable aux heures demandées, interlocuteur dédié connu de la collectivité, compte rendu mensuel."]
];
function rediger(analyse, exigences) {
  const reponses = exigences.map(e => ({ id: e.id, reponse: (MODELES.find(([r]) => r.test(`${e.theme} ${e.exigence}`)) || [null, 'Notre offre répond à cette exigence. [à compléter : précisions propres à notre solution]'])[1] }));
  return {
    reponses,
    comprehension: `${(analyse && analyse.resume) || ''} Notre réponse reprend chaque exigence du cahier des charges, point par point, et précise nos engagements de service.`.trim(),
    methodologie: "Un chef de projet unique suit le dossier de la commande à la réception. Après une réunion de lancement, nous relevons les besoins site par site, préparons et paramétrons les équipements, installons en dehors des heures d'ouverture si besoin, formons les utilisateurs puis faisons le point un mois après la mise en service.",
    planning: [{ etape: 'Réunion de lancement', semaines: 1 }, { etape: 'Relevé des besoins sur site', semaines: 1 }, { etape: 'Préparation et paramétrage', semaines: 1 }, { etape: 'Installation et mise en service', semaines: 1 }, { etape: 'Formation des utilisateurs', semaines: 1 }, { etape: 'Point à un mois', semaines: 2 }]
  };
}

const numero = id => { const m = window.Store && window.Store.ligne('marches', id); const r = m && /^DEMO-(\d)$/.exec(m.reference || ''); return r ? +r[1] : null; };
const pdf = f => window.Dce.pdfSimple(f.titre, f.texte);
// Pièce d'exemple refaite à partir de son nom (la démonstration ne garde pas les octets).
const exemple = piece => { const n = numero(piece.marche_id), f = n && (FICHIERS[n] || []).find(x => x.nom === piece.nom_fichier); return f ? pdf(f) : null; };
const fichiers = n => (FICHIERS[n] || []).map(f => { const o = pdf(f); return { nom: f.nom, ext: 'pdf', mime: 'application/pdf', octets: o }; });
// Avec la date limite de l'appel d'offres (les dates de la démonstration bougent avec le jour).
const analyse = (n, ligne) => { const a = ANALYSES[n]; if (!a) return null; const c = JSON.parse(JSON.stringify(a)), d = ligne && ligne.date_limite ? new Date(ligne.date_limite) : null;
  if (d && !isNaN(d)) {
    c.date_limite = d.toISOString().slice(0, 10);
    const avant = j => { const x = new Date(d); x.setDate(x.getDate() - j); return x.toISOString().slice(0, 10); };
    if (c.dates[0]) c.dates[0].date = avant(10);
    if (c.dates[1]) c.dates[1].date = avant(8);
  }
  c.dates = c.dates.filter(x => x.date);
  c.pieces = (FICHIERS[n] || []).map(f => f.nom); c.le = new Date().toISOString();
  return c; };

window.MarchesDemo = { fichiers, analyse, rediger, numero };
if (window.Dce) window.Dce.exemple = exemple;

// Lignes de démonstration : pièces de DEMO-1 et DEMO-2, analyse de DEMO-1. La version change pour reprendre les lignes.
const Demo = window.Demo;
if (Demo && !Demo.avecMarches) {
  const lignes0 = Demo.lignes;
  Demo.VERSION = `${Demo.VERSION}+ao1`;
  Demo.avecMarches = true;
  Demo.lignes = () => {
    const t = lignes0(), maint = new Date().toISOString(), auteur = Demo.id('sl') || null;
    t.marches_pieces = []; t.marches_reponses = [];
    (t.marches || []).forEach(m => {
      const n = (/^DEMO-(\d)$/.exec(m.reference || '') || [])[1];
      if (!n) return;
      if (n === '1') m.details = { ...(m.details || {}), analyse: analyse(1, m) };
      if (n === '3') return;
      FICHIERS[n].forEach((f, i) => {
        const taille = pdf(f).length;
        t.marches_pieces.push({ id: `de300000-0000-4000-8000-${String(80).padStart(6, '0')}${String(+n * 100 + i + 1).padStart(6, '0')}`, marche_id: m.id, type: f.type,
          nom_fichier: f.nom, chemin_storage: `marches/${m.id}/demo-${n}-${i + 1}.pdf`, type_mime: 'application/pdf', taille_octets: taille, source: 'plateforme',
          created_by: auteur, created_at: maint, updated_at: maint, deleted_at: null });
      });
    });
    return t;
  };
}
}
