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
const ligne = (ref, q = 1, extra = {}) => { const p = P(ref), tarif = p.pv != null && p.pa != null;
  return { uid: uid++, ref, q, mu: tarif ? '€' : '%', mv: tarif ? +(p.pv - p.pa).toFixed(2) : CAT.margeCible, opts: [], ...extra }; };

// ---------- Contrats copieur en cours : location et maintenance, deux contrats distincts ----------
// Location : le bailleur finance le copieur (loyers, échéances, fin) ; c'est elle seule que l'on rachète.
// Maintenance : le prestataire facture le coût des pages et un forfait, avec sa propre fin et son préavis.
const PERIODES = [['mois', 'par mois', 1], ['trimestre', 'par trimestre', 3], ['semestre', 'par semestre', 6], ['annee', 'par an', 12]];
const div = per => (PERIODES.find(p => p[0] === per) || PERIODES[0])[2];
const perMot = per => ({ mois: 'mois', trimestre: 'trimestre', semestre: 'semestre', annee: 'an' })[per] || 'mois';
// Tout est compté hors taxes ; un montant saisi TTC (facture) est ramené au HT avec une TVA à 20 %.
const TVA = 0.2, enHT = (v, taxe) => taxe === 'ttc' ? v / (1 + TVA) : v;
const LOC0 = { bailleur: '', fin: '', taxe: 'ht', loyer: null, perLoyer: 'trimestre', terme: 'a_echoir', src: null };
const MAINT0 = { fournisseur: '', finMaint: '', taxeM: 'ht', maintenance: null, perMaint: 'trimestre', cpcNb: null, cpcCoul: null, srcM: null };
const CONTRAT0 = { ...LOC0, ...MAINT0 };
const AUTO = { loyer: 'k-loyer', copies: 'k-copies', maint: 'k-maint' };
const moisRestants = fin => { const j = fin ? O.joursEntre(fin) : null; return j > 0 ? Math.ceil(j / 30.44) : 0; };
// Les deux contrats deviennent des lignes de « Aujourd'hui », par mois et HT.
const syncContrat = s => {
  const k = s.contrat, voulu = {}, hL = v => enHT(v, k.taxe), hM = v => enHT(v, k.taxeM);
  if (k.loyer > 0) { const reste = moisRestants(k.fin); voulu[AUTO.loyer] = { m: 'Copieurs', l: 'Loyer du copieur' + (k.bailleur ? ` (${k.bailleur})` : ''), v: r2(hL(k.loyer) / div(k.perLoyer)), src: k.src || null, ...(reste ? { reste } : {}) }; }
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
// Nous payons au bailleur le solde du contrat de location et l'intégrons à notre proposition. Le solde :
// échéances restant dues à la date du rachat × loyer HT (actualisées si le contrat le prévoit), plus l'indemnité de
// résiliation (en % des loyers restants), les frais de résiliation et la valeur résiduelle. Le montant écrit par le
// bailleur, s'il est connu, remplace l'estimation. La maintenance n'en fait jamais partie.
const RACHAT0 = { date: '', pct: 0, frais: 0, vr: 0, taux: 0, montant: null, n: null };
const midi = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const ajoutMois = (d, m) => { const x = new Date(d.getFullYear(), d.getMonth() + m, 1), j = Math.min(d.getDate(), new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()); x.setDate(j); return x; };
const dateRachat = s => { const d = O.lireDate(s.rachat.date); return d ? midi(d) : ajoutMois(midi(new Date()), 1); };
// Échéances encore dues à la date D. Les périodes se comptent à rebours depuis la fin du contrat : la dernière
// période se termine le jour de fin. Terme à échoir : chaque loyer est dû au premier jour de sa période (celui de la
// période en cours est déjà payé). Terme échu : au dernier jour (la période en cours reste due).
const echeancesDues = (k, D) => { const f = O.lireDate(k.fin); if (!f) return null;
  const P = div(k.perLoyer), apres = new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1), L = [];
  for (let i = 1; i <= 600; i++) {
    // Veille calculée par le calendrier (pas en retirant 24 h : le passage à l'heure d'été décalerait le jour).
    const debut = ajoutMois(apres, -i * P), finP = ajoutMois(apres, -(i - 1) * P), du = k.terme === 'echu' ? new Date(finP.getFullYear(), finP.getMonth(), finP.getDate() - 1) : debut;
    if (midi(du) < D) break; L.push(midi(du));
  }
  return L.reverse(); };
const rachatCalc = s => { const k = s.contrat, R = s.rachat; if (!(k.loyer > 0)) return null;
  const L = enHT(+k.loyer, k.taxe), D = dateRachat(s), dues = echeancesDues(k, D), manuel = R.n != null && R.n !== '' && isFinite(+R.n);
  const n = manuel ? Math.max(0, Math.round(+R.n)) : dues ? dues.length : null;
  if (n == null) return { L, D, n: null, dues: null };
  const P = div(k.perLoyer), dates = !manuel && dues ? dues : Array.from({ length: n }, (_, i) => ajoutMois(D, i * P)), loyers = n * L, taux = +R.taux || 0;
  const actu = taux > 0 ? dates.reduce((t, d) => t + L / Math.pow(1 + taux / 100, Math.max(0, (d - D) / (365.25 * 864e5))), 0) : loyers;
  const indem = loyers * (+R.pct || 0) / 100, frais = +R.frais || 0, vr = +R.vr || 0, estime = actu + indem + frais + vr, bailleur = +R.montant > 0 ? +R.montant : null;
  return { L, D, P, n, manuel, auto: dues ? dues.length : null, dues, dates, du: dates[0] || null, au: dates[dates.length - 1] || null, loyers, taux, actu, indem, frais, vr, estime, bailleur, total: bailleur != null ? bailleur : estime }; };

