// Vue : l'objet D lu par les écrans de la maquette, reconstruit à partir des lignes du Store.
// Même forme que dans la maquette (libellés français, dates relatives { j }, positions x, y sur la carte).
// D est modifié sur place (les écrans gardent la même référence) ; chaque objet garde sa ligne dans _ligne.
{
const O = window.Outils;

// ---------- Libellés ----------
const TYPES = { mairie: 'Mairie', intercommunalite: 'Intercommunalité', syndicat: 'Syndicat', ehpad: 'EHPAD', entreprise: 'Entreprise',
  action_sociale: 'Action sociale', association: 'Association', etablissement_public: 'Établissement public', autre: 'Autre' };
const STATUTS = { suspect: 'Suspect', prospect: 'Prospect', client: 'Client' };
// Les mobiles sont rangés avec la téléphonie : les écrans ont quatre métiers.
const METIERS = { copieurs: 'Copieurs', telephonie: 'Téléphonie', mobile: 'Téléphonie', internet: 'Internet', informatique: 'Informatique', autre: 'Autre' };
const ETAPES = { decouverte: 'Découverte', etude_audit: 'Étude / audit', proposition: 'Proposition', negociation: 'Négociation', gagne: 'Gagné' };
const INTERACTIONS = { appel: 'Appel', email: 'Email', rdv: 'RDV', visite: 'Visite', salon: 'Salon', courrier: 'Courrier', note: 'Note' };
const ROLES = { admin: 'Admin', directeur: 'Directeur', commercial: 'Commercial' };
const STATUTS_PROFIL = { actif: 'actif', en_attente: 'en attente', suspendu: 'bloqué' };
const SOURCES_MARCHE = { boamp: 'BOAMP', decp: 'DECP', profil_acheteur: "Profil d'acheteur", autre: 'Autre' };
const JOURS = { dim: 0, lun: 1, mar: 2, mer: 3, jeu: 4, ven: 5, sam: 6 };
const PAGE_TOURNEE = 'https://coproapp.github.io/copro-tournee/';

const num = v => (v === null || v === undefined || v === '' || !isFinite(+v) ? null : +v);
const temps = s => { const d = O.lireDate(s); return d ? d.getTime() : 0; };
const eur = n => Math.round(n).toLocaleString('fr-FR') + ' €';
const hote = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const minutes = h => { const m = /^(\d{1,2}):(\d{2})/.exec(String(h || '')); return m ? +m[1] * 60 + +m[2] : null; };

// ---------- Squelette ----------
const fichierVide = () => ({ nom: '', lignes: 0, prospects: 0, clients: 0, fin18: 0, depassees: 0, colonnes: [], familles: [] });
const lieu = (nom, v, adresseParDefaut) => {
  v = v || {};
  const adr = [v.adresse, [v.cp, v.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return { nom: v.nom || nom, ville: v.ville || '', cp: v.cp || '', adresse: adr || adresseParDefaut, lat: num(v.lat), lon: num(v.lon), x: null, y: null };
};
const D = window.D = {
  equipe: [], comptes: [], rdv: [], relances: [], marches: [], opps: [], adresses: [],
  agence: lieu('Agence', null, "Adresse de l'agence à régler dans Administration"),
  domicile: lieu('Domicile', null, 'Adresse à régler dans Mon compte'),
  etapes: [['Découverte', 0.1], ['Étude / audit', 0.25], ['Proposition', 0.5], ['Négociation', 0.75], ['Gagné', 1]],
  fichier: fichierVide(), marge: {}, activite: {}, signaux: [], analyses: {}, simu: {},
  ia: { budget: 30, mois: [0, 0, 0, 0, 0, 0], unite: '€' }, tournee: null, pageTournee: PAGE_TOURNEE
};

// ---------- Carte schématique (1000 × 640) ----------
// Projection fixe de la maquette tant que tous les lieux y tiennent (données de démonstration),
// sinon la carte s'ajuste sur les lieux connus, à la même échelle sur les deux axes.
const FIXE = { lat0: 48.42, lon0: 6.18, dLat: 0.36, dLon: 0.72 };
let proj = { ...FIXE };
const RAD = Math.PI / 180;
const ajuster = pts => {
  const ok = pts.filter(p => p && p.lat != null && p.lon != null);
  const dedans = p => { const x = (p.lon - FIXE.lon0) / FIXE.dLon, y = (FIXE.lat0 - p.lat) / FIXE.dLat; return x >= 0 && x <= 1 && y >= 0 && y <= 1; };
  if (!ok.length || ok.every(dedans)) { proj = { ...FIXE }; return; }
  const la = ok.map(p => p.lat), lo = ok.map(p => p.lon);
  const la0 = Math.min(...la), la1 = Math.max(...la), lo0 = Math.min(...lo), lo1 = Math.max(...lo), k = Math.cos((la0 + la1) / 2 * RAD);
  let dLat = Math.max(la1 - la0, 0.02) * 1.16, dLon = Math.max(lo1 - lo0, 0.02) * 1.16;
  if (dLon * k / 1000 > dLat / 640) dLat = dLon * k * 640 / 1000; else dLon = dLat / k * 1000 / 640;
  proj = { lat0: (la0 + la1) / 2 + dLat / 2, lon0: (lo0 + lo1) / 2 - dLon / 2, dLat, dLon };
};
const placer = p => { if (!p) return; const ok = p.lat != null && p.lon != null;
  p.x = ok ? Math.round((p.lon - proj.lon0) / proj.dLon * 1000) : null; p.y = ok ? Math.round((proj.lat0 - p.lat) / proj.dLat * 640) : null; };
// Distance routière estimée : à vol d'oiseau × 1,3 (0 si une position manque).
const distance = (a, b) => {
  if (!a || !b || a.lat == null || a.lon == null || b.lat == null || b.lon == null) return 0;
  const dLa = (b.lat - a.lat) * RAD, dLo = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))) * 1.3;
};
// Kilomètres (routiers) pour une unité de la carte, en largeur.
const kmParUnite = () => proj.dLon / 1000 * 111.32 * Math.cos((proj.lat0 - proj.dLat / 2) * RAD) * 1.3;

