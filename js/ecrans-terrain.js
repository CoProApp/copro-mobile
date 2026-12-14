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
    <div class="acts">${C.tel() ? '' : `<button class="btn" id="imprimerfiche">${C.icon('print')}Imprimer</button>`}<button class="btn" id="vider">Fiche vierge</button><button class="btn pri" id="finir2">${C.icon('check')}Compte-rendu</button></div></div>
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
  const { contrats, contratsDeja, contratsNous } = contratsSuites(id, A);
  return { affaires, relance, deja, relanceDeja, contrats, contratsDeja, contratsNous };
};
// Contrats relevés sur place, un par métier renseigné. Un contrat du même métier déjà connu est complété (même
// prestataire, ou le seul de ce métier) ; le nôtre n'est jamais remplacé par ce qu'a dit le client.
const jourOk = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const entier = v => { const n = nombre(v); return n != null && Number.isInteger(n) && n <= 240 ? n : null; };
const deuxNombres = v => String(v || '').split('/').map(x => { const m = /\d[\d\s]*(?:[.,]\d+)?/.exec(x); return m ? nombre(m[0]) : null; });
const joindre = l => l.filter(Boolean).join(', ') || null;
const normP = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
T.contratsDe = A => {
  const l = [], t = (v, n = 120) => texte(v, n);
  if (t(A.imp_presta) || t(A.imp_marque) || jourOk(A.imp_debut) || nombre(A.imp_loyer)) {
    const [cnb, ccoul] = deuxNombres(A.imp_cc), loyer = A.imp_mode !== 'Achat' ? nombre(A.imp_loyer) : null, nb = entier(A.imp_nb);
    l.push({ m: 'Copieurs', metier: 'copieurs', prestataire: t(A.imp_presta),
      detail: joindre([t(A.imp_marque), nb ? `${nb} copieur${nb > 1 ? 's' : ''}` : '', Array.isArray(A.imp_format) ? A.imp_format.join(' + ') : '', A.imp_mode === 'Achat' ? 'matériel acheté' : '']),
      debut: jourOk(A.imp_debut), duree_mois: entier(A.imp_duree), loyer, periodicite: loyer != null ? 'mois' : null, cout_page_nb: cnb, cout_page_couleur: ccoul });
  }
  const op = typeof A.tel_op === 'string' && A.tel_op && A.tel_op !== 'Autre' ? A.tel_op : null, budget = nombre(A.tel_budget);
  if (t(A.tel_presta) || op || jourOk(A.tel_fin) || budget) {
    const analog = entier(A.tel_analog);
    l.push({ m: 'Téléphonie', metier: 'telephonie', prestataire: t(A.tel_presta) || op,
      detail: joindre([t(A.tel_std), analog ? `${analog} ligne${analog > 1 ? 's' : ''} analogique${analog > 1 ? 's' : ''}` : '', t(A.tel_postes) ? 'postes ' + t(A.tel_postes) : '', op && t(A.tel_presta) && normP(op) !== normP(A.tel_presta) ? 'lignes ' + op : '']),
      fin: jourOk(A.tel_fin), loyer: budget, periodicite: budget != null ? 'mois' : null });
  }
  if (typeof A.net_lien === 'string' && A.net_lien) l.push({ m: 'Internet', metier: 'internet', prestataire: null, detail: 'Lien ' + A.net_lien });
  if (t(A.it_presta) || t(A.it_mat) || t(A.it_engag)) {
    const postes = entier(A.it_postes);
    l.push({ m: 'Informatique', metier: 'informatique', prestataire: t(A.it_presta), detail: joindre([t(A.it_mat), t(A.it_marque, 80), postes ? `${postes} postes` : '']), notes: t(A.it_engag, 300) ? 'Engagement : ' + t(A.it_engag, 300) : null });
  }
  return l.map(k => { if (k.debut && k.duree_mois && !k.fin && T.finContrat) k.fin = T.finContrat(k.debut, k.duree_mois); return k; });
};
const CHAMPS_K = ['prestataire', 'detail', 'debut', 'fin', 'duree_mois', 'loyer', 'periodicite', 'cout_page_nb', 'cout_page_couleur', 'notes'];
const contratsSuites = (id, A) => {
  const connus = St().par('contrats', 'compte_id', id).filter(k => !k.deleted_at), contrats = [], contratsDeja = [], contratsNous = [];
  T.contratsDe(A).forEach(x => {
    const memes = connus.filter(k => k.metier === x.metier);
    if (memes.some(k => k.est_notre_contrat)) { contratsNous.push(x.m); return; }
    const cible = (x.prestataire && memes.find(k => normP(k.prestataire) === normP(x.prestataire))) || (memes.length === 1 ? memes[0] : null);
    const champs = {}; CHAMPS_K.forEach(c => { if (x[c] != null && (!cible || String(cible[c] == null ? '' : cible[c]) !== String(x[c]))) champs[c] = x[c]; });
    if (!Object.keys(champs).length) { contratsDeja.push(x.m); return; }
    contrats.push({ m: x.m, metier: x.metier, id: cible ? String(cible.id) : null, champs, prestataire: x.prestataire || (cible && cible.prestataire) || null, fin: x.fin || (cible && cible.fin) || null });
  });
  return { contrats, contratsDeja, contratsNous };
};
T.creerSuites = async (compteId, A, le) => {
  const s = T.suitesDe(compteId, A, le), id = String(compteId);
  for (const k of s.contrats) await St().enregistrer('contrats', k.id ? { id: k.id, ...k.champs } : { compte_id: id, metier: k.metier, est_notre_contrat: false, ...k.champs, source: 'Fiche de prospection' });
  for (const a of s.affaires) await St().enregistrer('opportunites', { compte_id: id, titre: a.titre, metier: a.metier, etape: 'decouverte', source: 'Fiche de prospection', ...(a.montant != null ? { montant: a.montant } : {}) });
  if (s.relance) await St().enregistrer('relances', { compte_id: id, echeance: s.relance.echeance, motif: s.relance.motif });
  return s;
};
const compteRendu = () => {
  T.ficheFlush();
  const c = C.compte(S.ficheCompte), a = S.A, l = pistesDe(a), le = O.lireDate(S.ficheLe) || new Date();
  const s = c ? T.suitesDe(c.id, a, S.ficheLe) : { affaires: [], relance: null, deja: [], contrats: [], contratsDeja: [], contratsNous: [] }, ok = !!c && peutEcrire(), nb = s.affaires.length, nk = s.contrats.length;
  const parts = [nk ? `${nk} contrat${nk > 1 ? 's' : ''}` : '', nb ? `${nb} affaire${nb > 1 ? 's' : ''}` : '', s.relance ? 'la relance' : ''].filter(Boolean);
  const lib = parts.length ? 'Enregistrer ' + (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' et ' + parts[parts.length - 1] : parts[0]) : '';
  // Rendez-vous noté sur la fiche (jour seulement) : à planifier avec l'heure, s'il n'existe pas déjà ce jour-là.
  const jourRdv = jourOk(a.rdv) && O.joursEntre(a.rdv) >= 0 ? a.rdv : null;
  const rdvDeja = !!(c && jourRdv && St().par('rdv', 'compte_id', c.id).some(r => !r.deleted_at && r.statut !== 'annule' && O.jourISO(O.lireDate(r.debut)) === jourRdv));
  const ligneRdv = c && jourRdv ? `<div class="row"><span class="pill">RDV</span><div class="t">Rendez-vous le ${C.fdate(O.lireDate(jourRdv))}${a.rdv_contact ? ' avec ' + esc(a.rdv_contact) : ''}<br><small>${rdvDeja ? 'déjà dans ton agenda' : "l'heure reste à fixer"}</small></div>${!rdvDeja && ok && C.planifierRdv ? '<button class="btn sm" id="planrdv">Planifier</button>' : ''}</div>` : '';
  const suites = [...s.contrats.map(x => `<div class="row"><span class="met ${C.mc(x.m)}">${esc(x.m)}</span><div class="t">${x.id ? 'Contrat complété' : 'Contrat relevé'}${x.prestataire ? ' chez ' + esc(x.prestataire) : ''}<br><small>${[x.fin ? 'fin le ' + C.fdate(O.lireDate(x.fin)) : 'fin inconnue', x.champs.loyer != null ? C.eur(x.champs.loyer) + ' par mois' : ''].filter(Boolean).join(', ')}</small></div></div>`),
    ...s.affaires.map(x => `<div class="row"><span class="met ${C.mc(x.m)}">${esc(x.m)}</span><div class="t">${esc(x.titre)}<br><small>${x.montant != null ? `${C.eur(x.montant)} estimés sur 12 mois` : 'montant à chiffrer'}</small></div></div>`),
    ...(s.relance ? [`<div class="row"><span class="pill">Relance</span><div class="t">${esc(s.relance.motif)}<br><small>le ${C.fdate(O.lireDate(s.relance.echeance))}</small></div></div>`] : [])].join('');
  // La partie .paper est la feuille imprimée (bouton PDF) ; le statut et les boutons restent à l'écran.
  C.modal(`<h2>Compte-rendu de visite</h2><p class="sub">${esc(a.raison || (c && c.nom) || 'Structure')}, le ${C.fdate(le)}, par ${esc(C.me().nom)}</p>
    <p class="mt" id="crstat">${statutHTML()}</p>
    <div class="paper">${C.entete('Compte-rendu de visite', C.fdate(le))}
    <p class="pm"><span>Structure : ${esc(a.raison || (c && c.nom) || '')}</span> · <span>Commercial : ${esc(C.me().nom)}</span></p>
    <div class="grid g2 mt2"><div><h3>Situation actuelle</h3><p>Copieurs : ${esc(a.imp_presta || '?')}, ${esc(a.imp_mode || '?')}${a.imp_loyer ? ', ' + esc(a.imp_loyer) + ' €/mois' : ''}.<br>Téléphonie : ${esc(a.tel_op || '?')}, ${esc(a.tel_analog || 0)} ligne(s) analogique(s).<br>Internet : ${esc(a.net_lien || '?')}.<br>Informatique : ${esc(a.it_presta || '?')}.</p></div>
    <div><h3>Pistes (${l.length})</h3><ul>${l.map(p => `<li>${esc(texteP(p, a))}</li>`).join('')}</ul></div></div>
    <div class="suites mt2"><h3>Suites</h3>${suites || `<p class="empty">${s.deja.length || s.relanceDeja || s.contratsDeja.length || s.contratsNous.length ? 'Rien de nouveau à créer : les suites de cette visite existent déjà.' : 'Rien à créer : aucune piste sur nos métiers, ni relance prévue.'}</p>`}${ligneRdv}
      ${s.contratsDeja.length ? `<p class="sub mt">Contrat déjà connu, rien à changer : ${esc(s.contratsDeja.join(", "))}.</p>` : ""}${s.contratsNous.length ? `<p class="sub mt">Équipé par nous, contrat gardé tel quel : ${esc(s.contratsNous.join(", "))}.</p>` : ""}
      ${s.deja.length ? `<p class="sub mt">Affaire déjà en cours, pas recréée : ${esc(s.deja.join(', '))}.</p>` : ''}
      ${s.affaires.some(x => x.montant != null) ? '<p class="sub mt">Montants estimés sur 12 mois à partir du loyer ou du budget mensuel relevés : à ajuster dans le pipeline.</p>' : ''}</div></div>
    <div class="acts mt2">${lib ? `<button class="btn pri" id="creeropps" data-close ${ok ? '' : 'disabled'}>${lib}</button>` : ''}<button class="btn" id="lancerimpression">${C.icon('print')}PDF</button><button class="btn" data-close>Fermer</button></div>`);
};
const creerSuites = () => {
  const c = C.compte(S.ficheCompte); if (!c || !peutEcrire()) return;
  const A = O.copie(S.A), le = S.ficheLe;
  T.ficheFlush().then(() => T.creerSuites(c.id, A, le)).then(s => {
    const n = s.affaires.length, k = s.contrats.length, msg = [k ? `${k} contrat${k > 1 ? "s" : ""} enregistré${k > 1 ? "s" : ""}` : "", n ? `${n} affaire${n > 1 ? 's' : ''} créée${n > 1 ? 's' : ''}` : '', s.relance ? `relance programmée le ${C.fdate(O.lireDate(s.relance.echeance))}` : ''].filter(Boolean).join(', ');
    if (msg) T.dit(cap(msg)); else C.toast('Déjà créé : rien de nouveau');
  }).catch(err => { console.error(err); C.toast(err && err.message ? err.message : "L'enregistrement n'a pas abouti"); });
};