// ---------- Types d'offre ----------
// Chaque type n'affiche que ses étapes : un nouvel équipement n'a ni factures à lire ni comparatif.
const TYPES_OFFRE = {
  creation: { nom: 'Nouvel équipement', ico: 'ajout', d: "Le client s'équipe : rien à remplacer, ni factures à lire ni comparatif.", e1: null },
  remplacement: { nom: 'Remplacement', ico: 'refresh', d: 'Il paie déjà un équipement ou des abonnements : on lit ses factures et on compare.', e1: "Aujourd'hui" },
  rachat: { nom: 'Rachat de contrat', ico: 'euro', d: 'On solde son contrat de location en cours et on intègre le rachat à notre offre.', e1: 'Contrat à racheter' },
  reprise: { nom: 'Reprise de matériel', ico: 'merge', d: 'Son matériel lui appartient : on le reprend et sa valeur vient en déduction.', e1: 'Matériel repris' }
};
const etapes = s => [...(TYPES_OFFRE[s.type] && TYPES_OFFRE[s.type].e1 ? ['actuel'] : []), 'offre', 'fin'];
const repriseTotal = s => s.type === 'reprise' ? r2((s.reprise || []).reduce((t, x) => t + (+x.v || 0) * Math.max(1, +x.q || 1), 0)) : 0;
// Simulation enregistrée avant les types : on le déduit de ce qu'elle contient (rien : le choix est demandé).
const typeDeduit = (s, o) => { if (TYPES_OFFRE[o.type]) return o.type;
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
    contrat: lireContrat(sa.contrat), rachat: { ...RACHAT0, ...(o.rachat || {}) }, reprise: (Array.isArray(sa.reprise) ? sa.reprise : []).map(x => ({ ...x })), lignes: [], type: null,
    fin: { mode: 'loc', bailleur: '', duree: 20, mandat: c ? C.public(c) : false, rachat: true, ...(o.fin || {}) }, cpc: { nb: 0.0042, coul: 0.042, ...(o.cpc || {}) },
    plusLu: !!(plus && (sa.docs || []).some(x => x.id === plus.doc.id)), vu: r ? canon({ situation_actuelle: r.situation_actuelle || null, offre: r.offre || null }) : null, catV: CAT.version, sale: false };
  const lu = Array.isArray(o.lignes) ? o.lignes.filter(l => l && l.ref) : [];
  s.lignes = lu.filter(l => P(l.ref)).map(l => ligne(l.ref, l.q || 1, { ...(l.mv != null ? { mv: l.mv } : {}), ...(l.mu === '%' || l.mu === '€' ? { mu: l.mu } : {}), opts: (l.opts || []).filter(x => CAT.options[x]) }));
  s.retirees = lu.filter(l => !P(l.ref)).map(l => l.nom || l.ref);
  normaliserFin(s); syncContrat(s);
  s.type = typeDeduit(s, o); s.tab = etapes(s)[0];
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
  situation_actuelle: { docs: s.docs.map(d => ({ ...d })), actuel: s.actuel.map(a => ({ ...a })), volumes: { ...s.volumes }, contrat: { ...s.contrat }, reprise: s.reprise.map(x => ({ ...x })) },
  offre: { type: s.type, lignes: s.lignes.map(l => ({ ref: l.ref, q: l.q, mu: l.mu, mv: l.mv, opts: l.opts.slice(), nom: (P(l.ref) || {}).nom || l.nom || l.ref })),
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
      statut: s.statut, opportunite_id: s.oppId || null, grille_id: CAT.source === 'base' && s.fin.mode === 'loc' && b ? s.fin.bailleur : null });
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
// Solde de la location à racheter (0 sans contrat ou sans échéance restante).
const solde = s => { const r = rachatCalc(s); return r && r.n != null && r.total > 0 ? r2(r.total) : 0; };
// Montant par mois d'une ligne : son prix ramené au mois et ses options payées chaque mois.
const recM = x => CAT.parMois(x.total, x.per) + x.rec.reduce((t, r) => t + CAT.parMois(r.pv, r.per), 0);
const totaux = (s = sim()) => {
  const L = s.lignes.map(l => ({ l, ...CAT.calc(l) }));
  const fin = L.filter(x => x.per === 'u' && x.p.fin), mat = fin.reduce((t, x) => t + x.total, 0), rach = s.type === 'rachat' ? solde(s) : 0, rep = repriseTotal(s);
  // Matériel à payer (rachat compris), dont on déduit la reprise ; ce qu'elle a en trop revient au client.
  const brut = mat + rach, deduit = Math.min(rep, brut), surplus = r2(rep - deduit), base = r2(brut - deduit);
  const loc = s.fin.mode === 'loc' && base > 0 ? CAT.loyer(s.fin, base) : null, cp = CAT.copies(s.lignes, s.volumes, s.cpc);
  const parM = {}; C.METIERS.forEach(m => { parM[m] = { prop: 0, n: 0, unique: 0, touche: false }; });
  L.forEach(x => { const o = parM[x.m]; o.n++; o.prop += recM(x); if (x.per === 'u' && (!x.p.fin || s.fin.mode === 'achat')) o.unique += x.total; if (x.fas) o.unique += x.fas.pv; });
  // Loyer et reprise se répartissent entre métiers selon leur part du matériel à payer.
  const part = m => brut ? (fin.filter(x => x.m === m).reduce((t, x) => t + x.total, 0) + (m === 'Copieurs' ? rach : 0)) / brut : 0;
  C.METIERS.forEach(m => { const k = part(m); if (!k) return; parM[m].touche = true;
    if (loc && loc.ok) parM[m].prop += loc.mois * k;
    if (s.fin.mode === 'achat') parM[m].unique += (m === 'Copieurs' ? rach : 0) - deduit * k; });
  if (surplus) { const pm = {}; s.reprise.forEach(x => { pm[x.m || 'Copieurs'] = (pm[x.m || 'Copieurs'] || 0) + (+x.v || 0) * Math.max(1, +x.q || 1); });
    const m = Object.keys(pm).sort((a, b) => pm[b] - pm[a])[0] || 'Copieurs'; parM[m].unique -= surplus; parM[m].touche = true; }
  parM.Copieurs.prop += cp.total;
  const maint = cp.total + L.filter(x => x.p.maint).reduce((t, x) => t + recM(x), 0);
  // Un nouvel équipement ne remplace rien : pas de dépense actuelle, donc pas de comparatif.
  const avecActuel = s.type !== 'creation', act = {}; C.METIERS.forEach(m => { act[m] = avecActuel ? s.actuel.filter(a => a.m === m).reduce((t, a) => t + (+a.v || 0), 0) : 0; });
  // Un métier sans ligne proposée garde sa dépense actuelle.
  const change = m => parM[m].n > 0 || parM[m].touche;
  const comp = C.METIERS.map(m => ({ m, act: act[m], prop: change(m) ? parM[m].prop : act[m], change: change(m) })).filter(x => x.act || x.prop);
  const actuel = comp.reduce((t, x) => t + x.act, 0), propose = comp.reduce((t, x) => t + x.prop, 0), unique = C.METIERS.reduce((t, m) => t + parM[m].unique, 0), eco = actuel - propose;
  const offre = C.METIERS.reduce((t, m) => t + (change(m) ? parM[m].prop : 0), 0);
  const fas = L.filter(x => x.fas && x.fas.pa != null), U = L.filter(x => x.per === 'u');
  // Marge sur la vente, reprise déduite (la revente du matériel repris vient en plus).
  const margeU = U.reduce((t, x) => t + x.marge, 0) + fas.reduce((t, x) => t + x.fas.pv - x.fas.pa, 0) - rep, achatU = U.reduce((t, x) => t + x.achat, 0) + fas.reduce((t, x) => t + x.fas.pa, 0);
  const margeR = L.reduce((t, x) => t + CAT.parMois(x.marge, x.per) + x.rec.reduce((u, r) => u + CAT.parMois(r.pv - r.pa, r.per), 0), 0);
  const duree = loc ? s.fin.duree * 3 : 60;
  const T = { L, mat, rach, rep, deduit, surplus, brut, base, loc, cp, maint, parM, comp, actuel, propose, offre, unique, eco, eco5: eco * 60 - unique, margeU, achatU, pct: achatU ? margeU / achatU * 100 : 0, margeR, duree, retour: eco > 0 && unique > 0 ? Math.ceil(unique / eco) : eco > 0 ? 0 : null };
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
    if (r.regle === 'recommande' && !cible) a.push(['info', r.message || `${sujet} : pense à ${c}`]); });
  if (T.loc && !T.loc.ok) a.push(['bad', T.loc.msg]);
  if (T.achatU && T.pct < CAT.margeCible) a.push(['warn', `Marge de ${Math.round(T.pct)} % : sous ton objectif de ${CAT.margeCible} %`]);
  if (cp.has && cp.forfait) a.push(['info', `Forfait SAV minimum appliqué : ${eur(cp.sav * 3)} par trimestre`]);
  else if (cp.has && (s.volumes.nb < cp.engNb || s.volumes.coul < cp.engCoul)) a.push(['info', `Engagement minimum : ${nf(cp.engNb * 3)} copies noir et ${nf(cp.engCoul * 3)} couleur par trimestre, facturées même si non faites`]);
  const mp = produitMaint(); if (cp.has && mp && !T.L.some(x => x.p.maint)) a.push(['info', `Pense au forfait « ${mp.nom} » : coche-le dans « Contrat de maintenance », un contrat distinct de la location.`]);
  const rc = rachatCalc(s), sol = solde(s);
  if (s.type === 'remplacement' && sol) a.push(['info', `Contrat de location en cours : ${rc.n} échéance${pl(rc.n)} restante${pl(rc.n)}, ${eur(sol)} HT à solder. Pour l'intégrer à ton offre, choisis le type « Rachat de contrat ».`]);
  if (s.type === 'rachat') {
    if (!(s.contrat.loyer > 0)) a.push(['bad', 'Rachat : renseigne le loyer du contrat de location en cours (étape 1).']);
    else if (!rc || rc.n == null) a.push(['bad', "Rachat : indique la fin du contrat de location ou le nombre d'échéances restantes (étape 1)."]);
    else if (sol && rc.bailleur == null) a.push(['info', 'Rachat estimé : demande au bailleur le solde exact, par écrit, pour la date du rachat.']);
  }
  if (s.type === 'reprise' && !T.rep) a.push(['info', 'Reprise : ajoute le matériel repris et sa valeur (étape 1).']);
  if (T.surplus > 0) a.push(['warn', `La reprise dépasse le matériel à payer : ${eur(T.surplus)} HT restent à verser au client.`]);
  if (T.rep) a.push(['info', `Reprise de ${eur(T.rep)} HT déduite de ta marge ; la revente du matériel repris vient en plus.`]);
  if (s.type !== 'creation' && s.actuel.some(x => /analogique/i.test(x.l))) a.push(['info', 'Lignes cuivre : leur fermeture est programmée, bon argument pour migrer maintenant']);
  return a; };
const titre = (s, T) => { const c = C.compte(simId()), n = court(c.nom);
  if (!s.type) return `Simulation pour ${n}`;
  if (!T.actuel || !T.L.length) return `${TYPES_OFFRE[s.type].nom} : ${n}`;
  return T.eco >= 0 ? `${n} économise ${eur(T.eco * 12)} par an` : `Ta proposition coûte ${eur(-T.eco)} de plus par mois`; };

// ---------- Morceaux d'interface ----------
const ICO_A = { bad: 'alerte', warn: 'alerte', info: 'info' };
const alertesHTML = T => T.alertes.length ? T.alertes.map(([k, x]) => `<div class="alerte ${k}">${C.icon(ICO_A[k])}<span>${esc(x)}</span></div>`).join('') : `<div class="alerte ok">${C.icon('check')}<span>Rien à signaler</span></div>`;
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
    T.rach ? ['Rachat inclus', eur(T.rach)] : null, T.rep ? ['Reprise déduite', '−' + eur(T.deduit || T.rep)] : null,
    T.maint ? ['Maintenance', `${eur(T.maint)} par mois`] : null, ["À l'installation", eur(T.unique)],
    cmp ? ['Rentabilisé en', T.retour === null ? '–' : T.retour === 0 ? 'tout de suite' : T.retour + ' mois'] : null].filter(Boolean);
  return `${tete}<dl class="bl">${dl.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
  <div class="mrg int"><div class="mh"><span>Ta marge${T.rep ? ', reprise déduite' : ''}</span><b>${eur(T.margeU)}, ${Math.round(T.pct)} %</b></div><div class="tgt" data-tip="Ton objectif : ${esc(CAT.margeCible)} % sur le prix d'achat" tabindex="0"><i class="${T.pct < CAT.margeCible ? 'lo' : ''}" style="width:${Math.max(0, Math.min(100, T.pct / ((CAT.margeCible || 25) * 2) * 100))}%"></i><em style="left:50%"></em></div><small class="sub">+ ${e2(T.margeR)} par mois sur les abonnements</small></div>
  ${T.alertes.length ? `<button class="alink int" data-simtab="offre" data-goal="alertes">${C.icon('alerte')}${T.alertes.length} point${pl(T.alertes.length)} de vigilance</button>` : ''}
  <button class="btn sm bilan-r" data-offre ${T.L.length ? '' : 'disabled'}>${C.icon('doc')}Voir l'offre</button>`; };
// Bandeau du résultat en bas de l'écran, quand le bilan n'est pas à côté (écran étroit, téléphone) : un appui mène au bilan.
const barreHTML = (s, T) => { const a = T.alertes.filter(x => x[0] !== 'info').length, cmp = T.actuel > 0 && T.L.length > 0;
  return `<button class="sb" data-simbilan aria-label="Voir le bilan détaillé">${cmp ? `<span class="sb-e ${T.eco >= 0 ? '' : 'neg'}"><small>${T.eco >= 0 ? 'Économie client' : 'Surcoût client'}</small><b>${eur(Math.abs(T.eco))} par mois</b></span>` : `<span class="sb-e"><small>Ton offre</small><b>${eur(T.offre)} par mois</b></span>`}`
    + `${T.loc && T.loc.ok ? `<span><small>Loyer</small><b>${eur(T.loc.trim)} par trim.</b></span>` : ''}`
    + `${T.achatU ? `<span class="int ${T.pct < CAT.margeCible ? 'lo' : ''}"><small>Ta marge</small><b>${Math.round(T.pct)} %</b></span>` : ''}`
    + `${a ? `<span class="sb-a int" title="Points de vigilance">${C.icon('alerte')}${a}</span>` : ''}</button>`; };
