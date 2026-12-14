// Suivi commercial (window.Copro.suivi) : ce qui dort (affaires sans prochaine étape, comptes sans contact),
// comptes rendus de rendez-vous, agenda (fichier .ics, Google, Outlook), rappels Windows, modèles de mails,
// récap de la semaine pour le responsable, taux de transformation, recherche rapide (Ctrl+K), fusion de
// doublons et export Excel. Fonctions sans affichage testées par tests-suivi.js ; fenêtres et cartes
// appelées par les écrans (ecrans-base.js, ecrans-pilotage.js, ecrans-phoning.js) et par app.js.
// Réglages personnels : profils.preferences (modèles de mails, signature, adresse du responsable, rappels).
{
const C = window.Copro, S = C.S, esc = C.esc, O = window.Outils;
const St = () => window.Store;
const T = () => C.terrain;
const U = C.suivi = {};
const JOUR = 864e5;
const vide = v => v == null || String(v).trim() === '';
const net = (v, max) => (vide(v) ? null : String(v).trim().replace(/\s+/g, ' ').slice(0, max));
const long = (v, max) => (vide(v) ? null : String(v).replace(/\r\n/g, '\n').trim().slice(0, max));
const erreur = (message, champ) => Object.assign(new Error(message), { champ });
const pl = (n, s, p) => `${n} ${n > 1 ? (p || s + 's') : s}`;
const temps = s => { const d = O.lireDate(s); return d ? d.getTime() : NaN; };
const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
const jourCourt = d => d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const JOUR_ISO = /^\d{4}-\d{2}-\d{2}$/, HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const mesIds = () => new Set(C.mesComptes().map(c => c.id));
const moi = () => String(S.as || '');
// Rendez-vous « à moi » : pris par moi, ou sur un compte que je suis (l'administrateur voit ceux de l'équipe).
const aMoi = r => String(r.created_by || '') === moi() || ((C.compte(r.compte_id) || {}).owner === moi());
const echec = err => { console.error(err); C.toast(err && err.message ? err.message : "L'enregistrement n'a pas abouti"); };
const dit = msg => (T() && T().dit ? T().dit(msg) : C.toast(msg));
const val = id => { const el = C.$('#' + id); return el ? el.value : undefined; };
const coche = id => { const el = C.$('#' + id); return !!(el && el.checked); };
const montrer = (boite, err, champs = {}) => {
  const b = C.$('#' + boite); if (!b) { echec(err); return; }
  b.innerHTML = `${C.icon('alerte')}<div>${esc(err && err.message ? err.message : "L'enregistrement n'a pas abouti")}</div>`; b.hidden = false;
  const el = err && err.champ && champs[err.champ] && C.$('#' + champs[err.champ]); if (el) el.focus();
};
const occuper = (form, oui) => { if (form) form.querySelectorAll('button:not([data-close])').forEach(b => { b.disabled = oui; }); };

// ---------- Index des contacts et des prochaines étapes (recalculé quand les données changent) ----------
let cache = null, branche = false;
const invalider = () => { cache = null; };
const reconstruireAvant = C.reconstruire;
C.reconstruire = (...a) => { invalider(); return reconstruireAvant(...a); };
const index = () => {
  if (!branche && St() && St().on) { St().on('change', invalider); branche = true; }
  if (cache && cache.jour === O.jourISO() && Date.now() - cache.t < 60000) return cache;
  const maint = Date.now(), dernier = new Map(), prochaine = new Map(), rencontres = new Set();
  const garder = (m, id, v, mieux) => { const a = m.get(id); if (!a || mieux(v, a)) m.set(id, v); };
  St().lignes('interactions').forEach(l => {
    const t = temps(l.date_interaction); if (!(t <= maint)) return;
    garder(dernier, String(l.compte_id), { t, x: l.texte || (l.reponses ? 'Fiche de prospection remplie' : ''), type: l.type }, (v, a) => v.t > a.t);
  });
  St().lignes('rdv').forEach(r => {
    if (r.statut === 'annule' || r.statut === 'reporte') return;
    const t = temps(r.debut), id = String(r.compte_id); if (!Number.isFinite(t)) return;
    if (t <= maint) { rencontres.add(id); garder(dernier, id, { t, x: r.objet || 'Rendez-vous', type: 'rdv' }, (v, a) => v.t > a.t); }
    else if (r.statut === 'prevu') garder(prochaine, id, { t, type: 'rdv', x: r.objet || 'Rendez-vous', id: String(r.id) }, (v, a) => v.t < a.t);
  });
  St().lignes('relances').forEach(r => {
    if (r.faite || !JOUR_ISO.test(String(r.echeance || ''))) return;
    const t = new Date(`${r.echeance}T09:00:00`).getTime();
    garder(prochaine, String(r.compte_id), { t, type: 'relance', x: r.motif, id: String(r.id), retard: O.joursEntre(r.echeance) < 0 }, (v, a) => v.t < a.t);
  });
  cache = { t: Date.now(), jour: O.jourISO(), dernier, prochaine, rencontres };
  return cache;
};
// Dernier contact (échange noté ou rendez-vous passé) et prochaine étape (relance à faire ou rendez-vous prévu) d'un compte.
U.dernierContact = id => { const d = index().dernier.get(String(id)); return d ? { d: new Date(d.t), x: d.x, type: d.type } : null; };
U.prochaineEtape = id => { const p = index().prochaine.get(String(id)); return p ? { ...p, d: new Date(p.t) } : null; };
U.joursSansContact = id => { const d = index().dernier.get(String(id)); return d ? Math.max(0, Math.floor((Date.now() - d.t) / JOUR)) : null; };
U.invalider = invalider;

// ---------- Ce qui dort ----------
// Affaires ouvertes sans prochaine étape sur leur compte ; comptes qui comptent (fin de contrat dans l'année,
// client, déjà rencontré) sans contact depuis 30 jours (90 pour un client) et sans prochaine étape.
U.SEUIL = 30; U.SEUIL_CLIENT = 90;
U.aSurveiller = () => {
  const ix = index(), mes = C.mesComptes().filter(c => !c.npc), ids = new Set(mes.map(c => c.id));
  const affaires = D.opps.filter(o => o.etape !== 'Gagné' && ids.has(o.compte) && !ix.prochaine.has(o.compte))
    .map(o => ({ o, c: C.compte(o.compte), depuis: U.joursSansContact(o.compte) })).sort((a, b) => b.o.montant - a.o.montant);
  const deja = new Set(affaires.map(x => x.c.id));
  const comptes = mes.filter(c => !deja.has(c.id) && !ix.prochaine.has(c.id)).map(c => {
    const j = U.joursSansContact(c.id), e = C.echeance(c), m = e ? C.mois(e.d) : null, client = c.statut === 'Client';
    const raison = m != null && m >= 0 && m <= 12 ? `${e.type} : fin de contrat dans ${pl(m, 'mois', 'mois')}` : client ? 'Client' : ix.rencontres.has(c.id) ? 'Déjà rencontré' : null;
    return { c, depuis: j, raison, seuil: client && !(m != null && m >= 0 && m <= 12) ? U.SEUIL_CLIENT : U.SEUIL };
  }).filter(x => x.raison && (x.depuis == null || x.depuis >= x.seuil))
    .sort((a, b) => (b.depuis == null ? 1e6 : b.depuis) - (a.depuis == null ? 1e6 : a.depuis));
  return { affaires, comptes };
};

// ---------- Comptes rendus de rendez-vous ----------
// Rendez-vous à moi, finis, encore « prévus » (45 derniers jours).
U.rdvSansCR = () => {
  const ids = mesIds(), maint = Date.now();
  return St().lignes('rdv').filter(r => r.statut === 'prevu' && ids.has(String(r.compte_id)) && aMoi(r)).filter(r => {
    const fin = temps(r.debut) + (Number(r.duree_minutes) || 60) * 60000; return fin < maint && maint - fin < 45 * JOUR;
  }).sort((a, b) => temps(b.debut) - temps(a.debut))
    .map(r => ({ id: String(r.id), compte: String(r.compte_id), d: O.lireDate(r.debut), objet: r.objet || 'Rendez-vous', _ligne: r }));
};
const ISSUES = ['fait', 'reporte', 'annule'];
// f : { issue: fait|reporte|annule, compte_rendu, nouveau: { date, heure } (reporté), relance: { echeance, motif },
//       affaire: { titre, metier, montant } }. Tout est vérifié avant la première écriture.
U.cloturerRdv = async (id, f = {}) => {
  const r = St().ligne('rdv', id); if (!r || r.deleted_at) throw erreur('Rendez-vous introuvable.');
  const c = C.compte(r.compte_id); if (!c || !T().peutModifier(c)) throw erreur("Ce compte n'est pas dans ton portefeuille.");
  const issue = ISSUES.includes(f.issue) ? f.issue : 'fait';
  const cr = long(f.compte_rendu, 4000);
  if (issue === 'fait' && !cr) throw erreur("Écris le compte rendu, même en deux lignes : besoins, décideur, suite.", 'compte_rendu');
  let nouveau = null;
  if (issue === 'reporte') {
    const n = f.nouveau || {};
    if (!JOUR_ISO.test(String(n.date || ''))) throw erreur('Choisis le nouveau jour du rendez-vous.', 'nouveau_date');
    if (!HEURE.test(String(n.heure || '').slice(0, 5))) throw erreur("Choisis l'heure du nouveau rendez-vous.", 'nouveau_heure');
    if (new Date(`${n.date}T${String(n.heure).slice(0, 5)}:00`).getTime() < Date.now()) throw erreur('Le nouveau rendez-vous tombe dans le passé.', 'nouveau_date');
    nouveau = { date: n.date, heure: String(n.heure).slice(0, 5) };
  }
  const relance = f.relance ? T().colonnesRelance(c.id, f.relance) : null;
  let affaire = null;
  if (f.affaire) {
    if (!C.pilotage || !C.pilotage.creerAffaire) throw erreur("La création d'affaire n'est pas disponible ici.");
    if (vide(f.affaire.titre)) throw erreur("Donne un titre à l'affaire.", 'affaire_titre');
    if (!vide(f.affaire.montant) && !Number.isFinite(Number(String(f.affaire.montant).replace(/[\s  ]/g, '').replace(',', '.')))) throw erreur('Montant illisible.', 'affaire_montant');
    affaire = f.affaire;
  }
  await St().enregistrer('rdv', { id: String(r.id), statut: issue, compte_rendu: cr });
  const res = { rdv: String(r.id) };
  if (nouveau) res.nouveau = String((await T().enregistrerRdv(c.id, { objet: r.objet, lieu: r.lieu, duree: r.duree_minutes, contact: r.contact_id, ...nouveau })).id);
  if (relance) res.relance = String((await St().enregistrer('relances', relance)).id);
  if (affaire) res.affaire = String((await C.pilotage.creerAffaire({ compteId: c.id, titre: affaire.titre, metier: affaire.metier, montant: affaire.montant })).id);
  invalider();
  return res;
};

// ---------- Agenda : fichier .ics (Outlook, Apple, Thunderbird…), Google Agenda, Outlook web ----------
const icsDate = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsTexte = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const plier = l => { const out = []; let s = l; while (s.length > 73) { out.push(s.slice(0, 73)); s = ' ' + s.slice(73); } out.push(s); return out.join('\r\n'); };
const infosRdv = id => {
  const r = St().ligne('rdv', id); if (!r || r.deleted_at) throw erreur('Rendez-vous introuvable.');
  const c = C.compte(r.compte_id) || { nom: 'Compte', adresse: '', tel: '' }, debut = O.lireDate(r.debut);
  const fin = new Date(debut.getTime() + (Number(r.duree_minutes) || 60) * 60000);
  const k = r.contact_id ? St().ligne('contacts', r.contact_id) : null;
  const avec = k ? [k.civilite, k.prenom, k.nom].filter(Boolean).join(' ') + (k.fonction ? ` (${k.fonction})` : '') : '';
  const tel = k && (k.telephone || k.mobile) ? `Tél. ${k.telephone || k.mobile}` : c.tel ? `Standard ${c.tel}` : '';
  return { r, c, debut, fin, titre: `${r.objet || 'Rendez-vous'} : ${c.nom}`, lieu: r.lieu || c.adresse || '',
    details: [c.nom, avec ? `Avec ${avec}` : '', tel, "Rendez-vous noté dans Co'Pro"].filter(Boolean).join('\n') };
};
U.ics = id => {
  const i = infosRdv(id);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', "PRODID:-//Co'Pro//Rendez-vous//FR", 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${i.r.id}@copro`, `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(i.debut)}`, `DTEND:${icsDate(i.fin)}`,
    `SUMMARY:${icsTexte(i.titre)}`, `LOCATION:${icsTexte(i.lieu)}`, `DESCRIPTION:${icsTexte(i.details)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Rendez-vous', 'TRIGGER:-PT30M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR']
    .map(plier).join('\r\n') + '\r\n';
};
U.lienGoogle = id => { const i = infosRdv(id), p = new URLSearchParams({ action: 'TEMPLATE', text: i.titre, dates: `${icsDate(i.debut)}/${icsDate(i.fin)}`, details: i.details, location: i.lieu });
  return `https://calendar.google.com/calendar/render?${p.toString()}`; };
U.lienOutlook = id => { const i = infosRdv(id), p = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: i.titre, startdt: i.debut.toISOString(), enddt: i.fin.toISOString(), location: i.lieu, body: i.details });
  return `https://outlook.office.com/calendar/0/deeplink/compose?${p.toString()}`; };