// ---------- Impression ----------
// Une feuille A4 : pré-remplie avec ce que l'on sait déjà (le reste en blanc), ou vierge pour en avoir d'avance.
const repTexte = (q, v) => q.ty === 'date' ? C.fdate(new Date(v + 'T12:00')) : q.ty === 'eur' ? v + ' €' : v;
const feuille = (a, vierge, le, cls = '') => `<div class="paper${cls}">${C.entete('Fiche de prospection', 'Date : ' + (vierge ? '___ / ___ / ______' : C.fdate(le || new Date())))}
  <p class="pm"><span>Structure : ${vierge ? '______________________________' : esc(a.raison || '')}</span><span>Commercial : ${vierge ? '______________' : esc(C.me().nom)}</span></p>
  ${sections().map(s => `<div class="pb">${esc(s.titre)}</div><div class="pg">${s.qs.map(q => {
    const v = vierge ? undefined : a[q.id], cond = q.show ? ` <i>(${esc(q.si || 'selon la réponse précédente')})</i>` : '';
    const rep = q.o ? `<span class="po">${q.o.map(o => { const on = Array.isArray(v) ? v.includes(o) : v === o; return `<span${on ? ' class="on"' : ''}>${on ? '☒' : '☐'} ${esc(o)}</span>`; }).join('')}</span>`
      : answered(v) ? `<span class="pa">${esc(repTexte(q, v))}</span>` : q.ty === 'long' ? '<span class="pl"></span><span class="pl"></span>' : '<span class="pl"></span>';
    return `<div class="pq ${q.ty === 'long' ? 'w' : ''}"><span>${esc(q.l)}${cond}</span>${rep}</div>`; }).join('')}</div>`).join('')}</div>`;
