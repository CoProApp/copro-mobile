{
const C = window.Copro, S = C.S, esc = C.esc, O = window.Outils, V = window.Vue;
const St = () => window.Store;
const cap = s => s.replace(/^./, x => x.toUpperCase());
const hm = m => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}`;
const minutes = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const ilya = j => j === 0 ? "aujourd'hui" : j === -1 ? 'hier' : `il y a ${-j} j`;
// Texte d'une donnée affichée (une analyse IA peut contenir autre chose qu'une chaîne).
const txt = v => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
// Jours ouvrés restants dans le mois, après aujourd'hui (fériés fixes retirés).
const joursOuvres = () => { const d = new Date(), fin = new Date(d.getFullYear(), d.getMonth() + 1, 0), feries = ['1-1', '5-1', '5-8', '7-14', '8-15', '11-1', '11-11', '12-25']; let n = 0;
  for (let x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); x <= fin; x.setDate(x.getDate() + 1)) { const w = x.getDay(); if (w > 0 && w < 6 && !feries.includes(`${x.getMonth() + 1}-${x.getDate()}`)) n++; } return n; };
// Marge et activité : les siennes pour un commercial, celles de l'équipe pour l'admin.
C.margeDe = () => { const ids = C.isAdmin() ? Object.keys(D.marge) : [S.as], l = ids.map(id => D.marge[id]).filter(Boolean);
  return { objectif: l.reduce((s, m) => s + m.objectif, 0), mois: l[0] ? l[0].mois.map((_, i) => l.reduce((s, m) => s + m.mois[i], 0)) : new Array(12).fill(0) }; };
C.activiteDe = () => { const ids = C.isAdmin() ? Object.keys(D.activite) : [S.as], l = ids.map(id => D.activite[id]).filter(Boolean), som = k => l[0] ? l[0][k].map((_, i) => l.reduce((s, a) => s + a[k][i], 0)) : new Array(8).fill(0);
  return { rdv: som('rdv'), fiches: som('fiches'), km: som('km') }; };

// ---------- Enregistrements ----------
// Fonctions sans affichage, appelées par les écrans terrain et par tests-terrain.js. Tout passe par le Store
// (cache local, file d'envoi) : hors connexion, la modification attend le réseau.
const T = C.terrain = C.terrain || {};
const vide = v => v == null || String(v).trim() === '';
const net = (v, max) => (vide(v) ? null : String(v).trim().replace(/\s+/g, ' ').slice(0, max));
const CP = /^[0-9][0-9AB][0-9]{3}$/, SIRET = /^[0-9]{14}$/, EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const erreur = (message, champ) => Object.assign(new Error(message), { champ });
const enLigne = () => !S.offline && C.etat().enLigne !== false && navigator.onLine !== false;
// Droits (règles RLS) : le commercial modifie ses comptes, l'administrateur (double authentification validée) tous.
const peutModifier = c => !!c && (C.isAdmin() || c.owner === S.as);
T.peutModifier = peutModifier;
// Message après une écriture ; hors connexion, elle part au retour du réseau.
const dit = msg => C.toast(enLigne() ? msg : `${msg} (hors-ligne : part au retour du réseau)`);
const echec = err => { console.error(err); C.toast(err && err.message ? err.message : "L'enregistrement n'a pas abouti"); };
T.dit = dit;

// Nom simplifié pour repérer les doublons, comme normaliser_nom() côté serveur : sans accents, espaces ni ponctuation.
T.normNom = s => String(s || '').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/æ/g, 'ae').replace(/Æ/g, 'AE')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// Formulaire -> colonnes de comptes (seulement les champs donnés). Vide -> null ; mêmes contrôles que la base.
T.colonnesCompte = f => {
  const l = {}, TYPES = V.LIBELLES.TYPES, STATUTS = V.LIBELLES.STATUTS;
  l.nom = net(f.nom, 200); if (!l.nom) throw erreur('Donne le nom de la structure.', 'nom');
  if ('type' in f) l.type = TYPES[f.type] ? f.type : 'autre';
  if ('statut' in f) l.statut = STATUTS[f.statut] ? f.statut : 'prospect';
  [['adresse', 200], ['ville', 120], ['telephone', 40], ['horaires', 300], ['effectif', 60]].forEach(([k, n]) => { if (k in f) l[k] = net(f[k], n); });
  if ('code_postal' in f) { const v = vide(f.code_postal) ? null : String(f.code_postal).replace(/\s/g, '').toUpperCase(); if (v && !CP.test(v)) throw erreur('Le code postal compte 5 caractères, par exemple 88130 ou 2A004.', 'code_postal'); l.code_postal = v; }
  if ('siret' in f) { const v = vide(f.siret) ? null : String(f.siret).replace(/\s/g, ''); if (v && !SIRET.test(v)) throw erreur('Le SIRET compte 14 chiffres.', 'siret'); l.siret = v; }
  if ('email' in f) { const v = net(f.email, 200); if (v && !EMAIL.test(v)) throw erreur('Adresse e-mail incomplète.', 'email'); l.email = v; }
  if ('site_web' in f) { let v = net(f.site_web, 300); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v; l.site_web = v; }
  if ('population' in f) { const v = vide(f.population) ? null : Number(String(f.population).replace(/\s/g, '')); if (v != null && !(Number.isInteger(v) && v >= 0)) throw erreur("Le nombre d'habitants est un nombre entier.", 'population'); l.population = v; }
  return l;
};
// Position d'un compte (API Adresse) : en production et en ligne seulement. undefined = pas tenté, null = adresse non trouvée.
const geocoder = async l => {
  if (C.estDemo() || !enLigne() || !window.Adresses || !(l.adresse || l.ville || l.code_postal)) return undefined;
  const ctrl = new AbortController(), minuteur = setTimeout(() => ctrl.abort(), 8000);
  try { return await window.Adresses.geocoder({ adresse: l.adresse, cp: l.code_postal, ville: l.ville }, { signal: ctrl.signal }); } catch (e) { return null; } finally { clearTimeout(minuteur); }
};
const position = g => ({ lat: g ? g.lat : null, lon: g ? g.lon : null });
const insee = g => (g && CP.test(g.citycode || '') ? g.citycode : null);

// Nouveau compte : propriétaire = moi, secteur de mon profil, position si l'adresse est trouvée.
T.creerCompte = async f => {
  const p = St().etat().profil;
  const ligne = { ...T.colonnesCompte({ type: 'mairie', statut: 'prospect', ...f }), owner: S.as || undefined, secteur: p && p.secteur ? p.secteur : null };
  const g = await geocoder(ligne);
  if (g) Object.assign(ligne, position(g), { code_insee: insee(g) });
  return { ligne: await St().enregistrer('comptes', ligne), localise: !!g, tente: g !== undefined };
};
// Modification : seules les colonnes changées partent. Adresse changée : nouvelle position (hors connexion, plus de position).
T.modifierCompte = async (id, f) => {
  const avant = St().ligne('comptes', id); if (!avant) throw erreur('Compte introuvable.');
  const l = T.colonnesCompte(f), ligne = { id: String(id), ...l };
  const change = k => k in l && (l[k] || null) !== (avant[k] || null);
  const adresse = ['adresse', 'code_postal', 'ville'].some(change);
  let g;
  if (adresse) {
    g = await geocoder({ ...avant, ...l });
    if (g || !C.estDemo()) Object.assign(ligne, position(g));
    if (g) ligne.code_insee = insee(g); else if (!C.estDemo() && (change('code_postal') || change('ville'))) ligne.code_insee = null;
  }
  return { ligne: await St().enregistrer('comptes', ligne), adresse, localise: !!g, tente: g !== undefined };
};
T.localiser = async id => {
  const l = St().ligne('comptes', id); if (!l) throw erreur('Compte introuvable.');
  const g = await geocoder(l);
  return g ? St().enregistrer('comptes', { id: String(id), ...position(g), code_insee: insee(g) || l.code_insee || null }) : null;
};

// Doublons sur ce poste : même SIRET, ou même nom simplifié dans le même code postal (ou sans code postal connu).
T.doublonsLocaux = l => {
  const n = T.normNom(l.nom), admin = C.isAdmin();
  if (!n && !l.siret) return [];
  return St().lignes('comptes').filter(x => (l.siret && x.siret === l.siret) || (n && T.normNom(x.nom) === n && (!l.code_postal || !x.code_postal || x.code_postal === l.code_postal)))
    .slice(0, 5).map(x => { const aMoi = String(x.owner || '') === String(S.as || '');
      return { compte_id: aMoi || admin ? String(x.id) : null, nom: x.nom, ville: x.ville || '', est_a_moi: aMoi, suivi_par: C.nomUser(x.owner) || 'un collègue', siret: !!(l.siret && x.siret === l.siret) }; });
};
const rpcDoublon = args => Promise.race([window.Supa.rpc('chercher_doublon_compte', { p_siret: null, p_nom: null, p_code_postal: null, ...args }),
  new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('Serveur trop lent'), { statut: 0 })), 8000))]);
// En ligne : le serveur cherche dans les comptes de toute l'équipe (rpc chercher_doublon_compte), complété par les
// comptes créés sur ce poste et pas encore envoyés. Hors connexion ou serveur injoignable : ce poste seulement.
T.doublons = async f => {
  const l = { nom: net(f.nom, 200), code_postal: vide(f.code_postal) ? null : String(f.code_postal).replace(/\s/g, '').toUpperCase(), siret: vide(f.siret) ? null : String(f.siret).replace(/\s/g, '') };
  const locaux = T.doublonsLocaux(l);
  if (C.estDemo()) return { liste: locaux, serveur: false };
  if (!enLigne() || !window.Supa || !window.Supa.configure) return { liste: locaux, serveur: false, horsLigne: true };
  try {
    const [parNom, parSiret] = await Promise.all([l.nom && l.code_postal ? rpcDoublon({ p_nom: l.nom, p_code_postal: l.code_postal }) : [], l.siret ? rpcDoublon({ p_siret: l.siret }) : []]);
    const liste = [];
    const ajouter = (x, siret) => {
      const k = x.compte_id ? 'id:' + x.compte_id : `nom:${T.normNom(x.nom)}|${x.ville || ''}|${x.suivi_par || ''}`, d = liste.find(y => y.k === k);
      if (d) { d.siret = d.siret || siret; return; }
      liste.push({ k, compte_id: x.compte_id ? String(x.compte_id) : null, nom: x.nom || '', ville: x.ville || '', est_a_moi: !!x.est_a_moi, suivi_par: x.suivi_par || 'un collègue', siret });
    };
    (Array.isArray(parNom) ? parNom : []).forEach(x => ajouter(x, false));
    (Array.isArray(parSiret) ? parSiret : []).forEach(x => ajouter(x, true));
    locaux.forEach(x => ajouter(x, x.siret));
    return { liste: liste.slice(0, 5).map(({ k, ...x }) => x), serveur: true };
  } catch (err) { console.warn('Doublons : vérification sur ce poste seulement', err.message); return { liste: locaux, serveur: false, erreur: err.message }; }
};

// Contacts
T.colonnesContact = f => {
  const l = { civilite: ['Mme', 'M.'].includes(f.civilite) ? f.civilite : null, prenom: net(f.prenom, 80), nom: net(f.nom, 120), fonction: net(f.fonction, 120), telephone: net(f.telephone, 40), email: net(f.email, 200) };
  if (!l.nom) throw erreur('Donne au moins le nom du contact.', 'nom');
  if (l.email && !EMAIL.test(l.email)) throw erreur('Adresse e-mail incomplète.', 'email');
  if ('ne_pas_contacter' in f) l.ne_pas_contacter = !!f.ne_pas_contacter;
  return l;
};
T.enregistrerContact = async (compteId, f, id) => {
  const l = T.colonnesContact(f);
  if (id) {
    const avant = St().ligne('contacts', id); if (!avant) throw erreur('Contact introuvable.');
    // Opposition à la prospection (RGPD) : la date est gardée tant qu'elle dure.
    if ('ne_pas_contacter' in l) l.opposition_le = l.ne_pas_contacter ? (avant.ne_pas_contacter && avant.opposition_le ? avant.opposition_le : O.jourISO()) : null;
    return St().enregistrer('contacts', { id: String(id), ...l });
  }
  if (!St().ligne('comptes', compteId)) throw erreur('Compte introuvable.');
  const premier = !St().par('contacts', 'compte_id', compteId).length;
  return St().enregistrer('contacts', { compte_id: String(compteId), ...l, principal: premier, source: "Saisie dans Co'Pro" });
};
T.supprimerContact = id => St().supprimer('contacts', String(id));

T.relanceFaite = id => St().enregistrer('relances', { id: String(id), faite: true, faite_le: O.maintenantISO() });

// Réattribution : administrateur avec la double authentification validée (aal2), vers un utilisateur actif.
T.reattribuer = async (id, owner) => {
  const e = St().etat();
  if (!e.admin || e.aal !== 'aal2') throw erreur('Seul un administrateur (double authentification validée) peut réattribuer un compte.');
  if (!D.equipe.some(u => u.id === String(owner) && u.statut === 'actif')) throw erreur('Cet utilisateur n\'est pas actif.');
  if (!St().ligne('comptes', id)) throw erreur('Compte introuvable.');
  return St().enregistrer('comptes', { id: String(id), owner: String(owner) });
};

// Rendu d'un écran déjà affiché (données relues après un enregistrement) : le focus revient sur le même contrôle.
const ATTRS_FOCUS = ['data-q', 'data-v', 'data-sec', 'data-fait', 'data-f', 'data-compte', 'data-contact', 'data-voirfiche', 'data-print'];
let focusNote = null;
T.noterFocus = ecran => {
  focusNote = null;
  const a = document.activeElement;
  if (!a || a === document.body || !a.closest || !a.closest('#view') || !document.querySelector(`#view [data-ecran="${ecran}"]`)) return;
  const sel = a.id ? '#' + CSS.escape(a.id) : ATTRS_FOCUS.filter(n => a.hasAttribute(n)).map(n => `[${n}="${CSS.escape(a.getAttribute(n))}"]`).join('');
  if (sel) focusNote = { ecran, sel: a.id ? sel : a.tagName.toLowerCase() + sel };
};
T.rendreFocus = ecran => { const f = focusNote; focusNote = null; if (!f || f.ecran !== ecran) return; const el = document.querySelector('#view ' + f.sel); if (el) el.focus({ preventScroll: true }); };

