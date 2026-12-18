// Simulateur : ce que le client paie aujourd'hui, la proposition chiffrée sur le catalogue (window.CAT, voir
// catalogue.js), le comparatif et le rapport client. Une simulation par compte, enregistrée automatiquement
// dans « simulations » (situation_actuelle, offre, totaux).
// Factures et contrats : le fichier part dans le stockage privé « documents » (plus une ligne « documents »),
// puis il est lu par l'IA (PDF, JPEG, PNG : fonction « assistant », mode extraction_document) ou relevé dans
// le tableur (.xlsx, .csv). Le commercial vérifie les valeurs lues avant qu'elles remplissent « Aujourd'hui ».
{
const C = window.Copro, S = C.S, esc = C.esc, CAT = window.CAT, O = window.Outils;
const St = () => window.Store;
const eur = C.eur, e2 = C.eur2, nf = n => Math.round(n).toLocaleString('fr-FR');
const cpcF = n => n.toLocaleString('fr-FR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' €';
const pctF = n => (+n.toFixed(2)).toLocaleString('fr-FR');
const P = id => CAT.produit(id);
const court = n => String(n || '').replace(/^Mairie d(e |')/, '');
const r2 = n => Math.round((+n || 0) * 100) / 100;
const nombre = v => { const n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : null; };
const METIER_DB = { Copieurs: 'copieurs', 'Téléphonie': 'telephonie', Internet: 'internet', Informatique: 'informatique' };
let uid = 1;
// Marge de départ : celle du tarif quand il donne l'achat et la vente, sinon la marge cible.
const margeDepart = p => (p.pv != null && p.pa != null ? { mu: '€', mv: +(p.pv - p.pa).toFixed(2) } : { mu: '%', mv: CAT.margeCible });
const ligne = (ref, q = 1, extra = {}) => ({ uid: uid++, ref, q, ...margeDepart(P(ref)), opts: [], ...extra });

// ---------- Contrats copieur en cours : location et maintenance, deux contrats distincts ----------
// Location : le bailleur finance le copieur (loyers, échéances, fin) ; c'est elle seule que l'on rachète.
// Maintenance : le prestataire facture le coût des pages et un forfait, avec sa propre fin et son préavis.
const PERIODES = [['mois', 'par mois', 1], ['trimestre', 'par trimestre', 3], ['semestre', 'par semestre', 6], ['annee', 'par an', 12]];
const div = per => (PERIODES.find(p => p[0] === per) || PERIODES[0])[2];
const perMot = per => ({ mois: 'mois', trimestre: 'trimestre', semestre: 'semestre', annee: 'an' })[per] || 'mois';
// Tout est compté hors taxes ; un montant saisi TTC (facture) est ramené au HT avec une TVA à 20 %.
const TVA = 0.2, enHT = (v, taxe) => taxe === 'ttc' ? v / (1 + TVA) : v;
const LOC0 = { bailleur: '', debut: '', duree: null, fin: '', taxe: 'ht', loyer: null, perLoyer: 'trimestre', terme: 'a_echoir', hausse: null, arrondi: 'centime', src: null };
const MAINT0 = { fournisseur: '', finMaint: '', taxeM: 'ht', maintenance: null, perMaint: 'trimestre', cpcNb: null, cpcCoul: null, srcM: null };
const CONTRAT0 = { ...LOC0, ...MAINT0 };
const AUTO = { loyer: 'k-loyer', copies: 'k-copies', maint: 'k-maint' };
const moisRestants = fin => { const j = fin ? O.joursEntre(fin) : null; return j > 0 ? Math.ceil(j / 30.44) : 0; };
// Les deux contrats deviennent des lignes de « Aujourd'hui », par mois et HT.
const syncContrat = s => {
  const k = s.contrat, voulu = {}, hL = v => enHT(v, k.taxe), hM = v => enHT(v, k.taxeM);
  if (k.loyer > 0) { const fl = finLoc(k), reste = moisRestants(fl ? O.jourISO(fl) : null); voulu[AUTO.loyer] = { m: 'Copieurs', l: 'Loyer du copieur' + (k.bailleur ? ` (${k.bailleur})` : ''), v: r2(hL(k.loyer) / div(k.perLoyer)), src: k.src || null, ...(reste ? { reste } : {}) }; }
  if (k.cpcNb > 0 || k.cpcCoul > 0) voulu[AUTO.copies] = { m: 'Copieurs', l: 'Pages imprimées (contrat de maintenance)', v: r2(hM((k.cpcNb > 0 ? s.volumes.nb * k.cpcNb : 0) + (k.cpcCoul > 0 ? s.volumes.coul * k.cpcCoul : 0))), src: k.srcM || null };
  if (k.maintenance > 0) voulu[AUTO.maint] = { m: 'Copieurs', l: 'Forfait de maintenance' + (k.fournisseur ? ` (${k.fournisseur})` : ''), v: r2(hM(k.maintenance) / div(k.perMaint)), src: k.srcM || null };
  Object.values(AUTO).forEach(id => {
    const i = s.actuel.findIndex(a => a.id === id), w = voulu[id] && { id, ...voulu[id], auto: 1 };
    if (i >= 0 && !w) s.actuel.splice(i, 1); else if (i >= 0) s.actuel[i] = w; else if (w) s.actuel.push(w);
  });
};
// Contrat enregistré avant la séparation : un seul document source pour les deux.
const lireContrat = k => ({ ...CONTRAT0, ...(k || {}), ...(k && k.src && !('srcM' in k) ? { srcM: k.src } : {}) });

// ---------- Rachat du contrat de location ----------
// Nous soldons le contrat de location du client et l'intégrons à notre proposition, comme les feuilles « Calcul
// rachat » et « Calcul solde » de l'équipe : pour chaque poste, prix HT par période × quantité restante × (1 + pénalité,
// ou − abattement), puis frais de résiliation et valeur résiduelle. Quantité restante, au choix :
//   échéances : loyers encore dus à la date du rachat, comptés sur l'échéancier (terme à échoir ou échu) ;
//   prorata : mois restants jusqu'à la fin (DATEDIF « m » d'Excel) ÷ mois par période, fraction comprise.
// Le solde écrit du bailleur, s'il est connu, remplace l'estimation de la location. La maintenance est un contrat
// distinct : son engagement restant (forfait, copies facturées au minimum) ne s'ajoute que si on le coche, comme les
// autres postes à solder (abonnements, services). Pénalité par défaut : paramètre « rachat » (Administration).
// Rachat en 2x (type « rachat2x ») : nous prenons en charge les loyers jusqu'à l'arrêt du contrat (sans pénalité), puis
// soldons les échéances restantes à cette date, financées par un second contrat.
const RACHAT0 = { date: '', pct: null, frais: 0, vr: 0, taux: 0, montant: null, n: null, decompte: 'echeances', maint: false, prixM: null, pctM: 0, autres: [], date2: '', montant2: null };
const midi = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const ajoutMois = (d, m) => { const x = new Date(d.getFullYear(), d.getMonth() + m, 1), j = Math.min(d.getDate(), new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()); x.setDate(j); return x; };
// Veille et lendemain au calendrier (pas à 24 h près : le passage à l'heure d'été décalerait le jour).
const veille = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1), lendemain = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
// Mois entiers de a à b, comme DATEDIF(a ; b ; "m") d'Excel (0 si b précède a).
const datedifM = (a, b) => !a || !b || b < a ? 0 : Math.max(0, (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0));
// Restant affiché à deux décimales au plus (2,67 trimestres).
const r2a = v => +(+v).toFixed(2);
const dateRachat = s => { const d = O.lireDate(s.rachat.date); return d ? midi(d) : ajoutMois(midi(new Date()), 1); };
// Fin du contrat : la date saisie, sinon début + durée en mois (veille de DATE.MOIS(début ; durée), dernier jour couvert).
const finLoc = k => { const f = O.lireDate(k.fin); if (f) return midi(f); const d = O.lireDate(k.debut), n = Math.round(+k.duree); return d && n > 0 ? veille(ajoutMois(midi(d), n)) : null; };
const debutLoc = k => { const d = O.lireDate(k.debut); if (d) return midi(d); const f = O.lireDate(k.fin), n = Math.round(+k.duree); return f && n > 0 ? ajoutMois(lendemain(midi(f)), -n) : null; };
// Échéances encore dues à la date D. Les périodes se comptent à rebours depuis la fin du contrat : la dernière
// période se termine le jour de fin. Terme à échoir : chaque loyer est dû au premier jour de sa période (celui de la
// période en cours est déjà payé). Terme échu : au dernier jour (la période en cours reste due).
const echeancesDues = (k, D) => { const f = finLoc(k); if (!f) return null;
  const P = div(k.perLoyer), apres = lendemain(f), L = [];
  for (let i = 1; i <= 600; i++) {
    const debut = ajoutMois(apres, -i * P), finP = ajoutMois(apres, -(i - 1) * P), du = k.terme === 'echu' ? veille(finP) : debut;
    if (midi(du) < D) break; L.push(midi(du));
  }
  return L.reverse(); };
// Premier jour de la période d'une échéance (terme échu : l'échéance tombe le dernier jour).
const debutPeriode = (k, d) => k.terme === 'echu' ? ajoutMois(lendemain(d), -div(k.perLoyer)) : d;
// Loyers progressifs : le loyer saisi est celui facturé aujourd'hui ; il augmente de « hausse » % à chaque anniversaire du contrat.
const progressif = k => +k.hausse > 0 && !!debutLoc(k);
// Année du contrat où tombe la date d (0 la première).
const anneeLoc = (k, d) => Math.floor(datedifM(debutLoc(k), d) / 12);
// Loyer d'une échéance, comme l'échéancier du bailleur : loyer de la 1re année × (1 + hausse)^année, arrondi au centime ou
// à l'euro. Le loyer de la 1re année se retrouve à partir de celui d'aujourd'hui ; l'année en cours garde le loyer saisi.
const loyerA = (k, L, d, ref) => { if (!progressif(k)) return L; const a = anneeLoc(k, d), b = anneeLoc(k, ref); if (a === b) return L;
  const ar = v => k.arrondi === 'euro' ? Math.round(v) : Math.round(v * 100) / 100, q = 1 + k.hausse / 100;
  return ar(ar(L / Math.pow(q, b)) * Math.pow(q, a)); };
const param = k => { try { const st = St(), l = st && st.pret ? st.ligne('parametres', k) : null; return l && !l.deleted_at && l.valeur && typeof l.valeur === 'object' ? l.valeur : null; } catch (e) { return null; } };
const pctDefaut = () => { const v = param('rachat'), n = v ? Number(v.penalite_pct) : NaN; return Number.isFinite(n) ? n : 0; };
const pctDe = R => R.pct == null || R.pct === '' || !isFinite(+R.pct) ? pctDefaut() : +R.pct;
// Solde de la location à la date X : loyers restants, actualisation, pénalité (ou abattement), frais, valeur résiduelle.
const soldeLoc = (k, R, X, nManuel) => {
  const L = enHT(+k.loyer, k.taxe), P = div(k.perLoyer), f = finLoc(k), prorata = R.decompte === 'prorata', auj = midi(new Date()), pct = pctDe(R);
  const dues = f ? echeancesDues(k, X) : null, mois = f ? datedifM(X, lendemain(f)) : null, manuel = nManuel != null;
  const auto = prorata ? (mois == null ? null : mois / P) : dues ? dues.length : null;
  const n = manuel ? (prorata ? Math.max(0, nManuel) : Math.max(0, Math.round(nManuel))) : auto;
  if (n == null) return { L, P, D: X, n: null, auto, dues: null, dates: [], prorata, pct, manuel };
  // Flux de loyers : un par échéance, ou un par mois au prorata (le dernier mois au besoin partiel).
  const flux = [];
  if (prorata) { const m = manuel ? n * P : mois; for (let i = 0; i < Math.ceil(m - 1e-9); i++) { const d = ajoutMois(X, i); flux.push({ d, v: loyerA(k, L, d, auj) / P * Math.min(1, m - i) }); } }
  else (!manuel && dues ? dues : Array.from({ length: n }, (_, i) => ajoutMois(X, i * P))).forEach(d => flux.push({ d, v: loyerA(k, L, debutPeriode(k, d), auj) }));
  const loyers = prorata && !progressif(k) ? L * n : flux.reduce((t, x) => t + x.v, 0), taux = +R.taux || 0;
  const actu = taux > 0 ? flux.reduce((t, x) => t + x.v / Math.pow(1 + taux / 100, Math.max(0, (x.d - X) / (365.25 * 864e5))), 0) : loyers;
  const indem = loyers * pct / 100, frais = +R.frais || 0, vr = +R.vr || 0, dates = prorata ? [] : flux.map(x => x.d);
  return { L, P, D: X, n, mois, manuel, auto, dues, prorata, dates, montants: prorata ? [] : flux.map(x => x.v), du: dates[0] || null, au: dates[dates.length - 1] || null,
    progressif: progressif(k), loyers, taux, actu, pct, indem, frais, vr, estime: actu + indem + frais + vr };
};
// Engagement de maintenance restant (contrat distinct, ajouté seulement s'il est coché) : forfait + pages facturées, par période.
const maintRachat = (s, D, R = s.rachat) => { const k = s.contrat, PM = div(k.perMaint), f = O.lireDate(k.finMaint);
  const pages = (k.cpcNb > 0 ? (+s.volumes.nb || 0) * k.cpcNb : 0) + (k.cpcCoul > 0 ? (+s.volumes.coul || 0) * k.cpcCoul : 0);
  const auto = r2(enHT(k.maintenance > 0 ? +k.maintenance : 0, k.taxeM) + enHT(pages, k.taxeM) * PM);
  const prix = R.prixM != null && R.prixM !== '' && isFinite(+R.prixM) ? +R.prixM : auto, pct = +R.pctM || 0;
  // Compté comme la location (même terme), sur la fin et la périodicité du contrat de maintenance.
  const qte = !f ? null : R.decompte === 'prorata' ? datedifM(D, lendemain(midi(f))) / PM : (echeancesDues({ fin: k.finMaint, perLoyer: k.perMaint, terme: k.terme }, D) || []).length;
  return { prix, auto, PM, qte, pct, total: qte == null ? 0 : prix * qte * (1 + pct / 100) }; };
const autresRachat = s => (Array.isArray(s.rachat.autres) ? s.rachat.autres : []).map(x => ({ ...x, total: (+x.prix || 0) * (+x.qte || 0) * (1 + (+x.pct || 0) / 100) }));
// Types « rachat » (en une fois) et « rachat2x » (en deux fois : échéancier seulement, sans solde écrit en une fois).
const estRachat = s => s.type === 'rachat' || s.type === 'rachat2x';
const rachatsDe = s => s.type === 'rachat2x' ? { ...s.rachat, decompte: 'echeances', n: null, montant: null, taux: 0 } : s.rachat;
const rachatCalc = s => { const k = s.contrat, R = rachatsDe(s); if (!(k.loyer > 0)) return null;
  const D = dateRachat(s), manuel = R.n != null && R.n !== '' && isFinite(+R.n), a = soldeLoc(k, R, D, manuel ? +R.n : null);
  if (a.n == null) return a;
  const m = R.maint ? maintRachat(s, D, R) : null, autres = autresRachat(s), ext = (m ? m.total : 0) + autres.reduce((t, x) => t + x.total, 0);
  const bailleur = +R.montant > 0 ? +R.montant : null, loc = bailleur != null ? bailleur : a.estime;
  const r = { ...a, maint: m, autres, ext, estimeLoc: a.estime, estime: a.estime + ext, bailleur, loc, total: loc + ext };
  r.finance = r.total;
  if (s.type === 'rachat2x') { r.deux = deuxFois(s, r, R); if (r.deux.ok) r.finance = r.deux.total1; }
  return r; };
// Rachat en deux fois : étape 1, nous prenons en charge les loyers dus avant la seconde étape (sans pénalité) et les
// autres postes ; étape 2, le solde de la location à cette date (pénalité, frais, valeur résiduelle), par un second contrat.
const deuxFois = (s, r, R = rachatsDe(s)) => { const k = s.contrat, D = r.D, tout = echeancesDues(k, D) || [];
  if (!finLoc(k)) return { ok: false, msg: 'Indique la fin du contrat de location : le rachat en deux fois suit son échéancier.' };
  if (tout.length < 2) return { ok: false, msg: 'Il faut au moins deux échéances restantes pour racheter en deux fois.' };
  const lu = O.lireDate(R.date2), D2 = lu ? midi(lu) : tout[Math.floor(tout.length / 2)];
  if (D2 <= D) return { ok: false, D2, msg: 'La seconde étape doit venir après la date du rachat.' };
  if (D2 > finLoc(k)) return { ok: false, D2, msg: 'La seconde étape doit tomber avant la fin du contrat de location.' };
  const auj = midi(new Date()), cov = tout.filter(d => d < D2), montants = cov.map(d => loyerA(k, r.L, debutPeriode(k, d), auj)), couverts = montants.reduce((t, v) => t + v, 0);
  const e2 = soldeLoc(k, R, D2, null), b2 = +R.montant2 > 0 ? +R.montant2 : null, total2 = b2 != null ? b2 : e2.estime, total1 = couverts + r.ext;
  return { ok: true, D2, auto: !lu, cov, montants, couverts, etape2: e2, bailleur2: b2, total1, total2, gain: r.total - total1 - total2 }; };

// ---------- Types d'offre ----------
// Chaque type n'affiche que ses étapes : un nouvel équipement n'a ni factures à lire ni comparatif.
const TYPES_OFFRE = {
  creation: { nom: 'Nouvel équipement', ico: 'ajout', d: "Le client s'équipe : rien à remplacer, ni factures à lire ni comparatif.", e1: null },
  remplacement: { nom: 'Remplacement', ico: 'refresh', d: 'Il paie déjà un équipement ou des abonnements : on lit ses factures et on compare.', e1: "Aujourd'hui" },
  rachat: { nom: 'Rachat de contrat', ico: 'euro', d: 'On solde son contrat de location en cours et on intègre le rachat à notre offre.', e1: 'Contrat à racheter' },
  rachat2x: { nom: 'Rachat en 2x', ico: 'cal', d: 'On prend ses loyers en charge, puis on arrête son contrat à une seconde date : le rachat s’étale sur deux contrats.', e1: 'Contrat à racheter' }
};
const etapes = s => [...(TYPES_OFFRE[s.type] && TYPES_OFFRE[s.type].e1 ? ['actuel'] : []), 'offre', 'fin'];
// Simulation enregistrée avant les types : on le déduit de ce qu'elle contient (rien : le choix est demandé). Le type
// « reprise » n'existe plus : déduit de même. Un rachat « en deux fois » (réglage de la carte du rachat) devient « rachat2x ».
const typeDeduit = (s, o) => { if (o.type === 'rachat' && o.rachat && o.rachat.mode === 'deux') return 'rachat2x'; if (TYPES_OFFRE[o.type]) return o.type;
  if (s.contrat.loyer > 0 && (!o.fin || o.fin.rachat !== false)) { const r = rachatCalc(s); if (r && r.n > 0) return 'rachat'; }
  return s.docs.length || s.actuel.length ? 'remplacement' : s.lignes.length ? 'creation' : null; };

// ---------- État d'une simulation (une par compte) ----------
S.sims = S.sims || {};
const canon = v => JSON.stringify(trier(v));
const trier = v => Array.isArray(v) ? v.map(trier) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = trier(v[k]); return o; }, {}) : v;
// Grille et durée : celles enregistrées si elles existent encore, sinon la grille de même bailleur, sinon la première.
const normaliserFin = s => {
  const cles = Object.keys(CAT.location);
  if (!CAT.location[s.fin.bailleur]) s.fin.bailleur = cles.find(k => CAT.location[k].nom === s.fin.bailleurNom) || cles[0] || '';
  const b = CAT.location[s.fin.bailleur];
  if (b && !b.durees[s.fin.duree]) { const d = Object.keys(b.durees).map(Number); if (d.length) s.fin.duree = d.reduce((a, x) => Math.abs(x - 20) < Math.abs(a - 20) ? x : a, d[0]); }
};
// Depuis la ligne « simulations » du compte (la plus récente) ; une référence sortie du catalogue n'est pas reprise.
const init = (id, row) => {
  const d = D.simu[id], r = row || (d && d._ligne) || null, sa = (r && r.situation_actuelle) || {}, o = (r && r.offre) || {}, c = C.compte(id);
  const plus = d && d.plus;
  const s = { tab: 'actuel', rowId: r ? String(r.id) : O.uuid(), statut: (r && r.statut) || 'brouillon', oppId: (r && r.opportunite_id) || null,
    docs: (sa.docs || []).map(x => ({ ...x })), actuel: (sa.actuel || []).map(x => ({ ...x })), volumes: { nb: 0, coul: 0, ...(sa.volumes || {}) },
    contrat: lireContrat(sa.contrat), rachat: { ...RACHAT0, ...(o.rachat || {}) }, lignes: [], type: null,
    fin: { mode: 'loc', bailleur: '', duree: 20, mandat: c ? C.public(c) : false, rachat: true, ...(o.fin || {}) }, cpc: { nb: 0.0042, coul: 0.042, ...(o.cpc || {}) },
    plusLu: !!(plus && (sa.docs || []).some(x => x.id === plus.doc.id)), vu: r ? canon({ situation_actuelle: r.situation_actuelle || null, offre: r.offre || null }) : null, catV: CAT.version, sale: false };
  const lu = Array.isArray(o.lignes) ? o.lignes.filter(l => l && l.ref) : [];
  s.lignes = lu.filter(l => P(l.ref)).map(l => ligne(l.ref, l.q || 1, { ...(l.mv != null ? { mv: l.mv } : {}), ...(l.mu === '%' || l.mu === '€' ? { mu: l.mu } : {}), opts: (l.opts || []).filter(x => CAT.options[x]), ...(Array.isArray(l.optsAuto) && l.optsAuto.length ? { optsAuto: l.optsAuto.filter(x => (l.opts || []).includes(x)) } : {}) }));
  s.retirees = lu.filter(l => !P(l.ref)).map(l => l.nom || l.ref);
  normaliserFin(s); syncContrat(s);
  s.type = typeDeduit(s, o); delete s.rachat.mode; s.tab = etapes(s)[0];
  return s;
};
// Le catalogue a changé (import des tarifs) : on retire ce qui n'existe plus.
const ajuster = s => {
  if (s.catV === CAT.version) return s;
  s.catV = CAT.version;
  const partis = s.lignes.filter(l => !P(l.ref));
  if (partis.length) { s.retirees = [...(s.retirees || []), ...partis.map(l => l.ref)]; s.lignes = s.lignes.filter(l => P(l.ref)); modifie(s); }
  s.lignes.forEach(l => { l.opts = l.opts.filter(o => CAT.options[o]); });
  normaliserFin(s);
  return s;
};
// Compte simulé : celui choisi, sinon celui de ta dernière simulation, sinon (démonstration) Val-Joli ; sans rien, l'écran demande le client.
const derniereSim = () => { const mine = new Set(C.mesComptes().map(c => c.id)); let r = null; simsParCompte().forEach((x, k) => { if (mine.has(k) && (!r || String(x.updated_at || '') > String(r.updated_at || ''))) r = x; }); return r ? String(r.compte_id) : null; };
const simId = () => { if (!S.simCompte || !C.compte(S.simCompte)) { const d = derniereSim() || (C.estDemo() && (C.compte('valjoli') || {}).id) || null; if (!d) return null; S.simCompte = d; } return C.compte(S.simCompte).id; };
const sim = () => { const id = simId(); if (!S.sims[id]) S.sims[id] = init(id); const s = ajuster(S.sims[id]); if (!etapes(s).includes(s.tab)) s.tab = s.tab === 'comp' && etapes(s).includes('fin') ? 'fin' : etapes(s)[0]; return s; };
// Pour l'assistant : la simulation d'un compte et ses totaux, sans changer le compte affiché.
C.simPour = id => { if (!S.sims[id]) S.sims[id] = init(id); const s = ajuster(S.sims[id]); return { s, T: totaux(s) }; };

// ---------- Enregistrement automatique ----------
const contenu = s => ({
  situation_actuelle: { docs: s.docs.map(d => ({ ...d })), actuel: s.actuel.map(a => ({ ...a })), volumes: { ...s.volumes }, contrat: { ...s.contrat } },
  offre: { type: s.type, lignes: s.lignes.map(l => ({ ref: l.ref, q: l.q, mu: l.mu, mv: l.mv, opts: l.opts.slice(), ...(l.optsAuto && l.optsAuto.length ? { optsAuto: l.optsAuto.slice() } : {}), nom: (P(l.ref) || {}).nom || l.nom || l.ref })),
    fin: { ...s.fin, bailleurNom: (CAT.location[s.fin.bailleur] || {}).nom || '' }, cpc: { ...s.cpc }, rachat: { ...s.rachat } }
});
const totauxLigne = T => ({ actuel_mois: r2(T.actuel), propose_mois: r2(T.propose), economie_mois: r2(T.eco), unique: r2(T.unique),
  loyer_trimestre: T.loc && T.loc.ok ? r2(T.loc.trim) : null, marge_unique: r2(T.margeU), marge_pct: r2(T.pct), marge_mensuelle: r2(T.margeR), catalogue: CAT.source });
const minuteurs = {};
const sauver = async id => {
  clearTimeout(minuteurs[id]);
  const s = S.sims[id], c = C.compte(id);
  if (!s || !s.sale || !c || !St() || !St().pret) return;
  if (s.enCours) { s.relancer = true; return; }
  s.sale = false; s.enCours = true; s.erreurSave = null; majSave();
  const k = contenu(s), T = totaux(s), b = CAT.location[s.fin.bailleur];
  try {
    await St().enregistrer('simulations', { id: s.rowId, compte_id: c.id, titre: ('Simulation ' + court(c.nom)).slice(0, 200), ...k, totaux: totauxLigne(T),
      statut: s.statut, opportunite_id: s.oppId || null, grille_id: CAT.source === 'base' && b && (T.offres.length ? T.offres.some(o => o.mode === 'loc') : s.fin.mode === 'loc') ? s.fin.bailleur : null });
    s.vu = canon(k); s.enregistreLe = new Date();
  } catch (e) { s.sale = true; s.erreurSave = e.message || String(e); }
  s.enCours = false;
  if (s.relancer) { s.relancer = false; planifier(id); }
  majSave();
};
const planifier = id => { clearTimeout(minuteurs[id]); minuteurs[id] = setTimeout(() => sauver(id), 1200); };
const modifie = (s = sim()) => { s.sale = true; const id = Object.keys(S.sims).find(k => S.sims[k] === s); if (id) planifier(id); majSave(); };
// En quittant l'écran, ce qui attend part tout de suite.
window.addEventListener('hashchange', () => { Object.keys(S.sims).forEach(id => { if (S.sims[id].sale) sauver(id); }); focusMemo = null; });
const statutSave = s => s.erreurSave ? ['red', 'Non enregistrée', s.erreurSave] : s.enCours || s.sale ? ['', 'Enregistrement…', ''] : s.enregistreLe ? ['ok', 'Enregistrée', `Enregistrée à ${s.enregistreLe.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`] : null;
const saveHTML = s => { const v = statutSave(s); return v ? `<span class="pill ${v[0]}" ${v[2] ? `tabindex="0" data-tip="${esc(v[2])}"` : ''}>${esc(v[1])}</span>` : ''; };
const majSave = () => { const el = C.$('#simsave'), id = simId(); if (el && S.sims[id]) el.innerHTML = saveHTML(S.sims[id]); };
// Modification venue d'un autre poste (ou annulée par le serveur) : on la reprend si rien n'attend ici.
if (window.Store) window.Store.on('change', e => {
  if (!e || e.origine !== 'serveur' || (e.table !== 'simulations' && e.table !== '*') || !St().pret) return;
  Object.keys(S.sims).forEach(k => {
    const s = S.sims[k]; if (s.sale || s.enCours || (e.table !== '*' && !e.ids.includes(s.rowId))) return;
    const r = St().ligne('simulations', s.rowId); if (!r) return;
    if (r.deleted_at) { delete S.sims[k]; return; }
    if (s.vu && canon({ situation_actuelle: r.situation_actuelle || null, offre: r.offre || null }) !== s.vu) S.sims[k] = { ...init(k, r), tab: s.tab };
  });
});

// ---------- Calculs ----------
// À racheter : dans une offre de rachat, ce qui entre dans le financement (en deux fois : la première étape) ;
// ailleurs, le solde en une fois (0 sans contrat ou sans échéance restante).
const solde = s => { const r = rachatCalc(s); if (!r || r.n == null) return 0; const v = estRachat(s) ? r.finance : r.total; return v > 0 ? r2(v) : 0; };
// « 2 échéances », ou au prorata « 2,67 trimestres (8 mois) ».
const qteTxt = (q, per, prorata, mois) => prorata ? `${(+q.toFixed(2)).toLocaleString('fr-FR')} ${perMot(per)}${q >= 2 && per !== 'mois' ? 's' : ''}${mois != null && per !== 'mois' ? ` (${mois} mois)` : ''}` : `${q} échéance${pl(q)}`;
const restantTxt = (rc, per) => qteTxt(rc.n, per, rc.prorata, rc.manuel ? null : rc.mois);
// Montant par mois d'une ligne : son prix ramené au mois et ses options payées chaque mois.
const recM = x => CAT.parMois(x.total, x.per) + x.rec.reduce((t, r) => t + CAT.parMois(r.pv, r.per), 0);
// Trois offres séparées, jamais regroupées : copieur, téléphonie (accès internet et mobiles compris), informatique (window.Offre).
// Chacune a son matériel, son financement et ses prix ; le rachat entre dans une seule : celle choisie, sinon le copieur.
const OF = () => window.Offre;
// Location ou achat : un choix par offre (s.fin.modes), sinon celui de la simulation (s.fin.mode).
const modeDe = (s, k) => { const v = (s.fin.modes || {})[k]; return v === 'loc' || v === 'achat' ? v : s.fin.mode; };
// Installation du matériel, offre par offre (s.fin.pose) : pv, le prix pour le client ; pa, ce qu'elle coûte (interne) ;
// dans : comprise dans le loyer (ou le prix du matériel) au lieu d'être facturée à part. Vide : rien d'indiqué.
const poseDe = (s, k) => { const p = (s.fin.pose || {})[k] || {}, n = v => v !== '' && v != null && +v >= 0 && Number.isFinite(+v) ? r2(+v) : null; return { pv: n(p.pv), pa: n(p.pa), dans: p.dans === true }; };
const SANS_POSE = { pv: null, pa: null, dans: false };
const modeRachat = s => { const o = totaux(s).offres.find(x => x.rach); return o ? o.mode : s.fin.mode; };
const offreRachat = (s, offres) => { const avec = offres.filter(o => o.L.length), choix = avec.find(o => o.k === s.rachat.offre);
  return (choix || avec.find(o => o.k === 'copieur') || avec.find(o => o.mat > 0) || avec[0] || offres.find(o => o.k === 'copieur')).k; };
// Plusieurs loyers : sommes, et le premier refus avec le nom de son offre.
const cumulLoyers = offres => { const L = offres.filter(o => o.loc); if (L.length < 2) return L.length ? L[0].loc : null;
  const bons = L.filter(o => o.loc.ok), refus = L.find(o => !o.loc.ok);
  return { ok: !refus, plusieurs: true, trim: bons.reduce((t, o) => t + o.loc.trim, 0), mois: bons.reduce((t, o) => t + o.loc.mois, 0), msg: refus ? `${refus.nom} : ${refus.loc.msg}` : '' }; };
const totaux = (s = sim()) => {
  const L = s.lignes.map(l => ({ l, ...CAT.calc(l) })), rach = estRachat(s) ? solde(s) : 0, cp = CAT.copies(s.lignes, s.volumes, s.cpc);
  const toutes = OF().CLES.map(k => { const ll = L.filter(x => OF().offreDe(x.m) === k), fin = ll.filter(x => x.per === 'u' && x.p.fin);
    return { k, mode: modeDe(s, k), nom: OF().OFFRES[k].nom, court: OF().OFFRES[k].court, metiers: OF().OFFRES[k].metiers, L: ll, fin, mat: fin.reduce((t, x) => t + x.total, 0), rach: 0 }; });
  if (rach) { const k = offreRachat(s, toutes); toutes.find(o => o.k === k).rach = rach; }
  const parM = {}; C.METIERS.forEach(m => { parM[m] = { prop: 0, n: 0, unique: 0, touche: false }; });
  toutes.forEach(o => { const achat = o.mode === 'achat';
    o.L.forEach(x => { const p = parM[x.m]; p.n++; p.prop += recM(x); if (x.per === 'u' && (!x.p.fin || achat)) p.unique += x.total; if (x.fas) p.unique += x.fas.pv; });
    // Matériel à payer, rachat compris ; le loyer se répartit entre les métiers de l'offre selon leur part.
    o.pose = o.mat > 0 ? poseDe(s, o.k) : SANS_POSE; o.poseF = o.pose.dans ? o.pose.pv || 0 : 0; o.poseU = o.pose.dans ? 0 : o.pose.pv || 0;
    o.brut = o.mat + o.rach + o.poseF; o.base = r2(o.brut); o.loc = !achat && o.base > 0 ? CAT.loyer(s.fin, o.base) : null;
    const matDe = m => o.fin.filter(x => x.m === m).reduce((t, x) => t + x.total, 0), porteur = o.metiers.slice().sort((a, b) => matDe(b) - matDe(a))[0];
    parM[porteur].unique += o.poseU;
    o.metiers.forEach(m => { const v = matDe(m) + (m === porteur ? o.rach + o.poseF : 0); if (!v || !o.brut) return; parM[m].touche = true;
      if (o.loc && o.loc.ok) parM[m].prop += o.loc.mois * v / o.brut;
      if (achat && m === porteur) parM[m].unique += o.rach + o.poseF; }); });
  parM.Copieurs.prop += cp.total;
  toutes.forEach(o => { o.maint = (o.k === 'copieur' ? cp.total : 0) + o.L.filter(x => x.p.maint).reduce((t, x) => t + recM(x), 0);
    o.mois = o.metiers.reduce((t, m) => t + parM[m].prop, 0); o.unique = o.metiers.reduce((t, m) => t + parM[m].unique, 0); });
  const offres = toutes.filter(o => o.L.length || o.rach), som = c => toutes.reduce((t, o) => t + o[c], 0), mat = som('mat'), brut = som('brut'), base = r2(brut), loc = cumulLoyers(offres), maint = som('maint');
  // Un nouvel équipement ne remplace rien : pas de dépense actuelle, donc pas de comparatif.
  const avecActuel = s.type !== 'creation', act = {}; C.METIERS.forEach(m => { act[m] = avecActuel ? s.actuel.filter(a => a.m === m).reduce((t, a) => t + (+a.v || 0), 0) : 0; });
  // Un métier sans ligne proposée garde sa dépense actuelle.
  const change = m => parM[m].n > 0 || parM[m].touche;
  const comp = C.METIERS.map(m => ({ m, act: act[m], prop: change(m) ? parM[m].prop : act[m], change: change(m) })).filter(x => x.act || x.prop);
  const actuel = comp.reduce((t, x) => t + x.act, 0), propose = comp.reduce((t, x) => t + x.prop, 0), unique = C.METIERS.reduce((t, m) => t + parM[m].unique, 0), eco = actuel - propose;
  const offre = C.METIERS.reduce((t, m) => t + (change(m) ? parM[m].prop : 0), 0);
  const fas = L.filter(x => x.fas && x.fas.pa != null), U = L.filter(x => x.per === 'u');
  // Marge sur la vente (matériel, frais d'accès, installation dont le coût est connu).
  const poses = toutes.map(o => o.pose).filter(p => p.pa != null);
  const margeU = U.reduce((t, x) => t + x.marge, 0) + fas.reduce((t, x) => t + x.fas.pv - x.fas.pa, 0) + poses.reduce((t, p) => t + (p.pv || 0) - p.pa, 0);
  const achatU = U.reduce((t, x) => t + x.achat, 0) + fas.reduce((t, x) => t + x.fas.pa, 0) + poses.reduce((t, p) => t + p.pa, 0);
  const margeR = L.reduce((t, x) => t + CAT.parMois(x.marge, x.per) + x.rec.reduce((u, r) => u + CAT.parMois(r.pv - r.pa, r.per), 0), 0);
  const duree = loc ? s.fin.duree * 3 : 60;
  const T = { L, offres, mat, rach, brut, base, loc, cp, maint, parM, comp, actuel, propose, offre, unique, eco, eco5: eco * 60 - unique, margeU, achatU, pct: achatU ? margeU / achatU * 100 : 0, margeR, duree, retour: eco > 0 && unique > 0 ? Math.ceil(unique / eco) : eco > 0 ? 0 : null };
  T.alertes = alertes(s, T); return T;
};
// Règles du catalogue (requiert, incompatible, recommandé) : un produit ou une option présent dans la proposition.
const present = (s, id, fam) => s.lignes.some(l => { const p = P(l.ref); return id ? l.ref === id || l.opts.includes(id) : p && p.famille === fam; });
const sujetDe = (s, r) => s.lignes.find(l => { const p = P(l.ref); if (r.sujetProduit ? l.ref !== r.sujetProduit && !l.opts.includes(r.sujetProduit) : !(p && p.famille === r.sujetFamille)) return false;
  return !(r.condition && r.condition.quantite_min) || l.q >= r.condition.quantite_min; });
const nomDe = (id, fam) => id ? ((P(id) || CAT.options[id] || {}).nom || 'un produit') : String(fam || '').replace(/_/g, ' ');
const pl = n => n > 1 ? 's' : '';
const produitMaint = () => CAT.produits.find(p => p.maint);
const alertes = (s, T) => { const a = [], cp = T.cp;
  if (cp.has && s.cpc.nb < cp.minNb) a.push(['bad', `Prix page noir sous le minimum autorisé (${cpcF(cp.minNb)})`]);
  if (cp.has && s.cpc.coul < cp.minCoul) a.push(['bad', `Prix page couleur sous le minimum autorisé (${cpcF(cp.minCoul)})`]);
  const avecInternet = s.lignes.map(l => P(l.ref)).find(p => p.internet);
  if (avecInternet && !s.lignes.some(l => P(l.ref).acces)) a.push(['bad', `${avecInternet.nom} : vendu seulement avec notre accès internet. Ajoute une fibre pro.`]);
  const users = s.lignes.filter(l => P(l.ref).poste).reduce((t, l) => t + l.q, 0), std = s.lignes.map(l => P(l.ref)).find(p => p.max);
  if (std && users > std.max) a.push(['warn', `${users} postes pour un ${std.nom} prévu pour ${std.max} : prends le modèle au-dessus`]);
  (CAT.regles || []).forEach(r => { const l = sujetDe(s, r); if (!l) return; const cible = present(s, r.cibleProduit, r.cibleFamille), sujet = nomDe(r.sujetProduit || l.ref), c = nomDe(r.cibleProduit, r.cibleFamille);
    if (r.regle === 'requiert' && !cible) a.push(['bad', r.message || `${sujet} : à vendre avec ${c}`]);
    if (r.regle === 'incompatible' && cible) a.push(['bad', r.message || `${sujet} et ${c} ne vont pas ensemble`]);
    if (r.regle === 'recommande' && !cible && !a.some(x => x[2] === r.cibleProduit && r.cibleProduit)) a.push(['info', r.message || `${sujet} : pense à ${c}`, r.cibleProduit]); });
  T.offres.filter(o => o.loc && !o.loc.ok).forEach(o => a.push(['bad', T.offres.length > 1 ? `${o.nom} : ${o.loc.msg}. Passe cette offre en achat, ou complète-la.` : o.loc.msg]));
  if (T.achatU && T.pct < CAT.margeCible) a.push(['warn', `Marge de ${Math.round(T.pct)} % : sous ton objectif de ${CAT.margeCible} %`]);
  if (cp.has && cp.forfait) a.push(['info', `Forfait SAV minimum appliqué : ${eur(cp.sav * 3)} par trimestre`]);
  else if (cp.has && (s.volumes.nb < cp.engNb || s.volumes.coul < cp.engCoul)) a.push(['info', `Engagement minimum : ${nf(cp.engNb * 3)} copies noir et ${nf(cp.engCoul * 3)} couleur par trimestre, facturées même si non faites`]);
  const mp = produitMaint(); if (cp.has && mp && !T.L.some(x => x.p.maint)) a.push(['info', `Pense au forfait « ${mp.nom} » : coche-le dans « Contrat de maintenance », un contrat distinct de la location.`]);
  const rc = rachatCalc(s), sol = solde(s);
  if (s.type === 'remplacement' && sol) a.push(['info', `Contrat de location en cours : ${restantTxt(rc, s.contrat.perLoyer)} restant, ${eur(sol)} HT à solder. Pour l'intégrer à ton offre, choisis le type « Rachat de contrat » ou « Rachat en 2x ».`]);
  if (estRachat(s)) {
    if (!(s.contrat.loyer > 0)) a.push(['bad', 'Rachat : renseigne le loyer du contrat de location en cours (étape 1).']);
    else if (!rc || rc.n == null) a.push(['bad', "Rachat : indique la fin du contrat de location (ou son début et sa durée), ou le nombre d'échéances restantes (étape 1)."]);
    else if (rc.deux && !rc.deux.ok) a.push(['bad', 'Rachat en deux fois : ' + rc.deux.msg.charAt(0).toLowerCase() + rc.deux.msg.slice(1)]);
    else if (rc.deux) { const d = rc.deux, l2 = CAT.loyer(s.fin, d.total2);
      a.push(['info', `Rachat en deux fois : ${eur(d.total1)} HT pris en charge dans cette offre, puis ${eur(d.total2)} HT à solder le ${fdate(d.D2)} par un second contrat${l2 && l2.ok ? ` (environ ${eur(l2.trim)} HT par trimestre sur ${s.fin.duree} trimestres)` : ''}.`]); }
    else if (sol && rc.bailleur == null) a.push(['info', 'Rachat estimé : demande au bailleur le solde exact, par écrit, pour la date du rachat.']);
    if (+s.contrat.hausse > 0 && !debutLoc(s.contrat)) a.push(['warn', 'Loyers progressifs : indique le début du contrat de location (ou sa durée) pour appliquer la hausse annuelle.']);
  }
  if (s.type !== 'creation' && s.actuel.some(x => /analogique/i.test(x.l))) a.push(['info', 'Lignes cuivre : leur fermeture est programmée, bon argument pour migrer maintenant']);
  return a; };
const titre = (s, T) => { const c = C.compte(simId()), n = court(c.nom);
  if (!s.type) return `Simulation pour ${n}`;
  if (!T.actuel || !T.L.length) return `${TYPES_OFFRE[s.type].nom} : ${n}`;
  return T.eco >= 0 ? `${n} économise ${eur(T.eco * 12)} par an` : `Ta proposition coûte ${eur(-T.eco)} de plus par mois`; };

// ---------- Morceaux d'interface ----------
const ICO_A = { bad: 'alerte', warn: 'alerte', info: 'info' };
const alertesHTML = T => T.alertes.length ? T.alertes.map(([k, x, id]) => `<div class="alerte ${k}">${C.icon(ICO_A[k])}<span>${esc(x)}</span>${id && P(id) ? `<button class="btn sm" data-aladd="${esc(id)}" aria-label="Ajouter ${esc(P(id).nom)}">${C.icon('ajout')}Ajouter</button>` : ''}</div>`).join('') : `<div class="alerte ok">${C.icon('check')}<span>Rien à signaler</span></div>`;
const miniDB = (T, imprime) => { const mx = Math.max(...T.comp.flatMap(x => [x.act, x.prop]), 1);
  return T.comp.map(x => { const d = x.prop - x.act, a = x.act / mx * 100, b = x.prop / mx * 100;
    return `<div class="mdb" ${imprime ? '' : `tabindex="0" data-tip="${esc(x.m)}\nAujourd'hui : ${e2(x.act)} par mois\nProposition : ${e2(x.prop)} par mois"`}><span>${esc(x.m)}</span><div class="trk"><em style="left:${Math.min(a, b)}%;width:${Math.abs(b - a)}%"></em><i class="a" style="left:${a}%"></i><i class="b" style="left:${b}%"></i></div><b>${!x.change ? 'inchangé' : (d <= 0 ? '−' : '+') + eur(Math.abs(d))}</b></div>`; }).join(''); };
// Bilan à côté des étapes : l'économie quand on compare, sinon le montant de l'offre.
const bilanHTML = (s, T) => { const cmp = T.actuel > 0 && T.L.length > 0;
  const tete = cmp ? `<div class="kl">${T.eco >= 0 ? 'Économie pour le client' : 'Surcoût pour le client'}</div>
  <div class="big">${eur(Math.abs(T.eco))}<small> HT par mois</small></div>
  <p class="ttc">soit ${eur(Math.abs(T.eco) * (1 + TVA))} TTC par mois</p>
  <p class="sub">${eur(Math.abs(T.eco) * 12)} HT par an${T.eco > 0 ? `, ${eur(T.eco5)} sur 5 ans` : ''}</p>
  <div class="legend mt"><span><i class="dot-a"></i>Aujourd'hui</span><span><i class="dot-b"></i>Proposition</span></div>
  <div class="mdbs">${miniDB(T)}</div>`
    : `<div class="kl">Ton offre</div><div class="big">${eur(T.offre)}<small> HT par mois</small></div><p class="ttc">soit ${eur(T.offre * (1 + TVA))} TTC par mois</p>${!T.L.length ? '<p class="sub">Ajoute des produits dans « Ta proposition ».</p>' : ''}`;
  const dl = [T.loc ? ['Loyer', T.loc.ok ? `${eur(T.loc.trim)} par trimestre` : '<span class="pill red">à revoir</span>'] : null,
    T.rach ? [s.type === 'rachat2x' ? 'Rachat, 1re étape' : 'Rachat inclus', eur(T.rach)] : null,
    T.maint ? ['Maintenance', `${eur(T.maint)} par mois`] : null, ["À l'installation", eur(T.unique)],
    cmp ? ['Rentabilisé en', T.retour === null ? '–' : T.retour === 0 ? 'tout de suite' : T.retour + ' mois'] : null].filter(Boolean);
  return `${tete}<dl class="bl">${dl.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
  <div class="mrg int"><div class="mh"><span>Ta marge</span><b>${eur(T.margeU)}, ${Math.round(T.pct)} %</b></div><div class="tgt" data-tip="Ton objectif : ${esc(CAT.margeCible)} % sur le prix d'achat" tabindex="0"><i class="${T.pct < CAT.margeCible ? 'lo' : ''}" style="width:${Math.max(0, Math.min(100, T.pct / ((CAT.margeCible || 25) * 2) * 100))}%"></i><em style="left:50%"></em></div><small class="sub">+ ${e2(T.margeR)} par mois sur les abonnements</small></div>
  ${T.alertes.length ? `<button class="alink int" data-simtab="offre" data-goal="alertes">${C.icon('alerte')}${T.alertes.length} point${pl(T.alertes.length)} de vigilance</button>` : ''}
  <button class="btn sm bilan-r" data-offre ${T.L.length ? '' : 'disabled'}>${C.icon('doc')}${T.offres.length > 1 ? 'Voir les offres' : "Voir l'offre"}</button>`; };
// Bandeau du résultat en bas de l'écran, quand le bilan n'est pas à côté (écran étroit, téléphone) : un appui mène au bilan.
const barreHTML = (s, T) => { const a = T.alertes.filter(x => x[0] !== 'info').length, cmp = T.actuel > 0 && T.L.length > 0;
  return `<button class="sb" data-simbilan aria-label="Voir le bilan détaillé">${cmp ? `<span class="sb-e ${T.eco >= 0 ? '' : 'neg'}"><small>${T.eco >= 0 ? 'Économie client' : 'Surcoût client'}</small><b>${eur(Math.abs(T.eco))} par mois</b></span>` : `<span class="sb-e"><small>Ton offre</small><b>${eur(T.offre)} par mois</b></span>`}`
    + `${T.loc && T.loc.ok ? `<span><small>Loyer</small><b>${eur(T.loc.trim)} par trim.</b></span>` : ''}`
    + `${T.achatU ? `<span class="int ${T.pct < CAT.margeCible ? 'lo' : ''}"><small>Ta marge</small><b>${Math.round(T.pct)} %</b></span>` : ''}`
    + `${a ? `<span class="sb-a int" title="Points de vigilance">${C.icon('alerte')}${a}</span>` : ''}</button>`; };
const sousPV = x => x.paU != null ? `${Math.round(x.taux)} % de marge` : x.p.paliers ? `${e2(x.pvU)} l'unité` : '';
const perTxt = p => p.per === 'mois' ? 'par mois' : p.per === 'trim' ? 'par trimestre' : p.per === 'an' ? 'par an' : '';
const PER_OPT = { mois: 'mois', trim: 'trimestre', an: 'an' };
// ---------- Configurateur de matériel (fenêtre) ----------
// Sur la ligne : une vignette, le résumé des options et le bouton « Configurer ». Dans la fenêtre : la machine (photo du
// catalogue, sinon son dessin, qui suit les options), les options compatibles rangées par nature, les groupes à choix
// unique, les règles (option imposée ou grisée, avec la raison), le prix de vente en direct ; achat et marge internes.
const Cfg = () => window.Config;
// Photo du constructeur (la vue avec le finisseur choisi s'il y en a une), sinon le dessin, qui suit les options.
const photo = (p, opts) => (C.estDemo() ? null : Cfg().photoDe(p, opts));
const visuel = (p, opts, neuf = []) => { const ph = photo(p, opts);
  return `${ph ? `<img class="cfg-ph" data-cfgimg="${esc(ph.chemin)}" data-remplace alt="${esc(p.nom)}" hidden>` : ''}${Cfg().dessin(p, opts, { neuf, cache: !!ph })}`; };
// Provenance de la photo et, si la configuration exacte n'a pas sa photo, ce que celle-ci montre en plus ou en moins.
const credit = (p, opts, h) => { const ph = photo(p, opts), src = ph && ph.source ? hote(ph.source) : ''; if (!ph || (!src && ph.exacte)) return '';
  return h(`${src ? `Photo du constructeur : ${src}` : 'Photo du catalogue'}${ph.exacte ? '' : `. Vue la plus proche, ${ph.ecart}`}`); };
const optionsHTML = (l, p, opts) => { if (!opts.length) return '';
  return `<div class="ln-o ln-cfg"><span class="cfg-v" aria-hidden="true">${visuel(p, l.opts)}</span><span class="cfg-r">${esc(Cfg().resume(p, l.opts))}</span><button class="btn sm" data-lcfg aria-label="Configurer ${esc(p.nom)}">${C.icon('filtre')}Configurer</button></div>`; };
const cfgLigne = () => { const c = S.cfg; return c ? sim().lignes.find(x => x.uid === c.uid) || null : null; };
// Ligne de travail : celle de la proposition avec les options en cours de choix, appliquées par « Valider ».
const cfgTravail = () => { const l = cfgLigne(); return l && { ...l, opts: S.cfg.opts, optsAuto: S.cfg.optsAuto }; };
// Prix de vente d'une option seule sur ce modèle (marge de la ligne comprise) ; récurrente : par période.
const prixCfg = (l, p, id) => { const x = CAT.prixOption(p, id); if (!x) return ''; if (x.inclus) return 'inclus';
  const avec = CAT.calc({ ...l, opts: [id] }), sans = CAT.calc({ ...l, opts: [] });
  if (x.per) { const r = avec.rec[0]; return r ? `+ ${e2(r.pv / Math.max(1, l.q))}<small>par ${PER_OPT[x.per]}</small>` : ''; }
  const d = avec.pvU - sans.pvU; return d > 0.004 ? `+ ${e2(d)}` : 'inclus'; };
const hote = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const optCfg = (it, l, p, radio) => { const off = it.auto || (!it.on && !!it.bloque), note = it.auto ? it.raison : !it.on && it.bloque ? it.bloque : it.conseil;
  return `<label class="cfg-o${it.on ? ' on' : ''}${off ? ' off' : ''}">
    <input type="${radio ? 'radio' : 'checkbox'}" ${radio ? `name="cfg-${esc(it.g)}"` : ''} data-cfgo="${esc(it.id)}" aria-label="${esc(it.nom)}"${note ? ` aria-describedby="cfgn-${esc(it.id)}"` : ''} ${it.on ? 'checked' : ''} ${off ? 'disabled' : ''}>
    ${it.image && !C.estDemo() ? `<img class="cfg-oi" data-cfgimg="${esc(it.image.chemin)}" alt="" hidden>` : ''}
    <span class="cfg-t"><b>${esc(it.nom)}</b>${it.d ? `<small>${esc(it.d)}</small>` : ''}${note ? `<small id="cfgn-${esc(it.id)}" class="${it.auto ? 'req' : !it.on && it.bloque ? 'blq' : 'cns'}">${C.icon(it.auto ? 'cadenas' : 'info')}${esc(note)}</small>` : ''}</span>
    <span class="cfg-p">${prixCfg(l, p, it.id)}</span></label>`; };
const sectionCfg = (sec, l, p) => { const vus = new Set(); let h = '';
  sec.items.forEach(it => { if (!it.g) { h += optCfg(it, l, p, false); return; } if (vus.has(it.g)) return; vus.add(it.g);
    const gr = sec.items.filter(x => x.g === it.g), impose = gr.some(x => x.auto), rien = !gr.some(x => x.on);
    h += `<div class="cfg-grp" role="radiogroup" aria-label="${esc(sec.nom)} : un seul choix"><span class="cfg-gl">Un seul choix</span>
      <label class="cfg-o${rien ? ' on' : ''}${impose ? ' off' : ''}"><input type="radio" name="cfg-${esc(it.g)}" data-cfgaucun="${esc(it.g)}" aria-label="Aucun" ${rien ? 'checked' : ''} ${impose ? 'disabled' : ''}><span class="cfg-t"><b>Aucun</b></span><span class="cfg-p"></span></label>
      ${gr.map(x => optCfg(x, l, p, true)).join('')}</div>`; });
  return `<section class="cfg-s"><h3>${esc(sec.nom)}</h3>${h}</section>`; };
// Photos du catalogue : un administrateur ajoute celle du modèle ou d'une option (page source du constructeur gardée).
const photoAdmin = (p, e) => `<details class="cfg-adm"><summary>${C.icon('upload')}Photos du catalogue</summary><div class="cfg-adm-c">
  <label class="f">Photo de<select id="cfgpcible"><option value="${esc(p.id)}">${esc(p.nom)} (le modèle)</option>${e.items.map(it => `<option value="${esc(it.id)}">${esc(it.nom)}</option>`).join('')}</select></label>
  <label class="f">Page source<input type="url" id="cfgpsrc" placeholder="https://… (site du constructeur)" autocomplete="off"></label>
  <button class="btn sm" id="cfgpadd">${C.icon('upload')}Choisir la photo</button><input type="file" id="cfgpfile" accept="image/jpeg,image/png,image/webp" hidden>
  <small class="sub">Vue de face sur fond blanc. Rangée dans l'espace privé du catalogue, visible des seuls utilisateurs connectés.</small>
  <button class="btn sm" id="cfgpimp">${C.icon('upload')}Importer un dossier de photos</button>
  <small class="sub">Toutes les photos d'un coup, avec leur fichier manifeste.json (modèles, options, configurations et pages des constructeurs).</small></div></details>`;
const cfgHTML = () => { const l = cfgTravail(); if (!l) return ''; const p = P(l.ref), e = Cfg().etat(p, l), x = CAT.calc(l), adm = C.isAdmin() && !C.estDemo() && CAT.source === 'base';
  const rec = x.rec.map(r => `${e2(r.pv)} par ${PER_OPT[r.per]}`).join(', ');
  return `<div class="cfg${S.simCli ? ' cli' : ''}" id="cfg">
  <h2>Configurer : ${esc(p.nom)}</h2><p class="sub">${esc(p.d || '')}${l.q > 1 ? `${p.d ? ', ' : ''}${l.q} machines` : ''}</p>
  <div class="cfg-g">
    <figure class="cfg-vis"><div class="cfg-im">${visuel(p, e.opts, S.cfg.neuf)}</div><figcaption id="cfgres">${esc(Cfg().resume(p, e.opts))}</figcaption>
      ${credit(p, e.opts, h => `<small class="sub" data-cfgsrc hidden>${esc(h)}</small>`)}${adm ? photoAdmin(p, e) : ''}</figure>
    <div class="cfg-opts">${e.sections.map(sec => sectionCfg(sec, l, p)).join('') || '<p class="empty">Aucune option pour ce modèle.</p>'}</div>
  </div>
  <div class="cfg-pied"><div class="cfg-prix"><small>Prix de vente HT${l.q > 1 ? ', par machine' : ''}</small><b id="cfgprix">${e2(x.pvU)}</b>
      <small>${[l.q > 1 ? `soit ${e2(x.total)} pour ${l.q}` : '', rec ? '+ ' + rec : ''].filter(Boolean).join(', ')}</small>${x.paU != null ? `<small class="int">achat ${e2(x.paU)}, marge ${Math.round(x.taux)} %</small>` : ''}</div>
    <div class="acts"><button class="btn" data-close>Annuler</button><button class="btn pri" id="cfgok">${C.icon('check')}Valider</button></div></div></div>`; };
const configurer = l => { const p = P(l.ref), n = Cfg().normaliser(p, l); S.cfg = { uid: l.uid, opts: n.opts, optsAuto: n.optsAuto, neuf: [] }; cfgOuvrir(); };
const cfgOuvrir = () => { C.modal(cfgHTML(), true); C.$('#sheet').classList.add('cfg-sheet'); Cfg().remplirImages(C.$('#cfg')); };
// Après l'import de photos : la fenêtre revient avec les choix en cours.
const cfgRetour = () => { if (S.cfg && cfgLigne()) cfgOuvrir(); else C.close(); };
// Redessin après un choix : défilements et focus clavier gardés.
const cfgMaj = focus => { const z = C.$('#cfg'); if (!z) return; const o = z.querySelector('.cfg-opts'), y = o ? o.scrollTop : 0, sy = C.$('#sheet').scrollTop;
  z.outerHTML = cfgHTML(); const n = C.$('#cfg'); if (!n) return; const o2 = n.querySelector('.cfg-opts'); if (o2) o2.scrollTop = y; C.$('#sheet').scrollTop = sy;
  if (focus) { const f = n.querySelector(focus); if (f) f.focus({ preventScroll: true }); } Cfg().remplirImages(n); };
const cfgChoix = r => { const avant = S.cfg.opts; S.cfg.neuf = r.opts.filter(o => !avant.includes(o)); S.cfg.opts = r.opts; S.cfg.optsAuto = r.optsAuto; };
// Un choix dans la fenêtre (option cochée ou décochée, « Aucun » d'un groupe), puis redessin.
const cfgChoisir = (id, groupe) => { const l = cfgTravail(); if (!l) return; const p = P(l.ref);
  cfgChoix(id ? Cfg().basculer(p, l, id) : Cfg().aucun(p, l, groupe)); cfgMaj(id ? `[data-cfgo="${CSS.escape(id)}"]` : `[data-cfgaucun="${CSS.escape(groupe)}"]`); };
// « Valider » : la ligne prend la configuration (options imposées par une règle gardées à part).
const cfgAppliquer = () => { const c = cfgLigne(), uid = S.cfg && S.cfg.uid; if (c) { c.opts = S.cfg.opts.slice(); c.optsAuto = S.cfg.optsAuto.slice(); if (!c.optsAuto.length) delete c.optsAuto; modifie(sim()); } S.cfg = null; return uid; };
const ligneHTML = x => { const l = x.l, p = x.p, opts = (p.opts || []).filter(o => CAT.options[o]);
  return `<div class="ln" data-uid="${l.uid}"><div class="ln-n"><b>${esc(p.nom)}</b><small>${esc(p.d)}${p.per !== 'u' ? (p.d ? ', ' : '') + perTxt(p) : ''}${x.fas ? `, frais d'accès ${e2(x.fas.pv)}` : ''}</small></div>
    <div class="qty" role="group" aria-label="Quantité de ${esc(p.nom)}"><button data-lq="-1" aria-label="Retirer un">−</button><input type="number" min="1" value="${l.q}" data-lqi aria-label="Quantité de ${esc(p.nom)}"><button data-lq="1" aria-label="Ajouter un">+</button></div>
    ${x.paU != null ? `<div class="ln-pa int"><small>achat</small><span>${e2(x.paU)}</span></div><div class="ln-m int"><small>marge</small><span class="mg"><input type="number" step="any" value="${l.mv}" data-lm aria-label="Marge sur ${esc(p.nom)}"><button class="mu" data-lu aria-label="Marge en ${l.mu === '%' ? 'pourcentage' : 'euros'} : changer d'unité">${l.mu}</button></span></div>`
      : `<div class="ln-pa ln-tarif int"><small>tarif</small><span>${p.paliers ? 'selon la quantité' : 'prix fixe'}</span></div>`}
    <div class="ln-pv"><small>vente${p.per !== 'u' ? ' ' + perTxt(p) : ''}</small><b data-pv>${e2(x.total)}</b><small data-pvu class="int">${sousPV(x)}</small></div>
    <button class="btn sm ico ghost ln-x" data-ldel aria-label="Retirer ${esc(p.nom)}">${C.icon('trash')}</button>
    ${optionsHTML(l, p, opts)}</div>`; };
// Famille du catalogue qui ouvre pour un métier (Copieurs, Téléphonie, Internet, Informatique).
const familleDe = m => (CAT.familles.find(x => x[2] === m) || [])[0];
// Lignes rangées comme le catalogue : catégorie (famille puis groupe, dans l'ordre du catalogue), puis produit.
let rangs = null, rangsDe = null;
const rang = p => { if (rangsDe !== CAT.produits) { rangsDe = CAT.produits; rangs = { g: new Map(), p: new Map() };
    CAT.produits.forEach((x, i) => { const k = x.f + '|' + x.g; if (!rangs.g.has(k)) rangs.g.set(k, rangs.g.size); rangs.p.set(x.id, i); }); }
  const k = p.f + '|' + p.g; return [rangs.g.has(k) ? rangs.g.get(k) : 1e6, rangs.p.has(p.id) ? rangs.p.get(p.id) : 1e9]; };
const ranger = L => L.slice().sort((a, b) => { const x = rang(a.p), y = rang(b.p); return x[0] - y[0] || x[1] - y[1] || a.l.uid - b.l.uid; });
// Lignes d'un métier : un intertitre par catégorie dès qu'il y en a plusieurs.
const lignesMetier = L => { const plusieurs = new Set(L.map(x => x.p.f + '|' + x.p.g)).size > 1;
  return L.map((x, i) => `${plusieurs && (!i || L[i - 1].p.f + '|' + L[i - 1].p.g !== x.p.f + '|' + x.p.g) ? `<div class="ln-cat">${esc(x.p.g || 'Autres')}</div>` : ''}${ligneHTML(x)}`).join(''); };
const sousTotal = (T, m) => { const o = T.parM[m]; return `${eur(o.prop)} par mois${o.unique ? ` + ${eur(o.unique)} à l'installation` : ''}`; };
// Financement, offre par offre : matériel, rachat ajouté, puis le loyer ou le prix à la commande.
const finOffre = (s, o) => { const l = [o.mat ? ['Matériel', o.mat] : null, o.rach ? [s.type === 'rachat2x' ? 'Rachat, 1re étape (loyers pris en charge)' : 'Rachat du contrat en cours', o.rach] : null, o.poseF ? ['Installation', o.poseF] : null].filter(Boolean);
  const det = l.length > 1 ? l.map(([a, v]) => `<div class="fi"><span>${a}</span><b>${v < 0 ? '−' : ''}${eur(Math.abs(v))}</b></div>`).join('') : '';
  if (o.mode === 'achat') return `${det}<div class="fi tot"><span>Payé à la commande</span><b>${eur(o.base)} HT</b></div>`;
  if (!o.loc) return det;
  if (!o.loc.ok) return `${det}<div class="alerte bad">${C.icon('alerte')}<span>${esc(o.loc.msg)}</span></div>`;
  return `${det}<div class="fi"><span>Montant financé</span><b>${eur(o.base)}</b></div><div class="fi"><span>Tranche ${o.loc.a == null ? 'à partir de ' + nf(o.loc.de) : nf(o.loc.de) + ' à ' + nf(o.loc.a)} €, coefficient</span><b>${o.loc.coef.toLocaleString('fr-FR')} %</b></div><div class="fi tot"><span>Loyer${s.fin.mandat ? `, +${pctF((o.loc.majoration - 1) * 100)} % mandat` : ''}</span><b>${e2(o.loc.trim)} HT par trimestre</b></div><p class="sub">soit ${e2(o.loc.trim * (1 + TVA))} TTC par trimestre, ${e2(o.loc.mois)} HT par mois</p>`; };
const segMode = o => `<div class="seg" role="radiogroup" aria-label="Financement : ${esc(o.nom)}">${[['loc', 'Location'], ['achat', 'Achat']].map(([k, l]) => `<button role="radio" aria-checked="${o.mode === k}" data-finmode="${k}" data-finof="${o.k}">${l}</button>`).join('')}</div>`;
const finInfo = (s, T) => { const L = T.offres.filter(o => o.brut > 0); if (!L.length) return '<p class="empty">Aucun matériel à financer.</p>';
  return L.map(o => `${L.length > 1 ? `<div class="bandh fi-o"><h3>${esc(o.nom)}</h3>${segMode(o)}</div>` : ''}${finOffre(s, o)}`).join(''); };
// Maintenance proposée : pages au coût copie et forfaits de maintenance, un contrat à part.
const copInfo = (s, T) => { const r = [], cp = T.cp;
  if (cp.has) r.push([`${nf(cp.fNb)} pages noir + ${nf(cp.fCoul)} couleur par mois${cp.forfait ? ' (forfait SAV minimum)' : ''}`, cp.total]);
  T.L.filter(x => x.p.maint).forEach(x => r.push([`${x.l.q > 1 ? x.l.q + ' × ' : ''}${x.p.nom}`, recM(x)]));
  if (!r.length) return '<p class="empty">Pas de copieur dans la proposition.</p>';
  return r.map(([a, v]) => `<div class="fi"><span>${esc(a)}</span><b>${e2(v)} par mois</b></div>`).join('') + (r.length > 1 ? `<div class="fi tot"><span>Maintenance</span><b>${e2(T.maint)} HT par mois</b></div>` : ''); };

// « Aujourd'hui » : documents, montants par métier, contrat copieur, volumes.
const docInfo = d => `${d.type || 'Document'}${d.pages ? `, ${d.pages} page${d.pages > 1 ? 's' : ''}` : ''}${d.lu ? `, ${d.lignes || 0} montant${d.lignes > 1 ? 's' : ''} repris` : d.msg ? ', à saisir à la main' : ''}`;
const docHTML = d => `<div class="doc"><span class="doc-ic">${C.icon('doc')}</span><div class="t"><b>${esc(d.nom)}</b><small>${esc(docInfo(d))}</small></div>
  ${d.lu || d.lu == null ? `<span class="pill ok">${C.icon('check')}lu</span>` : `<span class="pill amb" tabindex="0" data-tip="${esc(d.msg || 'Pas encore lu')}">à saisir</span>`}
  ${d.chemin && !C.estDemo() ? `<button class="btn sm ico ghost" data-docouvrir="${esc(d.id)}" aria-label="Ouvrir ${esc(d.nom)}">${C.icon('fleche')}</button>` : ''}
  <button class="btn sm ico ghost int" data-docsuppr="${esc(d.id)}" aria-label="Supprimer ${esc(d.nom)}" data-tip="Supprimer le document">${C.icon('trash')}</button></div>`;
// Fichiers en cours de lecture (celui lu maintenant, puis ceux qui attendent), pour le compte affiché seulement.
const lectureHTML = imp => !imp ? '' : (imp.nom ? `<div class="doc lecture cur" data-nom="${esc(imp.nom)}"><span class="doc-ic">${C.icon('doc')}</span><div class="t"><b>${esc(imp.nom)}</b><small>${esc(imp.msg)}</small><div class="prog on"><i style="width:${imp.p}%"></i></div></div></div>` : '')
  + (imp.attente || []).map(n => `<div class="doc lecture att"><span class="doc-ic">${C.icon('doc')}</span><div class="t"><b>${esc(n)}</b><small>En attente de lecture</small></div></div>`).join('');
const AUTO_TIP = 'Calculé depuis le contrat copieur en cours : modifie-le plus bas';
const actuelHTML = s => C.METIERS.map(m => { const l = s.actuel.filter(a => a.m === m); if (!l.length) return '';
  return `<div class="grp-m"><div class="grp-h"><span class="met ${C.mc(m)}">${esc(m)}</span><span class="gst">${eur(l.reduce((t, a) => t + (+a.v || 0), 0))} par mois</span></div>
  ${l.map(a => { const d = s.docs.find(x => x.id === a.src);
    return `<div class="al"><input type="text" value="${esc(a.l)}" data-al="${esc(a.id)}" aria-label="Libellé" ${a.auto ? 'readonly' : ''}><span class="srcb ${d ? '' : 'man'}" ${d ? `data-tip="Relevé dans ${esc(d.nom)}"` : a.auto ? `data-tip="${AUTO_TIP}"` : ''} tabindex="0">${d ? C.icon('doc') + esc(d.type || 'Document') : a.auto ? 'contrat' : 'saisi'}</span>${a.reste ? `<span class="pill amb" tabindex="0" data-tip="Contrat en cours : ${a.reste} mois restants">${a.reste} mois</span>` : ''}<span class="unit"><input type="number" step="any" min="0" value="${a.v}" data-av="${esc(a.id)}" aria-label="Montant par mois : ${esc(a.l)}" ${a.auto ? `readonly data-tip="${AUTO_TIP}"` : ''}><i>€/mois</i></span><button class="btn sm ico ghost" data-adel="${esc(a.id)}" aria-label="Supprimer ${esc(a.l)}">${C.icon('trash')}</button></div>`; }).join('')}</div>`; }).join('')
  || '<p class="empty pad">Importe une facture, remplis le contrat en cours ou saisis les montants ci-dessous.</p>';
const perOpts = sel => PERIODES.map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
const txOpts = (sel, long) => [['ht', long ? 'HT (le plus souvent sur un contrat)' : 'HT'], ['ttc', long ? 'TTC (TVA 20 % comprise)' : 'TTC']].map(([k, l]) => `<option value="${k}" ${k === (sel || 'ht') ? 'selected' : ''}>${l}</option>`).join('');
// « 1er janvier 2028 » : le premier du mois s'écrit avec « er ».
const fdate = d => d ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : '';
const notesTTC = (taxe, quoi) => taxe === 'ttc' ? ` Montants ${quoi} saisis TTC, comptés HT (TVA à 20 %).` : '';
const resumeContrat = s => { const k = s.contrat, rc = rachatCalc(s); let t;
  if (!(k.loyer > 0)) t = "Le loyer devient un montant par mois dans « Ce que le client paie aujourd'hui ».";
  else if (!rc || rc.n == null) t = 'Indique la fin du contrat de location, ou son début et sa durée, pour compter ce qui reste dû.';
  else if (!rc.n) t = `Plus rien de dû au ${fdate(rc.D)} : rien à solder.`;
  else t = `Au ${fdate(rc.D)}, il reste ${restantTxt(rc, k.perLoyer)} de ${e2(rc.L)} HT : ${eur(rc.loyers)} HT de loyers${rc.progressif ? ', hausse annuelle comprise' : ''}${estRachat(s) ? ' (rachat détaillé ci-dessous).' : `, ${eur(rc.total)} HT à solder.`}`;
  return t + notesTTC(k.taxe, 'du contrat de location'); };
const resumeMaint = s => { const k = s.contrat, f = O.lireDate(k.finMaint), a = k.maintenance > 0 || k.cpcNb > 0 || k.cpcCoul > 0;
  const t = !a ? 'Coût des pages (avec les volumes) et forfait deviennent des montants par mois dans « Ce que le client paie aujourd\'hui ».'
    : `${f ? `Fin le ${fdate(f)}. ` : ''}Contrat distinct de la location : il se résilie à part, auprès du prestataire, en respectant son préavis${estRachat(s) ? ". Son engagement restant peut s'ajouter au rachat (case dans « Calcul du rachat »)" : ''}.`;
  return t + notesTTC(k.taxeM, 'du contrat de maintenance'); };
// Remplacement alors qu'il reste des échéances : proposer de basculer en rachat.
const basculeHTML = s => s.type === 'remplacement' && solde(s) ? `<div class="alerte info mt">${C.icon('info')}<span>Il reste ${eur(solde(s))} HT à payer sur ce contrat : pour le solder dans ton offre, passe en rachat de contrat.</span><button class="btn sm" data-settype="rachat">Passer en rachat</button></div>` : '';
const termeOpts = sel => [['a_echoir', "D'avance, en début de période (terme à échoir)"], ['echu', 'En fin de période (terme échu)']].map(([k, l]) => `<option value="${k}" ${k === (sel || 'a_echoir') ? 'selected' : ''}>${l}</option>`).join('');
const vk = x => x == null ? '' : x;
const finAide = k => k.fin ? 'dernier jour couvert par le contrat' : finLoc(k) ? `calculée : ${fdate(finLoc(k))}` : 'ou début + durée';
const contratLocHTML = s => { const k = s.contrat, tx = k.taxe === 'ttc' ? 'TTC' : 'HT', bailleurs = [...new Set(Object.values(CAT.location).map(b => b.nom))];
  return `<section class="card" id="simcontrat"><div class="bandh"><h2>Contrat de location en cours</h2><span class="sub">le bailleur qui finance le matériel</span></div>
  <div class="simk">
    <label class="f">Bailleur<input type="text" data-k="bailleur" value="${esc(k.bailleur)}" list="simbail" autocomplete="off" placeholder="Organisme de location"></label>
    <label class="f">Début du contrat<input type="date" data-k="debut" value="${esc(k.debut || '')}"></label>
    <label class="f">Durée<span class="unit"><input type="number" step="1" min="0" data-k="duree" value="${vk(k.duree)}"><i>mois</i></span></label>
    <label class="f">Fin du contrat<input type="date" data-k="fin" value="${esc(k.fin)}"><small class="sub" id="simkfin">${esc(finAide(k))}</small></label>
    <label class="f">Montants du contrat<select data-k="taxe">${txOpts(k.taxe, true)}</select></label>
    <label class="f">Loyer ${tx} actuel<span class="unit"><input type="number" step="any" min="0" data-k="loyer" value="${vk(k.loyer)}"><i>€</i></span></label>
    <label class="f">Loyer payé<select data-k="perLoyer">${perOpts(k.perLoyer)}</select></label>
    <label class="f">Loyers réglés<select data-k="terme">${termeOpts(k.terme)}</select></label>
    <label class="f">Hausse annuelle<span class="unit"><input type="number" step="any" min="0" data-k="hausse" value="${vk(k.hausse)}" placeholder="0"><i>%</i></span><small class="sub">loyers progressifs</small></label>
    <label class="f" id="simkarr" ${+k.hausse > 0 ? '' : 'hidden'}>Loyers arrondis<select data-k="arrondi"><option value="centime" ${k.arrondi === 'euro' ? '' : 'selected'}>Au centime</option><option value="euro" ${k.arrondi === 'euro' ? 'selected' : ''}>À l'euro</option></select><small class="sub">comme l'échéancier du bailleur</small></label>
  </div><datalist id="simbail">${bailleurs.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
  <p class="sub mt" id="simkres">${esc(resumeContrat(s))}</p><div id="simkbasc">${basculeHTML(s)}</div></section>`; };
const maintHTML = s => { const k = s.contrat, txM = k.taxeM === 'ttc' ? 'TTC' : 'HT';
  return `<section class="card" id="simmaint"><div class="bandh"><h2>Contrat de maintenance en cours</h2><span class="sub">distinct de la location</span></div>
  <div class="simk">
    <label class="f">Prestataire de maintenance<input type="text" data-k="fournisseur" value="${esc(k.fournisseur)}" autocomplete="off"></label>
    <label class="f">Fin du contrat de maintenance<input type="date" data-k="finMaint" value="${esc(k.finMaint)}"></label>
    <label class="f">Montants du contrat<select data-k="taxeM">${txOpts(k.taxeM, true)}</select></label>
    <label class="f">Coût page noir ${txM}<span class="unit"><input type="number" step="0.0001" min="0" data-k="cpcNb" value="${vk(k.cpcNb)}"><i>€</i></span></label>
    <label class="f">Coût page couleur ${txM}<span class="unit"><input type="number" step="0.0001" min="0" data-k="cpcCoul" value="${vk(k.cpcCoul)}"><i>€</i></span></label>
    <label class="f">Pages noir par mois<span class="unit"><input type="number" min="0" value="${s.volumes.nb}" data-vol="nb"><i>pages</i></span></label>
    <label class="f">Pages couleur par mois<span class="unit"><input type="number" min="0" value="${s.volumes.coul}" data-vol="coul"><i>pages</i></span></label>
    <label class="f">Forfait de maintenance ${txM}<span class="unit"><input type="number" step="any" min="0" data-k="maintenance" value="${vk(k.maintenance)}"><i>€</i></span></label>
    <label class="f">Forfait payé<select data-k="perMaint">${perOpts(k.perMaint)}</select></label>
  </div>
  <p class="sub mt" id="simmres">${esc(resumeMaint(s))}</p></section>`; };

// ---------- Rachat : saisie, détail et aide ----------
// Tableau du solde, comme la feuille « Calcul solde » : poste, prix HT par période, restant, pénalité ou abattement, total.
const coefTxt = p => p ? `${p > 0 ? '+' : '−'}${pctF(Math.abs(p))} %<small>× ${(1 + p / 100).toLocaleString('fr-FR', { maximumFractionDigits: 4 })}</small>` : '<span class="sub">aucune</span>';
const soldeTab = (lignes, pied) => `<div class="scroll"><table class="rach solde"><thead><tr><th>Poste</th><th class="num">Prix HT</th><th class="num">Restant</th><th class="num">Pénalité ou abattement</th><th class="num">Total HT</th></tr></thead><tbody>
  ${lignes.map(([a, b, c, d, v]) => `<tr><td>${a}</td><td class="num">${b}</td><td class="num">${c}</td><td class="num">${d}</td><td class="num">${v < 0 ? '−' : ''}${e2(Math.abs(v))}</td></tr>`).join('')}
  ${pied.map(([l, v, cls]) => `<tr class="${cls || 'tot'}"><td colspan="4">${l}</td><td class="num">${v}</td></tr>`).join('')}</tbody></table></div>`;
// Lignes de la location : loyers restants (pénalité comprise), actualisation, frais, valeur résiduelle.
const lignesLoc = (k, a, titre) => [
  [`${titre}${a.progressif ? `<small>loyers progressifs : +${pctF(+k.hausse)} % à chaque anniversaire${a.montants.length > 1 ? `, de ${e2(a.montants[0])} à ${e2(a.montants[a.montants.length - 1])}` : ''}</small>` : ''}`, `${e2(a.L)}<small>par ${perMot(k.perLoyer)}</small>`, qteTxt(a.n, k.perLoyer, a.prorata, a.manuel ? null : a.mois) + (a.manuel ? '<small>corrigé</small>' : ''), coefTxt(a.pct), a.loyers + a.indem],
  a.taux > 0 ? [`Actualisation à ${pctF(a.taux)} % par an`, '', '', '', a.actu - a.loyers] : null,
  a.frais ? ['Frais de résiliation', '', '', '', a.frais] : null, a.vr ? ["Valeur résiduelle (option d'achat)", '', '', '', a.vr] : null].filter(Boolean);
// Postes ajoutés : engagement de maintenance (contrat distinct), autres abonnements ou services.
const lignesExt = (s, rc) => { const k = s.contrat, m = rc.maint, L = [];
  if (m) L.push([`Engagement de maintenance restant<small>contrat distinct${k.fournisseur ? ', ' + esc(k.fournisseur) : ''}</small>`, `${e2(m.prix)}<small>par ${perMot(k.perMaint)}</small>`, m.qte == null ? '<small>fin du contrat de maintenance à indiquer</small>' : qteTxt(m.qte, k.perMaint, rc.prorata, null), coefTxt(m.pct), m.total]);
  rc.autres.forEach(x => L.push([esc(x.l || 'Autre poste'), e2(+x.prix || 0), (+x.qte || 0).toLocaleString('fr-FR'), coefTxt(+x.pct || 0), x.total]));
  return L; };
const datesHTML = (k, a, titre) => a.dates.length ? `<details class="rach-dates"><summary>${titre}</summary><ol>${a.dates.map((d, i) => `<li>${fdate(d)}${a.progressif ? ` : ${e2(a.montants[i])}` : ''}</li>`).join('')}</ol></details>` : '';
const rachatDetail = s => { const k = s.contrat, rc = rachatCalc(s), R = s.rachat;
  if (!(k.loyer > 0)) return '<p class="empty">Renseigne le loyer du contrat de location ci-dessus.</p>';
  if (rc.n == null) return "<p class=\"empty\">Indique la fin du contrat de location ci-dessus (ou son début et sa durée), ou le nombre d'échéances restantes.</p>";
  const d = rc.deux;
  if (d && d.ok) return detailDeux(s, rc, d);
  const ecart = rc.bailleur != null ? rc.bailleur - rc.estimeLoc : 0;
  return `${d ? `<div class="alerte bad">${C.icon('alerte')}<span>${esc(d.msg)}</span></div>` : ''}
    ${soldeTab([...lignesLoc(k, rc, 'Loyers restants'), ...lignesExt(s, rc)], [
      [`Rachat estimé au ${fdate(rc.D)}`, `${e2(rc.estime)} HT`, rc.bailleur != null ? 'tot barre' : 'tot'],
      ...(rc.bailleur != null ? [[`Solde écrit du bailleur pour la location, retenu${Math.abs(ecart) >= 0.01 ? ` (${ecart > 0 ? '+' : '−'}${e2(Math.abs(ecart))} par rapport à l'estimation)` : ''}${rc.ext ? ` + ${e2(rc.ext)} d'autres postes` : ''}`, `${e2(rc.total)} HT`]] : []),
      ['Soit, TVA à 20 % comprise', `${e2(rc.total * (1 + TVA))} TTC`, 'ttc']])}
    ${datesHTML(k, rc, rc.manuel ? `Les ${rc.n} échéances, une par ${perMot(k.perLoyer)} à partir du rachat` : `Voir les ${rc.n} date${pl(rc.n)} d'échéance`)}
    <p class="sub mt">${rc.total > 0 ? `Le rachat ${modeRachat(s) === 'achat' ? 'est payé à la commande, avec le matériel' : 'entre dans le montant financé par la nouvelle location'} : ${eur(rc.total)} HT.` : 'Rien à racheter à cette date.'}</p>`; };
// Prix HT par période d'un groupe d'échéances : le loyer, ou de tel à tel loyer quand il augmente chaque année.
const prixLoyers = (k, L, montants) => { const a = montants[0], b = montants[montants.length - 1];
  return montants.length && Math.abs(b - a) >= 0.005 ? `${e2(a)}<small>à ${e2(b)}, par ${perMot(k.perLoyer)}</small>` : `${e2(montants.length ? a : L)}<small>par ${perMot(k.perLoyer)}</small>`; };
// Rachat en 2x, comme le tableau : 1re étape, nous payons ses loyers (le contrat continue, sans pénalité) ; 2e étape, nous
// arrêtons le contrat et soldons les échéances restantes (pénalité, frais et valeur résiduelle sur des lignes à part).
const lignesArret = (k, e) => [
  [`Loyers restants, ${e.n > 1 ? `du ${fdate(e.du)} au ${fdate(e.au)}` : `le ${fdate(e.du)}`}${e.progressif ? `<small>loyers progressifs : +${pctF(+k.hausse)} % à chaque anniversaire</small>` : ''}`, prixLoyers(k, e.L, e.montants), `${e.n} échéance${pl(e.n)}`, '<span class="sub">aucune</span>', e.loyers],
  e.pct ? [`${e.pct > 0 ? 'Pénalité de sortie anticipée' : 'Abattement du bailleur'}<small>sur les loyers restants</small>`, '', '', coefTxt(e.pct), e.indem] : null,
  e.frais ? ['Frais de résiliation', '', '', '', e.frais] : null, e.vr ? ["Valeur résiduelle (option d'achat)", '', '', '', e.vr] : null].filter(Boolean);
// Échéancier du rachat en 2x : chaque échéance du contrat actuel (déjà payée, prise en charge par nous, soldée à l'arrêt),
// et en regard le contrat 1 (dès la 1re étape) et le contrat 2 (dès l'arrêt), un loyer par trimestre sur la durée de la location.
const echeancier2x = (s, rc, d) => { const k = s.contrat, auj = midi(new Date()), deb = debutLoc(k), D = rc.D, D2 = d.D2, lignes = new Map();
  const ligne = x => { const c = O.jourISO(x); if (!lignes.has(c)) lignes.set(c, { d: x }); return lignes.get(c); };
  (echeancesDues(k, deb || D) || []).forEach((x, i) => { const l = ligne(x); l.n = deb ? i + 1 : null; l.v = loyerA(k, rc.L, debutPeriode(k, x), auj); l.st = x < D ? 'paye' : x < D2 ? 'nous' : 'arret'; });
  const nC = modeRachat(s) === 'loc' ? Math.max(0, Math.round(+s.fin.duree) || 0) : 0;
  for (let i = 0; i < nC; i++) { ligne(ajoutMois(D, 3 * i)).c1 = i + 1; ligne(ajoutMois(D2, 3 * i)).c2 = i + 1; }
  const L = [...lignes.values()].sort((a, b) => a.d - b.d), fin1 = nC ? ajoutMois(D, 3 * (nC - 1)) : null;
  // Repères du tableau : début de la prise en charge, arrêt du contrat, fin du contrat 1 (étude pour le renouvellement du parc).
  const i1 = L.findIndex(l => l.st === 'nous'), i2 = L.findIndex(l => l.st === 'arret'), i3 = fin1 ? L.findIndex(l => l.d > fin1) : -1;
  if (i1 >= 0) L[i1].note = 'nous'; if (i2 >= 0) L[i2].note = 'arret'; if (i3 >= 0) L[i3].note = 'parc';
  return { lignes: L, nC, fin1 }; };
const ST_2X = { paye: 'déjà payé', nous: 'pris en charge par nous', arret: "soldé à l'arrêt" };
const echeancierHTML = (s, rc, d) => { const x = echeancier2x(s, rc, d), c = x.nC > 0, n1 = d.cov.length, e = d.etape2;
  const note = l => l.note === 'nous' ? `Du ${fdate(d.cov[0])} : on laisse courir le contrat, nous payons ses ${n1} loyers (${e2(d.couverts)} HT)`
    : l.note === 'arret' ? `Le ${fdate(d.D2)} : arrêt du contrat par nos soins, ${e.n} échéance${pl(e.n)} soldée${pl(e.n)} (${e2(e.loyers)} HT de loyers)`
    : `Fin du contrat 1 le ${fdate(x.fin1)} : étude pour le renouvellement du parc`;
  return `<details class="rach-dates"><summary>Voir l'échéancier : contrat actuel${c ? ', contrat 1 et contrat 2' : ''}</summary><div class="scroll"><table class="rach solde ech"><thead><tr><th>Date</th><th class="num">N°</th><th class="num">Loyer HT</th><th>Contrat actuel</th>${c ? `<th class="num">Contrat 1</th><th class="num">Contrat 2</th>` : ''}</tr></thead><tbody>
  ${x.lignes.map(l => `${l.note ? `<tr class="ech-n ech-${l.note}"><td colspan="${c ? 6 : 4}">${note(l)}</td></tr>` : ''}<tr class="${l.st ? 'st-' + l.st : 'st-hors'}"><td>${fdate(l.d)}</td><td class="num">${l.n || ''}</td><td class="num">${l.v != null ? e2(l.v) : ''}</td><td>${l.st ? ST_2X[l.st] : ''}</td>${c ? `<td class="num">${l.c1 || ''}</td><td class="num">${l.c2 || ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>
  <p class="sub">${c ? `Contrats 1 et 2 : ${x.nC} loyers trimestriels chacun (durée de la location choisie dans « Financement »).` : 'Choisis la location dans « Financement » pour voir les échéances des contrats 1 et 2.'}${finLoc(s.contrat) ? ` Fin prévue du contrat actuel : ${fdate(finLoc(s.contrat))}.` : ''}</p></details>`; };
// Écart entre le rachat en une fois et en deux fois : la pénalité évitée sur les loyers pris en charge (aucun sans pénalité).
const ecartHTML = g => Math.abs(g) < 0.005 ? '<div><small>Écart</small><b>aucun</b><small>pas de pénalité sur les loyers pris en charge</small></div>'
  : `<div><small>Écart</small><b class="${g > 0 ? 'ok' : ''}">${g > 0 ? '−' : '+'}${e2(Math.abs(g))}</b><small>${g > 0 ? 'pénalité évitée sur les loyers pris en charge' : "de plus qu'en une fois"}</small></div>`;
const detailDeux = (s, rc, d) => { const k = s.contrat, e = d.etape2, l2 = CAT.loyer(s.fin, d.total2), n1 = d.cov.length;
  const quand = n1 > 1 ? `du ${fdate(d.cov[0])} au ${fdate(d.cov[n1 - 1])}` : `le ${fdate(d.cov[0])}`;
  return `<h3 class="rach-h">1re étape, dès le ${fdate(rc.D)} : nous payons ses loyers, le contrat continue</h3>
    ${soldeTab([[`Loyers pris en charge, ${quand}${rc.progressif ? `<small>loyers progressifs : +${pctF(+k.hausse)} % à chaque anniversaire</small>` : ''}`, prixLoyers(k, rc.L, d.montants), `${n1} échéance${pl(n1)}`, '<span class="sub">aucune</span>', d.couverts], ...lignesExt(s, rc)],
      [['Intégré à cette offre (contrat 1)', `${e2(d.total1)} HT`]])}
    <h3 class="rach-h">2e étape, le ${fdate(d.D2)} : arrêt du contrat par nos soins${d.auto ? ' <small class="sub">(date proposée : à mi-parcours)</small>' : ''}</h3>
    ${soldeTab(lignesArret(k, e), [[`Solde estimé au ${fdate(d.D2)}`, `${e2(e.estime)} HT`, d.bailleur2 != null ? 'tot barre' : 'tot'],
      ...(d.bailleur2 != null ? [['Solde écrit du bailleur pour cette date, retenu', `${e2(d.total2)} HT`]] : [])])}
    <p class="sub mt">Financé par le contrat 2${l2 && l2.ok ? ` : environ ${e2(l2.trim)} HT par trimestre sur ${s.fin.duree} trimestres` : ''}.</p>
    <div class="rach-cmp"><div><small>En une fois, le ${fdate(rc.D)}</small><b>${e2(rc.total)} HT</b></div><div><small>En deux fois</small><b>${e2(d.total1 + d.total2)} HT</b></div>
      ${ecartHTML(d.gain)}</div>
    ${echeancierHTML(s, rc, d)}`; };
const AIDE_RACHAT = `<details class="aide"><summary>${'{{i}}'}Comment le rachat est calculé</summary><dl>
  <dt>Le principe</dt><dd>Pour chaque poste : prix HT par période × ce qui reste dû × (1 + pénalité, ou − abattement). On ajoute les frais de résiliation et la valeur résiduelle. C'est le calcul de la feuille « Calcul solde ».</dd>
  <dt>Échéances restantes</dt><dd>Les loyers encore dus à la date du rachat, comptés sur l'échéancier : à rebours depuis la fin du contrat, la dernière période se termine le jour de fin. Une échéance qui tombe le jour même du rachat est due. C'est le décompte le plus juste quand l'échéancier est connu ; corrige le nombre s'il ne correspond pas.</dd>
  <dt>Prorata des mois restants</dt><dd>Comme la feuille « Calcul rachat » : mois entiers restants jusqu'à la fin du contrat (DATEDIF d'Excel), divisés par les mois d'une période (2,67 trimestres pour 8 mois). Pratique sans échéancier.</dd>
  <dt>Début et durée</dt><dd>Sans date de fin, elle se calcule : début + durée en mois (60 mois depuis le 1er avril 2024 : fin le 31 mars 2029).</dd>
  <dt>Terme à échoir ou échu</dt><dd>À échoir : chaque loyer se paie au début de sa période, celui de la période en cours est donc déjà réglé. Échu : il se paie à la fin, la période en cours reste due. Le contrat ou l'échéancier le précise.</dd>
  <dt>Pénalité ou abattement</dt><dd>Majoration que le bailleur applique aux loyers restants en cas de sortie anticipée (+5 % : × 1,05), ou réduction qu'il accorde (−3 % : × 0,97). La valeur par défaut se règle dans Administration.</dd>
  <dt>Loyers progressifs</dt><dd>Certains contrats augmentent le loyer à chaque anniversaire (par exemple +3 % par an). Saisis le loyer facturé aujourd'hui et la hausse : chaque échéance future est recalculée.</dd>
  <dt>Maintenance et autres postes</dt><dd>Le contrat de maintenance est distinct de la location : il se résilie à part, auprès du prestataire. S'il reste un engagement (forfait, copies facturées au minimum), coche-le pour l'ajouter au rachat, comme une valeur de rachat complète. Même chose pour un abonnement ou un service à solder (lignes, accès internet, assistance).</dd>
  <dt>Rachat en 2x</dt><dd>Quand le solde est trop lourd pour une seule offre, choisis le type « Rachat en 2x » : nous prenons d'abord ses loyers en charge, puis nous arrêtons le contrat à une seconde date, avec un second contrat.</dd>
  <dt>Actualisation</dt><dd>Certains bailleurs escomptent les loyers futurs à un taux annuel : chaque loyer est ramené à sa valeur à la date du rachat. Laisse vide si le contrat ne le prévoit pas.</dd>
  <dt>Solde écrit du bailleur</dt><dd>Le montant qui fait foi est celui que le bailleur donne par écrit pour une date précise. Demande-le avant de signer : saisi ici, il remplace l'estimation de la location.</dd>
  <dt>Montants</dt><dd>Tout est compté hors taxes ; la TVA à 20 % est indiquée pour information.</dd></dl></details>`;
const AIDE_2X = `<details class="aide"><summary>${'{{i}}'}Comment le rachat en 2x est calculé</summary><dl>
  <dt>Le principe</dt><dd>On ne solde pas tout de suite le contrat du client : on le laisse courir. À la 1re étape, notre contrat 1 démarre avec le nouveau matériel et nous payons à sa place les loyers de son contrat actuel. À la 2e étape, nous arrêtons ce contrat : les échéances restantes sont soldées et financées par un contrat 2.</dd>
  <dt>1re étape</dt><dd>Loyers pris en charge : la somme des échéances dues de la 1re étape (comprise) à la 2e (non comprise), sans pénalité puisque le contrat continue. La maintenance et les autres postes cochés s'y ajoutent. Ce montant est intégré à cette offre.</dd>
  <dt>2e étape</dt><dd>Loyers restants : la somme des échéances de la date d'arrêt (comprise) à la fin du contrat. La pénalité de sortie anticipée, les frais de résiliation et la valeur résiduelle s'ajoutent sur des lignes à part ; mets la pénalité à 0 si le bailleur n'en prend pas. Le solde écrit du bailleur pour cette date remplace l'estimation.</dd>
  <dt>Date d'arrêt</dt><dd>Vide, elle est proposée à mi-parcours des échéances restantes. Elle doit tomber après la 1re étape et avant la fin du contrat.</dd>
  <dt>Loyers progressifs</dt><dd>Avec une hausse annuelle, chaque loyer est recalculé à partir du loyer facturé aujourd'hui. Si l'échéancier du bailleur donne des loyers ronds (1 000 €, puis 1 030 €, 1 061 €), choisis « à l'euro » dans « Loyers arrondis » : les sommes tombent juste.</dd>
  <dt>Échéancier</dt><dd>Chaque échéance du contrat actuel (déjà payée, prise en charge par nous, soldée à l'arrêt), avec en regard les échéances du contrat 1 (dès la 1re étape) et du contrat 2 (dès l'arrêt) : un loyer par trimestre sur la durée choisie dans « Financement ». À la fin du contrat 1, prévois l'étude pour le renouvellement du parc.</dd>
  <dt>Montants</dt><dd>Tout est compté hors taxes ; la TVA à 20 % est indiquée pour information.</dd></dl></details>`;
const RESTANTS = { mois: 'Mois restants', trimestre: 'Trimestres restants', semestre: 'Semestres restants', annee: 'Années restantes' };
const autreHTML = x => `<div class="al rach-a"><input type="text" value="${esc(x.l || '')}" data-ral="${esc(x.id)}" aria-label="Poste à solder" placeholder="Abonnement, service…"><span class="unit"><input type="number" step="any" min="0" value="${vk(x.prix)}" data-rap="${esc(x.id)}" aria-label="Prix HT par période" placeholder="Prix HT"><i>€</i></span><span class="unit q"><input type="number" step="any" min="0" value="${vk(x.qte)}" data-raq="${esc(x.id)}" aria-label="Périodes restantes" placeholder="Rest."><i>×</i></span><span class="unit q"><input type="number" step="any" min="-100" value="${vk(x.pct)}" data-rapc="${esc(x.id)}" aria-label="Pénalité ou abattement" placeholder="0"><i>%</i></span><button class="btn sm ico ghost" data-radel="${esc(x.id)}" aria-label="Retirer ${esc(x.l || 'ce poste')}">${C.icon('trash')}</button></div>`;
// Carte du rachat : en une fois (solde à la date du rachat) ou en 2x (loyers pris en charge, puis arrêt du contrat).
const rachatHTML = s => { const R = s.rachat, k = s.contrat, rc = rachatCalc(s), z = x => x == null || x === '' || x === 0 ? '' : x, deux = s.type === 'rachat2x', pro = !deux && R.decompte === 'prorata', m = R.maint ? maintRachat(s, dateRachat(s), rachatsDe(s)) : null;
  const pct = `<label class="f">${deux ? "Pénalité à l'arrêt" : 'Pénalité ou abattement'}<span class="unit"><input type="number" min="-100" step="any" data-r="pct" value="${R.pct == null ? '' : R.pct}" placeholder="${pctF(pctDefaut())}"><i>%</i></span><small class="sub">${R.pct == null ? 'réglage par défaut' : 'des loyers restants'} ; ${deux ? "0 si le bailleur n'en prend pas" : 'abattement en négatif'}</small></label>`;
  const fraisVR = `<label class="f">Frais de résiliation HT<span class="unit"><input type="number" min="0" step="any" data-r="frais" value="${z(R.frais)}" placeholder="0"><i>€</i></span></label>
    <label class="f">Valeur résiduelle HT<span class="unit"><input type="number" min="0" step="any" data-r="vr" value="${z(R.vr)}" placeholder="0"><i>€</i></span><small class="sub">option d'achat en fin de contrat</small></label>`;
  const champs = deux ? `<label class="f">1re étape, dès le<input type="date" data-r="date" value="${esc(R.date || '')}"><small class="sub">${aideDate(s)}</small></label>
    <label class="f">2e étape, arrêt le<input type="date" data-r="date2" value="${esc(R.date2 || '')}"><small class="sub" id="rach2">${aideDate2(s, rc)}</small></label>
    ${pct}${fraisVR}
    <label class="f">Solde écrit du bailleur à l'arrêt HT<span class="unit"><input type="number" min="0" step="any" data-r="montant2" value="${z(R.montant2)}"><i>€</i></span><small class="sub">remplace l'estimation de la 2e étape</small></label>`
    : `<label class="f">Date du rachat<input type="date" data-r="date" value="${esc(R.date || '')}"><small class="sub">${aideDate(s)}</small></label>
    <label class="f">Décompte<select data-r="decompte"><option value="echeances" ${pro ? '' : 'selected'}>Échéances restantes</option><option value="prorata" ${pro ? 'selected' : ''}>Prorata des mois restants</option></select></label>
    <label class="f">${pro ? RESTANTS[k.perLoyer] || 'Périodes restantes' : 'Échéances restantes'}<input type="number" min="0" step="${pro ? 'any' : '1'}" data-r="n" value="${z(R.n)}" placeholder="${rc && rc.auto != null ? r2a(rc.auto) : ''}"><small class="sub">${rc && rc.auto != null ? `calculé${pro ? 's' : 'es'} : ${r2a(rc.auto).toLocaleString('fr-FR')}, à corriger si besoin` : 'à saisir sans date de fin'}</small></label>
    ${pct}${fraisVR}
    <label class="f">Actualisation<span class="unit"><input type="number" min="0" step="any" data-r="taux" value="${z(R.taux)}" placeholder="0"><i>% par an</i></span><small class="sub">si le contrat la prévoit</small></label>
    <label class="f">Solde écrit du bailleur HT<span class="unit"><input type="number" min="0" step="any" data-r="montant" value="${z(R.montant)}"><i>€</i></span><small class="sub">remplace l'estimation</small></label>`;
  return `<section class="card" id="simrachat"><div class="bandh"><h2>${deux ? 'Rachat en 2x' : 'Calcul du rachat'}</h2><span class="sub">${deux ? 'loyers pris en charge, puis arrêt du contrat' : 'solde du contrat à la date du rachat'}</span></div>
  <div class="simk">
    ${champs}
  </div>
  <div class="rach-plus">
    <label class="check rach-m"><input type="checkbox" data-rmaint ${R.maint ? 'checked' : ''}><span>Ajouter l'engagement de maintenance restant<small class="sub">contrat distinct, à résilier auprès du prestataire${deux ? ', compté à la 1re étape' : ''}</small></span></label>
    ${m ? `<div class="simk"><label class="f">Engagement HT par ${perMot(k.perMaint)}<span class="unit"><input type="number" min="0" step="any" data-r="prixM" value="${R.prixM == null ? '' : R.prixM}" placeholder="${m.auto}"><i>€</i></span><small class="sub">vide : forfait + pages du contrat (${e2(m.auto)})</small></label>
      <label class="f">Pénalité ou abattement<span class="unit"><input type="number" min="-100" step="any" data-r="pctM" value="${z(R.pctM)}" placeholder="0"><i>%</i></span></label></div>` : ''}
    <div class="rach-autres">${(R.autres || []).map(autreHTML).join('')}</div>
    <button class="btn sm ghost" id="rachadd">${C.icon('ajout')}Autre poste à solder</button>
  </div>
  <div id="rachdet" class="mt">${rachatDetail(s)}</div>
  ${(deux ? AIDE_2X : AIDE_RACHAT).replace('{{i}}', C.icon('info'))}</section>`; };
// Indications sous les dates (mises à jour pendant la saisie).
const aideDate = s => s.rachat.date ? (s.type === 'rachat2x' ? 'début du contrat 1 : nous payons ses loyers' : 'date prévue du rachat du contrat') : `vide : le ${fdate(dateRachat(s))}`;
const aideDate2 = (s, rc) => rc && rc.deux && rc.deux.D2 && !s.rachat.date2 ? `vide : le ${fdate(rc.deux.D2)}, à mi-parcours` : 'arrêt du contrat par nos soins';

// ---------- Étape 1 : selon le type d'offre ----------
const vueActuel = (s, T) => { const imp = S.simImport, ici = imp && imp.id === simId() ? imp : null, n = ici ? (ici.attente || []).length + (ici.nom ? 1 : 0) : 0;
  const docs = `<section class="card"><div class="bandh"><h2>Documents du client</h2><span class="sub">${estRachat(s) ? 'contrat de location, échéancier, factures' : 'factures et contrats'} : lus par l'IA, vérifiés par toi</span></div>
    <div class="docs">${s.docs.map(docHTML).join('')}${lectureHTML(ici)}
      <button class="doc add" id="simfile" ${imp ? 'disabled' : ''}>${C.icon('upload')}<span class="t"><b>${imp ? (n > 1 ? `Lecture en cours : ${n} documents` : 'Lecture en cours') : 'Lire des factures ou des contrats'}</b><small>Un ou plusieurs fichiers, PDF ou photos : les montants te sont proposés, tu les vérifies</small></span></button></div></section>`;
  const paie = `<section class="card flush"><div class="bandh pad"><h2>Ce que le client paie aujourd'hui</h2><b id="actot">${eur(T.actuel)} HT par mois</b></div>
    <div id="aclignes">${actuelHTML(s)}</div>
    <div class="addl pad"><select id="nm" aria-label="Métier">${C.METIERS.map(m => `<option ${m === S.simMet ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select><input type="text" id="nl" placeholder="Ce qui est facturé" aria-label="Libellé"><span class="unit"><input type="number" id="nv" step="any" min="0" placeholder="0" aria-label="Montant"><i>€</i></span><select id="ntx" class="tx" aria-label="Montant hors taxes ou toutes taxes comprises">${txOpts(S.simTx || 'ht')}</select><select id="np" aria-label="Montant payé">${perOpts(S.simPer || 'mois')}</select><button class="btn" id="addact">${C.icon('ajout')}Ajouter</button></div></section>`;
  const suite = '<div class="acts end"><button class="btn pri" data-simtab="offre">Préparer la proposition ' + C.icon('fleche') + '</button></div>';
  if (estRachat(s)) return docs + contratLocHTML(s) + rachatHTML(s) + maintHTML(s) + paie + suite;
  return docs + paie + `<div class="grid g2 simks">${contratLocHTML(s)}${maintHTML(s)}</div>` + suite; };

// ---------- Étape 2 : ta proposition ----------
const nbCopieurs = s => Math.max(1, s.lignes.reduce((t, l) => t + (P(l.ref) && P(l.ref).min ? l.q : 0), 0));
const maintPropHTML = (s, T) => { const mp = produitMaint(), lm = mp && s.lignes.find(l => l.ref === mp.id);
  if (!T.cp.has && !lm) return '';
  return `<section class="card" id="simmaintp"><div class="bandh"><h2>Contrat de maintenance</h2><span class="sub">distinct de la location</span></div>
    ${mp ? `<label class="check"><input type="checkbox" data-maint ${lm ? 'checked' : ''}> ${esc(mp.nom)}${mp.pv != null ? ` : ${e2(mp.pv)} HT ${perTxt(mp)}` : ''}${lm && lm.q > 1 ? `, × ${lm.q}` : mp.d ? `, ${esc(mp.d.charAt(0).toLowerCase() + mp.d.slice(1))}` : ''}</label>` : ''}
    ${T.cp.has ? `<div class="grid g2 mt"><label class="f">Prix page noir<span class="unit"><input type="number" step="0.0001" min="0" value="${s.cpc.nb}" data-cpc="nb"><i>€</i></span><small class="sub int">minimum ${cpcF(T.cp.minNb)}</small></label><label class="f">Prix page couleur<span class="unit"><input type="number" step="0.0001" min="0" value="${s.cpc.coul}" data-cpc="coul"><i>€</i></span><small class="sub int">minimum ${cpcF(T.cp.minCoul)}</small></label>
      <label class="f">Pages noir par mois<span class="unit"><input type="number" min="0" value="${s.volumes.nb}" data-vol="nb"><i>pages</i></span></label><label class="f">Pages couleur par mois<span class="unit"><input type="number" min="0" value="${s.volumes.coul}" data-vol="coul"><i>pages</i></span></label></div>` : ''}
    <div id="copinfo" class="mt">${copInfo(s, T)}</div></section>`; };
// Installation : une ligne par offre qui a du matériel, avec ce que le client lira.
const dejaPose = o => [...o.L.filter(enService).map(x => x.p.nom), ...o.L.flatMap(x => x.l.opts.filter(id => typeOpt(id) === 'pose').map(nomOpt))];
const poseInfo = o => { const p = o.pose, loc = o.mode === 'loc', dit = `«\u00a0compris${loc ? ' dans la location' : ''}\u00a0»`, m = p.pa != null ? (p.pv || 0) - p.pa : null, deja = dejaPose(o);
  const t = p.pv > 0 ? p.dans ? `${e2(p.pv)} HT ajoutés au ${loc ? 'montant financé' : 'prix du matériel'} : l'offre dit ${dit}` : `${e2(p.pv)} HT payés une fois, en plus du ${loc ? 'loyer' : 'matériel'}`
    : p.pv === 0 || p.pa != null ? `Offerte au client : l'offre dit ${dit}` : deja.length ? `L'offre dit ${dit}` : "Vide : l'offre ne parle pas d'installation";
  return `${t}${m == null ? '' : `<span class="int">, ${m < 0 ? `ta marge baisse de ${e2(-m)}` : `${e2(m)} de marge`}</span>`}.${deja.length ? ` Déjà dans ta proposition : ${esc(deja[0])}. N'ajoute un montant ici que pour un supplément.` : ''}`; };
const poseHTML = (s, T) => { const L = T.offres.filter(o => o.mat > 0), z = v => v == null ? '' : v; if (!L.length) return '';
  return `<section class="card" id="simpose"><div class="bandh"><h2>Installation du matériel</h2><span class="sub">livraison, pose et paramétrage</span></div>
    ${L.map(o => `<div class="pose">${L.length > 1 ? `<h3>${esc(o.nom)}</h3>` : ''}<div class="pose-c">
      <label class="f">Prix pour le client HT<span class="unit"><input type="number" min="0" step="any" value="${z(o.pose.pv)}" data-pose="pv" data-poseof="${o.k}"><i>€</i></span></label>
      <label class="f int">Ce qu'elle te coûte HT<span class="unit"><input type="number" min="0" step="any" value="${z(o.pose.pa)}" data-pose="pa" data-poseof="${o.k}"><i>€</i></span></label>
      <label class="f">Dans l'offre<select data-pose="dans" data-poseof="${o.k}"><option value="">Facturée à part</option><option value="1" ${o.pose.dans ? 'selected' : ''}>Comprise dans le ${o.mode === 'loc' ? 'loyer' : 'prix'}</option></select></label></div>
      <p class="sub" data-posei="${o.k}">${poseInfo(o)}</p></div>`).join('')}</section>`; };
const vueOffre = (s, T) => { const b = CAT.location[s.fin.bailleur], maj = b ? b.majoration || CAT.majoration : CAT.majoration, fin = T.mat > 0 || T.rach > 0, mt = maintPropHTML(s, T), avecL = T.offres.filter(o => o.L.length), finL = T.offres.filter(o => o.brut > 0);
  return `${s.retirees && s.retirees.length ? `<div class="alerte warn">${C.icon('alerte')}<span>${s.retirees.length > 1 ? `${s.retirees.length} produits ne sont plus` : 'Un produit n\'est plus'} au catalogue, retiré${pl(s.retirees.length)} de la proposition : ${esc(s.retirees.join(', '))}.</span></div>` : ''}
  <section class="card flush"><div class="bandh pad"><h2>Ta proposition</h2><button class="btn sm" id="catalogue">${C.icon('search')}Chercher un produit</button></div>
    ${C.METIERS.map(m => { const L = ranger(T.L.filter(x => x.m === m)), f = familleDe(m), a = T.comp.find(x => x.m === m), act = a ? a.act : 0; if (!f && !L.length) return '';
      return `<div class="grp-m${L.length ? '' : ' vide'}" data-grp="${esc(m)}"><div class="grp-h"><span class="met ${C.mc(m)}">${esc(m)}</span><span class="gst">${L.length ? sousTotal(T, m) : act ? `${eur(act)} par mois aujourd'hui, gardé tel quel` : 'rien de proposé'}</span>${f ? `<button class="btn sm${L.length ? ' ghost' : ''}" data-catouvre="${esc(f)}" aria-label="${L.length ? 'Ajouter' : 'Proposer'} : ${esc(m)}">${C.icon('ajout')}${L.length ? 'Ajouter' : 'Proposer'}</button>` : ''}</div>${lignesMetier(L)}</div>`; }).join('')}</section>
  ${fin || mt ? `<div class="grid${fin && mt ? ' g2' : ''}">` : ''}${fin ? `<section class="card"><div class="bandh"><h2>Financement du matériel</h2>${finL.length === 1 ? segMode(finL[0]) : '<span class="sub">un contrat par offre</span>'}</div>
      ${finL.some(o => o.mode === 'loc') && b ? `<label class="f">Bailleur<select data-fin="bailleur">${Object.entries(CAT.location).map(([k, v]) => `<option value="${esc(k)}" ${k === s.fin.bailleur ? 'selected' : ''}>${esc(v.nom)}</option>`).join('')}</select></label>
      <div class="f mt"><span>Durée</span><div class="chips">${(CAT.durees || []).map(d => `<button class="chip" data-duree="${d}" aria-pressed="${d === s.fin.duree}" ${b.durees[d] ? '' : `disabled data-tip="${esc(b.nom)} ne finance pas sur ${d} trimestres"`}>${d} trim.</button>`).join('')}</div></div>
      <label class="check mt"><input type="checkbox" data-fin="mandat" ${s.fin.mandat ? 'checked' : ''}> Mandat administratif ou virement (+${pctF((maj - 1) * 100)} %)</label>` : ''}
      ${T.rach && avecL.length > 1 ? `<label class="f mt">Rachat intégré à<select data-fin="rachat">${avecL.map(o => `<option value="${o.k}" ${o.rach ? 'selected' : ''}>${esc(o.nom)}</option>`).join('')}</select></label>` : ''}
      <div id="fininfo" class="mt">${finInfo(s, T)}</div></section>` : ''}${mt}${fin || mt ? '</div>' : ''}
  ${poseHTML(s, T)}
  <section class="card int" id="alertes"><div class="bandh"><h2>Points de vigilance</h2></div><div id="alertes-l" class="alertes">${alertesHTML(T)}</div></section>
  <div class="acts end"><button class="btn pri" data-simtab="fin">${T.actuel > 0 ? 'Voir le comparatif et ' : 'Voir '}${T.offres.length > 1 ? 'les offres' : "l'offre"} ${C.icon('fleche')}</button></div>`; };

// ---------- Étape 3 : comparatif (s'il y a une dépense actuelle) et offre ----------
const affaire = s => s.oppId && St() && St().pret && (St().ligne('opportunites', s.oppId) || {}).deleted_at == null && St().ligne('opportunites', s.oppId);
// Chiffres d'une offre, sur sa carte.
const chiffresOffre = (s, o) => [['Par mois', `${eur(o.mois)} HT`, `soit ${eur(o.mois * (1 + TVA))} TTC`],
  o.loc ? o.loc.ok ? ['Loyer', `${e2(o.loc.trim)} HT`, `par trimestre, sur ${s.fin.duree} trimestres`] : ['Loyer', '<span class="pill red">à revoir</span>', 'voir les points de vigilance'] : null,
  o.maint ? ['Maintenance', `${eur(o.maint)} HT`, o.k === 'copieur' ? 'par mois, contrat distinct' : 'par mois'] : null,
  o.rach ? [s.type === 'rachat2x' ? 'Rachat, 1re étape' : 'Rachat', `${eur(o.rach)} HT`, o.mode === 'loc' ? 'compris dans le loyer' : 'compris dans le prix'] : null,
  o.unique > 0 ? [o.mode === 'achat' ? 'À la commande' : "À l'installation", `${eur(o.unique)} HT`, o.poseU > 0 && o.unique - o.poseU > 0.004 ? `une fois, dont ${eur(o.poseU)} d'installation` : 'une fois'] : null].filter(Boolean);
const logoRegle = () => !!(C.pilotage && C.pilotage.logo && C.pilotage.logo());
// Modèle d'offre de l'équipe (photos, partenaires, références, fiches) : importé une fois par un administrateur.
const modeleAvis = () => C.estDemo() || OF().modele().importe ? '' : `<div class="alerte info mt">${C.icon('info')}<span>${C.isAdmin() ? "Le modèle d'offre de ton équipe n'est pas encore importé : l'offre sort avec des pages neutres, sans photos, partenaires ni références." : "Le modèle d'offre de ton équipe n'est pas encore importé : demande à ton administrateur de l'ajouter dans Administration."}</span>${C.isAdmin() ? `<button class="btn sm" id="ofmodele">${C.icon('import')}Importer le modèle</button>` : ''}</div>`;
const logoAvis = () => logoRegle() || C.estDemo() ? '' : C.isAdmin()
  ? `<div class="alerte info mt">${C.icon('info')}<span>Ton logo n'est pas encore réglé : il s'affichera en tête du comparatif et des autres documents remis au client.</span><button class="btn sm" id="oflogo">${C.icon('import')}Ajouter le logo</button><input type="file" id="oflogofile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></div>`
  : `<div class="alerte info mt">${C.icon('info')}<span>Le logo de ta société n'est pas encore réglé : demande à ton administrateur de l'ajouter dans Administration.</span></div>`;
const carteOffre = (s, o) => `<article class="of-carte" data-ofcarte="${o.k}"><b>${esc(o.nom)}</b><dl>${chiffresOffre(s, o).map(([k, v, sub]) => `<div><dt>${k}</dt><dd>${v}</dd><dt>${sub}</dt></div>`).join('')}</dl>
  <div class="acts"><button class="btn pri" data-offre="${o.k}">${C.icon('doc')}Voir et créer le PDF</button><button class="btn" data-ofmail="${o.k}">${C.icon('mail')}Envoyer par email</button></div></article>`;
const vueFin = (s, T) => { const cmp = T.actuel > 0 && T.L.length > 0;
  return `${cmp ? `<section class="card"><div class="bandh"><h2>Par métier, chaque mois</h2><button class="btn sm ghost twinb" data-twin="fig-db" aria-pressed="false">${C.icon('filtre')}Tableau</button></div>
    <div class="legend"><span><i class="dot-a"></i>Aujourd'hui</span><span><i class="dot-b"></i>Proposition</span></div>
    <div class="fig" id="fig-db" style="height:${T.comp.length * 52 + 40}px"><svg role="img" aria-label="Dépense mensuelle par métier, aujourd'hui et avec la proposition"></svg></div>
    <div class="scroll twin" id="t-fig-db" hidden><table><thead><tr><th>Métier</th><th class="num">Aujourd'hui</th><th class="num">Proposition</th><th class="num">Écart</th></tr></thead><tbody>${T.comp.map(x => `<tr><td>${esc(x.m)}</td><td class="num">${e2(x.act)}</td><td class="num">${e2(x.prop)}</td><td class="num">${e2(x.prop - x.act)}</td></tr>`).join('')}</tbody></table></div></section>
  <section class="card"><div class="bandh"><h2>${T.eco > 0 ? (T.retour ? `Rentabilisé au ${T.retour}${T.retour === 1 ? 'er' : 'e'} mois, puis ${eur(T.eco)} gagnés chaque mois` : `${eur(T.eco)} gagnés dès le premier mois`) : 'Pas d\'économie avec cette proposition'}</h2></div>
    <div class="fig h240" id="fig-cumul"><svg role="img" aria-label="Économie cumulée pour le client sur la durée du contrat"></svg></div></section>` : ''}
  <section class="card" id="simoffre"><div class="bandh"><h2>${T.offres.length > 1 ? 'Tes offres' : 'Ton offre'}</h2><span class="sub">${esc(TYPES_OFFRE[s.type].nom)}${T.offres.length > 1 ? ', un document par métier' : ''}</span></div>
    ${T.L.length ? `<div class="of-cartes">${T.offres.map(o => carteOffre(s, o)).join('')}</div>` : '<p class="empty">Ajoute des produits dans « Ta proposition » pour générer l\'offre.</p>'}
    ${modeleAvis() || logoAvis()}
    <div class="acts">${cmp ? `<button class="btn" id="simcompar">${C.icon('doc')}Comparatif pour le client</button>` : ''}<button class="btn" id="creeraff" ${s.lignes.length ? '' : 'disabled'}>${C.icon('pipeline')}${affaire(s) ? 'Mettre à jour l\'affaire' : 'Créer l\'affaire'}</button></div></section>`; };

const drawDB = (W, H) => { const T = totaux(), l = W < 520 ? 96 : 124, r = 84, t = 8, mx = Math.max(...T.comp.flatMap(x => [x.act, x.prop]), 1) * 1.08, X = v => l + v / mx * (W - l - r), st = [50, 100, 200, 250, 500].find(s => mx / s <= 5) || 1000;
  let o = ''; for (let v = 0; v <= mx; v += st) o += `<line x1="${X(v)}" x2="${X(v)}" y1="${t}" y2="${H - 22}" class="${v ? 'grid' : 'axis'}"/><text x="${X(v)}" y="${H - 6}" text-anchor="middle">${nf(v)} €</text>`;
  T.comp.forEach((x, i) => { const y = t + 26 + i * 52, a = X(x.act), b = X(x.prop), d = x.prop - x.act;
    o += `<text x="0" y="${y + 4}" class="lab">${esc(x.m)}</text><line x1="${a}" x2="${b}" y1="${y}" y2="${y}" class="dbl"/><circle cx="${a}" cy="${y}" r="7" class="dba" tabindex="0" data-tip="${esc(x.m)}, aujourd'hui\n${e2(x.act)} par mois"/><circle cx="${b}" cy="${y}" r="7" class="dbb" tabindex="0" data-tip="${esc(x.m)}, proposition\n${e2(x.prop)} par mois"/>`
      + `<text x="${W - r + 12}" y="${y + 4}" class="val">${!x.change ? 'inchangé' : (d <= 0 ? '−' : '+') + eur(Math.abs(d))}</text>`; });
  return o; };
const drawCumul = (W, H) => { const T = totaux(), N = T.duree, l = 56, r = 16, t = 14, b = 26, f = m => T.eco * m - T.unique;
  const vals = [f(0), f(N)], mn = Math.min(0, ...vals), mx = Math.max(0, ...vals), pad = (mx - mn) * 0.08 || 100, lo = mn - pad, hi = mx + pad, X = m => l + m / N * (W - l - r), Y = v => t + (H - t - b) * (1 - (v - lo) / (hi - lo));
  const st = [100, 200, 500, 1000, 2000, 5000, 10000].find(s => (hi - lo) / s <= 5) || 20000;
  let o = ''; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) o += `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0 ? 'axis' : 'grid'}"/><text x="${l - 8}" y="${Y(v) + 4}" text-anchor="end">${C.keur(v).replace(' €', '')}</text>`;
  for (let m = 0; m <= N; m += 12) o += `<text x="${X(m)}" y="${H - 6}" text-anchor="middle">${m ? m + ' mois' : 'signature'}</text>`;
  o += `<path d="M${X(0)} ${Y(f(0))}L${X(N)} ${Y(f(N))}" class="cline"/>`;
  if (T.retour) o += `<circle cx="${X(T.retour)}" cy="${Y(f(T.retour))}" r="6" class="cpt" tabindex="0" data-tip="Rentabilisé au mois ${T.retour}"/>`;
  o += `<circle cx="${X(N)}" cy="${Y(f(N))}" r="5" class="cpt"/><text x="${X(N) - 8}" y="${Y(f(N)) - 12}" text-anchor="end" class="val">${eur(f(N))} sur ${N} mois</text>`;
  for (let m = 0; m <= N; m++) o += `<rect x="${X(m) - (W - l - r) / N / 2}" y="${t}" width="${(W - l - r) / N}" height="${H - t - b}" fill="transparent" data-tip="${m ? 'Mois ' + m : 'À la signature'}\n${f(m) >= 0 ? '+' : '−'}${eur(Math.abs(f(m)))} cumulés"/>`;
  return o; };

// En-tête : enregistrement, prix d'exemple (avec les vraies données, tant qu'aucun tarif n'est importé).
const pastilles = s => { const ex = !C.estDemo() && CAT.source === 'exemple';
  return `<span id="simsave">${saveHTML(s)}</span>${ex ? ` <span class="pill amb" tabindex="0" data-tip="${C.isAdmin() ? "Aucun tarif importé : le simulateur chiffre avec le catalogue d'exemple" : "Aucun tarif importé : demande à ton administrateur d'importer les tarifs de l'équipe"}">prix d'exemple</span>` : ''}${ex && C.isAdmin() ? ` <button class="btn sm" id="simtarifs">${C.icon('upload')}Importer les tarifs</button>` : ''}`; };
// ---------- Choix du client : recherche, simulations en cours, contrats qui arrivent à échéance ----------
const simsParCompte = () => { const m = new Map(), st = St(); if (!st || !st.pret) return m;
  st.lignes('simulations').forEach(r => { if (r.deleted_at) return; const k = String(r.compte_id), o = m.get(k); if (!o || String(r.updated_at || '') > String(o.updated_at || '')) m.set(k, r); });
  return m; };
// Contrat d'un concurrent qui se termine dans l'année (ou depuis moins d'un mois) : le bon moment pour simuler.
const echeance = c => (c.contrats || []).filter(k => k.prestataire !== 'Nous' && k.fin && k.fin.j != null && k.fin.j >= -30 && k.fin.j <= 365).sort((a, b) => a.fin.j - b.fin.j)[0] || null;
const dansMois = j => j <= 0 ? 'terminé' : j < 45 ? `dans ${j} j` : `dans ${Math.round(j / 30.44)} mois`;
const quiTxt = c => [c.ville, c.type, c.statut].filter(Boolean).join(' · ');
const icoCompte = c => C.icon(C.public(c) ? 'mairie' : 'entreprise');
const choixLigne = (c, sims, cur, i) => { const r = sims.get(c.id), t = r && r.totaux, e = !r && echeance(c);
  const badge = t && t.propose_mois ? (t.economie_mois > 0 ? `<span class="pill ok">−${eur(t.economie_mois)} par mois</span>` : '<span class="pill">simulation</span>') : r ? '<span class="pill">à compléter</span>'
    : e ? `<span class="pill amb">${esc(e.type)} ${dansMois(e.fin.j)}</span>` : '';
  return `<div class="pal-i" role="option" id="sc_${i}" data-sc="${esc(c.id)}" aria-selected="${c.id === cur}"><span class="sc-ic">${icoCompte(c)}</span><div class="t"><b>${esc(c.nom)}</b><small>${esc(quiTxt(c))}</small></div>${badge}${c.id === cur ? `<span class="sc-cur" aria-label="client affiché">${C.icon('check')}</span>` : ''}</div>`; };
const choixListe = q => { const sims = simsParCompte(), tous = C.mesComptes(), cur = S.simCompte, m = O.norm(q); let i = 0;
  const groupe = (titre, l) => l.length ? `<div class="pal-g">${esc(titre)}</div>${l.map(c => choixLigne(c, sims, cur, i++)).join('')}` : '';
  if (m) { const mots = m.split(' ');
    const score = c => { const k = O.norm([c.nom, c.ville, c.cp, ...(c.contacts || []).map(x => x.nom)].join(' ')); if (!mots.every(w => k.includes(w))) return -1; const n = O.norm(c.nom);
      return (n.startsWith(m) ? 4 : 0) + (n.split(' ').some(w => w.startsWith(mots[0])) ? 2 : 0) + (O.norm(c.ville).startsWith(mots[0]) ? 1 : 0) + (sims.has(c.id) ? 1 : 0); };
    const r = tous.map(c => [c, score(c)]).filter(x => x[1] >= 0).sort((a, b) => b[1] - a[1] || a[0].nom.localeCompare(b[0].nom, 'fr')).map(x => x[0]);
    return r.length ? groupe(`${r.length} compte${r.length > 1 ? 's' : ''}`, r.slice(0, 40)) + (r.length > 40 ? '<p class="sub sc-plus">Précise ta recherche pour voir les autres.</p>' : '') : `<p class="empty">Aucun compte pour « ${esc(q)} ».</p>`; }
  const date = c => String(sims.get(c.id).updated_at || '');
  const avec = tous.filter(c => sims.has(c.id)).sort((a, b) => date(b).localeCompare(date(a))), ech = tous.filter(c => !sims.has(c.id) && echeance(c)).sort((a, b) => echeance(a).fin.j - echeance(b).fin.j);
  const vus = new Set([...avec, ...ech].map(c => c.id)), autres = tous.filter(c => !vus.has(c.id));
  return (groupe('Simulations en cours', avec.slice(0, 12)) + groupe('Contrats qui arrivent à échéance', ech.slice(0, 12)) + groupe(avec.length || ech.length ? 'Autres comptes' : 'Mes comptes', autres.slice(0, 15))
    + (autres.length > 15 ? `<p class="sub sc-plus">Et ${autres.length - 15} autres : tape un nom, une ville ou un code postal.</p>` : '')) || '<p class="empty">Aucun compte dans ton portefeuille.</p>'; };
const choixHTML = () => `<div class="pal sc"><label class="pal-q">${C.icon('search')}<input type="search" id="sc_q" placeholder="Nom, ville, code postal, contact…" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="sc_l" aria-label="Chercher le client"></label>
  <div class="pal-l" id="sc_l" role="listbox" aria-label="Comptes">${choixListe('')}</div></div>`;
let scSel = 0;
const scItems = () => [...document.querySelectorAll('#sc_l [data-sc]')];
const scSurligner = () => { const l = scItems(), q = C.$('#sc_q'), actif = !!q && document.activeElement === q, on = actif && l[scSel]; l.forEach((x, k) => x.classList.toggle('on', actif && k === scSel));
  if (q) { if (on) q.setAttribute('aria-activedescendant', on.id); else q.removeAttribute('aria-activedescendant'); } if (on) on.scrollIntoView({ block: 'nearest' }); };
document.addEventListener('focusin', e => { if (e.target.id === 'sc_q') scSurligner(); });
document.addEventListener('focusout', e => { if (e.target.id === 'sc_q') setTimeout(scSurligner); });
const choisirClient = () => { C.modal(choixHTML(), true); if (!C.tel()) C.$('#sheet').classList.add('palette'); scSel = 0; scSurligner(); const q = C.$('#sc_q'); if (q && !C.tel()) q.focus(); };
const prendreClient = id => { if (!C.compte(id)) return; S.simCompte = id; C.close(); C.render(); window.scrollTo(0, 0); const b = C.$('#simqui'); if (b) b.focus({ preventScroll: true }); };
document.addEventListener('input', e => { if (e.target.id !== 'sc_q') return; const z = C.$('#sc_l'); if (!z) return; z.innerHTML = choixListe(e.target.value); z.scrollTop = 0; scSel = 0; scSurligner(); });
document.addEventListener('keydown', e => { if (e.target.id !== 'sc_q') return; const l = scItems();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (l.length) { scSel = (scSel + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length; scSurligner(); } }
  if (e.key === 'Enter') { e.preventDefault(); if (l[scSel]) prendreClient(l[scSel].dataset.sc); } });
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-sc],#simqui,[data-simfiche]'); if (!t) return;
  if (t.dataset.sc) prendreClient(t.dataset.sc);
  else if (t.id === 'simqui') choisirClient();
  else { S.compte = t.dataset.simfiche; C.go('compte'); } });

// ---------- Écran ----------
const etiquette = (s, T, k) => k === 'actuel' ? TYPES_OFFRE[s.type].e1 : k === 'offre' ? 'Ta proposition' : T.actuel > 0 ? 'Comparatif et offre' : 'Offre';
const valeurOnglet = (s, T, k) => k === 'actuel' ? (s.type === 'rachat' ? `${eur(T.rach)} à racheter` : s.type === 'rachat2x' ? `${eur(T.rach)} pris en charge` : `${eur(T.actuel)} par mois`)
  : k === 'offre' ? `${eur(T.actuel > 0 ? T.propose : T.offre)} par mois` : '';
const etapesTxt = k => [...(TYPES_OFFRE[k].e1 ? [TYPES_OFFRE[k].e1] : []), 'Proposition', k === 'creation' ? 'Offre' : 'Comparatif et offre'].join(' → ');
const typesHTML = s => `<div class="simtypes">${Object.entries(TYPES_OFFRE).map(([k, t]) => `<button class="stype" data-type="${k}" aria-pressed="${s.type === k}"><span class="st-ic">${C.icon(t.ico)}</span><span class="st-t"><b>${t.nom}</b><small>${t.d}</small><em>${etapesTxt(k)}</em></span></button>`).join('')}</div>`;
const choisirType = k => { const s = sim(); if (!TYPES_OFFRE[k]) return; s.type = k; s.tab = etapes(s)[0]; modifie(s); C.close(); C.render(); window.scrollTo(0, 0);
  const b = C.$('#simtype'); if (b) b.focus({ preventScroll: true }); C.toast(`Type d'offre : ${TYPES_OFFRE[k].nom}`); };
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-type],[data-settype],#simtype'); if (!t || !C.$('#view #simh1')) return;
  if (t.id === 'simtype') C.modal(`<h2>Type d'offre</h2><p class="sub">Les étapes s'adaptent au type choisi ; ce qui est déjà saisi est gardé.</p>${typesHTML(sim())}<div class="acts end"><button class="btn" data-close>Annuler</button></div>`, true);
  else choisirType(t.dataset.type || t.dataset.settype); });
