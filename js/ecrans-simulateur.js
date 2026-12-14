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

// ---------- Contrat en cours : périodes et lignes calculées ----------
const PERIODES = [['mois', 'par mois', 1], ['trimestre', 'par trimestre', 3], ['semestre', 'par semestre', 6], ['annee', 'par an', 12]];
const div = per => (PERIODES.find(p => p[0] === per) || PERIODES[0])[2];
const CONTRAT0 = { bailleur: '', fournisseur: '', fin: '', loyer: null, perLoyer: 'trimestre', maintenance: null, perMaint: 'trimestre', cpcNb: null, cpcCoul: null, src: null };
const AUTO = { loyer: 'k-loyer', copies: 'k-copies', maint: 'k-maint' };
const moisRestants = fin => { const j = fin ? O.joursEntre(fin) : null; return j > 0 ? Math.ceil(j / 30.44) : 0; };
// Le contrat copieur saisi (ou lu sur une facture) devient des lignes de « Aujourd'hui », par mois.
const syncContrat = s => {
  const k = s.contrat, voulu = {};
  if (k.loyer > 0) { const reste = moisRestants(k.fin); voulu[AUTO.loyer] = { m: 'Copieurs', l: 'Loyer du copieur' + (k.bailleur ? ` (${k.bailleur})` : ''), v: r2(k.loyer / div(k.perLoyer)), ...(reste ? { reste } : {}) }; }
  if (k.cpcNb > 0 || k.cpcCoul > 0) voulu[AUTO.copies] = { m: 'Copieurs', l: 'Pages imprimées au coût du contrat', v: r2((k.cpcNb > 0 ? s.volumes.nb * k.cpcNb : 0) + (k.cpcCoul > 0 ? s.volumes.coul * k.cpcCoul : 0)) };
  if (k.maintenance > 0) voulu[AUTO.maint] = { m: 'Copieurs', l: 'Maintenance du copieur', v: r2(k.maintenance / div(k.perMaint)) };
  Object.values(AUTO).forEach(id => {
    const i = s.actuel.findIndex(a => a.id === id), w = voulu[id] && { id, ...voulu[id], src: k.src || null, auto: 1 };
    if (i >= 0 && !w) s.actuel.splice(i, 1); else if (i >= 0) s.actuel[i] = w; else if (w) s.actuel.push(w);
  });
};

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
    contrat: { ...CONTRAT0, ...(sa.contrat || {}) }, lignes: [],
    fin: { mode: 'loc', bailleur: '', duree: 20, mandat: c ? C.public(c) : false, rachat: true, ...(o.fin || {}) }, cpc: { nb: 0.0042, coul: 0.042, ...(o.cpc || {}) },
    plusLu: !!(plus && (sa.docs || []).some(x => x.id === plus.doc.id)), vu: r ? canon({ situation_actuelle: r.situation_actuelle || null, offre: r.offre || null }) : null, catV: CAT.version, sale: false };
  const lu = Array.isArray(o.lignes) ? o.lignes.filter(l => l && l.ref) : [];
  s.lignes = lu.filter(l => P(l.ref)).map(l => ligne(l.ref, l.q || 1, { ...(l.mv != null ? { mv: l.mv } : {}), ...(l.mu === '%' || l.mu === '€' ? { mu: l.mu } : {}), opts: (l.opts || []).filter(x => CAT.options[x]) }));
  s.retirees = lu.filter(l => !P(l.ref)).map(l => l.nom || l.ref);
  normaliserFin(s); syncContrat(s);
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
const sim = () => { const id = simId(); if (!S.sims[id]) S.sims[id] = init(id); return ajuster(S.sims[id]); };
// Pour l'assistant : la simulation d'un compte et ses totaux, sans changer le compte affiché.
C.simPour = id => { if (!S.sims[id]) S.sims[id] = init(id); const s = ajuster(S.sims[id]); return { s, T: totaux(s) }; };

