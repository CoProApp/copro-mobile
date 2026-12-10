// Écran Import Excel. Le fichier est lu sur ce poste (Xlsx.lire) : rien ne part avant l'import.
// 1. Colonnes : un champ deviné pour chaque colonne (en-tête, sinon contenu), modèle mémorisé sur le poste.
// 2. Nettoyage : règles calculées sur les vraies lignes (doublons, déjà dans Co'Pro, groupes, fermés, hors cible…),
//    un choix par règle. Vérification en ligne des SIRET dans le répertoire SIRENE (fermés, inconnus), à la demande.
// 3. Import : comptes, puis contacts et contrats rattachés, par Store.enregistrer, par paquets, avec un bilan.
//    Le dernier import peut être annulé (suppression douce des lignes créées, listées dans Store.local).
//    Ensuite, géolocalisation des adresses (API Adresse, 40 requêtes par seconde au plus), reprise possible.
// En démonstration, sans fichier choisi, l'exemple de la maquette reste affiché.
{
const C = window.Copro, S = C.S, esc = C.esc, O = window.Outils;
const St = () => window.Store;
const nf = n => Math.round(n).toLocaleString('fr-FR');
const enLigne = () => !S.offline && navigator.onLine !== false && C.etat().enLigne !== false;
const norm = O.norm;
const cleNom = s => (C.terrain && C.terrain.normNom ? C.terrain.normNom(s) : norm(s).replace(/ /g, ''));
const pret = () => !!(St() && St().pret);
const DERNIER = 'import_dernier', GEO = 'import_geo', MODELE = 'import_modele', PAQUET = 25, TRANCHE = 100, MAX_LIGNES = 20000;
const CP = /^[0-9][0-9AB][0-9]{3}$/, NAF = /^(\d{2})\.?(\d{2})([A-Z])$/, EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// ---------- Champs et colonnes ----------
// Clé interne, libellé affiché (ceux de la maquette sont gardés : l'exemple de démonstration s'en sert).
const CHAMPS = [
  ['nom', 'Nom du compte'], ['statut', 'Statut du compte'], ['type', 'Type de structure'], ['siret', 'SIRET'], ['siren', 'SIREN'],
  ['adresse', 'Adresse'], ['code_postal', 'Code postal'], ['ville', 'Ville'], ['telephone', 'Téléphone du standard'], ['site_web', 'Site web'],
  ['pole', 'Pôle'], ['numero_client', 'N° client'], ['secteur', 'Secteur'], ['effectif', 'Effectif'], ['chiffre_affaires', "Chiffre d'affaires"],
  ['population', "Nombre d'habitants"], ['groupe', 'Groupe ou enseigne'],
  ['contact', 'Contact (civilité, prénom, nom)'], ['civilite', 'Civilité du contact'], ['prenom', 'Prénom du contact'], ['nom_contact', 'Nom du contact'],
  ['fonction', 'Fonction du contact'], ['mobile', 'Mobile du contact'], ['email', 'Email du contact'],
  ['metier', 'Métier des contrats'], ['detail', 'Matériel ou détail du contrat'], ['prestataire', 'Loueur ou prestataire'], ['loyer', 'Loyer'],
  ['debut', 'Date de début des contrats'], ['fin', 'Date de fin des contrats'], ['nb_contrats', 'Nombre de contrats'], ['notes', 'Notes'], ['ignore', 'Ne pas importer']
];
const LIB = Object.fromEntries(CHAMPS), CLE_DE = Object.fromEntries(CHAMPS.map(([k, l]) => [l, k]));
// En-tête (sans accents ni ponctuation) -> champ ; la première règle qui convient l'emporte, l'ordre compte.
const COLONNES = [
  [/\b(ne pas importer|a ignorer|insee|code commune|fax)\b/, 'ignore'],
  [/\b(fin|echeance|echeances|expiration|terme|renouvellement)\b/, 'fin'],
  [/\b(debut|signature|mise en service|installation|livraison)\b/, 'debut'],
  [/\b(loyer|loyers|mensualite|mensualites|redevance|montant|prix|cout)\b/, 'loyer'],
  [/\b(loueur|bailleur|leaseur|financeur|financement|prestataire|fournisseur|operateur|concurrent|concurrence)\b/, 'prestataire'],
  [/\b(materiel|materiels|equipement|equipements|modele|marque|machine|machines|copieur|copieurs|imprimante|imprimantes|parc)\b/, 'detail'],
  [/\b(nb|nbre|nombre) (de )?contrats?\b|\bcontrats? actifs?\b/, 'nb_contrats'],
  [/\b(metier|metiers|types? de contrats?|nature du contrat|gamme)\b|^contrats?$/, 'metier'],
  [/\bsiret\b/, 'siret'], [/\bsiren\b/, 'siren'],
  [/\b(naf|ape|code activite|type|types|categorie|forme juridique|nature juridique)\b/, 'type'],
  [/\b(code postal|cp|c p|postal|zip)\b/, 'code_postal'],
  [/\b(e mail|email|mail|courriel|adresse electronique|messagerie)\b/, 'email'],
  [/\b(ville|commune|localite|bureau distributeur)\b/, 'ville'],
  [/\b(adresse|adr|rue|voie|lieu dit)\b/, 'adresse'],
  [/\b(mobile|portable|gsm)\b/, 'mobile'],
  [/\b(tel|telephone|standard|phone|fixe)\b/, 'telephone'],
  [/\b(site|web|url|www)\b/, 'site_web'],
  [/\bcivilite\b/, 'civilite'],
  [/\bprenom\b.*\bnom\b|\bnom\b.*\bprenom\b/, 'contact'], [/\bprenom\b/, 'prenom'],
  [/\bnom\b.*\b(contact|interlocuteur|correspondant|decideur|signataire)\b|\b(contact|interlocuteur|correspondant|decideur|signataire)\b.*\bnom\b/, 'nom_contact'],
  [/\b(fonction|poste|qualite)\b/, 'fonction'],
  [/\b(contact|contacts|interlocuteur|correspondant|decideur|signataire)\b/, 'contact'],
  [/\b(statut|etat|qualification)\b/, 'statut'],
  [/\b(pole|poles)\b/, 'pole'],
  [/\b(n|no|num|numero|code|ref|reference|id)\b.{0,12}\bclient\b|\bclient\b.{0,12}\b(n|no|num|numero|code|ref|reference|id)\b/, 'numero_client'],
  [/\b(secteur|secteurs|zone|territoire)\b/, 'secteur'],
  [/\b(effectif|effectifs|salaries|employes|tranche)\b/, 'effectif'],
  [/\b(ca|chiffre d affaires|chiffre affaires)\b/, 'chiffre_affaires'],
  [/\b(population|habitants)\b/, 'population'],
  [/\b(groupe|enseigne|reseau|franchise|maison mere)\b/, 'groupe'],
  [/\b(notes?|commentaires?|remarques?|observations?|memo)\b/, 'notes'],
  [/\b(raison sociale|societe|entreprise|etablissement|structure|organisme|collectivite|client|clients|compte|denomination|nom|libelle|mairie)\b/, 'nom']
];
const texte = v => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
// En-tête muet : le contenu de la colonne décide (SIRET, e-mail, téléphone, code postal).
const flair = vals => {
  const v = vals.map(texte).filter(Boolean).slice(0, 60); if (v.length < 3) return null;
  const part = re => v.filter(x => re.test(x)).length / v.length;
  if (part(/^\d{3} ?\d{3} ?\d{3} ?\d{5}$/) > 0.6) return 'siret';
  if (part(EMAIL) > 0.6) return 'email';
  if (part(/^(0[67]|\+33 ?[67])[\d .]{8,}$/) > 0.6) return 'mobile';
  if (part(/^(0|\+33 ?)[1-9][\d .-]{7,}$/) > 0.6) return 'telephone';
  if (part(/^\d{5}$/) > 0.8) return 'code_postal';
  return null;
};
const devine = (h, vals = []) => {
  const m = pret() ? St().local.lire(MODELE) : null, k = norm(h);
  if (m && k && m[k] && LIB[m[k]]) return m[k];
  const r = k ? COLONNES.find(([re]) => re.test(k)) : null;
  return r ? r[1] : flair(vals) || 'ignore';
};

// ---------- Valeurs du fichier ----------
const court = (s, n) => texte(s).slice(0, n) || null;
const chiffres = s => texte(s).replace(/[\s.\-]/g, '');
const luhn = s => { let t = 0; for (let i = 0; i < s.length; i++) { let d = +s[s.length - 1 - i]; if (i % 2) { d *= 2; if (d > 9) d -= 9; } t += d; } return t % 10 === 0; };
// Les établissements de La Poste (SIREN 356000000) suivent une autre règle : somme des chiffres multiple de 5.
const siretOk = s => /^\d{14}$/.test(s) && (luhn(s) || (s.startsWith('356000000') && [...s].reduce((a, d) => a + +d, 0) % 5 === 0));
const cp = s => { let t = texte(s).toUpperCase().replace(/\s/g, ''); if (/^\d{4}$/.test(t)) t = '0' + t; return CP.test(t) ? t : null; };
// Numéros français au format 03 29 00 00 00 (zéro perdu par Excel, +33 et 0033 compris) ; le reste est gardé tel quel.
const tel = s => { const t = texte(s); let d = t.replace(/[^\d+]/g, '');
  if (d.startsWith('+33')) d = '0' + d.slice(3); else if (d.startsWith('0033')) d = '0' + d.slice(4); else if (/^33\d{9}$/.test(d)) d = '0' + d.slice(2);
  if (/^[1-9]\d{8}$/.test(d)) d = '0' + d;
  return /^0\d{9}$/.test(d) ? d.replace(/(\d{2})(?=\d)/g, '$1 ') : t.slice(0, 40) || null; };
const nombre = s => { if (typeof s === 'number') return isFinite(s) ? s : null;
  let t = texte(s).replace(/[€\s  ]|eur(os)?|ht|ttc/gi, ''); if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '');
  t = t.replace(',', '.'); const n = Number(t); return t && isFinite(n) ? n : null; };
const entier = s => { const n = nombre(s); return n != null && n >= 0 && n < 2e9 ? Math.round(n) : null; };
const montant = (s, max) => { const n = nombre(s); return n != null && n >= 0 && n < max ? Math.round(n * 100) / 100 : null; };
const site = s => { let w = texte(s); if (!w || /\s/.test(w) || !/\./.test(w)) return null; if (!/^https?:\/\//i.test(w)) w = 'https://' + w; return w.slice(0, 300); };
const dateValide = (a, m, j) => { const d = new Date(Date.UTC(a, m - 1, j)); return a >= 1990 && a <= 2100 && d.getUTCMonth() === m - 1 && d.getUTCDate() === j ? d.toISOString().slice(0, 10) : null; };
// Dates : AAAA-MM-JJ (cellule date), JJ/MM/AAAA, JJ/MM/AA, MM/AAAA (dernier jour du mois), numéro de série Excel.
const date = s => { const t = texte(s); let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) return dateValide(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t))) return dateValide(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  if ((m = /^(\d{1,2})[/.-](\d{4})$/.exec(t))) { const a = +m[2], mo = +m[1]; return mo >= 1 && mo <= 12 ? dateValide(a, mo, new Date(Date.UTC(a, mo, 0)).getUTCDate()) : null; }
  if (/^\d{5}(\.\d+)?$/.test(t) && window.Xlsx && window.Xlsx._dateISO) { const n = Math.floor(+t); if (n > 32874 && n < 73051) return String(window.Xlsx._dateISO(n, false)).slice(0, 10); }
  return null; };