C.screens.simulateur = { render() {
  const id = simId();
  // Aucun client choisi (nouveau portefeuille, première visite) : l'écran demande pour qui simuler.
  if (!id) return `<div class="head"><div><h1 id="simh1">Simulateur</h1><p class="sub">Pour quel client ? Tu choisiras ensuite le type d'offre : nouvel équipement, remplacement, rachat de contrat ou rachat en 2x.</p></div></div><section class="card flush sc-page">${choixHTML()}</section>`;
  const s = sim(), T = totaux(s), c = C.compte(id), ty = TYPES_OFFRE[s.type];
  const tete = `<div class="head simhead"><div class="simhd"><h1 id="simh1">${esc(titre(s, T))}</h1><div class="simhp"><button class="simqui" id="simqui" aria-haspopup="dialog" aria-label="Changer de client, actuellement ${esc(c.nom)}"><span class="sq-ic">${icoCompte(c)}</span><span class="t"><b>${esc(c.nom)}</b><small>${esc(quiTxt(c))}</small></span><span class="sq-ch">Changer</span></button>
    ${ty ? `<button class="simqui simtype" id="simtype" aria-haspopup="dialog" aria-label="Changer le type d'offre, actuellement ${esc(ty.nom)}"><span class="sq-ic">${C.icon(ty.ico)}</span><span class="t"><small>Type d'offre</small><b>${esc(ty.nom)}</b></span><span class="sq-ch">Changer</span></button>` : ''}
    <button class="btn sm ghost" data-simfiche="${esc(id)}">${C.icon('fiche')}Fiche du compte</button> ${pastilles(s)}</div></div>
    ${ty ? `<div class="acts">${aDuContenu(s) ? `<button class="btn sm ghost ico int" id="simsuppr" aria-label="Supprimer la simulation" data-tip="Supprimer la simulation">${C.icon('trash')}</button>` : ''}<button class="btn sm${S.simCli ? ' pri' : ''}" id="simcli" aria-pressed="${!!S.simCli}" data-tip="${S.simCli ? 'Réafficher tes prix d\'achat, marges et points de vigilance' : 'Masquer tes prix d\'achat, marges et points de vigilance pour montrer l\'écran au client'}">${C.icon('eye')}${S.simCli ? 'Vue client' : 'Montrer au client'}</button></div>` : ''}</div>`;
  // Simulation vide : on commence par le type d'offre, qui décide des étapes.
  if (!ty) return `${tete}<section class="card simtypes-c"><div class="bandh"><h2>Quel type d'offre ?</h2><span class="sub">les étapes s'adaptent, tu pourras changer ensuite</span></div>${typesHTML(s)}</section>`;
  const E = etapes(s);
  return `${tete}
  <div class="simtabs n${E.length}" role="tablist" aria-label="Étapes de la simulation">${E.map((k, i) => { const v = valeurOnglet(s, T, k); return `<button role="tab" aria-selected="${s.tab === k}" data-simtab="${k}"><span class="n">${i + 1}</span><span class="tl">${etiquette(s, T, k)}</span>${v ? `<b data-v="${k}">${v}</b>` : ''}</button>`; }).join('')}</div>
  <div class="simg${S.simCli ? ' cli' : ''}"><div class="grid simmain" role="tabpanel">${{ actuel: vueActuel, offre: vueOffre, fin: vueFin }[s.tab](s, T)}</div><aside class="card bilan" id="bilan" aria-live="polite">${bilanHTML(s, T)}</aside></div>
  <div class="simbar${S.simCli ? ' cli' : ''}" id="simbar">${barreHTML(s, T)}</div>`;
}, after() {
  if (!simId()) { scSel = 0; scSurligner(); return; }
  if (sim().tab === 'fin' && C.$('#fig-db')) { C.fig('fig-db', drawDB); C.fig('fig-cumul', drawCumul); }
  if (window.Config) Cfg().remplirImages(C.$('#view'));
  setTimeout(revueSuivante, 120);
  // Après un nouveau rendu (données synchronisées), le focus clavier revient où il était.
  if (focusMemo && (!document.activeElement || document.activeElement === document.body)) { const f = C.$(focusMemo); if (f) f.focus({ preventScroll: true }); }
} };
let focusMemo = null;
document.addEventListener('focusin', e => { const el = e.target; if (!el.closest || !el.closest('#view') || !C.$('#view #bilan')) return;
  const ln = el.closest('.ln'), pre = ln ? `.ln[data-uid="${ln.dataset.uid}"] ` : '';
  if (el.id) { focusMemo = '#' + CSS.escape(el.id); return; }
  const a = el.getAttributeNames().find(n => n.startsWith('data-') && n !== 'data-tip');
  focusMemo = a ? `${pre}[${a}="${CSS.escape(el.getAttribute(a))}"]` : null; });

// Mise à jour sans redessiner les champs (garde le curseur dans la saisie).
const maj = () => { const s = sim(), T = totaux(s), set = (q, h) => { const el = C.$(q); if (el) el.innerHTML = h; };
  set('#view #bilan', bilanHTML(s, T)); set('#simbar', barreHTML(s, T)); const h = C.$('#simh1'); if (h) h.textContent = titre(s, T);
  document.querySelectorAll('[data-v]').forEach(b => { b.textContent = valeurOnglet(s, T, b.dataset.v); });
  T.L.forEach(x => { const el = C.$(`.ln[data-uid="${x.l.uid}"]`); if (!el) return; el.querySelector('[data-pv]').textContent = e2(x.total); el.querySelector('[data-pvu]').textContent = sousPV(x); });
  document.querySelectorAll('[data-grp]').forEach(g => { if (T.L.some(x => x.m === g.dataset.grp)) g.querySelector('.gst').textContent = sousTotal(T, g.dataset.grp); });
  set('#fininfo', finInfo(s, T)); set('#copinfo', copInfo(s, T)); set('#alertes-l', alertesHTML(T)); T.offres.forEach(o => set(`[data-posei="${o.k}"]`, poseInfo(o)));
  const at = C.$('#actot'); if (at) at.textContent = eur(T.actuel) + ' HT par mois';
  const rd = C.$('#rachdet'); if (rd) { const ouvert = !!rd.querySelector('details[open]'); rd.innerHTML = rachatDetail(s); if (ouvert) { const d = rd.querySelector('details'); if (d) d.open = true; } }
  if (s.tab === 'fin' && C.$('#fig-db')) { C.fig('fig-db', drawDB); C.fig('fig-cumul', drawCumul); } };
// Lignes calculées des contrats : la liste est redessinée (le curseur est dans une carte de contrat).
const majContrat = s => { syncContrat(s); const el = C.$('#aclignes'); if (el) el.innerHTML = actuelHTML(s); const r = C.$('#simkres'); if (r) r.textContent = resumeContrat(s);
  const m = C.$('#simmres'); if (m) m.textContent = resumeMaint(s); const b = C.$('#simkbasc'); if (b) b.innerHTML = basculeHTML(s); maj(); };
const redessiner = focusSel => { if (!C.$('#view #bilan')) return; const y = window.scrollY; C.render(); window.scrollTo(0, y); if (focusSel) { const f = C.$(focusSel); if (f) f.focus(); } };

// ---------- Sélecteur de produits (fenêtre) ----------
// Le même pour toutes les familles : la recherche et les familles en haut, les rayons à gauche (en bande sur téléphone),
// les produits à droite en fiches, le bilan des ajouts en bas. Un rayon de plus de 60 produits montre une section à la
// fois (liste déroulante) ; une section longue, ses 40 premiers (« Afficher les N autres »). Une recherche porte sur tout
// le catalogue et range ses résultats par rayon (120 au plus).
const CAT_MAX = 40, CAT_RAYON = 60, CAT_MAX_Q = 120;
// Nom très long (fiche technique collée dans le nom) : coupé au mot, la suite passe en description.
const nomCourt = p => { const n = String(p.nom || ''), d = String(p.d || ''); if (n.length <= 90) return [n, d];
  const par = n.indexOf(' (', 20), i = par > 0 && par <= 64 ? par : n.lastIndexOf(' ', 64), k = i > 20 ? i : 64; return [n.slice(0, k).replace(/[\s,(/-]+$/, ''), [n.slice(k).trim(), d].filter(Boolean).join(', ')]; };
// Prix de vente conseillé (marge de départ d'une nouvelle ligne, ou prix du tarif) ; le prix d'achat reste interne.
const catPrix = p => { const pal = p.paliersPa || p.paliers, x = CAT.calc({ ref: p.id, q: pal ? pal[pal.length - 1][0] : 1, ...margeDepart(p), opts: [] });
  return `<b>${pal && pal.length > 1 ? '<small>dès</small> ' : ''}${e2(x.pvU)}</b><small>${p.per !== 'u' ? perTxt(p) : 'HT'}</small>${x.paU != null ? `<small>achat ${e2(x.paU)}</small>` : ''}`; };
const catQte = p => sim().lignes.reduce((t, l) => t + (l.ref === p.id ? l.q : 0), 0);
const catFiche = p => { const n = catQte(p), no = (p.opts || []).filter(o => CAT.options[o]).length, [nom, d] = nomCourt(p), r = CAT.placeDe(p), ph = photo(p, []), ic = (CAT.rayons(p.f).find(x => x.nom === r.rayon) || {}).icone || 'portefeuille', id = esc(p.id);
  const ph0 = !ph && C.estDemo() && (p.opts || []).length && Cfg().dessin(p, []);
  return `<article class="cat-o${n ? ' on' : ''}" data-catp="${id}"><span class="cat-v" aria-hidden="true">${ph ? `<img data-cfgimg="${esc(ph.chemin)}" alt="" hidden>` : ''}${ph0 || `<span class="cat-ic">${C.icon(ic)}</span>`}</span>
    <div class="cat-t"><b title="${esc(p.nom)}">${esc(nom)}</b>${d ? `<small title="${esc(d)}">${esc(d)}</small>` : ''}${no ? `<small class="cat-no">${C.icon('filtre')}${no} option${pl(no)} au choix</small>` : ''}</div>
    <div class="cat-p int">${catPrix(p)}</div>
    <div class="cat-a">${n && !no ? `<span class="cat-q" role="group" aria-label="Quantité de ${esc(nom)}"><button class="btn sm ico" data-catmoins="${id}" aria-label="Un de moins">${C.icon('moins')}</button><b>${n}</b><button class="btn sm ico" data-catadd="${id}" aria-label="Un de plus">${C.icon('ajout')}</button></span>`
    : `${n ? `<small class="cat-n">${C.icon('check')}${n} dans l'offre</small>` : ''}<button class="btn sm${n ? '' : ' pri'}" data-catadd="${id}" aria-label="Ajouter ${esc(nom)}">${C.icon('ajout')}Ajouter</button>`}</div></article>`; };
const catFamille = () => (CAT.familles.some(f => f[0] === S.catF) ? S.catF : CAT.familles[0][0]);
const catRayon = () => { const R = CAT.rayons(catFamille()); return R.find(r => r.nom === S.catR) || R[0] || null; };
const catBloc = (titre, cle, l) => { const tout = l.length <= CAT_MAX + 5 || (S.catTout || {})[cle];
  return `${titre ? `<h3>${esc(titre)} <small>${l.length}</small></h3>` : ''}<div class="cat-g">${(tout ? l : l.slice(0, CAT_MAX)).map(catFiche).join('')}</div>${tout ? '' : `<button class="btn sm cat-plus" data-cattout="${esc(cle)}">${C.icon('ajout')}Afficher les ${l.length - CAT_MAX} autres</button>`}`; };
// Marques de sécurité souvent demandées : si le catalogue ne les a pas, la recherche mène au rayon où sont nos protections.
const MARQUES_SECU = /\b(sophos|ut ?guard|watch ?guard|fortinet|fortigate|stormshield|bitdefender|eset|kaspersky|norton|avast|antivirus|anti virus|firewall)\b/;
const catResultats = () => { const l = CAT.chercher(S.catQ), q = (S.catQ || '').trim(); if (!l.length) { const secu = MARQUES_SECU.test(O.norm(q)) && CAT.rayons('informatique').some(r => r.nom === 'Antivirus et sécurité');
    return `<div class="empty cat-vide"><p>Aucun produit pour « ${esc(q)} » dans le catalogue.</p>${secu ? `<button class="btn" data-catvers="informatique|Antivirus et sécurité">${C.icon('admin')}Voir le rayon Antivirus et sécurité</button>` : '<p class="sub">Essaie un seul mot, une marque ou une référence.</p>'}</div>`; }
  const vus = l.slice(0, CAT_MAX_Q), grp = new Map(), noms = new Map(CAT.familles.map(f => [f[0], f[1]]));
  vus.forEach(p => { const k = `${noms.get(p.f) || ''} · ${CAT.placeDe(p).rayon}`; if (!grp.has(k)) grp.set(k, []); grp.get(k).push(p); });
  return `<p class="sub">${l.length > CAT_MAX_Q ? `${l.length} produits trouvés : les ${CAT_MAX_Q} premiers sont affichés, précise ta recherche.` : `${l.length} produit${pl(l.length)} trouvé${pl(l.length)}`}</p>`
    + [...grp].map(([k, lp]) => catBloc(k, 'q|' + k, lp)).join(''); };
const catProduits = () => { if (O.norm(S.catQ || '')) return catResultats();
  const r = catRayon(); if (!r) return '<p class="empty">Aucun produit dans cette famille.</p>';
  const cle = s => `${catFamille()}|${r.nom}|${s.nom}`;
  if (r.n <= CAT_RAYON || r.sections.length < 2) return r.sections.map(s => catBloc(r.sections.length > 1 ? s.nom : r.nom, cle(s), s.produits)).join('');
  const s = r.sections.find(x => x.nom === S.catS) || r.sections[0];
  return `<label class="cat-sec"><span>Section</span><select id="catsec">${r.sections.map(x => `<option value="${esc(x.nom)}"${x === s ? ' selected' : ''}>${esc(x.nom)} (${x.produits.length})</option>`).join('')}</select></label>${catBloc(r.nom, cle(s), s.produits)}`; };
const catNav = () => { const cher = !!O.norm(S.catQ || ''), r = catRayon();
  return CAT.rayons(catFamille()).map(x => `<button class="cat-r" data-catr="${esc(x.nom)}" aria-pressed="${!cher && !!r && x.nom === r.nom}">${C.icon(x.icone)}<span>${esc(x.nom)}</span><small>${x.n}</small></button>`).join(''); };
const catFamilles = () => { const cher = !!O.norm(S.catQ || ''), f = catFamille(); return CAT.familles.map(([k, l]) => `<button class="chip" data-catf="${esc(k)}" aria-pressed="${!cher && f === k}">${esc(l)}</button>`).join(''); };
const catBilan = () => { const n = Object.values(S.catAj || {}).reduce((t, x) => t + x, 0), L = sim().lignes.length;
  return `<b>${n ? `${n} produit${pl(n)} ajouté${pl(n)}` : 'Aucun ajout pour le moment'}</b><small>${L ? `${L} ligne${pl(L)} dans l'offre` : 'L\'offre est vide'}</small>`; };
const catHTML = () => `<div class="cat${S.simCli ? ' cli' : ''}" id="cat"><header class="cat-h"><h2>Ajouter à l'offre</h2>${!C.estDemo() && CAT.source === 'exemple' ? '<p class="sub">Prix d\'exemple : les tarifs de l\'équipe n\'ont pas encore été importés.</p>' : ''}
    <span class="search-in">${C.icon('search')}<input type="search" id="catq" placeholder="Antivirus, pare-feu, forfait mobile, casque, une référence…" value="${esc(S.catQ || '')}" aria-label="Rechercher dans tout le catalogue" autocomplete="off"></span>
    <div class="chips" role="group" aria-label="Familles" id="catfam">${catFamilles()}</div></header>
  <div class="cat-c"><nav class="cat-nav" aria-label="Rayons" id="catnav">${catNav()}</nav><div class="cat-l" id="catlist" tabindex="-1">${catProduits()}</div></div>
  <footer class="cfg-pied cat-pied"><div class="cfg-prix" id="catbilan" aria-live="polite">${catBilan()}</div><div class="acts"><button class="btn pri" data-close>${C.icon('check')}Terminé</button></div></footer></div>`;
const catalogue = f => { S.catAj = {}; S.catTout = {}; if (f) { S.catF = f; S.catQ = ''; S.catR = S.catS = null; }
  C.modal(catHTML(), true); C.$('#sheet').classList.add('cfg-sheet', 'cat-sheet'); Cfg().remplirImages(C.$('#catlist')); catVoir(); };
// Redessin d'une partie de la fenêtre ; la liste garde son défilement, sauf quand on change de rayon ou de section.
const catMaj = ({ haut = false, nav = true } = {}) => { const el = C.$('#catlist'); if (!el) return; const y = el.scrollTop;
  el.innerHTML = catProduits(); el.scrollTop = haut ? 0 : y; C.$('#catbilan').innerHTML = catBilan(); Cfg().remplirImages(el);
  if (nav) { C.$('#catnav').innerHTML = catNav(); C.$('#catfam').innerHTML = catFamilles(); catVoir(); } };
// Sur téléphone, familles et rayons défilent : celui qui est choisi reste visible.
const catVoir = () => ['#catfam', '#catnav'].forEach(q => { const z = C.$(q), a = z && z.querySelector('[aria-pressed="true"]');
  if (a && z.scrollWidth > z.clientWidth) z.scrollLeft += a.getBoundingClientRect().left - z.getBoundingClientRect().left - 16; });
// Une fiche seule est redessinée après un ajout ou un retrait : la liste ne bouge pas sous le doigt.
const catMajFiche = (p, focus) => { document.querySelectorAll(`#catlist [data-catp="${CSS.escape(p.id)}"]`).forEach(el => { const b = document.createElement('div'); b.innerHTML = catFiche(p); const neuf = b.firstElementChild; el.replaceWith(neuf); Cfg().remplirImages(neuf); });
  C.$('#catbilan').innerHTML = catBilan(); const b = C.$(`#catlist [data-cat${focus}="${CSS.escape(p.id)}"]`) || C.$(`#catlist [data-catadd="${CSS.escape(p.id)}"]`); if (b) b.focus({ preventScroll: true }); };
// Ajout à l'offre : une ligne de plus pour un produit à configurer, une quantité de plus pour les autres.
const catAjouter = (s, p) => { const ex = s.lignes.find(x => x.ref === p.id && !(p.opts || []).length); if (ex) ex.q++; else s.lignes.push(ligne(p.id)); s.retirees = []; modifie(s); };
const catRetirer = (s, p) => { const ex = s.lignes.find(x => x.ref === p.id); if (!ex) return false; if (ex.q > 1) ex.q--; else s.lignes = s.lignes.filter(x => x !== ex); modifie(s); return true; };


// ---------- Offres remises au client (ni prix d'achat ni marge) ----------
// Une offre par document, dans la mise en page des modèles de l'équipe (window.Offre) : ici, seulement son contenu.
const societe = () => { try { return C.societe ? C.societe() : {}; } catch (e) { return {}; } };
const MACHINES = ['copieur', 'traceur', 'videoprojecteur', 'materiel_occasion'];
const estMachine = x => x.per === 'u' && OF().offreDe(x.m) === 'copieur' && (x.p.famille ? MACHINES.includes(x.p.famille) : !!(x.p.min || (x.p.opts || []).length));
const enService = x => x.per === 'u' && !estMachine(x) && /livraison|installation|parametrage|mise en service|portabilite|formation|raccordement|frais d.?acces/.test(O.norm(x.p.nom));
const montantHT = n => `${OF().euro(n)}HT`, prixPage = n => n.toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 4 }) + ' €';
// Une option est un équipement (il se voit sur la page de la machine) ou une prestation : pose, reprise de l'ancien matériel.
const nomOpt = id => String((CAT.options[id] || {}).nom || '').replace(/\s+/g, ' ').replace(/(\d)\s*\*\s*(\d)/g, '$1 x $2').replace(/\s*\(ricoh\)/gi, '').replace(/[\s/]+$/, '').trim();
const typeOpt = id => { const t = O.norm((CAT.options[id] || {}).nom); return /\breprise\b/.test(t) && !/hors reprise/.test(t) ? 'reprise' : /livraison|installation|portage|poste supplementaire|mise en service|parametrage|^pose\b/.test(t) ? 'pose' : 'equipement'; };
const optsDe = x => Cfg().ordonner(x.l.opts).filter(o => CAT.options[o] && typeOpt(o) === 'equipement').map(nomOpt);
const avecOpts = x => { const o = optsDe(x); return `${x.l.q}x ${x.p.nom}${o.length ? ` (${o.join(', ')})` : ''}`; }, avecQte = x => `${x.l.q > 1 ? x.l.q + 'x ' : ''}${x.p.nom}`;
const caracteristiques = p => (p.specs && p.specs.length ? p.specs : String(p.d || '').split(/,\s+/)).map(t => String(t).trim()).filter(Boolean).map(t => t.charAt(0).toUpperCase() + t.slice(1));
// Page d'une machine : sa fiche du modèle (sinon les caractéristiques du catalogue), la photo du constructeur dans la
// configuration vendue (elle passe avant celle de la fiche) et les équipements choisis. Le dessin : en démonstration seulement.
const machineOffre = x => { const f = OF().ficheDe(x.p.nom), car = caracteristiques(x.p), o = optsDe(x), ph = photo(x.p, x.l.opts);
  return { nom: x.p.nom, q: x.l.q, fiche: f, sections: f && f.sections.length ? f.sections : car.length ? [{ titre: 'CARACTERISTIQUES', lignes: car }] : [],
    config: o.length > 10 ? [...o.slice(0, 9), o.slice(9).join(', ')] : o, approche: !!ph && !ph.exacte, dessin: C.estDemo() ? Cfg().dessin(x.p, x.l.opts) : '',
    photo: ph ? `<img data-cfgimg="${esc(ph.chemin)}" data-remplace data-nom="${esc(x.p.nom)}" alt="${esc(x.p.nom)}" hidden>` : '' }; };