// Fiche à emporter pour un compte de la tournée : la dernière fiche connue (sans « Notes et suite »,
// propre à chaque visite), puis les coordonnées à jour du compte. le : jour de la tournée.
T.reponsesConnues = c => {
  const der = St().par('interactions', 'compte_id', c.id).filter(l => l.type === 'visite' && l.reponses && typeof l.reponses === 'object')
    .sort((x, y) => (String(x.date_interaction) < String(y.date_interaction) ? 1 : -1))[0];
  const propres = new Set(sections().filter(s => /notes|suite/i.test(s.titre)).flatMap(s => s.qs.map(q => q.id))), ids = new Set(questions().map(q => q.id)), a = {};
  if (der) Object.entries(der.reponses).forEach(([k, v]) => { if (ids.has(k) && !propres.has(k) && answered(v)) a[k] = O.copie(v); });
  return { ...a, ...preremplir(c) };
};
T.feuilleCompte = (c, le, cls = '') => feuille(T.reponsesConnues(c), false, le, cls);
// Fiche vierge à remplir à la main en clientèle : générique (ni structure, ni commercial, ni réponse pré-remplis),
// logo de la société (Administration), toutes les questions du questionnaire de l'équipe, sur une seule page A4.
// La feuille fait 190 mm de large à l'écran comme à l'impression : sa hauteur mesurée ici est celle du papier ;
// au-delà d'une page, elle est réduite (zoom) pour tenir.
const champVierge = q => q.o ? `<span class="f1o">${q.o.map(o => `<span>☐ ${esc(o)}</span>`).join('')}</span>`
  : q.ty === 'date' ? '<span class="f1d">____ / ____ / ________</span>'
  : q.ty === 'long' ? '<span class="f1l"></span><span class="f1l"></span>'
  : `<span class="f1l"></span>${q.ty === 'eur' ? '<span class="f1u">€</span>' : ''}`;