const nomFichier = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'rendez-vous';
U.enregistrerIcs = async id => {
  const i = infosRdv(id), N = window.Natif;
  const chemin = await N.enregistrerFichier(`rdv-${nomFichier(i.c.nom)}-${O.jourISO(i.debut)}.ics`, new TextEncoder().encode(U.ics(id)), [{ nom: 'Agenda (.ics)', extensions: ['ics'] }]);
  if (chemin && N.estTauri && N.ouvrirFichier) { try { await N.ouvrirFichier(chemin); } catch (e) { C.toast(`Fichier enregistré : ouvre-le pour l'ajouter à ton agenda (${e.message || e})`); return chemin; } }
  if (chemin) C.toast(N.estTauri ? "Rendez-vous ouvert dans ton agenda : enregistre-le" : 'Fichier agenda téléchargé : ouvre-le pour ajouter le rendez-vous');
  return chemin;
};
U.proposerAgenda = (id, titre = 'Ajouter à ton agenda ?') => {
  let i; try { i = infosRdv(id); } catch (e) { return; }
  C.modal(`<h2>${esc(titre)}</h2><p class="sub">${esc(i.titre)}, ${esc(C.fjour(i.debut))} à ${esc(heure(i.debut))}</p>
    <div class="agenda-ch">
      <button class="btn pri" data-agenda-ics="${esc(i.r.id)}">${C.icon('cal')}Outlook ou autre agenda (fichier .ics)</button>
      <a class="btn" href="${esc(U.lienGoogle(i.r.id))}" data-close>${C.icon('globe')}Google Agenda</a>
      <a class="btn" href="${esc(U.lienOutlook(i.r.id))}" data-close>${C.icon('globe')}Outlook en ligne (Microsoft 365)</a>
    </div>
    <p class="foot-note">${C.icon('info')}Le fichier .ics s'ouvre dans Outlook installé sur le PC (ou l'agenda du téléphone) : il reste à cliquer sur « Enregistrer ». Rappel 30 minutes avant compris.</p>
    <div class="acts"><button class="btn" data-close>Plus tard</button></div>`);
};

// ---------- Réglages personnels (profils.preferences) ----------
const MODELES = [
  { id: 'presentation', nom: 'Présentation et documentation', objet: 'Présentation et documentation',
    corps: "{formule},\n\nSuite à notre échange téléphonique, je vous adresse comme convenu une présentation de nos solutions pour {structure} : copieurs et impression, téléphonie, accès internet et informatique.\n\nJe reste à votre disposition pour en parler de vive voix, ou lors d'un rendez-vous sur place à votre convenance.\n\nBien cordialement,\n{signature}" },
  { id: 'copieurs', nom: 'Copieurs : étude de coût', objet: "Étude de votre parc d'impression",
    corps: "{formule},\n\nComme évoqué, je vous propose une étude gratuite de votre parc d'impression : nombre de pages, coût à la page, contrat de location et date de fin. L'objectif est de vous dire, chiffres à l'appui, ce que vous pourriez économiser au renouvellement.\n\nIl me suffit de vos dernières factures (location et maintenance), ou d'un passage de 30 minutes sur place.\n\nBien cordialement,\n{signature}" },
  { id: 'telephonie', nom: 'Téléphonie : fin du cuivre', objet: 'Vos lignes téléphoniques et la fin du réseau cuivre',
    corps: "{formule},\n\nLe réseau téléphonique cuivre est arrêté progressivement, commune par commune : les lignes analogiques (standard, fax, alarmes, ascenseurs) doivent être remplacées avant la date de fermeture.\n\nJe vous propose de faire le point sur vos lignes et vos contrats, pour préparer la bascule sans coupure et, souvent, réduire la facture.\n\nBien cordialement,\n{signature}" },
  { id: 'fibre', nom: 'Internet : fibre professionnelle', objet: 'Fibre professionnelle pour {structure}',
    corps: "{formule},\n\nSuite à notre échange, je vous adresse les informations sur la fibre professionnelle : débit garanti, rétablissement prioritaire en cas de panne et interlocuteur dédié.\n\nJe peux vérifier l'éligibilité de votre adresse et vous chiffrer une offre adaptée.\n\nBien cordialement,\n{signature}" },
  { id: 'rdv', nom: 'Confirmation de rendez-vous', objet: 'Confirmation de notre rendez-vous',
    corps: "{formule},\n\nJe vous confirme notre rendez-vous {rdv}.\n\nPour en profiter au mieux, pourriez-vous préparer si possible vos derniers contrats et factures (copieurs, téléphonie, internet) ?\n\nBien cordialement,\n{signature}" },
  { id: 'relance', nom: 'Relance après envoi', objet: 'Suite à mon envoi',
    corps: "{formule},\n\nJe me permets de revenir vers vous suite à mon précédent message. Avez-vous pu en prendre connaissance ?\n\nJe vous propose d'en parler quelques minutes par téléphone, ou lors d'un rendez-vous, selon vos disponibilités.\n\nBien cordialement,\n{signature}" }
];
U.MODELES_DEFAUT = MODELES;
U.VARIABLES = [['{formule}', 'Madame, Monsieur, ou « Madame, Monsieur »'], ['{interlocuteur}', 'nom de la personne'], ['{structure}', 'nom du compte'],
  ['{ville}', 'ville du compte'], ['{rdv}', 'prochain rendez-vous (jour et heure)'], ['{signature}', 'ta signature'], ['{mon_nom}', 'ton nom']];
const AVANCES = [5, 10, 15, 30, 60];
const profil = () => (St() && St().pret && S.as ? St().ligne('profils', S.as) : null);
U.preferences = () => { const p = profil(); return p && p.preferences && typeof p.preferences === 'object' && !Array.isArray(p.preferences) ? p.preferences : {}; };
const modeleValide = m => m && typeof m === 'object' && typeof m.nom === 'string' && m.nom.trim() && typeof m.corps === 'string';
U.modeles = () => { const l = U.preferences().modeles_mail; return Array.isArray(l) && l.some(modeleValide) ? l.filter(modeleValide) : MODELES; };
U.rappels = () => { const r = U.preferences().rappels || {}; return { actif: r.actif !== false, avance: AVANCES.includes(Number(r.avance)) ? Number(r.avance) : 15 }; };
// Réglages : seules les clés données changent ; contrôles avant écriture.
U.enregistrerPreferences = async changes => {
  const p = profil(); if (!p) throw erreur('Profil introuvable : reconnecte-toi.');
  const v = { ...U.preferences() };
  if ('chef_email' in changes) { const e = net(changes.chef_email, 200); if (e && !EMAIL.test(e)) throw erreur('Adresse e-mail du responsable incomplète.', 'chef_email'); v.chef_email = e; }
  if ('signature' in changes) v.signature = long(changes.signature, 500);
  if ('rappels' in changes) { const r = changes.rappels || {}; v.rappels = { actif: r.actif !== false, avance: AVANCES.includes(Number(r.avance)) ? Number(r.avance) : 15 }; }
  if ('modeles_mail' in changes) {
    const l = changes.modeles_mail;
    if (l === null) delete v.modeles_mail;
    else {
      if (!Array.isArray(l) || l.length > 30) throw erreur('30 modèles au plus.');
      v.modeles_mail = l.map(m => {
        const nom = net(m.nom, 80), corps = long(m.corps, 3000), objet = net(m.objet, 200);
        if (!nom) throw erreur('Donne un nom au modèle.', 'modele_nom');
        if (!corps) throw erreur('Le message du modèle est vide.', 'modele_corps');
        return { id: net(m.id, 40) || O.uuid(), nom, objet: objet || nom, corps };
      });
    }
  }
  return St().enregistrer('profils', { id: String(p.id), preferences: v });
};