// Ce que la photo des machines d'une offre a d'incomplet : aucune photo, ou une photo qui n'est pas celle de la configuration.
const photosOffre = o => { const L = C.estDemo() ? [] : [...new Map(o.L.filter(estMachine).map(x => [`${x.p.id}|${x.l.opts.join()}`, x])).values()].map(x => ({ x, ph: photo(x.p, x.l.opts), fiche: !!(OF().ficheDe(x.p.nom) || {}).photo }));
  return { sans: [...new Set(L.filter(y => !y.ph && !y.fiche).map(y => y.x.p.nom))], fiche: [...new Set(L.filter(y => !y.ph && y.fiche && optsDe(y.x).length).map(y => y.x.p.nom))], proches: L.filter(y => y.ph && !y.ph.exacte).map(y => `${y.x.p.nom} ${y.ph.ecart}`) }; };
const photosAvis = o => { const { sans, fiche, proches } = photosOffre(o), adm = C.isAdmin() && CAT.source === 'base', av = (k, t, b) => `<div class="alerte ${k} mt">${C.icon(k === 'warn' ? 'alerte' : 'info')}<span>${t}</span>${b && adm ? `<button class="btn sm" id="ofphotos">${C.icon('upload')}Importer les photos</button>` : ''}</div>`;
  const aide = adm ? '' : ' Demande à ton administrateur de l\'ajouter au catalogue.';
  return [sans.length ? av('warn', `Pas de photo au catalogue pour ${esc(sans.join(', '))} : l'offre sort sans image de ${sans.length > 1 ? 'ces machines' : 'cette machine'}.${aide}`, true) : '',
    fiche.length ? av('info', `${esc(fiche.join(', '))} : la photo est celle de la fiche du modèle, pas celle de la configuration choisie.${aide}`, !sans.length) : '',
    proches.length ? av('info', `Photo la plus proche de la configuration : ${esc(proches.join(' ; '))}. L'offre porte la mention « Photo non contractuelle ».`) : ''].join(''); };