const sousPV = x => x.paU != null ? `${Math.round(x.taux)} % de marge` : x.p.paliers ? `${e2(x.pvU)} l'unité` : '';
const perTxt = p => p.per === 'mois' ? 'par mois' : p.per === 'trim' ? 'par trimestre' : p.per === 'an' ? 'par an' : '';
const PER_OPT = { mois: 'mois', trim: 'trimestre', an: 'an' };
const prixOpt = (p, o) => { const x = CAT.prixOption(p, o); if (!x) return ''; if (x.inclus) return 'inclus';
  return `${e2(x.pa != null ? x.pa : x.pv || 0)}${x.per ? ' par ' + PER_OPT[x.per] : ''}`; };
// Options d'une ligne : celles choisies, les autres repliées derrière un bouton (un copieur en a souvent une dizaine).
const optionsHTML = (l, p, opts) => { if (!opts.length) return ''; const ouv = !!(S.simOptOuv || {})[l.uid], vis = ouv ? opts : opts.filter(o => l.opts.includes(o)), cache = opts.length - vis.length;
  return `<div class="ln-o">${vis.map(o => { const op = CAT.options[o], on = l.opts.includes(o); return `<button class="ochip" data-lo="${esc(o)}" aria-pressed="${on}">${C.icon(on ? 'check' : 'ajout')}${esc(op.nom)}<small class="int">${prixOpt(p, o)}</small></button>`; }).join('')}`
    + `${cache || ouv ? `<button class="olink" data-lopen aria-expanded="${ouv}">${ouv ? 'Replier les options' : vis.length ? `+ ${cache} autre${cache > 1 ? 's' : ''} option${cache > 1 ? 's' : ''}` : `${C.icon('ajout')}${cache} option${cache > 1 ? 's' : ''} possible${cache > 1 ? 's' : ''}`}</button>` : ''}</div>`; };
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
// Financement : matériel, rachat ajouté, reprise déduite, puis le loyer ou le prix à la commande.
const finInfo = (s, T) => { const l = [T.mat ? ['Matériel', T.mat] : null, T.rach ? ['Rachat du contrat en cours', T.rach] : null, T.deduit ? ['Reprise du matériel', -T.deduit] : null].filter(Boolean);
  const det = l.length > 1 ? l.map(([a, v]) => `<div class="fi"><span>${a}</span><b>${v < 0 ? '−' : ''}${eur(Math.abs(v))}</b></div>`).join('') : '';
  const reste = T.surplus ? `<div class="fi"><span>Reprise restant à verser au client</span><b>${eur(T.surplus)}</b></div>` : '';
  if (s.fin.mode === 'achat') return `${det}<div class="fi tot"><span>Payé à la commande</span><b>${eur(T.base)} HT</b></div>${reste}`;
  if (!T.loc) return det + (T.brut > 0 ? '' : '<p class="empty">Aucun matériel à financer.</p>') + reste;
  if (!T.loc.ok) return `${det}<div class="alerte bad">${C.icon('alerte')}<span>${esc(T.loc.msg)}</span></div>`;
  return `${det}<div class="fi"><span>Montant financé</span><b>${eur(T.base)}</b></div><div class="fi"><span>Tranche ${T.loc.a == null ? 'à partir de ' + nf(T.loc.de) : nf(T.loc.de) + ' à ' + nf(T.loc.a)} €, coefficient</span><b>${T.loc.coef.toLocaleString('fr-FR')} %</b></div><div class="fi tot"><span>Loyer${s.fin.mandat ? `, +${pctF((T.loc.majoration - 1) * 100)} % mandat` : ''}</span><b>${e2(T.loc.trim)} HT par trimestre</b></div><p class="sub">soit ${e2(T.loc.trim * (1 + TVA))} TTC par trimestre</p>${reste}`; };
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
const fdate = d => d ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const notesTTC = (taxe, quoi) => taxe === 'ttc' ? ` Montants ${quoi} saisis TTC, comptés HT (TVA à 20 %).` : '';
const resumeContrat = s => { const k = s.contrat, rc = rachatCalc(s); let t;
  if (!(k.loyer > 0)) t = "Le loyer devient un montant par mois dans « Ce que le client paie aujourd'hui ».";
  else if (!rc || rc.n == null) t = 'Indique la date de fin du contrat de location pour compter les échéances restantes.';
  else if (!rc.n) t = `Plus aucune échéance due au ${fdate(rc.D)} : rien à solder.`;
  else t = `${rc.n} échéance${pl(rc.n)} de ${e2(rc.L)} HT encore due${pl(rc.n)} au ${fdate(rc.D)}, soit ${eur(rc.total)} HT ${s.type === 'rachat' ? 'à racheter (détail ci-dessous)' : 'à solder'}.`;
  return t + notesTTC(k.taxe, 'du contrat de location'); };
const resumeMaint = s => { const k = s.contrat, f = O.lireDate(k.finMaint), a = k.maintenance > 0 || k.cpcNb > 0 || k.cpcCoul > 0;
  const t = !a ? 'Coût des pages (avec les volumes) et forfait deviennent des montants par mois dans « Ce que le client paie aujourd\'hui ».'
    : `${f ? `Fin le ${fdate(f)}. ` : ''}Ce contrat ne fait jamais partie du rachat : il se résilie à part, auprès du prestataire, en respectant son préavis.`;
  return t + notesTTC(k.taxeM, 'du contrat de maintenance'); };