const statutDe = s => { const x = norm(s); return /\b(ancien|ex|perdu)\b/.test(x) ? 'prospect' : /\bclients?\b/.test(x) ? 'client' : /\bsuspects?\b/.test(x) ? 'suspect' : 'prospect'; };
const typeNom = n => (/^(mairie|commune|ville|hotel de ville)\b/.test(n) ? 'mairie'
  : /\b(communaute de communes|communaute d agglomeration|communaute urbaine|metropole|intercommunal\w*|epci)\b|^(cc|ca|cu)\b/.test(n) ? 'intercommunalite'
  : /\b(syndicat|sivu|sivom|smictom|sictom|siaep)\b/.test(n) ? 'syndicat'
  : /\b(ehpad|maison de retraite|residence autonomie|usld)\b/.test(n) ? 'ehpad'
  : /\b(ccas|cias|centre (communal|intercommunal) d action sociale)\b/.test(n) ? 'action_sociale'
  : /\b(association|asso|amicale|comite des fetes|foyer rural)\b/.test(n) ? 'association'
  : /\b(ecole|groupe scolaire|college|lycee|centre hospitalier|hopital|office de tourisme|office public|sdis|conseil departemental|conseil regional|prefecture)\b/.test(n) ? 'etablissement_public'
  : null);
// Type de structure : code NAF (84.11Z -> mairie…), sinon texte de la colonne, sinon nom (Mairie de…, EHPAD…).
const typeDe = (brut, nom) => {
  const n = norm(nom), b = texte(brut), m = NAF.exec(b.toUpperCase().replace(/\s/g, '')), tn = typeNom(n);
  if (m) { const c = `${m[1]}.${m[2]}${m[3]}`, d = m[1];
    return { naf: c, type: tn || (c === '84.11Z' ? 'mairie' : c === '87.10A' ? 'ehpad' : d === '87' || d === '88' ? 'action_sociale' : d === '94' ? 'association' : d === '84' || c === '86.10Z' ? 'etablissement_public' : 'entreprise') }; }
  const x = norm(b);
  const t = !x ? null : /mairie|commune/.test(x) ? 'mairie' : /intercommunal|communaute|agglo|metropole|epci/.test(x) ? 'intercommunalite' : /syndicat/.test(x) ? 'syndicat'
    : /ehpad|retraite/.test(x) ? 'ehpad' : /ccas|cias|social/.test(x) ? 'action_sociale' : /association/.test(x) ? 'association'
    : /public|administration|college|lycee|hopital|ecole/.test(x) ? 'etablissement_public' : /entreprise|societe|sarl|sas|eurl|commerce|artisan|liberal|tpe|pme|industrie/.test(x) ? 'entreprise' : null;
  return { naf: null, type: t || tn || 'entreprise' };
};
const METIERS = [[/\b(copi\w*|photocop\w*|impression|imprim\w*|multifonction\w*|mfp|print\w*|traceur|reprographie)\b/, 'copieurs'],
  [/\b(mobiles?|forfaits?|gsm|flotte|smartphones?)\b/, 'mobile'], [/\b(telephon\w*|standard|ipbx|pabx|voip|toip|centrex|trunk|sip|autocom\w*)\b/, 'telephonie'],
  [/\b(internet|fibre|adsl|sdsl|ftth|vdsl|box|4g|5g)\b/, 'internet'], [/\b(informatique|ordinateurs?|serveurs?|logiciels?|infogerance|cloud|sauvegarde|reseaux?|pc|postes? de travail)\b/, 'informatique']];
// « Copieurs, Téléphonie » -> deux contrats.
const metiersDe = s => { const r = []; texte(s).split(/[,;/+&]| et /).map(norm).filter(Boolean).forEach(p => { const m = METIERS.find(([re]) => re.test(p)), k = m ? m[1] : 'autre'; if (!r.includes(k)) r.push(k); }); return r; };
const periodiciteDe = h => { const x = norm(h); return /\b(mens\w*|mois)\b/.test(x) ? 'mois' : /\btrim\w*/.test(x) ? 'trimestre' : /\bsemest\w*/.test(x) ? 'semestre' : /\b(annu\w*|an|annee)\b/.test(x) ? 'annee' : null; };
const contratsDe = (v, periodicite) => {
  const fin = date(v.fin), d0 = date(v.debut), loyer = montant(v.loyer, 1e10), detail = court(v.detail, 500), prestataire = court(v.prestataire, 120);
  if (!(v.metier || fin || d0 || loyer != null || detail || prestataire)) return [];
  const m0 = v.metier ? metiersDe(v.metier) : [detail ? metiersDe(detail)[0] : 'autre'], ms = m0.length ? m0 : ['autre'], debut = d0 && (!fin || d0 <= fin) ? d0 : null;
  return ms.map((metier, i) => ({ metier, fin, debut, source: 'import', ...(i ? {} : { prestataire, detail, loyer, periodicite: loyer != null ? periodicite : null }) }));
};
const civ = s => { const x = norm(s); return /^(m|mr|monsieur|messieurs)$/.test(x) ? 'M.' : /^(mme|madame|mlle|mademoiselle|melle)$/.test(x) ? 'Mme' : null; };
const capitales = w => /\p{Lu}/u.test(w) && w === w.toUpperCase() && w.replace(/[^\p{L}]/gu, '').length > 1;
const prenomPropre = s => (s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (a, p, l) => p + l.toUpperCase()) : s);
const phrase = s => (s && s.length > 4 && s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);
// « M. Jean DUPONT (Maire) », « DUPONT Jean », « Mme Claire Exemple » : civilité, prénom, nom, fonction.
const contactDe = v => {
  let civilite = v.civilite ? civ(v.civilite) : null, prenom = texte(v.prenom), nom = texte(v.nom_contact), fonction = texte(v.fonction).replace(/^\((.*)\)$/, '$1').trim();
  if (v.contact && !nom) {
    let s = texte(v.contact); const p = /\(([^)]*)\)/.exec(s); if (p) { if (!fonction) fonction = p[1].trim(); s = s.replace(p[0], ' '); }
    let mots = s.replace(/[,;]/g, ' ').split(/\s+/).filter(Boolean);
    if (mots.length > 1 && civ(mots[0])) { civilite = civilite || civ(mots[0]); mots = mots.slice(1); }
    const grands = mots.filter(capitales);
    if (mots.length === 1) nom = mots[0];
    else if (grands.length && grands.length < mots.length) { nom = grands.join(' '); prenom = prenom || mots.filter(w => !capitales(w)).join(' '); }
    else if (mots.length > 1) { prenom = prenom || mots[0]; nom = mots.slice(1).join(' '); }
  }
  if (!nom && prenom) { nom = prenom; prenom = ''; }
  if (!nom) return null;
  return { civilite, prenom: (prenomPropre(prenom) || '').slice(0, 80) || null, nom: nom.slice(0, 120), fonction: (phrase(fonction) || '').slice(0, 120) || null,
    telephone: null, mobile: null, email: null, principal: false, source: 'import' };
};
// Valeurs d'une ligne selon les colonnes choisies ; plusieurs colonnes pour un même champ sont réunies.
const JOINDRE = { adresse: ', ', notes: ' ; ', detail: ' ; ', metier: ', ' };
const lire = (cols, vals) => { const v = {};
  cols.forEach(([, k], j) => { if (!k || k === 'ignore' || k === 'nb_contrats') return; const x = texte(vals[j]); if (!x) return; if (v[k] && JOINDRE[k]) v[k] += JOINDRE[k] + x; else if (!v[k]) v[k] = x; });
  return v; };
const fiche = (v, i, periodicite) => {
  const notes = v.notes ? [v.notes] : [], nom = texte(v.nom).slice(0, 200), sb = chiffres(v.siret), sn = chiffres(v.siren), siret = siretOk(sb) ? sb : null;
  let adresse = court(v.adresse, 200), codePostal = cp(v.code_postal), ville = court(v.ville, 120);
  if (v.code_postal && !codePostal) notes.push('Code postal du fichier : ' + texte(v.code_postal));
  // « 12 rue des Écoles 88130 Val-Joli » dans la seule colonne Adresse : code postal et ville séparés.
  if (adresse && !(codePostal && ville)) { const m = /^(.*?)[\s,]+(\d{5})\s+([^\d,]{2,})$/.exec(adresse); if (m) { adresse = m[1].trim() || null; codePostal = codePostal || m[2]; ville = ville || m[3].trim(); } }
  if (sb && !siret) notes.push('SIRET du fichier, non valide : ' + texte(v.siret));
  if (v.groupe) notes.push('Groupe ou enseigne : ' + texte(v.groupe));
  if (v.fin && !date(v.fin)) notes.push('Date de fin du fichier : ' + texte(v.fin));
  let email = texte(v.email).toLowerCase(); if (email && !EMAIL.test(email)) { notes.push('Email du fichier : ' + email); email = ''; }
  const t = typeDe(v.type, nom), contact = contactDe(v), mobile = v.mobile ? tel(v.mobile) : null, telephone = v.telephone ? tel(v.telephone) : null;
  if (contact) Object.assign(contact, { mobile, email: email || null });
  const compte = { nom, type: t.type, statut: statutDe(v.statut), siret, siren: siret ? siret.slice(0, 9) : /^\d{9}$/.test(sn) ? sn : null, naf: t.naf,
    adresse, code_postal: codePostal, ville, telephone: telephone || (!contact && mobile) || null, email: !contact && email ? email : null, site_web: site(v.site_web),
    pole: court(v.pole, 120), numero_client: court(v.numero_client, 60), secteur: court(v.secteur, 120), effectif: court(v.effectif, 60),
    chiffre_affaires: montant(v.chiffre_affaires, 1e12), population: entier(v.population), notes: notes.length ? notes.join(' ; ').slice(0, 2000) : null };
  return { i, nom, cle: cleNom(nom), brut: v, compte, contact, contrats: contratsDe(v, periodicite), siretBrut: sb, nafCle: t.naf ? t.naf.replace('.', '') : null,
    remplis: Object.values(compte).filter(x => x != null && x !== '').length + (contact ? 2 : 0), opp: { compte: false, contact: false } };
};