// Mise en service payée une fois, puis les autres prestations payées une fois.
// Installation saisie dans le simulateur : ajoutée à ce montant, ou dite comprise (dans le loyer, offerte, ou déjà dans les options).
const conditionsService = (o, titre) => { const L = o.L.filter(enService), du = L.filter(x => !x.p.fin).reduce((t, x) => t + x.total, 0) + o.L.reduce((t, x) => t + (x.fas ? x.fas.pv : 0), 0) + o.poseU;
  const compris = `compris${o.mode === 'loc' ? ' dans la location' : ''}`, opts = [...new Set(o.L.flatMap(x => x.l.opts))], rep = opts.filter(id => typeOpt(id) === 'reprise');
  const inclus = L.length || o.poseF > 0 || o.pose.pv === 0 || (o.pose.pv == null && o.pose.pa != null) || opts.some(id => typeOpt(id) === 'pose');
  return [du > 0 ? { t: titre, v: `${montantHT(du)}${o.mode === 'loc' ? ', en une seule fois' : ''}` } : inclus ? { t: titre, v: compris } : null,
    rep.length ? { t: `Reprise de votre ancien matériel${rep.some(id => /livraison/.test(O.norm(nomOpt(id)))) ? ' et retour à votre fournisseur' : ''}`, v: compris.replace('compris', 'comprise') } : null,
    ...o.L.filter(x => x.per === 'u' && !x.p.fin && !enService(x)).map(x => ({ t: avecQte(x), v: montantHT(x.total) }))].filter(Boolean); };