const questionVierge = q => `<div class="f1q${q.ty === 'long' ? ' w' : ''}${q.o && q.o.join('').length > 34 ? ' c' : ''}"><span class="f1k">${esc(q.l)}</span>${champVierge(q)}</div>`;
const feuilleVierge = () => { const [tete, ...reste] = sections();
  return `<div class="paper fiche1">${C.entete('Fiche de prospection', '', true)}
  <div class="f1m"><div class="f1q"><span class="f1k">Date de la visite</span><span class="f1d">____ / ____ / ________</span></div><div class="f1q"><span class="f1k">Commercial</span><span class="f1l"></span></div></div>
  ${tete ? `<div class="f1s f1top"><div class="f1t">${esc(tete.titre)}</div><div class="f1g">${tete.qs.map(questionVierge).join('')}</div></div>` : ''}
  <div class="f1c">${reste.map(s => `<div class="f1s"><div class="f1t">${esc(s.titre)}</div>${s.qs.map(questionVierge).join('')}</div>`).join('')}</div></div>`; };
const PAGE_MM = 274, PX_MM = 96 / 25.4;
// Mesure immédiate (la feuille vient d'être insérée, la mise en page est synchrone).
const ajusterFiche = () => { const f = C.$('#sheet .fiche1'); if (!f) return;
  // Sans la marge intérieure de l'écran : sur le papier, la feuille n'en a pas.
  f.style.zoom = ''; const cs = getComputedStyle(f), h = f.scrollHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), max = PAGE_MM * PX_MM, z = h > max ? Math.floor(max / h * 100) / 100 : 1;
  if (z < 1) f.style.zoom = String(z);
  const n = C.$('#f1zoom'); if (n) n.textContent = z < 0.8 ? `Questionnaire long : la fiche est réduite à ${Math.round(z * 100)} % pour tenir sur une page.` : ''; };