// ---------- Vérification en ligne : répertoire SIRENE de l'Insee (recherche-entreprises.api.gouv.fr, sans clé) ----------
// Un SIRET par requête, environ 6 par seconde (le service en accepte 7). Seul le numéro SIRET part.
// État gardé le temps de la session (données publiques) : 'A' actif, 'F' fermé, 'X' inconnu du répertoire.
const SIRENE_API = 'https://recherche-entreprises.api.gouv.fr/search';
const SIRENE = new Map();
const etatSirene = async (siret, signal) => {
  for (let essai = 0; essai < 5; essai++) {
    let r;
    try { r = await fetch(`${SIRENE_API}?q=${encodeURIComponent(siret)}&page=1&per_page=1`, { signal, headers: { Accept: 'application/json' } }); }
    catch (err) { if (signal && signal.aborted) throw err; throw new Error('répertoire SIRENE injoignable (connexion ?)'); }
    if (r.status === 429) { await O.attendre(Math.min(10, Number(r.headers.get('retry-after')) || essai + 1) * 1000); continue; }
    if (!r.ok) throw new Error(`répertoire SIRENE indisponible (erreur ${r.status})`);
    const j = await r.json().catch(() => null), res = j && Array.isArray(j.results) ? j.results : [];
    for (const u of res) {
      const e = (Array.isArray(u.matching_etablissements) ? u.matching_etablissements : []).find(x => x && x.siret === siret) || (u.siege && u.siege.siret === siret ? u.siege : null);
      if (e) return e.etat_administratif === 'F' ? 'F' : 'A';
    }
    return 'X';
  }
  throw new Error('répertoire SIRENE saturé : réessaie dans une minute');
};
// sirets : liste ; suivi(fait, total) ; arret() vrai pour s'arrêter. Rend le nombre vérifié.
const verifierSirene = async (sirets, { suivi, arret, pause = 160 } = {}) => {
  const l = [...new Set((sirets || []).filter(s => siretOk(String(s)) && !SIRENE.has(String(s))).map(String))];
  let fait = 0;
  for (const s of l) {
    if (arret && arret()) break;
    const t0 = Date.now();
    SIRENE.set(s, await etatSirene(s));
    fait++; if (suivi) suivi(fait, l.length);
    const reste = pause - (Date.now() - t0); if (reste > 0 && fait < l.length) await O.attendre(reste);
  }
  return fait;
};

// ---------- Nettoyage : règles calculées sur les lignes ----------
const REGLES = [
  { id: 'vide', l: 'Lignes sans nom', x: 'Sans nom de structure, une ligne ne peut pas devenir un compte', acts: ['sup'] },
  { id: 'doub', l: 'Doublons dans le fichier', x: 'Même nom dans le même code postal, ou même SIRET : souvent une ligne par contact. Fusionner : un compte avec tous les contacts et contrats', acts: ['fus', 'rev', 'gar'] },
  { id: 'deja', l: "Déjà dans Co'Pro", x: "Même SIRET, ou même nom dans le même code postal, qu'un compte existant. Fusionner : ses contacts et contrats rejoignent ce compte", acts: ['sup', 'fus'] },
  { id: 'ferme', l: 'Établissements fermés', x: 'Indiqués fermés, radiés ou en liquidation dans le fichier', acts: ['sup', 'rev'] },
  { id: 'radie', l: 'Fermés selon SIRENE', x: "Établissement fermé dans le répertoire de l'Insee (vérification en ligne)", acts: ['sup', 'rev', 'gar'], src: 'SIRENE' },
  { id: 'groupe', l: 'Succursales de grands groupes', x: 'Banques, enseignes, franchises, colonne Groupe ou même SIREN sur 3 sites : les achats se décident au siège', acts: ['sup', 'rev', 'gar'] },
  { id: 'central', l: 'Administrations aux achats centralisés', x: 'Trésor public, gendarmerie, hôpitaux, CPAM… : achat national ou par marché', acts: ['sup', 'rev', 'gar'] },
  { id: 'etab', l: "Plusieurs sites d'une même structure", x: 'Même SIREN : école, médiathèque, ateliers rattachés à la mairie. Regrouper : un compte, les sites dans ses notes', acts: ['reg', 'gar'] },
  { id: 'ecole', l: 'Écoles publiques', x: 'Équipées par la mairie, le département ou la région. Regrouper : contacts et contrats rejoignent la mairie de la commune', acts: ['reg', 'sup', 'gar'] },
  { id: 'cible', l: 'Hors cible', x: 'Particuliers, SCI, holdings, codes NAF hors cible', acts: ['sup', 'rev', 'gar'] },
  { id: 'opposition', l: "Liste d'opposition", x: "Structures ou personnes à ne pas démarcher : importées avec « ne pas contacter »", acts: ['gar', 'sup'] },
  { id: 'injoignable', l: 'Injoignables', x: 'Ni téléphone, ni mobile, ni email', acts: ['sup', 'rev', 'gar'] },
  { id: 'siret', l: 'SIRET invalides', x: 'Ne passent pas le contrôle : le SIRET du fichier est gardé dans les notes du compte', acts: ['rev', 'gar'] },
  { id: 'inconnu', l: 'SIRET inconnus de SIRENE', x: 'Valides mais absents du répertoire : faute de frappe, ou structure qui refuse la diffusion de ses données', acts: ['rev', 'gar'], src: 'SIRENE' }
];
const DEFAUT = { vide: 'sup', doub: 'fus', deja: 'sup', ferme: 'sup', radie: 'sup', inconnu: 'rev', groupe: 'sup', central: 'sup', etab: 'reg', ecole: 'reg', cible: 'rev', opposition: 'gar', injoignable: 'rev', siret: 'rev' };
const MOTIF = { doub: 'doublon possible dans le fichier', ferme: 'indiqué fermé dans le fichier', radie: 'fermé selon SIRENE', inconnu: 'SIRET inconnu de SIRENE', groupe: "succursale d'un groupe", central: 'achats centralisés',
  cible: 'hors cible', injoignable: 'ni téléphone ni email', siret: 'SIRET non valide' };