// Rachat : une phrase par étape, précédée du nom de la société ; « estimé » tant que le bailleur n'a pas écrit son solde.
const phrasesRachat = (s, o) => { const rc = o.rach ? rachatCalc(s) : null; if (!rc) return []; const d = rc.deux, m = rc.maint ? ', engagement de maintenance compris' : '';
  if (d && d.ok) return [`prend en charge vos loyers actuels jusqu’au ${fdate(d.D2)}, soit ${montantHT(d.total1)}${m}`, `solde votre contrat actuel le ${fdate(d.D2)}, ${d.bailleur2 != null ? 'soit' : 'pour un montant estimé à'} ${montantHT(d.total2)}`];
  return [`prend en charge le solde de votre contrat actuel, ${rc.bailleur != null ? 'soit' : 'estimé à'} ${montantHT(o.rach)}${m}`]; };
const loyerTxt = (o, per) => o.mode === 'achat' ? OF().euro(o.base) : o.loc && o.loc.ok ? OF().euro(o.loc[per]) : 'à confirmer';
const contenuOffre = {
  copieur: (s, o, T) => { const L = ranger(o.L), machines = L.filter(estMachine), cp = T.cp, loc = o.mode === 'loc', maintL = L.filter(x => x.p.maint);
    const imprime = !machines.length || machines.some(x => x.p.min || !/projecteur/.test(O.norm(`${x.p.famille || ''} ${x.p.nom}`)));
    const recs = L.flatMap(x => x.rec.map(r => ({ t: `${r.nom} (${x.p.nom})`, details: [], prix: `${OF().euro(r.pv)}/ ${PER_OPT[r.per]}` })));
    return { garde: imprime ? '' : 'MATERIEL DE PROJECTION', entretien: o.maint > 0, machines: machines.map(machineOffre), solution: [], titreSolution: '', budget: {
      materiel: [...(o.brut > 0 ? [{ t: loc ? `Location de matériel (${s.fin.duree} trimestres)` : 'Achat de matériel', details: o.fin.filter(x => !enService(x)).map(avecOpts), prix: loyerTxt(o, 'trim') }] : []),
        ...L.filter(x => x.per !== 'u' && !x.p.maint).map(x => ({ t: avecQte(x), details: x.p.d ? [x.p.d] : [], prix: `${OF().euro(x.total)}/ ${PER_OPT[x.per]}` })), ...recs],
      entretien: [...(cp.has ? [{ t: 'COUT COPIE N&B', prix: prixPage(s.cpc.nb), details: [] }, { t: 'COUT COPIES COULEURS', prix: prixPage(s.cpc.coul), details: [] }] : []),
        ...maintL.map(x => ({ t: `PACK SAV PREMIUM${x.l.q > 1 ? ` (${x.l.q} copieurs)` : ''}`, prix: `${OF().euro(x.total)}/ ${PER_OPT[x.per] || 'mois'}`, details: ['Envoi automatique des consommables', 'Relevé automatique des compteurs', 'Prise en main à distance'] }))],
      conditions: [...conditionsService(o, 'Livraison-installation-paramétrage'), ...(cp.has ? [{ t: 'Prix page supplémentaire', v: `${prixPage(s.cpc.nb)}HT en N&B et ${prixPage(s.cpc.coul)}HT en couleur` }] : [])] } }; },
  // Téléphonie et informatique : la solution (matériel, standard, licences), puis le budget au mois.
  mois: (s, o, k) => { const L = ranger(o.L), loc = o.mode === 'loc', tel = k === 'telephonie', groupes = new Map();
    const montre = x => !enService(x) && (!tel || (x.per === 'u' ? !!x.p.fin : /^(ipbx|licence_annuelle|centrex_utilisateur)$/.test(x.p.famille || '') || /centrex|3cx|cloud|licence|softphon/.test(O.norm(x.p.nom))));
    const image = x => { const v = OF().visuelDe(x.p.nom), ph = v ? null : photo(x.p, x.l.opts); return v ? `<img src="${v}" alt="">` : ph ? `<img data-cfgimg="${esc(ph.chemin)}" alt="" hidden>` : ''; };
    L.filter(x => x.per !== 'u').forEach(x => { const g = `${x.p.f}|${x.p.g}`; if (!groupes.has(g)) groupes.set(g, []); groupes.get(g).push({ t: avecQte(x), details: x.p.d ? [x.p.d] : [], prix: OF().euro(CAT.parMois(x.total, x.per)) }); });
    const recs = L.flatMap(x => x.rec.map(r => ({ t: `${r.nom} (${x.p.nom})`, details: [], prix: OF().euro(CAT.parMois(r.pv, r.per)) }))), abo = [...groupes.values(), ...(recs.length ? [recs] : [])];
    return { garde: tel && o.L.length && o.L.every(x => x.m === 'Internet') ? 'INTERNET ET MOBILES' : '', entretien: false, machines: [],
      titreSolution: tel ? 'MATERIEL FIXE ET RESEAU' : 'MATERIEL ET SERVICES INFORMATIQUES', solution: L.filter(montre).map(x => ({ q: x.l.q, t: x.p.nom, details: [...(x.p.d ? [x.p.d] : caracteristiques(x.p).slice(0, 3)), ...optsDe(x)], image: image(x) })),
      budget: { sections: [...(o.brut > 0 ? [{ titre: 'MATERIEL', prix: loc ? 'PRIX MENSUEL HT' : 'PRIX HT', blocs: [[{ t: loc ? 'Location de matériel' : 'Achat de matériel', details: loc ? [`Durée de ${s.fin.duree * 3} mois`] : [], prix: loyerTxt(o, 'mois') }]] }] : []),
        ...(abo.length ? [{ titre: tel ? 'ABONNEMENTS OPERATEUR' : 'SERVICES ET ABONNEMENTS', prix: 'PRIX MENSUEL HT', blocs: abo }] : [])],
        conditions: [...conditionsService(o, `Livraison, installation, paramétrage${o.L.some(x => /portabilite/.test(O.norm(x.p.nom))) ? ', portabilité' : ''}`), ...(tel && s.type !== 'creation' && o.L.some(x => x.m === 'Téléphonie') ? [{ t: 'Conservation de vos numéros actuels' }] : [])] } }; }
};
const papierOffre = (c, s, T, k) => { const o = T.offres.find(x => x.k === k) || T.offres[0]; if (!o) return '';
  const me = C.me(), d = new Date();
  return OF().html({ type: o.k, client: c.nom, commercial: { nom: me.nom, tel: me.tel, email: me.email }, date: d, validite: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 30),
    logo: C.logoHTML ? C.logoHTML() : '', exemple: !C.estDemo() && CAT.source === 'exemple', rachat: phrasesRachat(s, o), ...(o.k === 'copieur' ? contenuOffre.copieur(s, o, T) : contenuOffre.mois(s, o, o.k)) }); };