// Remplacement alors qu'il reste des échéances : proposer de basculer en rachat.
const basculeHTML = s => s.type === 'remplacement' && solde(s) ? `<div class="alerte info mt">${C.icon('info')}<span>Il reste ${eur(solde(s))} HT à payer sur ce contrat : pour le solder dans ton offre, passe en rachat de contrat.</span><button class="btn sm" data-settype="rachat">Passer en rachat</button></div>` : '';
const termeOpts = sel => [['a_echoir', "D'avance, en début de période (terme à échoir)"], ['echu', 'En fin de période (terme échu)']].map(([k, l]) => `<option value="${k}" ${k === (sel || 'a_echoir') ? 'selected' : ''}>${l}</option>`).join('');
const vk = x => x == null ? '' : x;
const contratLocHTML = s => { const k = s.contrat, tx = k.taxe === 'ttc' ? 'TTC' : 'HT', bailleurs = [...new Set(Object.values(CAT.location).map(b => b.nom))];
  return `<section class="card" id="simcontrat"><div class="bandh"><h2>Contrat de location en cours</h2><span class="sub">le bailleur qui finance le matériel</span></div>
  <div class="simk">
    <label class="f">Bailleur<input type="text" data-k="bailleur" value="${esc(k.bailleur)}" list="simbail" autocomplete="off" placeholder="Organisme de location"></label>
    <label class="f">Fin du contrat de location<input type="date" data-k="fin" value="${esc(k.fin)}"></label>
    <label class="f">Montants du contrat<select data-k="taxe">${txOpts(k.taxe, true)}</select></label>
    <label class="f">Loyer ${tx}<span class="unit"><input type="number" step="any" min="0" data-k="loyer" value="${vk(k.loyer)}"><i>€</i></span></label>
    <label class="f">Loyer payé<select data-k="perLoyer">${perOpts(k.perLoyer)}</select></label>
    <label class="f">Loyers réglés<select data-k="terme">${termeOpts(k.terme)}</select></label>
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
const rachatDetail = s => { const k = s.contrat, rc = rachatCalc(s), R = s.rachat;
  if (!(k.loyer > 0)) return '<p class="empty">Renseigne le loyer du contrat de location ci-dessus.</p>';
  if (rc.n == null) return '<p class="empty">Indique la fin du contrat de location ci-dessus, ou le nombre d\'échéances restantes.</p>';
  const quand = rc.n > 1 ? `du ${fdate(rc.du)} au ${fdate(rc.au)}` : rc.n ? `le ${fdate(rc.du)}` : '';
  const L = [[`${rc.n} échéance${pl(rc.n)} de ${e2(rc.L)} HT, par ${perMot(k.perLoyer)}${quand ? ', ' + quand : ''}${rc.manuel ? ' (nombre corrigé)' : ''}`, rc.loyers],
    rc.taux > 0 ? [`Actualisation à ${pctF(rc.taux)} % par an`, rc.actu - rc.loyers] : null,
    rc.indem ? [`Indemnité de résiliation : ${pctF(+R.pct)} % des loyers restants`, rc.indem] : null,
    rc.frais ? ['Frais de résiliation', rc.frais] : null, rc.vr ? ["Valeur résiduelle (option d'achat)", rc.vr] : null].filter(Boolean);
  const ecart = rc.bailleur != null ? rc.bailleur - rc.estime : 0;
  return `<table class="rach"><tbody>${L.map(([l, v]) => `<tr><td>${esc(l)}</td><td class="num">${v < 0 ? '−' : ''}${e2(Math.abs(v))}</td></tr>`).join('')}
    <tr class="tot${rc.bailleur != null ? ' barre' : ''}"><td>Rachat estimé au ${fdate(rc.D)}</td><td class="num">${e2(rc.estime)} HT</td></tr>
    ${rc.bailleur != null ? `<tr class="tot"><td>Solde écrit du bailleur, retenu${Math.abs(ecart) >= 0.01 ? ` (${ecart > 0 ? '+' : '−'}${e2(Math.abs(ecart))} par rapport à l'estimation)` : ''}</td><td class="num">${e2(rc.bailleur)} HT</td></tr>` : ''}
    <tr class="ttc"><td>Soit, TVA à 20 % comprise</td><td class="num">${e2(rc.total * (1 + TVA))} TTC</td></tr></tbody></table>
    ${rc.dates.length ? `<details class="rach-dates"><summary>${rc.manuel ? `Les ${rc.n} échéances, une par ${perMot(k.perLoyer)} à partir du rachat` : `Voir les ${rc.n} date${pl(rc.n)} d'échéance`}</summary><ol>${rc.dates.map(d => `<li>${fdate(d)}</li>`).join('')}</ol></details>` : ''}
    <p class="sub mt">${rc.total > 0 ? `Le rachat ${s.fin.mode === 'achat' ? 'est payé à la commande, avec le matériel' : 'entre dans le montant financé par la nouvelle location'} : ${eur(rc.total)} HT.` : 'Rien à racheter à cette date.'}</p>`; };
const AIDE_RACHAT = `<details class="aide"><summary>${'{{i}}'}Comment le rachat est calculé</summary><dl>
  <dt>Ce que l'on rachète</dt><dd>Seulement le contrat de location : le bailleur qui finance le matériel. Le contrat de maintenance est distinct ; il n'entre jamais dans le rachat et se résilie à part, auprès du prestataire, en respectant son préavis.</dd>
  <dt>Échéances restantes</dt><dd>Les loyers encore dus à la date du rachat. Elles se comptent à rebours depuis la fin du contrat : la dernière période se termine le jour de fin. Une échéance qui tombe le jour même du rachat est due. Si le décompte ne correspond pas à l'échéancier du bailleur, corrige le nombre.</dd>
  <dt>Terme à échoir ou échu</dt><dd>À échoir : chaque loyer se paie au début de sa période, celui de la période en cours est donc déjà réglé. Échu : il se paie à la fin, la période en cours reste due. Le contrat ou l'échéancier le précise.</dd>
  <dt>Indemnité de résiliation</dt><dd>Pourcentage des loyers restants que certains bailleurs facturent en cas de sortie anticipée (conditions générales, article « résiliation »).</dd>
  <dt>Frais de résiliation</dt><dd>Frais fixes de dossier ou de sortie demandés par le bailleur.</dd>
  <dt>Valeur résiduelle</dt><dd>Prix de l'option d'achat ou valeur finale prévue au contrat, à payer pour solder le matériel.</dd>
  <dt>Actualisation</dt><dd>Certains bailleurs escomptent les loyers futurs à un taux annuel : chaque loyer est ramené à sa valeur à la date du rachat. Laisse vide si le contrat ne le prévoit pas.</dd>
  <dt>Solde écrit du bailleur</dt><dd>Le montant qui fait foi est celui que le bailleur donne par écrit pour une date de rachat précise. Demande-le avant de signer : saisi ici, il remplace l'estimation.</dd>
  <dt>Montants</dt><dd>Tout est compté hors taxes ; la TVA à 20 % est indiquée pour information.</dd></dl></details>`;
const rachatHTML = s => { const R = s.rachat, rc = rachatCalc(s), z = x => x == null || x === '' || x === 0 ? '' : x;
  return `<section class="card" id="simrachat"><div class="bandh"><h2>Calcul du rachat</h2><span class="sub">location seulement, la maintenance se résilie à part</span></div>
  <div class="simk">
    <label class="f">Date du rachat<input type="date" data-r="date" value="${esc(R.date || '')}"><small class="sub">${R.date ? 'date prévue de la reprise du contrat' : `vide : le ${fdate(dateRachat(s))}`}</small></label>
    <label class="f">Échéances restantes<input type="number" min="0" step="1" data-r="n" value="${z(R.n)}" placeholder="${rc && rc.auto != null ? rc.auto : ''}"><small class="sub">${rc && rc.auto != null ? `calculées : ${rc.auto}, à corriger si besoin` : 'à saisir sans date de fin'}</small></label>
    <label class="f">Indemnité de résiliation<span class="unit"><input type="number" min="0" step="any" data-r="pct" value="${z(R.pct)}" placeholder="0"><i>%</i></span><small class="sub">des loyers restants</small></label>
    <label class="f">Frais de résiliation HT<span class="unit"><input type="number" min="0" step="any" data-r="frais" value="${z(R.frais)}" placeholder="0"><i>€</i></span></label>
    <label class="f">Valeur résiduelle HT<span class="unit"><input type="number" min="0" step="any" data-r="vr" value="${z(R.vr)}" placeholder="0"><i>€</i></span><small class="sub">option d'achat en fin de contrat</small></label>
    <label class="f">Actualisation<span class="unit"><input type="number" min="0" step="any" data-r="taux" value="${z(R.taux)}" placeholder="0"><i>% par an</i></span><small class="sub">si le contrat la prévoit</small></label>
    <label class="f">Solde écrit du bailleur HT<span class="unit"><input type="number" min="0" step="any" data-r="montant" value="${z(R.montant)}"><i>€</i></span><small class="sub">remplace l'estimation</small></label>
  </div>
  <div id="rachdet" class="mt">${rachatDetail(s)}</div>
  ${AIDE_RACHAT.replace('{{i}}', C.icon('info'))}</section>`; };

// ---------- Reprise du matériel ----------
const repriseHTML = s => `<section class="card flush" id="simreprise"><div class="bandh pad"><h2>Matériel repris</h2><b id="reptot">${eur(repriseTotal(s))} HT</b></div>
  ${s.reprise.length ? `<div class="reps">${s.reprise.map(x => `<div class="al rep"><input type="text" value="${esc(x.l)}" data-repl="${esc(x.id)}" aria-label="Matériel repris"><span class="unit q"><input type="number" min="1" step="1" value="${x.q || 1}" data-repq="${esc(x.id)}" aria-label="Quantité : ${esc(x.l)}"><i>×</i></span><span class="unit"><input type="number" step="any" min="0" value="${x.v}" data-repv="${esc(x.id)}" aria-label="Valeur de reprise unitaire HT : ${esc(x.l)}"><i>€ HT</i></span><button class="btn sm ico ghost" data-repdel="${esc(x.id)}" aria-label="Retirer ${esc(x.l)}">${C.icon('trash')}</button></div>`).join('')}</div>` : '<p class="empty pad">Ajoute chaque matériel repris et sa valeur de reprise, hors taxes.</p>'}
  <div class="addl pad"><select id="repm" aria-label="Métier">${C.METIERS.map(m => `<option ${m === (S.simRepMet || 'Copieurs') ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select><input type="text" id="repl" placeholder="Matériel repris (marque, modèle)" aria-label="Matériel repris"><span class="unit q"><input type="number" id="repq" min="1" step="1" value="1" aria-label="Quantité"><i>×</i></span><span class="unit"><input type="number" id="repv" step="any" min="0" placeholder="0" aria-label="Valeur de reprise unitaire HT"><i>€ HT</i></span><button class="btn" id="repadd">${C.icon('ajout')}Ajouter</button></div>
  <details class="aide pad"><summary>${C.icon('info')}Comment la reprise est comptée</summary><dl>
    <dt>Déduction</dt><dd>La valeur de reprise est déduite du prix du nouveau matériel : du montant financé en location, du prix à la commande en achat. Si elle le dépasse, le reste est à verser au client.</dd>
    <dt>Ta marge</dt><dd>La reprise vient en déduction de ta marge ; la revente éventuelle du matériel repris vient en plus.</dd>
    <dt>Propriété</dt><dd>Le client doit être propriétaire du matériel (facture d'achat). Un matériel loué appartient au bailleur : c'est alors un rachat de contrat.</dd></dl></details></section>`;

// ---------- Étape 1 : selon le type d'offre ----------
const vueActuel = (s, T) => { const imp = S.simImport, ici = imp && imp.id === simId() ? imp : null, n = ici ? (ici.attente || []).length + (ici.nom ? 1 : 0) : 0;
  const docs = `<section class="card"><div class="bandh"><h2>Documents du client</h2><span class="sub">${s.type === 'rachat' ? 'contrat de location, échéancier, factures' : s.type === 'reprise' ? "factures d'achat, contrats en cours" : 'factures et contrats'} : lus par l'IA, vérifiés par toi</span></div>
    <div class="docs">${s.docs.map(docHTML).join('')}${lectureHTML(ici)}
      <button class="doc add" id="simfile" ${imp ? 'disabled' : ''}>${C.icon('upload')}<span class="t"><b>${imp ? (n > 1 ? `Lecture en cours : ${n} documents` : 'Lecture en cours') : 'Lire des factures ou des contrats'}</b><small>Un ou plusieurs fichiers, PDF ou photos : les montants te sont proposés, tu les vérifies</small></span></button></div></section>`;
  const paie = `<section class="card flush"><div class="bandh pad"><h2>${s.type === 'reprise' ? "Ce que le client paie encore aujourd'hui" : "Ce que le client paie aujourd'hui"}</h2><b id="actot">${eur(T.actuel)} HT par mois</b></div>
    ${s.type === 'reprise' ? '<p class="sub pad">Facultatif : pour comparer ce qu\'il paie encore (maintenance, abonnements) à ton offre.</p>' : ''}
    <div id="aclignes">${actuelHTML(s)}</div>
    <div class="addl pad"><select id="nm" aria-label="Métier">${C.METIERS.map(m => `<option ${m === S.simMet ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select><input type="text" id="nl" placeholder="Ce qui est facturé" aria-label="Libellé"><span class="unit"><input type="number" id="nv" step="any" min="0" placeholder="0" aria-label="Montant"><i>€</i></span><select id="ntx" class="tx" aria-label="Montant hors taxes ou toutes taxes comprises">${txOpts(S.simTx || 'ht')}</select><select id="np" aria-label="Montant payé">${perOpts(S.simPer || 'mois')}</select><button class="btn" id="addact">${C.icon('ajout')}Ajouter</button></div></section>`;
  const suite = '<div class="acts end"><button class="btn pri" data-simtab="offre">Préparer la proposition ' + C.icon('fleche') + '</button></div>';
  if (s.type === 'rachat') return docs + contratLocHTML(s) + rachatHTML(s) + maintHTML(s) + paie + suite;
  if (s.type === 'reprise') return repriseHTML(s) + docs + paie + maintHTML(s) + suite;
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
const vueOffre = (s, T) => { const b = CAT.location[s.fin.bailleur], maj = b ? b.majoration || CAT.majoration : CAT.majoration, fin = T.mat > 0 || T.rach > 0 || T.rep > 0, mt = maintPropHTML(s, T);
  return `${s.retirees && s.retirees.length ? `<div class="alerte warn">${C.icon('alerte')}<span>${s.retirees.length > 1 ? `${s.retirees.length} produits ne sont plus` : 'Un produit n\'est plus'} au catalogue, retiré${pl(s.retirees.length)} de la proposition : ${esc(s.retirees.join(', '))}.</span></div>` : ''}
  <section class="card flush"><div class="bandh pad"><h2>Ta proposition</h2><button class="btn sm" id="catalogue">${C.icon('search')}Chercher un produit</button></div>
    ${C.METIERS.map(m => { const L = ranger(T.L.filter(x => x.m === m)), f = familleDe(m), a = T.comp.find(x => x.m === m), act = a ? a.act : 0; if (!f && !L.length) return '';
      return `<div class="grp-m${L.length ? '' : ' vide'}" data-grp="${esc(m)}"><div class="grp-h"><span class="met ${C.mc(m)}">${esc(m)}</span><span class="gst">${L.length ? sousTotal(T, m) : act ? `${eur(act)} par mois aujourd'hui, gardé tel quel` : 'rien de proposé'}</span>${f ? `<button class="btn sm${L.length ? ' ghost' : ''}" data-catouvre="${esc(f)}" aria-label="${L.length ? 'Ajouter' : 'Proposer'} : ${esc(m)}">${C.icon('ajout')}${L.length ? 'Ajouter' : 'Proposer'}</button>` : ''}</div>${lignesMetier(L)}</div>`; }).join('')}</section>
  ${fin || mt ? `<div class="grid${fin && mt ? ' g2' : ''}">` : ''}${fin ? `<section class="card"><div class="bandh"><h2>Financement du matériel</h2><div class="seg" role="radiogroup" aria-label="Mode de financement">${[['loc', 'Location'], ['achat', 'Achat']].map(([k, l]) => `<button role="radio" aria-checked="${s.fin.mode === k}" data-finmode="${k}">${l}</button>`).join('')}</div></div>
      ${s.fin.mode === 'loc' && b ? `<label class="f">Bailleur<select data-fin="bailleur">${Object.entries(CAT.location).map(([k, v]) => `<option value="${esc(k)}" ${k === s.fin.bailleur ? 'selected' : ''}>${esc(v.nom)}</option>`).join('')}</select></label>
      <div class="f mt"><span>Durée</span><div class="chips">${(CAT.durees || []).map(d => `<button class="chip" data-duree="${d}" aria-pressed="${d === s.fin.duree}" ${b.durees[d] ? '' : `disabled data-tip="${esc(b.nom)} ne finance pas sur ${d} trimestres"`}>${d} trim.</button>`).join('')}</div></div>
      <label class="check mt"><input type="checkbox" data-fin="mandat" ${s.fin.mandat ? 'checked' : ''}> Mandat administratif ou virement (+${pctF((maj - 1) * 100)} %)</label>` : ''}
      <div id="fininfo" class="mt">${finInfo(s, T)}</div></section>` : ''}${mt}${fin || mt ? '</div>' : ''}
  <section class="card int" id="alertes"><div class="bandh"><h2>Points de vigilance</h2></div><div id="alertes-l" class="alertes">${alertesHTML(T)}</div></section>
  <div class="acts end"><button class="btn pri" data-simtab="fin">${T.actuel > 0 ? "Voir le comparatif et l'offre" : "Voir l'offre"} ${C.icon('fleche')}</button></div>`; };

// ---------- Étape 3 : comparatif (s'il y a une dépense actuelle) et offre ----------
const affaire = s => s.oppId && St() && St().pret && (St().ligne('opportunites', s.oppId) || {}).deleted_at == null && St().ligne('opportunites', s.oppId);
const chiffresOffre = (s, T) => [['Par mois', `${eur(T.offre)} HT`, `soit ${eur(T.offre * (1 + TVA))} TTC`],
  T.loc && T.loc.ok ? ['Loyer', `${e2(T.loc.trim)} HT`, `par trimestre, sur ${s.fin.duree} trimestres`] : null,
  T.maint ? ['Maintenance', `${eur(T.maint)} HT`, 'par mois, contrat distinct'] : null,
  T.unique > 0 ? ["À l'installation", `${eur(T.unique)} HT`, 'une fois'] : null,
  T.actuel > 0 ? [T.eco >= 0 ? 'Économie' : 'Surcoût', eur(Math.abs(T.eco) * 12), 'HT par an'] : null].filter(Boolean);
const logoRegle = () => !!(C.pilotage && C.pilotage.logo && C.pilotage.logo());
const logoAvis = () => logoRegle() || C.estDemo() ? '' : C.isAdmin()
  ? `<div class="alerte info mt">${C.icon('info')}<span>Ton logo n'est pas encore réglé : il s'affichera en tête de l'offre et des documents remis au client.</span><button class="btn sm" id="oflogo">${C.icon('import')}Ajouter le logo</button><input type="file" id="oflogofile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></div>`
  : `<div class="alerte info mt">${C.icon('info')}<span>Le logo de ta société n'est pas encore réglé : demande à ton administrateur de l'ajouter dans Administration.</span></div>`;
const vueFin = (s, T) => { const cmp = T.actuel > 0 && T.L.length > 0;
  return `${cmp ? `<section class="card"><div class="bandh"><h2>Par métier, chaque mois</h2><button class="btn sm ghost twinb" data-twin="fig-db" aria-pressed="false">${C.icon('filtre')}Tableau</button></div>
    <div class="legend"><span><i class="dot-a"></i>Aujourd'hui</span><span><i class="dot-b"></i>Proposition</span></div>
    <div class="fig" id="fig-db" style="height:${T.comp.length * 52 + 40}px"><svg role="img" aria-label="Dépense mensuelle par métier, aujourd'hui et avec la proposition"></svg></div>
    <div class="scroll twin" id="t-fig-db" hidden><table><thead><tr><th>Métier</th><th class="num">Aujourd'hui</th><th class="num">Proposition</th><th class="num">Écart</th></tr></thead><tbody>${T.comp.map(x => `<tr><td>${esc(x.m)}</td><td class="num">${e2(x.act)}</td><td class="num">${e2(x.prop)}</td><td class="num">${e2(x.prop - x.act)}</td></tr>`).join('')}</tbody></table></div></section>
  <section class="card"><div class="bandh"><h2>${T.eco > 0 ? (T.retour ? `Rentabilisé au ${T.retour}${T.retour === 1 ? 'er' : 'e'} mois, puis ${eur(T.eco)} gagnés chaque mois` : `${eur(T.eco)} gagnés dès le premier mois`) : 'Pas d\'économie avec cette proposition'}</h2></div>
    <div class="fig h240" id="fig-cumul"><svg role="img" aria-label="Économie cumulée pour le client sur la durée du contrat"></svg></div></section>` : ''}
  <section class="card" id="simoffre"><div class="bandh"><h2>Ton offre</h2><span class="sub">${esc(TYPES_OFFRE[s.type].nom)}</span></div>
    ${T.L.length ? `<div class="ofk">${chiffresOffre(s, T).map(([k, v, sub]) => `<div><small>${k}</small><b>${v}</b><small>${sub}</small></div>`).join('')}</div>` : '<p class="empty">Ajoute des produits dans « Ta proposition » pour générer l\'offre.</p>'}
    ${logoAvis()}
    <div class="acts"><button class="btn pri" data-offre ${T.L.length ? '' : 'disabled'}>${C.icon('doc')}Voir et imprimer l'offre</button><button class="btn" id="envoimail" ${T.L.length ? '' : 'disabled'}>${C.icon('mail')}Envoyer par email</button><button class="btn" id="creeraff" ${s.lignes.length ? '' : 'disabled'}>${C.icon('pipeline')}${affaire(s) ? 'Mettre à jour l\'affaire' : 'Créer l\'affaire'}</button></div></section>`; };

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
const valeurOnglet = (s, T, k) => k === 'actuel' ? (s.type === 'rachat' ? `${eur(T.rach)} à racheter` : s.type === 'reprise' ? `${eur(T.rep)} repris` : `${eur(T.actuel)} par mois`)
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
  if (!id) return `<div class="head"><div><h1 id="simh1">Simulateur</h1><p class="sub">Pour quel client ? Tu choisiras ensuite le type d'offre : nouvel équipement, remplacement, rachat de contrat ou reprise.</p></div></div><section class="card flush sc-page">${choixHTML()}</section>`;
  const s = sim(), T = totaux(s), c = C.compte(id), ty = TYPES_OFFRE[s.type];
  const tete = `<div class="head simhead"><div class="simhd"><h1 id="simh1">${esc(titre(s, T))}</h1><div class="simhp"><button class="simqui" id="simqui" aria-haspopup="dialog" aria-label="Changer de client, actuellement ${esc(c.nom)}"><span class="sq-ic">${icoCompte(c)}</span><span class="t"><b>${esc(c.nom)}</b><small>${esc(quiTxt(c))}</small></span><span class="sq-ch">Changer</span></button>
    ${ty ? `<button class="simqui simtype" id="simtype" aria-haspopup="dialog" aria-label="Changer le type d'offre, actuellement ${esc(ty.nom)}"><span class="sq-ic">${C.icon(ty.ico)}</span><span class="t"><small>Type d'offre</small><b>${esc(ty.nom)}</b></span><span class="sq-ch">Changer</span></button>` : ''}
    <button class="btn sm ghost" data-simfiche="${esc(id)}">Fiche</button> ${pastilles(s)}</div></div>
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
  set('#fininfo', finInfo(s, T)); set('#copinfo', copInfo(s, T)); set('#alertes-l', alertesHTML(T));
  const at = C.$('#actot'); if (at) at.textContent = eur(T.actuel) + ' HT par mois';
  const rt = C.$('#reptot'); if (rt) rt.textContent = eur(repriseTotal(s)) + ' HT';
  const rd = C.$('#rachdet'); if (rd) { const ouvert = !!rd.querySelector('details[open]'); rd.innerHTML = rachatDetail(s); if (ouvert) { const d = rd.querySelector('details'); if (d) d.open = true; } }
  if (s.tab === 'fin' && C.$('#fig-db')) { C.fig('fig-db', drawDB); C.fig('fig-cumul', drawCumul); } };
// Lignes calculées des contrats : la liste est redessinée (le curseur est dans une carte de contrat).
const majContrat = s => { syncContrat(s); const el = C.$('#aclignes'); if (el) el.innerHTML = actuelHTML(s); const r = C.$('#simkres'); if (r) r.textContent = resumeContrat(s);
  const m = C.$('#simmres'); if (m) m.textContent = resumeMaint(s); const b = C.$('#simkbasc'); if (b) b.innerHTML = basculeHTML(s); maj(); };
const redessiner = focusSel => { if (!C.$('#view #bilan')) return; const y = window.scrollY; C.render(); window.scrollTo(0, y); if (focusSel) { const f = C.$(focusSel); if (f) f.focus(); } };

// ---------- Catalogue ----------
// Catalogues constructeurs : des milliers de produits. Au-delà de 150 produits, une famille montre ses groupes repliés
// (puces avec leur nombre) ; un groupe ouvert montre ses 40 premiers produits (« Afficher les N autres »).
// Une recherche (nom, description, groupe ou référence) montre 120 résultats au plus.
const CAT_MAX = 40, CAT_MAX_Q = 120, CAT_REPLI = 150, catTextes = new WeakMap();
const catTexte = p => { let t = catTextes.get(p); if (t == null) { t = O.norm(`${p.nom} ${p.d} ${p.g} ${p.reference || ''}`); catTextes.set(p, t); } return t; };
const catLigne = p => { const n = (S.catAj || {})[p.id] || 0;
  const prix = p.pa != null ? `<small>achat</small>${e2(p.pa)}` : p.paliersPa ? `<small>achat dès</small>${e2(p.paliersPa[p.paliersPa.length - 1][1])}` : p.paliers ? `<small>dès</small>${e2(p.paliers[p.paliers.length - 1][1])}` : `<small>tarif</small>${e2(p.pv || 0)}`;
  const no = (p.opts || []).filter(o => CAT.options[o]).length;
  return `<div class="catr"><div class="t"><b>${esc(p.nom)}</b><small>${esc(p.d)}${no ? ` · ${no} option${no > 1 ? 's' : ''} au choix` : ''}</small></div><span class="catp">${prix}${p.per !== 'u' ? `<small>${perTxt(p)}</small>` : ''}</span><button class="btn sm ${n ? '' : 'pri'}" data-catadd="${esc(p.id)}">${n ? `${C.icon('check')}Ajouté${n > 1 ? ' ×' + n : ''}` : `${C.icon('ajout')}Ajouter`}</button></div>`; };
const catListe = () => { const q = O.norm((S.catQ || '').trim()), f = S.catF || 'copieurs', ouv = S.catOuv || {};
  const l = CAT.produits.filter(p => q ? catTexte(p).includes(q) : p.f === f);
  if (!l.length) return `<p class="empty">${q ? 'Aucun produit ne correspond.' : 'Aucun produit dans cette famille.'}</p>`;
  const trop = q && l.length > CAT_MAX_Q, vus = trop ? l.slice(0, CAT_MAX_Q) : l, grp = new Map();
  vus.forEach(p => { if (!grp.has(p.g)) grp.set(p.g, []); grp.get(p.g).push(p); });
  const replie = !q && l.length > CAT_REPLI, fermes = replie ? [...grp].filter(([g]) => !ouv[g]) : [];
  return (trop ? `<p class="sub">${l.length} produits trouvés : les ${CAT_MAX_Q} premiers sont affichés, précise ta recherche.</p>` : '')
    + [...grp].filter(([g]) => !replie || ouv[g]).map(([g, lg]) => { const tout = q || ouv[g] === 'tout' || lg.length <= CAT_MAX + 5;
      return `<h3>${esc(g)}${lg.length > 1 ? ` <small>${lg.length}</small>` : ''}</h3>${(tout ? lg : lg.slice(0, CAT_MAX)).map(catLigne).join('')}${tout ? '' : `<button class="btn sm" data-catplus="${esc(g)}" data-tout="1">${C.icon('ajout')}Afficher les ${lg.length - CAT_MAX} autres</button>`}`; }).join('')
    + (fermes.length ? `<p class="sub">${l.length} produits : choisis un groupe ou cherche un nom, une référence.</p><div class="chips" role="group" aria-label="Groupes">${fermes.map(([g, lg]) => `<button class="chip" data-catplus="${esc(g)}">${esc(g)} <small>${lg.length}</small></button>`).join('')}</div>` : ''); };
const catalogue = f => { S.catAj = {}; S.catOuv = {}; if (f) { S.catF = f; S.catQ = ''; } C.modal(`<h2>Ajouter au devis</h2>${!C.estDemo() && CAT.source === 'exemple' ? '<p class="sub">Prix d\'exemple : les tarifs de l\'équipe n\'ont pas encore été importés.</p>' : ''}<div class="catbar"><span class="search-in">${C.icon('search')}<input type="search" id="catq" placeholder="P550, casque, fibre, Microsoft 365…" value="${esc(S.catQ || '')}" aria-label="Rechercher dans le catalogue" autocomplete="off"></span>
  <div class="chips" role="group" aria-label="Familles">${CAT.familles.map(([k, l]) => `<button class="chip" data-catf="${esc(k)}" aria-pressed="${(S.catF || 'copieurs') === k && !S.catQ}">${esc(l)}</button>`).join('')}</div></div><div class="catlist${S.simCli ? ' cli' : ''}" id="catlist">${catListe()}</div>
  <div class="acts end"><button class="btn pri" data-close>Terminé</button></div>`, true); };

// ---------- Offre remise au client (sans prix d'achat ni marge) ----------
const param = k => { try { const st = St(), l = st && st.pret ? st.ligne('parametres', k) : null; return l && !l.deleted_at && l.valeur && typeof l.valeur === 'object' ? l.valeur : null; } catch (e) { return null; } };
const OBJETS = {
  creation: ["Proposition d'équipement", c => `Suite à notre échange, nous avons le plaisir de vous adresser notre proposition pour l'équipement de ${esc(c.nom)}.`],
  remplacement: ['Proposition de remplacement de vos équipements et abonnements', () => 'Établie à partir de vos factures et contrats actuels, cette proposition compare ce que vous payez aujourd\'hui avec notre offre.'],
  rachat: ['Proposition avec rachat de votre contrat de location en cours', (c, s) => `Nous soldons votre contrat de location actuel${s.contrat.bailleur ? ` auprès de ${esc(s.contrat.bailleur)}` : ''} et intégrons ce rachat à notre offre : vous n'avez plus qu'un seul contrat de location.`],
  reprise: ['Proposition avec reprise de votre matériel', () => 'Nous reprenons votre matériel actuel ; sa valeur vient en déduction du prix de notre offre.']
};
const nomLigne = x => `${esc(x.p.nom)}${x.l.opts.length ? `<small>${x.l.opts.map(o => esc((CAT.options[o] || {}).nom || '')).filter(Boolean).join(', ')}</small>` : ''}`;
const tab = (tete, lignes, pied) => `<table class="rtab"><thead><tr>${tete.map((h, i) => `<th${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${lignes.map(r => `<tr>${r.map((v, i) => `<td${i ? ' class="num"' : ''}>${v}</td>`).join('')}</tr>`).join('')}${pied ? `<tr class="rtot">${pied.map((v, i) => `<td${i ? ' class="num"' : ''}>${v}</td>`).join('')}</tr>` : ''}</tbody></table>`;
const papierOffre = (c, s, T) => {
  const loc = s.fin.mode === 'loc', cmp = T.actuel > 0 && T.L.length > 0, me = C.me(), ag = param('agence') || {}, k0 = (c.contacts || [])[0];
  const now = new Date(), val = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30), ref = `OF-${O.jourISO(now).replace(/-/g, '')}-${String(s.rowId).replace(/[^0-9a-z]/gi, '').slice(0, 4).toUpperCase()}`;
  const [objet, intro] = OBJETS[s.type] || OBJETS.creation;
  const mat = T.L.filter(x => x.per === 'u' && x.p.fin), abo = T.L.filter(x => x.per !== 'u' && !x.p.maint), maintL = T.L.filter(x => x.p.maint), mes = T.L.filter(x => x.per === 'u' && !x.p.fin);
  const optsMois = T.L.filter(x => x.per === 'u' && x.rec.length).map(x => [`Options mensuelles : ${esc(x.p.nom)}`, x.rec.reduce((t, r) => t + CAT.parMois(r.pv, r.per), 0)]);
  const fasL = T.L.filter(x => x.fas).map(x => [`Frais d'accès : ${esc(x.p.nom)}`, x.fas.pv]);
  const rc = T.rach ? rachatCalc(s) : null, unique = T.unique + T.surplus;
  const fig = chiffresOffre(s, T);
  const qte = x => x.l.q > 1 ? x.l.q : 1;
  return `<div class="paper rapport offre">
  <div class="of-h"><div class="of-logo">${C.logoHTML ? C.logoHTML() : ''}</div><div class="of-ref"><b>Proposition commerciale</b><span>N° ${esc(ref)}</span><span>Le ${esc(C.fdate(now))}</span><span>Valable jusqu'au ${esc(C.fdate(val))}</span></div></div>
  ${!C.estDemo() && CAT.source === 'exemple' ? '<p class="rpied"><b>Prix du catalogue d\'exemple : document de test, à ne pas remettre à un client.</b></p>' : ''}
  <div class="of-parties"><div><small>Votre interlocuteur</small><b>${esc(me.nom)}</b>${ag.nom ? `<span>${esc(ag.nom)}</span>` : ''}${ag.adresse || ag.ville ? `<span>${esc([ag.adresse, [ag.cp, ag.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '))}</span>` : ''}${me.email ? `<span>${esc(me.email)}</span>` : ''}${me.tel ? `<span>${esc(me.tel)}</span>` : ''}</div>
    <div><small>Destinataire</small><b>${esc(c.nom)}</b>${c.adresse ? `<span>${esc(c.adresse)}</span>` : c.ville ? `<span>${esc(c.ville)}</span>` : ''}${k0 ? `<span>À l'attention de ${esc(k0.nom)}${k0.fonction ? `, ${esc(k0.fonction)}` : ''}</span>` : ''}</div></div>
  <h3 class="rt">${objet}</h3>
  <p class="of-intro">${intro(c, s)}</p>
  <div class="of-k">${fig.map(([k, v, sub]) => `<div><small>${k}</small><b>${v}</b><small>${sub}</small></div>`).join('')}</div>
  ${cmp ? `<h4 class="of-s">Ce que vous payez aujourd'hui et avec notre offre</h4>${tab(['Poste, par mois HT', "Aujourd'hui", 'Avec notre offre', 'Écart'], T.comp.map(x => [esc(x.m), e2(x.act), e2(x.prop), x.change ? e2(x.prop - x.act) : 'inchangé']), ['Total par mois HT', e2(T.actuel), e2(T.propose), e2(T.propose - T.actuel)])}
    <p class="of-n">Soit ${eur(Math.abs(T.eco) * 12)} HT ${T.eco >= 0 ? "d'économies" : 'de plus'} par an (${eur(Math.abs(T.eco) * 12 * (1 + TVA))} TTC).</p>` : ''}
  ${mat.length ? `<h4 class="of-s">Le matériel${loc ? ' en location' : ''}</h4>${loc ? tab(['Désignation', 'Quantité'], mat.map(x => [nomLigne(x), qte(x)])) : tab(['Désignation', 'Quantité', 'Prix HT'], mat.map(x => [nomLigne(x), qte(x), e2(x.total)]), ['Total HT', '', e2(T.mat)])}` : ''}
  ${rc ? `<h4 class="of-s">Rachat de votre contrat de location</h4><p>Nous rachetons le solde de votre contrat de location${s.contrat.bailleur ? ` (${esc(s.contrat.bailleur)})` : ''} : <b>${e2(T.rach)} HT</b>, ${rc.bailleur != null ? 'montant communiqué par votre bailleur' : `estimé au ${esc(fdate(rc.D))} (${rc.n} échéance${pl(rc.n)} restante${pl(rc.n)})`}, ${loc ? 'intégré au financement de la nouvelle location' : 'réglé à la commande'}. Votre contrat de maintenance actuel est distinct : il se résilie séparément, selon son préavis.</p>` : ''}
  ${T.rep ? `<h4 class="of-s">Reprise de votre matériel</h4>${tab(['Matériel repris', 'Quantité', 'Valeur HT'], s.reprise.map(x => [esc(x.l), Math.max(1, +x.q || 1), '−' + e2((+x.v || 0) * Math.max(1, +x.q || 1))]), ['Total de la reprise', '', '−' + e2(T.rep)])}${T.surplus ? `<p class="of-n">La reprise dépasse le prix du matériel : ${e2(T.surplus)} HT vous seront versés.</p>` : ''}` : ''}
  ${T.brut > 0 ? `<h4 class="of-s">Financement</h4><p>${loc && T.loc && T.loc.ok ? `Location sur ${s.fin.duree} trimestres (${s.fin.duree * 3} mois) : <b>${e2(T.loc.trim)} HT par trimestre</b>, soit ${e2(T.loc.trim * (1 + TVA))} TTC. Montant financé : ${e2(T.base)} HT${T.rach || T.deduit ? ` (matériel${T.rach ? ', rachat compris' : ''}${T.deduit ? ', reprise déduite' : ''})` : ''}.` : loc ? 'Location : loyer à confirmer.' : `Achat : <b>${e2(T.base)} HT</b> à la commande, soit ${e2(T.base * (1 + TVA))} TTC${T.rach || T.deduit ? ` (matériel${T.rach ? ', rachat compris' : ''}${T.deduit ? ', reprise déduite' : ''})` : ''}.`}</p>` : ''}
  ${abo.length || optsMois.length ? `<h4 class="of-s">Abonnements et services</h4>${tab(['Désignation', 'Quantité', 'Par mois HT'], [...abo.map(x => [nomLigne(x), qte(x), e2(recM(x))]), ...optsMois.map(([l, v]) => [l, '', e2(v)])])}` : ''}
  ${T.maint ? `<h4 class="of-s">Maintenance : un contrat distinct de la location</h4>${tab(['Prestation', 'Par mois HT'], [...maintL.map(x => [`${x.l.q > 1 ? x.l.q + ' × ' : ''}${esc(x.p.nom)}`, e2(recM(x))]), ...(T.cp.has ? [[`Pages imprimées : ${cpcF(s.cpc.nb)} HT la page noir, ${cpcF(s.cpc.coul)} HT la page couleur, sur ${nf(T.cp.fNb)} pages noir et ${nf(T.cp.fCoul)} couleur par mois${T.cp.forfait ? ' (forfait minimum)' : ''}`, e2(T.cp.total)]] : [])], ['Maintenance estimée par mois HT', e2(T.maint)])}<p class="of-n">Les pages sont facturées au réel, selon les compteurs.</p>` : ''}
  ${mes.length || fasL.length ? `<h4 class="of-s">Mise en service</h4>${tab(['Désignation', 'Une fois HT'], [...mes.map(x => [nomLigne(x), e2(x.total)]), ...fasL.map(([l, v]) => [l, e2(v)])])}` : ''}
  <h4 class="of-s">Récapitulatif</h4>${tab(['', 'HT', 'TVA 20 %', 'TTC'], [['Par mois', e2(T.offre), e2(T.offre * TVA), e2(T.offre * (1 + TVA))], ...(loc && T.loc && T.loc.ok ? [['Dont loyer, par trimestre', e2(T.loc.trim), e2(T.loc.trim * TVA), e2(T.loc.trim * (1 + TVA))]] : []), ...(unique > 0 ? [["À l'installation", e2(unique), e2(unique * TVA), e2(unique * (1 + TVA))]] : []), ...(T.surplus ? [['Reprise versée au client', '−' + e2(T.surplus), '', '']] : [])])}
  <div class="of-cond"><b>Conditions</b><ul><li>Prix en euros hors taxes, TVA au taux en vigueur (20 %) en sus.</li><li>Offre valable 30 jours, jusqu'au ${esc(C.fdate(val))}.</li>${loc && T.brut > 0 ? '<li>Location sous réserve d\'acceptation du dossier par l\'organisme financier.</li>' : ''}${rc ? `<li>Rachat ${rc.bailleur != null ? 'selon le solde communiqué par votre bailleur' : `estimé pour le ${esc(fdate(rc.D))}, sous réserve du solde confirmé par écrit par votre bailleur`}.</li>` : ''}${T.rep ? "<li>Reprise sous réserve de l'état du matériel et de la preuve de propriété.</li>" : ''}${T.maint ? '<li>La maintenance fait l\'objet d\'un contrat distinct du contrat de location.</li>' : ''}</ul></div>
  <div class="of-sign"><div><b>Bon pour accord</b><span>Pour ${esc(c.nom)}</span><span>Date :</span><span>Nom et qualité :</span><span class="sig">Signature et cachet</span></div><div><b>Votre interlocuteur</b><span>${esc(me.nom)}</span><span class="sig">Signature</span></div></div>
  </div>`; };
const offre = () => { const s = sim(), T = totaux(s), c = C.compte(simId());
  C.modal(`<h2>Offre pour ${esc(court(c.nom))}</h2><p class="sub">À remettre au client : ni prix d'achat ni marge</p>${logoAvis()}${papierOffre(c, s, T)}
    <div class="acts"><button class="btn pri" id="simimprimer">${C.icon('print')}Imprimer ou PDF</button><button class="btn" id="envoimail">${C.icon('mail')}Envoyer par email</button><button class="btn" data-close>Fermer</button></div>`, true); };
// E-mail : résumé court dans la messagerie de l'ordinateur ; le PDF se joint à la main (bouton Imprimer ou PDF).
const courriel = () => { const s = sim(), T = totaux(s), c = C.compte(simId()), k = (c.contacts || []).find(x => x.email), cmp = T.actuel > 0 && T.L.length > 0;
  const L = ['Bonjour,', '', `Suite à notre échange, voici le résumé de notre proposition pour ${c.nom} :`];
  if (cmp) L.push(`- aujourd'hui : ${e2(T.actuel)} HT par mois`, `- avec notre offre : ${e2(T.propose)} HT par mois`, T.eco > 0 ? `- économie : ${eur(T.eco * 12)} HT par an` : '');
  else L.push(`- notre offre : ${e2(T.offre)} HT par mois`);
  if (T.loc && T.loc.ok) L.push(`- location du matériel : ${e2(T.loc.trim)} HT par trimestre sur ${s.fin.duree} trimestres${T.rach ? ', rachat de votre contrat en cours compris' : ''}`);
  if (T.rep) L.push(`- reprise de votre matériel : ${eur(T.rep)} HT déduits`);
  if (T.maint) L.push(`- maintenance (contrat distinct) : ${e2(T.maint)} HT par mois`);
  if (T.unique > 0) L.push(`- mise en service : ${eur(T.unique)} HT`);
  const corps = [...L.filter(Boolean), '', 'Vous trouverez notre proposition détaillée en pièce jointe.', '', 'Bien cordialement,', C.me().nom].join('\n');
  const url = `mailto:${k ? encodeURIComponent(k.email) : ''}?subject=${encodeURIComponent(`Proposition commerciale : ${c.nom}`)}&body=${encodeURIComponent(corps)}`;
  window.Natif.ouvrirLien(url).then(() => C.toast("Joins le PDF de l'offre (Imprimer ou PDF) avant d'envoyer")).catch(e => C.toast(e.message)); };
// Logo réglé depuis l'offre (administrateur) : même enregistrement que dans Administration.
const prendreLogo = fi => { const P = C.pilotage; if (!P || !P.preparerLogo || !P.definirLogo) { C.toast('Règle le logo dans Administration'); return; }
  P.preparerLogo(fi).then(P.definirLogo).then(() => { C.toast('Logo enregistré : il figure sur les documents remis au client'); if (C.$('#sheet .offre')) offre(); else redessiner(); }).catch(e => C.toast(e.message || String(e))); };

// ---------- Affaire ----------
const creerAffaire = async () => { const s = sim(), T = totaux(s), c = C.compte(simId());
  const parMetier = C.METIERS.map(m => ({ m, v: T.parM[m].prop * 12 + T.parM[m].unique })).sort((a, b) => b.v - a.v);
  const champs = { montant: r2(T.propose * 12 + T.unique), marge: r2(T.margeU + T.margeR * 12) }, deja = affaire(s);
  try {
    if (deja) await St().enregistrer('opportunites', { id: deja.id, ...champs });
    else { const id = O.uuid(); await St().enregistrer('opportunites', { id, compte_id: c.id, titre: ('Offre globale ' + court(c.nom)).slice(0, 200), metier: METIER_DB[parMetier[0].m] || 'autre', etape: 'proposition', ...champs, source: 'simulateur' }); s.oppId = id; }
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
  if (l && t.dataset.lo) { const o = t.dataset.lo, g = CAT.options[o].g; l.opts = l.opts.includes(o) ? l.opts.filter(x => x !== o) : [...l.opts.filter(x => !g || CAT.options[x].g !== g), o]; modifie(s); redessiner(`.ln[data-uid="${l.uid}"] [data-lo="${CSS.escape(o)}"]`); }
  if (l && t.hasAttribute('data-ldel')) { s.lignes = s.lignes.filter(x => x !== l); modifie(s); redessiner('#catalogue'); C.toast(P(l.ref).nom + ' retiré'); }
  if (t.id === 'catalogue') catalogue();
  if (t.dataset.catouvre) catalogue(t.dataset.catouvre);
  if (t.id === 'simcli') { S.simCli = !S.simCli; redessiner('#simcli'); }
  if (t.hasAttribute('data-simbilan')) { const b = C.$('#view #bilan'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  if (l && t.hasAttribute('data-lopen')) { const o = S.simOptOuv || (S.simOptOuv = {}); o[l.uid] = !o[l.uid]; redessiner(`.ln[data-uid="${l.uid}"] [data-lopen]`); }
  if (t.dataset.catplus) { const el = C.$('#catlist'), y = el.scrollTop; (S.catOuv || (S.catOuv = {}))[t.dataset.catplus] = t.dataset.tout ? 'tout' : 'ouvert'; el.innerHTML = catListe(); el.scrollTop = y; }
  if (t.dataset.catf) { S.catF = t.dataset.catf; S.catQ = ''; C.$('#catq').value = ''; document.querySelectorAll('[data-catf]').forEach(b => b.setAttribute('aria-pressed', b.dataset.catf === S.catF)); C.$('#catlist').innerHTML = catListe(); }
  if (t.dataset.catadd) { const p = P(t.dataset.catadd), ex = s.lignes.find(x => x.ref === p.id && !p.opts); if (ex) ex.q++; else { const nl = ligne(p.id); s.lignes.push(nl); if ((p.opts || []).some(o => CAT.options[o])) (S.simOptOuv || (S.simOptOuv = {}))[nl.uid] = true; } s.retirees = []; S.catAj[p.id] = (S.catAj[p.id] || 0) + 1; C.$('#catlist').innerHTML = catListe(); const b = C.$(`[data-catadd="${CSS.escape(p.id)}"]`); if (b) b.focus(); modifie(s); redessinerFond(); }
  if (t.dataset.finmode) { s.fin.mode = t.dataset.finmode; modifie(s); redessiner(`[data-finmode="${s.fin.mode}"]`); }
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
  if (t.dataset.docouvrir) { const d = s.docs.find(x => x.id === t.dataset.docouvrir); if (d && d.chemin) window.Supa.lienSigne(d.chemin).then(u => u ? window.Natif.ouvrirLien(u) : C.toast('Document introuvable')).catch(err => C.toast(err.message)); }
  if (t.id === 'simtarifs' && window.Copro.tarifs) window.Copro.tarifs.ouvrirImport();
  if (t.id === 'rapportcli' || t.hasAttribute('data-rapport') || t.hasAttribute('data-offre')) offre();
  if (t.id === 'oflogo') { const i = C.$('#oflogofile'); if (i) i.click(); }
  if (t.id === 'repadd') { const lab = C.$('#repl').value.trim(), v = nombre(C.$('#repv').value), q = Math.max(1, Math.round(nombre(C.$('#repq').value) || 1)); if (!lab || !(v >= 0)) { C.toast('Indique le matériel repris et sa valeur'); return; }
    S.simRepMet = C.$('#repm').value; s.reprise.push({ id: 'r' + O.uuid().slice(0, 8), m: S.simRepMet, l: lab, q, v: r2(v) }); modifie(s); redessiner('#repl'); }
  if (t.dataset.repdel) { s.reprise = s.reprise.filter(x => x.id !== t.dataset.repdel); modifie(s); redessiner('#repl'); }
  if (t.id === 'simimprimer') window.Natif.imprimer().catch(err => C.toast(err.message));
  if (t.id === 'envoimail') courriel();
  if (t.id === 'creeraff') creerAffaire();
});
// Le fond (simulateur) se met à jour pendant que le catalogue reste ouvert.
const redessinerFond = () => { const v = C.$('#view'); if (!v) return; const y = window.scrollY; v.innerHTML = `<div>${C.screens.simulateur.render()}</div>`; C.screens.simulateur.after(); window.scrollTo(0, y); };
document.addEventListener('input', e => { const el = e.target; if (!el.closest || !C.$('#view #bilan')) return; const s = sim();
  const ln = el.closest('.ln'), l = ln && s.lignes.find(x => x.uid === +ln.dataset.uid), v = nombre(el.value);
  if (l && el.hasAttribute('data-lqi')) { const q = Math.round(v); if (q >= 1) { l.q = q; maj(); modifie(s); } }
  if (l && el.hasAttribute('data-lm')) { if (v != null) { l.mv = v; maj(); modifie(s); } }
  if (el.dataset.cpc) { if (v >= 0) { s.cpc[el.dataset.cpc] = v; maj(); modifie(s); } }
  if (el.dataset.vol) { if (v >= 0) { s.volumes[el.dataset.vol] = v; majContrat(s); modifie(s); } }
  if (el.dataset.av) { const a = s.actuel.find(x => x.id === el.dataset.av); if (a && !a.auto && v >= 0) { a.v = v; maj(); modifie(s); } }
  if (el.dataset.al) { const a = s.actuel.find(x => x.id === el.dataset.al); if (a && !a.auto) { a.l = el.value; modifie(s); } }
  if (el.dataset.k && el.tagName !== 'SELECT') { const k = el.dataset.k, texte = ['bailleur', 'fournisseur', 'fin', 'finMaint'].includes(k);
    if (texte || el.value === '' || v >= 0) { s.contrat[k] = texte ? el.value : el.value === '' ? null : v; majContrat(s); modifie(s); } }
  if (el.id === 'catq') { S.catQ = el.value; document.querySelectorAll('[data-catf]').forEach(b => b.setAttribute('aria-pressed', !S.catQ && b.dataset.catf === (S.catF || 'copieurs'))); C.$('#catlist').innerHTML = catListe(); }
  // Rachat : date (texte), nombre d'échéances et solde du bailleur (vides = calculés), autres montants (vides = 0).
  if (el.dataset.r) { const k = el.dataset.r;
    if (k === 'date') s.rachat.date = el.value;
    else if (el.value === '') s.rachat[k] = k === 'n' || k === 'montant' ? null : 0;
    else if (v >= 0) s.rachat[k] = k === 'n' ? Math.round(v) : v;
    else return;
    majRachatChamps(s); maj(); const r = C.$('#simkres'); if (r) r.textContent = resumeContrat(s); modifie(s); }
  const rp = el.dataset.repl || el.dataset.repq || el.dataset.repv, x = rp && s.reprise.find(y => y.id === rp);
  if (x && el.dataset.repl) { x.l = el.value; modifie(s); }
  if (x && el.dataset.repq && v >= 1) { x.q = Math.round(v); maj(); modifie(s); }
  if (x && el.dataset.repv && v >= 0) { x.v = v; maj(); modifie(s); }
});
// Indications de la carte du rachat qui dépendent du contrat (échéances calculées, date par défaut).
const majRachatChamps = s => { const rc = rachatCalc(s), n = C.$('[data-r="n"]'), d = C.$('[data-r="date"]');
  if (n) { n.placeholder = rc && rc.auto != null ? rc.auto : ''; const h = n.parentNode.querySelector('small'); if (h) h.textContent = rc && rc.auto != null ? `calculées : ${rc.auto}, à corriger si besoin` : 'à saisir sans date de fin'; }
  if (d) { const h = d.parentNode.querySelector('small'); if (h) h.textContent = s.rachat.date ? 'date prévue de la reprise du contrat' : `vide : le ${fdate(dateRachat(s))}`; } };
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || !C.$('#view #bilan')) return;
  const b = ['nl', 'nv'].includes(e.target.id) ? C.$('#addact') : ['repl', 'repq', 'repv'].includes(e.target.id) ? C.$('#repadd') : null; if (b) { e.preventDefault(); b.click(); } });
document.addEventListener('change', e => { const el = e.target; if (!C.$('#view #bilan')) return; const s = sim();
  if (el.id === 'oflogofile') { const fi = el.files && el.files[0]; el.value = ''; if (fi) prendreLogo(fi); return; }
  if (el.hasAttribute('data-maint')) { const mp = produitMaint(); if (!mp) return;
    if (el.checked) { if (!s.lignes.some(l => l.ref === mp.id)) s.lignes.push(ligne(mp.id, nbCopieurs(s))); } else s.lignes = s.lignes.filter(l => l.ref !== mp.id);
    modifie(s); redessiner('[data-maint]'); }
  if (el.dataset.fin === 'bailleur') { s.fin.bailleur = el.value; normaliserFin(s); modifie(s); redessiner('[data-fin="bailleur"]'); }
  if (el.dataset.fin === 'mandat') { s.fin.mandat = el.checked; maj(); modifie(s); }
  if (el.dataset.k && el.tagName === 'SELECT') { s.contrat[el.dataset.k] = el.value; majContrat(s); majRachatChamps(s); modifie(s); if (['taxe', 'taxeM'].includes(el.dataset.k)) redessiner(`[data-k="${el.dataset.k}"]`); }
  if (el.dataset.k === 'fin') majRachatChamps(s);
});
// Pour l'assistant et les tests : enregistrement immédiat, lecture d'un document, valeurs proposées à partir d'une extraction.
C.simulateur = { enregistrer: async id => { const s = S.sims[id]; if (!s) return; s.sale = true; await sauver(id); }, syncContrat, totaux, lireIA, lireTableur, messageLecture, propositions, choixListe,
  papierOffre, rachatCalc, echeancesDues, TYPES_OFFRE, supprimer: supprimerSim };
}