const GROUPES = /\b(credit agricole|caisse d epargne|banque populaire|credit mutuel|cic|bnp|societe generale|lcl|banque postale|hsbc|axa|allianz|groupama|maaf|macif|maif|matmut|generali|carrefour|intermarche|leclerc|auchan|lidl|aldi|super u|hyper u|systeme u|franprix|monoprix|mcdonald s?|burger king|sfr|bouygues telecom|edf|engie|enedis|grdf|veolia|sncf|totalenergies|adecco|manpower|randstad|century 21|orpi|laforet|guy hoquet|foncia|nexity|decathlon|leroy merlin|castorama|brico depot|bricomarche|point p|kiloutou|norauto|feu vert|speedy|midas|optic 2000|afflelou|krys|la poste)\b/;
const CENTRAL = /\b(tresor public|finances publiques|dgfip|centre des impots|impots|douanes?|gendarmerie|police nationale|commissariat|prefecture|sous prefecture|tribunal|cour d appel|caf|caisse d allocations familiales|cpam|caisse primaire|urssaf|msa|carsat|pole emploi|france travail|centre hospitalier|chu|chr|hopital|caserne|base aerienne|regiment|rectorat|dsden|inspection academique|education nationale|ddt|ddtm|dreal|direction departementale|agence regionale de sante)\b/;
const ECOLE = /\b(ecole|ecoles|groupe scolaire|maternelle|elementaire|primaire|college|lycee)\b/;
const PRIVE = /\b(privee?|prive|conduite|musique|danse|commerce|ingenieurs?|formation|arts?|beaute|coiffure|esthetique|equitation|ski|voile|langues?)\b/;
const FERME_NOM = /(^|[^\p{L}])(fermée?|radiée?|cessation|liquidation|dissoute?|n['’]existe plus)(?![\p{L}])/iu;
const FERME = /\b(ferme|fermee|radie|radiee|cessation|cesse|liquidation|liquidee?|dissous|dissoute|n existe plus|inactif|inactive)\b/;
const PARTICULIER = /^(m|mr|mme|mlle|monsieur|madame|mademoiselle)\.?\s+\p{L}/iu;
const NAF_HORS_CIBLE = ['6820A', '6820B', '6420Z'];
const PUBLIC = new Set(['mairie', 'intercommunalite', 'syndicat', 'etablissement_public', 'action_sociale']);
const lieuCle = (c, v) => `${c || ''}|${norm(v)}`;

// Analyse d'un fichier : fiches (une par ligne), lignes touchées par chaque règle, groupes, comptes existants.
const analyser = (cols, lignes) => {
  const periodicite = periodiciteDe((cols.find(c => c[1] === 'loyer') || [''])[0]);
  const F = lignes.map((vals, i) => fiche(lire(cols, vals), i, periodicite));
  // Ligne sans nom mais avec un contact, juste sous un compte : un contact de plus pour ce compte (export « une ligne par contact »).
  F.forEach((f, i) => { const p = F[i - 1], c = f.compte;
    if (!f.nom && p && p.nom && f.contact && !c.adresse && !c.code_postal && !c.ville && !c.siret) {
      Object.assign(f, { nom: p.nom, cle: p.cle, suite: true, compte: { ...p.compte, notes: c.notes || p.compte.notes } }); } });
  const R = {}, marquer = (id, i) => (R[id] || (R[id] = new Set())).add(i);
  const st = pret() ? St() : null, listes = type => (st ? st.lignes('listes_reference') : []).filter(l => l.type === type).map(l => norm(l.valeur)).filter(Boolean);
  const dans = (txt, liste) => { const t = ` ${norm(txt)} `; return liste.some(v => t.includes(` ${v} `)); };
  const grp = listes('groupe'), cen = listes('centrale'), opp = new Set(listes('opposition')), nafHC = [...NAF_HORS_CIBLE, ...listes('naf_hors_cible').map(v => v.replace(/ /g, '').toUpperCase())];
  const existantsL = st ? st.lignes('comptes') : [], parSiret = new Map(), parNom = new Map(), mairies = new Map();
  existantsL.forEach(c => { if (c.siret) parSiret.set(String(c.siret), c); const k = cleNom(c.nom); if (k) (parNom.get(k) || parNom.set(k, []).get(k)).push(c);
    if (c.type === 'mairie') mairies.set(lieuCle(c.code_postal, c.ville), { id: String(c.id) }); });
  const existants = new Map(), parent = F.map((_, i) => i), vu = new Map(), parSiren = new Map();
  const racine = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const unir = (a, b) => { a = racine(a); b = racine(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  F.forEach(f => {
    if (!f.nom) { marquer('vide', f.i); return; }
    const c = f.compte, n = norm(f.nom), b = f.brut;
    // Doublons : même nom simplifié au même endroit (code postal, sinon ville), ou même SIRET.
    [`n:${f.cle}|${c.code_postal || norm(c.ville)}`, c.siret ? 's:' + c.siret : null].filter(Boolean).forEach(k => { if (vu.has(k)) unir(vu.get(k), f.i); else vu.set(k, f.i); });
    const ex = (c.siret && parSiret.get(c.siret)) || (parNom.get(f.cle) || []).find(x => !c.code_postal || !x.code_postal || x.code_postal === c.code_postal);
    if (ex) { existants.set(f.i, String(ex.id)); marquer('deja', f.i); }
    if (c.siren) (parSiren.get(c.siren) || parSiren.set(c.siren, []).get(c.siren)).push(f.i);
    if (!PUBLIC.has(c.type) && (b.groupe || GROUPES.test(n) || dans(f.nom, grp))) marquer('groupe', f.i);
    if (!['mairie', 'intercommunalite', 'syndicat'].includes(c.type) && (CENTRAL.test(n) || dans(f.nom, cen))) marquer('central', f.i);
    if (ECOLE.test(n) && !PRIVE.test(n)) marquer('ecole', f.i);
    else if (c.type === 'mairie' && !mairies.has(lieuCle(c.code_postal, c.ville))) mairies.set(lieuCle(c.code_postal, c.ville), { i: f.i });
    if (FERME_NOM.test(f.nom) || FERME.test(norm(`${b.statut || ''} ${b.notes || ''}`))) marquer('ferme', f.i);
    if (PARTICULIER.test(f.nom) || /\bparticuliers?\b/.test(norm(`${b.type || ''} ${b.statut || ''}`)) || /\b(sci|holding)\b/.test(n) || (f.nafCle && nafHC.includes(f.nafCle))) marquer('cible', f.i);
    if (opp.size) { const k = f.contact;
      f.opp = { compte: opp.has(n) || (!!c.siret && opp.has(c.siret)), contact: !!k && [k.email, `${k.prenom || ''} ${k.nom}`, `${k.nom} ${k.prenom || ''}`].some(x => x && opp.has(norm(x))) };
      if (f.opp.compte || f.opp.contact) marquer('opposition', f.i); }
    if (!c.telephone && !c.email && !(f.contact && (f.contact.mobile || f.contact.email))) marquer('injoignable', f.i);
    if (f.siretBrut && !c.siret) marquer('siret', f.i);
  });
  // Répertoire SIRENE (vérification en ligne déjà faite pour ces SIRET).
  F.forEach(f => { const e = f.nom && f.compte.siret ? SIRENE.get(f.compte.siret) : null; if (e === 'F') marquer('radie', f.i); else if (e === 'X') marquer('inconnu', f.i); });
  const groupes = new Map(); F.forEach(f => { if (f.nom) { const r = racine(f.i); (groupes.get(r) || groupes.set(r, []).get(r)).push(f.i); } });
  const doub = [...groupes.values()].filter(g => g.length > 1); doub.forEach(g => g.forEach(i => marquer('doub', i)));
  // Même SIREN, plusieurs SIRET : sites d'une même structure (tête : la mairie, sinon le plus petit SIRET),
  // ou succursales d'une entreprise quand il y en a 3 et plus.
  const etab = [];
  parSiren.forEach(l => { const sirets = new Set(l.map(i => F[i].compte.siret || 'ligne' + i)); if (sirets.size < 2) return;
    if (!l.some(i => PUBLIC.has(F[i].compte.type)) && sirets.size >= 3) { l.forEach(i => marquer('groupe', i)); return; }
    const tri = [...l].sort((a, b) => String(F[a].compte.siret || '~').localeCompare(String(F[b].compte.siret || '~')));
    const tete = tri.find(i => ['mairie', 'intercommunalite', 'syndicat'].includes(F[i].compte.type) && !(R.ecole && R.ecole.has(i))) ?? tri[0];
    etab.push([tete, ...tri.filter(i => i !== tete)]); l.forEach(i => marquer('etab', i)); });
  // Écoles : la mairie de la même commune (dans le fichier ou déjà dans Co'Pro).
  const ecoles = new Map(); (R.ecole || new Set()).forEach(i => { const c = F[i].compte, m = mairies.get(lieuCle(c.code_postal, c.ville)); if (m && m.i !== i) ecoles.set(i, m); });
  return { fiches: F, R, doub, etab, existants, ecoles };
};

// Devenir de chaque ligne selon les choix : écartée, fusionnée (avec une autre ligne ou un compte existant) ou importée.
const planifier = (A, acts = {}) => {
  const act = id => acts[id] || DEFAUT[id], F = A.fiches, sup = new Set(), revue = new Map(), cible = new Map();
  F.forEach(f => { const rs = REGLES.filter(r => A.R[r.id] && A.R[r.id].has(f.i)).map(r => r.id);
    if (!f.nom || rs.some(r => act(r) === 'sup')) { sup.add(f.i); return; }
    const rv = rs.filter(r => act(r) === 'rev'); if (rv.length) revue.set(f.i, rv); });
  if (act('deja') === 'fus') A.existants.forEach((id, i) => { if (!sup.has(i)) cible.set(i, { existant: id }); });
  if (act('doub') === 'fus') A.doub.forEach(g => { const gardes = g.filter(i => !sup.has(i)); if (gardes.length < 2) return;
    const ex = gardes.map(i => cible.get(i)).find(Boolean); if (ex) { gardes.forEach(i => cible.set(i, ex)); return; }
    const tete = gardes.reduce((a, b) => (F[b].remplis > F[a].remplis ? b : a)); gardes.forEach(i => { if (i !== tete) cible.set(i, { i: tete }); }); });
  if (act('etab') === 'reg') A.etab.forEach(g => { const t = g.find(i => !sup.has(i)); if (t === undefined) return; g.forEach(i => { if (i !== t && !sup.has(i) && !cible.has(i)) cible.set(i, { i: t, site: true }); }); });
  if (act('ecole') === 'reg') A.ecoles.forEach((m, i) => { if (sup.has(i) || cible.has(i)) return; if (m.id) cible.set(i, { existant: m.id, site: true }); else if (!sup.has(m.i)) cible.set(i, { i: m.i, site: true }); });
  const fin = i => { const vus = new Set(); let c = { i }, s = false; while (!c.existant && cible.has(c.i) && !vus.has(c.i)) { vus.add(c.i); c = cible.get(c.i); s = s || !!c.site; } return { ...c, site: s }; };
  const items = new Map();
  F.forEach(f => { if (sup.has(f.i)) return; const c = fin(f.i), k = c.existant ? 'e:' + c.existant : 'n:' + c.i;
    let it = items.get(k); if (!it) items.set(k, it = { existant: c.existant || null, tete: c.existant ? null : c.i, lignes: [] });
    it.lignes.push({ i: f.i, site: c.site && f.i !== it.tete }); });
  const st = pret() ? St() : null, cleK = k => cleNom(`${k.prenom || ''}${k.nom}`), cleC = c => [c.metier, c.fin, c.prestataire, c.loyer, c.detail].join('|');
  let comptes = 0, rev = 0, contacts = 0, contrats = 0;
  const sirets = new Set();
  const liste = [...items.values()].map(it => {
    const tete = it.tete != null ? F[it.tete] : null, compte = tete ? { ...tete.compte } : null, notes = tete && tete.compte.notes ? [tete.compte.notes] : [], motifs = new Set();
    // Compte existant : rien en double avec ses contacts et contrats.
    const vusK = new Set(it.existant && st ? st.par('contacts', 'compte_id', it.existant).map(cleK) : []), vusC = new Set(it.existant && st ? st.par('contrats', 'compte_id', it.existant).map(cleC) : []);
    const ks = [], cs = [];
    it.lignes.forEach(({ i, site }) => { const f = F[i], lieu = site ? `Site : ${f.nom}` : null;
      if (compte && i !== it.tete) {
        Object.keys(compte).forEach(k => { if (k !== 'notes' && (compte[k] == null || compte[k] === '') && f.compte[k] != null && f.compte[k] !== '') compte[k] = f.compte[k]; });
        if (f.compte.notes && !notes.includes(f.compte.notes)) notes.push(f.compte.notes);
        if (site) notes.push('Site rattaché : ' + [f.nom, f.compte.siret ? 'SIRET ' + f.compte.siret : '', [f.compte.adresse, f.compte.code_postal, f.compte.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '));
      }
      (revue.get(i) || []).forEach(r => motifs.add(r));
      if (f.contact) { const k = cleK(f.contact); if (!vusK.has(k)) { vusK.add(k); ks.push({ ...f.contact, notes: lieu, ne_pas_contacter: !!f.opp.contact }); } }
      f.contrats.forEach(c => { const k = cleC(c); if (vusC.has(k)) return; vusC.add(k); cs.push(lieu ? { ...c, detail: [lieu, c.detail].filter(Boolean).join(' ; ').slice(0, 500) } : c); });
    });
    if (compte) {
      // Après fusion, le compte peut avoir trouvé un numéro ou un SIRET valide sur une autre ligne.
      if (compte.telephone || compte.email || ks.some(k => k.mobile || k.email)) motifs.delete('injoignable');
      if (compte.siret) motifs.delete('siret');
      if (motifs.size) notes.unshift(`À revoir (import) : ${[...motifs].map(m => MOTIF[m] || m).join(', ')}.`);
      // Même SIRET sur deux comptes (doublons gardés) : la base le refuserait, il passe dans les notes du second.
      if (compte.siret && sirets.has(compte.siret)) { notes.push(`SIRET ${compte.siret} : déjà porté par un autre compte de ce fichier`); compte.siret = null; } else if (compte.siret) sirets.add(compte.siret);
      compte.notes = notes.length ? notes.join('\n').slice(0, 4000) : null;
      if (it.lignes.some(({ i }) => F[i].opp.compte)) Object.assign(compte, { ne_pas_contacter: true, ne_pas_contacter_motif: "Liste d'opposition" });
      if (motifs.size) rev++; else comptes++;
      if (ks.length) ks[0].principal = true;
    }
    contacts += ks.length; contrats += cs.length;
    return { existant: it.existant, compte, contacts: ks, contrats: cs, revue: motifs.size > 0 };
  });
  return { items: liste, bilan: { lignes: F.length, comptes, rev, fus: F.length - sup.size - comptes - rev, sup: sup.size, contacts, contrats, existants: liste.filter(x => x.existant).length } };
};

// ---------- Fichier choisi : analyse gardée tant que les colonnes ne changent pas ----------
let cache = null;
const analyse = () => { const f = S.csv; if (!cache || cache.f !== f || cache.v !== f.v) cache = { f, v: f.v, A: analyser(f.cols, f.lignes), ap: {} }; return cache.A; };
const plan = () => planifier(analyse(), S.csv.acts);
const apercu = (j, k) => {
  const memo = cache && cache.f === S.csv ? cache.ap : {}, cle = j + ':' + k; if (memo[cle]) return memo[cle];
  const v = S.csv.lignes.map(l => texte(l[j])).filter(Boolean), n = v.length;
  const r = k === 'ignore' ? 'Colonne laissée de côté' : !n ? 'Colonne vide' : (() => { switch (k) {
    case 'nom': { const d = n - new Set(v.map(cleNom)).size; return `${nf(n)} noms${d ? `, ${nf(d)} en double` : ''}`; }
    case 'siret': { const ko = v.filter(x => !siretOk(chiffres(x))).length; return ko ? `${nf(ko)} SIRET sur ${nf(n)} ne passent pas le contrôle de validité` : `${nf(n)} SIRET valides`; }
    case 'code_postal': { const ko = v.filter(x => !cp(x)).length; return `${nf(n)} codes postaux${ko ? `, ${nf(ko)} non valide${ko > 1 ? 's' : ''}` : ''}`; }
    case 'telephone': case 'mobile': return `${nf(n)} numéros, au format 03 29 00 00 00`;
    case 'fin': { const ok = v.map(date).filter(Boolean), j2 = ok.map(d => O.joursEntre(d)), dep = j2.filter(x => x < 0).length, b = j2.filter(x => x >= 0 && x <= 548).length;
      return `${nf(ok.length)} dates${dep ? `, ${nf(dep)} dépassée${dep > 1 ? 's' : ''}` : ''}, ${nf(b)} dans les 18 mois${ok.length < n ? `, ${nf(n - ok.length)} illisible${n - ok.length > 1 ? 's' : ''}` : ''}`; }
    case 'debut': { const ok = v.filter(date).length; return `${nf(ok)} dates${ok < n ? `, ${nf(n - ok)} illisible${n - ok > 1 ? 's' : ''}` : ''}`; }
    case 'metier': { const ex = v.find(x => metiersDe(x).length > 1); return ex ? `« ${ex} » → ${metiersDe(ex).length} contrats` : `${nf(n)} contrats`; }
    case 'type': { const c = v.filter(x => NAF.test(x.toUpperCase().replace(/\s/g, ''))).length; return c ? `${nf(c)} codes NAF traduits en type de structure` : `${nf(n)} types`; }
    case 'contact': return 'Coupé en civilité, prénom et nom';
    case 'statut': { const c = v.filter(x => statutDe(x) === 'client').length; return `Clients ${nf(c)}, prospects ${nf(n - c)}`; }
    case 'loyer': { const p = periodiciteDe(S.csv.cols[j][0]); return `${nf(v.filter(x => nombre(x) != null).length)} montants${p ? `, par ${p === 'annee' ? 'an' : p}` : ''}`; }
    case 'nb_contrats': return 'Recalculé à partir des contrats';
    case 'adresse': return 'Géolocalisée pour la carte et les tournées';
    case 'ville': { const c = new Set(v.map(norm)).size; return `${nf(c)} commune${c > 1 ? 's' : ''}`; }
    case 'groupe': return `${nf(n)} lignes rattachées à un groupe : voir le nettoyage`;
    case 'email': return `${nf(n)} adresses`;
    default: return `${nf(n)} valeur${n > 1 ? 's' : ''}`; } })();
  memo[cle] = r; return r;
};
const familles = A => { const T = window.Vue.LIBELLES.TYPES, n = {}; A.fiches.forEach(f => { if (f.nom && !f.suite) n[f.compte.type] = (n[f.compte.type] || 0) + 1; });
  return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, x]) => [T[k] || k, x]); };
const exemples = (A, id) => { const noms = [...new Set([...A.R[id]].map(i => A.fiches[i].nom || `ligne ${(S.csv.numeros || [])[i] || i + 2}`))];
  return noms.slice(0, 3).join(', ') + (noms.length > 3 ? '…' : ''); };

// ---------- Import ----------
const proprietaire = () => (C.isAdmin() && S.csv && S.csv.owner && D.equipe.some(u => u.id === S.csv.owner) ? S.csv.owner : S.as);
const secteurDe = id => { const p = D.equipe.find(u => u.id === String(id)); return p && p._ligne ? p._ligne.secteur || null : null; };
const progres = (p, msg) => { S.impP = Math.max(0, Math.min(100, p)); S.impMsg = msg; const b = C.$('.import-fin .prog i'), m = C.$('#impmsg'); if (b) b.style.width = S.impP + '%'; if (m) m.textContent = msg; };
const dernier = () => { if (!pret()) return null; const d = St().local.lire(DERNIER); return d && d.as === S.as && Array.isArray(d.comptes) ? d : null; };
// Crée les comptes, puis leurs contacts et contrats ; résout le bilan de l'import.
const executer = async () => {
  if (!S.csv || S.impEtat === 'cours') return null;
  if (!pret() || !S.as) throw new Error("Co'Pro n'est pas encore prêt : réessaie dans un instant.");
  const st = St(), f = S.csv, P = plan(), owner = proprietaire(), secteur = secteurDe(owner);
  const res = { le: O.maintenantISO(), comptes: 0, rev: 0, completes: 0, contacts: 0, contrats: 0, equipe: 0, ecartes: P.bilan.sup, fusionnes: P.bilan.fus, erreurs: 0, erreur: null };
  const cree = { as: S.as, le: res.le, nom: f.nom, comptes: [], contacts: [], contrats: [] };
  S.impEtat = 'cours'; f.res = null; progres(0, 'Préparation'); C.rafraichir();
  try {
    let items = P.items;
    // SIRET déjà suivi par un collègue (invisible d'ici) : le serveur le dit, en production et en ligne ; sinon la base refusera le doublon.
    if (!C.estDemo() && enLigne() && window.Supa && window.Supa.configure) {
      const aVoir = items.filter(it => !it.existant && it.compte.siret), pris = new Set(); let k = 0, faits = 0;
      const travail = async () => { while (k < aVoir.length) { const it = aVoir[k++];
        try { const r = await window.Supa.rpc('chercher_doublon_compte', { p_siret: it.compte.siret, p_nom: null, p_code_postal: null }); if (Array.isArray(r) && r.length) pris.add(it); } catch (e) { /* vérification impossible */ }
        faits++; progres(faits / aVoir.length * 10, `Vérification des SIRET dans l'équipe : ${nf(faits)} sur ${nf(aVoir.length)}`); } };
      await Promise.all([travail(), travail(), travail(), travail()]);
      res.equipe = pris.size; items = items.filter(it => !pris.has(it));
    }
    await st.local.ecrire(DERNIER, cree);
    // Par tranches : les comptes, puis leurs contacts, puis leurs contrats. Les insertions d'une même table se
    // suivent dans la file d'envoi, qui les envoie par lots (une requête pour des dizaines de lignes).
    const rate = err => { res.erreurs++; if (!res.erreur) res.erreur = err.message; console.error(err); };
    for (let d = 0; d < items.length; d += TRANCHE) {
      const tranche = items.slice(d, d + TRANCHE), ids = new Map();
      for (const it of tranche) {
        try {
          let id = it.existant;
          if (!id) { id = O.uuid(); await st.enregistrer('comptes', { ...it.compte, id, owner, secteur: it.compte.secteur || secteur }); cree.comptes.push(id); if (it.revue) res.rev++; else res.comptes++; } else res.completes++;
          ids.set(it, id);
        } catch (err) { rate(err); }
      }
      for (const it of tranche) { const id = ids.get(it); if (!id) continue;
        for (const c of it.contacts) { try { const cid = O.uuid(); await st.enregistrer('contacts', { ...c, id: cid, compte_id: id }); cree.contacts.push(cid); res.contacts++; } catch (err) { rate(err); } } }
      for (const it of tranche) { const id = ids.get(it); if (!id) continue;
        for (const c of it.contrats) { try { const cid = O.uuid(); await st.enregistrer('contrats', { ...c, id: cid, compte_id: id }); cree.contrats.push(cid); res.contrats++; } catch (err) { rate(err); } } }
      const k = Math.min(items.length, d + TRANCHE);
      progres(10 + k / items.length * 90, `Création des comptes : ${nf(k)} sur ${nf(items.length)}`);
      await st.local.ecrire(DERNIER, cree); await O.attendre(0);
    }
  } finally { S.impEtat = 'fini'; f.res = res; }
  // Adresses à placer sur la carte (production) : liste gardée sur le poste pour reprendre après une coupure.
  const aPlacer = cree.comptes.filter(id => { const l = st.ligne('comptes', id); return l && l.lat == null && (l.adresse || l.ville || l.code_postal); });
  if (aPlacer.length && !C.estDemo()) { await st.local.ecrire(GEO, { as: S.as, ids: aPlacer, total: aPlacer.length, trouves: 0 }); geolocaliser(); }
  progres(100, ''); C.rafraichir();
  const n = res.comptes + res.rev;
  C.toast(S.offline ? `${nf(n)} compte${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''} (hors-ligne : part au retour du réseau)` : `${nf(n)} compte${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''}`);
  return res;
};
// Annulation du dernier import : suppression douce des contrats, contacts puis comptes créés.
const annulerImport = async suivi => {
  const d = dernier(); if (!d) return null;
  const st = St(), tout = [...d.contrats.map(id => ['contrats', id]), ...d.contacts.map(id => ['contacts', id]), ...d.comptes.map(id => ['comptes', id])];
  let supprimes = 0, erreurs = 0;
  for (let k = 0; k < tout.length; k++) { const [t, id] = tout[k], l = st.ligne(t, id);
    if (l && !l.deleted_at) { try { await st.supprimer(t, id); supprimes++; } catch (e) { erreurs++; } }
    if (k % PAQUET === PAQUET - 1) { if (suivi) suivi(k + 1, tout.length); await O.attendre(0); } }
  await st.local.ecrire(DERNIER, null);
  const ids = new Set(d.comptes), g = st.local.lire(GEO);
  if (geo) geo.ids = geo.ids.filter(x => !ids.has(x));
  if (g) { const reste = g.ids.filter(x => !ids.has(x)); await st.local.ecrire(GEO, reste.length ? { ...g, ids: reste, total: Math.max(reste.length, g.total - (g.ids.length - reste.length)) } : null); }
  if (S.csv && S.impEtat === 'fini') { S.impEtat = 'pret'; S.csv.res = null; }
  return { supprimes, erreurs };
};

// ---------- Géolocalisation des comptes importés ----------
// 4 requêtes à la fois, 25 ms au moins entre deux départs (40 par seconde au plus). Coupure réseau : pause, reprise au retour.
let geo = null, prochainDepart = 0;
const geoEtat = () => { if (!pret()) return null; const g = St().local.lire(GEO); return g && g.as === S.as && Array.isArray(g.ids) ? g : null; };
const sauverGeo = g => (pret() && S.as === g.as ? St().local.ecrire(GEO, g.ids.length ? { as: g.as, ids: g.ids, total: g.total, trouves: g.trouves } : null) : Promise.resolve());
const texteGeo = g => { const fait = g.total - g.ids.length, manque = fait - g.trouves;
  return `${nf(fait)} sur ${nf(g.total)} adresses traitées, ${nf(g.trouves)} sur la carte${manque > 0 ? `, ${nf(manque)} introuvable${manque > 1 ? 's' : ''}` : ''}`; };
const majGeo = () => { const g = geo || geoEtat(), t = C.$('#imp-geo'), b = C.$('#imp-geo-barre'); if (!g || !t) return;
  t.textContent = texteGeo(g); if (b) b.style.width = Math.round((g.total - g.ids.length) / Math.max(1, g.total) * 100) + '%'; };
const geolocaliser = async () => {
  if ((geo && geo.actif) || C.estDemo() || !window.Adresses) return;
  const g = geoEtat(); if (!g || !g.ids.length) return;
  const moi = geo = { ...g, ids: [...g.ids], actif: enLigne(), horsLigne: !enLigne() };
  if (!moi.actif) { C.rafraichir(); return; }
  C.rafraichir();
  const st = St(), creneau = () => { const t = Math.max(Date.now(), prochainDepart); prochainDepart = t + 25; return O.attendre(t - Date.now()); };
  let n = 0;
  const travail = async () => {
    while (moi.actif && geo === moi && moi.ids.length) {
      if (!st.pret || S.as !== moi.as) { moi.actif = false; break; }
      if (!enLigne()) { moi.horsLigne = true; moi.actif = false; break; }
      const id = moi.ids[0], l = st.ligne('comptes', id); moi.ids.shift();
      if (l && !l.deleted_at && l.lat == null && (l.adresse || l.ville || l.code_postal)) {
        await creneau();
        let r = null; try { r = await window.Adresses.geocoder({ adresse: l.adresse, cp: l.code_postal, ville: l.ville }); } catch (e) { r = null; }
        if (r && st.pret) { try { await st.enregistrer('comptes', { id: String(id), lat: r.lat, lon: r.lon, ...(!l.code_insee && CP.test(r.citycode || '') ? { code_insee: r.citycode } : {}) }); moi.trouves++; } catch (e) { console.warn(e.message); } }
      }
      if (++n % PAQUET === 0) await sauverGeo(moi).catch(() => null);
      majGeo();
    }
  };
  await Promise.all([travail(), travail(), travail(), travail()]);
  moi.actif = false;
  if (geo !== moi) return;
  await sauverGeo(moi).catch(() => null);
  if (!moi.ids.length) { geo = null; const manque = moi.total - moi.trouves;
    C.toast(`Géolocalisation terminée : ${nf(moi.trouves)} adresse${moi.trouves > 1 ? 's' : ''} sur la carte${manque > 0 ? `, ${nf(manque)} introuvable${manque > 1 ? 's' : ''}` : ''}`); }
  C.rafraichir();
};
window.addEventListener('online', () => { if (geo && geo.horsLigne && !geo.actif && geo.ids.length) { geo = null; setTimeout(geolocaliser, 1500); } });

// ---------- Vues : fichier choisi ----------
const ISSUES = [['comptes', 'Importés', 'var(--brand)'], ['rev', 'Importés, à revoir', 'var(--warn)'], ['fus', 'Fusionnés ou regroupés', 'var(--mute)'], ['sup', 'Écartés', 'var(--bad)']];
const barres = (b, liste) => `<div class="tallbar" role="img" aria-label="${esc(liste.map(([k, l]) => l + ' : ' + nf(b[k] || 0)).join(', '))}">${liste.filter(([k]) => b[k] > 0).map(([k, l, c]) => `<i style="flex:${b[k]};--c:${c}" tabindex="0" data-tip="${esc(l)} : ${nf(b[k])}"></i>`).join('')}</div>
  <ul class="issues">${liste.map(([k, l, c]) => `<li><i style="--c:${c}"></i>${esc(l)}<b>${nf(b[k] || 0)}</b></li>`).join('')}</ul>`;
const ACT = { sup: ['Ne pas importer', 'trash'], fus: ['Fusionner', 'merge'], reg: ['Regrouper', 'merge'], rev: ['À revoir', 'eye'], gar: ['Garder', 'check'], rea: ['Réattribuer', 'user'] };
const vueColonnesR = () => { const f = S.csv, A = analyse(), fam = familles(A), tot = fam.reduce((s, x) => s + x[1], 0), max = Math.max(1, ...fam.map(x => x[1])), aNom = f.cols.some(c => c[1] === 'nom');
  return `<div class="grid imp"><section class="card flush"><div class="bandh pad"><h2>${nf(f.cols.filter(c => c[1] !== 'ignore').length)} colonnes reconnues sur ${nf(f.cols.length)}</h2><label class="check"><input type="checkbox" id="modele"${f.modele !== false ? ' checked' : ''}> Mémoriser ce modèle</label></div>
    <div class="scroll"><table class="stack"><thead><tr><th>Colonne Excel</th><th>Champ dans Co'Pro</th><th>Ce que fait l'import</th></tr></thead><tbody>
    ${f.cols.map(([h, k], j) => `<tr><td><b>${esc(h)}</b></td><td><select data-impcol="${j}" aria-label="Champ pour ${esc(h)}">${CHAMPS.map(([v, l]) => `<option value="${v}"${v === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td><td><small>${esc(apercu(j, k))}</small></td></tr>`).join('')}
    </tbody></table></div></section>
    <section class="card"><div class="bandh"><h2>Types de structures</h2></div>${fam.length ? `<div class="hbars">${fam.map(([l, n]) => `<div class="hb" tabindex="0" data-tip="${esc(l)} : ${nf(n)} lignes (${Math.round(n / tot * 100)} %)"><span>${esc(l)}</span><div class="hbt"><i style="width:${n / max * 100}%"></i></div><b>${nf(n)}</b></div>`).join('')}</div>
      <p class="foot-note">${C.icon('info')}Déduit du code NAF, du type ou du nom de chaque ligne</p>` : '<p class="empty">Choisis la colonne du nom des comptes pour voir les types de structures.</p>'}</section></div>
    ${aNom ? '' : `<div class="alerte warn mt">${C.icon('alerte')}<div><b>Aucune colonne pour le nom du compte</b><p>Choisis la colonne qui donne le nom de chaque structure : sans elle, rien ne peut être importé.</p></div></div>`}
    <div class="acts end"><button class="btn pri" data-impetape="1"${aNom ? '' : ' disabled'}>Continuer vers le nettoyage ${C.icon('fleche')}</button></div>`; };
// Carte « Vérification en ligne » de l'étape Nettoyage, et son suivi (SV : vérification en cours).
const SV = { actif: false, fait: 0, total: 0, stop: false, erreur: null };
const siretsFichier = () => [...new Set(analyse().fiches.filter(f => f.nom && f.compte.siret).map(f => f.compte.siret))];
const dureeSirene = n => (n < 300 ? "moins d'une minute" : `environ ${Math.ceil(n * 0.17 / 60)} minutes`);
const carteSirene = () => {
  const A = analyse(), tous = siretsFichier(), reste = tous.filter(s => !SIRENE.has(s)).length, nR = (A.R.radie || new Set()).size, nX = (A.R.inconnu || new Set()).size;
  let corps, bouton = '';
  if (!tous.length) corps = 'Aucun SIRET valide dans le fichier : rien à vérifier dans le répertoire SIRENE.';
  else if (SV.actif) { corps = `<span id="imp-sir-suivi" role="status">${nf(SV.fait)} sur ${nf(SV.total)} SIRET vérifiés</span>`; bouton = '<button class="btn sm" type="button" id="imp-sir-stop">Arrêter</button>'; }
  else if (reste) {
    corps = `${SV.erreur ? `Vérification arrêtée : ${esc(SV.erreur)}. ` : ''}${nf(reste)} SIRET à vérifier dans le répertoire SIRENE de l'Insee (${dureeSirene(reste)}) : établissements fermés, numéros inconnus. Seuls les numéros SIRET partent.`;
    bouton = `<button class="btn sm pri" type="button" id="imp-sir">${C.icon('globe')}Vérifier</button>`;
  } else corps = `${nf(tous.length)} SIRET vérifiés dans SIRENE : ${nR ? `${nf(nR)} ligne${nR > 1 ? 's' : ''} fermée${nR > 1 ? 's' : ''}` : 'aucun établissement fermé'}${nX ? `, ${nf(nX)} inconnue${nX > 1 ? 's' : ''} du répertoire` : ''}.`;
  return `<div class="regle imp-sirene" id="imp-sirene"><div class="rn">${C.icon('globe')}</div><div class="t"><b>Vérification en ligne</b> <span class="src-k">SIRENE</span><br><small>${corps}</small></div>${bouton ? `<div class="imp-sir-acts">${bouton}</div>` : ''}</div>`;
};
const lancerSirene = () => {
  if (SV.actif || !S.csv) return;
  const l = siretsFichier().filter(s => !SIRENE.has(s)); if (!l.length) return;
  Object.assign(SV, { actif: true, fait: 0, total: l.length, stop: false, erreur: null });
  const visible = () => !!document.getElementById('imp-sirene');
  if (visible()) rendre('#imp-sir-stop');
  verifierSirene(l, { arret: () => SV.stop, suivi: (k, n) => { SV.fait = k; const s = C.$('#imp-sir-suivi'); if (s) s.textContent = `${nf(k)} sur ${nf(n)} SIRET vérifiés`; } })
    .catch(err => { SV.erreur = err && err.message ? err.message : 'erreur inconnue'; })
    .then(() => { SV.actif = false; cache = null; if (visible()) rendre('#imp-sirene'); });
};
const vueNettoyageR = () => { const A = analyse(), b = plan().bilan, act = id => S.csv.acts[id] || DEFAUT[id];
  const actives = REGLES.filter(r => A.R[r.id] && A.R[r.id].size), calmes = REGLES.filter(r => !r.src && !(A.R[r.id] && A.R[r.id].size)), importes = b.comptes + b.rev;
  return `<div class="grid nett"><section class="card flush"><div class="bandh pad"><h2>${actives.length ? `${actives.length} vérification${actives.length > 1 ? 's' : ''} à trancher` : 'Rien à nettoyer'}</h2><span class="sub">Comptées sur les ${nf(A.fiches.length)} lignes de ton fichier</span></div>
    ${actives.map(x => { const n = A.R[x.id].size, g = x.id === 'doub' ? A.doub.length : x.id === 'etab' ? A.etab.length : 0;
      return `<div class="regle" id="r-${x.id}"><div class="rn"><b>${nf(n)}</b><small>ligne${n > 1 ? 's' : ''}</small></div><div class="t"><b>${esc(x.l)}</b> <span class="src-k on">${x.src || 'ton fichier'}</span><br><small>${esc(x.x)}${g ? `, en ${nf(g)} groupe${g > 1 ? 's' : ''}` : ''}.</small><br><small>Par exemple : ${esc(exemples(A, x.id))}</small></div>
      <div class="seg" role="radiogroup" aria-label="Que faire : ${esc(x.l)}">${x.acts.map(a => `<button role="radio" aria-checked="${act(x.id) === a}" data-regle="${x.id}" data-act="${a}">${C.icon(ACT[a][1])}<span>${ACT[a][0]}</span></button>`).join('')}</div></div>`; }).join('')}
    ${calmes.length ? `<p class="empty pad">${C.icon('check')}Rien à signaler : ${esc(calmes.map(x => x.l.charAt(0).toLowerCase() + x.l.slice(1)).join(', '))}.</p>` : ''}
    ${carteSirene()}</section>
    <aside class="card res-imp" aria-live="polite"><div class="kl">Comptes importés</div><div class="big">${nf(importes)}<small> sur ${nf(b.lignes)} lignes</small></div>
      ${barres(b, ISSUES)}<p class="sub">${nf(b.contacts)} contact${b.contacts > 1 ? 's' : ''} et ${nf(b.contrats)} contrat${b.contrats > 1 ? 's' : ''}${b.existants ? `, dont une partie pour ${nf(b.existants)} compte${b.existants > 1 ? 's' : ''} existant${b.existants > 1 ? 's' : ''}` : ''}</p>
      <button class="btn pri wide-btn" data-impetape="2"${importes + b.existants ? '' : ' disabled'}>Continuer ${C.icon('fleche')}</button></aside></div>`; };
const choixOwner = () => { const owner = proprietaire(), equipe = D.equipe.filter(u => u.statut === 'actif' || u.id === S.as);
  return `<div class="imp-suivi"><label class="f" for="imp-owner">Importer dans le portefeuille de</label><select id="imp-owner" class="imp-owner">${equipe.map(u => `<option value="${esc(u.id)}"${u.id === owner ? ' selected' : ''}>${esc(u.nom)}${u.id === S.as ? ' (toi)' : ''}</option>`).join('')}</select></div>`; };
const carteGeo = () => { const g = geo || geoEtat(); if (!g || !g.total || C.estDemo()) return '';
  const actif = !!(geo && geo.actif), reste = g.ids.length;
  const etat = actif ? 'En cours' : !reste ? 'Terminée' : !enLigne() ? 'En pause : reprend au retour du réseau' : 'En pause';
  return `<section class="card imp-suivi mt" aria-live="polite"><div class="bandh"><h2>Adresses sur la carte</h2><span class="pill ${actif ? 'teal' : reste ? 'amb' : 'ok'}">${esc(etat)}</span></div>
    <div class="prog on"><i id="imp-geo-barre" style="width:${Math.round((g.total - reste) / g.total * 100)}%"></i></div><p class="sub" id="imp-geo">${esc(texteGeo(g))}</p>
    ${reste ? `<div class="acts">${actif ? '<button class="btn sm" id="imp-geo-pause">Mettre en pause</button>' : `<button class="btn sm" id="imp-geo-reprendre"${enLigne() ? '' : ' disabled'}>Reprendre</button>`}</div>` : ''}</section>`; };
const carteDernier = () => { const d = dernier(); if (!d || !(d.comptes.length + d.contacts.length + d.contrats.length)) return '';
  const le = new Date(d.le).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return `<section class="card mt"><div class="bandh"><h2>Dernier import</h2></div><p class="sub">${esc(d.nom || 'Fichier')}, le ${esc(le)} : ${nf(d.comptes.length)} compte${d.comptes.length > 1 ? 's' : ''}, ${nf(d.contacts.length)} contact${d.contacts.length > 1 ? 's' : ''} et ${nf(d.contrats.length)} contrat${d.contrats.length > 1 ? 's' : ''} créés.</p>
    <div class="acts"><button class="btn" id="imp-annuler">${C.icon('trash')}Annuler cet import</button></div></section>`; };
const vueImportR = () => { const f = S.csv, st = S.impEtat || 'pret', r = f.res;
  if (st === 'fini' && r) { const n = r.comptes + r.rev;
    const lignes = [['comptes', 'Comptes créés'], ['rev', 'Comptes créés, à revoir'], ['completes', 'Comptes existants complétés'], ['contacts', 'Contacts'], ['contrats', 'Contrats'],
      ['fusionnes', 'Lignes fusionnées ou regroupées'], ['ecartes', 'Lignes écartées'], ['equipe', "SIRET déjà suivis dans l'équipe, laissés de côté"], ['erreurs', 'Erreurs']].filter(([k]) => r[k] > 0);
    return `<section class="card import-fin"><div class="okbig">${C.icon('check')}</div><h2>${nf(n)} compte${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''}</h2>
      <p class="sub">${r.rev ? `${nf(r.rev)} portent la mention « À revoir (import) » dans leurs notes. ` : ''}${C.estDemo() ? 'Démonstration : tout reste sur ce poste.' : S.offline ? 'Hors connexion : tout part au retour du réseau.' : "Tout part vers la base de l'équipe."}</p>
      <ul class="issues">${lignes.map(([k, l]) => `<li><i style="--c:${k === 'erreurs' || k === 'ecartes' ? 'var(--bad)' : k === 'rev' ? 'var(--warn)' : 'var(--brand)'}"></i>${esc(l)}<b>${nf(r[k])}</b></li>`).join('')}</ul>
      ${r.erreur ? `<p class="sub">Première erreur : ${esc(r.erreur)}</p>` : ''}
      <div class="acts"><button class="btn pri" data-go="portefeuille">Voir mon portefeuille</button><button class="btn" data-go="contrats">Voir les échéances</button>${dernier() ? `<button class="btn" id="imp-annuler">${C.icon('trash')}Annuler cet import</button>` : ''}</div></section>${carteGeo()}`; }
  const b = plan().bilan, n = b.comptes + b.rev;
  return `<section class="card import-fin"><h2>Prêt à importer ${nf(n)} compte${n > 1 ? 's' : ''}</h2>
    <p class="sub">${nf(b.contacts)} contact${b.contacts > 1 ? 's' : ''} et ${nf(b.contrats)} contrat${b.contrats > 1 ? 's' : ''}${b.existants ? `, dont une partie ajoutée à ${nf(b.existants)} compte${b.existants > 1 ? 's' : ''} existant${b.existants > 1 ? 's' : ''}` : ''}.${b.rev ? ` ${nf(b.rev)} compte${b.rev > 1 ? 's' : ''} à revoir porteront la mention « À revoir (import) » dans leurs notes.` : ''}${C.estDemo() ? '' : ' Les adresses sont ensuite placées sur la carte.'}</p>
    ${C.isAdmin() ? choixOwner() : ''}
    ${!C.estDemo() && !enLigne() ? `<div class="alerte warn">${C.icon('alerte')}<div><b>Hors connexion</b><p>L'import se fait sur ce poste et part au retour du réseau ; les SIRET déjà suivis par un collègue ne peuvent pas être vérifiés avant.</p></div></div>` : ''}
    <div class="prog ${st === 'cours' ? 'on' : ''}"><i style="width:${S.impP || 0}%"></i></div><p class="sub" id="impmsg" role="status">${st === 'cours' ? esc(S.impMsg || '') : ''}</p>
    <div class="acts"><button class="btn pri" id="lancer"${st === 'cours' || !(n + b.existants) ? ' disabled' : ''}>${C.icon('import')}Importer</button><button class="btn" data-impetape="1"${st === 'cours' ? ' disabled' : ''}>Revenir au nettoyage</button></div></section>`; };

// ---------- Vues : exemple de démonstration (fichier d'exemple de la maquette, nombres d'exemple) ----------
const EX = [
  { id: 'doub', l: 'Doublons', x: 'Même nom dans le même code postal, même SIRET ou même téléphone', n: 9, g: 4, src: 'fichier', act: 'fus', acts: ['fus', 'rev', 'gar'] },
  { id: 'ferme', l: 'Établissements fermés', x: 'Radiés ou fermés dans le répertoire SIRENE', n: 64, src: 'exemple', ligne: 1, act: 'sup', acts: ['sup', 'rev'] },
  { id: 'proc', l: 'Procédure collective en cours', x: 'Redressement ou liquidation publié au BODACC', n: 7, src: 'exemple', ligne: 1, act: 'rev', acts: ['sup', 'rev'] },
  { id: 'groupe', l: 'Succursales de grands groupes', x: 'Banques, enseignes, franchises : les achats se décident au siège', n: 31, src: 'exemple', act: 'sup', acts: ['sup', 'rev', 'gar'] },
  { id: 'central', l: 'Administrations aux achats centralisés', x: 'Trésor public, gendarmerie, hôpitaux, CPAM… : achat national ou par marché', n: 18, src: 'exemple', act: 'sup', acts: ['sup', 'rev', 'gar'] },
  { id: 'etab', l: "Plusieurs sites d'une même structure", x: 'Même SIREN : école, médiathèque, ateliers rattachés à la mairie', n: 46, g: 19, src: 'exemple', act: 'reg', acts: ['reg', 'gar'] },
  { id: 'ecole', l: 'Écoles publiques', x: 'Équipées par la mairie, le département ou la région : rattachées au bon acheteur', n: 25, src: 'exemple', act: 'reg', acts: ['reg', 'sup', 'gar'] },
  { id: 'fusion', l: 'Communes fusionnées', x: "Anciennes communes devenues communes déléguées : l'acheteur est la commune nouvelle", n: 6, src: 'exemple', ligne: 1, act: 'fus', acts: ['fus', 'rev'] },
  { id: 'cible', l: 'Hors cible', x: 'SCI, holdings sans salarié, associations sans activité', n: 38, src: 'exemple', act: 'rev', acts: ['sup', 'rev', 'gar'] },
  { id: 'secteur', l: 'Hors de ton secteur', x: 'Code postal rattaché à un autre secteur', n: 22, src: 'exemple', act: 'rea', acts: ['rea', 'gar'] },
  { id: 'collegue', l: 'Déjà suivis par un collègue', x: "Même SIRET dans le portefeuille d'un autre commercial", n: 12, src: 'exemple', act: 'rev', acts: ['rev', 'sup'] },
  { id: 'injoignable', l: 'Injoignables', x: 'Ni téléphone, ni mobile, ni email', n: 41, src: 'exemple', act: 'rev', acts: ['sup', 'rev', 'gar'] },
  { id: 'siret', l: 'SIRET invalides', x: 'Ne passent pas le contrôle : recherchés par nom et adresse', n: 301, src: 'fichier', act: 'rev', acts: ['rev', 'gar'] }
];
// Devenir des lignes selon le choix fait pour chaque règle (une ligne touchée par plusieurs règles n'est comptée qu'une fois).
const bilanEx = () => { const f = D.fichier, r = { importe: 0, fus: 0, rev: 0, rea: 0, sup: 0 };
  EX.forEach(x => { if (x.act === 'gar') return; if (x.act === 'fus' || x.act === 'reg') r.fus += x.n - (x.g || 0); else r[x.act] += x.n; });
  r.importe = f.lignes - r.sup - r.fus; r.comptes = r.importe - r.rev - r.rea; return r; };
const ISSUES_EX = [['comptes', 'Importés', 'var(--brand)'], ['rev', 'Importés, à revoir', 'var(--warn)'], ['rea', 'Réattribués aux collègues', 'var(--brand-line)'], ['fus', 'Fusionnés ou regroupés', 'var(--mute)'], ['sup', 'Écartés', 'var(--bad)']];
const vueColonnesEx = () => { const f = D.fichier, tot = f.familles.reduce((s, x) => s + x[1], 0);
  return `<div class="grid imp"><section class="card flush"><div class="bandh pad"><h2>${f.colonnes.length} colonnes reconnues</h2><label class="check"><input type="checkbox" checked id="modele"> Mémoriser ce modèle</label></div>
    <div class="scroll"><table class="stack"><thead><tr><th>Colonne Excel</th><th>Champ dans Co'Pro</th><th>Ce que fait l'import</th></tr></thead><tbody>
    ${f.colonnes.map(([h, ch, x]) => `<tr><td><b>${esc(h)}</b></td><td><select aria-label="Champ pour ${esc(h)}">${CHAMPS.map(([v, l]) => `<option value="${v}"${v === CLE_DE[ch] ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td><td><small>${esc(x)}</small></td></tr>`).join('')}
    </tbody></table></div></section>
    <section class="card"><div class="bandh"><h2>Types de structures</h2></div><div class="hbars">${f.familles.map(([l, n]) => `<div class="hb" tabindex="0" data-tip="${esc(l)} : ${nf(n)} lignes (${Math.round(n / tot * 100)} %)"><span>${esc(l)}</span><div class="hbt"><i style="width:${n / Math.max(...f.familles.map(x => x[1])) * 100}%"></i></div><b>${nf(n)}</b></div>`).join('')}</div>
      <p class="foot-note">${C.icon('info')}Déduit du code NAF de chaque ligne</p></section></div>
    <div class="acts end"><button class="btn pri" data-impetape="1">Continuer vers le nettoyage ${C.icon('fleche')}</button></div>`; };
const vueNettoyageEx = () => { const b = bilanEx(), f = D.fichier;
  return `<div class="grid nett"><section class="card flush"><div class="bandh pad"><h2>${EX.length} vérifications</h2><span class="sub">${EX.filter(x => x.src === 'fichier').length} comptées sur le fichier, les autres sont des exemples</span></div>
    ${EX.map(x => `<div class="regle" id="r-${x.id}"><div class="rn"><b>${nf(x.n)}</b><small>lignes</small></div><div class="t"><b>${esc(x.l)}</b> <span class="src-k ${x.src === 'fichier' ? 'on' : ''}" tabindex="0" data-tip="${x.src === 'fichier' ? 'Compté sur le fichier' : `Nombre d'exemple${x.ligne ? ' : vérification en ligne (SIRENE, BODACC, code officiel géographique), bientôt dans Co\'Pro' : ''}`}">${x.src === 'fichier' ? 'fichier' : 'exemple'}</span><br><small>${esc(x.x)}${x.g ? `, en ${x.g} groupes` : ''}</small></div>
      <div class="seg" role="radiogroup" aria-label="Que faire : ${esc(x.l)}">${x.acts.map(a => `<button role="radio" aria-checked="${x.act === a}" data-regle="${x.id}" data-act="${a}">${C.icon(ACT[a][1])}<span>${ACT[a][0]}</span></button>`).join('')}</div></div>`).join('')}</section>
    <aside class="card res-imp" aria-live="polite"><div class="kl">Comptes importés</div><div class="big">${nf(b.importe)}<small> sur ${nf(f.lignes)} lignes</small></div>
      ${barres(b, ISSUES_EX)}<button class="btn pri wide-btn" data-impetape="2">Continuer ${C.icon('fleche')}</button></aside></div>`; };
const vueImportEx = () => { const b = bilanEx(), st = S.impEtat || 'pret';
  return `<section class="card import-fin">${st === 'fini' ? `<div class="okbig">${C.icon('check')}</div><h2>${nf(b.importe)} comptes importés</h2><p class="sub">Démonstration : avec ton propre fichier, les comptes, contacts et contrats sont vraiment créés.</p><div class="acts"><button class="btn pri" data-go="portefeuille">Voir mon portefeuille</button><button class="btn" data-go="contrats">Voir les échéances</button></div>`
    : `<h2>Prêt à importer ${nf(b.importe)} comptes</h2><p class="sub">Exemple de démonstration : choisis ton propre fichier pour un vrai import.</p>
    <div class="prog ${st === 'cours' ? 'on' : ''}"><i style="width:${S.impP || 0}%"></i></div><p class="sub" id="impmsg" role="status">${st === 'cours' ? esc(S.impMsg || '') : ''}</p>
    <div class="acts"><button class="btn pri" id="lancer" ${st === 'cours' ? 'disabled' : ''}>${C.icon('import')}Importer</button><button class="btn" data-impetape="1">Revenir au nettoyage</button></div>`}</section>`; };
const simulerExemple = () => { S.impEtat = 'cours'; S.impP = 0; const msgs = ['Lecture des lignes', 'Doublons et règles de nettoyage', 'Création des comptes', 'Contacts et contrats', 'Géolocalisation des adresses'];
  const tick = () => { if (location.hash !== '#import' || S.csv) { S.impEtat = 'fini'; return; } S.impP += 4; S.impMsg = msgs[Math.min(msgs.length - 1, Math.floor(S.impP / 21))] + '…';
    if (S.impP >= 100) { S.impEtat = 'fini'; rendre(); C.toast(`Démonstration : ${nf(bilanEx().importe)} comptes importés (exemple, rien n'est créé)`); return; }
    progres(S.impP, S.impMsg); setTimeout(tick, 90); };
  rendre(); tick(); };

// ---------- Écran ----------
const etapes = ['Colonnes', 'Nettoyage', 'Import'];
const etapeNav = () => `<ol class="stepper">${etapes.map((e, i) => `<li class="${i < S.impEtape ? 'ok' : i === S.impEtape ? 'on' : ''}"><button data-impetape="${i}" ${i > S.impEtape + 1 || S.impEtat === 'cours' ? 'disabled' : ''}><span>${i < S.impEtape ? C.icon('check') : i + 1}</span>${e}</button></li>`).join('')}</ol>`;
const vide = () => `<section class="card"><p class="empty">Choisis l'export Excel (.xlsx) ou CSV de ton portefeuille : Co'Pro reconnaît ses colonnes, puis te propose un nettoyage avant l'import. Le fichier est lu sur ce poste.</p></section>`;
const exemple = () => C.estDemo() && !S.csv && D.fichier.colonnes.length > 0;
S.impEtape = S.impEtape || 0;
C.screens.import = { render() {
  const f = S.csv, ex = exemple(), d = D.fichier;
  const sous = f ? `${esc(f.nom)}, ${nf(f.lignes.length)} lignes, ${nf(f.cols.length)} colonnes` : ex ? `${esc(d.nom)}, ${nf(d.lignes)} lignes (exemple)` : 'Aucun fichier choisi';
  const corps = f ? etapeNav() + [vueColonnesR, vueNettoyageR, vueImportR][S.impEtape]() : ex ? etapeNav() + [vueColonnesEx, vueNettoyageEx, vueImportEx][S.impEtape]() : vide() + carteDernier() + carteGeo();
  return `<div class="head"><div><h1>Import Excel</h1><p>${sous}</p></div>
    <div class="acts"><label class="btn" for="csv" tabindex="0" role="button">${C.icon('upload')}${f || ex ? 'Autre fichier' : 'Choisir un fichier'} .xlsx ou .csv</label><input id="csv" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden></div></div>
  ${corps}`;
} };
const rendre = sel => { const y = window.scrollY; C.render(); const v = document.querySelector('#view > .fade'); if (v) v.classList.remove('fade'); window.scrollTo(0, y); if (sel) { const el = document.querySelector(sel); if (el) el.focus({ preventScroll: true }); } };
const memoriserModele = () => { if (!S.csv || S.csv.modele === false || !pret()) return;
  const m = { ...(St().local.lire(MODELE) || {}) }; S.csv.cols.forEach(([, k], j) => { const h = norm(S.csv.entetes[j]); if (h && !/^colonne \d+$/.test(h)) m[h] = k; });
  St().local.ecrire(MODELE, m).catch(() => null); };

document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('button'); if (!t) return;
  if (t.dataset.impetape) { const n = +t.dataset.impetape; if (S.csv && S.impEtape === 0 && n > 0) memoriserModele(); S.impEtape = n; rendre(); }
  if (t.dataset.regle) { if (S.csv) S.csv.acts[t.dataset.regle] = t.dataset.act; else { const x = EX.find(r => r.id === t.dataset.regle); if (x) x.act = t.dataset.act; }
    rendre(`[data-regle="${t.dataset.regle}"][data-act="${t.dataset.act}"]`); }
  if (t.id === 'lancer') { if (S.csv) executer().catch(err => { S.impEtat = 'pret'; C.rafraichir(); C.toast(err.message); }); else if (exemple()) simulerExemple(); }
  if (t.id === 'imp-annuler') { const d = dernier(); if (!d) return;
    C.modal(`<h2>Annuler le dernier import ?</h2><p class="sub">Les ${nf(d.comptes.length)} comptes, ${nf(d.contacts.length)} contacts et ${nf(d.contrats.length)} contrats créés par l'import du fichier ${esc(d.nom || '')} sont supprimés de Co'Pro, même s'ils ont été modifiés depuis. Les comptes qui existaient avant ne bougent pas.</p>
      <p class="sub" id="imp-annuler-suivi" role="status"></p><div class="acts"><button class="btn pri imp-danger" id="imp-annuler-ok">${C.icon('trash')}Annuler l'import</button><button class="btn" data-close>Garder</button></div>`); }
  if (t.id === 'imp-annuler-ok') { t.disabled = true;
    annulerImport((k, n) => { const s = C.$('#imp-annuler-suivi'); if (s) s.textContent = `Suppression : ${nf(k)} sur ${nf(n)}`; })
      .then(r => { C.close(); rendre(); if (r) C.toast(`Import annulé : ${nf(r.supprimes)} ligne${r.supprimes > 1 ? 's' : ''} supprimée${r.supprimes > 1 ? 's' : ''}${r.erreurs ? `, ${nf(r.erreurs)} refusée${r.erreurs > 1 ? 's' : ''}` : ''}`); })
      .catch(err => { t.disabled = false; C.toast(err.message); }); }
  if (t.id === 'imp-geo-pause' && geo) { geo.actif = false; setTimeout(() => C.rafraichir(), 300); }
  if (t.id === 'imp-geo-reprendre') { geo = null; geolocaliser(); }
  if (t.id === 'imp-sir') lancerSirene();
  if (t.id === 'imp-sir-stop') { SV.stop = true; t.disabled = true; t.textContent = 'Arrêt…'; }
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('label[for=csv]')) { e.preventDefault(); C.$('#csv').click(); } });
// Fichier choisi : lu sur ce poste. L'en-tête est la première ligne remplie de la première feuille non vide.
const remplie = l => l.some(v => texte(v) !== '');
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset && el.dataset.impcol != null && S.csv && S.impEtat !== 'cours') { S.csv.cols[+el.dataset.impcol][1] = el.value; S.csv.v++; rendre(`[data-impcol="${el.dataset.impcol}"]`); return; }
  if (el.id === 'modele' && S.csv) { S.csv.modele = el.checked; return; }
  if (el.id === 'imp-owner' && S.csv) { S.csv.owner = el.value; return; }
  if (el.id !== 'csv' || !el.files[0]) return;
  const file = el.files[0]; el.value = '';
  if (S.impEtat === 'cours') { C.toast("Attends la fin de l'import en cours"); return; }
  try {
    const { feuilles } = await window.Xlsx.lire(await file.arrayBuffer(), file.name);
    const fe = feuilles.find(x => x.lignes.some(remplie)); if (!fe) { C.toast('Ce fichier ne contient aucune ligne'); return; }
    const h = fe.lignes.findIndex(remplie), numeros = [], lignes = [];
    fe.lignes.forEach((l, k) => { if (k > h && remplie(l)) { lignes.push(l); numeros.push(k + 1); } });
    if (!lignes.length) { C.toast("Ce fichier n'a qu'une ligne d'en-tête"); return; }
    if (lignes.length > MAX_LIGNES) { C.toast(`Fichier trop long : ${nf(MAX_LIGNES)} lignes au plus par import`); return; }
    const larg = lignes.reduce((m, l) => Math.max(m, l.length), fe.lignes[h].length);
    const entetes = Array.from({ length: larg }, (_, j) => texte(fe.lignes[h][j]));
    const cols = entetes.map((t, j) => [t || `Colonne ${j + 1}`, lignes.some(l => texte(l[j])) ? devine(t, lignes.map(l => l[j])) : 'ignore']);
    S.csv = { nom: file.name, entetes, cols, lignes, numeros, acts: {}, v: 1, modele: true, owner: S.as, res: null };
    S.impEtape = 0; S.impEtat = 'pret'; S.impP = 0; S.impMsg = ''; rendre();
  } catch (err) { C.toast(err.message); }
});

// Pour les tests (tests-tournee.js).
C.importer = { devine, analyser, planifier, verifierSirene, sirene: SIRENE, lancer: executer, annuler: annulerImport, lireDate: date, telephone: tel, siretValide: siretOk, contact: contactDe, metiers: metiersDe };
}