// Fenêtre d'une offre : l'offre affichée est la seule imprimée ; les autres s'ouvrent d'un appui.
const offre = k => { const s = sim(), T = totaux(s), c = C.compte(simId()), o = T.offres.find(x => x.k === k) || T.offres[0]; if (!o) return;
  S.simOf = o.k;
  C.modal(`<h2>${esc(o.nom)} : ${esc(court(c.nom))}</h2><p class="sub">À remettre au client : ni prix d'achat ni marge</p>
    ${T.offres.length > 1 ? `<div class="chips of-choix" role="group" aria-label="Offre affichée">${T.offres.map(x => `<button class="chip" data-offre="${x.k}" aria-pressed="${x.k === o.k}">${esc(x.nom)}</button>`).join('')}</div>` : ''}${modeleAvis() || logoAvis()}${photosAvis(o)}<div id="ofrate" aria-live="polite"></div>${papierOffre(c, s, T, o.k)}
    <div class="acts">${C.boutonsPapier([o.nom, court(c.nom), new Date()])}<button class="btn" data-ofmail="${o.k}">${C.icon('mail')}Envoyer par email</button><button class="btn" data-close>Fermer</button></div>`, true);
  const z = C.$('#sheet .paper.ofd');
  Cfg().remplirImages(z).then(() => { const r = C.$('#ofrate'); if (!r || C.$('#sheet .paper.ofd') !== z) return; const n = [...new Set([...z.querySelectorAll('img[data-nom][hidden]')].map(i => i.dataset.nom))];
    if (n.length) r.innerHTML = `<div class="alerte warn mt">${C.icon('alerte')}<span>Photo non chargée pour ${esc(n.join(', '))} : vérifie ta connexion, puis rouvre l'offre avant de l'imprimer.</span></div>`; }); };
// E-mail : résumé court dans la messagerie de l'ordinateur ; le PDF se joint à la main.
const courriel = cle => { const s = sim(), T = totaux(s), c = C.compte(simId()), o = T.offres.find(x => x.k === cle) || T.offres[0], k = (c.contacts || []).find(x => x.email); if (!o) return;
  const L = ['Bonjour,', '', `Suite à notre échange, voici le résumé de notre ${o.nom.toLowerCase()} pour ${c.nom} :`];
  if (o.loc && o.loc.ok) L.push(`- location du matériel : ${e2(o.loc.trim)} HT par trimestre sur ${s.fin.duree} trimestres${o.rach ? ', rachat de votre contrat en cours compris' : ''}`);
  else if (o.brut > 0 && o.mode === 'achat') L.push(`- achat du matériel : ${e2(o.base)} HT`);
  const abo = o.mois - o.maint - (o.loc && o.loc.ok ? o.loc.mois : 0); if (abo > 0.004) L.push(`- abonnements et services : ${e2(abo)} HT par mois`);
  if (o.maint) L.push(o.k === 'copieur' ? `- maintenance (contrat distinct) : ${e2(o.maint)} HT par mois` : `- maintenance : ${e2(o.maint)} HT par mois`);
  const pose = o.unique - (o.mode === 'achat' ? o.base : 0); if (pose > 0.004) L.push(`- mise en service : ${e2(pose)} HT`);
  const corps = [...L, '', 'Vous trouverez notre proposition détaillée en pièce jointe.', '', 'Bien cordialement,', C.me().nom].join('\n');
  const url = `mailto:${k ? encodeURIComponent(k.email) : ''}?subject=${encodeURIComponent(`${o.nom} : ${c.nom}`)}&body=${encodeURIComponent(corps)}`;
  window.Natif.ouvrirLien(url).then(() => C.toast(`Joins le PDF de l'offre (${window.Natif.pdfDirect ? 'Enregistrer en PDF' : 'Imprimer ou PDF'}) avant d'envoyer`)).catch(e => C.toast(e.message)); };

