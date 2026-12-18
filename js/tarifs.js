// Import des tarifs (administrateur, double authentification validée) dans le catalogue de la base.
// Copro.tarifs.ouvrirImport() : fenêtre d'import (appelée par l'administration et par le simulateur).
// Fichiers lus : les classeurs TARIFS de l'équipe (copieurs avec options et taux de location, téléphonie avec
// Yeastar et 3CX, informatique, prestations informatiques, matériel d'occasion), les catalogues constructeurs (tarif
// Ricoh par modèle avec ses options, catalogue Epson, catalogue des solutions Ricoh, tarif HP par quantité et Care
// Packs) et le modèle Co'Pro (.xlsx, .xlsb ou .csv).
// Chaque fichier donne un plan (analyser) ; l'aperçu compare le plan à la base ; la confirmation écrit par lots
// (appliquer) : produits, paliers, options compatibles, règles, grilles de location et tranches.
// Identifiants déterministes (même produit, même identifiant d'un import à l'autre). Un nouvel import d'une même
// source remplace la précédente : ce qui n'y est plus est retiré (suppression douce). Le modèle Co'Pro remplace tout.
// API : ouvrirImport(), analyser(classeur, nomFichier) -> plan, preparer(plans) -> { ecritures, suppressions, stats },
// appliquer(plans, { surProgres }) -> stats, verifierFichier(nom, octets) -> message | null, modeleXlsx(donnees) -> octets.
{
const O = window.Outils, esc = O.esc, norm = O.norm;
const St = () => window.Store;
const C = () => window.Copro;

// ---------- Outils ----------
const txt = v => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const prix = v => {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v == null ? '' : v).replace(/[\s  ]/g, '').replace(/€|euros?/gi, '').replace(/ht$/i, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  return /^\d+([.,]\d+)?$/.test(s) ? parseFloat(s.replace(',', '.')) : null;
};
const inclus = v => /^inclus/i.test(txt(v));
const rd = (v, d = 2) => (v == null || !isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const slug = s => norm(s).replace(/ /g, '-').slice(0, 90);
const phrase = s => { s = txt(s); return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s; };
const ligneDe = (L, r) => L[r] || [];
const FAMILLES = ['copieur', 'option_copieur', 'traceur', 'videoprojecteur', 'ipbx', 'licence_annuelle', 'poste_fixe', 'dect', 'casque', 'centrex_utilisateur', 'canal_trunk_sip',
  'numeros', 'fibre', 'routeur', 'forfait_mobile', 'service_informatique', 'nas', 'pare_feu', 'microsoft_365', 'materiel_occasion'];
const NOM_FAMILLE = { copieur: 'Copieurs', option_copieur: 'Options et services copieurs', traceur: 'Traceurs', videoprojecteur: 'Vidéoprojecteurs', ipbx: 'Standards', licence_annuelle: 'Licences',
  poste_fixe: 'Postes fixes', dect: 'Postes sans fil', casque: 'Casques', centrex_utilisateur: 'Centrex', canal_trunk_sip: 'Trunk SIP', numeros: 'Numéros', fibre: 'Fibre', routeur: 'Routeurs',
  forfait_mobile: 'Forfaits mobiles', service_informatique: 'Services', nas: 'Stockage', pare_feu: 'Pare-feu', microsoft_365: 'Microsoft 365', materiel_occasion: 'Occasion' };
const SOURCES = { modele: "Modèle Co'Pro", tarifs_copieurs: 'Tarifs copieurs', tarifs_telephonie: 'Tarifs téléphonie', tarifs_informatique: 'Tarifs informatique',
  presta_informatique: 'Prestations informatiques', occasion: "Matériel d'occasion", grilles: 'Taux de location',
  catalogue_ricoh: 'Catalogue Ricoh', catalogue_epson: 'Catalogue Epson', solutions_ricoh: 'Solutions Ricoh', catalogue_hp: 'Catalogue HP' };

// ---------- Plan ----------
// index : produits par « famille|référence » ; cles : options déjà reliées ; apres : étapes après la lecture de toutes les feuilles.
const nouveauPlan = fichier => ({ fichier, source: null, produits: [], paliers: [], compat: [], regles: [], grilles: [], avertissements: [], infos: [], genres: new Set(),
  index: new Map(), cles: new Set(), apres: [] });
const indexDe = plan => plan.index || (plan.index = new Map(plan.produits.map(p => [`${p.famille}|${p.reference}`, p])));
const memes = (a, b) => { const v = (x, k) => (x[k] == null ? (k === 'periodicite' ? 'unique' : null) : x[k]); return ['pa', 'pv', 'fas_pa', 'fas_pv', 'periodicite'].every(k => v(a, k) === v(b, k)); };
const produit = (plan, p) => {
  p.libelle = txt(p.libelle).slice(0, 300); if (!p.libelle) return null;
  p.reference = txt(p.reference || slug(p.libelle)).slice(0, 120);
  ['pa', 'pv', 'fas_pa', 'fas_pv'].forEach(k => { if (p[k] != null && !(p[k] >= 0)) { plan.avertissements.push(`« ${p.libelle} » : prix négatif ou illisible ignoré`); p[k] = null; } else if (p[k] != null) p[k] = rd(p[k], 4); });
  const I = indexDe(plan), ex = I.get(`${p.famille}|${p.reference}`);
  if (ex) {
    if (memes(ex, p)) return ex;
    let i = 2; while (I.has(`${p.famille}|${p.reference}-${i}`)) i++;
    plan.avertissements.push(`« ${p.libelle} » apparaît plusieurs fois avec des prix différents : chaque ligne est gardée`);
    p.reference += '-' + i; p.libelle = `${p.libelle} (${i})`;
  }
  p.periodicite = p.periodicite || 'unique'; p.attributs = p.attributs || {};
  plan.produits.push(p); I.set(`${p.famille}|${p.reference}`, p); return p;
};
const compat = (plan, modele, option, pa, pv) => { if (!modele || !option) return;
  const k = `${modele.famille}|${modele.reference}|${option.famille}|${option.reference}`, cles = plan.cles || (plan.cles = new Set()); if (cles.has(k)) return; cles.add(k);
  plan.compat.push({ modele: [modele.famille, modele.reference], option: [option.famille, option.reference], pa: pa == null ? null : rd(pa, 4), pv: rd(pv || 0, 4) }); };

// ---------- Taux de location ----------
const bornes = lab => { const n = s => +s.replace(/ /g, '');
  let m = lab.match(/de ([\d ]+?) (?:eur )?a ([\d ]+)/); if (m) return { min: n(m[1]), max: n(m[2]) };
  m = lab.match(/(?:a partir de|plus de|au dela de|superieur a) ([\d ]+)/); if (m) return { min: n(m[1]), max: null };
  m = lab.match(/(?:jusqu a|moins de|inferieur a) ([\d ]+)/); if (m) return { min: 0, max: n(m[1]) };
  return null; };
const lireTaux = (f, plan) => {
  const L = f.lignes; let majoration = 1.02;
  L.forEach(l => (l || []).forEach(v => { const m = norm(v).match(/coefficient (\d+) (\d+) pour paiement/); if (m) majoration = parseFloat(`${m[1]}.${m[2]}`); }));
  L.forEach((l, r) => (l || []).forEach((v, c) => {
    if (norm(v) !== 'montant ht') return;
    const durees = [];
    for (let j = c + 1; j < l.length; j++) { const t = norm(l[j]); if (t === 'montant ht') break; const m = t.match(/^(\d+) ?t$/); if (m) durees.push([j, +m[1]]); }
    if (!durees.length) return;
    const tranches = [];
    for (let i = r + 1; i < L.length; i++) {
      const lab = norm(ligneDe(L, i)[c]); if (!lab) { if (tranches.length) break; continue; }
      const b = bornes(lab); if (!b) break;
      durees.forEach(([j, d]) => { const k = prix(ligneDe(L, i)[j]); if (k > 0) tranches.push({ duree: d, min: b.min, max: b.max, coef: k }); });
    }
    if (!tranches.length) return;
    if (tranches.every(t => t.coef < 1)) { tranches.forEach(t => { t.coef *= 100; }); plan.avertissements.push(`${f.nom} : coefficients écrits en fraction, convertis en pourcentage`); }
    plan.grilles.push({ bailleur: '', libelle: `${f.nom}, tableau ${plan.grilles.length + 1}`, majoration, tranches, garder: true });
  }));
};

// ---------- Copieurs et traceurs : matrice « MATERIEL » (modèles en colonnes) ----------
const GROUPE_OPT = t => /^socle|^meuble/.test(t) ? 'socle' : /agrafage|finisseur|brochure|livret/.test(t) ? 'finition' : null;
const SERVICE = /livraison|installation|reprise|poste suppl|par poste|gardiennage|formation|parametrage/;
const lireMatrice = (f, plan) => {
  const L = f.lignes, r0 = L.findIndex(l => norm((l || [])[0]) === 'materiel'); if (r0 < 0) return;
  const traceur = /traceur/.test(norm(f.nom)), famille = traceur ? 'traceur' : 'copieur', marque = traceur ? null : phrase(txt(f.nom).split(' ')[0]);
  const cols = []; L[r0].forEach((v, c) => { if (c > 0 && txt(v)) cols.push({ c, nom: txt(v), pa: null, desc: '', inclus: [], min: {} }); });
  const options = [], services = []; let dernier = null;
  for (let r = r0 + 1; r < L.length; r++) {
    const l = ligneDe(L, r), lab = txt(l[0]), t = norm(lab); if (!lab) continue;
    const vals = cols.map(m => ({ m, p: prix(l[m.c]), inc: inclus(l[m.c]) })), avec = vals.filter(x => x.p != null);
    if (/^consommable/.test(t)) { plan.infos.push(`${f.nom} : consommables non importés`); break; }
    if (/^(stock|commentaire|prix au millilitre)/.test(t)) continue;
    const parTrim = v => (/mois/.test(t) ? v * 3 : v);
    if (/^moteur/.test(t)) { const d = txt(lab.replace(/^moteur\s*,?/i, '')); avec.forEach(x => { x.m.pa = x.p; if (d) x.m.desc = d; dernier = x.m; }); continue; }
    if (/prix page mini/.test(t) && /couleur/.test(t)) { avec.forEach(x => { x.m.min.cout_page_min_couleur = x.p; }); continue; }
    if (/prix page mini/.test(t)) { avec.forEach(x => { x.m.min.cout_page_min_nb = x.p; }); continue; }
    if (/^pack (sav|it) mini/.test(t) && !traceur) { avec.forEach(x => { x.m.min.pack_sav_min_trimestre = parTrim(x.p); }); continue; }
    if (/engagement/.test(t) && /couleur| q /.test(` ${t} `)) { avec.forEach(x => { x.m.min.volume_min_trimestre_couleur = Math.round(parTrim(x.p)); }); continue; }
    if (/engagement/.test(t)) { avec.forEach(x => { x.m.min.volume_min_trimestre_nb = Math.round(parTrim(x.p)); }); continue; }
    if (!avec.length) { const inc = vals.filter(x => x.inc); if (inc.length) inc.forEach(x => x.m.inclus.push(lab)); else if (traceur && dernier) dernier.inclus.push(lab); continue; }
    (SERVICE.test(t) ? services : options).push({ lab, t, vals });
  }
  const modeles = cols.filter(m => { if (m.pa != null) return true; plan.avertissements.push(`${f.nom} : « ${m.nom} » sans prix moteur, non importé`); return false; });
  modeles.forEach(m => { const lib = marque && !norm(m.nom).startsWith(norm(marque)) ? `${marque} ${m.nom}` : m.nom;
    m.p = produit(plan, { famille, libelle: lib, marque, modele: m.nom, pa: m.pa, ...m.min,
      attributs: { groupe: traceur ? 'Traceurs' : `Copieurs ${marque}`, financable: true, ...(m.desc ? { description: m.desc } : {}), ...(m.inclus.length ? { inclus: m.inclus } : {}) } }); });
  options.forEach(o => { const ok = o.vals.filter(x => x.m.p && (x.p != null || x.inc)); if (!ok.length) return;
    const pack = /^pack it/.test(o.t), g = GROUPE_OPT(o.t);
    const op = produit(plan, { famille: 'option_copieur', reference: slug((pack ? f.nom + ' ' : '') + o.lab), libelle: pack ? 'Pack IT' : o.lab, pa: null, periodicite: pack || /mois/.test(o.t) ? 'mois' : 'unique',
      attributs: { option: true, ...(g ? { groupe_exclusif: g } : {}) } });
    ok.forEach(x => compat(plan, x.m.p, op, x.inc ? 0 : x.p, 0)); });
  services.forEach(sv => { const ok = sv.vals.filter(x => x.m.p && x.p != null); if (!ok.length) return;
    const per = /gardiennage|par mois/.test(sv.t) ? 'mois' : 'unique', lib = marque ? `${sv.lab} (${marque})` : sv.lab, prixs = [...new Set(ok.map(x => x.p))];
    if (prixs.length === 1) produit(plan, { famille: 'option_copieur', libelle: lib, pa: prixs[0], periodicite: per, attributs: { option: true, vendable_seul: true, groupe: 'Services copieurs', financable: per === 'unique' } });
    else { const op = produit(plan, { famille: 'option_copieur', libelle: lib, pa: null, periodicite: per, attributs: { option: true } }); ok.forEach(x => compat(plan, x.m.p, op, x.p, 0)); } });
};

// ---------- Tableaux « Référence / Prix achat / Prix vente » (vidéoprojecteurs, prestations) ----------
const lireTable = (f, plan, famille) => {
  const L = f.lignes, video = famille === 'videoprojecteur'; let e = null, modeles = [];
  for (let r = 0; r < L.length; r++) {
    const l = ligneDe(L, r), t = l.map(norm), iRef = t.indexOf('reference'), iPa = t.findIndex(x => /prix (d )?achat/.test(x)), iPv = t.findIndex(x => /prix (de )?vente/.test(x));
    if (iRef >= 0 && (iPa >= 0 || iPv >= 0)) { const iNom = t.findIndex((x, i) => i > iRef && x && !/prix|marge/.test(x)); e = { iRef, iPa, iPv, iNom, groupe: iNom >= 0 ? phrase(l[iNom]) : '' }; modeles = []; continue; }
    if (!e) continue;
    const tete = t[e.iRef] || '', nom = txt(e.iNom >= 0 ? l[e.iNom] : '') || txt(l[e.iRef]), pa = e.iPa >= 0 ? prix(l[e.iPa]) : null, pv = e.iPv >= 0 ? prix(l[e.iPv]) : null;
    if (!nom) continue;
    if (pa == null && pv == null) { if (/devis/.test(t.join(' '))) plan.infos.push(`${f.nom} : « ${nom} » sur devis, non importé`); continue; }
    if (video && /^(option|obligatoire)/.test(tete)) {
      const op = produit(plan, { famille: 'option_copieur', reference: slug('videoprojection ' + nom), libelle: nom, pa: null, periodicite: 'unique', attributs: { option: true } });
      modeles.forEach(m => { compat(plan, m, op, pa, pv);
        if (/^obligatoire/.test(tete)) plan.regles.push({ sujet: [m.famille, m.reference], regle: 'requiert', cible: [op.famille, op.reference], message: `${m.libelle} : ajoute l'option « ${nom} » (obligatoire)` }); });
      continue;
    }
    const p = produit(plan, { famille, libelle: nom, pa, pv, periodicite: 'unique', attributs: { groupe: video ? (e.groupe || 'Vidéoprojecteurs') : 'Prestations', ...(video ? { financable: true } : {}) } });
    if (p) modeles.push(p);
  }
  if (!video && plan.produits.some(p => p.famille === famille)) plan.avertissements.push(`${f.nom} : périodicité non précisée, prestations comptées une fois`);
};

// ---------- Téléphonie ----------
const lireIpbx = (f, plan) => {
  const L = f.lignes, tous = L.flat().map(txt), marque = tous.some(x => /yeastar/i.test(x)) ? 'Yeastar' : null;
  const h = L.findIndex(l => (l || []).some(v => norm(v) === 'modele') && (l || []).some(v => /tarif ht/.test(norm(v))));
  if (h < 0) { plan.avertissements.push(`${f.nom} : en-tête « MODELE / TARIF HT » introuvable`); return; }
  const H = L[h].map(norm), cM = H.indexOf('modele'), cP = H.findIndex(x => /tarif ht/.test(x)), cD = H.indexOf('description'), cA = H.indexOf('article');
  const cG = cA >= 0 ? H.indexOf('modele', cA + 1) : -1, cI = H.findIndex(x => /prix annuel/.test(x)), cH = cA >= 0 ? H.indexOf('description', cA + 1) : -1;
  const note = tous.find(x => /acces internet/.test(norm(x)) && /p\d{3}/i.test(x)) || '';
  const modeles = {};
  for (let r = h + 1; r < L.length; r++) {
    const l = ligneDe(L, r), nom = txt(l[cM]), p = prix(l[cP]);
    if (nom && p != null && /^[a-z]?\d{2,4}[a-z]*$/i.test(nom.replace(/\s/g, ''))) {
      const d = txt(l[cD]), dn = norm(d), mx = dn.match(/jusqu a (\d+)/) || dn.match(/(\d+) utilisateurs?/);
      modeles[norm(nom)] = produit(plan, { famille: 'ipbx', libelle: marque ? `${marque} ${nom}` : nom, marque, modele: nom, pa: p,
        attributs: { groupe: 'Standards sur site', financable: true, ...(d ? { description: d } : {}), ...(mx ? { max_utilisateurs: +mx[1] } : {}),
          ...(note && new RegExp(`\\b${nom}\\b`, 'i').test(note) ? { requiert_acces_internet: true } : {}) } });
    }
    const a = norm(l[0]), texte = l.map(txt).filter(x => x.length > 20).sort((x, y) => y.length - x.length)[0] || '';
    if (/yeastar cloud/.test(a)) {
      const pal = [...texte.matchAll(/(\d+)\s*(?:à|a)\s*(\d+)\s*users?\s*=\s*(\d+(?:[.,]\d+)?)\s*€/gi)].map(m => [+m[1], parseFloat(m[3].replace(',', '.'))]);
      if (pal.length) { const yp = produit(plan, { famille: 'ipbx', libelle: phrase(txt(l[0])).replace(/yeastar/i, 'Yeastar'), pa: null, periodicite: 'mois', attributs: { groupe: 'Standards hébergés', description: 'Par utilisateur' } });
        if (yp) pal.forEach(([q, v]) => plan.paliers.push({ ref: [yp.famille, yp.reference], qte_min: q, pa: v, pv: null })); }
      else plan.avertissements.push(`${f.nom} : tarifs Yeastar Cloud non reconnus, à saisir dans le modèle Co'Pro`);
    }
    if (a === '3cx') {
      const att = (texte.match(/attention.*$/i) || [''])[0], mut = texte.match(/mutualis\S*\s+jusqu\S*\s*(\d+)\s*users?\s*:?\s*(\d[\d\s]*(?:[.,]\d+)?)\s*€/i);
      if (mut) { produit(plan, { famille: 'licence_annuelle', libelle: `3CX mutualisé, jusqu'à ${mut[1]} utilisateurs`, pa: prix(mut[2]), periodicite: 'annee', attributs: { groupe: '3CX', description: 'Par utilisateur' + (att ? '. ' + txt(att) : ''), max_utilisateurs: +mut[1] } });
        plan.avertissements.push(`${f.nom} : 3CX mutualisé, période non écrite dans le fichier, comptée par an`); }
      [...texte.matchAll(/(\d+)\s*appels?\s+simultan\S*\s*=\s*(\d[\d\s]*(?:[.,]\d+)?)\s*€\s*\/\s*an/gi)].forEach(m => produit(plan, { famille: 'licence_annuelle', libelle: `3CX ${m[1]} appels simultanés`, pa: prix(m[2]), periodicite: 'annee', attributs: { groupe: '3CX', ...(att ? { description: txt(att) } : {}) } }));
      if (!mut && !/appels?\s+simultan/i.test(texte)) plan.avertissements.push(`${f.nom} : tarifs 3CX non reconnus, à saisir dans le modèle Co'Pro`);
    }
  }
  if (cA < 0 || cG < 0 || cI < 0) return;
  let article = '', desc = ''; const forfaits = {};
  for (let r = h + 1; r < L.length; r++) {
    const l = ligneDe(L, r); if (txt(l[cA])) { article = txt(l[cA]); desc = txt(l[cH]); }
    const m = txt(l[cG]), p = prix(l[cI]); if (!article || !m || p == null) continue;
    const op = forfaits[norm(article)] || (forfaits[norm(article)] = produit(plan, { famille: 'licence_annuelle', libelle: phrase(article), pa: null, periodicite: 'annee', attributs: { option: true, groupe_exclusif: 'forfait', ...(desc ? { description: desc } : {}) } }));
    const mod = modeles[norm(m)];
    if (mod) compat(plan, mod, op, p, 0); else plan.avertissements.push(`${f.nom} : « ${article} » pour ${m}, standard absent de la liste, ignoré`);
  }
};
const lirePostes = (f, plan) => {
  const L = f.lignes, h = L.findIndex(l => (l || []).some(v => /prix achat/.test(norm(v)))); if (h < 0) return;
  const H = L[h];
  H.forEach((v, c) => { if (!/prix achat/.test(norm(v))) return;
    let lc = c - 1; while (lc >= 0 && (!txt(H[lc]) || /prix/.test(norm(H[lc])))) lc--; if (lc < 0) return;
    const titre = norm(H[lc]), sansFil = /sans fil|dect/.test(titre), salle = /reunion/.test(titre);
    for (let r = h + 1; r < L.length; r++) { const l = ligneDe(L, r), lab = txt(l[lc]), p = prix(l[c]); if (!lab) { if (r > h + 1 && !txt(ligneDe(L, r + 1)[lc])) break; continue; } if (p == null) continue;
      const n = norm(lab), poste = !salle && (!sansFil || /\d+h\b|\d+p\b|combine/.test(n));
      produit(plan, { famille: sansFil ? 'dect' : 'poste_fixe', libelle: lab, pa: p, attributs: { groupe: phrase(H[lc]), financable: true, ...(poste ? { poste: true } : {}) } }); } });
};
const lireCasques = (f, plan) => {
  const L = f.lignes, h = Math.max(0, L.findIndex(l => norm((l || [])[0]) === 'modeles')); let groupe = 'Casques', sans = 0;
  for (let r = h + 1; r < L.length; r++) { const l = ligneDe(L, r), lab = txt(l[0]), p = prix(l[1]); if (!lab) continue;
    if (p == null) { if (!/\d/.test(lab)) groupe = lab; else sans++; continue; }
    produit(plan, { famille: 'casque', libelle: lab, pa: p, attributs: { groupe: phrase(groupe), financable: true } }); }
  if (sans) plan.infos.push(`${f.nom} : ${sans} ligne${sans > 1 ? 's' : ''} sans prix ignorée${sans > 1 ? 's' : ''}`);
};
const lireAbonnements = (f, plan, genre) => {
  const L = f.lignes, h = L.findIndex(l => (l || []).some(v => /abonnement mensuel/.test(norm(v)))); if (h < 0) return;
  const H = L[h].map(norm), cAbo = H.findIndex(x => /abonnement mensuel/.test(x)), cFas = H.findIndex(x => /^fas/.test(x)), cP = H.findIndex(x => /frais ponctuel/.test(x));
  const cAbo2 = H.findIndex((x, i) => i > Math.max(cP, cAbo) && /abonnement mensuel/.test(x));
  const tous = L.flat().map(txt), note = tous.find(x => /^1 canal/i.test(x)) || '', centrex = genre === 'centrex';
  const pal = [];
  for (let r = h + 1; r < L.length; r++) { const l = ligneDe(L, r), lab = l.slice(0, cAbo).map(txt).find(x => /tarif unitaire/i.test(x)); if (!lab) continue;
    const m = norm(lab).match(/(\d+)/), pv = prix(l[cAbo]); if (m && pv != null) pal.push({ q: +m[1], pv, fas: cFas >= 0 ? prix(l[cFas]) : null }); }
  pal.sort((a, b) => a.q - b.q);
  const paliers = (p, k) => { if (p) pal.forEach((x, i) => { if (x[k] != null) plan.paliers.push({ ref: [p.famille, p.reference], qte_min: x.q, qte_max: pal[i + 1] ? pal[i + 1].q - 1 : null, pa: null, pv: x[k] }); }); };
  if (pal.length) {
    paliers(produit(plan, { famille: centrex ? 'centrex_utilisateur' : 'canal_trunk_sip', libelle: centrex ? 'Centrex, par utilisateur' : 'Trunk SIP, par canal', pv: null, periodicite: 'mois',
      attributs: { groupe: centrex ? 'Centrex' : 'Trunk SIP', ...(note && !centrex ? { description: note } : {}) } }), 'pv');
    if (pal.some(x => x.fas != null)) paliers(produit(plan, { famille: 'centrex_utilisateur', libelle: 'Mise en service Centrex, par utilisateur', pv: null, periodicite: 'unique', attributs: { groupe: 'Centrex' } }), 'fas');
  }
  if (cP < 0) return;
  for (let r = h + 1; r < L.length; r++) { const l = ligneDe(L, r), lab = l.slice(cAbo + 1, cP).map(txt).filter(x => /[a-z]/i.test(x)).pop(); if (!lab || /^numeros?$/.test(norm(lab))) continue;
    const ponct = prix(l[cP]), abo = cAbo2 >= 0 ? prix(l[cAbo2]) : null; if (ponct == null && abo == null) continue;
    produit(plan, { famille: 'numeros', reference: slug(genre + ' ' + lab), libelle: `${lab} (${centrex ? 'Centrex' : 'trunk SIP'})`, pv: abo != null ? abo : ponct, fas_pv: abo != null ? ponct : null, periodicite: abo != null ? 'mois' : 'unique', attributs: { groupe: 'Numéros' } }); }
};
const routeur = (plan, l, i) => { const p = l.slice(i + 1).map(prix).find(x => x != null); if (p != null) produit(plan, { famille: 'routeur', libelle: phrase(l[i]), pv: p, attributs: { groupe: 'Routeurs', financable: true } }); };
const lireFibre = (f, plan) => {
  const L = f.lignes; let e = null, groupe = '', engagement = '', opt = null;
  L.forEach(l => (l || []).forEach(v => { if (/^engagement \d+ mois/.test(norm(v))) engagement = txt(v); }));
  for (let r = 0; r < L.length; r++) {
    const l = ligneDe(L, r), t = l.map(norm), iRef = t.indexOf('ref');
    if (iRef >= 0) { e = { iRef, iF: t.findIndex(x => /frais ponctuel/.test(x)), iA: t.findIndex(x => /abonnement/.test(x)), i4: t.findIndex(x => /option 4g/.test(x)) }; groupe = txt(l[0]) || groupe; continue; }
    const lab = txt(l[0]); if (!lab) continue;
    if (/^routeur/.test(t[0])) { routeur(plan, l, 0); continue; }
    if (/sur demande|sur devis/.test(t[0])) { plan.infos.push(`${f.nom} : « ${lab} » non chiffré`); continue; }
    if (!e || e.iA < 0) continue;
    const pv = prix(l[e.iA]); if (pv == null) continue;
    const p = produit(plan, { famille: 'fibre', reference: txt(l[e.iRef]) || slug(lab), libelle: lab, pv, fas_pv: e.iF >= 0 ? prix(l[e.iF]) : null, periodicite: 'mois',
      attributs: { groupe: groupe ? phrase(groupe) : 'Fibre', acces_internet: true, ...(engagement ? { description: engagement } : {}) } });
    const p4 = e.i4 >= 0 ? prix(l[e.i4]) : null;
    if (p && p4 != null) { opt = opt || produit(plan, { famille: 'fibre', reference: 'option-4g', libelle: 'Option 4G (secours)', pa: null, periodicite: 'mois', attributs: { option: true } }); compat(plan, p, opt, null, p4); }
  }
};
const lireMobiles = (f, plan) => {
  const L = f.lignes, h = L.findIndex(l => (l || []).some(v => /abonnement mensuel/.test(norm(v)))); if (h < 0) return;
  const H = L[h].map(norm), blocs = [];
  H.forEach((x, c) => { if (/abonnement mensuel/.test(x)) blocs.push({ cA: c, cS: H.findIndex((y, i) => i > c && i <= c + 2 && /carte sim|frais ponctuel/.test(y)) }); });
  blocs.forEach((b, i) => { const debut = i ? Math.max(blocs[i - 1].cA, blocs[i - 1].cS) + 1 : 0; let sim = null, lu = false;
    for (let r = h + 1; r < L.length; r++) { const l = ligneDe(L, r), lab = l.slice(debut, b.cA).map(txt).filter(x => /[a-z]/i.test(x)).pop(), pv = prix(l[b.cA]);
      if (!lab || pv == null || /^routeur/.test(norm(lab))) continue;
      const s = b.cS >= 0 ? prix(l[b.cS]) : null; if (s != null) { if (sim != null && s !== sim) lu = true; sim = s; }
      produit(plan, { famille: 'forfait_mobile', libelle: lab, pv, fas_pv: sim, periodicite: 'mois', attributs: { groupe: i ? 'Forfaits data' : 'Forfaits mobiles' } }); }
    if (sim != null && !lu) plan.infos.push(`${f.nom} : frais de carte SIM lus une fois, appliqués à chaque forfait du tableau`); });
  L.forEach(l => { const i = (l || []).findIndex(v => /^routeur/.test(norm(v))); if (i >= 0) routeur(plan, l, i); });
};
const lirePrestaTel = (f, plan) => {
  const L = f.lignes, h = L.findIndex(l => (l || []).some(v => /frais d instal/.test(norm(v)))); if (h < 0) return;
  const H = L[h].map(norm), cI = H.findIndex(x => /frais d instal/.test(x)), cM = H.findIndex(x => /maintenance/.test(x)), cS = H.findIndex(x => /prix par message/.test(x));
  const note = L.flat().map(txt).find(x => /^1 postes? =/.test(norm(x))) || '', base = { metier: 'telephonie', groupe: 'Installation et maintenance', ...(note ? { description: note } : {}) };
  for (let r = h + 1; r < L.length; r++) { const l = ligneDe(L, r), lab = txt(l[0]);
    if (lab && cI >= 0) { const pi = prix(l[cI]), pm = cM >= 0 ? prix(l[cM]) : null;
      if (pi != null) produit(plan, { famille: 'service_informatique', reference: slug('installation telephonie ' + lab), libelle: `Installation téléphonie, ${lab}`, pv: pi, attributs: base });
      if (pm != null) produit(plan, { famille: 'service_informatique', reference: slug('maintenance telephonie ' + lab), libelle: `Maintenance téléphonie, ${lab}`, pv: pm, periodicite: 'mois', attributs: base });
      if (pi == null && /devis/.test(norm(l[cI]))) plan.infos.push(`${f.nom} : « ${lab} » sur devis, non importé`); }
    if (cS >= 0) { const ls = l.slice(Math.max(cM, cI) + 1, cS).map(txt).filter(x => /[a-z]/i.test(x)).pop(), ps = prix(l[cS]);
      if (ls && ps != null) produit(plan, { famille: 'service_informatique', reference: slug('studio ' + ls), libelle: `Messages d'accueil studio, ${ls.toLowerCase()}`, pv: ps, attributs: { metier: 'telephonie', groupe: 'Studio' } }); }
  }
};

// ---------- Informatique : sections « titre / prix d'achat / prix de vente » ----------
const lireSections = (f, plan) => {
  const L = f.lignes, pc = /^pc/.test(norm(f.nom)); let s = null, modele = null;
  for (let r = 0; r < L.length; r++) {
    const l = ligneDe(L, r), t = l.map(norm), lab = txt(l[0]);
    const iPa = t.findIndex((x, i) => i > 0 && /prix d ?achat/.test(x)), iPv = t.findIndex((x, i) => i > 0 && /prix de vente/.test(x));
    if (iPa > 0 || iPv > 0) { const titre = lab || txt(ligneDe(L, r - 1)[0]), tt = norm(titre);
      s = { iPa, iPv, titre, per: /mensuel|mois/.test(t.join(' ')) ? 'mois' : 'unique', groupe: phrase(titre) || f.nom, accessoire: /accessoire/.test(tt),
        famille: /^(serveur )?nas\b/.test(tt) ? 'nas' : /^pare ?feu/.test(tt) ? 'pare_feu' : /\b365\b/.test(tt) ? 'microsoft_365' : 'service_informatique' };
      s.materiel = pc || s.accessoire || s.famille === 'nas' || s.famille === 'pare_feu'; modele = null; continue; }
    if (!s || !lab) continue;
    const pa = s.iPa > 0 ? prix(l[s.iPa]) : null, pv = s.iPv > 0 ? prix(l[s.iPv]) : null;
    if (pa == null && pv == null) { if (/devis/.test(t.join(' '))) plan.infos.push(`${f.nom} : « ${lab} » sur devis, non importé`); continue; }
    const n = norm(lab);
    if (s.materiel && modele && /^(garantie|ram|passage|extension|ssd|disque)/.test(n)) {
      const op = produit(plan, { famille: s.famille, reference: slug(`${f.nom} ${s.titre} ${lab}`), libelle: lab.replace(/\s*:\s*$/, ''), pa: null, periodicite: 'unique', attributs: { option: true, ...(/^garantie/.test(n) ? { groupe_exclusif: 'garantie' } : {}) } });
      compat(plan, modele, op, pa, pv); continue; }
    modele = produit(plan, { famille: s.famille, reference: slug(`${s.titre} ${lab}`), libelle: lab, pa, pv, periodicite: s.per, attributs: { groupe: s.groupe, ...(s.materiel && s.per === 'unique' ? { financable: true } : {}) } });
  }
};

// ---------- Matériel d'occasion (la colonne de notes sans en-tête n'est jamais lue) ----------
const lireOccasion = (f, plan) => {
  const L = f.lignes, h = L.findIndex(l => (l || []).some(v => norm(v) === 'designation produit')); if (h < 0) return;
  const H = L[h].map(norm), c = re => H.findIndex(x => re.test(x));
  const cD = H.indexOf('designation produit'), cM = H.indexOf('modele'), cS = c(/serie/), cP = c(/prix de (ses|ces)sion/), cE = H.indexOf('etat'), cQ = H.indexOf('quantite'), cN = c(/copies n ?b/), cC = c(/copies couleur/);
  const metier = /informatique/.test(norm(f.nom)) ? 'informatique' : 'copieurs';
  for (let r = h + 1; r < L.length; r++) { const l = ligneDe(L, r), d = txt(l[cD]), m = cM >= 0 ? txt(l[cM]) : '', p = cP >= 0 ? prix(l[cP]) : null; if (!d && !m) continue;
    if (p == null) { plan.avertissements.push(`${f.nom} : « ${[d, m].filter(Boolean).join(' ')} » sans prix, non importé`); continue; }
    const serie = cS >= 0 ? txt(l[cS]) : '', etat = cE >= 0 ? txt(l[cE]) : '', nb = cN >= 0 ? prix(l[cN]) : null, coul = cC >= 0 ? prix(l[cC]) : null, q = cQ >= 0 ? prix(l[cQ]) : null;
    produit(plan, { famille: 'materiel_occasion', reference: slug(serie ? `occasion ${serie}` : `occasion ${d} ${m} ${r + 1}`), libelle: `${[d, m].filter(Boolean).join(' ')} (${etat ? etat.toLowerCase() : 'occasion'})`, modele: m || null, pa: p,
      attributs: { metier, groupe: 'Occasion', financable: true, ...(etat ? { etat } : {}), ...(nb != null ? { compteur_nb: nb } : {}), ...(coul != null ? { compteur_couleur: coul } : {}), ...(q ? { quantite: q } : {}) } }); }
  plan.avertissements.push(`${f.nom} : prix de cession repris comme prix d'achat (la marge s'ajoute)`);
};

// ---------- Modèle Co'Pro ----------
const EN_TETES = {
  Produits: ['Référence', 'Famille', 'Groupe', 'Marque', 'Modèle', 'Libellé', 'Description', "Prix d'achat HT", 'Prix de vente HT', "Frais d'accès achat HT", "Frais d'accès vente HT", 'Périodicité',
    'Finançable', 'Option', 'Groupe exclusif', 'Vendable seul', 'Coût page mini N&B', 'Coût page mini couleur', 'Pack SAV mini / trimestre', 'Engagement N&B / trimestre', 'Engagement couleur / trimestre',
    'Utilisateurs max', 'Poste', 'Accès internet', 'Nécessite notre accès internet', 'Métier', 'Actif'],
  Paliers: ['Référence', 'Famille', 'Quantité mini', "Prix d'achat HT", 'Prix de vente HT'],
  Options: ['Référence du modèle', 'Famille du modèle', "Référence de l'option", "Famille de l'option", "Prix d'achat HT", 'Prix de vente HT'],
  'Règles': ['Référence sujet', 'Famille sujet', 'Règle', 'Référence cible', 'Famille cible', 'Quantité mini', 'Message'],
  Location: ['Bailleur', 'Majoration hors prélèvement', 'Durée (trimestres)', 'Montant mini HT', 'Montant maxi HT', 'Coefficient %']
};
const CLES_P = ['reference', 'famille', 'groupe', 'marque', 'modele', 'libelle', 'description', 'pa', 'pv', 'fas_pa', 'fas_pv', 'periodicite', 'financable', 'option', 'groupe_exclusif', 'vendable_seul',
  'cout_page_min_nb', 'cout_page_min_couleur', 'pack_sav_min_trimestre', 'volume_min_trimestre_nb', 'volume_min_trimestre_couleur', 'max_utilisateurs', 'poste', 'acces_internet', 'requiert_acces_internet', 'metier', 'actif'];
const CLES = { Produits: CLES_P, Paliers: ['reference', 'famille', 'qte_min', 'pa', 'pv'], Options: ['ref_modele', 'fam_modele', 'ref_option', 'fam_option', 'pa', 'pv'],
  'Règles': ['ref_sujet', 'fam_sujet', 'regle', 'ref_cible', 'fam_cible', 'qte_min', 'message'], Location: ['bailleur', 'majoration', 'duree', 'min', 'max', 'coef'] };
const oui = v => /^(oui|o|x|1|vrai|true|yes)$/i.test(txt(v));
const PERIODE = v => { const t = norm(v); return !t || /^(unique|une fois|ponctuel)/.test(t) ? 'unique' : /^mois|^mensuel/.test(t) ? 'mois' : /^trim/.test(t) ? 'trimestre' : /^an|^annee|^annuel/.test(t) ? 'annee' : null; };
// Une feuille du modèle : en-tête reconnu (ordre des colonnes libre) -> objets par ligne.
const REQUIS = { Produits: ['famille', 'libelle'], Paliers: ['reference', 'quantite mini'], Options: ['reference du modele', 'reference de l option'], 'Règles': ['regle', 'message'], Location: ['bailleur', 'coefficient'] };
const lignesModele = (f, nom) => {
  const attendu = EN_TETES[nom].map(norm), L = f.lignes, h = L.findIndex(l => { const s = new Set((l || []).map(norm)); return REQUIS[nom].every(x => s.has(x)); });
  if (h < 0) return null;
  const idx = L[h].map(v => attendu.indexOf(norm(v)));
  return L.slice(h + 1).map((l, i) => { const o = { _ligne: h + i + 2 }; idx.forEach((k, c) => { if (k >= 0) o[CLES[nom][k]] = (l || [])[c]; }); return o; }).filter(o => Object.keys(o).some(k => k !== '_ligne' && txt(o[k])));
};
const lireModele = (feuilles, plan) => {
  const trouver = nom => { for (const f of feuilles) { const r = lignesModele(f, nom); if (r) return r; } return []; };
  const num = (o, k, nomL) => { const v = txt(o[k]) === '' ? null : prix(o[k]); if (txt(o[k]) !== '' && v == null) plan.avertissements.push(`Ligne ${o._ligne} : « ${o[k]} » n'est pas un nombre (${nomL})`); return v; };
  trouver('Produits').forEach(o => {
    const famille = norm(o.famille).replace(/ /g, '_');
    if (!FAMILLES.includes(famille)) { plan.avertissements.push(`Ligne ${o._ligne} : famille « ${txt(o.famille)} » inconnue, ligne ignorée`); return; }
    const per = PERIODE(o.periodicite); if (!per) plan.avertissements.push(`Ligne ${o._ligne} : périodicité « ${txt(o.periodicite)} » inconnue, comptée une fois`);
    const metier = norm(o.metier); const a = {};
    if (txt(o.groupe)) a.groupe = txt(o.groupe); if (txt(o.description)) a.description = txt(o.description);
    if (txt(o.financable)) a.financable = oui(o.financable); if (oui(o.option)) a.option = true; if (txt(o.groupe_exclusif)) a.groupe_exclusif = txt(o.groupe_exclusif);
    if (oui(o.vendable_seul)) a.vendable_seul = true; if (prix(o.max_utilisateurs)) a.max_utilisateurs = prix(o.max_utilisateurs); if (oui(o.poste)) a.poste = true;
    if (oui(o.acces_internet)) a.acces_internet = true; if (oui(o.requiert_acces_internet)) a.requiert_acces_internet = true;
    if (['copieurs', 'telephonie', 'internet', 'informatique', 'solutions'].includes(metier)) a.metier = metier;
    produit(plan, { famille, reference: txt(o.reference) || null, libelle: o.libelle, marque: txt(o.marque) || null, modele: txt(o.modele) || null,
      pa: num(o, 'pa', "prix d'achat"), pv: num(o, 'pv', 'prix de vente'), fas_pa: num(o, 'fas_pa', "frais d'accès"), fas_pv: num(o, 'fas_pv', "frais d'accès"), periodicite: per || 'unique',
      cout_page_min_nb: num(o, 'cout_page_min_nb', 'coût page'), cout_page_min_couleur: num(o, 'cout_page_min_couleur', 'coût page'), pack_sav_min_trimestre: num(o, 'pack_sav_min_trimestre', 'pack SAV'),
      volume_min_trimestre_nb: num(o, 'volume_min_trimestre_nb', 'engagement'), volume_min_trimestre_couleur: num(o, 'volume_min_trimestre_couleur', 'engagement'),
      actif: txt(o.actif) ? oui(o.actif) : true, attributs: a });
  });
  const fam = v => norm(v).replace(/ /g, '_');
  trouver('Paliers').forEach(o => { const q = prix(o.qte_min); if (!q) return; plan.paliers.push({ ref: [fam(o.famille), txt(o.reference)], qte_min: q, pa: num(o, 'pa', 'palier'), pv: num(o, 'pv', 'palier') }); });
  trouver('Options').forEach(o => plan.compat.push({ modele: [fam(o.fam_modele), txt(o.ref_modele)], option: [fam(o.fam_option), txt(o.ref_option)], pa: num(o, 'pa', 'option'), pv: num(o, 'pv', 'option') || 0 }));
  trouver('Règles').forEach(o => { const regle = norm(o.regle); if (!['requiert', 'incompatible', 'recommande'].includes(regle)) { plan.avertissements.push(`Ligne ${o._ligne} : règle « ${txt(o.regle)} » inconnue`); return; }
    plan.regles.push({ sujet: txt(o.ref_sujet) ? [fam(o.fam_sujet), txt(o.ref_sujet)] : null, sujet_famille: txt(o.ref_sujet) ? null : fam(o.fam_sujet), regle,
      cible: txt(o.ref_cible) ? [fam(o.fam_cible), txt(o.ref_cible)] : null, cible_famille: txt(o.ref_cible) ? null : fam(o.fam_cible), message: txt(o.message) || null, condition: prix(o.qte_min) ? { quantite_min: prix(o.qte_min) } : null }); });
  const grilles = {};
  trouver('Location').forEach(o => { const b = txt(o.bailleur), d = prix(o.duree), min = prix(o.min), coef = prix(o.coef); if (!b || !d || min == null || !(coef > 0)) { plan.avertissements.push(`Ligne ${o._ligne} : tranche de location incomplète, ignorée`); return; }
    const g = grilles[norm(b)] || (grilles[norm(b)] = { bailleur: b, libelle: "Modèle Co'Pro", majoration: prix(o.majoration) || 1.02, tranches: [], garder: true });
    g.tranches.push({ duree: d, min, max: prix(o.max), coef }); });
  plan.grilles.push(...Object.values(grilles));
};
const estModele = feuilles => feuilles.some(f => lignesModele(f, 'Produits') || lignesModele(f, 'Location'));

// ---------- Catalogues constructeurs : outils communs ----------
// Code article (sans espaces invisibles) ; un code « lisible » : lettres, chiffres, tirets, 4 caractères au moins.
const code = v => txt(v).replace(/[​﻿]/g, '').trim();
const codeOk = s => /^[a-z0-9][a-z0-9._/-]{3,40}$/i.test(s);
// Nom de feuille ou de catégorie en capitales -> « Gestion impressions » ; les sigles courts restent (GED, MFP, RFR).
const titre = s => txt(s).split(' ').map((w, i) => (w.length <= 3 && w === w.toUpperCase() && /[A-Z]/.test(w) ? w : i ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(' ');
// « MAGASIN PB3310 - 550 FEUILLES Nécessite PB3340 » -> [« MAGASIN PB3310 - 550 FEUILLES », « Nécessite PB3340 »] :
// le nom s'arrête au premier mot de texte courant (initiale capitale puis minuscules, ou mot en minuscules hors unités).
const UNITES = /^(feuilles?|pages?|ppm|go|mo|to|mm|cm|kg|g|m|x|et|ou|de|du|des|en|a|à|pour|avec|sans)$/i;
const nomEtNote = s => { const w = txt(s).split(' ');
  const i = w.findIndex((x, k) => k > 0 && (/^[A-ZÀ-Ý][a-zà-ÿ]{1,}[a-zà-ÿ'’,.:;]*$/.test(x) || (/^[a-zà-ÿ]{3,}/.test(x) && !UNITES.test(x))));
  if (i <= 1) return [txt(s), ''];
  let j = i; while (j > 1 && /^[\d(+-]/.test(w[j - 1]) && !/[a-z]/i.test(w[j - 1])) j--;
  return [w.slice(0, j).join(' ').replace(/[\s:;,(-]+$/, ''), w.slice(j).join(' ')]; };
// Périodicité écrite dans un libellé : 'mois', 'annee' ou null. Une licence « 12 mois », « 1 an TERM » ou « 3Y » a un prix
// pour toute sa durée : elle reste comptée une fois.
const periodeDe = s => { const t = norm(s);
  if (/\bpour \d+ ans\b/.test(t)) return null;
  if (/\b(par|1 x|1x|un) mois\b|\bmensuel|\b1 mois\b/.test(t) || /\/\s*mois\b/i.test(s)) return 'mois';
  if (/\bpar an\b|\bannuel|\bpar annee\b/.test(t) || /\/\s*an\b/i.test(s)) return 'annee';
  return null; };
// Note d'un tableau qui donne tous ses prix par mois (« Tous les tarifs sont par mois »).
const NOTE_MOIS = /\btarifs? (sont |exprimes? )*(par|au) mois\b|\bprix (sont )?(par|au) mois\b/;

// ---------- Tarif Ricoh par modèle (« Tarifs VI OP ») ----------
// Blocs : ligne d'en-tête (catégorie | Code EDP | Code GPC | Prix tarif | prix net), modèles, puis « Options » et ses
// sous-titres. Les options vont avec tous les modèles du bloc. Prix d'achat : le prix net (colonne « prix » autre que le
// prix tarif) ; le prix tarif est gardé pour information. Consommables, services et contrats ne sont pas importés.
const groupeRicoh = cat => { const n = norm(cat);
  if (/grand format/.test(n)) return 'Ricoh · Grand format';
  const t = /imprimante/.test(n) ? 'Imprimantes' : 'Multifonctions', c = /couleur|color/.test(n) ? ' couleur' : /\bn b\b|mono/.test(n) ? ' N&B' : '', f = (n.match(/\ba[0-4]\b/) || [''])[0].toUpperCase();
  return `Ricoh · ${t}${c}${f ? ' ' + f : ''}`; };
const lireRicoh = (f, plan) => {
  const L = f.lignes; let cE = -1, cT = -1, cN = -1, bloc = null, mode = null, sous = '', conso = 0, sansPrix = 0;
  for (let r = 0; r < L.length; r++) {
    const l = ligneDe(L, r), t = l.map(norm), iE = t.indexOf('code edp');
    if (iE >= 0) { cE = iE; cT = t.findIndex(x => /^prix tarif/.test(x));
      const iN = t.findIndex((x, j) => j !== cT && /^prix\b/.test(x)); if (iN >= 0) cN = iN; else if (cN < 0 && cT >= 0) cN = cT + 1;
      bloc = { cat: txt(l[0]) || (bloc ? bloc.cat : ''), modeles: [] }; mode = 'modeles'; continue; }
    if (!bloc) continue;
    const lab = txt(l[0]), c = code(l[cE]), n0 = norm(lab);
    if (!c || !codeOk(c)) {
      if (!lab) continue;
      if (/^options?$/.test(n0)) { mode = 'options'; sous = ''; }
      else if (/^environnement/.test(n0)) { mode = 'options'; sous = 'Environnement'; }
      else if (/^consommable/.test(n0)) mode = 'conso';
      else if (/^(services|contrats)\b/.test(n0)) mode = null;
      else if (mode === 'options' && lab === lab.toUpperCase() && lab.length <= 60) sous = titre(lab);
      else if (mode === 'modeles' && bloc.modeles.length) mode = 'infos';
      if (mode === 'conso' && c) conso++;
      continue; }
    const pn = cN >= 0 ? prix(l[cN]) : null, pt = cT >= 0 ? prix(l[cT]) : null;
    if (mode === 'modeles') {
      if (pn == null) { plan.avertissements.push(`${f.nom} : « ${lab.slice(0, 60)} » sans prix, non importé`); continue; }
      const m = lab.match(/^(.+?)\s+(?:\d+\s*ppm\b|-?\s*en standard\b)/i), modele = (m ? m[1] : nomEtNote(lab)[0]).slice(0, 80);
      const desc = txt(lab.slice(modele.length)).replace(/^[-–:\s]+/, ''), ppm = (lab.match(/(\d+)\s*ppm/i) || [])[1];
      const p = produit(plan, { famille: /grand format/.test(norm(bloc.cat)) ? 'traceur' : 'copieur', reference: c, marque: 'Ricoh', modele, libelle: `Ricoh ${modele}`, pa: pn,
        attributs: { groupe: groupeRicoh(bloc.cat), financable: true, ...(desc ? { description: desc.slice(0, 400) } : {}), ...(pt != null ? { prix_tarif: pt } : {}), ...(ppm ? { ppm: +ppm } : {}) } });
      if (p) bloc.modeles.push(p); continue; }
    if (mode === 'conso') { conso++; continue; }
    if (mode !== 'options' || !bloc.modeles.length) continue;
    if (pn == null) { sansPrix++; continue; }
    const [nom, note] = nomEtNote(lab);
    const op = produit(plan, { famille: 'option_copieur', reference: c, marque: 'Ricoh', libelle: nom, pa: null,
      attributs: { option: true, groupe: sous || 'Options', ...(note ? { description: note.slice(0, 400) } : {}), ...(pt != null ? { prix_tarif: pt } : {}) } });
    bloc.modeles.forEach(m => compat(plan, m, op, pn, 0));
  }
  if (conso) plan.infos.push(`${f.nom} : ${conso} consommables non importés (compris dans le coût copie)`);
  if (sansPrix) plan.infos.push(`${f.nom} : ${sansPrix} options sans prix net, non importées`);
};

// ---------- Catalogue Epson : une feuille par modèle, des feuilles d'options par gamme, les logiciels ----------
// Feuille de modèle : la machine (référence C11…) puis ses configurations et garanties ; en ligne 1, le lien
// « Options X » vers la feuille « Options et Consos X » (plus long début commun). Prix : « Prix revendeur indicatif ».
const groupeEpson = d => { const n = norm(d);
  return `Epson · ${/imprimante/.test(n) ? 'Imprimantes' : 'Multifonctions'}${/couleur/.test(n) ? ' couleur' : /mono/.test(n) ? ' N&B' : ''} ${/\b(sr)?a3\b/.test(n) ? 'A3' : 'A4'}`; };
const lireEpson = (f, plan) => {
  const E = plan.epson || (plan.epson = { machines: [], options: [], conso: 0 });
  if (!plan.apres.includes(lierEpson)) plan.apres.push(lierEpson);
  const L = f.lignes, nf = norm(f.nom), logiciels = /^logiciel/.test(nf), feuilleOptions = /^options?\b/.test(nf);
  const lien = ligneDe(L, 0).map(txt).find(x => /^options?\s/i.test(x)) || '';
  let H = null, section = '', conso = false; const machines = [], locales = [];
  for (let r = 0; r < L.length; r++) {
    const l = ligneDe(L, r), t = l.map(norm), iS = t.indexOf('sku'), pleins = l.map(txt).filter(Boolean);
    if (iS >= 0) { H = { s: iS, d: t.indexOf('description'), p: t.findIndex(x => /^prix/.test(x)) }; continue; }
    if (pleins.length === 1 && !/^[*<]/.test(pleins[0]) && !/^total$/i.test(pleins[0]) && (!H || prix(l[H.p]) == null)) {
      section = pleins[0]; conso = /consommable|encre|cartouche|toner/.test(norm(section)); continue; }
    if (!H) continue;
    const sku = code(l[H.s]), p = prix(l[H.p]), d = txt(l[H.d]).replace(/\s*\*+\s*$/, '');
    if (!sku || !codeOk(sku) || p == null || !d) continue;
    if (conso) { E.conso++; continue; }
    if (logiciels) { produit(plan, { famille: 'option_copieur', reference: sku, marque: 'Epson', libelle: d, pa: p,
      attributs: { option: true, vendable_seul: true, metier: 'solutions', groupe: `Epson · ${titre(section) || 'Logiciels'}`, financable: true } }); continue; }
    if (/^c11/i.test(sku) && !feuilleOptions) {
      const [nom, ...reste] = d.split(/\s+[-–]\s+/), m = produit(plan, { famille: 'copieur', reference: sku, marque: 'Epson', modele: nom, libelle: `Epson ${nom}`, pa: p,
        attributs: { groupe: groupeEpson(d), financable: true, ...(reste.length ? { description: reste.join(', ').replace(/\*+/g, '') } : {}) } });
      if (m && !machines.includes(m)) machines.push(m); continue; }
    locales.push({ sku, d, p, section, garantie: /garantie/.test(norm(section)) || /^cp\d/i.test(sku) });
  }
  if (feuilleOptions) E.options.push({ cle: nf.replace(/^options?( et consos?)?\s+/, ''), nom: f.nom, items: locales });
  else { locales.forEach(o => machines.forEach(m => compat(plan, m, optionEpson(plan, o), o.p, 0)));
    if (machines.length && lien) E.machines.push({ cle: norm(lien).replace(/^options?\s+/, ''), lien, machines }); }
};
const optionEpson = (plan, o) => produit(plan, { famille: 'option_copieur', reference: o.sku, marque: 'Epson', libelle: o.d, pa: null,
  attributs: { option: true, groupe: titre(o.section) || 'Options', ...(o.garantie ? { groupe_exclusif: 'garantie' } : {}) } });
const lierEpson = plan => { const E = plan.epson; if (!E) return;
  E.machines.forEach(x => { const o = E.options.filter(f => x.cle.startsWith(f.cle)).sort((a, b) => b.cle.length - a.cle.length)[0];
    if (!o) { plan.infos.push(`« ${x.lien} » : pas de feuille d'options correspondante, seules les options de la feuille du modèle sont reliées`); return; }
    o.items.forEach(it => { const op = optionEpson(plan, it); x.machines.forEach(m => compat(plan, m, op, it.p, 0)); }); });
  if (E.conso) plan.infos.push(`${E.conso} consommables Epson non importés (compris dans le coût copie)`); };

// ---------- Catalogue des solutions Ricoh (lecteurs de badges, scanners, GED, gestion des impressions…) ----------
// Tableaux : en-tête avec « EDP » et « Prix de cession revendeurs » (prix d'achat), parfois « Prix de vente conseillé »
// ou « Prix public » (prix de vente) et « Prix tarif ». Les lignes d'un seul texte sont des sous-titres (groupe).
// Périodicité : par mois ou par an seulement quand le libellé le dit (« par mois », « 1 mois », « annuel »), quand le
// sous-titre dit « (annuel) », ou quand une note du même sous-titre dit que tous ses tarifs sont par mois. Le reste
// (licences à durée : 12 mois, 1 an, 3 ans…) est compté une fois pour toute la durée.
const lireSolutions = (f, plan) => {
  const L = f.lignes, feuille = titre(txt(f.nom).replace(/\s+VI$/i, '')); let H = null, section = '', attente = [];
  const st = plan.solutions || (plan.solutions = { mois: 0, an: 0, sansPrix: 0 });
  const vider = () => { if (!H) return;
    attente.forEach(x => { const pe = periodeDe(x.nom) || (/\bannuel\b|\bpar an\b/.test(norm(x.section)) ? 'annee' : null) || (NOTE_MOIS.test(norm((H.notes.get(x.section) || []).join(' '))) ? 'mois' : 'unique');
      if (pe === 'mois') st.mois++; else if (pe === 'annee') st.an++;
      produit(plan, { famille: 'option_copieur', reference: x.c, marque: 'Ricoh', libelle: x.nom, pa: x.pa, pv: x.pv, periodicite: pe,
        attributs: { option: true, vendable_seul: true, metier: 'solutions', groupe: x.section ? `${feuille} · ${x.section}` : feuille, financable: pe === 'unique', ...(x.pt != null ? { prix_tarif: x.pt } : {}) } }); });
    attente = []; };
  for (let r = 0; r < L.length; r++) {
    const l = ligneDe(L, r), t = l.map(norm), iE = t.findIndex(x => /\bedp\b/.test(x)), iP = t.findIndex(x => /cession|revendeur/.test(x) && !/total/.test(x));
    if (iE >= 0 && iP >= 0) { vider();
      H = { e: iE, p: iP, v: t.findIndex((x, j) => j !== iP && /vente|public/.test(x) && !/total/.test(x)), t: t.findIndex(x => /tarif/.test(x) && !/total/.test(x)), notes: new Map() };
      const tt = iE > 0 ? txt(l[0]) : ''; if (tt && tt.length <= 80) section = titre(tt); continue; }
    const pleins = l.map(txt).filter(Boolean); if (!pleins.length) continue;
    const c = H ? code(l[H.e]) : '', nom = code(l[0]);
    if (H && c && codeOk(c) && nom) {
      const pa = prix(l[H.p]), pv = H.v >= 0 ? prix(l[H.v]) : null, pt = H.t >= 0 ? prix(l[H.t]) : null;
      if (pa == null && pv == null) { st.sansPrix++; continue; }
      attente.push({ c, nom, pa, pv: pv > 0 ? pv : null, pt, section }); continue; }
    if (pleins.length === 1) { const x = pleins[0];
      if (x.length <= 80 && !/^[*(]|^retour/i.test(x) && !/[.:]$/.test(x)) section = titre(x);
      else if (H) { if (!H.notes.has(section)) H.notes.set(section, []); H.notes.get(section).push(x); } }
  }
  vider();
  if (!plan.apres.includes(bilanSolutions)) plan.apres.push(bilanSolutions);
};
const bilanSolutions = plan => { const s = plan.solutions; if (!s) return;
  plan.avertissements.push(`Solutions Ricoh : ${s.mois} prix comptés par mois et ${s.an} par an (écrit dans le fichier) ; les licences à durée (12 mois, 1 an, 3 ans…) sont comptées une fois pour toute leur durée`);
  if (s.sansPrix) plan.infos.push(`Solutions Ricoh : ${s.sansPrix} lignes sans prix, non importées`); };

// ---------- Tarif HP (PC, écrans, stations, clients légers, accessoires) et Care Packs ----------
// Prix d'achat par quantité (« 1 unité », « 2 à 4 unités », « 5 unités et + »… : paliers) ; prix liste et promotion gardés
// pour information. La matrice de compatibilité des accessoires n'est pas importée.
const QTES_HP = [[/^1 unite/, 1], [/^2 a 4/, 2], [/^5 (unites|pieces|a 9)/, 5], [/^10 a 49/, 10], [/^plus de 50/, 50]];
const GROUPES_HP = [[/portable/, 'Portables'], [/bureau/, 'PC de bureau'], [/ecran/, 'Écrans'], [/station/, 'Stations de travail'], [/client/, 'Clients légers et TPV'], [/docking/, "Stations d'accueil"], [/peripheral/, 'Accessoires']];
const lireHP = (f, plan) => {
  const L = f.lignes, h = L.findIndex(l => (l || []).some(v => norm(v) === 'reference')); if (h < 0) return;
  const H = L[h].map(norm), col = re => H.findIndex(x => re.test(x)), de = (l, c) => (c >= 0 ? txt(l[c]) : '');
  const cR = H.indexOf('reference'), qtes = QTES_HP.map(([re, q]) => [col(re), q]).filter(([c]) => c >= 0);
  const cL = col(/^prix liste/), cPromo = col(/^prix promotion/), cD = H.indexOf('description'), cPl = H.indexOf('plateforme'), cG = H.indexOf('generation'), cPr = H.indexOf('processeur'),
    cM = H.indexOf('memoire'), cS = H.indexOf('stockage'), cE = col(/^ecran$|^taille d ecran/), cOs = H.indexOf('os'), cFin = H.indexOf('new end'), cCat = col(/^categorie de produit/);
  const nf = norm(f.nom), base = (GROUPES_HP.find(([re]) => re.test(nf)) || [null, titre(f.nom)])[1]; let sansPrix = 0;
  for (let r = h + 1; r < L.length; r++) {
    const l = ligneDe(L, r), ref = code(l[cR]); if (!ref || !codeOk(ref)) continue;
    const prixQ = qtes.map(([c, q]) => [q, prix(l[c])]).filter(([, v]) => v != null && v > 0).sort((a, b) => a[0] - b[0]);
    if (!prixQ.length) { sansPrix++; continue; }
    const d = de(l, cD), pl = de(l, cPl), specs = [cPr, cM, cS].map(c => de(l, c)).filter(x => x && x !== '-');
    let lib = d ? (pl && !norm(d).includes(norm(pl)) ? `${pl}, ${d}` : d) : [pl, de(l, cG)].filter(Boolean).join(' ') + (specs.length ? ', ' + specs.join(', ') : '');
    if (!/^hp\b/i.test(lib)) lib = 'HP ' + lib;
    const fin = /end/i.test(de(l, cFin)), cat = de(l, cCat), desc = [de(l, cE), de(l, cOs), fin ? 'fin de série' : ''].filter(x => x && x !== '-').join(', ');
    const pl1 = prix(l[cL]), promo = prix(l[cPromo]);
    const p = produit(plan, { famille: 'service_informatique', reference: ref, marque: 'HP', libelle: lib, pa: prixQ[0][1],
      attributs: { groupe: `HP · ${cat ? titre(cat) : base}`, financable: true, ...(desc ? { description: desc } : {}), ...(pl1 != null ? { prix_liste: pl1 } : {}), ...(promo != null ? { prix_promotion: promo } : {}), ...(fin ? { fin_de_serie: true } : {}) } });
    if (p && prixQ.length > 1) prixQ.forEach(([q, v]) => plan.paliers.push({ ref: [p.famille, p.reference], qte_min: q, pa: rd(v, 4), pv: null }));
  }
  if (sansPrix) plan.infos.push(`${f.nom} : ${sansPrix} références sans prix (configurations sur demande), non importées`);
};
const lireCarePacks = (f, plan) => {
  const L = f.lignes, h = L.findIndex(l => (l || []).some(v => norm(v) === 'ref') && (l || []).some(v => /^prix liste/.test(norm(v)))); if (h < 0) return;
  const H = L[h].map(norm), D = ligneDe(L, h - 1).map(txt), T = D.map(norm), paires = [];
  H.forEach((x, c) => { if (x === 'ref' && /^prix liste/.test(H[c + 1] || '')) paires.push([c, c + 1, D[c] || D[c + 1] || '']); });
  const cType = T.findIndex(x => /type de produit/.test(x)), cProd = T.indexOf('produit'), cDesc = T.indexOf('description');
  for (let r = h + 1; r < L.length; r++) { const l = ligneDe(L, r), desc = cDesc >= 0 ? txt(l[cDesc]) : ''; if (!desc) continue;
    const type = cType >= 0 ? txt(l[cType]) : '', pour = cProd >= 0 ? txt(l[cProd]) : '';
    paires.forEach(([cr, cp, duree]) => { const ref = code(l[cr]), p = prix(l[cp]); if (!ref || !codeOk(ref) || p == null) return;
      produit(plan, { famille: 'service_informatique', reference: ref, marque: 'HP', libelle: `HP Care Pack ${duree ? duree.toLowerCase() + ' ' : ''}: ${desc}`, pv: p,
        attributs: { groupe: `HP · Care Packs${type ? ' ' + type.toLowerCase() : ''}`, ...(pour ? { description: `Pour ${pour}` } : {}) } }); }); }
  plan.avertissements.push(`${f.nom} : Care Packs au prix liste (prix de vente), sans prix d'achat`);
};

// ---------- Analyse d'un classeur ----------
const genreDe = f => {
  const n = norm(f.nom), L = f.lignes.slice(0, 40), cellules = L.flat().map(norm);
  const tete = f.lignes.slice(0, 80).flat().map(norm);
  if (tete.includes('code edp') && tete.includes('code gpc')) return 'ricoh';
  if (tete.includes('sku') && tete.some(x => /^prix revendeur/.test(x))) return 'epson';
  if (tete.some(x => /\bedp\b/.test(x)) && tete.some(x => /cession|revendeur/.test(x) && !/total/.test(x))) return 'solutions';
  if (tete.includes('reference') && tete.some(x => /^1 unite/.test(x))) return 'hp';
  if (tete.includes('ref') && tete.some(x => /^prix liste/.test(x))) return 'hp_care';
  if (/^taux loc/.test(n)) return 'taux';
  if (L.some(l => norm((l || [])[0]) === 'materiel')) return 'matrice';
  if (n === 'ipbx') return 'ipbx';
  if (/fixe/.test(n) && /ssfil|sans fil/.test(n)) return 'postes';
  if (/^casque/.test(n)) return 'casques';
  if (/centrex/.test(n)) return 'centrex';
  if (/trunk/.test(n)) return 'trunk';
  if (n === 'fibre') return 'fibre';
  if (/mobile/.test(n)) return 'mobiles';
  if (/maintenance presta/.test(n)) return 'presta_tel';
  if (cellules.includes('designation produit')) return 'occasion';
  if (/^services$|^pc fixe|^pc portable|nas|pare ?feu|365/.test(n)) return 'sections';
  if (cellules.includes('reference') && cellules.some(x => /prix (d )?achat|prix (de )?vente/.test(x))) return /video/.test(n) ? 'video' : 'presta';
  return null;
};
const LECTEURS = { taux: lireTaux, matrice: lireMatrice, ipbx: lireIpbx, postes: lirePostes, casques: lireCasques, centrex: (f, p) => lireAbonnements(f, p, 'centrex'), trunk: (f, p) => lireAbonnements(f, p, 'trunk'),
  fibre: lireFibre, mobiles: lireMobiles, presta_tel: lirePrestaTel, sections: lireSections, occasion: lireOccasion, video: (f, p) => lireTable(f, p, 'videoprojecteur'), presta: (f, p) => lireTable(f, p, 'service_informatique'),
  ricoh: lireRicoh, epson: lireEpson, solutions: lireSolutions, hp: lireHP, hp_care: lireCarePacks };
const SOURCE_DE = [['tarifs_copieurs', ['matrice', 'video']], ['tarifs_telephonie', ['ipbx', 'postes', 'casques', 'centrex', 'trunk', 'fibre', 'mobiles', 'presta_tel']],
  ['tarifs_informatique', ['sections']], ['presta_informatique', ['presta']], ['occasion', ['occasion']], ['grilles', ['taux']],
  ['catalogue_ricoh', ['ricoh']], ['catalogue_epson', ['epson']], ['solutions_ricoh', ['solutions']], ['catalogue_hp', ['hp', 'hp_care']]];
const analyser = (classeur, fichier = '') => {
  const plan = nouveauPlan(fichier), feuilles = (classeur && classeur.feuilles) || [];
  if (estModele(feuilles)) { lireModele(feuilles, plan); plan.source = 'modele'; }
  else {
    feuilles.forEach(f => { const g = genreDe(f); if (!g) { if (f.lignes.length) plan.infos.push(`Feuille « ${f.nom} » non reconnue, ignorée`); return; }
      plan.genres.add(g);
      try { LECTEURS[g](f, plan); } catch (e) { console.error(e); plan.avertissements.push(`Feuille « ${f.nom} » illisible : ${e.message}`); } });
    plan.apres.forEach(fn => { try { fn(plan); } catch (e) { console.error(e); plan.avertissements.push(`Lecture incomplète : ${e.message}`); } });
    plan.source = (SOURCE_DE.find(([, g]) => g.some(x => plan.genres.has(x))) || [null])[0];
  }
  plan.grilles.forEach((g, i) => { if (!g.bailleur) g.bailleur = `${SOURCES[plan.source] || 'Grille'} : bailleur ${i + 1}`; });
  const I = indexDe(plan), existe = ([fa, ref]) => I.has(`${fa}|${ref}`);
  plan.paliers = plan.paliers.filter(x => existe(x.ref) || !plan.avertissements.push(`Palier pour « ${x.ref[1]} » : produit absent, ignoré`));
  plan.compat = plan.compat.filter(x => (existe(x.modele) && existe(x.option)) || !plan.avertissements.push(`Option « ${x.option[1]} » pour « ${x.modele[1]} » : produit absent, ignorée`));
  plan.regles = plan.regles.filter(x => (!x.sujet || existe(x.sujet)) && (!x.cible || existe(x.cible)));
  return plan;
};
const compter = plan => { const n = {}; plan.produits.forEach(p => { const k = p.attributs.option && !p.attributs.vendable_seul ? 'options' : p.famille; n[k] = (n[k] || 0) + 1; }); return n; };
const verifierFichier = (nom, octets) => {
  if (!octets || !octets.length) return 'Fichier vide (0 octet) : rien à importer.';
  return null;
};

// ---------- Préparation des écritures : identifiants, comparaison avec la base ----------
const idDe = async t => {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('copro:' + t)));
  h[6] = (h[6] & 0x0f) | 0x80; h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
};
// Ordre des clés de jsonb (longueur, puis octets) : la ligne relue du serveur compare égale.
const jsonb = v => Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)).reduce((o, k) => { o[k] = jsonb(v[k]); return o; }, {}) : v;
const TABLES = ['catalogue_produits', 'catalogue_paliers', 'catalogue_compatibilites', 'catalogue_regles', 'grilles_location', 'grilles_location_tranches'];
const preparer = async plans => {
  const S = St(), sources = new Set(plans.map(p => p.source)), complet = sources.has('modele');
  const viv = {}; TABLES.forEach(t => { viv[t] = S.lignes(t); });
  const E = {}; TABLES.forEach(t => { E[t] = []; });
  const parCle = new Map(viv.catalogue_produits.map(r => [`${r.famille}|${r.reference}`, String(r.id)])), ids = new Map();
  // Les photos ne viennent pas des tarifs : un import de prix garde celles du produit.
  const anciens = new Map(viv.catalogue_produits.map(r => [String(r.id), r])), photos = id => { const a = (anciens.get(id) || {}).attributs || {}; return { ...(a.image ? { image: a.image } : {}), ...(a.vues ? { vues: a.vues } : {}) }; };
  const idP = ([fa, ref]) => ids.get(`${fa}|${ref}`);
  for (const plan of plans) for (const p of plan.produits) {
    const k = `${p.famille}|${p.reference}`; if (ids.has(k)) continue;
    const id = parCle.get(k) || await idDe('produit:' + k); ids.set(k, id);
    E.catalogue_produits.push({ id, famille: p.famille, reference: p.reference, marque: p.marque || null, modele: p.modele || null, libelle: p.libelle, fournisseur: p.fournisseur || null,
      pa: rd(p.pa), pv: rd(p.pv), fas_pa: rd(p.fas_pa), fas_pv: rd(p.fas_pv), periodicite: p.periodicite || 'unique', unite: p.unite || null, attributs: jsonb({ ...p.attributs, ...photos(id), source: plan.source }),
      cout_page_min_nb: rd(p.cout_page_min_nb, 5), cout_page_min_couleur: rd(p.cout_page_min_couleur, 5), pack_sav_min_trimestre: rd(p.pack_sav_min_trimestre),
      volume_min_trimestre_nb: rd(p.volume_min_trimestre_nb, 0), volume_min_trimestre_couleur: rd(p.volume_min_trimestre_couleur, 0), actif: p.actif !== false, valide_du: null, valide_au: null, deleted_at: null });
  }
  const cleV = (t, f) => new Map(viv[t].map(r => [f(r), String(r.id)]));
  const kPal = cleV('catalogue_paliers', r => `${r.produit_id}|${+r.qte_min}`), kCo = cleV('catalogue_compatibilites', r => `${r.modele_id}|${r.option_id}`);
  for (const plan of plans) {
    for (const x of plan.paliers) { const pid = idP(x.ref); if (!pid) continue; const k = `${pid}|${+x.qte_min}`;
      E.catalogue_paliers.push({ id: kPal.get(k) || await idDe('palier:' + k), produit_id: pid, qte_min: Math.round(x.qte_min), qte_max: x.qte_max == null ? null : Math.round(x.qte_max), pa: rd(x.pa), pv: rd(x.pv), deleted_at: null }); }
    for (const x of plan.compat) { const m = idP(x.modele), o = idP(x.option); if (!m || !o || m === o) continue; const k = `${m}|${o}`;
      E.catalogue_compatibilites.push({ id: kCo.get(k) || await idDe('compat:' + k), modele_id: m, option_id: o, pa: rd(x.pa), pv: rd(x.pv) || 0, deleted_at: null }); }
    for (const x of plan.regles) { const s = x.sujet ? idP(x.sujet) : null, c = x.cible ? idP(x.cible) : null;
      E.catalogue_regles.push({ id: await idDe(`regle:${s || x.sujet_famille}|${x.regle}|${c || x.cible_famille}`), sujet_produit_id: s, sujet_famille: s ? null : x.sujet_famille || null, regle: x.regle,
        cible_produit_id: c, cible_famille: c ? null : x.cible_famille || null, condition: x.condition ? jsonb(x.condition) : null, message: x.message || null, deleted_at: null }); }
  }
  const gParNom = new Map(viv.grilles_location.map(g => [norm(g.bailleur), String(g.id)])), kTr = cleV('grilles_location_tranches', r => `${r.grille_id}|${+r.duree_trimestres}|${+r.montant_min}`);
  for (const plan of plans) for (const g of plan.grilles) {
    if (!g.garder || !txt(g.bailleur)) continue;
    const gid = gParNom.get(norm(g.bailleur)) || await idDe('grille:' + norm(g.bailleur));
    if (!E.grilles_location.some(x => x.id === gid)) E.grilles_location.push({ id: gid, bailleur: txt(g.bailleur).slice(0, 200), libelle: g.libelle || null, majoration_hors_prelevement: rd(g.majoration || 1.02, 4), actif: true, valide_du: null, valide_au: null, deleted_at: null });
    for (const t of g.tranches) { const k = `${gid}|${t.duree}|${+t.min}`, id = kTr.get(k) || await idDe('tranche:' + k);
      const ligne = { id, grille_id: gid, duree_trimestres: t.duree, montant_min: rd(t.min), montant_max: t.max == null ? null : rd(t.max), coefficient_pct: rd(t.coef, 4), deleted_at: null };
      const i = E.grilles_location_tranches.findIndex(x => x.id === id); if (i >= 0) E.grilles_location_tranches[i] = ligne; else E.grilles_location_tranches.push(ligne); }
  }
  // Retraits : ce que la même source avait importé et qui n'y est plus (tout, pour le modèle Co'Pro).
  const nouv = {}; TABLES.forEach(t => { nouv[t] = new Set(E[t].map(x => x.id)); });
  const sup = {};
  sup.catalogue_produits = viv.catalogue_produits.filter(r => !nouv.catalogue_produits.has(String(r.id)) && (complet || sources.has((r.attributs || {}).source)));
  const touches = new Set([...nouv.catalogue_produits, ...sup.catalogue_produits.map(r => String(r.id))]);
  sup.catalogue_paliers = viv.catalogue_paliers.filter(r => touches.has(String(r.produit_id)) && !nouv.catalogue_paliers.has(String(r.id)));
  sup.catalogue_compatibilites = viv.catalogue_compatibilites.filter(r => (touches.has(String(r.modele_id)) || touches.has(String(r.option_id))) && !nouv.catalogue_compatibilites.has(String(r.id)));
  sup.catalogue_regles = viv.catalogue_regles.filter(r => !nouv.catalogue_regles.has(String(r.id)) && (complet || touches.has(String(r.sujet_produit_id)) || touches.has(String(r.cible_produit_id))));
  sup.grilles_location = complet ? viv.grilles_location.filter(r => !nouv.grilles_location.has(String(r.id))) : [];
  const gTouchees = new Set([...nouv.grilles_location, ...sup.grilles_location.map(r => String(r.id))]);
  sup.grilles_location_tranches = viv.grilles_location_tranches.filter(r => gTouchees.has(String(r.grille_id)) && !nouv.grilles_location_tranches.has(String(r.id)));
  const stats = {};
  TABLES.forEach(t => { const s = stats[t] = { nouveaux: 0, modifies: 0, inchanges: 0, retires: sup[t].length };
    E[t].forEach(x => { const a = S.ligne(t, x.id); if (!a) s.nouveaux++; else if (Object.keys(x).some(k => k !== 'id' && !O.memeValeur(x[k], a[k]))) s.modifies++; else s.inchanges++; }); });
  return { ecritures: E, suppressions: sup, stats };
};
const pause = () => new Promise(r => setTimeout(r, 0));
const appliquer = async (plans, { surProgres } = {}) => {
  const S = St(), P = await preparer(plans), ordre = ['catalogue_produits', 'catalogue_paliers', 'catalogue_compatibilites', 'catalogue_regles', 'grilles_location', 'grilles_location_tranches'];
  const total = ordre.reduce((t, k) => t + P.ecritures[k].length + P.suppressions[k].length, 0); let fait = 0;
  const pas = async () => { fait++; if (fait % 25 === 0) { if (surProgres) surProgres(fait, total); await pause(); } };
  for (const t of ordre) for (const l of P.ecritures[t]) { await S.enregistrer(t, l); await pas(); }
  for (const t of [...ordre].reverse()) for (const l of P.suppressions[t]) { await S.supprimer(t, String(l.id)); await pas(); }
  if (surProgres) surProgres(total, total);
  return P.stats;
};

// Classeur .xlsx : écrit par xlsx.js (Xlsx.ecrire).
const classeurXlsx = feuilles => window.Xlsx.ecrire(feuilles);
const AIDE = [["Modèle Co'Pro : un produit par ligne. Prix hors taxes, en euros."], [''],
  ['Référence', 'Identifiant unique du produit dans sa famille (gardé d\'un import à l\'autre).'], ['Famille', FAMILLES.join(', ')],
  ['Prix', "Prix d'achat : la marge du commercial s'ajoute. Prix de vente : prix fixe du tarif."], ['Périodicité', 'unique, mois, trimestre ou annee'],
  ['Option', 'oui pour une option (socle, finition, forfait…) : ses prix par modèle vont dans la feuille Options ; 0 et 0 = option incluse.'],
  ['Paliers', 'Prix selon la quantité commandée (à partir de « Quantité mini »).'], ['Règles', 'requiert, incompatible ou recommande ; « Quantité mini » facultative.'],
  ['Location', 'Une ligne par durée et par tranche de montant : coefficient trimestriel en % du montant financé.'],
  ['Remplacement', "Importer ce modèle remplace tout le catalogue et toutes les grilles de location."]];
const modeleXlsx = d => classeurXlsx([...Object.keys(EN_TETES).map(k => [k, [EN_TETES[k], ...((d && d[k]) || [])]]), ['Aide', AIDE]]);
// Le catalogue de la base, au format du modèle (pour le corriger puis le réimporter).
const donneesBase = () => {
  const S = St(); if (!S || !S.pret) return null;
  const P = S.lignes('catalogue_produits'), parId = new Map(P.map(p => [String(p.id), p])), v = x => (x == null ? '' : x), b = x => (x == null ? '' : x ? 'oui' : 'non');
  const ref = id => parId.get(String(id)) || {};
  return {
    Produits: P.map(p => { const a = p.attributs || {}; return [v(p.reference), p.famille, v(a.groupe), v(p.marque), v(p.modele), p.libelle, v(a.description), v(p.pa), v(p.pv), v(p.fas_pa), v(p.fas_pv), p.periodicite,
      b(a.financable), a.option ? 'oui' : '', v(a.groupe_exclusif), a.vendable_seul ? 'oui' : '', v(p.cout_page_min_nb), v(p.cout_page_min_couleur), v(p.pack_sav_min_trimestre), v(p.volume_min_trimestre_nb),
      v(p.volume_min_trimestre_couleur), v(a.max_utilisateurs), a.poste ? 'oui' : '', a.acces_internet ? 'oui' : '', a.requiert_acces_internet ? 'oui' : '', v(a.metier), p.actif === false ? 'non' : 'oui']; }),
    Paliers: S.lignes('catalogue_paliers').filter(x => parId.has(String(x.produit_id))).map(x => [v(ref(x.produit_id).reference), ref(x.produit_id).famille, x.qte_min, v(x.pa), v(x.pv)]),
    Options: S.lignes('catalogue_compatibilites').filter(x => parId.has(String(x.modele_id)) && parId.has(String(x.option_id))).map(x => [v(ref(x.modele_id).reference), ref(x.modele_id).famille, v(ref(x.option_id).reference), ref(x.option_id).famille, v(x.pa), v(x.pv)]),
    'Règles': S.lignes('catalogue_regles').map(x => [v(ref(x.sujet_produit_id).reference), x.sujet_produit_id ? ref(x.sujet_produit_id).famille : v(x.sujet_famille), x.regle, v(ref(x.cible_produit_id).reference), x.cible_produit_id ? ref(x.cible_produit_id).famille : v(x.cible_famille), v(x.condition && x.condition.quantite_min), v(x.message)]),
    Location: S.lignes('grilles_location_tranches').map(t => { const g = S.ligne('grilles_location', t.grille_id); return g && !g.deleted_at ? [g.bailleur, v(g.majoration_hors_prelevement), t.duree_trimestres, v(t.montant_min), v(t.montant_max), v(t.coefficient_pct)] : null; }).filter(Boolean)
  };
};

// ---------- Fenêtre d'import ----------
const IMP = { fichiers: [], etape: 'choix', prog: [0, 0], prep: null, resultat: null, erreur: null };
const statsHTML = st => `<table class="tarif-t"><thead><tr><th></th><th class="num">Nouveaux</th><th class="num">Modifiés</th><th class="num">Inchangés</th><th class="num">Retirés</th></tr></thead><tbody>${[['catalogue_produits', 'Produits et options'], ['catalogue_paliers', 'Prix par quantité'], ['catalogue_compatibilites', 'Options par modèle'], ['catalogue_regles', 'Règles de vente'], ['grilles_location', 'Grilles de location'], ['grilles_location_tranches', 'Tranches de location']].map(([t, l]) => { const s = st[t]; return `<tr><td>${l}</td><td class="num">${s.nouveaux}</td><td class="num">${s.modifies}</td><td class="num">${s.inchanges}</td><td class="num">${s.retires}</td></tr>`; }).join('')}</tbody></table>`;
const listeMsg = (l, k) => l.length ? `<div class="alerte ${k}">${window.Copro.icon(k === 'warn' ? 'alerte' : 'info')}<span>${l.slice(0, 6).map(esc).join('<br>')}${l.length > 6 ? `<br>Et ${l.length - 6} autre${l.length > 7 ? 's' : ''}.` : ''}</span></div>` : '';
const ficheHTML = (f, i) => { const C1 = window.Copro;
  if (f.erreur || !f.plan) return `<div class="tarif-f"><b>${esc(f.nom)}</b><div class="alerte bad">${C1.icon('alerte')}<span>${esc(f.erreur || 'Fichier illisible')}</span></div><div class="acts"><button class="btn sm" data-tarifretirer="${i}">Retirer</button></div></div>`;
  const p = f.plan, n = compter(p);
  return `<div class="tarif-f"><b>${esc(f.nom)}</b><small class="sub">${esc(SOURCES[p.source] || 'Tarifs')} : ${p.produits.length} produit${p.produits.length > 1 ? 's' : ''} et options, ${p.compat.length} prix d'option par modèle, ${p.paliers.length} palier${p.paliers.length > 1 ? 's' : ''}, ${p.grilles.length} grille${p.grilles.length > 1 ? 's' : ''} de location</small>
    ${Object.keys(n).length ? `<table class="tarif-t"><tbody>${Object.entries(n).map(([k, x]) => `<tr><td>${esc(k === 'options' ? 'Options' : NOM_FAMILLE[k] || k)}</td><td class="num">${x}</td></tr>`).join('')}</tbody></table>` : ''}
    ${p.grilles.map((g, j) => `<div class="tarif-g"><input type="checkbox" data-gok="${i}:${j}" ${g.garder ? 'checked' : ''} aria-label="Importer cette grille"><label class="f">Bailleur de « ${esc(g.libelle)} » (${g.tranches.length} taux)<input type="text" data-gnom="${i}:${j}" value="${esc(g.bailleur)}" list="tarifbail" autocomplete="off"></label></div>`).join('')}
    ${listeMsg(p.avertissements, 'warn')}${listeMsg(p.infos, 'info')}
    <div class="acts"><button class="btn sm" data-tarifretirer="${i}">Retirer</button></div></div>`; };
const contenuHTML = () => { const C1 = window.Copro, ok = IMP.fichiers.filter(f => f.plan && !f.erreur);
  if (IMP.etape === 'ecriture') return `<h2>Import des tarifs</h2><div class="tarif-p"><p>Écriture dans le catalogue : ${IMP.prog[0]} sur ${IMP.prog[1]}.</p><div class="prog on"><i style="width:${IMP.prog[1] ? Math.round(IMP.prog[0] / IMP.prog[1] * 100) : 0}%"></i></div><p class="sub mt">Tu peux fermer cette fenêtre : l'import continue et part au serveur dès que possible.</p></div>`;
  if (IMP.etape === 'fin') return `<h2>Tarifs importés</h2>${IMP.erreur ? `<div class="alerte bad">${C1.icon('alerte')}<span>${esc(IMP.erreur)}</span></div>` : `<div class="alerte ok">${C1.icon('check')}<span>Le catalogue est à jour sur ce poste ; il part au serveur avec la synchronisation.</span></div>`}${IMP.resultat ? statsHTML(IMP.resultat) : ''}<div class="acts"><button class="btn pri" data-close>Fermer</button></div>`;
  if (IMP.etape === 'apercu' && IMP.prep) { const st = IMP.prep.stats, ret = st.catalogue_produits.retires;
    return `<h2>Vérifie avant d'importer</h2><p class="sub">${ok.map(f => esc(f.nom)).join(', ')}</p>${statsHTML(st)}
    ${ret ? `<div class="alerte warn">${C1.icon('alerte')}<span>${ret} produit${ret > 1 ? 's' : ''} absent${ret > 1 ? 's' : ''} des nouveaux fichiers ${ret > 1 ? 'seront retirés' : 'sera retiré'} du catalogue. Les simulations déjà faites gardent leurs lignes jusqu'à leur prochaine ouverture.</span></div>` : ''}
    <div class="acts"><button class="btn pri" id="tarifok">${C1.icon('check')}Confirmer l'import</button><button class="btn" id="tarifretour">Retour</button></div>`; }
  const noms = [...new Set([...(St() && St().pret ? St().lignes('grilles_location').map(g => g.bailleur) : []), ...IMP.fichiers.flatMap(f => f.plan ? f.plan.grilles.map(g => g.bailleur) : [])])];
  return `<h2>Importer les tarifs</h2><p class="sub">Classeurs TARIFS de l'équipe (.xlsx) ou modèle Co'Pro (.xlsx ou .csv). Un nouvel import remplace les tarifs de la même source ; rien n'est écrit avant ta confirmation.</p>
    <div class="tarif-fic">${IMP.fichiers.map(ficheHTML).join('') || '<p class="empty">Aucun fichier choisi.</p>'}</div><datalist id="tarifbail">${noms.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="acts"><button class="btn pri" id="tarifajout">${C1.icon('upload')}Ajouter un fichier</button><button class="btn" id="tarifmodele">${C1.icon('doc')}Modèle Co'Pro</button><button class="btn" id="tarifapercu" ${ok.length ? '' : 'disabled'}>Vérifier l'import</button><button class="btn ghost" data-close>Fermer</button></div>`; };
const afficher = () => { const C1 = window.Copro, el = C1.$('#tarifimp'); if (el && !C1.$('#modal').hidden) el.innerHTML = contenuHTML(); else C1.modal(`<div id="tarifimp">${contenuHTML()}</div>`, true); };
const ouvrirImport = () => { const C1 = window.Copro;
  if (!C1.isAdmin()) { C1.toast("Import des tarifs réservé à l'administrateur, double authentification validée"); return; }
  if (IMP.etape !== 'ecriture') Object.assign(IMP, { fichiers: [], etape: 'choix', prep: null, resultat: null, erreur: null });
  afficher(); };
const ajouterFichier = async () => { const N = window.Natif;
  let chemin; try { chemin = await N.choisirFichier({ titre: 'Fichier de tarifs', filtres: [{ nom: 'Excel (.xlsx, .xlsb) ou CSV', extensions: ['xlsx', 'xlsb', 'csv'] }] }); } catch (e) { window.Copro.toast(e.message); return; }
  if (!chemin) return;
  const nom = N.nomFichier(chemin), f = { nom };
  try {
    const octets = await N.lireFichier(chemin), m = verifierFichier(nom, octets); if (m) throw new Error(m);
    f.plan = analyser(await window.Xlsx.lire(octets, nom), nom);
    if (!f.plan.produits.length && !f.plan.grilles.length) f.erreur = 'Aucun tarif reconnu dans ce fichier : utilise le modèle Co\'Pro.';
  } catch (e) { f.erreur = e.message; }
  IMP.fichiers.push(f); afficher(); };
const exporterModele = async () => { try { const n = await window.Natif.enregistrerFichier('modele-tarifs-copro.xlsx', modeleXlsx(donneesBase()), [{ nom: 'Excel', extensions: ['xlsx'] }]); if (n) window.Copro.toast("Modèle Co'Pro enregistré"); } catch (e) { window.Copro.toast(e.message); } };
const plansChoisis = () => IMP.fichiers.filter(f => f.plan && !f.erreur).map(f => f.plan);
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('button'); if (!t || !t.closest('#tarifimp')) return;
  if (t.id === 'tarifajout') ajouterFichier();
  if (t.id === 'tarifmodele') exporterModele();
  if (t.dataset.tarifretirer) { IMP.fichiers.splice(+t.dataset.tarifretirer, 1); afficher(); }
  if (t.id === 'tarifretour') { IMP.etape = 'choix'; afficher(); }
  if (t.id === 'tarifapercu') preparer(plansChoisis()).then(p => { IMP.prep = p; IMP.etape = 'apercu'; afficher(); }).catch(err => window.Copro.toast(err.message));
  if (t.id === 'tarifok') { if (!window.Copro.isAdmin()) { window.Copro.toast("Import réservé à l'administrateur"); return; }
    IMP.etape = 'ecriture'; IMP.prog = [0, 0]; afficher();
    appliquer(plansChoisis(), { surProgres: (a, b) => { IMP.prog = [a, b]; const el = window.Copro.$('#tarifimp'); if (el && IMP.etape === 'ecriture') el.innerHTML = contenuHTML(); } })
      .then(st => { IMP.resultat = st; IMP.erreur = null; }).catch(err => { IMP.erreur = err.message; })
      .then(() => { IMP.etape = 'fin'; if (window.Copro.$('#tarifimp')) afficher(); else window.Copro.toast(IMP.erreur ? 'Import des tarifs interrompu : ' + IMP.erreur : 'Tarifs importés'); }); }
});
document.addEventListener('input', e => { const el = e.target; if (!el.dataset || !el.dataset.gnom) return; const [i, j] = el.dataset.gnom.split(':').map(Number), f = IMP.fichiers[i]; if (f && f.plan && f.plan.grilles[j]) f.plan.grilles[j].bailleur = el.value; });
document.addEventListener('change', e => { const el = e.target; if (!el.dataset || !el.dataset.gok) return; const [i, j] = el.dataset.gok.split(':').map(Number), f = IMP.fichiers[i]; if (f && f.plan && f.plan.grilles[j]) f.plan.grilles[j].garder = el.checked; });

window.Copro = window.Copro || {};
window.Copro.tarifs = { ouvrirImport, analyser, preparer, appliquer, verifierFichier, modeleXlsx, exporterModele, idDe, _classeurXlsx: classeurXlsx };
}