// ---------- Lignes -> objets des écrans ----------
const taille = l => {
  if (l.population != null) return `${Number(l.population).toLocaleString('fr-FR')} hab.`;
  const e = String(l.effectif || '').trim();
  if (!e) return 'taille inconnue';
  return /^\d+$/.test(e) ? `${e} salarié${+e > 1 ? 's' : ''}` : e;
};
// { lun: [[510, 720], [840, 1020]] } -> { 1: [510, 1020] } : première ouverture et dernière fermeture du jour.
const ouverture = h => {
  if (!h || typeof h !== 'object') return null;
  const o = {};
  Object.entries(h).forEach(([j, plages]) => {
    const k = JOURS[j]; if (k === undefined || !Array.isArray(plages)) return;
    const ok = plages.filter(p => Array.isArray(p) && p.length === 2 && isFinite(p[0]) && isFinite(p[1]));
    if (ok.length) o[k] = [Math.min(...ok.map(p => +p[0])), Math.max(...ok.map(p => +p[1]))];
  });
  return Object.keys(o).length ? o : null;
};
const contact = k => ({ id: String(k.id), civ: k.civilite || '', nom: [k.prenom, k.nom].filter(Boolean).join(' '), fonction: k.fonction || '',
  tel: k.telephone || k.mobile || '', mobile: k.mobile || '', email: k.email || '', principal: !!k.principal, _ligne: k });
const contrat = k => ({ id: String(k.id), type: METIERS[k.metier] || 'Autre', prestataire: k.est_notre_contrat ? 'Nous' : (k.prestataire || 'Prestataire inconnu'),
  detail: k.detail || '', fin: k.fin ? { j: O.joursEntre(k.fin) } : null, source: k.source || '', _ligne: k });
const echange = i => ({ id: String(i.id), d: { j: O.joursEntre(i.date_interaction) }, t: INTERACTIONS[i.type] || 'Note',
  x: i.texte || (i.reponses ? 'Fiche de prospection remplie' : ''), _ligne: i });
const parCompte = (lignes, tri) => {
  const m = new Map();
  lignes.forEach(l => { const k = String(l.compte_id); if (!m.has(k)) m.set(k, []); m.get(k).push(l); });
  if (tri) m.forEach(v => v.sort(tri));
  return m;
};