// ---------- Enregistrement automatique ----------
const contenu = s => ({
  situation_actuelle: { docs: s.docs.map(d => ({ ...d })), actuel: s.actuel.map(a => ({ ...a })), volumes: { ...s.volumes }, contrat: { ...s.contrat } },
  offre: { lignes: s.lignes.map(l => ({ ref: l.ref, q: l.q, mu: l.mu, mv: l.mv, opts: l.opts.slice(), nom: (P(l.ref) || {}).nom || l.nom || l.ref })),
    fin: { ...s.fin, bailleurNom: (CAT.location[s.fin.bailleur] || {}).nom || '' }, cpc: { ...s.cpc } }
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
const solde = s => s.actuel.filter(a => a.reste).reduce((t, a) => t + a.v * a.reste, 0);
const totaux = (s = sim()) => {
  const L = s.lignes.map(l => ({ l, ...CAT.calc(l) }));
  const fin = L.filter(x => x.per === 'u' && x.p.fin), mat = fin.reduce((t, x) => t + x.total, 0), rach = s.fin.rachat ? solde(s) : 0, base = mat + rach;
  const loc = s.fin.mode === 'loc' && base > 0 ? CAT.loyer(s.fin, base) : null, cp = CAT.copies(s.lignes, s.volumes, s.cpc);
  const recM = x => CAT.parMois(x.total, x.per) + x.rec.reduce((t, r) => t + CAT.parMois(r.pv, r.per), 0);
  const parM = {}; C.METIERS.forEach(m => { parM[m] = { prop: 0, n: 0, unique: 0 }; });
  L.forEach(x => { const o = parM[x.m]; o.n++; o.prop += recM(x); if (x.per === 'u' && (!x.p.fin || s.fin.mode === 'achat')) o.unique += x.total; if (x.fas) o.unique += x.fas.pv; });
  if (loc && loc.ok) { fin.forEach(x => { parM[x.m].prop += loc.mois * x.total / base; }); parM.Copieurs.prop += loc.mois * rach / base; }
  if (s.fin.mode === 'achat') parM.Copieurs.unique += rach;
  parM.Copieurs.prop += cp.total;
  const act = {}; C.METIERS.forEach(m => { act[m] = s.actuel.filter(a => a.m === m).reduce((t, a) => t + (+a.v || 0), 0); });
  // Un métier sans ligne proposée garde sa dépense actuelle.
  const comp = C.METIERS.map(m => ({ m, act: act[m], prop: parM[m].n ? parM[m].prop : act[m], change: parM[m].n > 0 })).filter(x => x.act || x.prop);
  const actuel = comp.reduce((t, x) => t + x.act, 0), propose = comp.reduce((t, x) => t + x.prop, 0), unique = C.METIERS.reduce((t, m) => t + parM[m].unique, 0), eco = actuel - propose;
  const fas = L.filter(x => x.fas && x.fas.pa != null), U = L.filter(x => x.per === 'u');
  const margeU = U.reduce((t, x) => t + x.marge, 0) + fas.reduce((t, x) => t + x.fas.pv - x.fas.pa, 0), achatU = U.reduce((t, x) => t + x.achat, 0) + fas.reduce((t, x) => t + x.fas.pa, 0);
  const margeR = L.reduce((t, x) => t + CAT.parMois(x.marge, x.per) + x.rec.reduce((u, r) => u + CAT.parMois(r.pv - r.pa, r.per), 0), 0);
  const duree = loc ? s.fin.duree * 3 : 60;
  const T = { L, mat, rach, base, loc, cp, parM, comp, actuel, propose, unique, eco, eco5: eco * 60 - unique, margeU, achatU, pct: achatU ? margeU / achatU * 100 : 0, margeR, duree, retour: eco > 0 && unique > 0 ? Math.ceil(unique / eco) : eco > 0 ? 0 : null };
  T.alertes = alertes(s, T); return T;
};
// Règles du catalogue (requiert, incompatible, recommandé) : un produit ou une option présent dans la proposition.
const present = (s, id, fam) => s.lignes.some(l => { const p = P(l.ref); return id ? l.ref === id || l.opts.includes(id) : p && p.famille === fam; });
const sujetDe = (s, r) => s.lignes.find(l => { const p = P(l.ref); if (r.sujetProduit ? l.ref !== r.sujetProduit && !l.opts.includes(r.sujetProduit) : !(p && p.famille === r.sujetFamille)) return false;
  return !(r.condition && r.condition.quantite_min) || l.q >= r.condition.quantite_min; });
const nomDe = (id, fam) => id ? ((P(id) || CAT.options[id] || {}).nom || 'un produit') : String(fam || '').replace(/_/g, ' ');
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
  const sol = solde(s), r = s.actuel.find(x => x.reste);
  if (sol && !s.fin.rachat) a.push(['info', `Contrat copieurs en cours : ${r.reste} mois restants (${eur(sol)}). Pense au rachat du solde.`]);
  if (s.actuel.some(x => /analogique/i.test(x.l))) a.push(['info', 'Lignes cuivre : leur fermeture est programmée, bon argument pour migrer maintenant']);
  return a; };
const titre = T => { const c = C.compte(simId());
  if (!T.actuel) return `Simulation pour ${court(c.nom)}`;
  return T.eco >= 0 ? `${court(c.nom)} économise ${eur(T.eco * 12)} par an` : `Ta proposition coûte ${eur(-T.eco)} de plus par mois`; };

// ---------- Morceaux d'interface ----------
const ICO_A = { bad: 'alerte', warn: 'alerte', info: 'info' };
const alertesHTML = T => T.alertes.length ? T.alertes.map(([k, x]) => `<div class="alerte ${k}">${C.icon(ICO_A[k])}<span>${esc(x)}</span></div>`).join('') : `<div class="alerte ok">${C.icon('check')}<span>Rien à signaler</span></div>`;
const miniDB = (T, imprime) => { const mx = Math.max(...T.comp.flatMap(x => [x.act, x.prop]), 1);
  return T.comp.map(x => { const d = x.prop - x.act, a = x.act / mx * 100, b = x.prop / mx * 100;
    return `<div class="mdb" ${imprime ? '' : `tabindex="0" data-tip="${esc(x.m)}\nAujourd'hui : ${e2(x.act)} par mois\nProposition : ${e2(x.prop)} par mois"`}><span>${esc(x.m)}</span><div class="trk"><em style="left:${Math.min(a, b)}%;width:${Math.abs(b - a)}%"></em><i class="a" style="left:${a}%"></i><i class="b" style="left:${b}%"></i></div><b>${!x.change ? 'inchangé' : (d <= 0 ? '−' : '+') + eur(Math.abs(d))}</b></div>`; }).join(''); };
const bilanHTML = T => `<div class="kl">${T.eco >= 0 ? 'Économie pour le client' : 'Surcoût pour le client'}</div>
  <div class="big">${eur(Math.abs(T.eco))}<small> par mois</small></div>
  <p class="sub">${eur(Math.abs(T.eco) * 12)} par an${T.eco > 0 ? `, ${eur(T.eco5)} sur 5 ans` : ''}</p>
  <div class="legend mt"><span><i class="dot-a"></i>Aujourd'hui</span><span><i class="dot-b"></i>Proposition</span></div>
  <div class="mdbs">${miniDB(T)}</div>
  <dl class="bl">${T.loc ? `<dt>Loyer</dt><dd>${T.loc.ok ? `${eur(T.loc.trim)} par trimestre` : '<span class="pill red">à revoir</span>'}</dd>` : ''}<dt>À l'installation</dt><dd>${eur(T.unique)}</dd><dt>Rentabilisé en</dt><dd>${T.retour === null ? '–' : T.retour === 0 ? 'tout de suite' : T.retour + ' mois'}</dd></dl>
  <div class="mrg int"><div class="mh"><span>Ta marge</span><b>${eur(T.margeU)}, ${Math.round(T.pct)} %</b></div><div class="tgt" data-tip="Ton objectif : ${esc(CAT.margeCible)} % sur le prix d'achat" tabindex="0"><i class="${T.pct < CAT.margeCible ? 'lo' : ''}" style="width:${Math.min(100, T.pct / ((CAT.margeCible || 25) * 2) * 100)}%"></i><em style="left:50%"></em></div><small class="sub">+ ${e2(T.margeR)} par mois sur les abonnements</small></div>
  ${T.alertes.length ? `<button class="alink int" data-simtab="offre" data-goal="alertes">${C.icon('alerte')}${T.alertes.length} point${T.alertes.length > 1 ? 's' : ''} de vigilance</button>` : ''}
  <button class="btn sm bilan-r" data-rapport ${T.L.length ? '' : 'disabled'}>${C.icon('doc')}Rapport pour le client</button>`;
// Bandeau du résultat en bas de l'écran, quand le bilan n'est pas à côté (écran étroit, téléphone) : un appui mène au bilan.
const barreHTML = T => { const a = T.alertes.filter(x => x[0] !== 'info').length;
  return `<button class="sb" data-simbilan aria-label="Voir le bilan détaillé"><span class="sb-e ${T.eco >= 0 ? '' : 'neg'}"><small>${T.eco >= 0 ? 'Économie client' : 'Surcoût client'}</small><b>${eur(Math.abs(T.eco))} par mois</b></span>`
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
// Rapport : ce qui est proposé, par métier puis catégorie.
const proposeHTML = T => C.METIERS.map(m => { const L = ranger(T.L.filter(x => x.m === m)); if (!L.length) return '';
  return `<div class="rins-m"><h4>${esc(m)}</h4><ul>${L.map(x => `<li>${x.l.q > 1 ? `<b>${x.l.q} ×</b> ` : ''}${esc(x.p.nom)}${x.l.opts.length ? `<small>${x.l.opts.map(o => esc((CAT.options[o] || {}).nom || '')).filter(Boolean).join(', ')}</small>` : ''}</li>`).join('')}</ul></div>`; }).join('');
const sousTotal = (T, m) => { const o = T.parM[m]; return `${eur(o.prop)} par mois${o.unique ? ` + ${eur(o.unique)} à l'installation` : ''}`; };
const finInfo = (s, T) => { if (s.fin.mode === 'achat') return `<div class="fi"><span>Matériel payé à la commande</span><b>${eur(T.base)}</b></div>`;
  if (!T.loc) return '<p class="empty">Aucun matériel à financer.</p>';
  if (!T.loc.ok) return `<div class="alerte bad">${C.icon('alerte')}<span>${esc(T.loc.msg)}</span></div>`;
  return `<div class="fi"><span>Montant financé${T.rach ? ', rachat compris' : ''}</span><b>${eur(T.base)}</b></div><div class="fi"><span>Tranche ${T.loc.a == null ? 'à partir de ' + nf(T.loc.de) : nf(T.loc.de) + ' à ' + nf(T.loc.a)} €, coefficient</span><b>${T.loc.coef.toLocaleString('fr-FR')} %</b></div><div class="fi tot"><span>Loyer${s.fin.mandat ? `, +${pctF((T.loc.majoration - 1) * 100)} % mandat` : ''}</span><b>${e2(T.loc.trim)} par trimestre</b></div>`; };
const copInfo = (s, T) => { const cp = T.cp; if (!cp.has) return '<p class="empty">Pas de copieur dans la proposition.</p>';
  return `<div class="fi"><span>${nf(cp.fNb)} pages noir + ${nf(cp.fCoul)} couleur par mois</span><b>${e2(cp.total)} par mois</b></div>`; };

// « Aujourd'hui » : documents, montants par métier, contrat copieur, volumes.
const docInfo = d => `${d.type || 'Document'}${d.pages ? `, ${d.pages} page${d.pages > 1 ? 's' : ''}` : ''}${d.lu ? `, ${d.lignes || 0} montant${d.lignes > 1 ? 's' : ''} repris` : d.msg ? ', à saisir à la main' : ''}`;
const docHTML = d => `<div class="doc"><span class="doc-ic">${C.icon('doc')}</span><div class="t"><b>${esc(d.nom)}</b><small>${esc(docInfo(d))}</small></div>
  ${d.lu || d.lu == null ? `<span class="pill ok">${C.icon('check')}lu</span>` : `<span class="pill amb" tabindex="0" data-tip="${esc(d.msg || 'Pas encore lu')}">à saisir</span>`}
  ${d.chemin && !C.estDemo() ? `<button class="btn sm ico ghost" data-docouvrir="${esc(d.id)}" aria-label="Ouvrir ${esc(d.nom)}">${C.icon('fleche')}</button>` : ''}</div>`;
const AUTO_TIP = 'Calculé depuis le contrat copieur en cours : modifie-le plus bas';
const actuelHTML = s => C.METIERS.map(m => { const l = s.actuel.filter(a => a.m === m); if (!l.length) return '';
  return `<div class="grp-m"><div class="grp-h"><span class="met ${C.mc(m)}">${esc(m)}</span><span class="gst">${eur(l.reduce((t, a) => t + (+a.v || 0), 0))} par mois</span></div>
  ${l.map(a => { const d = s.docs.find(x => x.id === a.src);
    return `<div class="al"><input type="text" value="${esc(a.l)}" data-al="${esc(a.id)}" aria-label="Libellé" ${a.auto ? 'readonly' : ''}><span class="srcb ${d ? '' : 'man'}" ${d ? `data-tip="Relevé dans ${esc(d.nom)}"` : a.auto ? `data-tip="${AUTO_TIP}"` : ''} tabindex="0">${d ? C.icon('doc') + esc(d.type || 'Document') : a.auto ? 'contrat' : 'saisi'}</span>${a.reste ? `<span class="pill amb" tabindex="0" data-tip="Contrat en cours : ${a.reste} mois restants">${a.reste} mois</span>` : ''}<span class="unit"><input type="number" step="any" min="0" value="${a.v}" data-av="${esc(a.id)}" aria-label="Montant par mois : ${esc(a.l)}" ${a.auto ? `readonly data-tip="${AUTO_TIP}"` : ''}><i>€/mois</i></span><button class="btn sm ico ghost" data-adel="${esc(a.id)}" aria-label="Supprimer ${esc(a.l)}">${C.icon('trash')}</button></div>`; }).join('')}</div>`; }).join('')
  || '<p class="empty pad">Importe une facture, remplis le contrat en cours ou saisis les montants ci-dessous.</p>';
const perOpts = sel => PERIODES.map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
const resumeContrat = s => { const k = s.contrat, reste = moisRestants(k.fin), sol = s.actuel.filter(a => a.id === AUTO.loyer && a.reste).reduce((t, a) => t + a.v * a.reste, 0);
  if (!(k.loyer > 0) && !(k.cpcNb > 0) && !(k.cpcCoul > 0) && !(k.maintenance > 0)) return 'Loyer, coût des pages et maintenance deviennent des montants par mois dans la liste ci-dessus.';
  if (k.loyer > 0 && !k.fin) return 'Indique la fin du contrat pour calculer ce qu\'il reste à payer (rachat).';
  if (k.loyer > 0 && reste) return `Fin dans ${reste} mois : ${eur(sol)} restent à payer au bailleur (rachat possible dans la proposition).`;
  if (k.loyer > 0) return 'Contrat arrivé à son terme : rien à racheter.';
  return 'Montants reportés par mois dans la liste ci-dessus.'; };
const contratHTML = s => { const k = s.contrat, v = x => x == null ? '' : x;
  const bailleurs = [...new Set(Object.values(CAT.location).map(b => b.nom))];
  return `<section class="card" id="simcontrat"><div class="bandh"><h2>Contrat copieur en cours</h2><span class="sub">relevé sur le contrat ou la dernière facture</span></div>
  <div class="simk">
    <label class="f">Bailleur<input type="text" data-k="bailleur" value="${esc(k.bailleur)}" list="simbail" autocomplete="off" placeholder="Organisme de location"></label>
    <label class="f">Fournisseur du copieur<input type="text" data-k="fournisseur" value="${esc(k.fournisseur)}" autocomplete="off"></label>
    <label class="f">Fin du contrat<input type="date" data-k="fin" value="${esc(k.fin)}"></label>
    <label class="f">Loyer HT<span class="unit"><input type="number" step="any" min="0" data-k="loyer" value="${v(k.loyer)}"><i>€</i></span></label>
    <label class="f">Loyer payé<select data-k="perLoyer">${perOpts(k.perLoyer)}</select></label>
    <label class="f">Coût page noir HT<span class="unit"><input type="number" step="0.0001" min="0" data-k="cpcNb" value="${v(k.cpcNb)}"><i>€</i></span></label>
    <label class="f">Coût page couleur HT<span class="unit"><input type="number" step="0.0001" min="0" data-k="cpcCoul" value="${v(k.cpcCoul)}"><i>€</i></span></label>
    <label class="f">Maintenance HT<span class="unit"><input type="number" step="any" min="0" data-k="maintenance" value="${v(k.maintenance)}"><i>€</i></span></label>
    <label class="f">Maintenance payée<select data-k="perMaint">${perOpts(k.perMaint)}</select></label>
  </div><datalist id="simbail">${bailleurs.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
  <p class="sub mt" id="simkres">${esc(resumeContrat(s))}</p></section>`; };
const vueActuel = (s, T) => { const imp = S.simImport;
  return `<section class="card"><div class="bandh"><h2>Documents du client</h2><span class="sub">lus par l'IA, vérifiés par toi</span></div>
    <div class="docs">${s.docs.map(docHTML).join('')}
      ${imp ? `<div class="doc lecture"><span class="doc-ic">${C.icon('doc')}</span><div class="t"><b>${esc(imp.nom)}</b><small>${esc(imp.msg)}</small><div class="prog on"><i style="width:${imp.p}%"></i></div></div></div>` : ''}
      <button class="doc add" id="simfile" ${imp ? 'disabled' : ''}>${C.icon('upload')}<span class="t"><b>Lire une facture ou un contrat</b><small>PDF ou photo : les montants te sont proposés, tu les vérifies</small></span></button></div></section>
  <section class="card flush"><div class="bandh pad"><h2>Ce que le client paie aujourd'hui</h2><b id="actot">${eur(T.actuel)} par mois</b></div>
    <div id="aclignes">${actuelHTML(s)}</div>
    <div class="addl pad"><select id="nm" aria-label="Métier">${C.METIERS.map(m => `<option ${m === S.simMet ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select><input type="text" id="nl" placeholder="Ce qui est facturé" aria-label="Libellé"><span class="unit"><input type="number" id="nv" step="any" min="0" placeholder="0" aria-label="Montant HT"><i>€</i></span><select id="np" aria-label="Montant payé">${perOpts(S.simPer || 'mois')}</select><button class="btn" id="addact">${C.icon('ajout')}Ajouter</button></div></section>
  ${contratHTML(s)}
  <section class="card"><div class="bandh"><h2>Volumes d'impression par mois</h2><span class="sub">relevés sur le contrat ou les compteurs</span></div>
    <div class="grid g2"><label class="f">Pages noir<span class="unit"><input type="number" min="0" value="${s.volumes.nb}" data-vol="nb"><i>pages</i></span></label><label class="f">Pages couleur<span class="unit"><input type="number" min="0" value="${s.volumes.coul}" data-vol="coul"><i>pages</i></span></label></div></section>
  <div class="acts end"><button class="btn pri" data-simtab="offre">Préparer la proposition ${C.icon('fleche')}</button></div>`; };
const vueOffre = (s, T) => { const b = CAT.location[s.fin.bailleur], sol = solde(s), r = s.actuel.find(x => x.reste), maj = b ? b.majoration || CAT.majoration : CAT.majoration;
  return `${s.retirees && s.retirees.length ? `<div class="alerte warn">${C.icon('alerte')}<span>${s.retirees.length > 1 ? `${s.retirees.length} produits ne sont plus` : 'Un produit n\'est plus'} au catalogue, retiré${s.retirees.length > 1 ? 's' : ''} de la proposition : ${esc(s.retirees.join(', '))}.</span></div>` : ''}
  <section class="card flush"><div class="bandh pad"><h2>Ta proposition</h2><button class="btn sm" id="catalogue">${C.icon('search')}Chercher un produit</button></div>
    ${C.METIERS.map(m => { const L = ranger(T.L.filter(x => x.m === m)), f = familleDe(m), a = T.comp.find(x => x.m === m), act = a ? a.act : 0; if (!f && !L.length) return '';
      return `<div class="grp-m${L.length ? '' : ' vide'}" data-grp="${esc(m)}"><div class="grp-h"><span class="met ${C.mc(m)}">${esc(m)}</span><span class="gst">${L.length ? sousTotal(T, m) : act ? `${eur(act)} par mois aujourd'hui, gardé tel quel` : 'rien de proposé'}</span>${f ? `<button class="btn sm${L.length ? ' ghost' : ''}" data-catouvre="${esc(f)}" aria-label="${L.length ? 'Ajouter' : 'Proposer'} : ${esc(m)}">${C.icon('ajout')}${L.length ? 'Ajouter' : 'Proposer'}</button>` : ''}</div>${lignesMetier(L)}</div>`; }).join('')}</section>
  ${T.mat > 0 || sol || T.cp.has ? `<div class="grid${(T.mat > 0 || sol) && T.cp.has ? ' g2' : ''}">` : ''}${T.mat > 0 || sol ? `<section class="card"><div class="bandh"><h2>Financement du matériel</h2><div class="seg" role="radiogroup" aria-label="Mode de financement">${[['loc', 'Location'], ['achat', 'Achat']].map(([k, l]) => `<button role="radio" aria-checked="${s.fin.mode === k}" data-finmode="${k}">${l}</button>`).join('')}</div></div>
      ${s.fin.mode === 'loc' && b ? `<label class="f">Bailleur<select data-fin="bailleur">${Object.entries(CAT.location).map(([k, v]) => `<option value="${esc(k)}" ${k === s.fin.bailleur ? 'selected' : ''}>${esc(v.nom)}</option>`).join('')}</select></label>
      <div class="f mt"><span>Durée</span><div class="chips">${(CAT.durees || []).map(d => `<button class="chip" data-duree="${d}" aria-pressed="${d === s.fin.duree}" ${b.durees[d] ? '' : `disabled data-tip="${esc(b.nom)} ne finance pas sur ${d} trimestres"`}>${d} trim.</button>`).join('')}</div></div>
      <label class="check mt"><input type="checkbox" data-fin="mandat" ${s.fin.mandat ? 'checked' : ''}> Mandat administratif ou virement (+${pctF((maj - 1) * 100)} %)</label>` : ''}
      ${sol ? `<label class="check mt"><input type="checkbox" data-fin="rachat" ${s.fin.rachat ? 'checked' : ''}> Racheter le contrat en cours : ${r.reste} mois, ${eur(sol)}</label>` : ''}
      <div id="fininfo" class="mt">${finInfo(s, T)}</div></section>` : ''}
    ${T.cp.has ? `<section class="card"><div class="bandh"><h2>Coût copie</h2></div>
      <div class="grid g2"><label class="f">Prix page noir<span class="unit"><input type="number" step="0.0001" min="0" value="${s.cpc.nb}" data-cpc="nb"><i>€</i></span><small class="sub int">minimum ${cpcF(T.cp.minNb)}</small></label><label class="f">Prix page couleur<span class="unit"><input type="number" step="0.0001" min="0" value="${s.cpc.coul}" data-cpc="coul"><i>€</i></span><small class="sub int">minimum ${cpcF(T.cp.minCoul)}</small></label>
        <label class="f">Pages noir par mois<span class="unit"><input type="number" min="0" value="${s.volumes.nb}" data-vol="nb"><i>pages</i></span></label><label class="f">Pages couleur par mois<span class="unit"><input type="number" min="0" value="${s.volumes.coul}" data-vol="coul"><i>pages</i></span></label></div>
      <div id="copinfo" class="mt">${copInfo(s, T)}</div></section>` : ''}${T.mat > 0 || sol || T.cp.has ? '</div>' : ''}
  <section class="card int" id="alertes"><div class="bandh"><h2>Points de vigilance</h2></div><div id="alertes-l" class="alertes">${alertesHTML(T)}</div></section>
  <div class="acts end"><button class="btn pri" data-simtab="comp">Voir le comparatif ${C.icon('fleche')}</button></div>`; };
const affaire = s => s.oppId && St() && St().pret && (St().ligne('opportunites', s.oppId) || {}).deleted_at == null && St().ligne('opportunites', s.oppId);
const vueComp = (s, T) => `<section class="card"><div class="bandh"><h2>Par métier, chaque mois</h2><button class="btn sm ghost twinb" data-twin="fig-db" aria-pressed="false">${C.icon('filtre')}Tableau</button></div>
    <div class="legend"><span><i class="dot-a"></i>Aujourd'hui</span><span><i class="dot-b"></i>Proposition</span></div>
    <div class="fig" id="fig-db" style="height:${T.comp.length * 52 + 40}px"><svg role="img" aria-label="Dépense mensuelle par métier, aujourd'hui et avec la proposition"></svg></div>
    <div class="scroll twin" id="t-fig-db" hidden><table><thead><tr><th>Métier</th><th class="num">Aujourd'hui</th><th class="num">Proposition</th><th class="num">Écart</th></tr></thead><tbody>${T.comp.map(x => `<tr><td>${esc(x.m)}</td><td class="num">${e2(x.act)}</td><td class="num">${e2(x.prop)}</td><td class="num">${e2(x.prop - x.act)}</td></tr>`).join('')}</tbody></table></div></section>
  <section class="card"><div class="bandh"><h2>${T.eco > 0 ? (T.retour ? `Rentabilisé au ${T.retour}${T.retour === 1 ? 'er' : 'e'} mois, puis ${eur(T.eco)} gagnés chaque mois` : `${eur(T.eco)} gagnés dès le premier mois`) : 'Pas d\'économie avec cette proposition'}</h2></div>
    <div class="fig h240" id="fig-cumul"><svg role="img" aria-label="Économie cumulée pour le client sur la durée du contrat"></svg></div></section>
  <div class="acts end"><button class="btn" id="creeraff" ${s.lignes.length ? '' : 'disabled'}>${C.icon('pipeline')}${affaire(s) ? 'Mettre à jour l\'affaire' : 'Créer l\'affaire'}</button><button class="btn pri" id="rapportcli">${C.icon('doc')}Rapport pour le client</button></div>`;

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
const prendreClient = id => { if (!C.compte(id)) return; S.simCompte = id; S.simImport = null; C.close(); C.render(); window.scrollTo(0, 0); const b = C.$('#simqui'); if (b) b.focus({ preventScroll: true }); };
document.addEventListener('input', e => { if (e.target.id !== 'sc_q') return; const z = C.$('#sc_l'); if (!z) return; z.innerHTML = choixListe(e.target.value); z.scrollTop = 0; scSel = 0; scSurligner(); });
document.addEventListener('keydown', e => { if (e.target.id !== 'sc_q') return; const l = scItems();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (l.length) { scSel = (scSel + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length; scSurligner(); } }
  if (e.key === 'Enter') { e.preventDefault(); if (l[scSel]) prendreClient(l[scSel].dataset.sc); } });
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-sc],#simqui,[data-simfiche]'); if (!t) return;
  if (t.dataset.sc) prendreClient(t.dataset.sc);
  else if (t.id === 'simqui') choisirClient();
  else { S.compte = t.dataset.simfiche; C.go('compte'); } });

C.screens.simulateur = { render() {
  const id = simId();
  // Aucun client choisi (nouveau portefeuille, première visite) : l'écran demande pour qui simuler.
  if (!id) return `<div class="head"><div><h1>Simulateur</h1><p class="sub">Pour quel client ? Ses factures d'aujourd'hui, ta proposition, puis le comparatif à lui montrer.</p></div></div><section class="card flush sc-page">${choixHTML()}</section>`;
  const s = sim(), T = totaux(s), n = s.docs.length, c = C.compte(id);
  return `<div class="head"><div class="simhd"><h1 id="simh1">${esc(titre(T))}</h1><div class="simhp"><button class="simqui" id="simqui" aria-haspopup="dialog" aria-label="Changer de client, actuellement ${esc(c.nom)}"><span class="sq-ic">${icoCompte(c)}</span><span class="t"><b>${esc(c.nom)}</b><small>${esc(quiTxt(c))}</small></span><span class="sq-ch">Changer</span></button>
    <button class="btn sm ghost" data-simfiche="${esc(id)}">Fiche</button> <span class="sub">${n} document${n > 1 ? 's' : ''}</span> ${pastilles(s)}</div></div>
    <div class="acts"><button class="btn sm${S.simCli ? ' pri' : ''}" id="simcli" aria-pressed="${!!S.simCli}" data-tip="${S.simCli ? 'Réafficher tes prix d\'achat, marges et points de vigilance' : 'Masquer tes prix d\'achat, marges et points de vigilance pour montrer l\'écran au client'}">${C.icon('eye')}${S.simCli ? 'Vue client' : 'Montrer au client'}</button></div></div>
  <div class="simtabs" role="tablist" aria-label="Étapes de la simulation">${[['actuel', "Aujourd'hui", T.actuel], ['offre', 'Ta proposition', T.propose], ['comp', 'Comparatif', null]].map(([k, l, v], i) => `<button role="tab" aria-selected="${s.tab === k}" data-simtab="${k}"><span class="n">${i + 1}</span><span class="tl">${l}</span>${v != null ? `<b data-v="${k}">${eur(v)} par mois</b>` : ''}</button>`).join('')}</div>
  <div class="simg${S.simCli ? ' cli' : ''}"><div class="grid simmain" role="tabpanel">${{ actuel: vueActuel, offre: vueOffre, comp: vueComp }[s.tab](s, T)}</div><aside class="card bilan" id="bilan" aria-live="polite">${bilanHTML(T)}</aside></div>
  <div class="simbar${S.simCli ? ' cli' : ''}" id="simbar">${barreHTML(T)}</div>`;
}, after() {
  if (!simId()) { scSel = 0; scSurligner(); return; }
  if (sim().tab === 'comp') { C.fig('fig-db', drawDB); C.fig('fig-cumul', drawCumul); }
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
  set('#view #bilan', bilanHTML(T)); set('#simbar', barreHTML(T)); const h = C.$('#simh1'); if (h) h.textContent = titre(T);
  document.querySelectorAll('[data-v]').forEach(b => { b.textContent = eur(b.dataset.v === 'actuel' ? T.actuel : T.propose) + ' par mois'; });
  T.L.forEach(x => { const el = C.$(`.ln[data-uid="${x.l.uid}"]`); if (!el) return; el.querySelector('[data-pv]').textContent = e2(x.total); el.querySelector('[data-pvu]').textContent = sousPV(x); });
  document.querySelectorAll('[data-grp]').forEach(g => { if (T.L.some(x => x.m === g.dataset.grp)) g.querySelector('.gst').textContent = sousTotal(T, g.dataset.grp); });
  set('#fininfo', finInfo(s, T)); set('#copinfo', copInfo(s, T)); set('#alertes-l', alertesHTML(T));
  const at = C.$('#actot'); if (at) at.textContent = eur(T.actuel) + ' par mois';
  if (s.tab === 'comp') { C.fig('fig-db', drawDB); C.fig('fig-cumul', drawCumul); } };
// Lignes calculées du contrat : la liste est redessinée (le curseur est dans la carte du contrat ou des volumes).
const majContrat = s => { syncContrat(s); const el = C.$('#aclignes'); if (el) el.innerHTML = actuelHTML(s); const r = C.$('#simkres'); if (r) r.textContent = resumeContrat(s); maj(); };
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

// ---------- Rapport client (sans prix d'achat ni marge) ----------
const rapport = () => { const s = sim(), T = totaux(s), c = C.compte(simId());
  C.modal(`<h2>Rapport pour le client</h2><p class="sub">Sans prix d'achat ni marge</p><div class="paper rapport">${C.entete("Étude d'économies", C.fdate(new Date()), true)}
    ${!C.estDemo() && CAT.source === 'exemple' ? `<p class="rpied"><b>Prix du catalogue d'exemple : document de test, à ne pas remettre à un client.</b></p>` : ''}
    <h3 class="rt">${esc(c.nom)} : ${T.eco > 0 ? `${eur(T.eco * 12)} d'économies par an` : 'notre proposition'}</h3>
    <table class="rtab"><thead><tr><th>Poste</th><th>Aujourd'hui</th><th>Avec notre proposition</th><th>Écart</th></tr></thead><tbody>${T.comp.map(x => `<tr><td>${esc(x.m)}</td><td>${e2(x.act)}</td><td>${e2(x.prop)}</td><td><b>${x.change ? e2(x.prop - x.act) : 'inchangé'}</b></td></tr>`).join('')}
      <tr class="rtot"><td>Total par mois</td><td>${e2(T.actuel)}</td><td>${e2(T.propose)}</td><td><b>${e2(T.propose - T.actuel)}</b></td></tr></tbody></table>
    <div class="rdb">${miniDB(T, true)}</div>
    <p>${T.loc && T.loc.ok ? `Matériel en location : <b>${e2(T.loc.trim)} HT par trimestre</b> sur ${s.fin.duree} trimestres${T.rach ? ', rachat du contrat en cours compris' : ''}. ` : ''}${T.unique ? `Frais de mise en service : <b>${eur(T.unique)} HT</b>${T.retour ? `, rentabilisés en ${T.retour} mois` : ''}.` : ''}</p>
    <h4 class="rins-t">Ce que nous proposons</h4>${T.L.length ? `<div class="rins">${proposeHTML(T)}</div>` : '<p>À définir.</p>'}
    <p class="rpied">Prix HT, valables 30 jours. Étude établie à partir des factures et contrats fournis.</p></div>
    <div class="acts"><button class="btn pri" id="simimprimer">${C.icon('print')}Imprimer ou PDF</button><button class="btn" id="envoimail">${C.icon('mail')}Envoyer par email</button><button class="btn" data-close>Fermer</button></div>`, true); };
// E-mail : résumé court dans la messagerie de l'ordinateur ; le PDF se joint à la main (bouton Imprimer ou PDF).
const courriel = () => { const s = sim(), T = totaux(s), c = C.compte(simId()), k = (c.contacts || []).find(x => x.email);
  const L = ['Bonjour,', '', `Suite à notre échange, voici le résumé de notre étude pour ${c.nom} :`, `- aujourd'hui : ${e2(T.actuel)} HT par mois`, `- avec notre proposition : ${e2(T.propose)} HT par mois`];
  if (T.eco > 0) L.push(`- économie : ${eur(T.eco * 12)} HT par an`);
  if (T.loc && T.loc.ok) L.push(`- location du matériel : ${e2(T.loc.trim)} HT par trimestre sur ${s.fin.duree} trimestres`);
  if (T.unique) L.push(`- mise en service : ${eur(T.unique)} HT`);
  const corps = [...L, '', 'Je vous joins le rapport détaillé.', '', 'Bien cordialement,', C.me().nom].join('\n');
  const url = `mailto:${k ? encodeURIComponent(k.email) : ''}?subject=${encodeURIComponent(`Étude d'économies : ${c.nom}`)}&body=${encodeURIComponent(corps)}`;
  window.Natif.ouvrirLien(url).then(() => C.toast('Joins le PDF du rapport (Imprimer ou PDF) avant d\'envoyer')).catch(e => C.toast(e.message)); };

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
const MAX_IA = 2.9 * 1024 * 1024, MAX_STOCK = 25 * 1024 * 1024;
const LIB_DOC = { facture: 'Facture', contrat: 'Contrat', avenant: 'Avenant', devis: 'Devis', releve_compteurs: 'Relevé de compteurs', autre: 'Document' };
const TYPE_DOC = { facture: 'facture', contrat: 'contrat', avenant: 'contrat' };
const ARRETS = { quota: "Quota d'IA du mois atteint : saisis les montants à la main.", delai: 'Lecture trop longue, abandonnée : réessaie ou saisis les montants à la main.',
  refus: "L'IA n'a pas pu lire ce document : saisis les montants à la main.", max_tokens: 'Document trop long pour être lu en entier : saisis les montants à la main.' };
const PAS_ACTIVE = 'Lecture automatique pas encore activée sur le serveur : saisis les montants à la main.';
const messageLecture = e => e && e.statut === 400 && e.code === 'requete_invalide' && /mode/i.test(String(e.detail || '')) ? PAS_ACTIVE : (e && (e.detail || e.message)) || String(e);
const base64 = u8 => { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(t); };
const nomSur = n => O.norm(n.replace(/\.[^.]*$/, '')).replace(/ /g, '-').slice(0, 60) + (n.match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase();
const etape = (nom, msg, p) => { S.simImport = { nom, msg, p }; const el = C.$('.doc.lecture');
  if (el) { el.querySelector('.prog i').style.width = p + '%'; el.querySelector('small').textContent = msg; } else redessiner(); };
// Fonction « assistant », mode extraction_document : réponse en flux, l'extraction arrive dans l'événement « fin ».
const lireIA = async (octets, nom, type) => { let fin = null, err = null;
  await window.Supa.fonction('assistant', { mode: 'extraction_document', fichier: { nom, type, base64: base64(octets) } }, (ev, d) => {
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
const importerDoc = async () => {
  if (S.simImport) return;
  if (C.estDemo()) { lireDemo(); return; }
  const id = simId(), s = sim(), c = C.compte(id);
  let chemin, octets;
  try { chemin = await window.Natif.choisirFichier({ titre: 'Facture ou contrat du client', filtres: [{ nom: 'Factures et contrats', extensions: Object.keys(TYPES) }] }); } catch (e) { C.toast(e.message); return; }
  if (!chemin) return;
  let nom = window.Natif.nomFichier(chemin), ext = (nom.toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '', type = TYPES[ext];
  if (!type) { C.toast('Format non pris en charge : PDF, photo (JPEG, PNG, HEIC), Excel (.xlsx) ou CSV.'); return; }
  try { octets = await window.Natif.lireFichier(chemin); } catch (e) { C.toast(e.message); return; }
  if (!octets.length) { C.toast('Fichier vide (0 octet) : rien à lire.'); return; }
  const leger = await alleger(octets, type);
  if (leger) { octets = leger; type = 'image/jpeg'; ext = 'jpg'; nom = nom.replace(/\.[a-z0-9]+$/i, '.jpg'); }
  if (octets.length > MAX_STOCK) { C.toast('Fichier trop lourd : 25 Mo au plus.'); return; }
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
    else if (octets.length > MAX_IA) throw new Error('Fichier trop lourd pour la lecture automatique (2,9 Mo au plus) : saisis les montants à la main ou importe une version plus légère.');
    else { etape(nom, 'Envoi à la lecture automatique', 40); x = await lireIA(octets, nom, type); }
  } catch (e) { doc.msg = messageLecture(e); }
  S.simImport = null;
  if (x && doc.chemin) St().enregistrer('documents', { id: doc.id, type: TYPE_DOC[x.type_document] || (x.type_document ? 'autre' : 'facture'), extraction: x }).catch(e => console.error(e));
  if (x) doc.type = LIB_DOC[x.type_document] || 'Document';
  modifie(s); redessiner();
  if (x) revue(id, doc, x); else C.toast(doc.msg);
};
// Démonstration : lecture simulée, puis la même étape de vérification.
const lireDemo = () => { const id = simId(), s = sim(), plus = D.simu[id] && D.simu[id].plus && !s.plusLu ? D.simu[id].plus : null;
  const doc = plus ? { ...plus.doc, lignes: 0, lu: false } : { id: 'd' + Date.now(), nom: 'Facture.pdf', type: 'Facture', pages: 1, lignes: 0, lu: false };
  const msgs = ['Lecture de la page 1', 'Repérage des montants', 'Rapprochement avec les lignes connues'];
  S.simImport = { nom: doc.nom, msg: msgs[0], p: 0 }; redessiner();
  const tick = () => { if (location.hash !== '#simulateur' || !S.simImport) { S.simImport = null; return; }
    S.simImport.p += 10; S.simImport.msg = msgs[Math.min(2, Math.floor(S.simImport.p / 34))] + '…';
    if (S.simImport.p >= 100) { S.simImport = null; s.docs.push(doc); if (plus) s.plusLu = true; modifie(s); redessiner();
      revue(id, doc, plus ? { type_document: 'facture', confiance: 'haute', remarques: ['Ligne analogique : sa fermeture est programmée.'], telephonie: { lignes: [{ libelle: plus.ligne.l, quantite: 1, prix_unitaire_ht: plus.ligne.v, periodicite: 'mensuelle' }] } }
        : { type_document: 'facture', confiance: 'faible', remarques: ['Document de démonstration : aucun montant à relever.'] }); return; }
    const p = C.$('.doc.lecture'); if (p) { p.querySelector('.prog i').style.width = S.simImport.p + '%'; p.querySelector('small').textContent = S.simImport.msg; } setTimeout(tick, 110); };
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
  let fin = loc.date_fin || eng.date_fin || '';
  const perL = PER_X[loc.periodicite], ech = nb(loc.echeances_restantes);
  if (!fin && ech && perL && perL !== 'ponctuel') { const d = new Date(); d.setMonth(d.getMonth() + ech * div(perL)); fin = O.jourISO(d); }
  const perV = PER_X[cop.periodicite_volumes], dv = perV && perV !== 'ponctuel' ? div(perV) : 1;
  const k = [
    ['bailleur', 'Bailleur', loc.bailleur || '', 'texte'], ['fournisseur', 'Fournisseur', x.fournisseur || '', 'texte'], ['fin', 'Fin du contrat', fin, 'date'],
    ['loyer', 'Loyer HT', nb(loc.loyer_ht), 'eur', 'perLoyer', perL && perL !== 'ponctuel' ? perL : 'trimestre', !perL],
    ['cpcNb', 'Coût page noir HT', nb(cop.cout_page_nb_ht), 'cpc'], ['cpcCoul', 'Coût page couleur HT', nb(cop.cout_page_couleur_ht), 'cpc'],
    ['maintenance', 'Maintenance HT', nb(mt.montant_ht), 'eur', 'perMaint', PER_X[mt.periodicite] && mt.periodicite !== 'ponctuelle' ? PER_X[mt.periodicite] : 'trimestre', !PER_X[mt.periodicite]],
    ['volNb', 'Pages noir par mois', nb(cop.volume_nb) != null ? Math.round(cop.volume_nb / dv) : null, 'pages', null, null, nb(cop.volume_nb) != null && !perV],
    ['volCoul', 'Pages couleur par mois', nb(cop.volume_couleur) != null ? Math.round(cop.volume_couleur / dv) : null, 'pages', null, null, nb(cop.volume_couleur) != null && !perV]
  ].filter(f => f[2] != null && f[2] !== '');
  if (nb(loc.loyer_ttc) && !nb(loc.loyer_ht)) x.remarques = [...(x.remarques || []), `Loyer lu TTC seulement (${e2(loc.loyer_ttc)}) : indique le montant HT.`];
  return { k, lignes }; };
const CONF = { haute: ['ok', 'check', 'Lecture fiable : vérifie quand même chaque montant.'], moyenne: ['warn', 'alerte', 'Lecture incertaine : vérifie bien chaque montant avant de le reprendre.'], faible: ['bad', 'alerte', 'Lecture peu fiable : contrôle tout sur le document.'] };
const perSel = (attr, i, sel, ponctuel) => `<select ${attr}="${i}" aria-label="Périodicité">${PERIODES.map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('')}${ponctuel ? `<option value="ponctuel" ${sel === 'ponctuel' ? 'selected' : ''}>ponctuel (non compté)</option>` : ''}</select>`;
const revue = (id, doc, x) => {
  const R = propositions(x), conf = CONF[x.confiance] || CONF.faible, rem = (Array.isArray(x.remarques) ? x.remarques : []).filter(Boolean);
  S.simRevue = { id, docId: doc.id, R };
  const champ = (f, i) => { const [cle, lib, v, genre, perCle, per, doute] = f;
    const input = genre === 'texte' ? `<input type="text" data-rv="${i}" value="${esc(v)}" aria-label="${esc(lib)}">` : genre === 'date' ? `<input type="date" data-rv="${i}" value="${esc(v)}" aria-label="${esc(lib)}">`
      : `<span class="unit"><input type="number" step="any" min="0" data-rv="${i}" value="${esc(v)}" aria-label="${esc(lib)}"><i>${genre === 'pages' ? 'pages' : '€'}</i></span>`;
    return `<div class="simrv"><label class="check"><input type="checkbox" data-rk="${i}" checked> ${esc(lib)}</label>${input}${perCle ? perSel('data-rp', i, per) : '<span></span>'}${doute ? '<small class="pill amb">périodicité à vérifier</small>' : ''}</div>`; };
  const dd = x.date_document ? O.lireDate(x.date_document) : null;
  C.modal(`<h2>Vérifie ce qui a été lu</h2><p class="sub">${esc(doc.nom)}${x.fournisseur ? ', ' + esc(x.fournisseur) : ''}${dd ? ', du ' + esc(C.fdate(dd)) : ''}</p>
    <div class="alerte ${conf[0]}">${C.icon(conf[1])}<span>${esc(conf[2])}</span></div>
    ${rem.length ? `<ul class="simrem">${rem.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
    ${R.k.length ? `<h3>Contrat copieur</h3><div class="simrvs">${R.k.map(champ).join('')}</div>` : ''}
    ${R.lignes.length ? `<h3>Montants par mois</h3><div class="simrvs">${R.lignes.map((l, i) => `<div class="simrv simrl"><input type="checkbox" data-rl="${i}" ${l.ok ? 'checked' : ''} aria-label="Reprendre ce montant"><select data-rlm="${i}" aria-label="Métier">${C.METIERS.map(m => `<option ${m === l.m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select><input type="text" data-rll="${i}" value="${esc(l.l)}" aria-label="Libellé"><span class="unit"><input type="number" step="any" min="0" data-rlv="${i}" value="${esc(r2(l.montant))}" aria-label="Montant HT"><i>€ HT</i></span>${perSel('data-rlp', i, l.ok ? l.per : 'ponctuel', true)}${l.doute ? '<small class="pill amb">périodicité non précisée : comptée par mois</small>' : ''}</div>`).join('')}</div>` : ''}
    ${!R.k.length && !R.lignes.length ? '<p class="empty">Aucun montant relevé sur ce document : saisis-les à la main.</p>' : ''}
    <div class="acts"><button class="btn pri" id="simrevok" ${R.k.length || R.lignes.length ? '' : 'disabled'}>${C.icon('check')}Reprendre dans « Aujourd'hui »</button><button class="btn" data-close>Ne rien reprendre</button></div>`, true);
};
const appliquerRevue = () => {
  const V = S.simRevue, s = V && S.sims[V.id]; if (!s) { C.close(); return; }
  const q = sel => C.$('#sheet ' + sel), doc = s.docs.find(d => d.id === V.docId);
  let n = 0;
  V.R.k.forEach((f, i) => { const cb = q(`[data-rk="${i}"]`); if (!cb || !cb.checked) return; const el = q(`[data-rv="${i}"]`), [cle, , , genre, perCle] = f;
    const v = genre === 'texte' || genre === 'date' ? el.value.trim() : nombre(el.value); if (v == null || v === '') return;
    if (cle === 'volNb') s.volumes.nb = v; else if (cle === 'volCoul') s.volumes.coul = v; else s.contrat[cle] = v;
    if (perCle) s.contrat[perCle] = q(`[data-rp="${i}"]`).value;
    n++; });
  if (n) s.contrat.src = V.docId;
  V.R.lignes.forEach((l, i) => { const cb = q(`[data-rl="${i}"]`), per = q(`[data-rlp="${i}"]`).value, v = nombre(q(`[data-rlv="${i}"]`).value);
    if (!cb.checked || per === 'ponctuel' || !(v > 0)) return;
    s.actuel.push({ id: 'x' + O.uuid().slice(0, 8), m: q(`[data-rlm="${i}"]`).value, l: q(`[data-rll="${i}"]`).value.trim() || 'Montant relevé', v: r2(v / div(per)), src: V.docId }); n++; });
  syncContrat(s);
  if (doc) { doc.lu = true; doc.lignes = n; delete doc.msg; }
  S.simRevue = null; C.close(); modifie(s); redessiner();
  C.toast(n ? `${n} valeur${n > 1 ? 's' : ''} reprise${n > 1 ? 's' : ''} dans « Aujourd'hui »` : 'Rien de repris');
};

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
  if (t.id === 'addact') { const v = nombre(C.$('#nv').value), lab = C.$('#nl').value.trim(), per = (C.$('#np') || {}).value || 'mois'; if (!lab || !(v >= 0)) { C.toast('Indique ce qui est facturé et le montant'); return; }
    S.simPer = per; S.simMet = C.$('#nm').value; s.actuel.push({ id: 'm' + Date.now(), m: S.simMet, l: lab, v: r2(v / div(per)), src: null }); modifie(s); redessiner('#nl');
    if (per !== 'mois') C.toast(`${e2(v)} ${PERIODES.find(p => p[0] === per)[1]}, soit ${e2(r2(v / div(per)))} par mois`); }
  if (t.id === 'simfile') importerDoc().catch(err => { S.simImport = null; C.toast(err.message); redessiner(); });
  if (t.dataset.docouvrir) { const d = s.docs.find(x => x.id === t.dataset.docouvrir); if (d && d.chemin) window.Supa.lienSigne(d.chemin).then(u => u ? window.Natif.ouvrirLien(u) : C.toast('Document introuvable')).catch(err => C.toast(err.message)); }
  if (t.id === 'simtarifs' && window.Copro.tarifs) window.Copro.tarifs.ouvrirImport();
  if (t.id === 'rapportcli' || t.hasAttribute('data-rapport')) rapport();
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
  if (el.dataset.k && el.tagName !== 'SELECT') { const k = el.dataset.k, texte = ['bailleur', 'fournisseur', 'fin'].includes(k);
    if (texte || el.value === '' || v >= 0) { s.contrat[k] = texte ? el.value : el.value === '' ? null : v; majContrat(s); modifie(s); } }
  if (el.id === 'catq') { S.catQ = el.value; document.querySelectorAll('[data-catf]').forEach(b => b.setAttribute('aria-pressed', !S.catQ && b.dataset.catf === (S.catF || 'copieurs'))); C.$('#catlist').innerHTML = catListe(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && ['nl', 'nv'].includes(e.target.id) && C.$('#view #bilan')) { e.preventDefault(); const b = C.$('#addact'); if (b) b.click(); } });
document.addEventListener('change', e => { const el = e.target; if (!C.$('#view #bilan')) return; const s = sim();
  if (el.dataset.fin === 'bailleur') { s.fin.bailleur = el.value; normaliserFin(s); modifie(s); redessiner('[data-fin="bailleur"]'); }
  if (el.dataset.fin === 'mandat' || el.dataset.fin === 'rachat') { s.fin[el.dataset.fin] = el.checked; maj(); modifie(s); }
  if (el.dataset.k && el.tagName === 'SELECT') { s.contrat[el.dataset.k] = el.value; majContrat(s); modifie(s); }
});
// Pour l'assistant et les tests : enregistrement immédiat, lecture d'un document, valeurs proposées à partir d'une extraction.
C.simulateur = { enregistrer: async id => { const s = S.sims[id]; if (!s) return; s.sale = true; await sauver(id); }, syncContrat, totaux, lireIA, lireTableur, messageLecture, propositions, choixListe };
}