// ---------- Comparatif remis au client (à part des offres) : avant et après, rachat, montants HT et TTC ----------
const ecart = v => `${v > 0.004 ? '+' : ''}${e2(v)}`;
const tab = (tete, lignes, pied) => `<table class="rtab"><thead><tr>${tete.map((h, i) => `<th${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${lignes.map(r => `<tr>${r.map((v, i) => `<td${i ? ' class="num"' : ''}>${v}</td>`).join('')}</tr>`).join('')}${pied ? `<tr class="rtot">${pied.map((v, i) => `<td${i ? ' class="num"' : ''}>${v}</td>`).join('')}</tr>` : ''}</tbody></table>`;
// Paragraphe du rachat : en une fois (solde à la date du rachat) ou en deux fois (loyers pris en charge, puis solde).
const texteRachat = (s, T, rc, soc, loc) => { const k = s.contrat, d = rc.deux, b = k.bailleur ? ` (${esc(k.bailleur)})` : '';
  const qui = soc.nom ? `${esc(soc.nom)} prend en charge` : 'Nous prenons en charge', maint = rc.maint ? ', engagement de maintenance restant compris' : '';
  if (d && d.ok) { const l2 = CAT.loyer(s.fin, d.total2), n1 = d.cov.length;
    return `<p>Le rachat de votre contrat de location actuel${b} se fait en deux étapes.</p><ol class="of-etapes">
      <li><b>Dès le ${esc(fdate(rc.D))}</b> : ${qui.replace(/^Nous/, 'nous')} vos loyers jusqu'au ${esc(fdate(d.D2))}, soit ${n1} échéance${pl(n1)} et <b>${e2(d.total1)} HT</b>${maint}, ${loc ? 'intégrés au financement de cette offre' : 'réglés à la commande'}. Votre contrat continue, sans pénalité.</li>
      <li><b>Le ${esc(fdate(d.D2))}</b> : arrêt du contrat par nos soins. ${qui} le solde restant, ${d.bailleur2 != null ? 'soit' : 'estimé à'} <b>${e2(d.total2)} HT</b>, financé par un second contrat${l2 && l2.ok ? ` d'environ ${e2(l2.trim)} HT par trimestre` : ''}.</li></ol>`; }
  return `<p>${qui} le solde de votre contrat de location actuel${b}, soit <b>${e2(T.rach)} HT</b>, ${rc.bailleur != null ? 'montant communiqué par votre bailleur' : `estimé au ${esc(fdate(rc.D))} sur ${restantTxt(rc, k.perLoyer)} de loyers`}${maint}, ${loc ? 'intégré au financement de la nouvelle location' : 'réglé à la commande'}.
    ${rc.maint ? 'Votre contrat de maintenance actuel, distinct, se résilie séparément.' : 'Votre contrat de maintenance actuel est distinct : il se résilie séparément, selon son préavis.'}</p>`; };
const papierComparatif = (c, s, T) => { const loc = modeRachat(s) === 'loc', me = C.me(), soc = societe(), k0 = (c.contacts || [])[0], rc = T.rach ? rachatCalc(s) : null, mois = T.loc && T.loc.ok ? s.fin.duree * 3 : 0;
  const cp = [soc.cp, soc.ville].filter(Boolean).join(' '), pied = [soc.nom, [soc.adresse, cp].filter(Boolean).join(', '), soc.telephone, soc.email, soc.site, soc.siret ? `SIRET ${soc.siret}` : ''].filter(Boolean), ttc = v => [e2(v), e2(v * TVA), e2(v * (1 + TVA))];
  return `<div class="paper rapport offre">
  <div class="of-h"><div class="of-logo">${C.logoHTML ? C.logoHTML() : ''}</div><div class="of-ref"><span>Le ${esc(C.fdate(new Date()))}</span></div></div>
  <div class="of-titre"><small>Comparatif</small><b>Vos dépenses, avant et après</b><span>Établi à partir de vos factures et contrats actuels</span></div>
  ${!C.estDemo() && CAT.source === 'exemple' ? '<p class="rpied"><b>Prix du catalogue d\'exemple : document de test, à ne pas remettre à un client.</b></p>' : ''}
  <div class="of-parties"><div><small>À l'attention de</small><b>${esc(c.nom)}</b>${k0 ? `<span>${esc(k0.nom)}${k0.fonction ? `, ${esc(k0.fonction)}` : ''}</span>` : ''}${c.adresse ? `<span>${esc(c.adresse)}</span>` : c.ville ? `<span>${esc(c.ville)}</span>` : ''}</div>
    <div><small>Présenté par</small><b>${esc(me.nom)}</b>${soc.nom ? `<span>${esc(soc.nom)}</span>` : ''}${me.tel ? `<span>${esc(me.tel)}</span>` : ''}${me.email ? `<span>${esc(me.email)}</span>` : ''}</div></div>
  <h4 class="of-s">Ce que vous payez aujourd'hui et avec nos offres</h4>${tab(['Poste, par mois HT', "Aujourd'hui", 'Avec nos offres', 'Écart'], T.comp.map(x => [esc(x.m), e2(x.act), e2(x.prop), x.change ? ecart(x.prop - x.act) : 'inchangé']), ['Total par mois HT', e2(T.actuel), e2(T.propose), ecart(T.propose - T.actuel)])}
  <p class="of-n">Soit ${eur(Math.abs(T.eco) * 12)} HT ${T.eco >= 0 ? "d'économies" : 'de plus'} par an (${eur(Math.abs(T.eco) * 12 * (1 + TVA))} TTC)${mois && T.eco > 0 ? `, et <b>${eur(T.eco * mois * (1 + TVA))} TTC d'économies sur la durée du contrat</b> (${mois} mois)` : ''}.</p>
  ${rc ? `<h4 class="of-s">Rachat de votre contrat de location</h4>${texteRachat(s, T, rc, soc, loc)}` : ''}
  <h4 class="of-s">Montants de chaque offre</h4><div class="of-mt">${T.offres.map(o => tab([esc(o.nom), 'HT', 'TVA 20 %', 'TTC'], [['Par mois', ...ttc(o.mois)], ...(o.loc && o.loc.ok ? [['Dont loyer, par trimestre', ...ttc(o.loc.trim)]] : []), ...(o.maint ? [[o.k === 'copieur' ? 'Dont entretien, par mois (contrat distinct de la location)' : 'Dont maintenance, par mois', ...ttc(o.maint)]] : []), ...(o.unique > 0 ? [[o.mode === 'achat' ? 'À la commande' : "À l'installation", ...ttc(o.unique)]] : [])])).join('')}</div>
  ${T.cp.has ? `<p class="of-n">Entretien des copieurs estimé sur ${nf(T.cp.fNb)} pages noir et ${nf(T.cp.fCoul)} couleur par mois${T.cp.forfait ? ' (forfait minimum)' : ''}, à ${cpcF(s.cpc.nb)} HT la page noir et ${cpcF(s.cpc.coul)} HT la page couleur : les pages sont facturées selon les compteurs.</p>` : ''}
  ${pied.length ? `<p class="of-pied">${pied.map(esc).join(' · ')}</p>` : ''}</div>`; };
const comparatif = () => { const s = sim(), T = totaux(s), c = C.compte(simId());
  C.modal(`<h2>Comparatif : ${esc(court(c.nom))}</h2><p class="sub">À joindre aux offres si tu le souhaites : ni prix d'achat ni marge</p>${papierComparatif(c, s, T)}
    <div class="acts">${C.boutonsPapier(['Comparatif', court(c.nom), new Date()])}<button class="btn" data-close>Fermer</button></div>`, true); };
// Logo réglé depuis l'offre (administrateur) : même enregistrement que dans Administration.
const prendreLogo = fi => { const P = C.pilotage; if (!P || !P.preparerLogo || !P.definirLogo) { C.toast('Règle le logo dans Administration'); return; }
  P.preparerLogo(fi).then(P.definirLogo).then(() => { C.toast('Logo enregistré : il figure sur les documents remis au client'); if (C.$('#sheet .paper.ofd')) offre(S.simOf); else if (C.$('#sheet .offre')) comparatif(); else redessiner(); }).catch(e => C.toast(e.message || String(e))); };

// ---------- Affaire ----------
const creerAffaire = async () => { const s = sim(), T = totaux(s), c = C.compte(simId());
  const parMetier = C.METIERS.map(m => ({ m, v: T.parM[m].prop * 12 + T.parM[m].unique })).sort((a, b) => b.v - a.v);
  const champs = { montant: r2(T.propose * 12 + T.unique), marge: r2(T.margeU + T.margeR * 12) }, deja = affaire(s);
  try {
    if (deja) await St().enregistrer('opportunites', { id: deja.id, ...champs });
    else { const id = O.uuid(); await St().enregistrer('opportunites', { id, compte_id: c.id, titre: (`${T.offres.length > 1 ? 'Offres' : 'Offre'} ${T.offres.map(o => o.court).join(', ').replace(/, ([^,]*)$/, ' et $1')} : ${court(c.nom)}`).slice(0, 200), metier: METIER_DB[parMetier[0].m] || 'autre', etape: 'proposition', ...champs, source: 'simulateur' }); s.oppId = id; }
    s.statut = 'proposee'; modifie(s); sauver(simId());
    C.toast(`${deja ? 'Affaire mise à jour' : 'Affaire créée en « Proposition »'} : ${eur(champs.montant)} sur un an`);
    redessiner('#creeraff');
  } catch (e) { C.toast(e.message); } };

// ---------- Lecture d'une facture ou d'un contrat ----------
const TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', heic: 'image/heic', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv' };
// Lecture automatique : 2,9 Mo envoyés avec la demande, 20 Mo quand le serveur relit le fichier déposé dans le stockage.
const MAX_IA = 2.9 * 1024 * 1024, MAX_IA_STOCKE = 20 * 1024 * 1024, MAX_STOCK = 25 * 1024 * 1024;
const LIB_DOC = { facture: 'Facture', contrat: 'Contrat', avenant: 'Avenant', devis: 'Devis', releve_compteurs: 'Relevé de compteurs', autre: 'Document' };
const TYPE_DOC = { facture: 'facture', contrat: 'contrat', avenant: 'contrat' };
const ARRETS = { quota: "Quota d'IA du mois atteint : saisis les montants à la main.", delai: 'Lecture trop longue, abandonnée : réessaie ou saisis les montants à la main.',
  refus: "L'IA n'a pas pu lire ce document : saisis les montants à la main.", max_tokens: 'Document trop long pour être lu en entier : saisis les montants à la main.' };
const PAS_ACTIVE = 'Lecture automatique pas encore activée sur le serveur : saisis les montants à la main.';
const messageLecture = e => e && e.statut === 400 && e.code === 'requete_invalide' && /mode/i.test(String(e.detail || '')) ? PAS_ACTIVE : (e && (e.detail || e.message)) || String(e);
const base64 = u8 => { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(t); };
const nomSur = n => O.norm(n.replace(/\.[^.]*$/, '')).replace(/ /g, '-').slice(0, 60) + (n.match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase();
const etape = (nom, msg, p) => { S.simImport = Object.assign(S.simImport || { id: simId(), attente: [] }, { nom, msg, p }); const el = C.$('.doc.lecture.cur');
  if (el && el.dataset.nom === nom) { el.querySelector('.prog i').style.width = p + '%'; el.querySelector('small').textContent = msg; } else redessiner(); };
// Fonction « assistant », mode extraction_document : réponse en flux, l'extraction arrive dans l'événement « fin ».
// Fichier déjà déposé dans le stockage (chemin) : le serveur le relit lui-même, rien de lourd ne repart d'ici.
const lireIA = async (octets, nom, type, chemin) => { let fin = null, err = null;
  await window.Supa.fonction('assistant', { mode: 'extraction_document', fichier: chemin ? { nom, type, chemin } : { nom, type, base64: base64(octets) } }, (ev, d) => {
    if (ev === 'debut') etape(nom, "Lecture par l'IA…", 60);
    else if (ev === 'fin') fin = d || {};
    else if (ev === 'erreur' || (ev === 'message' && d && typeof d === 'object' && (d.code || d.message))) err = d || {};
  });
  if (err) throw new Error(err.message || 'Lecture impossible : saisis les montants à la main.');
  if (!fin) throw new Error('Pas de réponse du serveur : saisis les montants à la main.');
  if (fin.arret === 'fin' && fin.extraction) return fin.extraction;
  throw new Error(ARRETS[fin.arret] || (fin.erreur && fin.erreur.message) || 'Lecture impossible : saisis les montants à la main.'); };
// Tableur : on relève les lignes dont le libellé parle de loyer, maintenance, coût page, volumes, téléphonie…
const PER_MOTS = [[/mensuel|par mois|\/ ?mois/, 'mensuelle'], [/trimestr/, 'trimestrielle'], [/semestr/, 'semestrielle'], [/annuel|par an\b|\/ ?an\b/, 'annuelle']];
const lireTableur = async (octets, nom) => {
  const { feuilles } = await window.Xlsx.lire(octets, nom);
  const x = { type_document: 'facture', fournisseur: '', confiance: 'faible', remarques: ['Relevé automatique dans le tableur : vérifie chaque montant.'], location: {}, copies: {}, maintenance: {}, telephonie: { lignes: [] }, internet: {}, autres_lignes: [] };
  const val = v => typeof v === 'number' ? v : nombre(String(v).replace(/[€\s]/g, '').replace(/ht$/i, ''));
  feuilles.forEach(f => f.lignes.forEach(r => {
    const textes = r.filter(v => typeof v === 'string' && v.trim() && val(v) == null), libelle = (textes[0] || '').trim(), t = O.norm(textes.join(' '));
    const nums = r.map(val).filter(n => n != null && n > 0), n = nums[nums.length - 1], per = (PER_MOTS.find(([re]) => re.test(t)) || [])[1] || '';
    if (!libelle) return;
    if (/bailleur|organisme/.test(t) && textes[1]) { x.location.bailleur = x.location.bailleur || textes[1].trim(); return; }
    const date = r.find(v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));
    if (/fin (du )?contrat|date de fin|echeance/.test(t) && date) { x.location.date_fin = date; return; }
    if (n == null || /total|tva|ttc/.test(t)) return;
    if (/loyer/.test(t)) { if (x.location.loyer_ht == null) Object.assign(x.location, { loyer_ht: n, periodicite: per }); }
    else if (/(cout|prix).*(page|copie)|(page|copie).*(cout|prix)/.test(t) && /couleur/.test(t)) x.copies.cout_page_couleur_ht = n;
    else if (/(cout|prix).*(page|copie)|(page|copie).*(cout|prix)/.test(t)) x.copies.cout_page_nb_ht = n;
    else if (/(volume|copies|pages|compteur)/.test(t) && /couleur/.test(t)) Object.assign(x.copies, { volume_couleur: Math.round(n), periodicite_volumes: per });
    else if (/(volume|copies|pages|compteur)/.test(t) && /noir|nb|mono/.test(t)) Object.assign(x.copies, { volume_nb: Math.round(n), periodicite_volumes: per });
    else if (/maintenance|entretien/.test(t)) { if (x.maintenance.montant_ht == null) Object.assign(x.maintenance, { montant_ht: n, periodicite: per }); }
    else if (/internet|fibre|adsl|sdsl|vdsl/.test(t)) { if (x.internet.montant_ht == null) Object.assign(x.internet, { offre: libelle, montant_ht: n, periodicite: per }); }
    else if (/telephon|ligne|standard|centrex|trunk|sda|mobile|forfait|abonnement/.test(t)) x.telephonie.lignes.push({ libelle, quantite: 1, prix_unitaire_ht: n, periodicite: per });
    else if (x.autres_lignes.length < 20) x.autres_lignes.push({ libelle, montant_ht: n, periodicite: per });
  }));
  return x; };
// Photo prise au téléphone (3 à 6 Mo) : réduite à 2 000 px de côté en JPEG, assez pour lire une facture,
// sous la limite de la lecture automatique. null si rien à gagner (ou navigateur sans createImageBitmap).
const alleger = async (octets, type) => {
  if (!/^image\/(jpeg|png)$/.test(type) || octets.length <= 1.5 * 1024 * 1024 || typeof createImageBitmap !== 'function') return null;
  try {
    const img = await createImageBitmap(new Blob([octets], { type }));
    const k = Math.min(1, 2000 / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(img, 0, 0, w, h); if (img.close) img.close();
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.85));
    return blob && blob.size < octets.length ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch (e) { console.warn('Photo non réduite', e); return null; }
};
// Un ou plusieurs fichiers : lus l'un après l'autre. Chaque lecture réussie attend sa vérification,
// une fenêtre à la fois, pendant que les suivants se lisent. Les fichiers non importés sont signalés à la fin.
const FILTRES_DOC = [{ nom: 'Factures et contrats', extensions: Object.keys(TYPES) }];
const importerDocs = async () => {
  if (S.simImport) return;
  if (C.estDemo()) { lireDemo(); return; }
  let chemins;
  try { chemins = await window.Natif.choisirFichiers({ titre: 'Factures et contrats du client', filtres: FILTRES_DOC }); } catch (e) { C.toast(e.message); return; }
  if (!chemins || !chemins.length) return;
  const id = simId(), s = sim(), N = window.Natif;
  S.simImport = { id, nom: '', msg: '', p: 0, attente: chemins.map(ch => N.nomFichier(ch)) };
  redessiner();
  const refuses = [], aSaisir = [];
  try {
    for (const ch of chemins) {
      S.simImport.attente.shift();
      const r = await importerUn(id, s, ch).catch(e => ({ nom: N.nomFichier(ch), msg: e.message || String(e), refuse: true }));
      if (r.refuse) refuses.push(r); else if (r.msg) aSaisir.push(r);
    }
  } finally { S.simImport = null; redessiner(); }
  const pb = [...refuses, ...aSaisir];
  if (chemins.length === 1 && pb.length) C.toast(pb[0].msg);
  else if (pb.length) C.toast(`${refuses.length ? `${refuses.length} fichier${refuses.length > 1 ? 's' : ''} non importé${refuses.length > 1 ? 's' : ''} (${refuses.map(r => r.nom).join(', ')})` : ''}${refuses.length && aSaisir.length ? ', ' : ''}${aSaisir.length ? `${aSaisir.length} à saisir à la main` : ''} : ${pb[0].msg}`);
};
const importerUn = async (id, s, ch) => {
  const N = window.Natif, c = C.compte(id);
  let nom = N.nomFichier(ch), ext = (nom.toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '', type = TYPES[ext], octets;
  const refus = msg => ({ nom, msg, refuse: true });
  etape(nom, 'Ouverture du fichier', 5);
  if (!type) return refus('Format non pris en charge : PDF, photo (JPEG, PNG, HEIC), Excel (.xlsx) ou CSV.');
  try { octets = await N.lireFichier(ch); } catch (e) { return refus(e.message || String(e)); }
  if (!octets.length) return refus('Fichier vide (0 octet) : rien à lire.');
  const leger = await alleger(octets, type);
  if (leger) { octets = leger; type = 'image/jpeg'; ext = 'jpg'; nom = nom.replace(/\.[a-z0-9]+$/i, '.jpg'); etape(nom, 'Photo allégée', 10); }
  if (octets.length > MAX_STOCK) return refus('Fichier trop lourd : 25 Mo au plus.');
  const doc = { id: O.uuid(), nom, type: 'Document', lignes: 0, lu: false };
  etape(nom, 'Enregistrement du fichier', 20);
  try { const cheminS = `${c.id}/${doc.id}-${nomSur(nom)}`;
    await window.Supa.deposer(cheminS, octets, type);
    await St().enregistrer('documents', { id: doc.id, compte_id: c.id, type: 'facture', nom_fichier: nom.slice(0, 255), chemin_storage: cheminS, type_mime: type, taille_octets: octets.length, extraction: null });
    doc.chemin = cheminS;
  } catch (e) { doc.msg = 'Fichier non enregistré dans les documents du compte : ' + (e.message || e); }
  s.docs.push(doc); modifie(s);
  let x = null;
  try {
    if (type === 'image/heic') throw new Error('Photo HEIC : la lecture automatique accepte le PDF, le JPEG et le PNG. Saisis les montants à la main.');
    if (ext === 'xlsx' || ext === 'csv') { etape(nom, 'Lecture du tableur', 60); x = await lireTableur(octets, nom); }
    else if (octets.length > (doc.chemin ? MAX_IA_STOCKE : MAX_IA)) throw new Error(`Fichier trop lourd pour la lecture automatique (${doc.chemin ? '20' : '2,9'} Mo au plus) : saisis les montants à la main.`);
    else { etape(nom, doc.chemin ? 'Lecture automatique demandée' : 'Envoi à la lecture automatique', 40); x = await lireIA(octets, nom, type, doc.chemin); }
  } catch (e) { doc.msg = messageLecture(e); }
  if (x && doc.chemin) St().enregistrer('documents', { id: doc.id, type: TYPE_DOC[x.type_document] || (x.type_document ? 'autre' : 'facture'), extraction: x }).catch(e => console.error(e));
  if (x) doc.type = LIB_DOC[x.type_document] || 'Document';
  modifie(s);
  if (x) aVerifier(id, doc, x);
  return { nom, doc, msg: x ? null : doc.msg };
};
// Vérifications en attente : la suivante s'ouvre quand la fenêtre se ferme (reprise, « Ne rien reprendre », Échap),
// sur l'écran du simulateur seulement (sinon au retour sur l'écran).
S.simRevues = S.simRevues || [];
const surSimulateur = () => location.hash.replace('#', '') === 'simulateur';
const revueSuivante = () => { const m = C.$('#modal'); if (!S.simRevues.length || !m || !m.hidden || !surSimulateur()) return; const r = S.simRevues.shift(); revue(r.id, r.doc, r.x); };
let obsModal = null;
const aVerifier = (id, doc, x) => { S.simRevues.push({ id, doc, x });
  const m = C.$('#modal'); if (!obsModal && m) { obsModal = new MutationObserver(() => { if (m.hidden) setTimeout(revueSuivante, 120); }); obsModal.observe(m, { attributes: true, attributeFilter: ['hidden'] }); }
  revueSuivante(); };
// Démonstration : lecture simulée, puis la même étape de vérification.
const lireDemo = () => { const id = simId(), s = sim(), plus = D.simu[id] && D.simu[id].plus && !s.plusLu ? D.simu[id].plus : null;
  const doc = plus ? { ...plus.doc, lignes: 0, lu: false } : { id: 'd' + Date.now(), nom: 'Facture.pdf', type: 'Facture', pages: 1, lignes: 0, lu: false };
  const msgs = ['Lecture de la page 1', 'Repérage des montants', 'Rapprochement avec les lignes connues'];
  S.simImport = { id, nom: doc.nom, msg: msgs[0], p: 0, attente: [] }; redessiner();
  const tick = () => { if (location.hash !== '#simulateur' || !S.simImport) { S.simImport = null; return; }
    S.simImport.p += 10; S.simImport.msg = msgs[Math.min(2, Math.floor(S.simImport.p / 34))] + '…';
    if (S.simImport.p >= 100) { S.simImport = null; s.docs.push(doc); if (plus) s.plusLu = true; modifie(s); redessiner();
      aVerifier(id, doc, plus ? { type_document: 'facture', confiance: 'haute', remarques: ['Ligne analogique : sa fermeture est programmée.'], telephonie: { lignes: [{ libelle: plus.ligne.l, quantite: 1, prix_unitaire_ht: plus.ligne.v, periodicite: 'mensuelle' }] } }
        : { type_document: 'facture', confiance: 'faible', remarques: ['Document de démonstration : aucun montant à relever.'] }); return; }
    const p = C.$('.doc.lecture.cur'); if (p) { p.querySelector('.prog i').style.width = S.simImport.p + '%'; p.querySelector('small').textContent = S.simImport.msg; } setTimeout(tick, 110); };
  setTimeout(tick, 110); };

// ---------- Vérification des valeurs lues ----------
const PER_X = { mensuelle: 'mois', trimestrielle: 'trimestre', semestrielle: 'semestre', annuelle: 'annee', ponctuelle: 'ponctuel' };
const metierDuTexte = t => { t = O.norm(t); return /copi|impression|toner|page|traceur/.test(t) ? 'Copieurs' : /internet|fibre|adsl|sdsl|vdsl|box|routeur/.test(t) ? 'Internet'
  : /telephon|ligne|standard|centrex|trunk|sda|mobile|forfait|poste|appel/.test(t) ? 'Téléphonie' : 'Informatique'; };
const nb = v => (typeof v === 'number' && isFinite(v) ? v : null);
// Extraction -> champs du contrat copieur et montants proposés (rien n'est appliqué sans validation).
const propositions = x => { const loc = x.location || {}, cop = x.copies || {}, mt = x.maintenance || {}, eng = x.engagement || {}, lignes = [];
  const add = (m, l, montant, per) => { if (!(nb(montant) > 0)) return; const p = PER_X[per] || ''; lignes.push({ m, l: String(l || 'Montant relevé').trim(), montant, per: p || 'mois', doute: !p, ok: p !== 'ponctuel' }); };
  const tel = x.telephonie || {}, telL = Array.isArray(tel.lignes) ? tel.lignes : [];
  telL.forEach(t => add('Téléphonie', [t.libelle, tel.operateur].filter(Boolean).join(', '), (nb(t.prix_unitaire_ht) || 0) * (nb(t.quantite) || 1), t.periodicite));
  if (!telL.length && nb(tel.total_ht)) add('Téléphonie', ['Téléphonie', tel.operateur].filter(Boolean).join(' '), tel.total_ht, '');
  const net = x.internet || {}; if (nb(net.montant_ht)) add('Internet', ['Internet', net.offre, net.operateur].filter(Boolean).join(' '), net.montant_ht, net.periodicite);
  (Array.isArray(x.autres_lignes) ? x.autres_lignes : []).forEach(a => add(metierDuTexte(a.libelle || ''), a.libelle, a.montant_ht, a.periodicite));
  if (nb(cop.montant_copies_ht) && nb(cop.cout_page_nb_ht) == null && nb(cop.cout_page_couleur_ht) == null) add('Copieurs', 'Copies facturées', cop.montant_copies_ht, cop.periodicite_volumes);
  // Location et maintenance sont deux contrats : chaque valeur lue va dans le sien (8e colonne : 'loc' ou 'maint').
  const aLoyer = nb(loc.loyer_ht) != null || nb(loc.loyer_ttc) != null, aMaint = nb(mt.montant_ht) != null || nb(cop.cout_page_nb_ht) != null || nb(cop.cout_page_couleur_ht) != null;
  let fin = loc.date_fin || (aLoyer ? eng.date_fin : '') || '';
  const perL = PER_X[loc.periodicite], ech = nb(loc.echeances_restantes), sansFin = !loc.date_fin;
  if (!fin && ech && perL && perL !== 'ponctuel') { const d = new Date(); d.setMonth(d.getMonth() + ech * div(perL)); fin = O.jourISO(d); }
  const perV = PER_X[cop.periodicite_volumes], dv = perV && perV !== 'ponctuel' ? div(perV) : 1;
  const k = [
    ['bailleur', 'Bailleur', loc.bailleur || '', 'texte', null, null, false, 'loc'], ['fin', 'Fin du contrat de location', fin, 'date', null, null, false, 'loc'],
    ['loyer', 'Loyer HT', nb(loc.loyer_ht) != null ? nb(loc.loyer_ht) : nb(loc.loyer_ttc) != null ? r2(enHT(loc.loyer_ttc, 'ttc')) : null, 'eur', 'perLoyer', perL && perL !== 'ponctuel' ? perL : 'trimestre', !perL, 'loc'],
    ['terme', 'Loyers réglés', loc.terme === 'echu' || loc.terme === 'a_echoir' ? loc.terme : '', 'terme', null, null, false, 'loc'],
    ['n', 'Échéances restantes', sansFin && ech != null ? Math.round(ech) : null, 'nombre', null, null, false, 'loc'],
    ['vr', 'Valeur résiduelle HT', nb(loc.valeur_residuelle_ht), 'eur', null, null, false, 'loc'],
    ['fournisseur', 'Prestataire de maintenance', mt.prestataire || (aMaint && !aLoyer ? x.fournisseur || '' : ''), 'texte', null, null, false, 'maint'],
    ['finMaint', 'Fin du contrat de maintenance', mt.date_fin || (aMaint && !aLoyer ? eng.date_fin || '' : ''), 'date', null, null, false, 'maint'],
    ['cpcNb', 'Coût page noir HT', nb(cop.cout_page_nb_ht), 'cpc', null, null, false, 'maint'], ['cpcCoul', 'Coût page couleur HT', nb(cop.cout_page_couleur_ht), 'cpc', null, null, false, 'maint'],
    ['maintenance', 'Forfait de maintenance HT', nb(mt.montant_ht), 'eur', 'perMaint', PER_X[mt.periodicite] && mt.periodicite !== 'ponctuelle' ? PER_X[mt.periodicite] : 'trimestre', !PER_X[mt.periodicite], 'maint'],
    ['volNb', 'Pages noir par mois', nb(cop.volume_nb) != null ? Math.round(cop.volume_nb / dv) : null, 'pages', null, null, nb(cop.volume_nb) != null && !perV, 'maint'],
    ['volCoul', 'Pages couleur par mois', nb(cop.volume_couleur) != null ? Math.round(cop.volume_couleur / dv) : null, 'pages', null, null, nb(cop.volume_couleur) != null && !perV, 'maint']
  ].filter(f => f[2] != null && f[2] !== '');
  if (mt.preavis) x.remarques = [...(x.remarques || []), `Préavis du contrat de maintenance : ${mt.preavis}.`];
  if (loc.conditions_resiliation) x.remarques = [...(x.remarques || []), `Résiliation de la location : ${loc.conditions_resiliation}`];
  if (nb(loc.loyer_ttc) && !nb(loc.loyer_ht)) x.remarques = [...(x.remarques || []), `Loyer lu TTC seulement (${e2(loc.loyer_ttc)}) : ramené à ${e2(r2(enHT(loc.loyer_ttc, 'ttc')))} HT avec une TVA à 20 %, vérifie-le.`];
  return { k, lignes }; };
const CONF = { haute: ['ok', 'check', 'Lecture fiable : vérifie quand même chaque montant.'], moyenne: ['warn', 'alerte', 'Lecture incertaine : vérifie bien chaque montant avant de le reprendre.'], faible: ['bad', 'alerte', 'Lecture peu fiable : contrôle tout sur le document.'] };
const perSel = (attr, i, sel, ponctuel) => `<select ${attr}="${i}" aria-label="Périodicité">${PERIODES.map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('')}${ponctuel ? `<option value="ponctuel" ${sel === 'ponctuel' ? 'selected' : ''}>ponctuel (non compté)</option>` : ''}</select>`;
const revue = (id, doc, x) => {
  const R = propositions(x), conf = CONF[x.confiance] || CONF.faible, rem = (Array.isArray(x.remarques) ? x.remarques : []).filter(Boolean);
  S.simRevue = { id, docId: doc.id, R };
  const champ = (f, i) => { const [cle, lib, v, genre, perCle, per, doute] = f;
    const input = genre === 'texte' ? `<input type="text" data-rv="${i}" value="${esc(v)}" aria-label="${esc(lib)}">` : genre === 'date' ? `<input type="date" data-rv="${i}" value="${esc(v)}" aria-label="${esc(lib)}">`
      : genre === 'terme' ? `<select data-rv="${i}" aria-label="${esc(lib)}">${termeOpts(v)}</select>`
      : `<span class="unit"><input type="number" step="any" min="0" data-rv="${i}" value="${esc(v)}" aria-label="${esc(lib)}"><i>${genre === 'pages' ? 'pages' : genre === 'nombre' ? 'échéances' : '€'}</i></span>`;
    return `<div class="simrv"><label class="check"><input type="checkbox" data-rk="${i}" checked> ${esc(lib)}</label>${input}${perCle ? perSel('data-rp', i, per) : '<span></span>'}${doute ? '<small class="pill amb">périodicité à vérifier</small>' : ''}</div>`; };
  const dd = x.date_document ? O.lireDate(x.date_document) : null;
  const cpt = C.compte(id), apres = S.simRevues.length, enLecture = S.simImport && S.simImport.id === id ? (S.simImport.attente || []).length : 0;
  C.modal(`<h2>Vérifie ce qui a été lu</h2><p class="sub">${cpt && id !== simId() ? esc(cpt.nom) + ' : ' : ''}${esc(doc.nom)}${x.fournisseur ? ', ' + esc(x.fournisseur) : ''}${dd ? ', du ' + esc(C.fdate(dd)) : ''}</p>
    ${apres || enLecture ? `<p class="sub simrsuite">${[apres ? `${apres} autre${apres > 1 ? 's' : ''} document${apres > 1 ? 's' : ''} à vérifier ensuite` : '', enLecture ? `${enLecture} en cours de lecture` : ''].filter(Boolean).join(', ')}</p>` : ''}
    <div class="alerte ${conf[0]}">${C.icon(conf[1])}<span>${esc(conf[2])}</span></div>
    ${rem.length ? `<ul class="simrem">${rem.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
    ${[['loc', 'Contrat de location'], ['maint', 'Contrat de maintenance (distinct de la location)']].map(([g, t]) => { const l = R.k.map((f, i) => [f, i]).filter(([f]) => f[7] === g);
      return l.length ? `<h3>${t}</h3><div class="simrvs">${l.map(([f, i]) => champ(f, i)).join('')}</div>` : ''; }).join('')}
    ${R.lignes.length ? `<h3>Montants par mois</h3><div class="simrvs">${R.lignes.map((l, i) => `<div class="simrv simrl"><input type="checkbox" data-rl="${i}" ${l.ok ? 'checked' : ''} aria-label="Reprendre ce montant"><select data-rlm="${i}" aria-label="Métier">${C.METIERS.map(m => `<option ${m === l.m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select><input type="text" data-rll="${i}" value="${esc(l.l)}" aria-label="Libellé"><span class="unit"><input type="number" step="any" min="0" data-rlv="${i}" value="${esc(r2(l.montant))}" aria-label="Montant"><i>€</i></span><select data-rlt="${i}" class="tx" aria-label="Montant hors taxes ou toutes taxes comprises">${txOpts('ht')}</select>${perSel('data-rlp', i, l.ok ? l.per : 'ponctuel', true)}${l.doute ? '<small class="pill amb">périodicité non précisée : comptée par mois</small>' : ''}</div>`).join('')}</div>` : ''}
    ${!R.k.length && !R.lignes.length ? '<p class="empty">Aucun montant relevé sur ce document : saisis-les à la main.</p>' : ''}
    <div class="acts"><button class="btn pri" id="simrevok" ${R.k.length || R.lignes.length ? '' : 'disabled'}>${C.icon('check')}Reprendre dans « Aujourd'hui »</button><button class="btn" data-close>Ne rien reprendre</button></div>`, true);
};
const appliquerRevue = () => {
  const V = S.simRevue, s = V && S.sims[V.id]; if (!s) { C.close(); return; }
  const q = sel => C.$('#sheet ' + sel), doc = s.docs.find(d => d.id === V.docId);
  let n = 0, nL = 0, nM = 0;
  V.R.k.forEach((f, i) => { const cb = q(`[data-rk="${i}"]`); if (!cb || !cb.checked) return; const el = q(`[data-rv="${i}"]`), [cle, , , genre, perCle, , , grp] = f;
    const v = genre === 'texte' || genre === 'date' || genre === 'terme' ? el.value.trim() : nombre(el.value); if (v == null || v === '') return;
    // Valeurs lues HT : un contrat saisi TTC les reçoit TTC (le rachat, lui, se compte toujours HT).
    const ttc = grp === 'maint' ? s.contrat.taxeM === 'ttc' : s.contrat.taxe === 'ttc';
    const vk = ttc && cle !== 'vr' && (genre === 'eur' || genre === 'cpc') ? +(v * (1 + TVA)).toFixed(genre === 'cpc' ? 4 : 2) : v;
    if (cle === 'volNb') s.volumes.nb = v; else if (cle === 'volCoul') s.volumes.coul = v; else if (cle === 'vr') s.rachat.vr = v; else if (cle === 'n') s.rachat.n = Math.round(v); else s.contrat[cle] = vk;
    if (perCle) s.contrat[perCle] = q(`[data-rp="${i}"]`).value;
    if (grp === 'maint') nM++; else nL++; n++; });
  if (nL) s.contrat.src = V.docId; if (nM) s.contrat.srcM = V.docId;
  V.R.lignes.forEach((l, i) => { const cb = q(`[data-rl="${i}"]`), per = q(`[data-rlp="${i}"]`).value, tx = (q(`[data-rlt="${i}"]`) || {}).value, v0 = nombre(q(`[data-rlv="${i}"]`).value), v = v0 == null ? null : enHT(v0, tx);
    if (!cb.checked || per === 'ponctuel' || !(v > 0)) return;
    s.actuel.push({ id: 'x' + O.uuid().slice(0, 8), m: q(`[data-rlm="${i}"]`).value, l: q(`[data-rll="${i}"]`).value.trim() || 'Montant relevé', v: r2(v / div(per)), src: V.docId }); n++; });
  syncContrat(s);
  if (doc) { doc.lu = true; doc.lignes = n; delete doc.msg; }
  S.simRevue = null; C.close(); modifie(s); redessiner();
  C.toast(n ? `${n} valeur${n > 1 ? 's' : ''} reprise${n > 1 ? 's' : ''} dans « Aujourd'hui »` : 'Rien de repris');
};

// ---------- Suppression d'un document, d'une simulation ----------
// Suppression douce (deleted_at) : la ligne disparaît des listes ; le fichier reste dans le stockage privé,
// effaçable par l'administrateur.
const aDuContenu = s => !!(s.docs.length || s.actuel.length || s.lignes.length || (St() && St().pret && St().ligne('simulations', s.rowId)));
const ligneDoc = id => { try { const st = St(); return st && st.pret ? st.ligne('documents', id) : null; } catch (e) { return null; } };
const reprisDe = (s, d) => { const n = s.actuel.filter(a => a.src === d.id && !a.auto).length, k = s.contrat.src === d.id, km = s.contrat.srcM === d.id;
  return [n ? `${n} montant${n > 1 ? 's' : ''}` : '', k ? 'le contrat de location' : '', km ? 'le contrat de maintenance' : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' et $1'); };
const confirmerSupprDoc = (s, id) => { const d = s.docs.find(x => x.id === id); if (!d) return; const r = reprisDe(s, d);
  C.modal(`<h2>Supprimer ce document ?</h2><p>« ${esc(d.nom)} » est retiré de la simulation et des documents du compte.</p>
    ${r ? `<label class="check mt"><input type="checkbox" id="docsupprm" checked> Retirer aussi ce qui en a été repris dans « Aujourd'hui » : ${esc(r)}</label>` : ''}
    <div class="acts"><button class="btn iadanger" id="docsupprok" data-docid="${esc(d.id)}">${C.icon('trash')}Supprimer le document</button><button class="btn" data-close>Annuler</button></div>`); };
const supprimerDoc = async (s, id, retirer) => { const d = s.docs.find(x => x.id === id); if (!d) { C.close(); return; }
  s.docs = s.docs.filter(x => x !== d);
  if (retirer) { s.actuel = s.actuel.filter(a => a.src !== d.id || a.auto); if (s.contrat.src === d.id) s.contrat = { ...s.contrat, ...LOC0, taxe: s.contrat.taxe }; if (s.contrat.srcM === d.id) s.contrat = { ...s.contrat, ...MAINT0, taxeM: s.contrat.taxeM }; }
  else { s.actuel.forEach(a => { if (a.src === d.id) a.src = null; }); if (s.contrat.src === d.id) s.contrat.src = null; if (s.contrat.srcM === d.id) s.contrat.srcM = null; }
  syncContrat(s); S.simRevues = S.simRevues.filter(r => r.doc.id !== d.id);
  if (ligneDoc(d.id)) St().supprimer('documents', d.id).catch(e => console.error(e));
  modifie(s); C.close(); redessiner(); C.toast(`${d.nom} supprimé`); };
const confirmerSupprSim = s => { const c = C.compte(simId()), n = s.docs.length;
  C.modal(`<h2>Supprimer la simulation ?</h2><p>La simulation de ${esc(c.nom)} est effacée : montants d'aujourd'hui, contrat en cours, proposition et financement. Tu repars d'une simulation vide pour ce client.</p>
    ${n ? `<label class="check mt"><input type="checkbox" id="simsupprd" checked> Supprimer aussi ${n > 1 ? `ses ${n} documents` : 'son document'}</label>` : ''}
    ${s.oppId ? '<p class="sub mt">L\'affaire créée à partir de cette simulation reste dans le pipeline.</p>' : ''}
    <div class="acts"><button class="btn iadanger" id="simsupprok">${C.icon('trash')}Supprimer la simulation</button><button class="btn" data-close>Annuler</button></div>`); };
const supprimerSim = async (id, avecDocs) => { const s = S.sims[id], st = St(); if (!s) { C.close(); return; }
  clearTimeout(minuteurs[id]); s.sale = false;
  for (let i = 0; s.enCours && i < 50; i++) await new Promise(r => setTimeout(r, 100));
  try {
    // Toutes les lignes du compte : une plus ancienne ne doit pas reprendre la place de celle supprimée.
    if (st && st.pret) for (const r of st.lignes('simulations').filter(r => String(r.compte_id) === id)) await st.supprimer('simulations', String(r.id));
    if (avecDocs) for (const d of s.docs) if (ligneDoc(d.id)) await st.supprimer('documents', d.id);
  } catch (e) { C.toast('Suppression impossible : ' + (e.message || e)); return; }
  S.simRevues = S.simRevues.filter(r => r.id !== id); delete S.sims[id];
  C.close(); C.reconstruire(); C.render(); window.scrollTo(0, 0); C.toast('Simulation supprimée'); };

// ---------- Événements ----------
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (t && t.id === 'simrevok') { appliquerRevue(); return; }
  if (!t || !C.$('#view #bilan')) return;
  const s = sim(), ln = t.closest('.ln'), l = ln && s.lignes.find(x => x.uid === +ln.dataset.uid);
  if (t.dataset.simtab) { s.tab = t.dataset.simtab; redessiner(); if (t.dataset.goal) { const a = C.$('#' + t.dataset.goal); if (a) a.scrollIntoView({ behavior: 'smooth', block: 'center' }); } else { const b = C.$(`.simtabs [data-simtab="${s.tab}"]`); if (b) b.focus(); } }
  if (l && t.dataset.lq) { l.q = Math.max(1, l.q + +t.dataset.lq); ln.querySelector('[data-lqi]').value = l.q; maj(); modifie(s); }
  if (l && t.hasAttribute('data-lu')) { const x = CAT.calc(l); if (x.paU) { l.mv = l.mu === '%' ? +(x.paU * l.mv / 100).toFixed(2) : +(l.mv / x.paU * 100).toFixed(1); l.mu = l.mu === '%' ? '€' : '%'; } modifie(s); redessiner(`.ln[data-uid="${l.uid}"] [data-lu]`); }
  if (l && t.hasAttribute('data-lcfg')) configurer(l);
  if (t.id === 'cfgok') { const uid = cfgAppliquer(); C.close(); redessiner(`.ln[data-uid="${uid}"] [data-lcfg]`); }
  if (t.id === 'cfgpadd') { const i = C.$('#cfgpfile'); if (i) i.click(); }
  if (t.id === 'cfgpimp') Cfg().ouvrirImport({ retour: cfgRetour });
  if (l && t.hasAttribute('data-ldel')) { s.lignes = s.lignes.filter(x => x !== l); modifie(s); redessiner('#catalogue'); C.toast(P(l.ref).nom + ' retiré'); }
  if (t.id === 'catalogue') catalogue();
  if (t.dataset.catouvre) catalogue(t.dataset.catouvre);
  if (t.id === 'simcli') { S.simCli = !S.simCli; redessiner('#simcli'); }
  if (t.hasAttribute('data-simbilan')) { const b = C.$('#view #bilan'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  if (t.dataset.cattout) { (S.catTout || (S.catTout = {}))[t.dataset.cattout] = 1; catMaj({ nav: false }); }
  if (t.dataset.catf || t.dataset.catr || t.dataset.catvers) { const [f, r] = t.dataset.catvers ? t.dataset.catvers.split('|') : [t.dataset.catf || catFamille(), t.dataset.catr || null];
    S.catF = f; S.catR = r; S.catS = null; S.catQ = ''; C.$('#catq').value = ''; catMaj({ haut: true });
    const b = C.$(t.dataset.catf ? `[data-catf="${CSS.escape(f)}"]` : `[data-catr="${CSS.escape(r)}"]`); if (b) b.focus({ preventScroll: true }); }
  if (t.dataset.catadd) { const p = P(t.dataset.catadd); catAjouter(s, p); S.catAj[p.id] = (S.catAj[p.id] || 0) + 1; catMajFiche(p, 'add'); redessinerFond(); }
  if (t.dataset.catmoins) { const p = P(t.dataset.catmoins); if (catRetirer(s, p)) { S.catAj[p.id] = Math.max(0, (S.catAj[p.id] || 0) - 1); catMajFiche(p, 'moins'); redessinerFond(); } }
  if (t.dataset.aladd && P(t.dataset.aladd)) { const p = P(t.dataset.aladd); catAjouter(s, p); redessiner('#alertes'); C.toast(`${p.nom} ajouté à l'offre`); }
  if (t.dataset.finmode) { const v = t.dataset.finmode, k = t.dataset.finof, seule = totaux(s).offres.filter(o => o.brut > 0).length < 2;
    s.fin.modes = { ...(s.fin.modes || {}), [k]: v }; if (seule) s.fin.mode = v;
    modifie(s); redessiner(`[data-finof="${k}"][data-finmode="${v}"]`); }
  if (t.dataset.duree) { s.fin.duree = +t.dataset.duree; modifie(s); redessiner(`[data-duree="${s.fin.duree}"]`); }
  if (t.dataset.adel) { const id = t.dataset.adel;
    if (id === AUTO.loyer) s.contrat.loyer = null; else if (id === AUTO.copies) { s.contrat.cpcNb = null; s.contrat.cpcCoul = null; } else if (id === AUTO.maint) s.contrat.maintenance = null;
    s.actuel = s.actuel.filter(a => a.id !== id); syncContrat(s); modifie(s); redessiner('#nl'); }
  if (t.id === 'addact') { const v = nombre(C.$('#nv').value), lab = C.$('#nl').value.trim(), per = (C.$('#np') || {}).value || 'mois', tx = (C.$('#ntx') || {}).value || 'ht'; if (!lab || !(v >= 0)) { C.toast('Indique ce qui est facturé et le montant'); return; }
    const mois = r2(enHT(v, tx) / div(per));
    S.simPer = per; S.simTx = tx; S.simMet = C.$('#nm').value; s.actuel.push({ id: 'm' + Date.now(), m: S.simMet, l: lab, v: mois, src: null }); modifie(s); redessiner('#nl');
    if (per !== 'mois' || tx === 'ttc') C.toast(`${e2(v)} ${tx === 'ttc' ? 'TTC ' : ''}${PERIODES.find(p => p[0] === per)[1]}, soit ${e2(mois)} HT par mois`); }
  if (t.dataset.docsuppr) confirmerSupprDoc(s, t.dataset.docsuppr);
  if (t.id === 'docsupprok') supprimerDoc(s, t.dataset.docid, !!(C.$('#docsupprm') || {}).checked);
  if (t.id === 'simsuppr') confirmerSupprSim(s);
  if (t.id === 'simsupprok') supprimerSim(simId(), !!(C.$('#simsupprd') || {}).checked);
  if (t.id === 'simfile') importerDocs().catch(err => { S.simImport = null; C.toast(err.message); redessiner(); });
  if (t.dataset.docouvrir) { const d = s.docs.find(x => x.id === t.dataset.docouvrir); if (d && d.chemin) window.Lecteur.ouvrir({ nom: d.nom, sous: d.type, lire: () => window.Lecteur.duServeur(d.chemin) }); }
  if (t.id === 'simtarifs' && window.Copro.tarifs) window.Copro.tarifs.ouvrirImport();
  if (t.hasAttribute('data-offre')) { const dans = !!t.closest('#sheet'); offre(t.dataset.offre || S.simOf); if (dans) { const b = C.$(`#sheet [data-offre="${S.simOf}"]`); if (b) b.focus({ preventScroll: true }); } }
  if (t.id === 'simcompar') comparatif();
  if (t.id === 'ofmodele') OF().ouvrirImport({ retour: () => { C.close(); redessiner(); } });
  if (t.id === 'oflogo') { const i = C.$('#oflogofile'); if (i) i.click(); }
  if (t.id === 'rachadd') { const id = 'a' + O.uuid().slice(0, 8); s.rachat.autres = [...(s.rachat.autres || []), { id, l: '', prix: null, qte: null, pct: null }]; modifie(s); redessiner(`[data-ral="${id}"]`); }
  if (t.dataset.radel) { s.rachat.autres = (s.rachat.autres || []).filter(x => x.id !== t.dataset.radel); modifie(s); redessiner('#rachadd'); }
  if (t.id === 'ofphotos') Cfg().ouvrirImport({ retour: () => offre(S.simOf) });
  if (t.dataset.ofmail) courriel(t.dataset.ofmail);
  if (t.id === 'creeraff') creerAffaire();
});
const definirPose = (s, k, champ, v) => { s.fin.pose = { ...(s.fin.pose || {}), [k]: { ...((s.fin.pose || {})[k] || {}), [champ]: v } }; };
// Le fond (simulateur) se met à jour pendant que le catalogue reste ouvert.
const redessinerFond = () => { const v = C.$('#view'); if (!v) return; const y = window.scrollY; v.innerHTML = `<div>${C.screens.simulateur.render()}</div>`; C.screens.simulateur.after(); window.scrollTo(0, y); };
document.addEventListener('input', e => { const el = e.target; if (!el.closest || !C.$('#view #bilan')) return; const s = sim();
  const ln = el.closest('.ln'), l = ln && s.lignes.find(x => x.uid === +ln.dataset.uid), v = nombre(el.value);
  if (l && el.hasAttribute('data-lqi')) { const q = Math.round(v); if (q >= 1) { l.q = q; maj(); modifie(s); } }
  if (l && el.hasAttribute('data-lm')) { if (v != null) { l.mv = v; maj(); modifie(s); } }
  if (el.dataset.cpc) { if (v >= 0) { s.cpc[el.dataset.cpc] = v; maj(); modifie(s); } }
  if (el.dataset.vol) { if (v >= 0) { s.volumes[el.dataset.vol] = v; majContrat(s); modifie(s); } }
  if (el.dataset.pose && el.dataset.pose !== 'dans') { const t = el.value.trim(); if (t === '' || v >= 0) { definirPose(s, el.dataset.poseof, el.dataset.pose, t === '' ? null : v); maj(); modifie(s); } }
  if (el.dataset.av) { const a = s.actuel.find(x => x.id === el.dataset.av); if (a && !a.auto && v >= 0) { a.v = v; maj(); modifie(s); } }
  if (el.dataset.al) { const a = s.actuel.find(x => x.id === el.dataset.al); if (a && !a.auto) { a.l = el.value; modifie(s); } }
  if (el.dataset.k && el.tagName !== 'SELECT') { const k = el.dataset.k, texte = ['bailleur', 'fournisseur', 'fin', 'finMaint', 'debut'].includes(k);
    if (texte || el.value === '' || v >= 0) { s.contrat[k] = texte ? el.value : el.value === '' ? null : v; majContrat(s); majRachatChamps(s); modifie(s); } }
  if (el.id === 'catq') { S.catQ = el.value; S.catTout = {}; catMaj({ haut: true }); }
  // Rachat : dates (texte) ; restant, soldes écrits, pénalité et engagement de maintenance : vides = calculés ou réglage ;
  // autres montants : vides = 0. Pénalité ou abattement : de −100 % à +100 %.
  if (el.dataset.r && el.tagName !== 'SELECT') { const k = el.dataset.r, R = s.rachat, vides = ['n', 'montant', 'montant2', 'prixM', 'pct'];
    if (k === 'date' || k === 'date2') R[k] = el.value;
    else if (el.value === '') R[k] = vides.includes(k) ? null : 0;
    else if (k === 'pct' || k === 'pctM' ? v >= -100 && v <= 100 : v >= 0) R[k] = v;
    else return;
    majRachatChamps(s); maj(); const r = C.$('#simkres'); if (r) r.textContent = resumeContrat(s); modifie(s); }
  // Autres postes à solder : libellé, prix HT par période, périodes restantes, pénalité ou abattement.
  const ra = el.dataset.ral || el.dataset.rap || el.dataset.raq || el.dataset.rapc, y = ra && (s.rachat.autres || []).find(z => z.id === ra);
  if (y) { if (el.dataset.ral) y.l = el.value; else if (el.value === '') y[el.dataset.rap ? 'prix' : el.dataset.raq ? 'qte' : 'pct'] = null;
    else if (el.dataset.rapc ? v >= -100 && v <= 100 : v >= 0) y[el.dataset.rap ? 'prix' : el.dataset.raq ? 'qte' : 'pct'] = v; else return;
    if (!el.dataset.ral) maj(); modifie(s); }
});
// Indications des cartes du contrat et du rachat qui dépendent de la saisie (fin calculée, restant, dates par défaut).
const majRachatChamps = s => { const rc = rachatCalc(s), n = C.$('[data-r="n"]'), d = C.$('[data-r="date"]'), d2 = C.$('#rach2'), fk = C.$('#simkfin'), pro = s.rachat.decompte === 'prorata';
  if (fk) fk.textContent = finAide(s.contrat);
  if (n) { n.placeholder = rc && rc.auto != null ? r2a(rc.auto) : ''; const h = n.parentNode.querySelector('small'); if (h) h.textContent = rc && rc.auto != null ? `calculé${pro ? 's' : 'es'} : ${r2a(rc.auto).toLocaleString('fr-FR')}, à corriger si besoin` : 'à saisir sans date de fin'; }
  if (d) { const h = d.parentNode.querySelector('small'); if (h) h.textContent = aideDate(s); }
  const ar = C.$('#simkarr'); if (ar) ar.hidden = !(+s.contrat.hausse > 0);
  if (d2) d2.textContent = aideDate2(s, rc); };
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || !C.$('#view #bilan')) return;
  const b = ['nl', 'nv'].includes(e.target.id) ? C.$('#addact') : null; if (b) { e.preventDefault(); b.click(); } });