// ---------- Mails ----------
U.remplir = (texte, ctx) => String(texte || '').replace(/\{(\w+)\}/g, (m, k) => (ctx[k] != null ? String(ctx[k]) : m));
U.contexteMail = ({ compteId, contactId, qui } = {}) => {
  const c = C.compte(compteId) || {}, k = contactId ? St().ligne('contacts', contactId) : null, me = C.me();
  const civ = k ? k.civilite : null, maint = Date.now();
  const r = compteId ? St().par('rdv', 'compte_id', c.id).filter(x => !x.deleted_at && x.statut === 'prevu' && temps(x.debut) > maint).sort((a, b) => temps(a.debut) - temps(b.debut))[0] : null;
  const d = r ? O.lireDate(r.debut) : null, mon = me.nom || '';
  return { formule: civ === 'Mme' ? 'Madame' : civ === 'M.' ? 'Monsieur' : 'Madame, Monsieur', interlocuteur: qui || (k ? [k.civilite, k.prenom, k.nom].filter(Boolean).join(' ') : ''),
    structure: c.nom || '', ville: c.ville || '', rdv: d ? `du ${C.fjour(d)} à ${heure(d)}` : 'à la date convenue', mon_nom: mon,
    signature: U.remplir(U.preferences().signature || '{mon_nom}', { mon_nom: mon }) };
};
// Tâche « Mail à envoyer à X (adresse) : objet » créée par le phoning.
U.mailDeRelance = r => { const m = /^Mail à envoyer à (.*) \(([^()\s]+@[^()\s]+)\) : (.*)$/.exec(String((r && (r.motif || r.x)) || '')); return m ? { qui: m[1], email: m[2], objet: m[3] } : null; };
U.lienMailto = (email, objet, corps) => `mailto:${encodeURIComponent(email || '').replace(/%40/g, '@')}?subject=${encodeURIComponent(objet || '')}${corps ? '&body=' + encodeURIComponent(corps.replace(/\r?\n/g, '\r\n')) : ''}`;
// Mail envoyé : échange noté sur le compte ; la tâche du jour (relance) est faite.
U.mailEnvoye = async ({ compteId, contactId, email, objet, relanceId } = {}) => {
  const c = C.compte(compteId); if (!c || !T().peutModifier(c)) throw erreur("Ce compte n'est pas dans ton portefeuille.");
  const texte = `Mail envoyé${email ? ` à ${email}` : ''} : ${net(objet, 200) || 'sans objet'}`;
  const k = contactId && St().ligne('contacts', contactId) && String(St().ligne('contacts', contactId).compte_id) === c.id ? String(contactId) : null;
  const i = await St().enregistrer('interactions', { compte_id: c.id, type: 'email', date_interaction: O.maintenantISO(), texte, contact_id: k });
  if (relanceId) { const r = St().ligne('relances', relanceId); if (r && !r.faite) await T().relanceFaite(relanceId); }
  invalider();
  return i;
};
// Modèle : celui choisi, sinon celui dont l'objet (une fois rempli) ou le nom correspond, sinon le premier.
const choixModele = (objet, ctx, id) => {
  const l = U.modeles(), o = String(objet || '').trim().toLowerCase();
  return (id && l.find(m => (m.id || m.nom) === id)) || (o && l.find(m => U.remplir(m.objet, ctx).toLowerCase() === o || m.objet.toLowerCase() === o || m.nom.toLowerCase() === o)) || l[0];
};
U.choixModele = choixModele;
// o : { compteId, email, contactId, qui, objet, modele, relanceId }
U.ecrireMail = (o = {}) => {
  const c = C.compte(o.compteId); if (!c) return;
  if (c.npc) { C.toast("Cette structure s'oppose à la prospection : pas de mail commercial."); return; }
  const k = o.contactId ? c.contacts.find(x => x.id === String(o.contactId)) : null;
  const email = o.email || (k && k.email) || (c.contacts.find(x => x.email && !(x._ligne && x._ligne.ne_pas_contacter)) || {}).email || c.email || '';
  const ctx = U.contexteMail({ compteId: c.id, contactId: k ? k.id : null, qui: o.qui }), m = choixModele(o.objet, ctx, o.modele);
  // Objet libre (aucun modèle ne correspond) : gardé tel quel ; sinon celui du modèle, rempli.
  const libre = o.objet && !o.modele && !U.modeles().some(x => U.remplir(x.objet, ctx).toLowerCase() === String(o.objet).trim().toLowerCase() || x.objet.toLowerCase() === String(o.objet).trim().toLowerCase());
  const objet = libre ? o.objet : U.remplir(m.objet, ctx);
  C.modal(`<h2>Écrire un mail</h2><p class="sub">${esc(c.nom)}${o.qui ? `, à ${esc(o.qui)}` : ''}</p>
  <form id="ml_form" class="grid g2" novalidate data-cpt="${esc(c.id)}"${k ? ` data-contact="${esc(k.id)}"` : ''}${o.relanceId ? ` data-relance="${esc(o.relanceId)}"` : ''}${o.qui ? ` data-qui="${esc(o.qui)}"` : ''}>
    <label class="f wide">À<input type="email" id="ml_a" value="${esc(email)}" maxlength="200" autocomplete="off" spellcheck="false" placeholder="adresse@exemple.fr"></label>
    <label class="f wide">Modèle<select id="ml_modele">${U.modeles().map(x => `<option value="${esc(x.id || x.nom)}"${x === m ? ' selected' : ''}>${esc(x.nom)}</option>`).join('')}<option value="">Sans modèle</option></select></label>
    <label class="f wide">Objet<input type="text" id="ml_objet" value="${esc(objet)}" maxlength="200"></label>
    <label class="f wide">Message<textarea id="ml_corps" rows="10" maxlength="3000">${esc(U.remplir(m.corps, ctx))}</textarea></label>
    <p class="foot-note wide">${C.icon('info')}Le message s'ouvre dans ta messagerie (Outlook…), prêt à partir : joins-y ta documentation si besoin. Une fois parti, « Marquer comme envoyé » le note sur le compte${o.relanceId ? ' et coche la tâche du jour' : ''}.</p>
    <div class="alerte bad wide" id="ml_err" role="alert" hidden></div>
    <div class="acts wide"><button class="btn pri" type="submit">${C.icon('mail')}Ouvrir dans ma messagerie</button><button class="btn" type="button" id="ml_envoye">${C.icon('check')}Marquer comme envoyé</button><button class="btn" type="button" id="ml_copier">${C.icon('copy')}Copier le texte</button><button class="btn" type="button" data-close>Fermer</button></div>
  </form>`);
  const a = C.$(email ? '#ml_corps' : '#ml_a'); if (a) a.focus();
};
const lireMail = () => { const f = C.$('#ml_form'); return f ? { form: f, compteId: f.dataset.cpt, contactId: f.dataset.contact || null, relanceId: f.dataset.relance || null, email: (val('ml_a') || '').trim(), objet: val('ml_objet'), corps: val('ml_corps') } : null; };
const ouvrirMessagerie = () => {
  const m = lireMail(); if (!m) return;
  C.$('#ml_err').hidden = true;
  if (!EMAIL.test(m.email)) { montrer('ml_err', erreur("Donne l'adresse du destinataire.", 'a'), { a: 'ml_a' }); return; }
  const lien = U.lienMailto(m.email, m.objet, m.corps);
  window.Natif.ouvrirLien(lien.length > 1900 ? U.lienMailto(m.email, m.objet, '') : lien).then(() => {
    if (lien.length > 1900) { copier(m.corps); C.toast('Message long : il est copié, colle-le dans le mail (Ctrl+V)'); } else C.toast('Mail ouvert dans ta messagerie');
    const b = C.$('#ml_envoye'); if (b) { b.classList.add('pri'); b.focus(); }
  }).catch(err => montrer('ml_err', err));
};
const copier = texte => (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(texte) : Promise.reject(new Error('Copie impossible'))).then(() => true, () => {
  const t = document.createElement('textarea'); t.value = texte; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } t.remove(); return ok; });
U.copier = copier;

// ---------- Taux de transformation ----------
const NON_DECROCHES = ['pas_de_reponse', 'messagerie', 'mauvais_numero'];
// nb mois glissants (mois en cours compris) : appels (dont décrochés), rendez-vous (tenus ou prévus dans le mois,
// hors annulés et reportés), affaires ouvertes, affaires signées (et leur marge).
U.transformation = (nb = 6) => {
  const ids = mesIds(), now = new Date(), mois = Array.from({ length: nb }, (_, i) => new Date(now.getFullYear(), now.getMonth() - (nb - 1 - i), 1));
  const ix = d => { if (!d) return -1; const k = (d.getFullYear() - mois[0].getFullYear()) * 12 + d.getMonth() - mois[0].getMonth(); return k >= 0 && k < nb ? k : -1; };
  const z = () => new Array(nb).fill(0), v = { appels: z(), decroches: z(), rdv: z(), affaires: z(), signees: z(), marge: z() };
  const add = (k, d, n = 1) => { const i = ix(d); if (i >= 0) v[k][i] += n; };
  const dans = l => ids.has(String(l.compte_id));
  St().lignes('interactions').filter(l => l.type === 'appel' && dans(l)).forEach(l => { const d = O.lireDate(l.date_interaction); add('appels', d); if (!NON_DECROCHES.includes(l.resultat)) add('decroches', d); });
  St().lignes('rdv').filter(r => dans(r) && r.statut !== 'annule' && r.statut !== 'reporte').forEach(r => add('rdv', O.lireDate(r.debut)));
  St().lignes('opportunites').filter(dans).forEach(o => {
    add('affaires', O.lireDate(o.created_at));
    if (o.etape === 'gagne') { const d = O.lireDate(o.date_signature_prevue || o.updated_at); add('signees', d); add('marge', d, Number(o.marge) || 0); }
  });
  const total = Object.fromEntries(Object.entries(v).map(([k, l]) => [k, l.reduce((s, x) => s + x, 0)]));
  const taux = (a, b) => (b > 0 ? a / b : null);
  return { mois, v, total, taux: { rdv: taux(total.rdv, total.appels), affaires: taux(total.affaires, total.rdv), signees: taux(total.signees, total.affaires) } };
};
const pct = x => (x == null ? '—' : `${Math.round(x * 100)} %`);
const unPour = (n, d, quoi, base) => (n > 0 && d > 0 ? `1 ${quoi} pour ${Math.round(d / n * 10) / 10 === Math.round(d / n) ? Math.round(d / n) : (Math.round(d / n * 10) / 10).toLocaleString('fr-FR')} ${base}` : `pas encore de ${quoi}`);
U.carteTransfo = () => {
  const nb = [3, 6, 12].includes(S.transfo) ? S.transfo : 3, t = U.transformation(nb), T0 = t.total;
  const etapes = [['Appels', T0.appels, `${T0.decroches} décroché${T0.decroches > 1 ? 's' : ''}`], ['Rendez-vous', T0.rdv, 'tenus ou prévus'], ['Affaires ouvertes', T0.affaires, 'créées sur la période'], ['Signées', T0.signees, `${C.eur(T0.marge)} de marge`]];
  const pas = [[t.taux.rdv, unPour(T0.rdv, T0.appels, 'RDV', 'appels')], [t.taux.affaires, unPour(T0.affaires, T0.rdv, 'affaire', 'RDV')], [t.taux.signees, unPour(T0.signees, T0.affaires, 'signature', 'affaires')]];
  const nomMois = d => d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return `<section class="card mb transfo" id="transfo"><div class="bandh"><h2>Taux de transformation</h2><div class="chips" role="group" aria-label="Période">${[3, 6, 12].map(n => `<button class="chip" data-transfo="${n}" aria-pressed="${n === nb}">${n} mois</button>`).join('')}</div></div>
    <ol class="entonnoir">${etapes.map(([l, n, s], i) => `<li class="et"><span class="kl">${l}</span><b class="kpi">${n.toLocaleString('fr-FR')}</b><small class="sub">${esc(s)}</small></li>${i < 3 ? `<li class="tx" aria-label="${esc(pas[i][1])}"><b>${pct(pas[i][0])}</b><small>${esc(pas[i][1])}</small></li>` : ''}`).join('')}</ol>
    <div class="scroll"><table class="tbl-transfo"><caption class="sr">Détail mois par mois</caption><thead><tr><th>Mois</th><th class="num">Appels</th><th class="num">Décrochés</th><th class="num">RDV</th><th class="num">Affaires</th><th class="num">Signées</th><th class="num">Marge signée</th></tr></thead>
      <tbody>${t.mois.map((d, i) => `<tr><td>${esc(nomMois(d))}${i === nb - 1 ? ' <small class="sub">(en cours)</small>' : ''}</td><td class="num">${t.v.appels[i]}</td><td class="num">${t.v.decroches[i]}</td><td class="num">${t.v.rdv[i]}</td><td class="num">${t.v.affaires[i]}</td><td class="num">${t.v.signees[i]}</td><td class="num">${C.eur(t.v.marge[i])}</td></tr>`).reverse().join('')}</tbody></table></div>
    <p class="foot-note">${C.icon('info')}Appels notés (phoning ou « Noter »), rendez-vous du mois hors annulés, affaires créées, affaires gagnées à leur date de signature. ${C.voitEquipe() ? "Les comptes que tu vois dans l'équipe." : 'Tes comptes.'}</p></section>`;
};