// ---------- Frise des échéances (partagée avec l'écran Échéances) ----------
// Une ligne par contrat sur H mois à partir d'aujourd'hui : fenêtre d'approche (18 à 6 mois avant la fin) et date de fin.
C.frise = (items, H = 24, avecCompte = true) => {
  const pas = H > 12 ? 3 : 2, ticks = Array.from({ length: Math.floor(H / pas) + 1 }, (_, i) => i * pas);
  const pc = m => Math.max(0, Math.min(H, m)) / H * 100;
  return `<div class="tl"><div class="tl-axis" aria-hidden="true"><span></span><div>${ticks.map(m => `<span style="left:${pc(m)}%">${C.rel({ m }).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })}</span>`).join('')}</div></div>
    ${items.map(x => { const m = C.mois(x.d), p = pc(m), w0 = pc(m - 18), w1 = pc(m - 6), mc = C.mc(x.k.type), hors = m > H;
      return `<div class="tl-row"><div class="tl-l"><span class="met ${mc}">${esc(x.k.type)}</span>${avecCompte ? `<a href="#" data-compte="${esc(x.c.id)}"><b>${esc(x.c.nom)}</b></a>` : `<b>${esc(x.k.prestataire)}</b>`}<small>${esc(avecCompte ? x.k.prestataire : x.k.detail)}</small></div>
        <div class="tl-t">${ticks.map(t => `<i class="tl-g" style="left:${pc(t)}%"></i>`).join('')}${w1 > w0 ? `<i class="tl-win" style="left:${w0}%;width:${w1 - w0}%" data-tip="Période idéale pour l'approcher : de 18 à 6 mois avant la fin du contrat"></i>` : ''}
        ${hors ? `<span class="tl-hors">fin le ${C.fdate(x.d)} ›</span>` : `<i class="tl-end ${mc} ${m <= 6 ? 'urg' : ''}" style="left:${p}%" tabindex="0" data-tip="${esc(x.k.type)} ${x.k.prestataire === 'Nous' ? 'chez nous' : 'chez ' + esc(x.k.prestataire)}\nFin le ${C.fdate(x.d)}${m < 0 ? ' (dépassée)' : ` (dans ${m} mois)`}"></i><span class="tl-d" style="left:${p}%">${m < 0 ? 'dépassée' : C.fmois(x.d)}</span>`}</div></div>`; }).join('')}</div>`;
};