const logoActuel = () => (C.pilotage && C.pilotage.logo ? C.pilotage.logo() : null);
const imprimer = () => {
  const sansLogo = !logoActuel() && !C.estDemo(), admin = C.isAdmin();
  C.modal(`<h2>Fiche de prospection</h2><p class="sub">Fiche vierge d'une page, à remplir à la main chez le client.</p>
    ${sansLogo ? `<div class="alerte info">${C.icon('info')}<span>${admin ? "Aucun logo réglé : ajoute celui de ta société, il s'imprime en haut de la fiche et des documents remis aux clients." : "Aucun logo réglé : ton administrateur l'ajoute dans Administration, il s'imprimera en haut de la fiche."}</span>${admin ? `<button class="btn sm" id="fichelogo">${C.icon('import')}Choisir le logo</button><input type="file" id="fichelogofile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>` : ''}</div>` : ''}
    ${feuilleVierge()}
    <p class="sub" id="f1zoom"></p>
    <div class="acts"><button class="btn pri" id="lancerimpression">${C.icon('print')}Imprimer ou PDF</button><button class="btn" data-close>Fermer</button></div>`, true);
  ajusterFiche();
};
document.addEventListener('change', e => { const el = e.target; if (el.id !== 'fichelogofile') return; const fi = el.files && el.files[0]; el.value = ''; if (!fi || !C.pilotage) return;
  C.pilotage.preparerLogo(fi).then(C.pilotage.definirLogo).then(() => { C.toast('Logo enregistré : il figure sur la fiche et les documents remis au client'); if (C.$('#sheet .fiche1')) imprimer(); })
    .catch(err => C.toast(err && err.message ? err.message : "Le logo n'a pas pu être enregistré")); });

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
  if (t.id === 'fichelogo') { const i = C.$('#fichelogofile'); if (i) i.click(); }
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
  if (t.id === 'planrdv') { const c = C.compte(S.ficheCompte), a = S.A; if (c && C.planifierRdv) C.planifierRdv(c.id, { date: a.rdv, objet: a.rdv_contact ? 'Rendez-vous avec ' + String(a.rdv_contact).slice(0, 150) : 'Rendez-vous' }); }
});
document.addEventListener('input', e => { const id = e.target.dataset && e.target.dataset.qi; if (id && e.target.closest('#qform')) { S.A[id] = e.target.value; apresReponse(null); } });
document.addEventListener('change', e => { if (e.target.id === 'fichecpt') { C.ficheNouvelle(e.target.value); C.render(); } });
// Avant une déconnexion (le Store s'arrête aussitôt), la fermeture de l'appli ou un rechargement : ce qui attend
// part tout de suite dans le Store (file d'envoi gardée sur le poste).
document.addEventListener('click', e => { if (minuteur && e.target.closest && e.target.closest('#logout,#logoutok,#quitter')) sauver(); }, true);
addEventListener('pagehide', () => { if (minuteur) sauver(); });
}