// ---------- Récap de la semaine ----------
const lundiDe = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
const semaineISO = d => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const j = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - j); const a = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - a) / JOUR + 1) / 7); };
// Le lundi matin et le week-end : la semaine écoulée par défaut.
U.semaineParDefaut = (d = new Date()) => (d.getDay() === 1 && d.getHours() < 12 ? -1 : 0);
U.recap = (decalage = 0) => {
  const l0 = lundiDe(new Date()); l0.setDate(l0.getDate() + 7 * decalage);
  const fin = new Date(l0); fin.setDate(fin.getDate() + 7);
  const apres = new Date(fin); apres.setDate(apres.getDate() + 7);
  const dans = (s, a = l0, b = fin) => { const d = O.lireDate(s); return !!d && d >= a && d < b; };
  const ids = mesIds(), du = l => ids.has(String(l.compte_id));
  const appels = St().lignes('interactions').filter(l => du(l) && l.type === 'appel' && dans(l.date_interaction));
  const rdv = St().lignes('rdv').filter(du), opps = St().lignes('opportunites').filter(du);
  const signees = opps.filter(o => o.etape === 'gagne' && dans(o.date_signature_prevue || o.updated_at));
  const nouvelles = opps.filter(o => dans(o.created_at));
  const ouvertes = opps.filter(o => !['gagne', 'perdu'].includes(o.etape));
  const maint = Date.now();
  const prochains = rdv.filter(r => r.statut === 'prevu' && dans(r.debut, decalage < 0 ? new Date() : fin, apres)).sort((a, b) => temps(a.debut) - temps(b.debut));
  const derniere = new Date(fin.getTime() - JOUR);
  const m = C.margeDe ? C.margeDe() : { objectif: 0, mois: [0] };
  return {
    decalage, debut: l0, fin: derniere, numero: semaineISO(l0), qui: C.me().nom, equipe: C.voitEquipe(),
    appels: appels.length, decroches: appels.filter(l => !NON_DECROCHES.includes(l.resultat)).length,
    rdvPris: rdv.filter(r => dans(r.created_at) && r.statut !== 'annule').length,
    rdvFaits: rdv.filter(r => dans(r.debut) && (r.statut === 'fait' || (r.statut === 'prevu' && temps(r.debut) < maint))).length,
    fiches: St().lignes('interactions').filter(l => du(l) && l.reponses && dans(l.date_interaction)).length,
    mails: St().lignes('interactions').filter(l => du(l) && l.type === 'email' && dans(l.date_interaction)).length,
    affaires: nouvelles.length, montantAffaires: nouvelles.reduce((s, o) => s + (Number(o.montant) || 0), 0),
    signees: signees.length, marge: signees.reduce((s, o) => s + (Number(o.marge) || 0), 0),
    pipeline: ouvertes.reduce((s, o) => s + (Number(o.montant) || 0), 0), nbOuvertes: ouvertes.length,
    retard: St().lignes('relances').filter(r => du(r) && !r.faite && O.joursEntre(r.echeance) < 0).length,
    margeMois: m.mois[m.mois.length - 1] || 0, objectif: m.objectif || 0,
    prochains: prochains.slice(0, 8).map(r => ({ d: O.lireDate(r.debut), compte: (C.compte(r.compte_id) || {}).nom || 'Compte', objet: r.objet || 'Rendez-vous' }))
  };
};
const periode = r => { const a = r.debut, b = r.fin, m = { day: 'numeric', month: 'long' };
  return a.getMonth() === b.getMonth() ? `du ${a.getDate()} au ${b.toLocaleDateString('fr-FR', m)}` : `du ${a.toLocaleDateString('fr-FR', m)} au ${b.toLocaleDateString('fr-FR', m)}`; };
