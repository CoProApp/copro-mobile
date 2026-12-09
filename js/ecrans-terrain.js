{
const C = window.Copro, S = C.S, esc = C.esc, O = window.Outils;
const St = () => window.Store;
const T = C.terrain = C.terrain || {};
const iso = d => O.jourISO(d);
const cap = s => s.replace(/^./, x => x.toUpperCase());
const answered = v => Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== '';
const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');

// ---------- Questionnaire ----------
// Celui de l'administrateur (paramètre « questionnaire », format décrit dans questionnaire.js), sinon la fiche de base (window.Q).
const TYPES_Q = ['txt', 'num', 'eur', 'date', 'oui', 'ch', 'multi', 'long'], AVEC_CHOIX = ['oui', 'ch', 'multi'];
const ID_Q = /^[a-z][a-z0-9_]{0,39}$/;
const OPS = {
  egal: (a, v) => (Array.isArray(a) ? a.includes(v) : answered(a) && String(a) === v),
  different: (a, v) => answered(a) && (Array.isArray(a) ? !a.includes(v) : String(a) !== v),
  superieur: (a, v) => answered(a) && !Array.isArray(a) && +a > +v,
  rempli: a => answered(a)
};
const SIGNES = { egal: '=', different: '≠', superieur: '>' };
const texte = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
const lireQuestion = (x, base, vus) => {
  if (!x || typeof x !== 'object' || !ID_Q.test(String(x.id)) || vus.has(x.id) || !TYPES_Q.includes(x.ty)) return null;
  const l = texte(x.l, 300); if (!l) return null;
  const q = { id: x.id, l, ty: x.ty };
  if (x.t === true) q.t = true;
  const aide = texte(x.aide, 400); if (aide) q.aide = aide;
  if (AVEC_CHOIX.includes(x.ty)) {
    const o = [...new Set((Array.isArray(x.o) ? x.o : []).map(v => texte(v, 120)).filter(Boolean))];
    q.o = o.length ? o : x.ty === 'oui' ? ['Oui', 'Non'] : null;
    if (!q.o) return null;
  }
  const cd = x.cond;
  if (cd && typeof cd === 'object' && ID_Q.test(String(cd.q)) && OPS[cd.op]) { q.cond = { q: cd.q, op: cd.op, v: cd.v == null ? '' : String(cd.v) }; q.si = texte(x.si, 200); }
  // Question de la fiche de base reprise telle quelle : elle garde sa condition (sauf « cond »: null).
  else if (!('cond' in x) && base.has(q.id) && base.get(q.id).show) { q.show = base.get(q.id).show; q.si = base.get(q.id).si; }
  vus.add(q.id);
  return q;
};
const lireQuestionnaire = valeur => {
  const brut = Array.isArray(valeur) ? valeur : valeur && Array.isArray(valeur.sections) ? valeur.sections : null;
  if (!brut) return null;
  const base = new Map(window.Q.flatMap(s => s.qs).map(q => [q.id, q])), vus = new Set();
  const secs = brut.map((s, i) => {
    const titre = s && texte(s.titre, 120); if (!titre || !Array.isArray(s.qs)) return null;
    const qs = s.qs.map(x => lireQuestion(x, base, vus)).filter(Boolean);
    return qs.length ? { id: texte(s.id, 40) || 's' + (i + 1), titre, qs } : null;
  }).filter(Boolean);
  if (!secs.length) return null;
  const lib = new Map(secs.flatMap(s => s.qs).map(q => [q.id, q.l]));
  secs.forEach(s => s.qs.forEach(q => { if (!q.cond) return; const cd = q.cond;
    q.show = a => OPS[cd.op](a[cd.q], cd.v);
    q.si = q.si || (cd.op === 'rempli' ? `Si « ${lib.get(cd.q) || cd.q} » est renseigné` : `Si « ${lib.get(cd.q) || cd.q} » ${SIGNES[cd.op]} ${cd.v}`); }));
  return secs;
};
T.lireQuestionnaire = lireQuestionnaire;
let cache = { ligne: null, q: null };
C.questionnaire = () => {
  const l = St() && St().pret ? St().ligne('parametres', 'questionnaire') : null;
  if (!l || l.deleted_at) return window.Q;
  if (cache.ligne !== l) { cache = { ligne: l, q: lireQuestionnaire(l.valeur) }; if (!cache.q) console.warn("Questionnaire de l'administrateur illisible : la fiche de base est utilisée."); }
  return cache.q || window.Q;
};
const sections = () => C.questionnaire();
const questions = () => sections().flatMap(s => s.qs);
const question = id => questions().find(q => q.id === id);
const visible = q => { if (!q.show) return true; try { return !!q.show(S.A); } catch (e) { return true; } };
const pistesDe = A => (window.PISTES || []).filter(p => { try { return p.si(A); } catch (e) { return false; } }).sort((a, b) => a.p - b.p);
const texteP = (p, A) => { try { return String(p.x(A)); } catch (e) { return p.m; } };

// ---------- Fiche en cours ----------
// S.ficheCompte : compte visité ; S.A : réponses ; S.sec : section affichée ; S.ficheId : échange (interactions) où la fiche
// est enregistrée, créé à la première réponse ; S.ficheLe : date de la visite.
// Fiche ouverte en cours de visite (exemple Mairie de Val-Joli) pour voir les pistes se calculer.
const demo = () => ({ raison: 'Mairie de Val-Joli', adresse: '2 place de la Mairie, Val-Joli', tel: '03 29 00 41 12', contact: 'Mme Delphine Marchal, secrétaire de mairie',
  type: 'Mairie', taille: '1850', sites: '3', horaires: 'Lun, mar, jeu 9h-12h ; ven 14h-17h', decideur: ['Maire / président', 'Secrétaire de mairie'],
  imp_marque: 'MFP A3 couleur, environ 6 ans', imp_presta: 'Concurrent A', imp_ok: 'Moyen', imp_ko: ["Délais d'intervention"], imp_nb: '1', imp_mode: 'Location', imp_loyer: '189',
  imp_debut: iso(C.rel({ m: -55 })), imp_duree: '60', imp_vol: '4 000 / 900', tel_presta: 'Opérateur historique', tel_op: 'Autre', tel_ok: 'Moyen', tel_std: 'Aucun / lignes simples', tel_analog: '3', tel_usages: ['Téléphone', 'Alarme'], ach_equipe: 'Oui' });
// Coordonnées reprises du compte (seulement les questions de la fiche).
const preremplir = c => { const ids = new Set(questions().map(q => q.id)), a = {};
  Object.entries({ raison: c.nom, adresse: c.adresse, tel: c.tel, horaires: c.horaires }).forEach(([k, v]) => { if (ids.has(k) && answered(v)) a[k] = v; });
  return a; };
T.preremplir = preremplir;
// Fiche vide : en démonstration, l'exemple ci-dessus tant qu'aucun compte n'a été choisi ; sinon les coordonnées du compte.
const preparer = c => {
  if (S.ficheId || Object.keys(S.A).length) return;
  if (C.estDemo() && !S.ficheCompte) { S.A = demo(); S.sec = 2; } else { S.A = preremplir(c); S.sec = 0; }
  S.ficheCompte = c.id;
};
const oublier = () => { S.A = {}; S.sec = 0; S.ficheId = null; S.ficheLe = null; };
const compteFiche = () => {
  if (S.ficheCompte && !C.compte(S.ficheCompte)) { S.ficheCompte = null; oublier(); } // compte supprimé ou réattribué
  if (!S.ficheCompte && (S.ficheId || S.ficheLe)) oublier(); // session fermée entre-temps
  return C.compteDefaut(S.ficheCompte || 'valjoli');
};
// Droits : la fiche s'enregistre sur un compte que l'utilisateur peut modifier (la démonstration n'a pas de règles serveur).
const peutEcrire = () => { const c = C.compte(S.ficheCompte); return !!c && (C.estDemo() || !T.peutModifier || T.peutModifier(c)); };

// ---------- Enregistrement au fil de la saisie ----------
// Chaque modification part 0,8 s après la dernière, dans un seul échange « visite » (réponses + résumé). Les écritures se
// suivent (une seule création) ; hors connexion le Store les garde sur le poste et les envoie au retour du réseau.
let minuteur = null, chaine = Promise.resolve(), enVol = 0;
const suivi = {}; // par échange : { etat: 'en cours' | 'ok' | 'erreur', le, erreur }
const resume = A => {
  const n = questions().filter(q => answered(A[q.id])).length, l = pistesDe(A), m = [...new Set(l.map(p => p.m))];
  return `Fiche de prospection : ${n} réponse${n > 1 ? 's' : ''}${l.length ? `, ${l.length} piste${l.length > 1 ? 's' : ''} (${m.join(', ')})` : ''}`;
};
T.resumeFiche = resume;
const sauver = () => {
  clearTimeout(minuteur); minuteur = null;
  const id = S.ficheId, compte = S.ficheCompte; if (!id || !compte || !St() || !St().pret) return chaine;
  const reponses = Object.fromEntries(Object.entries(S.A).filter(([, v]) => answered(v)).map(([k, v]) => [k, O.copie(v)]));
  const ligne = { id, compte_id: String(compte), type: 'visite', date_interaction: S.ficheLe || O.maintenantISO(), reponses, texte: resume(S.A) };
  const ecrire = () => St().enregistrer('interactions', ligne);
  suivi[id] = { ...suivi[id], etat: 'en cours' };
  // Rien en cours : l'écriture part tout de suite (utile juste avant une déconnexion) ; sinon après la précédente.
  const p = enVol ? chaine.then(ecrire) : new Promise(r => r(ecrire()));
  enVol++;
  chaine = p.then(() => { suivi[id] = { etat: 'ok', le: new Date() }; },
    err => { console.error(err); const deja = suivi[id] && suivi[id].etat === 'erreur'; suivi[id] = { etat: 'erreur', erreur: (err && err.message) || "L'enregistrement n'a pas abouti" }; if (!deja) C.toast(`Fiche non enregistrée : ${suivi[id].erreur}`); })
    .then(() => { enVol--; majEtat(); });
  majEtat();
  return chaine;
};
// Envoie tout de suite ce qui attend encore (changement de compte, fiche vierge, compte-rendu…).
T.ficheFlush = () => (minuteur ? sauver() : chaine);
const modifie = () => {
  if (!peutEcrire()) { majEtat(); return; }
  if (!S.ficheId) { S.ficheId = O.uuid(); S.ficheLe = O.maintenantISO(); }
  clearTimeout(minuteur); minuteur = setTimeout(sauver, 800);
};
// Nouvelle fiche pour un compte (bouton « Remplir une fiche » du compte, liste des comptes). La fiche déjà commencée
// pour ce même compte est reprise ; sinon l'ancienne est envoyée et la nouvelle part des coordonnées du compte.
C.ficheNouvelle = compteId => {
  const id = compteId == null ? null : String(compteId);
  if (id && S.ficheId && S.ficheCompte === id) return false;
  T.ficheFlush(); oublier(); S.ficheCompte = id;
  return true;
};
// Ouvre une fiche enregistrée (historique du compte) pour la relire ou la compléter.
C.ficheVoir = id => {
  const l = St().ligne('interactions', id); if (!l || !l.reponses || !C.compte(l.compte_id)) { C.toast('Fiche introuvable'); return; }
  T.ficheFlush();
  S.ficheCompte = String(l.compte_id); S.ficheId = String(l.id); S.ficheLe = l.date_interaction; S.A = O.copie(l.reponses) || {}; S.sec = 0;
  if (location.hash === '#fiche') C.render(); else C.go('fiche');
};

// État affiché à côté du nom du compte. Le Store est lu directement : son événement « etat » arrive ici avant app.js.
const etatStore = () => (St() && St().pret ? St().etat() : C.etat());
const statutHTML = () => {
  const id = S.ficheId;
  if (!id) return `<span tabindex="0" data-tip="Chaque réponse est gardée sur cet appareil, même sans réseau, puis synchronisée.">enregistrée au fil de la saisie</span>`;
  if (!peutEcrire()) return `<span class="pill amb" tabindex="0" data-tip="Ce compte est suivi par un collègue : la fiche n'est pas enregistrée.">non enregistrée</span>`;
  const e = etatStore(), s = suivi[id], refus = (e.refusees || []).find(r => r.table === 'interactions' && r.ligne_id === id);
  if (refus) return `<span class="pill red" tabindex="0" data-tip="${esc(refus.message)}\nLa pastille de synchronisation permet d'annuler la modification.">${C.icon('alerte')}refusée par le serveur</span>`;
  if (s && s.etat === 'erreur') return `<span class="pill red" tabindex="0" data-tip="${esc(s.erreur)}">${C.icon('alerte')}non enregistrée</span>`;
  if (minuteur || (s && s.etat === 'en cours')) return '<span class="pill">enregistrement…</span>';
  const attente = St() && St().pret && St().file().some(x => x.table === 'interactions' && x.ligne_id === id);
  if (attente && e.enLigne === false) return `<span class="pill amb" tabindex="0" data-tip="Pas de réseau : la fiche est gardée sur cet appareil et part dès le retour du réseau.">${C.icon('cadenas')}gardée sur ce poste</span>`;
  if (attente) return `<span class="pill" tabindex="0" data-tip="Gardée sur cet appareil, en cours d'envoi au serveur.">envoi en cours</span>`;
  const l = St() && St().pret ? St().ligne('interactions', id) : null, d = s && s.le ? s.le : l ? O.lireDate(l.updated_at) : null;
  const quand = d ? (O.jourISO(d) === O.jourISO() ? ` à ${heure(d)}` : ` le ${C.fdate(d)}`) : '';
  return `<span class="pill ok" tabindex="0" data-tip="Fiche enregistrée et synchronisée : elle apparaît dans l'historique du compte.">${C.icon('check')}enregistrée${quand}</span>`;
};
const majEtat = () => { ['#fichestat', '#crstat'].forEach(s => { const el = C.$(s); if (el) el.innerHTML = statutHTML(); }); };
if (window.Store) window.Store.on('etat', majEtat);

// ---------- Affichage ----------
const champ = q => {
  const v = S.A[q.id], id = 'q_' + q.id, cache = visible(q) ? '' : ' hidden';
  const tag = q.t ? '' : ' <span class="pill teal" tabindex="0" data-tip="Question ajoutée à ta fiche papier. L\'admin peut la modifier.">ajout</span>';
  const lab = `<span>${esc(q.l)}${tag}</span>`;
  const aide = q.aide ? `<small class="sub">${esc(q.aide)}</small>` : '';
  if (AVEC_CHOIX.includes(q.ty)) {
    const sel = o => q.ty === 'multi' ? Array.isArray(v) && v.includes(o) : v === o;
    return `<div class="qf" role="group" aria-label="${esc(q.l)}" data-qw="${esc(q.id)}"${cache}><div class="ql">${lab}</div><div class="chips">${(q.o || []).map(o => `<button type="button" class="chip" data-q="${esc(q.id)}" data-v="${esc(o)}" aria-pressed="${sel(o)}">${esc(o)}</button>`).join('')}</div>${aide}</div>`;
  }
  if (q.ty === 'long') return `<label class="f qf" data-qw="${esc(q.id)}"${cache}>${lab}<textarea id="${esc(id)}" data-qi="${esc(q.id)}">${esc(v)}</textarea>${aide}</label>`;
  const type = q.ty === 'date' ? 'date' : q.ty === 'num' || q.ty === 'eur' ? 'number' : 'text';
  return `<label class="f qf" data-qw="${esc(q.id)}"${cache}>${lab}<span class="unit">${q.ty === 'eur' ? '<i>€</i>' : ''}<input type="${type}" id="${esc(id)}" data-qi="${esc(q.id)}" value="${esc(v)}" ${type === 'number' ? 'min="0" inputmode="decimal"' : ''}></span>${aide}</label>`;
};
const drawPistes = () => {
  const l = pistesDe(S.A), el = C.$('#pistes'); if (!el) return;
  el.innerHTML = `<div class="bandh"><h2>Pistes détectées</h2><span class="cnt">${l.length}</span></div>` + (l.map(p => `<div class="row piste"><span class="sq ${C.mc(p.m)}" aria-hidden="true"></span><div class="t">${esc(texteP(p, S.A))}<br><small>${esc(p.m)}</small></div>${p.p === 1 ? '<span class="pill red">priorité</span>' : ''}</div>`).join('') || '<p class="empty">Les pistes apparaissent ici au fil des réponses.</p>');
  const b = C.$('#voirpistes'); if (b) b.textContent = l.length + ' piste' + (l.length > 1 ? 's' : '');
};
// Mises à jour sur place (sans redessiner la section) : le focus et la saisie en cours ne bougent pas.
const majSteps = () => {
  const st = C.$('#steps'); if (!st) return;
  sections().forEach((x, i) => { const b = st.querySelector(`[data-sec="${i}"]`); if (!b) return;
    const v = x.qs.filter(visible), n = v.filter(q => answered(S.A[q.id])).length;
    b.classList.toggle('full', n === v.length); b.querySelector('small').innerHTML = `<i style="--p:${v.length ? (n / v.length).toFixed(3) : 0}"></i>${n}/${v.length}`; });
};
const majVisibles = () => { const f = C.$('#qform'); if (f) f.querySelectorAll('[data-qw]').forEach(w => { const q = question(w.dataset.qw); w.hidden = !!q && !visible(q); }); };
const majChoix = q => { const f = C.$('#qform'); if (f) f.querySelectorAll('[data-q]').forEach(b => { if (b.dataset.q === q.id) b.setAttribute('aria-pressed', q.ty === 'multi' ? (S.A[q.id] || []).includes(b.dataset.v) : S.A[q.id] === b.dataset.v); }); };
const apresReponse = q => { if (q) majChoix(q); majVisibles(); majSteps(); drawPistes(); modifie(); majEtat(); };
const drawForm = () => {
  const el = C.$('#qform'), st = C.$('#steps'); if (!el || !st) return;
  const secs = sections(); S.sec = Math.max(0, Math.min(secs.length - 1, Number(S.sec) || 0));
  const s = secs[S.sec];
  el.innerHTML = `<div class="bandh"><h2 tabindex="-1">${esc(s.titre)} <span class="sub">${S.sec + 1} / ${secs.length}</span></h2><button class="btn sm pist-btn" id="voirpistes"></button></div><div class="grid">${s.qs.map(champ).join('')}</div>
    <div class="acts sec-acts"><button class="btn" id="prev" ${S.sec === 0 ? 'disabled' : ''}>Précédente</button>
    ${S.sec < secs.length - 1 ? '<button class="btn pri" id="next">Suivante</button>' : '<button class="btn pri" id="finir">Terminer la fiche</button>'}</div>`;
  st.innerHTML = secs.map((x, i) => `<button class="step" data-sec="${i}" aria-current="${i === S.sec}"><span>${esc(x.titre)}</span><small></small></button>`).join('');
  majSteps();
  // Sur téléphone, les sections défilent en bandeau : on centre la section en cours sans faire bouger la page.
  if (st.scrollWidth > st.clientWidth) { const cur = st.querySelector('[aria-current=true]'); st.scrollLeft = cur.offsetLeft - st.clientWidth / 2 + cur.offsetWidth / 2; }
  drawPistes();
};
// Changement de section : le focus revient sur le bouton utilisé (ou sur le titre de la section).
const allerA = (sec, bouton) => {
  S.sec = sec; drawForm();
  const b = bouton && (bouton.id ? C.$('#qform #' + bouton.id) : C.$(`#steps [data-sec="${S.sec}"]`));
  (b && !b.disabled ? b : C.$('#qform h2')).focus({ preventScroll: true });
};

C.screens.fiche = { render() {
  T.noterFocus('fiche');
  const c = compteFiche(); preparer(c);
  const mes = C.mesComptes(), liste = mes.some(x => x.id === c.id) ? mes : [c, ...mes];
  const choix = liste.length > 1 ? `<select id="fichecpt" class="inline-sel" aria-label="Compte visité">${liste.map(x => `<option value="${esc(x.id)}" ${x.id === c.id ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select>` : `${esc(c.nom)}, `;
  return `<div class="head" data-ecran="fiche"><div><h1>Fiche de prospection</h1><p>${choix}<span id="fichestat">${statutHTML()}</span></p></div>
    <div class="acts"><button class="btn" id="imprimerfiche">${C.icon('print')}Imprimer</button><button class="btn" id="vider">Fiche vierge</button><button class="btn pri" id="finir2">${C.icon('check')}Compte-rendu</button></div></div>
    <div class="fiche"><nav class="steps" id="steps" aria-label="Sections"></nav><section class="card" id="qform"></section><aside class="card pist" id="pistes" aria-live="polite"></aside></div>`;
}, after() { drawForm(); T.rendreFocus('fiche'); } };

// ---------- Compte-rendu et suites ----------
const nombre = v => { const x = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return isFinite(x) && x > 0 ? x : null; };
// Montant estimé d'une affaire : 12 mois de la dépense relevée (loyer copieurs, budget télécom) ; sinon à chiffrer.
const estimer = (m, A) => { const v = m === 'Copieurs' ? nombre(A.imp_loyer) : m === 'Téléphonie' ? nombre(A.tel_budget) : null; return v ? Math.round(v * 12) : null; };
// Une affaire par métier détecté (piste la plus prioritaire), sauf si une affaire de ce métier est déjà en cours ;
// une relance : date de relance de la fiche, sinon dans 7 jours, avec la prochaine action pour motif.
T.suitesDe = (compteId, A, le) => {
  const id = String(compteId), ouvertes = St().par('opportunites', 'compte_id', id).filter(o => o.etape !== 'gagne' && o.etape !== 'perdu');
  const vus = new Set(), affaires = [], deja = [];
  pistesDe(A).filter(p => C.METIERS.includes(p.m)).forEach(p => {
    if (vus.has(p.m)) return; vus.add(p.m);
    const code = window.Vue.code('metier', p.m);
    if (ouvertes.some(o => o.metier === code || (code === 'telephonie' && o.metier === 'mobile'))) { deja.push(p.m); return; }
    affaires.push({ m: p.m, metier: code, titre: texteP(p, A).slice(0, 200), montant: estimer(p.m, A) });
  });
  const date = /^\d{4}-\d{2}-\d{2}$/.test(A.relance || '') ? A.relance : null;
  const action = typeof A.action === 'string' && A.action && A.action !== 'Rien pour le moment' ? A.action : null;
  let relance = null, relanceDeja = false;
  if (date || action || affaires.length) {
    const j7 = O.midi(); j7.setDate(j7.getDate() + 7);
    relance = { echeance: date || O.jourISO(j7), motif: `${action || 'Relancer'} (suite à la visite du ${C.fdate(O.lireDate(le) || new Date())})` };
    if (St().par('relances', 'compte_id', id).some(r => !r.faite && r.echeance === relance.echeance && r.motif === relance.motif)) { relance = null; relanceDeja = true; }
  }
  return { affaires, relance, deja, relanceDeja };
};
T.creerSuites = async (compteId, A, le) => {
  const s = T.suitesDe(compteId, A, le), id = String(compteId);
  for (const a of s.affaires) await St().enregistrer('opportunites', { compte_id: id, titre: a.titre, metier: a.metier, etape: 'decouverte', source: 'Fiche de prospection', ...(a.montant != null ? { montant: a.montant } : {}) });
  if (s.relance) await St().enregistrer('relances', { compte_id: id, echeance: s.relance.echeance, motif: s.relance.motif });
  return s;
};
const compteRendu = () => {
  T.ficheFlush();
  const c = C.compte(S.ficheCompte), a = S.A, l = pistesDe(a), le = O.lireDate(S.ficheLe) || new Date();
  const s = c ? T.suitesDe(c.id, a, S.ficheLe) : { affaires: [], relance: null, deja: [] }, ok = !!c && peutEcrire(), nb = s.affaires.length;
  const lib = nb && s.relance ? `Créer ${nb} affaire${nb > 1 ? 's' : ''} et la relance` : nb ? `Créer ${nb} affaire${nb > 1 ? 's' : ''}` : s.relance ? 'Programmer la relance' : '';
  const suites = [...s.affaires.map(x => `<div class="row"><span class="met ${C.mc(x.m)}">${esc(x.m)}</span><div class="t">${esc(x.titre)}<br><small>${x.montant != null ? `${C.eur(x.montant)} estimés sur 12 mois` : 'montant à chiffrer'}</small></div></div>`),
    ...(s.relance ? [`<div class="row"><span class="pill">Relance</span><div class="t">${esc(s.relance.motif)}<br><small>le ${C.fdate(O.lireDate(s.relance.echeance))}</small></div></div>`] : [])].join('');
  // La partie .paper est la feuille imprimée (bouton PDF) ; le statut et les boutons restent à l'écran.
  C.modal(`<h2>Compte-rendu de visite</h2><p class="sub">${esc(a.raison || (c && c.nom) || 'Structure')}, le ${C.fdate(le)}, par ${esc(C.me().nom)}</p>
    <p class="mt" id="crstat">${statutHTML()}</p>
    <div class="paper">${C.entete('Compte-rendu de visite', C.fdate(le))}
    <p class="pm"><span>Structure : ${esc(a.raison || (c && c.nom) || '')}</span> · <span>Commercial : ${esc(C.me().nom)}</span></p>
    <div class="grid g2 mt2"><div><h3>Situation actuelle</h3><p>Copieurs : ${esc(a.imp_presta || '?')}, ${esc(a.imp_mode || '?')}${a.imp_loyer ? ', ' + esc(a.imp_loyer) + ' €/mois' : ''}.<br>Téléphonie : ${esc(a.tel_op || '?')}, ${esc(a.tel_analog || 0)} ligne(s) analogique(s).<br>Internet : ${esc(a.net_lien || '?')}.<br>Informatique : ${esc(a.it_presta || '?')}.</p></div>
    <div><h3>Pistes (${l.length})</h3><ul>${l.map(p => `<li>${esc(texteP(p, a))}</li>`).join('')}</ul></div></div>
    <div class="suites mt2"><h3>Suites</h3>${suites || `<p class="empty">${s.deja.length || s.relanceDeja ? 'Rien de nouveau à créer : les suites de cette visite existent déjà.' : 'Rien à créer : aucune piste sur nos métiers, ni relance prévue.'}</p>`}
      ${s.deja.length ? `<p class="sub mt">Affaire déjà en cours, pas recréée : ${esc(s.deja.join(', '))}.</p>` : ''}
      ${s.affaires.some(x => x.montant != null) ? '<p class="sub mt">Montants estimés sur 12 mois à partir du loyer ou du budget mensuel relevés : à ajuster dans le pipeline.</p>' : ''}</div></div>
    <div class="acts mt2">${lib ? `<button class="btn pri" id="creeropps" data-close ${ok ? '' : 'disabled'}>${lib}</button>` : ''}<button class="btn" id="lancerimpression">${C.icon('print')}PDF</button><button class="btn" data-close>Fermer</button></div>`);
};
const creerSuites = () => {
  const c = C.compte(S.ficheCompte); if (!c || !peutEcrire()) return;
  const A = O.copie(S.A), le = S.ficheLe;
  T.ficheFlush().then(() => T.creerSuites(c.id, A, le)).then(s => {
    const n = s.affaires.length, msg = [n ? `${n} affaire${n > 1 ? 's' : ''} créée${n > 1 ? 's' : ''}` : '', s.relance ? `relance programmée le ${C.fdate(O.lireDate(s.relance.echeance))}` : ''].filter(Boolean).join(', ');
    if (msg) T.dit(cap(msg)); else C.toast('Déjà créé : rien de nouveau');
  }).catch(err => { console.error(err); C.toast(err && err.message ? err.message : "L'enregistrement n'a pas abouti"); });
};

// ---------- Impression ----------
// Une feuille A4 : pré-remplie avec ce que l'on sait déjà (le reste en blanc), ou vierge pour en avoir d'avance.
const repTexte = (q, v) => q.ty === 'date' ? C.fdate(new Date(v + 'T12:00')) : q.ty === 'eur' ? v + ' €' : v;
const feuille = (a, vierge) => `<div class="paper">${C.entete('Fiche de prospection', 'Date : ' + (vierge ? '___ / ___ / ______' : C.fdate(new Date())))}
  <p class="pm"><span>Structure : ${vierge ? '______________________________' : esc(a.raison || '')}</span><span>Commercial : ${vierge ? '______________' : esc(C.me().nom)}</span></p>
  ${sections().map(s => `<div class="pb">${esc(s.titre)}</div><div class="pg">${s.qs.map(q => {
    const v = vierge ? undefined : a[q.id], cond = q.show ? ` <i>(${esc(q.si || 'selon la réponse précédente')})</i>` : '';
    const rep = q.o ? `<span class="po">${q.o.map(o => { const on = Array.isArray(v) ? v.includes(o) : v === o; return `<span${on ? ' class="on"' : ''}>${on ? '☒' : '☐'} ${esc(o)}</span>`; }).join('')}</span>`
      : answered(v) ? `<span class="pa">${esc(repTexte(q, v))}</span>` : q.ty === 'long' ? '<span class="pl"></span><span class="pl"></span>' : '<span class="pl"></span>';
    return `<div class="pq ${q.ty === 'long' ? 'w' : ''}"><span>${esc(q.l)}${cond}</span>${rep}</div>`; }).join('')}</div>`).join('')}</div>`;
const imprimer = (mode = S.printMode || 'connu') => {
  S.printMode = mode; const vierge = mode === 'vierge';
  C.modal(`<h2>Imprimer la fiche</h2><p class="sub">${vierge ? 'Fiche vierge, à remplir à la main' : esc(S.A.raison || 'Structure') + ' : les réponses connues sont imprimées, les autres cases restent vides'}</p>
    <div class="chips" role="group" aria-label="Contenu de la fiche"><button class="chip" data-print="connu" aria-pressed="${!vierge}">Pré-remplie</button><button class="chip" data-print="vierge" aria-pressed="${vierge}">Vierge</button></div>
    ${feuille(S.A, vierge)}
    <div class="acts"><button class="btn pri" id="lancerimpression">${C.icon('print')}Imprimer ou PDF</button><button class="btn" data-close>Fermer</button></div>`);
};

// ---------- Événements ----------
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.q !== undefined && t.closest('#qform')) {
    const q = question(t.dataset.q), v = t.dataset.v; if (!q) return;
    if (q.ty === 'multi') { const cur = Array.isArray(S.A[q.id]) ? S.A[q.id] : []; S.A[q.id] = cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v]; } else S.A[q.id] = S.A[q.id] === v ? '' : v;
    apresReponse(q);
  }
  if (t.dataset.sec !== undefined && t.closest('#steps')) allerA(+t.dataset.sec, t);
  if (t.id === 'prev' && S.sec > 0) allerA(S.sec - 1, t);
  if (t.id === 'next') { allerA(S.sec + 1, t); C.$('#qform').scrollIntoView({ block: 'nearest' }); }
  if (t.id === 'finir' || t.id === 'finir2') compteRendu();
  if (t.id === 'imprimerfiche') imprimer();
  if (t.dataset.print) { imprimer(t.dataset.print); C.$(`[data-print="${t.dataset.print}"]`).focus(); }
  // Impression de la feuille ouverte (les règles @media print de ecrans.css n'impriment que la feuille).
  if (t.id === 'lancerimpression') { if (C.$('#modal .paper')) window.Natif.imprimer().catch(err => C.toast(err && err.message ? err.message : 'Impression impossible')); else C.toast('Rien à imprimer ici'); }
  if (t.id === 'voirpistes') C.$('#pistes').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (t.id === 'vider') {
    const c = compteFiche(), avant = !!S.ficheId;
    T.ficheFlush(); oublier(); S.ficheCompte = c.id; S.A = preremplir(c);
    drawForm(); majEtat();
    C.toast(avant ? "Nouvelle fiche : la précédente reste dans l'historique du compte" : 'Nouvelle fiche, coordonnées reprises du compte');
  }
  if (t.id === 'creeropps') creerSuites();
});
document.addEventListener('input', e => { const id = e.target.dataset && e.target.dataset.qi; if (id && e.target.closest('#qform')) { S.A[id] = e.target.value; apresReponse(null); } });
document.addEventListener('change', e => { if (e.target.id === 'fichecpt') { C.ficheNouvelle(e.target.value); C.render(); } });
// Avant une déconnexion (le Store s'arrête aussitôt), la fermeture de l'appli ou un rechargement : ce qui attend
// part tout de suite dans le Store (file d'envoi gardée sur le poste).
document.addEventListener('click', e => { if (minuteur && e.target.closest && e.target.closest('#logout,#logoutok,#quitter')) sauver(); }, true);
addEventListener('pagehide', () => { if (minuteur) sauver(); });
}