document.addEventListener('change', e => { const el = e.target; if (!C.$('#view #bilan')) return; const s = sim();
  if (el.id === 'catsec') { S.catS = el.value; catMaj({ haut: true, nav: false }); const b = C.$('#catsec'); if (b) b.focus(); return; }
  if (el.id === 'oflogofile') { const fi = el.files && el.files[0]; el.value = ''; if (fi) prendreLogo(fi); return; }
  // Configurateur : une option cochée ou décochée, « Aucun » dans un groupe, photo d'un administrateur.
  if (S.cfg && (el.dataset.cfgo || el.dataset.cfgaucun)) { cfgChoisir(el.dataset.cfgo, el.dataset.cfgaucun); return; }
  if (el.id === 'cfgpfile') { const fi = el.files && el.files[0], cible = (C.$('#cfgpcible') || {}).value, src = (C.$('#cfgpsrc') || {}).value; el.value = ''; if (!fi || !cible) return;
    C.toast('Envoi de la photo…');
    Cfg().deposerPhoto(cible, fi, src).then(() => { C.toast('Photo enregistrée dans le catalogue'); setTimeout(() => cfgMaj(), 600); }).catch(err => C.toast(err.message || 'Photo non enregistrée')); return; }
  if (el.hasAttribute('data-maint')) { const mp = produitMaint(); if (!mp) return;
    if (el.checked) { if (!s.lignes.some(l => l.ref === mp.id)) s.lignes.push(ligne(mp.id, nbCopieurs(s))); } else s.lignes = s.lignes.filter(l => l.ref !== mp.id);
    modifie(s); redessiner('[data-maint]'); }
  if (el.dataset.fin === 'bailleur') { s.fin.bailleur = el.value; normaliserFin(s); modifie(s); redessiner('[data-fin="bailleur"]'); }
  if (el.dataset.fin === 'rachat') { s.rachat.offre = el.value; modifie(s); redessiner('[data-fin="rachat"]'); }
  if (el.dataset.fin === 'mandat') { s.fin.mandat = el.checked; maj(); modifie(s); }
  if (el.dataset.pose === 'dans') { definirPose(s, el.dataset.poseof, 'dans', el.value === '1'); maj(); modifie(s); }
  if (el.dataset.k && el.tagName === 'SELECT') { s.contrat[el.dataset.k] = el.value; majContrat(s); majRachatChamps(s); modifie(s); if (['taxe', 'taxeM', 'perLoyer', 'perMaint'].includes(el.dataset.k)) redessiner(`[data-k="${el.dataset.k}"]`); }
  if (el.dataset.r === 'decompte') { s.rachat.decompte = el.value === 'prorata' ? 'prorata' : 'echeances'; s.rachat.n = null; modifie(s); redessiner('[data-r="decompte"]'); }
  if (el.hasAttribute('data-rmaint')) { s.rachat.maint = el.checked; modifie(s); redessiner('[data-rmaint]'); }
});
// Pour l'assistant et les tests : enregistrement immédiat, lecture d'un document, valeurs proposées à partir d'une extraction.
C.simulateur = { enregistrer: async id => { const s = S.sims[id]; if (!s) return; s.sale = true; await sauver(id); }, syncContrat, totaux, lireIA, lireTableur, messageLecture, propositions, choixListe,
  papierOffre, papierComparatif, rachatCalc, echeancier2x, echeancesDues, finLoc, datedifM, TYPES_OFFRE, supprimer: supprimerSim,
  configurer: uid => { const l = sim().lignes.find(x => x.uid === uid); if (l) configurer(l); }, cfgChoisir, cfgAppliquer };
}