U.recapObjet = r => `Récap semaine ${r.numero} (${periode(r).replace(/^du /, '')}) : ${r.qui}`;
U.recapTexte = r => {
  const l = [`Bonjour,`, '', `Voici mon récap de la semaine ${periode(r)}${r.equipe ? " (toute l'équipe)" : ''}.`, '', 'Activité',
    `- Appels : ${r.appels} (${r.decroches} décroché${r.decroches > 1 ? 's' : ''})`, `- Rendez-vous obtenus : ${r.rdvPris}`, `- Rendez-vous faits : ${r.rdvFaits}`,
    `- Fiches de prospection : ${r.fiches}`, `- Mails envoyés : ${r.mails}`, '', 'Affaires',
    `- Nouvelles affaires : ${r.affaires}${r.affaires ? ` (${C.eur(r.montantAffaires)})` : ''}`, `- Signées : ${r.signees}${r.signees ? `, ${C.eur(r.marge)} de marge` : ''}`,
    `- En cours : ${pl(r.nbOuvertes, 'affaire')}, ${C.eur(r.pipeline)}`,
    `- Marge du mois : ${C.eur(r.margeMois)}${r.objectif ? ` sur ${C.eur(r.objectif)} d'objectif (${Math.round(r.margeMois / r.objectif * 100)} %)` : ''}`];
  if (r.retard) l.push(`- Relances en retard : ${r.retard}`);
  l.push('', r.decalage < 0 ? 'Rendez-vous à venir' : 'Rendez-vous de la semaine prochaine');
  if (r.prochains.length) r.prochains.forEach(p => l.push(`- ${jourCourt(p.d)} ${heure(p.d)}, ${p.compte} : ${p.objet}`)); else l.push('- Aucun pour le moment');
  l.push('', 'Bonne fin de semaine,', r.qui);
  return l.join('\n');
};
const cleSemaine = r => `${r.debut.getFullYear()}-${r.numero}`;
U.recapEnvoye = (r = U.recap(U.semaineParDefaut())) => { const l = St() && St().pret ? St().local.lire('recap_envoye') : null; return l === cleSemaine(r); };
// Rappel dans « Ma journée » : le vendredi après-midi et le lundi matin, tant que le récap n'est pas parti.
U.rappelRecap = (d = new Date()) => ((d.getDay() === 5 && d.getHours() >= 14) || (d.getDay() === 1 && d.getHours() < 12)) && !U.recapEnvoye();
U.ouvrirRecap = (decalage = U.semaineParDefaut()) => {
  const r = U.recap(decalage), chef = U.preferences().chef_email || '';
  const ch = [['Appels', `${r.appels}`, `${r.decroches} décrochés`], ['RDV obtenus', r.rdvPris, ''], ['RDV faits', r.rdvFaits, ''], ['Fiches', r.fiches, ''], ['Mails', r.mails, ''],
    ['Nouvelles affaires', r.affaires, r.affaires ? C.eur(r.montantAffaires) : ''], ['Signées', r.signees, r.signees ? C.eur(r.marge) + ' de marge' : ''], ['Pipeline', C.eur(r.pipeline), pl(r.nbOuvertes, 'affaire')]];
  C.modal(`<h2>Récap de la semaine ${r.numero}</h2><p class="sub">${esc(periode(r))}${r.equipe ? ", toute l'équipe" : ''}</p>
    <div class="chips mt" role="group" aria-label="Semaine">${[[-1, 'Semaine dernière'], [0, 'Cette semaine']].map(([v, l]) => `<button class="chip" data-recap="${v}" aria-pressed="${v === decalage}">${l}</button>`).join('')}</div>
    <div class="recap-g">${ch.map(([l, v, s]) => `<div><span class="kl">${l}</span><b>${esc(String(v))}</b>${s ? `<small class="sub">${esc(s)}</small>` : ''}</div>`).join('')}</div>
    <form id="rc_form" class="grid g2" novalidate data-decalage="${decalage}">
      <label class="f wide">À<input type="email" id="rc_chef" value="${esc(chef)}" maxlength="200" placeholder="adresse de ton responsable" autocomplete="off" spellcheck="false"></label>
      <label class="f wide">Objet<input type="text" id="rc_objet" value="${esc(U.recapObjet(r))}" maxlength="200"></label>
      <label class="f wide">Message<textarea id="rc_texte" rows="12">${esc(U.recapTexte(r))}</textarea></label>
      <div class="alerte bad wide" id="rc_err" role="alert" hidden></div>
      <div class="acts wide"><button class="btn pri" type="submit">${C.icon('send')}Envoyer à mon responsable</button><button class="btn" type="button" id="rc_copier">${C.icon('copy')}Copier</button><button class="btn" type="button" data-close>Fermer</button></div>
    </form>`, true);
};
const envoyerRecap = async () => {
  const f = C.$('#rc_form'); if (!f) return;
  const a = (val('rc_chef') || '').trim(), r = U.recap(Number(f.dataset.decalage) || 0);
  C.$('#rc_err').hidden = true;
  if (!EMAIL.test(a)) { montrer('rc_err', erreur("Donne l'adresse de ton responsable : elle sera gardée pour les prochaines fois.", 'a'), { a: 'rc_chef' }); return; }
  try {
    if (a !== (U.preferences().chef_email || '')) await U.enregistrerPreferences({ chef_email: a });
    const corps = val('rc_texte'), lien = U.lienMailto(a, val('rc_objet'), corps);
    await window.Natif.ouvrirLien(lien.length > 1900 ? U.lienMailto(a, val('rc_objet'), '') : lien);
    if (lien.length > 1900) { await copier(corps); C.toast('Récap copié : colle-le dans le mail (Ctrl+V)'); } else C.toast('Récap ouvert dans ta messagerie');
    await St().local.ecrire('recap_envoye', cleSemaine(r));
    C.close();
  } catch (err) { montrer('rc_err', err); }
};

// ---------- Rappels (notifications Windows ; sur téléphone, tant que Co'Pro est ouverte) ----------
let minuteurRappels = null;
U.arreterRappels = () => { if (minuteurRappels) clearInterval(minuteurRappels); minuteurRappels = null; };
U.demarrerRappels = () => {
  U.arreterRappels();
  if (C.estDemo() || !window.Natif.notificationsPossibles || !window.Natif.notificationsPossibles()) return;
  minuteurRappels = setInterval(() => { U.verifierRappels().catch(e => console.warn('Rappels', e)); }, 60000);
  setTimeout(() => { U.verifierRappels().catch(e => console.warn('Rappels', e)); }, 8000);
};
// À envoyer maintenant : rendez-vous qui commence dans « avance » minutes, compte rendu (rendez-vous fini depuis
// moins de 2 h), une fois par jour à partir de 8 h 30 les relances du jour. deja : { jour, ids, resume }.
U.rappelsDus = (maint = new Date(), deja = {}) => {
  const avance = U.rappels().avance, t0 = maint.getTime(), ids = mesIds(), sortie = [];
  const vu = deja.jour === O.jourISO(maint) ? deja : { jour: O.jourISO(maint), ids: [], resume: false };
  St().lignes('rdv').filter(r => r.statut === 'prevu' && ids.has(String(r.compte_id)) && aMoi(r)).forEach(r => {
    const t = temps(r.debut), fin = t + (Number(r.duree_minutes) || 60) * 60000, c = C.compte(r.compte_id) || { nom: 'Compte' }, d = new Date(t);
    if (t > t0 && t - t0 <= avance * 60000 && !vu.ids.includes('rdv:' + r.id)) sortie.push({ id: 'rdv:' + r.id, titre: `Rendez-vous à ${heure(d)}`, texte: `${c.nom} : ${r.objet || 'Rendez-vous'}${r.lieu ? `\n${r.lieu}` : ''}` });
    if (fin < t0 && t0 - fin < 2 * 3600000 && !vu.ids.includes('cr:' + r.id)) sortie.push({ id: 'cr:' + r.id, titre: 'Compte rendu à faire', texte: `${c.nom} : ${r.objet || 'Rendez-vous'}. Note ce qui s'est dit tant que c'est frais.` });
  });
  if (!vu.resume && maint.getHours() * 60 + maint.getMinutes() >= 510) {
    const miens = new Set(C.mesPropres().map(c => c.id)), rel = D.relances.filter(r => miens.has(r.compte) && (r.quand.j || 0) <= 0), retard = rel.filter(r => (r.quand.j || 0) < 0).length;
    if (rel.length) sortie.push({ id: 'resume', titre: `${pl(rel.length, 'relance')} aujourd'hui`, texte: `${retard ? `dont ${retard} en retard. ` : ''}${rel.slice(0, 3).map(r => r.x).join(' ; ')}` });
    else sortie.push({ id: 'resume', muet: true });
  }
  return { sortie, vu };
};
U.verifierRappels = async () => {
  if (!S.logged || !St() || !St().pret || C.estDemo() || !U.rappels().actif) return 0;
  const { sortie, vu } = U.rappelsDus(new Date(), St().local.lire('rappels') || {});
  if (!sortie.length) return 0;
  let n = 0;
  for (const s of sortie) {
    if (s.id === 'resume') vu.resume = true; else vu.ids.push(s.id);
    if (!s.muet && await window.Natif.notifier(s.titre, s.texte)) n++;
  }
  vu.ids = vu.ids.slice(-200);
  await St().local.ecrire('rappels', vu);
  return n;
};

// ---------- Fenêtres : compte rendu, relance rapide ----------
U.ouvrirCR = id => {
  const r = St().ligne('rdv', id); if (!r || r.deleted_at) return;
  const c = C.compte(r.compte_id); if (!c) return;
  if (!T().peutModifier(c)) { C.toast("Ce compte n'est pas dans ton portefeuille."); return; }
  const d = O.lireDate(r.debut), auj = O.jourISO();
  const metiers = [['copieurs', 'Copieurs'], ['telephonie', 'Téléphonie'], ['internet', 'Internet'], ['informatique', 'Informatique'], ['mobile', 'Mobile'], ['autre', 'Autre']];
  C.modal(`<h2>Compte rendu du rendez-vous</h2><p class="sub">${esc(c.nom)} : ${esc(r.objet || 'Rendez-vous')}, ${esc(C.fjour(d))} à ${esc(heure(d))}</p>
  <form id="cr_form" class="grid g2" novalidate data-id="${esc(r.id)}">
    <fieldset class="wide issue"><legend>Comment ça s'est passé ?</legend>${[['fait', 'Il a eu lieu'], ['reporte', 'Reporté'], ['annule', 'Annulé ou absent']].map(([v, l], i) => `<label class="ch-radio"><input type="radio" name="cr_issue" value="${v}"${i ? '' : ' checked'}>${l}</label>`).join('')}</fieldset>
    <label class="f wide">Ce qui s'est dit<textarea id="cr_texte" rows="5" maxlength="4000" placeholder="Besoins, décideur, budget, concurrents en place, objections, ce qui a été promis…">${esc(r.compte_rendu || '')}</textarea></label>
    <div class="grid g2 wide" id="cr_nouveau" hidden><label class="f">Nouveau jour<input type="date" id="cr_n_date" min="${auj}" value="${T().jourOuvre(7)}"></label><label class="f">Heure<input type="time" id="cr_n_heure" step="300" value="${d ? O.hhmm(O.minutesDuJour(r.debut)) : '09:00'}"></label></div>
    <label class="check wide"><input type="checkbox" id="cr_rel" checked>Prochaine étape : une relance</label>
    <div class="grid g2 wide" id="cr_relz"><label class="f">Le<input type="date" id="cr_rel_date" min="${auj}" value="${T().jourOuvre(7)}"></label><label class="f">Pour<input type="text" id="cr_rel_motif" maxlength="500" autocomplete="off" placeholder="Envoyer la proposition, rappeler le DGS…"></label></div>
    ${C.pilotage && C.pilotage.creerAffaire ? `<label class="check wide"><input type="checkbox" id="cr_aff">Créer une affaire</label>
    <div class="grid g2 wide" id="cr_affz" hidden><label class="f wide">Titre<input type="text" id="cr_aff_titre" maxlength="200" autocomplete="off" placeholder="Renouvellement du copieur de la mairie"></label>
      <label class="f">Métier<select id="cr_aff_metier">${metiers.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label><label class="f">Montant estimé<span class="unit"><input type="number" id="cr_aff_montant" min="0" step="any"><i>€</i></span></label></div>` : ''}
    <div class="alerte bad wide" id="cr_err" role="alert" hidden></div>
    <div class="acts wide"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Plus tard</button></div>
  </form>`);
  const t = C.$('#cr_texte'); if (t) t.focus();
};
const CHAMPS_CR = { compte_rendu: 'cr_texte', nouveau_date: 'cr_n_date', nouveau_heure: 'cr_n_heure', motif: 'cr_rel_motif', echeance: 'cr_rel_date', affaire_titre: 'cr_aff_titre', affaire_montant: 'cr_aff_montant' };
const majCR = () => {
  const issue = (C.$('#cr_form input[name="cr_issue"]:checked') || {}).value || 'fait';
  const n = C.$('#cr_nouveau'); if (n) n.hidden = issue !== 'reporte';
  const z = C.$('#cr_relz'); if (z) z.hidden = !coche('cr_rel');
  const a = C.$('#cr_affz'); if (a) a.hidden = !coche('cr_aff');
};
let enCours = false;
const soumettreCR = async () => {
  const form = C.$('#cr_form'); if (!form || enCours) return;
  C.$('#cr_err').hidden = true;
  const issue = (form.querySelector('input[name="cr_issue"]:checked') || {}).value || 'fait';
  const f = { issue, compte_rendu: val('cr_texte'), nouveau: issue === 'reporte' ? { date: val('cr_n_date'), heure: val('cr_n_heure') } : null,
    relance: coche('cr_rel') ? { echeance: val('cr_rel_date'), motif: val('cr_rel_motif') } : null,
    affaire: coche('cr_aff') ? { titre: val('cr_aff_titre'), metier: val('cr_aff_metier'), montant: val('cr_aff_montant') } : null };
  enCours = true; occuper(form, true);
  try {
    const res = await U.cloturerRdv(form.dataset.id, f);
    C.close(); C.reconstruire(); C.rafraichir();
    dit(issue === 'fait' ? `Compte rendu enregistré${res.relance ? ', relance prévue' : ''}${res.affaire ? ', affaire créée' : ''}` : issue === 'reporte' ? 'Rendez-vous reporté' : 'Rendez-vous noté annulé');
    if (res.nouveau) U.proposerAgenda(res.nouveau, 'Nouveau rendez-vous : à ton agenda ?');
  } catch (err) { occuper(form, false); montrer('cr_err', err, CHAMPS_CR); }
  finally { enCours = false; }
};
U.prevoirRelance = compteId => {
  const c = C.compte(compteId); if (!c) return;
  if (!T().peutModifier(c)) { C.toast("Ce compte n'est pas dans ton portefeuille."); return; }
  const auj = O.jourISO(), lundi = (8 - new Date().getDay()) % 7 || 7;
  const choix = [['Demain', T().jourOuvre(1)], ['Semaine prochaine', T().jourOuvre(lundi)], ['Dans 15 jours', T().jourOuvre(14)], ['Dans un mois', T().jourOuvre(30)]];
  C.modal(`<h2>Prévoir une relance</h2><p class="sub">${esc(c.nom)}</p>
  <form id="rl_form" class="grid g2" novalidate data-cpt="${esc(c.id)}">
    <label class="f wide">Pour<input type="text" id="rl_motif" maxlength="500" autocomplete="off" placeholder="Rappeler pour le budget 2027, envoyer le devis…"></label>
    <div class="wide chips" role="group" aria-label="Choix rapides">${choix.map(([l, d], i) => `<button class="chip" type="button" data-rlj="${d}" aria-pressed="${i === 1}">${l}<small class="sub"> ${jourCourt(new Date(d + 'T12:00:00'))}</small></button>`).join('')}</div>
    <label class="f">Le<input type="date" id="rl_date" value="${choix[1][1]}" min="${auj}"></label>
    <div class="alerte bad wide" id="rl_err" role="alert" hidden></div>
    <div class="acts wide"><button class="btn pri" type="submit">${C.icon('cal')}Prévoir</button><button class="btn" type="button" data-close>Annuler</button></div>
  </form>`);
  const m = C.$('#rl_motif'); if (m) m.focus();
};
const soumettreRelance = async () => {
  const form = C.$('#rl_form'); if (!form || enCours) return;
  C.$('#rl_err').hidden = true; enCours = true; occuper(form, true);
  try { await T().prevoirRelance(form.dataset.cpt, { echeance: val('rl_date'), motif: val('rl_motif') }); C.close(); invalider(); dit('Relance prévue'); }
  catch (err) { occuper(form, false); montrer('rl_err', err, { motif: 'rl_motif', echeance: 'rl_date' }); }
  finally { enCours = false; }
};

// ---------- Cartes de « Ma journée » ----------
const quandCourt = d => { const j = O.joursEntre(O.jourISO(d)); return j === 0 ? `aujourd'hui ${heure(d)}` : j === -1 ? `hier ${heure(d)}` : jourCourt(d); };
U.carteCR = () => {
  const l = U.rdvSansCR(); if (!l.length) return '';
  const vus = l.slice(0, 4);
  return `<section class="card mb cr-card" aria-labelledby="cr-titre"><div class="bandh"><h2 id="cr-titre">${l.length === 1 ? 'Un compte rendu à faire' : `${l.length} comptes rendus à faire`}</h2><span class="sub">rendez-vous passés, encore « prévus »</span></div>
    ${vus.map(r => { const c = C.compte(r.compte); return `<div class="row"><span class="pill amb">${esc(quandCourt(r.d))}</span><div class="t"><b>${esc(r.objet)}</b><br><small><a href="#" data-compte="${esc(c.id)}">${esc(c.nom)}</a></small></div><button class="btn sm pri" data-cr="${esc(r.id)}">${C.icon('fiche')}Compte rendu</button></div>`; }).join('')}
    ${l.length > vus.length ? `<p class="sub">Et ${pl(l.length - vus.length, 'autre')} : ils s'afficheront ici une fois ceux-ci faits.</p>` : ''}</section>`;
};
const depuisTexte = j => (j == null ? 'jamais contacté' : j === 0 ? "contacté aujourd'hui" : `sans contact depuis ${pl(j, 'jour')}`);
U.carteSurveiller = () => {
  const { affaires, comptes } = U.aSurveiller(), n = affaires.length + comptes.length;
  const ligne = (c, titre, sous, montant) => `<div class="row"><div class="t"><a href="#" data-compte="${esc(c.id)}"><b>${esc(titre)}</b></a><br><small>${esc(sous)}</small></div>${montant || ''}<button class="btn sm" data-relancer="${esc(c.id)}" aria-label="Prévoir une relance : ${esc(c.nom)}">${C.icon('cal')}Relance</button></div>`;
  const vusA = affaires.slice(0, 4), vusC = comptes.slice(0, Math.max(2, 6 - vusA.length));
  return `<div class="bandh"><h2>À relancer</h2><span class="sub">${n ? `${n} sans prochaine étape` : 'tout est suivi'}</span></div>
    ${!n ? '<p class="empty">Rien ne dort : chaque affaire a sa prochaine étape, et tes comptes importants ont eu un contact ce mois-ci.</p>' : ''}
    ${vusA.map(x => ligne(x.c, x.o.titre, `${x.c.nom}, affaire sans relance ni RDV, ${depuisTexte(x.depuis)}`, `<b class="num nowrap">${C.eur(x.o.montant)}</b>`)).join('')}
    ${vusC.map(x => ligne(x.c, x.c.nom, `${x.raison}, ${depuisTexte(x.depuis)}`)).join('')}
    ${n > vusA.length + vusC.length ? `<p class="sub mt">Et ${pl(n - vusA.length - vusC.length, 'autre')} : filtre « Dernier contact » du portefeuille.</p>` : ''}`;
};
U.boutonRecap = () => `<button class="btn sm${U.rappelRecap() ? ' pri' : ''}" data-recap="${U.semaineParDefaut()}">${C.icon('send')}Récap${U.rappelRecap() ? ' à envoyer' : ''}</button>`;

// ---------- Bandeau de la page du compte : prochaine étape, dernier échange, actions ----------
U.resumeCompte = c => {
  const p = U.prochaineEtape(c.id), d = U.dernierContact(c.id), edit = T().peutModifier(c);
  const k = c.contacts.find(x => x._ligne && x._ligne.principal && x.tel && !(x._ligne && x._ligne.ne_pas_contacter)) || c.contacts.find(x => x.tel && !(x._ligne && x._ligne.ne_pas_contacter));
  const tel = !c.npc && (c.tel || (k && k.tel)), email = !c.npc && (c.email || c.contacts.some(x => x.email));
  const quandP = p ? (p.type === 'rdv' ? `RDV ${quandCourt(p.d)}` : p.retard ? 'en retard' : O.joursEntre(O.jourISO(p.d)) === 0 ? "aujourd'hui" : jourCourt(p.d)) : '';
  return `<div class="resume-c" role="region" aria-label="Où en est ce compte">
    <div class="rc-b"><span class="kl">Prochaine étape</span>${p ? `<b>${esc(p.x)}</b><span class="pill ${p.retard ? 'red' : p.type === 'rdv' ? 'ok' : ''}">${esc(quandP)}</span>` : `<b class="rc-manque">Aucune</b><small class="sub">prévois une relance ou un rendez-vous</small>`}</div>
    <div class="rc-b"><span class="kl">Dernier échange</span>${d ? `<b>${esc(O.joursEntre(O.jourISO(d.d)) === 0 ? "Aujourd'hui" : O.joursEntre(O.jourISO(d.d)) === -1 ? 'Hier' : C.fdate(d.d))}</b><small class="sub rc-x">${esc(String(d.x || '').slice(0, 140))}</small>` : '<b>Aucun</b><small class="sub">pas encore de contact noté</small>'}</div>
    <div class="rc-acts">${tel ? `<a class="btn sm" href="tel:${esc(String(tel).replace(/[^\d+]/g, ''))}">${C.icon('tel')}Appeler</a>` : ''}${edit ? `<button class="btn sm" data-act="noter">${C.icon('ajout')}Noter</button><button class="btn sm" data-act="rdv">${C.icon('cal')}RDV</button><button class="btn sm${p ? '' : ' pri'}" data-relancer="${esc(c.id)}">${C.icon('refresh')}Relance</button>${email ? `<button class="btn sm" data-mail="${esc(c.id)}">${C.icon('mail')}Mail</button>` : ''}` : ''}</div>
  </div>`;
};

// ---------- Doublons et fusion ----------
const cleNom = s => T().normNom(String(s || '').replace(/^\s*(mairie|commune|ville)\s+(de la |de l'|de l’|du |des |de |d'|d’)?/i, ''));
const chiffres = s => String(s || '').replace(/\D/g, '').slice(-9);
U.doublonsPossibles = () => {
  const l = C.mesComptes().filter(c => T().peutModifier(c)), paires = [], vus = new Set();
  const ajouter = (a, b, pourquoi) => { const k = [a.id, b.id].sort().join('|'); if (vus.has(k)) return; vus.add(k); paires.push({ a, b, pourquoi }); };
  const grouper = (cle, pourquoi) => { const m = new Map(); l.forEach(c => { const k = cle(c); if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(c); });
    m.forEach(g => { for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) ajouter(g[i], g[j], pourquoi); }); };
  grouper(c => (c._ligne && c._ligne.siret) || null, 'même SIRET');
  grouper(c => { const n = cleNom(c.nom); return n ? `${n}|${c.cp || ''}` : null; }, 'même nom');
  grouper(c => { const n = cleNom(c.nom); return n && !c.cp ? n : null; }, 'même nom');
  grouper(c => (chiffres(c.tel).length === 9 ? chiffres(c.tel) : null), 'même téléphone');
  // Même nom, l'un des deux sans code postal.
  const parNom = new Map(); l.forEach(c => { const n = cleNom(c.nom); if (n) { if (!parNom.has(n)) parNom.set(n, []); parNom.get(n).push(c); } });
  parNom.forEach(g => g.forEach(a => g.forEach(b => { if (a.id < b.id && (!a.cp || !b.cp)) ajouter(a, b, 'même nom'); })));
  return paires;
};
const LIEES = ['contacts', 'contrats', 'interactions', 'rdv', 'relances', 'opportunites', 'simulations', 'documents', 'analyses_ia'];
const COMPLETER = ['telephone', 'email', 'site_web', 'siret', 'horaires', 'horaires_ouverture', 'population', 'effectif', 'code_insee'];
const ADRESSE = ['adresse', 'code_postal', 'ville', 'lat', 'lon'];
U.apercuFusion = (garderId, retirerId) => {
  const n = {}; LIEES.forEach(t => { n[t] = St().par(t, 'compte_id', retirerId).filter(l => !l.deleted_at).length; }); return n;
};
// Le compte retiré passe ses contacts, contrats, échanges, rendez-vous, relances, affaires, simulations, documents et
// analyses au compte gardé, qui récupère les informations qui lui manquent ; puis il est supprimé (suppression douce).
U.fusionner = async (garderId, retirerId) => {
  const g = St().ligne('comptes', garderId), r = St().ligne('comptes', retirerId);
  if (!g || g.deleted_at || !r || r.deleted_at) throw erreur('Compte introuvable.');
  if (String(g.id) === String(r.id)) throw erreur('Choisis deux comptes différents.');
  if (!T().peutModifier(C.compte(g.id)) || !T().peutModifier(C.compte(r.id))) throw erreur('Les deux comptes doivent être dans ton portefeuille.');
  const complement = {};
  COMPLETER.forEach(k => { if (vide(g[k]) && !vide(r[k])) complement[k] = r[k]; });
  if (ADRESSE.every(k => vide(g[k])) && !ADRESSE.every(k => vide(r[k]))) ADRESSE.forEach(k => { if (!vide(r[k])) complement[k] = r[k]; });
  if (r.ne_pas_contacter && !g.ne_pas_contacter) Object.assign(complement, { ne_pas_contacter: true, ne_pas_contacter_motif: r.ne_pas_contacter_motif || null });
  if (r.statut === 'client' && g.statut !== 'client') complement.statut = 'client';
  const principalGarde = St().par('contacts', 'compte_id', g.id).some(k => !k.deleted_at && k.principal);
  const n = {};
  for (const t of LIEES) {
    const l = St().par(t, 'compte_id', r.id).filter(x => !x.deleted_at); n[t] = l.length;
    for (const x of l) await St().enregistrer(t, { id: String(x.id), compte_id: String(g.id), ...(t === 'contacts' && x.principal && principalGarde ? { principal: false } : {}) });
  }
  // Tournées : l'arrêt pointe vers le compte gardé (sans doublon dans la même tournée).
  for (const tr of St().lignes('tournees').filter(x => String(x.owner) === moi() && Array.isArray(x.arrets) && x.arrets.some(a => String(a.compte_id) === String(r.id)))) {
    const arrets = []; tr.arrets.forEach(a => { const id = String(a.compte_id) === String(r.id) ? String(g.id) : String(a.compte_id); if (!arrets.some(b => String(b.compte_id) === id)) arrets.push({ ...a, compte_id: id }); });
    await St().enregistrer('tournees', { id: String(tr.id), arrets });
  }
  // Le SIRET est unique parmi les comptes actifs : le compte retiré est supprimé avant que le gardé le reprenne.
  await St().enregistrer('comptes', { id: String(r.id), deleted_at: O.maintenantISO(), ...(complement.siret ? { siret: null } : {}) });
  if (Object.keys(complement).length) await St().enregistrer('comptes', { id: String(g.id), ...complement });
  invalider();
  return { deplaces: n, complete: Object.keys(complement) };
};
const resumeCompteCourt = c => [c.type, c.ville, c.tel, c.contacts.length ? pl(c.contacts.length, 'contact') : '', c.histo.length ? pl(c.histo.length, 'échange') : ''].filter(Boolean).join(', ');
U.ouvrirFusion = (aId, bId) => {
  const a = C.compte(aId); if (!a) return;
  const autres = C.mesComptes().filter(c => c.id !== a.id && T().peutModifier(c)).sort((x, y) => x.nom.localeCompare(y.nom, 'fr'));
  const sugg = U.doublonsPossibles().filter(p => p.a.id === a.id || p.b.id === a.id).map(p => (p.a.id === a.id ? p.b : p.a));
  const b = bId ? C.compte(bId) : sugg[0] || null;
  const choix = c => `<label class="fu-c"><input type="radio" name="fu_garder" value="${esc(c.id)}"${c === a ? ' checked' : ''}><span><b>${esc(c.nom)}</b><small class="sub">${esc(resumeCompteCourt(c))}</small></span></label>`;
  C.modal(`<h2>Fusionner deux comptes</h2><p class="sub">Pour un compte en double : tout est regroupé sur celui que tu gardes.</p>
  <form id="fu_form" class="grid g2" novalidate data-a="${esc(a.id)}">
    <label class="f wide">Doublon de « ${esc(a.nom)} »<select id="fu_b">${!b ? '<option value="">Choisis le compte en double</option>' : ''}${sugg.length ? `<optgroup label="Doublons probables">${sugg.map(c => `<option value="${esc(c.id)}"${b && c.id === b.id ? ' selected' : ''}>${esc(c.nom)}${c.ville ? ', ' + esc(c.ville) : ''}</option>`).join('')}</optgroup>` : ''}
      <optgroup label="Tous mes comptes">${autres.filter(c => !sugg.includes(c)).map(c => `<option value="${esc(c.id)}"${b && c.id === b.id ? ' selected' : ''}>${esc(c.nom)}${c.ville ? ', ' + esc(c.ville) : ''}</option>`).join('')}</optgroup></select></label>
    <fieldset class="wide fu-g" id="fu_g"><legend>Compte à garder</legend>${choix(a)}${b ? choix(b) : ''}</fieldset>
    <p class="wide sub" id="fu_apercu">${b ? apercuTexte(a, b) : ''}</p>
    <div class="alerte bad wide" id="fu_err" role="alert" hidden></div>
    <div class="acts wide"><button class="btn pri" type="submit"${b ? '' : ' disabled'}>${C.icon('merge')}Fusionner</button><button class="btn" type="button" data-close>Annuler</button></div>
  </form>`);
};
const apercuTexte = (garde, retire) => {
  const n = U.apercuFusion(garde.id, retire.id), noms = { contacts: 'contact', contrats: 'contrat', interactions: 'échange', rdv: 'rendez-vous', relances: 'relance', opportunites: 'affaire', simulations: 'simulation', documents: 'document', analyses_ia: 'analyse' };
  const l = Object.entries(n).filter(([, v]) => v).map(([k, v]) => k === 'rdv' ? `${v} rendez-vous` : pl(v, noms[k]));
  return `« ${esc(retire.nom)} » sera supprimé${l.length ? ` ; ${esc(l.join(', '))} ${l.length > 1 || Object.values(n).reduce((s, x) => s + x, 0) > 1 ? 'passent' : 'passe'} sur « ${esc(garde.nom)} »` : ''}. Les informations manquantes (téléphone, e-mail, adresse, SIRET…) sont reprises.`;
};
const majFusion = () => {
  const f = C.$('#fu_form'); if (!f) return;
  const a = C.compte(f.dataset.a), b = C.compte(val('fu_b')), g = (f.querySelector('input[name="fu_garder"]:checked') || {}).value;
  const fs = C.$('#fu_g'), ok = f.querySelector('[type=submit]');
  if (!b) { if (ok) ok.disabled = true; return; }
  if (!fs.querySelector(`input[value="${CSS.escape(b.id)}"]`)) {
    const garde = g && g !== a.id && g !== b.id ? a.id : g || a.id;
    fs.innerHTML = `<legend>Compte à garder</legend>${[a, b].map(c => `<label class="fu-c"><input type="radio" name="fu_garder" value="${esc(c.id)}"${c.id === garde ? ' checked' : ''}><span><b>${esc(c.nom)}</b><small class="sub">${esc(resumeCompteCourt(c))}</small></span></label>`).join('')}`;
  }
  const garde = (f.querySelector('input[name="fu_garder"]:checked') || {}).value === b.id ? b : a, retire = garde === a ? b : a;
  C.$('#fu_apercu').innerHTML = apercuTexte(garde, retire); if (ok) ok.disabled = false;
};
const soumettreFusion = async () => {
  const f = C.$('#fu_form'); if (!f || enCours) return;
  const a = f.dataset.a, b = val('fu_b'), g = (f.querySelector('input[name="fu_garder"]:checked') || {}).value || a;
  if (!b) return;
  const garde = g === b ? b : a, retire = garde === a ? b : a;
  enCours = true; occuper(f, true);
  try {
    const nom = (C.compte(garde) || {}).nom;
    await U.fusionner(garde, retire);
    C.close(); C.reconstruire(); S.compte = garde;
    const deja = location.hash === '#compte'; C.go('compte'); if (deja) C.render();
    dit(`Comptes fusionnés : tout est sur « ${nom} »`);
  } catch (err) { occuper(f, false); montrer('fu_err', err); }
  finally { enCours = false; }
};

// ---------- Export Excel ----------
const STATUTS_RDV = { prevu: 'Prévu', fait: 'Fait', annule: 'Annulé', reporte: 'Reporté' };
const PERIODES = { mois: 'Mois', trimestre: 'Trimestre', semestre: 'Semestre', annee: 'An' };
const lib = (t, k) => ((window.Vue.LIBELLES[t] || {})[k]) || k || '';
const dateFr = s => { const d = O.lireDate(s); return d ? C.fdate(d) : ''; };
U.feuillesExport = (ids = null) => {
  const comptes = C.mesComptes().filter(c => !ids || ids.includes(c.id)), set = new Set(comptes.map(c => c.id)), nom = id => (C.compte(id) || {}).nom || '';
  const de = t => St().lignes(t).filter(l => set.has(String(l.compte_id)));
  const n = v => (v == null || v === '' ? '' : Number(v));
  return [
    ['Comptes', [['Nom', 'Type', 'Statut', 'Adresse', 'Code postal', 'Ville', 'Téléphone', 'E-mail', 'Site web', 'SIRET', 'Habitants', 'Effectif', 'Dernier contact', 'Prochaine étape', 'Ne pas démarcher', ...(C.voitEquipe() ? ['Suivi par'] : [])],
      ...comptes.map(c => { const l = c._ligne || {}, d = U.dernierContact(c.id), p = U.prochaineEtape(c.id);
        return [c.nom, c.type, c.statut, l.adresse || '', l.code_postal || '', l.ville || '', l.telephone || '', l.email || '', l.site_web || '', l.siret || '', n(l.population), l.effectif || '',
          d ? C.fdate(d.d) : '', p ? `${C.fdate(p.d)} : ${p.x}` : '', c.npc ? 'oui' : '', ...(C.voitEquipe() ? [C.nomUser(c.owner)] : [])]; })]],
    ['Contacts', [['Compte', 'Civilité', 'Prénom', 'Nom', 'Fonction', 'Téléphone', 'Mobile', 'E-mail', 'Principal', 'Ne pas démarcher'],
      ...de('contacts').map(k => [nom(k.compte_id), k.civilite || '', k.prenom || '', k.nom || '', k.fonction || '', k.telephone || '', k.mobile || '', k.email || '', k.principal ? 'oui' : '', k.ne_pas_contacter ? 'oui' : ''])]],
    ['Contrats', [['Compte', 'Métier', 'Prestataire', 'Détail', 'Début', 'Fin', 'Durée (mois)', 'Loyer', 'Périodicité'],
      ...de('contrats').map(k => [nom(k.compte_id), lib('METIERS', k.metier), k.est_notre_contrat ? 'Nous' : k.prestataire || '', k.detail || '', dateFr(k.debut), dateFr(k.fin), n(k.duree_mois), n(k.loyer), PERIODES[k.periodicite] || ''])]],
    ['Échanges', [['Compte', 'Date', 'Type', 'Texte'], ...de('interactions').sort((a, b) => temps(b.date_interaction) - temps(a.date_interaction))
      .map(i => [nom(i.compte_id), dateFr(i.date_interaction), lib('INTERACTIONS', i.type), i.texte || (i.reponses ? 'Fiche de prospection remplie' : '')])]],
    ['Rendez-vous', [['Compte', 'Date', 'Heure', 'Durée (min)', 'Objet', 'Lieu', 'Statut', 'Compte rendu'], ...de('rdv').sort((a, b) => temps(b.debut) - temps(a.debut))
      .map(r => { const d = O.lireDate(r.debut); return [nom(r.compte_id), d ? C.fdate(d) : '', d ? heure(d) : '', n(r.duree_minutes), r.objet || '', r.lieu || '', STATUTS_RDV[r.statut] || r.statut, r.compte_rendu || '']; })]],
    ['Relances', [['Compte', 'Échéance', 'Motif', 'Faite le'], ...de('relances').sort((a, b) => String(a.echeance).localeCompare(String(b.echeance)))
      .map(r => [nom(r.compte_id), dateFr(r.echeance), r.motif || '', r.faite ? dateFr(r.faite_le) || 'oui' : ''])]],
    ['Affaires', [['Compte', 'Titre', 'Métier', 'Étape', 'Montant', 'Marge', 'Signature prévue', 'Motif de perte'],
      ...de('opportunites').map(o => [nom(o.compte_id), o.titre, lib('METIERS', o.metier), o.etape === 'perdu' ? 'Perdue' : lib('ETAPES', o.etape), n(o.montant), n(o.marge), dateFr(o.date_signature_prevue), o.motif_perte || ''])]]
  ];
};
U.exporterExcel = async (ids = null) => {
  if (!window.Xlsx || !window.Xlsx.ecrire) throw erreur("L'export Excel n'est pas disponible ici.");
  const octets = window.Xlsx.ecrire(U.feuillesExport(ids));
  const chemin = await window.Natif.enregistrerFichier(`copro-${ids ? 'selection' : 'donnees'}-${O.jourISO()}.xlsx`, octets, [{ nom: 'Classeur Excel', extensions: ['xlsx'] }]);
  if (chemin) C.toast(ids ? `${pl(ids.length, 'compte')} exporté${ids.length > 1 ? 's' : ''} dans Excel` : 'Données exportées dans Excel');
  return chemin;
};

// ---------- Réglages ----------
U.ouvrirReglages = () => {
  const p = U.preferences(), r = U.rappels(), N = window.Natif, possible = N.notificationsPossibles && N.notificationsPossibles();
  C.modal(`<h2>Mes réglages</h2><p class="sub">Gardés avec ton compte : tu les retrouves sur tous tes postes et sur le téléphone.</p>
  <form id="rg_form" class="grid g2" novalidate>
    <h3 class="wide">Rappels</h3>
    ${possible ? `<label class="check wide"><input type="checkbox" id="rg_rappels"${r.actif ? ' checked' : ''}>Me prévenir avant mes rendez-vous, pour les comptes rendus et pour mes relances du jour</label>
    <label class="f">Avant un rendez-vous<select id="rg_avance">${AVANCES.map(m => `<option value="${m}"${m === r.avance ? ' selected' : ''}>${m < 60 ? m + ' minutes' : '1 heure'}</option>`).join('')}</select></label>
    <div class="f rg-test"><button class="btn" type="button" id="rg_tester">Tester</button></div>
    <p class="foot-note wide">${C.icon('info')}${N.estTauri ? "Notification Windows, même quand Co'Pro est en arrière-plan (elle doit rester ouverte)." : "Sur le téléphone, les rappels arrivent tant que Co'Pro est ouverte."}</p>`
    : `<p class="sub wide">Les rappels ne sont pas disponibles sur cet appareil.</p>`}
    <h3 class="wide">Récap de la semaine</h3>
    <label class="f wide">E-mail de ton responsable<input type="email" id="rg_chef" value="${esc(p.chef_email || '')}" maxlength="200" autocomplete="off" spellcheck="false"></label>
    <h3 class="wide">Mails</h3>
    <label class="f wide">Signature<textarea id="rg_signature" rows="3" maxlength="500" placeholder="{mon_nom}&#10;Conseiller entreprises et collectivités&#10;06 00 00 00 00">${esc(p.signature || '')}</textarea></label>
    <div class="wide rg-modeles" id="rg_modeles">${listeModeles()}</div>
    <div class="alerte bad wide" id="rg_err" role="alert" hidden></div>
    <div class="acts wide"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-close>Fermer</button></div>
  </form>`, true);
};
const listeModeles = () => `<div class="bandh"><h3>Modèles de mails</h3><span class="bandh-acts"><button class="btn sm" type="button" data-modele="">${C.icon('ajout')}Nouveau</button>${Array.isArray(U.preferences().modeles_mail) ? `<button class="btn sm ghost" type="button" id="rg_modeles_raz">Modèles d'origine</button>` : ''}</span></div>
  ${U.modeles().map(m => `<div class="row"><div class="t"><b>${esc(m.nom)}</b><br><small>${esc(m.objet)}</small></div><button class="btn sm" type="button" data-modele="${esc(m.id || m.nom)}">Modifier</button></div>`).join('')}`;
const modeleForm = id => {
  const l = U.modeles(), m = id ? l.find(x => (x.id || x.nom) === id) : null;
  const z = C.$('#rg_modeles'); if (!z) return;
  z.innerHTML = `<div class="rg-mod" id="md_zone" data-id="${esc(m ? m.id || m.nom : '')}"><h3>${m ? 'Modifier le modèle' : 'Nouveau modèle'}</h3>
    <label class="f">Nom<input type="text" id="md_nom" value="${esc(m ? m.nom : '')}" maxlength="80"></label>
    <label class="f">Objet du mail<input type="text" id="md_objet" value="${esc(m ? m.objet : '')}" maxlength="200"></label>
    <label class="f">Message<textarea id="md_corps" rows="9" maxlength="3000">${esc(m ? m.corps : '{formule},\n\n\n\nBien cordialement,\n{signature}')}</textarea></label>
    <p class="sub">Remplacés à l'envoi : ${U.VARIABLES.map(([k, d]) => `<code>${esc(k)}</code> ${esc(d)}`).join(', ')}.</p>
    <div class="alerte bad" id="md_err" role="alert" hidden></div>
    <div class="acts"><button class="btn pri" type="button" id="md_ok">Enregistrer le modèle</button><button class="btn" type="button" id="md_annuler">Retour</button>${m ? '<button class="btn ghost" type="button" id="md_suppr">' + C.icon('trash') + 'Supprimer</button>' : ''}</div></div>`;
  const n = C.$('#md_nom'); if (n) n.focus();
};
const ecrireModeles = async (l, message) => {
  try { await U.enregistrerPreferences({ modeles_mail: l }); const z = C.$('#rg_modeles'); if (z) z.innerHTML = listeModeles(); dit(message); }
  catch (err) { montrer(C.$('#md_err') ? 'md_err' : 'rg_err', err, { modele_nom: 'md_nom', modele_corps: 'md_corps' }); }
};
const soumettreReglages = async () => {
  const f = C.$('#rg_form'); if (!f || enCours) return;
  C.$('#rg_err').hidden = true; enCours = true; occuper(f, true);
  try {
    const ch = { chef_email: val('rg_chef'), signature: val('rg_signature') };
    if (C.$('#rg_rappels')) ch.rappels = { actif: coche('rg_rappels'), avance: Number(val('rg_avance')) };
    await U.enregistrerPreferences(ch);
    C.close(); dit('Réglages enregistrés');
    if (ch.rappels && ch.rappels.actif) U.demarrerRappels(); else if (ch.rappels) U.arreterRappels();
  } catch (err) { occuper(f, false); montrer('rg_err', err, { chef_email: 'rg_chef' }); }
  finally { enCours = false; }
};

// ---------- Recherche rapide (Ctrl+K) : comptes, contacts et actions ----------
const COMMANDES = () => [
  ['Ma journée', '#accueil', 'accueil'], ['Portefeuille', '#portefeuille', 'portefeuille'], ['Phoning', '#phoning', 'phoning'], ['Tournée', '#tournee', 'tournee'],
  ['Fiche de prospection', '#fiche', 'fiche'], ['Pipeline', '#pipeline', 'pipeline'], ['Tableau de bord', '#tableau', 'tableau'], ['Échéances', '#contrats', 'contrats'],
  ['Marchés publics', '#radar', 'radar'], ['Simulateur', '#simulateur', 'simulateur'], ['Assistant', '#assistant', 'assistant'], ['Import Excel', '#import', 'import'],
  ['Récap de la semaine', 'recap', 'send'], ['Exporter mes données (Excel)', 'export', 'upload'], ['Mes réglages', 'reglages', 'admin'], ['Nouveau compte', 'nouveau', 'ajout']
];
const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
U.chercher = q => {
  const m = sansAccent(q).trim(); if (!m) return { comptes: [], commandes: COMMANDES() };
  const mots = m.split(/\s+/);
  const score = c => { const k = sansAccent([c.nom, c.ville, c.cp, c.tel, ...c.contacts.map(x => `${x.nom} ${x.fonction} ${x.email}`)].join(' ')); if (!mots.every(w => k.includes(w))) return -1;
    return (sansAccent(c.nom).startsWith(m) ? 3 : 0) + (sansAccent(c.nom).includes(m) ? 2 : 0) + (sansAccent(c.ville).startsWith(m) ? 1 : 0); };
  const comptes = C.mesComptes().map(c => [c, score(c)]).filter(x => x[1] >= 0).sort((a, b) => b[1] - a[1] || a[0].nom.localeCompare(b[0].nom, 'fr')).slice(0, 8).map(x => x[0]);
  const commandes = COMMANDES().filter(([l]) => mots.every(w => sansAccent(l).includes(w)));
  return { comptes, commandes };
};
let palette = { sel: 0 };
const itemsPalette = () => [...document.querySelectorAll('#pal_l [data-pal]')];
const rendrePalette = () => {
  const z = C.$('#pal_l'); if (!z) return;
  const { comptes, commandes } = U.chercher(val('pal_q') || '');
  const actions = c => { const edit = T().peutModifier(c), tel = !c.npc && (c.tel || (c.contacts.find(x => x.tel) || {}).tel);
    return `${tel ? `<a class="btn sm ico" href="tel:${esc(String(tel).replace(/[^\d+]/g, ''))}" aria-label="Appeler ${esc(c.nom)}" title="Appeler">${C.icon('tel')}</a>` : ''}${edit ? `<button class="btn sm ico" data-pal-act="noter" data-id="${esc(c.id)}" aria-label="Noter un échange : ${esc(c.nom)}" title="Noter un échange">${C.icon('ajout')}</button><button class="btn sm ico" data-pal-act="rdv" data-id="${esc(c.id)}" aria-label="Rendez-vous : ${esc(c.nom)}" title="Rendez-vous">${C.icon('cal')}</button><button class="btn sm ico" data-pal-act="relance" data-id="${esc(c.id)}" aria-label="Relance : ${esc(c.nom)}" title="Relance">${C.icon('refresh')}</button>${!c.npc && (c.email || c.contacts.some(x => x.email)) ? `<button class="btn sm ico" data-pal-act="mail" data-id="${esc(c.id)}" aria-label="Mail : ${esc(c.nom)}" title="Mail">${C.icon('mail')}</button>` : ''}` : ''}`; };
  z.innerHTML = `${comptes.length ? `<div class="pal-g">Comptes</div>${comptes.map((c, i) => `<div class="pal-i" role="option" id="pal_${i}" data-pal="compte" data-id="${esc(c.id)}"><div class="t"><b>${esc(c.nom)}</b><small class="sub">${esc([c.ville, (U.prochaineEtape(c.id) || {}).x].filter(Boolean).join(' · '))}</small></div><div class="pal-a">${actions(c)}</div></div>`).join('')}` : ''}
    ${commandes.length ? `<div class="pal-g">Aller à, faire</div>${commandes.map(([l, cible, ic], i) => `<div class="pal-i" role="option" id="pal_c${i}" data-pal="cmd" data-cible="${esc(cible)}">${C.icon(ic)}<div class="t"><b>${esc(l)}</b></div></div>`).join('')}` : ''}
    ${!comptes.length && !commandes.length ? `<p class="empty">Rien pour « ${esc(val('pal_q'))} ».</p>` : ''}`;
  palette.sel = 0; surligner();
};
const surligner = () => { const l = itemsPalette(); l.forEach((x, i) => x.classList.toggle('on', i === palette.sel)); const q = C.$('#pal_q'), on = l[palette.sel];
  if (q) { if (on) q.setAttribute('aria-activedescendant', on.id); else q.removeAttribute('aria-activedescendant'); } if (on) on.scrollIntoView({ block: 'nearest' }); };
U.ouvrirPalette = () => {
  if (!S.logged) return;
  palette = { sel: 0 };
  C.modal(`<div class="pal"><label class="pal-q">${C.icon('search')}<input type="search" id="pal_q" placeholder="Compte, contact, ville, ou une action…" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="pal_l" aria-label="Rechercher un compte ou une action"></label>
    <div class="pal-l" id="pal_l" role="listbox" aria-label="Résultats"></div><p class="pal-aide sub">↑ ↓ pour choisir, Entrée pour ouvrir, Échap pour fermer</p></div>`, true);
  C.$('#sheet').classList.add('palette');
  rendrePalette(); const q = C.$('#pal_q'); if (q) q.focus();
};
const executer = el => {
  if (!el) return;
  if (el.dataset.pal === 'compte') { C.close(); S.compte = el.dataset.id; const deja = location.hash === '#compte'; C.go('compte'); if (deja) C.render(); return; }
  const cible = el.dataset.cible; C.close();
  if (cible.startsWith('#')) { location.hash = cible; return; }
  if (cible === 'recap') U.ouvrirRecap();
  if (cible === 'export') U.exporterExcel().catch(echec);
  if (cible === 'reglages') U.ouvrirReglages();
  if (cible === 'nouveau') { C.go('portefeuille'); setTimeout(() => { const b = C.$('#nouveau'); if (b) b.click(); }, 50); }
};
const actionCompte = (act, id) => {
  const c = C.compte(id); if (!c) return;
  S.compte = c.id;
  if (act === 'noter' && C.fenetres) C.fenetres.echange(c);
  if (act === 'rdv' && C.fenetres) C.fenetres.rdv(c);
  if (act === 'relance') U.prevoirRelance(c.id);
  if (act === 'mail') U.ecrireMail({ compteId: c.id });
};

// ---------- Événements ----------
document.addEventListener('click', e => {
  const t = e.target.closest('button,a,[data-pal]'); if (!t) return;
  const d = t.dataset;
  if (d.cr) { e.preventDefault(); U.ouvrirCR(d.cr); }
  if (d.relancer) { e.preventDefault(); U.prevoirRelance(d.relancer); }
  if (d.mail) { e.preventDefault(); U.ecrireMail({ compteId: d.mail }); }
  if (d.ecrire) { e.preventDefault(); const r = St().ligne('relances', d.ecrire), m = U.mailDeRelance(r); if (r && m) U.ecrireMail({ compteId: String(r.compte_id), email: m.email, qui: m.qui, objet: m.objet, relanceId: String(r.id) }); }
  if (d.recap !== undefined && t.id !== 'rc_form') { e.preventDefault(); U.ouvrirRecap(Number(d.recap) || 0); }
  if (d.transfo) { S.transfo = Number(d.transfo); const z = C.$('#transfo'); if (z) z.outerHTML = U.carteTransfo(); const b = C.$(`#transfo [data-transfo="${S.transfo}"]`); if (b) b.focus(); }
  if (d.agendaIcs) { e.preventDefault(); C.close(); U.enregistrerIcs(d.agendaIcs).catch(echec); }
  if (d.agenda) { e.preventDefault(); U.proposerAgenda(d.agenda, 'Ajouter à ton agenda'); }
  if (d.fusion !== undefined) { e.preventDefault(); const [a, b] = String(d.fusion).split('|'); U.ouvrirFusion(a, b); }
  if (d.rlj) { const i = C.$('#rl_date'); if (i) i.value = d.rlj; document.querySelectorAll('#rl_form [data-rlj]').forEach(x => x.setAttribute('aria-pressed', x === t)); }
  if (d.palAct) { e.preventDefault(); e.stopPropagation(); C.close(); actionCompte(d.palAct, d.id); return; }
  if (d.pal && !e.target.closest('.pal-a')) { e.preventDefault(); executer(t); }
  if (d.modele !== undefined) modeleForm(d.modele);
  if (t.id === 'ml_envoye') {
    const m = lireMail(); if (!m) return; t.disabled = true;
    U.mailEnvoye(m).then(() => { C.close(); C.reconstruire(); C.rafraichir(); dit(m.relanceId ? 'Mail noté envoyé, tâche faite' : 'Mail noté envoyé'); }).catch(err => { t.disabled = false; montrer('ml_err', err); });
  }
  if (t.id === 'ml_copier') { const m = lireMail(); if (m) copier(`${m.objet}\n\n${m.corps}`).then(ok => C.toast(ok ? 'Texte copié' : 'Copie impossible')); }
  if (t.id === 'rc_copier') copier(`${val('rc_objet')}\n\n${val('rc_texte')}`).then(ok => C.toast(ok ? 'Récap copié' : 'Copie impossible'));
  if (t.id === 'reglages') { S.menu = false; C.topbar(); U.ouvrirReglages(); }
  if (t.id === 'rg_tester') window.Natif.notifier("Co'Pro", 'Les rappels fonctionnent : tu seras prévenu avant tes rendez-vous.').then(ok => C.toast(ok ? 'Notification envoyée' : 'Notifications refusées : autorise-les dans les réglages du système'));
  if (t.id === 'rg_modeles_raz') ecrireModeles(null, "Modèles d'origine rétablis");
  if (t.id === 'md_annuler') { const z = C.$('#rg_modeles'); if (z) z.innerHTML = listeModeles(); }
  if (t.id === 'md_ok' || t.id === 'md_suppr') {
    const z = C.$('#md_zone'), id = z.dataset.id, l = U.modeles().map(m => ({ ...m, id: m.id || m.nom }));
    if (t.id === 'md_suppr') { const reste = l.filter(m => m.id !== id); if (!reste.length) { montrer('md_err', erreur('Garde au moins un modèle.')); return; } ecrireModeles(reste, 'Modèle supprimé'); return; }
    const m = { id: id || O.uuid(), nom: val('md_nom'), objet: val('md_objet'), corps: val('md_corps') };
    ecrireModeles(id ? l.map(x => (x.id === id ? m : x)) : [...l, m], id ? 'Modèle modifié' : 'Modèle ajouté');
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.name === 'cr_issue' || t.id === 'cr_rel' || t.id === 'cr_aff') { majCR(); if (t.id === 'cr_aff' && t.checked) { const x = C.$('#cr_aff_titre'); if (x) x.focus(); } }
  if (t.id === 'ml_modele') {
    const f = C.$('#ml_form'), m = U.modeles().find(x => (x.id || x.nom) === t.value);
    const ctx = U.contexteMail({ compteId: f.dataset.cpt, contactId: f.dataset.contact || null, qui: f.dataset.qui || '' });
    C.$('#ml_objet').value = m ? U.remplir(m.objet, ctx) : ''; C.$('#ml_corps').value = m ? U.remplir(m.corps, ctx) : '';
  }
  if (t.id === 'fu_b' || t.name === 'fu_garder') majFusion();
});
document.addEventListener('input', e => { if (e.target.id === 'pal_q') rendrePalette(); });
document.addEventListener('submit', e => {
  if (e.target.id === 'cr_form') soumettreCR();
  if (e.target.id === 'rl_form') soumettreRelance();
  if (e.target.id === 'ml_form') ouvrirMessagerie();
  if (e.target.id === 'rc_form') envoyerRecap();
  if (e.target.id === 'fu_form') soumettreFusion();
  if (e.target.id === 'rg_form') soumettreReglages();
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
    if (!S.logged) return; e.preventDefault();
    if (C.$('#pal_q')) C.close(); else U.ouvrirPalette();
    return;
  }
  if (e.target.id !== 'pal_q') return;
  const l = itemsPalette();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!l.length) return; palette.sel = (palette.sel + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length; surligner(); }
  if (e.key === 'Enter') { e.preventDefault(); executer(l[palette.sel]); }
});
}