function construire({ utilisateurId } = {}) {
  const St = window.Store;
  if (!St || !St.pret) return D;
  const L = t => St.lignes(t);
  const moi = utilisateurId ? String(utilisateurId) : null;
  const demo = St.mode !== 'production';
  const X = demo && window.Demo && window.Demo.extras ? window.Demo.extras() : null;
  const param = cle => { const l = St.ligne('parametres', cle); return l && !l.deleted_at ? l.valeur : null; };

  // Équipe. Double authentification : true (activée), false (à activer), 'requise' (administrateur ou vue d'équipe dont l'état
  // n'est pas lisible d'ici : le serveur l'exige pour ses droits), null (non requise pour un commercial).
  const profils = L('profils');
  const mfaDe = p => X ? !!X.mfa[p.id] : !(window.Copro.mfaExigee && window.Copro.mfaExigee(p)) ? null
    : String(p.id) === moi && window.Supa ? window.Supa.niveau() === 'aal2' : 'requise';
  D.equipe = profils.map(p => ({ id: String(p.id), nom: p.nom_complet || p.email || 'Sans nom', role: ROLES[p.role] || 'Commercial', secteur: p.secteur || 'non défini',
    statut: STATUTS_PROFIL[p.statut] || 'en attente', mfa: mfaDe(p), email: p.email || '', _ligne: p }));
  if (!demo) D.equipe.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const profilMoi = profils.find(p => String(p.id) === moi) || null;

  // Comptes et ce qui s'y rattache
  const contacts = parCompte(L('contacts'), (a, b) => (b.principal - a.principal) || temps(a.created_at) - temps(b.created_at));
  const contrats = parCompte(L('contrats'), (a, b) => (a.fin ? temps(a.fin) : Infinity) - (b.fin ? temps(b.fin) : Infinity));
  const histos = parCompte(L('interactions'), (a, b) => temps(a.date_interaction) - temps(b.date_interaction));
  D.comptes = L('comptes').map(l => {
    const id = String(l.id), ville = l.ville || '', cp = l.code_postal || '';
    return { id, nom: l.nom, type: TYPES[l.type] || 'Autre', statut: STATUTS[l.statut] || 'Prospect', taille: taille(l), ville, cp,
      adresse: [l.adresse, [cp, ville].filter(Boolean).join(' ')].filter(Boolean).join(', '), lat: num(l.lat), lon: num(l.lon), x: null, y: null,
      owner: l.owner ? String(l.owner) : null, tel: l.telephone || '', horaires: l.horaires || '', ouv: ouverture(l.horaires_ouverture),
      email: l.email || '', site: l.site_web || '', siret: l.siret || null, npc: !!l.ne_pas_contacter, npcMotif: l.ne_pas_contacter_motif || '',
      contacts: (contacts.get(id) || []).map(contact), contrats: (contrats.get(id) || []).map(contrat), histo: (histos.get(id) || []).map(echange), _ligne: l };
  });
  if (!demo) D.comptes.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const comptes = new Map(D.comptes.map(c => [c.id, c]));
  const visible = id => comptes.has(String(id));

  // Lieux : agence (paramètre commun), domicile et adresses (réglages du poste, jamais envoyés)
  D.agence = lieu('Agence', param('agence'), "Adresse de l'agence à régler dans Administration");
  D.domicile = lieu('Domicile', St.local.lire('domicile'), 'Adresse à régler dans Mon compte');
  D.adresses = (St.local.lire('adresses') || []).map(a => ({ id: String(a.id), nom: a.nom || a.adresse || 'Adresse', cp: a.cp || '', ville: a.ville || '', lat: num(a.lat), lon: num(a.lon), x: null, y: null }));
  ajuster([...D.comptes, D.agence, D.domicile, ...D.adresses]);
  [...D.comptes, D.agence, D.domicile, ...D.adresses].forEach(placer);

  // Rendez-vous du jour (les miens), relances à faire
  const auj = O.jourISO();
  const aMoi = (compteId, auteur) => { const c = comptes.get(String(compteId)); return !moi || (c && c.owner === moi) || String(auteur || '') === moi; };
  D.rdv = L('rdv').filter(r => r.statut !== 'annule' && r.statut !== 'reporte' && visible(r.compte_id) && O.lireDate(r.debut) && O.jourISO(O.lireDate(r.debut)) === auj && aMoi(r.compte_id, r.created_by))
    .sort((a, b) => temps(a.debut) - temps(b.debut))
    .map(r => ({ id: String(r.id), h: O.hhmm(O.minutesDuJour(r.debut)), compte: String(r.compte_id), objet: r.objet || 'Rendez-vous', duree: r.duree_minutes || 60, _ligne: r }));
  D.relances = L('relances').filter(r => !r.faite && visible(r.compte_id)).sort((a, b) => temps(a.echeance) - temps(b.echeance))
    .map(r => ({ id: String(r.id), compte: String(r.compte_id), quand: { j: O.joursEntre(r.echeance) }, x: r.motif, _ligne: r }));

  // Marchés ouverts, rattachés à un compte par SIRET ou par nom
  const parSiret = new Map(), parNom = new Map();
  // Par le nom : « COMMUNE DE VITTEL », « Mairie de Vittel » et « Vittel » se rejoignent.
  const cleNom = s => O.norm(s).replace(/^(mairie|commune|ville) (de la |de l |du |des |de |d )?/, '');
  D.comptes.forEach(c => { if (c.siret) parSiret.set(c.siret, c.id); parNom.set(cleNom(c.nom), c.id); });
  // Sinon, le compte choisi dans ma réponse à l'appel d'offres (écran Marchés publics).
  const parReponse = new Map(L('marches_reponses').filter(r => r.compte_id && (!moi || String(r.owner) === moi) && comptes.has(String(r.compte_id)))
    .map(r => [String(r.marche_id), String(r.compte_id)]));
  const maintenant = Date.now();
  D.marches = L('marches').filter(m => m.date_limite && temps(m.date_limite) >= maintenant).sort((a, b) => temps(a.date_limite) - temps(b.date_limite)).map(m => {
    const det = m.details && typeof m.details === 'object' ? m.details : {};
    const lie = (m.acheteur_siret && parSiret.get(m.acheteur_siret)) || (m.acheteur_nom && parNom.get(cleNom(m.acheteur_nom))) || parReponse.get(String(m.id)) || null;
    return { id: String(m.id), titre: m.titre, acheteur: m.acheteur_nom || 'Acheteur inconnu', type: m.type_procedure || 'Procédure non précisée',
      limite: { j: Math.max(0, O.joursEntre(m.date_limite)) }, estim: det.estimation || (m.montant_estime != null ? eur(m.montant_estime) + ' HT' : 'montant non communiqué'),
      metier: METIERS[m.metier] || 'Autre', source: SOURCES_MARCHE[m.source] || 'Autre', lie, url: m.url || null, _ligne: m };
  });

  // Affaires (les perdues ne sont pas affichées) : le commercial est celui du compte
  D.opps = L('opportunites').filter(o => o.etape !== 'perdu' && visible(o.compte_id)).sort((a, b) => temps(a.created_at) - temps(b.created_at))
    .map(o => ({ id: String(o.id), compte: String(o.compte_id), metier: METIERS[o.metier] || 'Autre', titre: o.titre, montant: Number(o.montant) || 0,
      etape: ETAPES[o.etape] || 'Découverte', owner: comptes.get(String(o.compte_id)).owner, marge: num(o.marge), _ligne: o }));

  // Analyses IA : la plus récente de chaque compte, remise sous la forme de la maquette
  D.analyses = {};
  L('analyses_ia').filter(a => a.compte_id && visible(a.compte_id)).sort((a, b) => temps(b.created_at) - temps(a.created_at)).forEach(a => {
    const k = String(a.compte_id); if (D.analyses[k]) return;
    const c = a.contenu || {}, idt = c.identite || {}, sources = Array.isArray(a.sources) ? a.sources : [];
    const src = n => { const s = sources.find(x => x.numero === n); return s ? (s.titre || hote(s.url) || `Source ${n}`) : 'Source publique'; };
    D.analyses[k] = {
      verdict: c.resume || '',
      identite: [...(idt.activite ? [['Activité', idt.activite]] : []), ...(idt.siren ? [['SIREN', idt.siren]] : []), ...(c.chiffres_cles || []).map(x => [x.libelle, x.valeur])].slice(0, 8),
      signaux: (c.signaux || []).map(s => ({ x: s.titre, src: src((s.sources || [])[0]) })),
      angles: (c.angles || []).map(x => [METIERS[x.metier] || 'Autre', Math.max(0, Math.min(100, Number(x.score) || 0)), x.argument || '']),
      questions: c.questions || [], decideurs: c.decideurs || [], vigilance: c.vigilance || [],
      sources: sources.length, cout: X && X.cout[k] != null ? X.cout[k] : null, j: O.joursEntre(a.created_at), _ligne: a };
  });

  // Simulations : la plus récente de chaque compte
  D.simu = {};
  L('simulations').filter(s => visible(s.compte_id)).sort((a, b) => temps(b.updated_at) - temps(a.updated_at)).forEach(s => {
    const k = String(s.compte_id); if (D.simu[k]) return;
    const sa = s.situation_actuelle || {};
    D.simu[k] = { id: String(s.id), docs: sa.docs || [], actuel: sa.actuel || [], volumes: sa.volumes || { nb: 0, coul: 0 }, offre: s.offre || {}, _ligne: s };
    if (X && X.simuPlus[k]) D.simu[k].plus = X.simuPlus[k];
  });

  // Marge et activité : par commercial (et pour soi)
  const ids = new Set(D.equipe.filter(u => u.role === 'Commercial' && u.statut === 'actif').map(u => u.id));
  if (moi && (!ids.size || !profilMoi || profilMoi.role !== 'admin')) ids.add(moi);
  if (X) { D.marge = X.marge; D.activite = X.activite; } else {
    const objectifs = param('objectifs') || {}, objectif = id => Number(objectifs[id] != null ? objectifs[id] : objectifs.defaut != null ? objectifs.defaut : 10000) || 10000;
    const now = new Date(), moisDe = d => 11 - ((now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth());
    const lundi = d => { const x = O.midi(d); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
    const l0 = lundi(now), semaine = s => { const d = O.lireDate(s); return d ? 7 - Math.round((l0 - lundi(d)) / (7 * 864e5)) : -1; };
    const marge = {}, act = {};
    ids.forEach(id => { marge[id] = { objectif: objectif(id), mois: new Array(12).fill(0) }; act[id] = { rdv: new Array(8).fill(0), fiches: new Array(8).fill(0), km: new Array(8).fill(0) }; });
    L('opportunites').filter(o => o.etape === 'gagne').forEach(o => {
      const c = comptes.get(String(o.compte_id)), u = (c && c.owner) || String(o.created_by || ''), d = O.lireDate(o.date_signature_prevue || o.updated_at);
      const i = d ? moisDe(d) : -1; if (marge[u] && i >= 0 && i <= 11) marge[u].mois[i] += Number(o.marge) || 0;
    });
    L('rdv').filter(r => r.statut !== 'annule' && r.statut !== 'reporte').forEach(r => {
      const c = comptes.get(String(r.compte_id)), u = r.created_by ? String(r.created_by) : c && c.owner, i = semaine(r.debut);
      if (act[u] && i >= 0 && i <= 7) act[u].rdv[i]++;
    });
    L('interactions').filter(x => x.reponses).forEach(x => { const u = String(x.created_by || ''), i = semaine(x.date_interaction); if (act[u] && i >= 0 && i <= 7) act[u].fiches[i]++; });
    L('tournees').forEach(t => { const u = String(t.owner), i = semaine(t.date_tournee); if (act[u] && i >= 0 && i <= 7) act[u].km[i] += Math.round(longueur(t, u === moi)); });
    D.marge = marge; D.activite = act;
  }

  // Ce qui a bougé : signaux des analyses du dernier mois
  D.signaux = X ? X.signaux : Object.entries(D.analyses).filter(([, a]) => a.j >= -30)
    .flatMap(([k, a]) => a.signaux.slice(0, 2).map(s => ({ compte: k, x: s.x, src: s.src, j: Math.min(0, a.j), m: (a.angles[0] || ['Autre'])[0] })))
    .sort((a, b) => b.j - a.j).slice(0, 8);

  // Fichier Excel : l'exemple en démonstration ; sinon les fins de contrat connues
  if (X) D.fichier = X.fichier; else {
    const fins = L('contrats').filter(k => k.fin && visible(k.compte_id)).map(k => O.joursEntre(k.fin));
    D.fichier = { ...fichierVide(), fin18: fins.filter(j => j >= 0 && j <= 548).length, depassees: fins.filter(j => j < 0).length };
  }

  // Assistant IA : plafond (profil, sinon paramètre « ia », sinon 30) et dépense du mois (en dollars, comme les prix d'Anthropic)
  if (X) D.ia = { ...X.ia, unite: '€' }; else {
    const p = param('ia') || {}, conso = St.local.lire('ia_conso'), mois = new Array(6).fill(0);
    if (conso && conso.mois === auj.slice(0, 7)) mois[5] = Math.round((Number(conso.usd) || 0) * 100) / 100;
    const budget = profilMoi && profilMoi.quota_ia_mensuel_usd != null ? Number(profilMoi.quota_ia_mensuel_usd) : p.quota_mensuel_usd != null ? Number(p.quota_mensuel_usd) : 30;
    D.ia = { budget, mois, unite: '$' };
  }

  // Tournée de demain (la mienne)
  const demain = O.midi(); demain.setDate(demain.getDate() + 1);
  const tr = L('tournees').filter(t => String(t.owner) === moi && t.date_tournee === O.jourISO(demain)).sort((a, b) => temps(b.updated_at) - temps(a.updated_at))[0];
  const dep = tr && tr.depart && typeof tr.depart === 'object' ? tr.depart : {};
  D.tournee = tr ? { id: String(tr.id), date: tr.date_tournee, sel: (Array.isArray(tr.arrets) ? tr.arrets : []).map(a => String(a.compte_id)).filter(visible),
    dep: dep.lieu || 'agence', arr: dep.arrivee || dep.lieu || 'agence', h: minutes(dep.heure) != null ? minutes(dep.heure) : 8 * 60 + 45, _ligne: tr } : null;
  const page = param('page_tournee_url');
  D.pageTournee = typeof page === 'string' && /^https:\/\//.test(page) ? page : PAGE_TOURNEE;
  return D;

  // Longueur d'une tournée enregistrée (départ, arrêts, arrivée), en km routiers estimés.
  function longueur(t, aMoi) {
    const d = t.depart && typeof t.depart === 'object' ? t.depart : {};
    const pt = id => id === 'agence' ? D.agence : id === 'domicile' ? (aMoi ? D.domicile : null) : comptes.get(String(id)) || D.adresses.find(a => a.id === id) || null;
    const pts = [d.lieu || 'agence', ...(Array.isArray(t.arrets) ? t.arrets : []).map(a => a.compte_id), d.arrivee || d.lieu || 'agence'].map(pt).filter(p => p && p.lat != null);
    let s = 0; for (let i = 1; i < pts.length; i++) s += distance(pts[i - 1], pts[i]);
    return s;
  }
}

// Déconnexion : plus rien de l'utilisateur précédent en mémoire.
const vider = () => {
  Object.assign(D, { equipe: [], comptes: [], rdv: [], relances: [], marches: [], opps: [], adresses: [], fichier: fichierVide(), marge: {}, activite: {},
    signaux: [], analyses: {}, simu: {}, ia: { budget: 30, mois: [0, 0, 0, 0, 0, 0], unite: '€' }, tournee: null, pageTournee: PAGE_TOURNEE,
    agence: lieu('Agence', null, "Adresse de l'agence à régler dans Administration"), domicile: lieu('Domicile', null, 'Adresse à régler dans Mon compte') });
  proj = { ...FIXE };
};

// Code de la base à partir d'un libellé des écrans (pour les enregistrements à venir).
const code = (table, libelle) => { const t = { type: TYPES, statut: STATUTS, metier: METIERS, etape: ETAPES, interaction: INTERACTIONS }[table] || {};
  return Object.keys(t).find(k => t[k] === libelle) || null; };

window.Vue = { construire, vider, distance, kmParUnite, code, LIBELLES: { TYPES, STATUTS, METIERS, ETAPES, INTERACTIONS, ROLES } };
}