// ---------- Ma journée ----------
// Départ et retour : en démonstration les heures de la maquette ; sinon calculés depuis les trajets (55 km/h, 10 min de marge).
const route = () => {
  const arrets = D.rdv.map(r => ({ h: minutes(r.h), c: C.compte(r.compte), objet: r.objet, duree: r.duree })).filter(a => a.c);
  if (!arrets.length) return `<div class="bandh"><h2>Route du jour</h2><span class="sub">aucun arrêt</span></div><p class="empty">Aucun rendez-vous aujourd'hui. <a href="#tournee">Prépare la tournée de demain</a></p>`;
  const demo = C.estDemo(), premier = arrets[0], dernier = arrets[arrets.length - 1];
  const trajet = (a, b) => { const k = C.km(a, b); return k ? k / 55 * 60 : 20; };
  const depart = demo ? 8 * 60 + 50 : Math.floor((premier.h - trajet('agence', premier.c.id) - 10) / 5) * 5;
  const fin = demo ? dernier.h + dernier.duree + 30 : Math.ceil((dernier.h + dernier.duree + trajet(dernier.c.id, 'agence')) / 5) * 5;
  const stops = [{ h: depart, dep: 1 }, ...arrets, { h: fin, ret: 1 }];
  const ids = ['agence', ...arrets.map(a => a.c.id), 'agence'], km = ids.slice(1).reduce((s, id, i) => s + C.km(ids[i], id), 0);
  const situes = ids.every(id => { const p = C.pt(id); return p && p.lat != null && p.lon != null; });
  const t = new Date().getHours() * 60 + new Date().getMinutes();
  let k = stops.length - 1, f = 0;
  for (let i = 0; i < stops.length - 1; i++) if (t < stops[i + 1].h) { k = i; f = t <= stops[i].h ? 0 : (t - stops[i].h) / (stops[i + 1].h - stops[i].h); break; }
  const now = `<i class="now" style="--f:${f.toFixed(3)}" tabindex="0" role="img" data-tip="Maintenant, ${hm(t)}" aria-label="Maintenant, ${hm(t)}"></i>`;
  return `<div class="bandh"><h2>Route du jour</h2><span class="sub">${arrets.length} arrêt${arrets.length > 1 ? 's' : ''}${demo || situes ? `, ${Math.round(km)} km` : ''}</span></div>
  <div class="route" style="--n:${stops.length}">${stops.map((s, i) => { const fait = (s.c && t >= s.h + s.duree) || (s.dep && t >= s.h);
    return `<div class="stop ${s.c ? '' : 'ag'} ${fait ? 'fait' : ''}"><b class="h">${hm(s.h)}</b><span class="dot"></span>${i === k ? now : ''}
      ${s.c ? `<a class="nm" href="#" data-compte="${esc(s.c.id)}">${esc(s.c.nom)}</a><small>${esc(s.objet)}</small><a class="wz" href="${esc(C.waze(s.c))}" target="_blank" rel="noopener" aria-label="Waze vers ${esc(s.c.nom)}">${C.icon('nav')}<span>Waze</span></a>` : `<span class="nm">${s.dep ? 'Départ agence' : 'Retour agence'}</span>`}</div>`; }).join('')}</div>`;
};
// Objectif de marge : celui que l'administrateur a fixé (paramètre « objectifs ») ; sans objectif fixé, pas de chiffre inventé.
const objectifConnu = () => {
  if (C.estDemo()) return true;
  const l = St().ligne('parametres', 'objectifs'), o = l && !l.deleted_at && l.valeur && typeof l.valeur === 'object' ? l.valeur : null;
  if (!o) return false;
  const ids = C.isAdmin() ? Object.keys(D.marge) : [S.as];
  return o.defaut != null || (ids.length > 0 && ids.every(id => o[id] != null));
};
const objectif = () => {
  const m = C.margeDe(), cur = m.mois[11], obj = m.objectif, reste = obj - cur, passe = m.mois.slice(0, 11), moy = passe.reduce((s, x) => s + x, 0) / passe.length;
  const titre = `<div class="bandh"><h2>Marge de ${new Date().toLocaleDateString('fr-FR', { month: 'long' })}</h2>${C.isAdmin() ? '<span class="sub">équipe</span>' : ''}</div>`;
  const trend = passe.some(x => x) ? `<div class="trend" data-tip="Marge signée chaque mois, de ${C.rel({ m: -11 }).toLocaleDateString('fr-FR', { month: 'long' })} à ${C.rel({ m: -1 }).toLocaleDateString('fr-FR', { month: 'long' })}">${C.spark(passe, 120, 30)}<span><b>${C.keur(moy)}</b> par mois en moyenne sur 11 mois</span></div>` : '';
  if (!objectifConnu()) return `${titre}<div class="obj"><div><div class="kpi">${C.eur(cur)}</div><div class="kl">signés ce mois-ci (affaires gagnées)</div><div class="obj-r">Pas encore d'objectif : l'administrateur le fixe pour l'équipe.</div></div></div>${trend}`;
  return `${titre}<div class="obj"><div class="ringw">${C.ring(cur, obj, 124, 13)}<b>${obj ? Math.round(cur / obj * 100) : 0}<small>%</small></b></div>
    <div><div class="kpi">${C.eur(cur)}</div><div class="kl">sur ${C.eur(obj)} d'objectif</div><div class="obj-r">${reste > 0 ? `<b>${C.eur(reste)}</b> à signer en ${joursOuvres()} jours ouvrés` : '<b>Objectif atteint</b>'}</div></div></div>
  ${trend}`;
};
const horizonItems = () => {
  const mes = C.mesComptes();
  const ct = mes.flatMap(c => c.contrats.filter(k => k.fin).map(k => ({ c, k, d: C.rel(k.fin) }))).filter(x => C.mois(x.d) >= 0 && C.mois(x.d) <= 12);
  const ao = D.marches.map(m => ({ m, d: C.rel(m.limite) }));
  return { ct, ao };
};
const drawHorizon = (W, H) => {
  const { ct, ao } = horizonItems(), x0 = 8, x1 = W - 12, jours = 365, X = d => x0 + Math.max(0, Math.min(1, (d - new Date()) / 864e5 / jours)) * (x1 - x0);
  const y1 = 38, y2 = 96, base = H - 22, step = W < 520 ? 2 : 1;
  let o = `<text x="0" y="13" class="lane">Fins de contrat</text><text x="0" y="${y2 - 25}" class="lane">Appels d'offres</text>`;
  for (let i = 0; i <= 12; i++) { const d = C.rel({ m: i }), x = X(new Date(d.getFullYear(), d.getMonth(), 1)); if (i === 0) continue;
    o += `<line x1="${x}" x2="${x}" y1="22" y2="${base}" class="grid"/>${i % step === 0 ? `<text x="${x}" y="${H - 4}" text-anchor="middle">${d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</text>` : ''}`; }
  o += `<line x1="${x0}" x2="${x0}" y1="22" y2="${base}" class="today"/><line x1="${x0}" x2="${x1}" y1="${base}" y2="${base}" class="axis"/>`;
  const placer = (l, y) => { let px = -99, alt = 0; return l.sort((a, b) => a.d - b.d).map(it => { const x = X(it.d); alt = x - px < 15 ? alt + 1 : 0; px = x; return { it, x, y: y + (alt % 2 ? 15 : 0) - (alt && alt % 2 === 0 ? 15 : 0) }; }); };
  placer(ct, y1).forEach(({ it, x, y }) => { o += `<circle cx="${x}" cy="${y}" r="7" class="mk ${C.mc(it.k.type)}" tabindex="0" data-tip="${esc(it.c.nom)}\n${esc(it.k.type)} chez ${esc(it.k.prestataire)}\nFin le ${C.fdate(it.d)}"/>`; });
  placer(ao, y2).forEach(({ it, x, y }) => { o += `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" transform="rotate(45 ${x} ${y})" class="mk ${C.mc(it.m.metier)}" tabindex="0" data-tip="${esc(it.m.acheteur)}\n${esc(it.m.titre)}\nRéponse avant le ${C.fdate(it.d)}"/>`; });
  return o;
};
const anticiper = () => {
  const { ct, ao } = horizonItems(), six = ct.filter(x => C.mois(x.d) <= 6).length;
  const metiers = C.METIERS.filter(m => ct.some(x => x.k.type === m) || ao.some(x => x.m.metier === m));
  const proches = [...ct.map(x => ({ d: x.d, html: `<a href="#" data-compte="${esc(x.c.id)}">${esc(x.c.nom)}</a><small>${esc(x.k.type)} chez ${esc(x.k.prestataire)}</small>`, p: C.pillMois(x.d) })),
    ...ao.map(x => ({ d: x.d, html: `<a href="#radar">${esc(x.m.acheteur)}</a><small>Appel d'offres ${esc(x.m.metier.toLowerCase())}</small>`, p: `<span class="pill ${C.mois(x.d) < 1 ? 'red' : 'amb'}">J-${x.m.limite.j}</span>` }))].sort((a, b) => a.d - b.d).slice(0, 3);
  const titre = six === 0 ? "Aucun contrat ne finit d'ici 6 mois" : six === 1 ? "1 contrat finit d'ici 6 mois" : `${six} contrats finissent d'ici 6 mois`;
  if (!ct.length && !ao.length) return `<div class="bandh"><h2>${titre}</h2><a href="#contrats">Toutes les échéances</a></div>
    <p class="empty">Aucune fin de contrat ni date limite connue sur 12 mois : la fiche de prospection, l'import et le radar des marchés les font apparaître ici.</p>`;
  return `<div class="bandh"><h2>${titre}</h2><a href="#contrats">Toutes les échéances</a></div>
  <div class="legend">${metiers.map(m => `<span><i class="${C.mc(m)}"></i>${esc(m)}</span>`).join('')}<span><i class="rond"></i>fin de contrat</span><span><i class="losange"></i>date limite</span></div>
  <div class="fig horizon" id="fig-horizon"><svg role="img" aria-label="Fins de contrat et dates limites d'appels d'offres sur 12 mois"></svg></div>
  <div class="proches">${proches.map(x => `<div class="pr">${x.p}<div class="t">${x.html}</div></div>`).join('')}</div>`;
};
const relances = rel => `<div class="bandh"><h2>Relances</h2><span class="sub">${rel.length}</span></div>
  ${rel.map(r => { const c = C.compte(r.compte), j = r.quand.j || 0; return `<div class="row rel"><button class="okbtn" data-fait="${esc(r.id)}" aria-label="Marquer comme faite : ${esc(r.x)}">${C.icon('check')}</button><div class="t">${esc(r.x)}<br><small><a href="#" data-compte="${esc(c.id)}">${esc(c.nom)}</a></small></div><span class="pill ${j < 0 ? 'red' : j === 0 ? 'amb' : ''}">${j < 0 ? 'en retard' : j === 0 ? "aujourd'hui" : 'dans ' + j + ' j'}</span></div>`; }).join('') || '<p class="empty">Aucune relance.</p>'}`;
const signaux = () => { const l = D.signaux.filter(s => C.mesComptes().some(c => c.id === s.compte));
  return `<div class="bandh"><h2>Ce qui a bougé chez tes comptes</h2><span class="sub">trouvé par l'analyse IA</span></div>
  ${l.map(s => { const c = C.compte(s.compte); return `<div class="row sig"><span class="sq ${C.mc(s.m)}" aria-hidden="true"></span><div class="t"><b>${esc(s.x)}</b><br><small><a href="#" data-compte="${esc(c.id)}" data-ia="1">${esc(c.nom)}</a><span class="src">${C.icon('globe')}${esc(s.src)}</span></small></div><small class="sub nowrap">${ilya(s.j)}</small></div>`; }).join('') || '<p class="empty">Rien de nouveau.</p>'}`; };
const semaine = () => { const a = C.activiteDe(), l = [['Rendez-vous', a.rdv], ['Fiches remplies', a.fiches], ['Kilomètres', a.km]];
  return `<div class="bandh"><h2>Cette semaine</h2><span class="sub">8 semaines</span></div>
  ${l.map(([lab, v]) => `<div class="wk"><span>${lab}</span><b>${v[7].toLocaleString('fr-FR')}</b>${C.spark(v, 96, 28)}</div>`).join('')}`; };

C.screens.accueil = { render() {
  T.noterFocus('accueil');
  const mes = C.mesComptes(), rel = D.relances.filter(r => mes.some(c => c.id === r.compte)), retard = rel.filter(r => (r.quand.j || 0) < 0).length;
  return `<div class="head" data-ecran="accueil"><div><h1>${cap(C.fjour(new Date()))}</h1><p>${D.rdv.length ? `${D.rdv.length} rendez-vous` : 'Aucun rendez-vous'}${retard ? `, ${retard} relance${retard > 1 ? 's' : ''} en retard` : ''}</p></div>
    <div class="acts"><button class="btn" data-go="tournee">${C.icon('tournee')}Tournée de demain</button><button class="btn pri" data-go="fiche">${C.icon('ajout')}Nouvelle fiche</button></div></div>
  <div class="grid acc">
    <section class="card span2 routec">${route()}</section>
    <section class="card">${objectif()}</section>
    <section class="card span2">${anticiper()}</section>
    <section class="card">${relances(rel)}</section>
    <section class="card span2">${signaux()}</section>
    <section class="card">${semaine()}</section>
  </div>`;
}, after() { C.fig('fig-horizon', drawHorizon); T.rendreFocus('accueil'); } };

// ---------- Portefeuille ----------
// Pour chaque métier : équipé par nous, chez un concurrent (échéance connue) ou à découvrir.
const etat = (c, m) => { const k = c.contrats.find(x => x.type === m); return !k ? { e: 'inc' } : k.prestataire === 'Nous' ? { e: 'nous', k } : { e: 'conc', k }; };
const ETATS = { nous: 'Équipé par nous', conc: 'Chez un concurrent', inc: 'À découvrir' };
const couverture = c => `<span class="cov" role="img" aria-label="${C.METIERS.map(m => m + ' : ' + ETATS[etat(c, m).e].toLowerCase()).join(', ')}">${C.METIERS.map(m => { const s = etat(c, m);
  return `<i class="${s.e}" data-tip="${m} : ${ETATS[s.e].toLowerCase()}${s.k ? (s.k.prestataire !== 'Nous' ? ' (' + esc(s.k.prestataire) + ')' : '') + (s.k.fin ? '\nFin le ' + C.fdate(C.rel(s.k.fin)) : '') : ''}"></i>`; }).join('')}</span>`;
const FILTRES = ['Tous', 'Prospects', 'Clients', 'Secteur public', 'Entreprises', 'Échéance < 12 mois'];
// « Prospects » comprend les suspects (comptes pas encore qualifiés).
const garde = (c, f) => f === 'Tous' || (f === 'Prospects' && c.statut !== 'Client') || (f === 'Clients' && c.statut === 'Client') || (f === 'Entreprises' && c.type === 'Entreprise') || (f === 'Secteur public' && c.type !== 'Entreprise' && c.type !== 'Association') || (f === 'Échéance < 12 mois' && C.echeance(c) && C.mois(C.echeance(c).d) <= 12);
// Réattribution (administrateur) : utilisateurs actifs ; le suivi actuel reste affiché s'il n'en fait plus partie.
const choixSuivi = c => { const l = D.equipe.filter(u => u.statut === 'actif'), connu = l.some(u => u.id === c.owner);
  return `${connu ? '' : `<option value="" selected disabled>${c.owner ? esc(C.nomUser(c.owner) || 'Ancien utilisateur') + ' (inactif)' : 'Non attribué'}</option>`}${l.map(u => `<option value="${esc(u.id)}" ${u.id === c.owner ? 'selected' : ''}>${esc(u.nom)}${u.role === 'Admin' ? ' (admin)' : ''}</option>`).join('')}`; };
C.renderList = () => {
  const q = S.q.trim().toLowerCase();
  const l = C.mesComptes().filter(c => garde(c, S.filtre)).filter(c => !q || [c.nom, c.ville, c.type, ...c.contacts.map(k => k.nom)].join(' ').toLowerCase().includes(q));
  const el = C.$('#liste'); if (!el) return;
  el.innerHTML = l.length ? `<div class="scroll"><table class="stack pf"><thead><tr><th>Compte</th><th>Ville</th><th><span class="covh" role="img" aria-label="Métiers : copieurs, téléphonie, internet, informatique">${C.METIERS.map(m => `<i data-tip="${m}">${m.slice(0, 3)}</i>`).join('')}</span></th><th>Prochaine échéance</th><th>Statut</th>${C.isAdmin() ? '<th>Suivi par</th>' : ''}</tr></thead><tbody>
    ${l.map(c => { const e = C.echeance(c); return `<tr class="click" data-compte="${esc(c.id)}"><td><b>${esc(c.nom)}</b><br><small class="sub">${esc(c.type)}, ${esc(c.taille)}</small></td><td data-l="Ville">${esc(c.ville)}</td><td data-l="Métiers">${couverture(c)}</td>
      <td data-l="Échéance">${e ? `<span class="nowrap">${esc(e.type)} ${C.pillMois(e.d)}</span>` : '<span class="sub">inconnue</span>'}</td><td data-l="Statut"><span class="pill ${c.statut === 'Client' ? 'ok' : ''}">${esc(c.statut)}</span></td>
      ${C.isAdmin() ? `<td data-l="Suivi par"><select class="reatt" data-id="${esc(c.id)}" aria-label="Réattribuer ${esc(c.nom)}">${choixSuivi(c)}</select></td>` : ''}</tr>`; }).join('')}
    </tbody></table></div>` : q ? `<p class="empty pad">Aucun compte ne correspond à « ${esc(S.q)} ». <a href="#" id="raz">Effacer la recherche</a></p>`
    : `<p class="empty pad">${C.mesComptes().length ? 'Aucun compte dans ce filtre.' : 'Aucun compte pour le moment : importe ton fichier Excel ou crée ton premier compte.'}</p>`;
  C.$('#nb').textContent = l.length + ' compte' + (l.length > 1 ? 's' : '');
};
const barresCouverture = () => { const mes = C.mesComptes(), n = mes.length;
  return C.METIERS.map(m => { const v = { nous: 0, conc: 0, inc: 0 }; mes.forEach(c => v[etat(c, m).e]++);
    return `<div class="cvb"><span class="met ${C.mc(m)}">${m}</span><div class="seg3">${['nous', 'conc', 'inc'].filter(k => v[k]).map(k => `<i class="${k}" style="flex:${v[k]}" tabindex="0" data-tip="${m}, ${ETATS[k].toLowerCase()} : ${v[k]} compte${v[k] > 1 ? 's' : ''} sur ${n}">${v[k] / n >= 0.12 ? v[k] : ''}</i>`).join('')}</div></div>`; }).join(''); };
C.screens.portefeuille = { render() {
  T.noterFocus('portefeuille');
  const autres = D.comptes.length - C.mesComptes().length;
  return `<div class="head" data-ecran="portefeuille"><div><h1>${C.isAdmin() ? "Portefeuille de l'équipe" : 'Mon portefeuille'}</h1><p><span id="nb"></span>, secteur ${esc(C.me().secteur)}${!C.isAdmin() && autres ? `, <span data-tip="${autres} compte(s) du fichier sont suivis par un collègue. Co'Pro te prévient si tu en crées un en double." tabindex="0">${autres} chez un collègue</span>` : ''}</p></div>
    <div class="acts"><button class="btn" data-go="import">${C.icon('import')}Importer un Excel</button><button class="btn pri" id="nouveau">${C.icon('ajout')}Nouveau compte</button></div></div>
  ${C.mesComptes().length ? `<section class="card mb"><div class="bandh"><h2>Où tu en es, métier par métier</h2><div class="legend">${['nous', 'conc', 'inc'].map(k => `<span><i class="cv ${k}"></i>${ETATS[k]}</span>`).join('')}</div></div><div class="cvbs">${barresCouverture()}</div></section>` : ''}
  <div class="chips filters">${FILTRES.map(f => `<button class="chip" data-f="${f}" aria-pressed="${f === S.filtre}">${f}</button>`).join('')}</div>
  <div class="card flush" id="liste"></div>`;
}, after() { C.renderList(); T.rendreFocus('portefeuille'); } };

// ---------- Fiche compte et analyse IA ----------
S.ia = S.ia || {};
const ETAPES_IA = [['Annuaire des entreprises', 'identité, effectif, dirigeants'], ['Annonces légales (BODACC)', 'créations, ventes, procédures'], ['Marchés publics attribués', 'contrats en cours et leurs dates'],
  ["Annuaire de l'administration", 'élus, horaires, intercommunalité'], ['Site web du compte', 'actualités, comptes rendus'], ['Recherche web', 'presse locale, offres d\'emploi']];
// Analyse affichée : celle enregistrée (analyses_ia). L'exemple inventé de la maquette n'existe qu'en démonstration ;
// avec les vraies données, sans analyse, une analyse vide (rien d'inventé) pour les autres écrans qui la lisent.
const analyseDe = c => D.analyses[c.id] || (C.estDemo() ? {
  verdict: C.public(c) ? `Fais-toi connaître avant le prochain budget : aucun contrat connu, tout reste à découvrir sur place.` : `Petite structure : vise un rendez-vous court avec le dirigeant sur le métier qui le gêne le plus.`,
  identite: [['Type', c.type], ['Taille', c.taille], ['Commune', c.ville], ['Standard', c.tel]],
  signaux: [{ x: 'Aucun changement récent trouvé', src: 'Annuaire des entreprises et BODACC' }],
  angles: C.METIERS.map((m, i) => [m, [48, 42, 37, 30][i], c.contrats.some(k => k.type === m) ? 'Contrat connu' : 'À découvrir']), questions: ['Qui décide des contrats ?', 'Quels contrats finissent cette année ?', 'Quel est le principal irritant aujourd\'hui ?'], sources: 4, cout: 0.03 }
  : { verdict: '', identite: [], signaux: [], angles: [], questions: [], decideurs: [], vigilance: [], sources: 0, cout: null, vide: true });
C.analyseDe = analyseDe;
// Avancement d'une analyse lancée par Copro.ia.analyser (rappel surProgres) et dernière erreur, par compte.
let iaS = S.ia, prog = {}, errIA = {};
const iaEtat = () => { if (S.ia !== iaS) { iaS = S.ia; prog = {}; errIA = {}; } };
const progres = (id, p) => {
  const g = prog[id] || (prog[id] = { k: 0, texte: '' });
  if (typeof p === 'number' && isFinite(p)) g.k = p;
  else if (typeof p === 'string') g.texte = p;
  else if (p && typeof p === 'object') {
    const k = [p.etape, p.index, p.k, p.pas].find(v => typeof v === 'number' && isFinite(v)); if (k != null) g.k = k;
    const t = [p.texte, p.message, p.libelle, p.label, p.titre].find(v => typeof v === 'string' && v.trim()); if (t) g.texte = t.trim().slice(0, 200);
  }
};
const quandIA = a => (!a.j ? "aujourd'hui" : a.j === -1 ? 'hier' : `il y a ${-a.j} jours`);
const iaPanel = c => {
  iaEtat();
  const vraie = D.analyses[c.id], st = S.ia[c.id] === 'run' ? 'run' : vraie || (C.estDemo() && S.ia[c.id] === 'done') ? 'done' : null;
  const tete = (sous, droite) => `<div class="ia-h"><span class="ia-ic">${C.icon('assistant')}</span><div class="t"><h2>Analyse IA</h2><small class="sub">${sous}</small></div>${droite}</div>`;
  if (st === 'run') {
    const g = prog[c.id], k = Math.max(0, Math.min(ETAPES_IA.length, Math.floor(g ? g.k : S.iaK || 0)));
    return tete(g && g.texte ? esc(g.texte) : `Recherche en cours sur ${esc(c.nom)}…`, '') + `<ol class="ia-steps">${ETAPES_IA.map(([l, d], i) => `<li class="${i < k ? 'ok' : i === k ? 'run' : ''}"><span class="s">${i < k ? C.icon('check') : ''}</span><b>${l}</b><small>${d}</small></li>`).join('')}</ol>`;
  }
  if (!st) return tete('Annuaire des entreprises, BODACC, marchés publics, annuaire de l\'administration, site web', `<button class="btn pri" id="analyser">${C.icon('search')}Analyser</button>`)
    + (errIA[c.id] ? `<div class="alerte bad mt2" role="alert">${C.icon('alerte')}<div>${esc(errIA[c.id])}</div></div>` : '');
  const a = vraie || analyseDe(c);
  // Date de l'analyse enregistrée (a.j, en jours) ; son coût n'est connu qu'en démonstration.
  const quand = vraie ? quandIA(a) : "à l'instant";
  const entete = tete(`Mise à jour ${quand}, ${a.sources} source${a.sources > 1 ? 's' : ''}${a.cout != null ? `, ${a.cout.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €` : ''}`, `<div class="acts"><button class="btn sm" id="iaredo">${C.icon('refresh')}Actualiser</button><button class="btn sm" id="iaask">${C.icon('assistant')}Préparer le RDV</button></div>`)
    + (errIA[c.id] ? `<div class="alerte bad mt2" role="alert">${C.icon('alerte')}<div>${esc(errIA[c.id])}</div></div>` : '');
  // Rendu de l'assistant (HTML sûr) quand il existe, sinon celui de la maquette.
  if (vraie && C.ia && typeof C.ia.rendreAnalyse === 'function') {
    try { const h = C.ia.rendreAnalyse(vraie); if (typeof h === 'string' && h) return entete + h; } catch (e) { console.error(e); }
  }
  const dec = (a.decideurs || []).filter(x => x && (x.nom || x.fonction)), vig = (a.vigilance || []).map(x => (x && typeof x === 'object' ? x.point : x)).filter(Boolean);
  return entete + `${a.verdict ? `<p class="verdict">${esc(a.verdict)}</p>` : ''}
  <div class="ia-g">${a.identite.length ? `<div><h3>Identité</h3><dl class="kv">${a.identite.map(([k, v]) => `<dt>${esc(txt(k))}</dt><dd>${esc(txt(v))}</dd>`).join('')}</dl></div>` : ''}
    ${a.signaux.length ? `<div><h3>Signaux</h3>${a.signaux.map(s => `<div class="isig"><b>${esc(txt(s.x))}</b><span class="src">${C.icon('globe')}${esc(txt(s.src))}</span></div>`).join('')}</div>` : ''}
    ${a.angles.length ? `<div><h3>Angle d'attaque</h3>${a.angles.map(([m, sc, x]) => `<div class="score" data-tip="${esc(m)} : ${esc(txt(x))}" tabindex="0"><span class="met ${C.mc(m)}">${esc(m)}</span><div class="bar"><i class="${C.mc(m)}" style="width:${Math.max(0, Math.min(100, +sc || 0))}%"></i></div><b>${Math.round(+sc || 0)}</b><small>${esc(txt(x))}</small></div>`).join('')}</div>` : ''}
    ${dec.length ? `<div><h3>Décideurs</h3><dl class="kv">${dec.map(x => `<dt>${esc(txt(x.fonction))}</dt><dd>${esc(txt(x.nom))}</dd>`).join('')}</dl></div>` : ''}</div>
  ${a.questions.length ? `<div class="ia-q"><h3>À demander en rendez-vous</h3><ol>${a.questions.map(q => `<li>${esc(txt(q))}</li>`).join('')}</ol></div>` : ''}
  ${vig.length ? `<div class="ia-q"><h3>Points de vigilance</h3><ul class="faits">${vig.map(x => `<li>${esc(txt(x))}</li>`).join('')}</ul></div>` : ''}`;
};
const majIA = id => { const el = C.$('#ia'), c = C.compte(S.compte); if (el && c && c.id === id && location.hash === '#compte') el.innerHTML = iaPanel(c); };
// Démonstration : l'analyse de la maquette, simulée étape par étape.
const runIA = id => {
  S.ia[id] = 'run'; S.iaK = 0; const el = () => C.$('#ia');
  const tick = () => { if (C.compte(S.compte) !== C.compte(id) || !el()) { S.ia[id] = 'done'; return; } S.iaK++; if (S.iaK > ETAPES_IA.length) { S.ia[id] = 'done'; el().innerHTML = iaPanel(C.compte(id)); el().classList.add('fade'); return; } el().innerHTML = iaPanel(C.compte(id)); setTimeout(tick, 420); };
  el().innerHTML = iaPanel(C.compte(id)); setTimeout(tick, 420);
};
// Analyse par l'assistant (Copro.ia.analyser, fonction serveur) : l'analyse enregistrée arrive par la synchronisation.
const lancerIA = (id, refaire) => {
  const ia = C.ia && typeof C.ia.analyser === 'function' ? C.ia : null;
  if (!ia || C.estDemo()) { if (C.estDemo()) runIA(id); else C.pasEncore("L'analyse IA"); return; }
  iaEtat();
  if (S.ia[id] === 'run') return;
  const c = C.compte(id), avant = D.analyses[id] && D.analyses[id]._ligne ? D.analyses[id]._ligne.id : null;
  S.ia[id] = 'run'; prog[id] = { k: 0, texte: '' }; delete errIA[id]; majIA(id);
  Promise.resolve().then(() => ia.analyser(id, { refaire: !!refaire, surProgres: p => { progres(id, p); majIA(id); } }))
    .then(async () => {
      C.reconstruire();
      const nouvelle = () => D.analyses[id] && D.analyses[id]._ligne && D.analyses[id]._ligne.id !== avant;
      if (!nouvelle()) { try { await St().synchroniser(); } catch (e) { /* elle arrivera au prochain passage */ } C.reconstruire(); }
      delete S.ia[id];
      if (!D.analyses[id]) errIA[id] = "Analyse terminée, mais pas encore reçue : elle s'affichera à la prochaine synchronisation.";
      majIA(id); C.toast(`Analyse de ${c ? c.nom : 'ce compte'} terminée`);
    })
    .catch(err => { delete S.ia[id]; errIA[id] = err && err.message ? err.message : "L'analyse n'a pas abouti."; majIA(id); C.toast(errIA[id]); });
};

// Historique du compte : échanges (dont les fiches), rendez-vous, relances faites, affaires gagnées ou perdues, débuts de contrat.
const ISSUES = { gagne: 'Gagnée', perdu: 'Perdue' };
const ETATS_RDV = { fait: 'fait', annule: 'annulé', reporte: 'reporté' };
const jourDe = d => { const j = O.joursEntre(d); return j === 0 ? "aujourd'hui" : j === 1 ? 'demain' : j === -1 ? 'hier' : C.fdate(d); };
const historique = c => {
  const ev = [], par = t => St().par(t, 'compte_id', c.id), metier = m => (V.LIBELLES.METIERS[m] || 'autre').toLowerCase();
  c.histo.forEach(h => { const l = h._ligne || {}, d = O.lireDate(l.date_interaction); if (d) ev.push({ d, pill: h.t, x: h.x || 'Échange', fiche: l.reponses ? h.id : null }); });
  par('rdv').forEach(r => { const d = O.lireDate(r.debut); if (d) ev.push({ d, pill: 'RDV', x: r.objet || 'Rendez-vous', meta: [ETATS_RDV[r.statut], r.compte_rendu].filter(Boolean).join(' : '), heure: true }); });
  par('relances').filter(r => r.faite).forEach(r => { const d = O.lireDate(r.faite_le) || O.lireDate(r.echeance); if (d) ev.push({ d, pill: 'Relance', x: r.motif, meta: 'faite' }); });
  par('opportunites').filter(o => ISSUES[o.etape]).forEach(o => { const d = O.lireDate(o.date_signature_prevue) || O.lireDate(o.updated_at);
    if (d) ev.push({ d, pill: 'Affaire', x: `${ISSUES[o.etape]} : ${o.titre}`, meta: [o.montant != null ? C.eur(+o.montant) : '', o.etape === 'perdu' ? o.motif_perte : ''].filter(Boolean).join(', ') }); });
  par('contrats').filter(k => k.debut).forEach(k => { const d = O.lireDate(k.debut);
    if (d) ev.push({ d, pill: 'Contrat', x: `Début du contrat ${metier(k.metier)} ${k.est_notre_contrat ? 'chez nous' : k.prestataire ? 'chez ' + k.prestataire : ''}`.trim(), meta: k.detail || '' }); });
  const maint = new Date(), l = [...ev.filter(e => e.d > maint).sort((a, b) => a.d - b.d), ...ev.filter(e => e.d <= maint).sort((a, b) => b.d - a.d)];
  const tout = S.histoTout === c.id, vus = tout ? l : l.slice(0, 8);
  return `<div class="bandh"><h2>Historique</h2>${l.length ? `<span class="sub">${l.length}</span>` : ''}</div>
  ${vus.map(e => `<div class="row"><span class="pill">${esc(e.pill)}</span><div class="t">${esc(e.x)}${e.meta ? `<br><small>${esc(e.meta)}</small>` : ''}${e.fiche ? `<br><small><a href="#" data-voirfiche="${esc(e.fiche)}">Voir la fiche</a></small>` : ''}</div><small class="sub nowrap">${e.d > maint ? 'à venir, ' : ''}${jourDe(e.d)}${e.heure ? ', ' + heure(e.d) : ''}</small></div>`).join('') || '<p class="empty">Aucun échange pour le moment.</p>'}
  ${l.length > vus.length ? `<button class="btn sm wide-btn" id="histotout">Tout l'historique (${l.length})</button>` : ''}`;
};
const coordonnees = c => {
  const l = c._ligne || {}, edit = peutModifier(c), nr = t => `<span class="sub">${t}</span>`;
  const site = l.site_web ? (/^https:\/\//i.test(l.site_web) ? `<a href="${esc(l.site_web)}" target="_blank" rel="noopener">${esc(l.site_web.replace(/^https:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</a>` : esc(l.site_web)) : '';
  const situe = c.lat != null && c.lon != null;
  const loc = !situe && (c.adresse || c.ville) ? `<br><small class="sub">Pas encore situé sur la carte</small>${edit && !C.estDemo() && enLigne() ? ` <button class="btn sm" id="localiser">${C.icon('pin')}Situer</button>` : ''}` : '';
  return `<div class="bandh"><h2>Coordonnées</h2>${edit ? `<button class="btn sm" id="editc">Modifier</button>` : ''}</div>
  <dl class="kv"><dt>Standard</dt><dd>${c.tel ? `<a href="tel:${esc(c.tel.replace(/[^\d+]/g, ''))}">${esc(c.tel)}</a>` : nr('non renseigné')}</dd><dt>Ouverture</dt><dd>${c.horaires ? esc(c.horaires) : nr('non renseignée')}</dd>
    <dt>Adresse</dt><dd>${c.adresse ? esc(c.adresse) : nr('non renseignée')}${loc}</dd>${c.email ? `<dt>E-mail</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>` : ''}${site ? `<dt>Site</dt><dd>${site}</dd>` : ''}</dl>`;
};
const contacts = c => { const edit = peutModifier(c);
  return `<div class="bandh"><h2>Contacts</h2>${edit ? `<button class="btn sm" id="addc">${C.icon('ajout')}Ajouter</button>` : ''}</div>
  ${c.contacts.map(k => { const npc = !!(k._ligne && k._ligne.ne_pas_contacter), nom = `${k.civ ? esc(k.civ) + ' ' : ''}${esc(k.nom)}`;
    return `<div class="row"><div class="av" aria-hidden="true">${esc(C.ini(k.nom))}</div><div class="t">${edit ? `<button type="button" class="nom-lien" data-contact="${esc(k.id)}" aria-haspopup="dialog" aria-label="Modifier ${esc(k.nom)}">${nom}</button>` : `<b>${nom}</b>`}<br><small>${esc(k.fonction)}</small>${npc ? ' <span class="pill red" tabindex="0" data-tip="S\'est opposé à la prospection (RGPD) : ne pas le démarcher">ne pas démarcher</span>' : ''}</div>
      ${!npc && k.tel ? `<a class="btn sm ico" href="tel:${esc(k.tel.replace(/[^\d+]/g, ''))}" aria-label="Appeler ${esc(k.nom)}" data-tip="${esc(k.tel)}">${C.icon('tel')}</a>` : ''}${!npc && k.email ? `<a class="btn sm ico" href="mailto:${esc(k.email)}" aria-label="Écrire à ${esc(k.nom)}" data-tip="${esc(k.email)}">${C.icon('mail')}</a>` : ''}</div>`; }).join('') || '<p class="empty">Aucun contact : à compléter lors de la visite.</p>'}`; };
const ETAPES = D.etapes.map(e => e[0]);
C.screens.compte = { render() {
  T.noterFocus('compte');
  const c = C.compte(S.compte), opps = D.opps.filter(o => o.compte === c.id), mk = D.marches.filter(m => m.lie === c.id);
  const ct = c.contrats.filter(k => k.fin).map(k => ({ c, k, d: C.rel(k.fin) })).sort((a, b) => a.d - b.d);
  return `<div class="head" data-ecran="compte"><div><p class="crumb"><a href="#portefeuille">Portefeuille</a> › ${esc(c.type)}</p><h1>${esc(c.nom)}</h1>
    <p class="meta">${couverture(c)}<span>${esc(c.taille)}${c.ville ? ', ' + esc(c.ville) : ''}</span><span class="pill ${c.statut === 'Client' ? 'ok' : ''}">${esc(c.statut)}</span>${C.isAdmin() ? `<span class="sub">suivi par ${esc(C.nomUser(c.owner) || 'personne')}</span>` : ''}</p></div>
    <div class="acts"><a class="btn" href="${esc(C.waze(c))}" target="_blank" rel="noopener">${C.icon('nav')}Waze</a><button class="btn" id="totour">${C.icon('tournee')}Tournée</button><button class="btn" id="tosim">${C.icon('simulateur')}Simuler</button><button class="btn pri" id="tofiche">${C.icon('fiche')}Remplir une fiche</button></div></div>
  <div class="cpt">
    <div class="grid">
      <section class="card ia" id="ia" aria-live="polite">${iaPanel(c)}</section>
      <section class="card"><div class="bandh"><h2>Contrats en place</h2><span class="sub">${c.contrats.length}</span></div>${ct.length ? C.frise(ct, 24, false) : ''}
        ${c.contrats.filter(k => !k.fin).map(k => `<div class="row"><span class="met ${C.mc(k.type)}">${esc(k.type)}</span><div class="t">${esc(k.prestataire)}<br><small>${esc(k.detail)}</small></div><span class="sub">fin inconnue</span></div>`).join('')}
        ${c.contrats.length ? '' : `<p class="empty">${C.estDemo() ? 'Aucun contrat connu : la fiche de prospection les remplira.' : 'Aucun contrat connu pour le moment.'}</p>`}</section>
      <section class="card" id="histo">${historique(c)}</section>
    </div>
    <div class="grid">
      <section class="card">${coordonnees(c)}</section>
      <section class="card">${contacts(c)}</section>
      <section class="card"><div class="bandh"><h2>Affaires en cours</h2><a href="#pipeline">Pipeline</a></div>${opps.map(o => { const k = ETAPES.indexOf(o.etape);
        return `<div class="row opp"><div class="t"><b>${esc(o.titre)}</b><span class="stn" role="img" aria-label="Étape : ${esc(o.etape)}" data-tip="${esc(o.etape)}">${ETAPES.map((e, i) => `<i class="${i <= k ? 'on' : ''}"></i>`).join('')}</span></div>${o._ligne && o._ligne.montant == null ? '<span class="sub nowrap">à chiffrer</span>' : `<b class="num">${C.eur(o.montant)}</b>`}</div>`; }).join('') || '<p class="empty">Aucune affaire.</p>'}</section>
      ${mk.length ? `<section class="card"><div class="bandh"><h2>Appel d'offres en cours</h2></div>${mk.map(m => `<div class="row"><span class="borne ${m.limite.j <= 15 ? 'r' : ''}"><b>J-${m.limite.j}</b></span><div class="t"><b>${esc(m.titre)}</b><br><small>${esc(m.estim)}</small></div></div>`).join('')}</section>` : ''}
    </div>
  </div>`;
}, after() {
  T.rendreFocus('compte');
  if (!S.iaAuto) return;
  S.iaAuto = false;
  const c = C.compte(S.compte);
  // Lien d'un signal : en démonstration l'analyse se rejoue ; sinon on montre l'analyse enregistrée (jamais de nouvelle analyse payante sans clic).
  if (C.estDemo() && !S.ia[S.compte]) runIA(S.compte); else { const el = C.$('#ia'); if (el && c && D.analyses[c.id]) el.scrollIntoView({ block: 'nearest' }); }
} };

// ---------- Fenêtres : compte, contact ----------
const options = (paires, choisi) => paires.map(([v, l]) => `<option value="${esc(v)}" ${v === choisi ? 'selected' : ''}>${esc(l)}</option>`).join('');
const champ = (id, label, valeur, attrs = '', cls = '') => `<label class="f${cls ? ' ' + cls : ''}">${label}<input type="text" id="${id}" value="${esc(valeur == null ? '' : valeur)}" ${attrs}></label>`;
const val = id => { const el = C.$('#' + id); return el ? el.value : undefined; };
const montrer = (boite, err, champs) => {
  const b = C.$('#' + boite); if (!b) { echec(err); return; }
  b.innerHTML = `${C.icon('alerte')}<div>${esc(err && err.message ? err.message : "L'enregistrement n'a pas abouti")}</div>`; b.hidden = false;
  const el = err && err.champ && champs[err.champ] && C.$('#' + champs[err.champ]); if (el) el.focus();
};
const occuper = (form, oui, texte) => {
  form.querySelectorAll('button:not([data-close])').forEach(b => { b.disabled = oui; });
  const ok = form.querySelector('[type=submit]'); if (!ok) return;
  if (!ok.dataset.l) ok.dataset.l = ok.textContent;
  ok.textContent = oui && texte ? texte : ok.dataset.l;
};
const CHAMPS_COMPTE = { nom: 'cf_nom', code_postal: 'cf_cp', siret: 'cf_siret', email: 'cf_email', population: 'cf_pop' };
const formCompte = (v, id) => `<form id="cf_form" class="grid g2" novalidate${id ? ` data-id="${esc(id)}"` : ''}>
  ${champ('cf_nom', 'Nom de la structure', v.nom, 'maxlength="200" autocomplete="off" placeholder="Mairie de…"', 'wide')}
  <label class="f">Type<select id="cf_type">${options(Object.entries(V.LIBELLES.TYPES), v.type || 'mairie')}</select></label>
  <label class="f">Statut<select id="cf_statut">${options([['prospect', 'Prospect'], ['client', 'Client'], ['suspect', 'Suspect (à qualifier)']], v.statut || 'prospect')}</select></label>
  ${champ('cf_adresse', 'Adresse', v.adresse, 'maxlength="200" autocomplete="off" placeholder="2 place de la Mairie"', 'wide')}
  ${champ('cf_cp', 'Code postal', v.code_postal, 'maxlength="5" inputmode="numeric" autocomplete="off"')}
  ${champ('cf_ville', 'Ville', v.ville, 'maxlength="120" autocomplete="off"')}
  ${champ('cf_tel', 'Téléphone du standard', v.telephone, 'maxlength="40" inputmode="tel" autocomplete="off"')}
  ${champ('cf_siret', 'SIRET <small class="sub">(facultatif)</small>', v.siret, 'maxlength="17" inputmode="numeric" autocomplete="off"')}
  ${id ? `${champ('cf_horaires', "Jours et horaires d'ouverture", v.horaires, 'maxlength="300"', 'wide')}
    ${champ('cf_pop', 'Habitants', v.population, 'maxlength="9" inputmode="numeric"')}
    ${champ('cf_eff', 'Effectif', v.effectif, 'maxlength="60" placeholder="12 salariés"')}
    <label class="f">E-mail<input type="email" id="cf_email" value="${esc(v.email || '')}" maxlength="200" autocomplete="off"></label>
    ${champ('cf_site', 'Site web', v.site_web, 'maxlength="300" inputmode="url" placeholder="https://"')}` : ''}
  <div class="alerte bad wide" id="cf_err" role="alert" hidden></div>
  <div class="acts wide" id="cf_acts"><button class="btn pri" type="submit">${id ? 'Enregistrer' : 'Créer le compte'}</button><button class="btn" type="button" data-close>Annuler</button></div>
</form>`;
const lireCompte = () => { const f = { nom: val('cf_nom'), type: val('cf_type'), statut: val('cf_statut'), adresse: val('cf_adresse'), code_postal: val('cf_cp'), ville: val('cf_ville'), telephone: val('cf_tel'), siret: val('cf_siret') };
  if (C.$('#cf_horaires')) Object.assign(f, { horaires: val('cf_horaires'), population: val('cf_pop'), effectif: val('cf_eff'), email: val('cf_email'), site_web: val('cf_site') });
  return f; };
let verifie = null, enCours = false;
const cleForm = f => [T.normNom(f.nom), String(f.code_postal || '').replace(/\s/g, '').toUpperCase(), String(f.siret || '').replace(/\s/g, '')].join('|');
const modalCompte = () => {
  verifie = null;
  // Démonstration : l'exemple de la maquette, déjà suivi par un collègue, pour voir l'alerte de doublon.
  const v = C.estDemo() ? { nom: 'Mairie de Roche-Haute', code_postal: '88520', ville: 'Roche-Haute' } : {};
  C.modal(`<h2>Nouveau compte</h2><p class="sub">Co'Pro vérifie d'abord qu'un collègue ne le suit pas déjà.</p>${formCompte(v)}`);
  const n = C.$('#cf_nom'); if (n) n.focus();
  // Démonstration : l'alerte s'affiche tout de suite, comme dans la maquette.
  if (C.estDemo()) T.doublons(v).then(r => { if (C.$('#cf_form') && !verifie && r.liste.length && cleForm(lireCompte()) === cleForm(v)) { verifie = { cle: cleForm(v), ...r }; afficherDoublons(r); } });
};
const modalModifier = c => {
  const l = c._ligne || {};
  verifie = null;
  C.modal(`<h2>Modifier le compte</h2><p class="sub">${esc(c.nom)}</p>${formCompte(l, c.id)}`);
};
const afficherDoublons = r => {
  const form = C.$('#cf_form'), acts = C.$('#cf_acts'); if (!form || !acts) return;
  const siret = r.liste.some(x => x.siret), ouvrir = x => (x.compte_id && C.compte(x.compte_id) ? `<button type="button" class="btn sm mt" data-compte="${esc(x.compte_id)}">Ouvrir le compte</button>` : '');
  const html = r.liste.map(x => x.est_a_moi
    ? `<div class="alerte info">${C.icon('info')}<div><b>Déjà dans ton portefeuille</b><p>${esc(x.nom)}${x.ville ? ', ' + esc(x.ville) : ''}</p>${ouvrir(x)}</div></div>`
    : `<div class="alerte warn">${C.icon('alerte')}<div><b>Déjà suivi par ${esc(x.suivi_par)}</b><p>${esc(x.nom)}${x.ville ? ', ' + esc(x.ville) : ''}. Demande-lui avant de démarcher, ou demande une réattribution à l'admin.</p>${ouvrir(x)}</div></div>`).join('')
    + (siret ? `<div class="alerte bad">${C.icon('alerte')}<div><b>Ce SIRET est déjà suivi</b><p>Un même établissement ne peut être suivi qu'une fois : corrige le SIRET ou ouvre le compte existant.</p></div></div>`
      : `<p class="sub">${r.horsLigne ? 'Vérifié sur ce poste seulement (hors connexion). ' : r.erreur ? 'Vérifié sur ce poste seulement (serveur injoignable). ' : ''}Si c'est bien une autre structure, crée-la quand même.</p>`);
  let box = C.$('#cf_doublons');
  if (!box) { acts.insertAdjacentHTML('beforebegin', '<div class="wide doublons" id="cf_doublons" aria-live="polite"></div>'); box = C.$('#cf_doublons'); }
  box.innerHTML = html;
  const ok = form.querySelector('[type=submit]'); ok.dataset.l = siret ? 'Créer le compte' : 'Créer quand même'; ok.textContent = ok.dataset.l; ok.disabled = siret;
};
// Champs modifiés après une alerte de doublon : nouvelle vérification au prochain envoi.
const oublierDoublons = () => {
  if (!verifie) return; verifie = null;
  const box = C.$('#cf_doublons'); if (box) box.remove();
  const ok = C.$('#cf_form [type=submit]'); if (ok) { ok.dataset.l = 'Créer le compte'; ok.textContent = ok.dataset.l; ok.disabled = false; }
};
const soumettreCompte = async () => {
  const form = C.$('#cf_form'); if (!form || enCours) return;
  const id = form.dataset.id, f = lireCompte(), boite = C.$('#cf_err'); if (boite) boite.hidden = true;
  let l; try { l = T.colonnesCompte(f); } catch (err) { montrer('cf_err', err, CHAMPS_COMPTE); return; }
  enCours = true;
  try {
    if (id) {
      occuper(form, true, 'Enregistrement…');
      const r = await T.modifierCompte(id, f);
      C.close();
      dit(r.adresse && r.tente ? (r.localise ? 'Compte modifié, nouvelle adresse située sur la carte' : 'Compte modifié, nouvelle adresse introuvable sur la carte') : 'Compte modifié');
      return;
    }
    const cle = cleForm(f);
    if (!verifie || verifie.cle !== cle) {
      occuper(form, true, 'Vérification…');
      const r = await T.doublons(l);
      verifie = { cle, ...r };
      occuper(form, false);
      if (r.liste.length) { afficherDoublons(r); return; }
    } else if (verifie.liste.some(x => x.siret)) return;
    occuper(form, true, 'Création…');
    const r = await T.creerCompte(f);
    C.close(); C.reconstruire();
    S.compte = r.ligne.id; const deja = location.hash === '#compte'; C.go('compte'); if (deja) C.render();
    dit(r.tente && !r.localise ? 'Compte créé, adresse introuvable sur la carte' : 'Compte créé');
  } catch (err) { occuper(form, false); montrer('cf_err', err, CHAMPS_COMPTE); }
  finally { enCours = false; }
};

const CHAMPS_CONTACT = { nom: 'ct_nom', email: 'ct_email' };
const modalContact = (c, id) => {
  const k = id ? St().ligne('contacts', id) : null; if (id && !k) return;
  const v = k || {};
  C.modal(`<h2>${k ? 'Modifier le contact' : 'Nouveau contact'}</h2><p class="sub">${esc(c.nom)}</p>
  <form id="ct_form" class="grid g2" novalidate data-cpt="${esc(c.id)}"${k ? ` data-id="${esc(k.id)}"` : ''}>
    <label class="f">Civilité<select id="ct_civ">${options([['', '—'], ['Mme', 'Mme'], ['M.', 'M.']], v.civilite || '')}</select></label>
    ${champ('ct_prenom', 'Prénom', v.prenom, 'maxlength="80" autocomplete="off"')}
    ${champ('ct_nom', 'Nom', v.nom, 'maxlength="120" autocomplete="off"')}
    ${champ('ct_fn', 'Fonction', v.fonction, 'maxlength="120" autocomplete="off" placeholder="Secrétaire de mairie"')}
    ${champ('ct_tel', 'Téléphone', v.telephone || v.mobile, 'maxlength="40" inputmode="tel" autocomplete="off"')}
    <label class="f">E-mail<input type="email" id="ct_email" value="${esc(v.email || '')}" maxlength="200" autocomplete="off"></label>
    ${k ? `<label class="check wide"><input type="checkbox" id="ct_npc" ${v.ne_pas_contacter ? 'checked' : ''}>S'oppose à la prospection (RGPD) : ne plus le démarcher</label>` : ''}
    <div class="alerte bad wide" id="ct_err" role="alert" hidden></div>
    <div class="acts wide" id="ct_acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Annuler</button>${k ? `<button class="btn ghost" type="button" id="ct_suppr">${C.icon('trash')}Supprimer</button>` : ''}</div>
  </form>`);
  const n = C.$(k ? '#ct_prenom' : '#ct_civ'); if (n) n.focus();
};
const soumettreContact = async () => {
  const form = C.$('#ct_form'); if (!form || enCours) return;
  const f = { civilite: val('ct_civ'), prenom: val('ct_prenom'), nom: val('ct_nom'), fonction: val('ct_fn'), telephone: val('ct_tel'), email: val('ct_email') };
  const npc = C.$('#ct_npc'); if (npc) f.ne_pas_contacter = npc.checked;
  try { T.colonnesContact(f); } catch (err) { montrer('ct_err', err, CHAMPS_CONTACT); return; }
  enCours = true; occuper(form, true, 'Enregistrement…');
  try {
    await T.enregistrerContact(form.dataset.cpt, f, form.dataset.id || null);
    C.close(); dit(form.dataset.id ? 'Contact modifié' : 'Contact ajouté');
  } catch (err) { occuper(form, false); montrer('ct_err', err, CHAMPS_CONTACT); }
  finally { enCours = false; }
};

// ---------- Actions ----------
const compteOuvert = () => C.compte(S.compte);
const relanceFaite = t => {
  if (t.disabled) return; t.disabled = true;
  const r = t.closest('.rel'); if (r) r.classList.add('done');
  T.relanceFaite(t.dataset.fait).then(() => dit('Relance faite')).catch(err => { if (r) r.classList.remove('done'); t.disabled = false; echec(err); });
};
// Prochaine tournée : par l'écran Tournée (Copro.tournee.ajouterArret) quand il l'offre, sinon comme la maquette.
// Le message (avec le bon jour : demain ou la date choisie dans l'écran Tournée) vient de ajouterArret.
const ajouterTournee = c => {
  const tr = C.tournee;
  if (tr && typeof tr.ajouterArret === 'function') {
    Promise.resolve().then(() => tr.ajouterArret(c.id)).catch(echec);
    return;
  }
  if (C.tourInit) C.tourInit();
  S.tourSel = S.tourSel || [];
  if (!S.tourSel.includes(c.id) && S.tourDep !== c.id && S.tourArr !== c.id) { S.tourSel.push(c.id); S.tourOpti = null; }
  C.change('Ajouté à la tournée de demain');
};
const localiser = (c, b) => {
  b.disabled = true;
  T.localiser(c.id).then(r => { if (r) dit('Compte situé sur la carte'); else { b.disabled = false; C.toast('Adresse introuvable : vérifie-la avec « Modifier »'); } }).catch(err => { b.disabled = false; echec(err); });
};

document.addEventListener('click', e => {
  const t = e.target.closest('button,a'); if (!t) return;
  if (t.dataset.f) { S.filtre = t.dataset.f; document.querySelectorAll('.chip[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === S.filtre)); C.renderList(); }
  if (t.dataset.ia) S.iaAuto = true;
  if (t.id === 'raz') { e.preventDefault(); S.q = ''; C.topbar(); C.renderList(); }
  if (t.id === 'tofiche') { const id = (compteOuvert() || {}).id || S.compte; if (C.ficheNouvelle) C.ficheNouvelle(id); else { S.ficheCompte = id; S.A = {}; S.sec = 0; } C.go('fiche'); }
  if (t.id === 'tosim') { S.simCompte = S.compte; C.go('simulateur'); }
  if (t.id === 'iaask') { S.askPrompt = 'rdv'; C.go('assistant'); }
  if (t.dataset.fait !== undefined) relanceFaite(t);
  if (t.id === 'nouveau') modalCompte();
  if (t.id === 'histotout') { const c = compteOuvert(); S.histoTout = c ? c.id : null; const h = C.$('#histo'); if (h && c) { h.innerHTML = historique(c); const r = h.querySelectorAll('.row')[8]; if (r) { r.setAttribute('tabindex', '-1'); r.focus(); } } }
  if (t.dataset.voirfiche) { e.preventDefault(); if (C.ficheVoir) C.ficheVoir(t.dataset.voirfiche); }
  const c = compteOuvert(); if (!c || location.hash !== '#compte' && !t.closest('#modal')) return;
  if (t.id === 'totour') ajouterTournee(c);
  if (t.id === 'analyser' || t.id === 'iaredo') lancerIA(c.id, t.id === 'iaredo');
  if (!peutModifier(c)) return;
  if (t.id === 'addc') modalContact(c);
  if (t.dataset.contact) modalContact(c, t.dataset.contact);
  if (t.id === 'editc') modalModifier(c);
  if (t.id === 'localiser') localiser(c, t);
  if (t.id === 'ct_suppr') {
    const acts = C.$('#ct_acts'), k = St().ligne('contacts', C.$('#ct_form').dataset.id);
    if (acts && k) { acts.innerHTML = `<p class="wide">Supprimer ${esc([k.civilite, k.prenom, k.nom].filter(Boolean).join(' '))} des contacts de ${esc(c.nom)} ?</p><button class="btn pri" type="button" id="ct_suppr_ok">${C.icon('trash')}Supprimer</button><button class="btn" type="button" data-close>Annuler</button>`; C.$('#ct_suppr_ok').focus(); }
  }
  if (t.id === 'ct_suppr_ok') { const id = C.$('#ct_form').dataset.id; t.disabled = true; T.supprimerContact(id).then(() => { C.close(); dit('Contact supprimé'); }).catch(err => { t.disabled = false; echec(err); }); }
});
// Les formulaires des fenêtres partent par « Entrée » comme par le bouton (app.js empêche l'envoi vers une adresse).
document.addEventListener('submit', e => {
  if (e.target.id === 'cf_form') soumettreCompte();
  if (e.target.id === 'ct_form') soumettreContact();
});
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#cf_form') && !C.$('#cf_form').dataset.id && ['cf_nom', 'cf_cp', 'cf_siret'].includes(e.target.id)) oublierDoublons(); });
document.addEventListener('change', e => {
  const s = e.target; if (!s.classList || !s.classList.contains('reatt')) return;
  const c = C.compte(s.dataset.id), owner = s.value; if (!c || !owner || owner === c.owner) return;
  s.disabled = true;
  T.reattribuer(c.id, owner).then(() => dit(`${c.nom} réattribué à ${C.nomUser(owner)}`)).catch(err => { s.value = c.owner || ''; echec(err); }).finally(() => { s.disabled = false; });
});
}
