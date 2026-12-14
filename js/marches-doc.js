// Réponse à un appel d'offres : schémas (SVG dessinés ici, sans service extérieur) et mémoire technique
// imprimable (logos et présentation de la société lus dans les paramètres, références choisies dans le CRM).
// window.MarchesDoc.schema(code, { metier, planning, sites }) -> SVG ; .SCHEMAS : code -> libellé
// window.MarchesDoc.document({ marche, analyse, reponse, references, societe, logos }) -> HTML (.paper)
// Aucun nom de société, logo ni tarif ici : tout vient de la base (paramètres) ou de la saisie.
{
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Couleurs fixes : le schéma part sur papier blanc, quel que soit le thème de l'écran.
const K = { bleu: '#2453d4', bleuP: '#eaf0ff', bleuL: '#c8d5fa', encre: '#14161a', gris: '#5b6366', trait: '#c9d0da', vert: '#00a88a', vertP: '#e2f6f1', fond: '#f5f7fa' };

// Texte coupé en lignes (<tspan>) : n caractères au plus par ligne, 3 lignes au plus.
const lignes = (t, n, max = 3) => { const l = []; let c = '';
  for (const m of String(t).split(/\s+/)) { if ((c + ' ' + m).trim().length > n && c) { l.push(c); c = m; } else c = (c + ' ' + m).trim(); }
  if (c) l.push(c); return l.slice(0, max).map((x, i, a) => (i === max - 1 && l.length > max ? x + '…' : x)); };
const texte = (x, y, t, { n = 22, taille = 12, gras = false, couleur = K.encre, ancre = 'middle', max = 3 } = {}) => {
  const ls = lignes(t, n, max), h = taille * 1.25, y0 = y - (ls.length - 1) * h / 2;
  return `<text x="${x}" y="${y0}" text-anchor="${ancre}" dominant-baseline="middle" font-size="${taille}" font-weight="${gras ? 700 : 400}" fill="${couleur}" font-family="Barlow,Arial,sans-serif">${ls.map((l, i) => `<tspan x="${x}" dy="${i ? h : 0}">${esc(l)}</tspan>`).join('')}</text>`; };
const fleche = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${K.gris}" stroke-width="1.6" marker-end="url(#pointe)"/>`;
const defs = '<defs><marker id="pointe" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#5b6366"/></marker></defs>';

// Flux en colonnes : chaque colonne a un titre (bandeau bleu) et des éléments ; flèches de colonne en colonne.
function colonnes(cols, { titre } = {}) {
  const W = 760, larg = 150, esp = (W - 40 - cols.length * larg) / Math.max(1, cols.length - 1), haut = 46, pas = 56;
  const H = 70 + Math.max(...cols.map(c => c[1].length)) * pas + 20;
  let o = '';
  cols.forEach(([t, items, vert], i) => {
    const x = 20 + i * (larg + esp), coul = vert ? K.vert : K.bleu;
    o += `<rect x="${x}" y="14" width="${larg}" height="40" rx="8" fill="${coul}"/>` + texte(x + larg / 2, 34, t, { n: 20, taille: 12.5, gras: true, couleur: '#fff', max: 2 });
    items.forEach((it, k) => { const y = 70 + k * pas;
      o += `<rect x="${x}" y="${y}" width="${larg}" height="${haut}" rx="7" fill="${vert ? K.vertP : K.bleuP}" stroke="${vert ? '#9fd9cb' : K.bleuL}"/>` + texte(x + larg / 2, y + haut / 2, it, { n: 21, taille: 11.5 }); });
    if (i < cols.length - 1) { const yA = 70 + (Math.min(items.length, cols[i + 1][1].length) - 1) * pas / 2 + haut / 2; o += fleche(x + larg + 4, yA, x + larg + esp - 6, yA); }
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(titre || 'Schéma')}" xmlns="http://www.w3.org/2000/svg">${defs}${o}</svg>`;
}

const nbSites = s => { const m = /(\d{1,3})\s*(sites?|b[aâ]timents?|[ée]tablissements?|[ée]coles?|lieux|mairies|communes)/i.exec(String(s || '')); return m ? +m[1] : null; };
const ARCHI = {
  Copieurs: s => colonnes([[s ? `${s} sites de l'acheteur` : "Sites de l'acheteur", ['Copieurs multifonctions', 'Impression sécurisée par badge ou code', 'Numérisation vers e-mail et dossiers']],
    ['Réseau de l\'acheteur', ['Gestion des impressions et quotas', 'Relevé automatique des compteurs', 'Alertes consommables et pannes']],
    ['Notre centre de services', ['Livraison automatique des consommables', 'Maintenance préventive et curative', 'Suivi des volumes et conseil'], true]], { titre: 'Architecture de la solution d\'impression' }),
  Téléphonie: s => colonnes([[s ? `${s} sites de l'acheteur` : "Sites de l'acheteur", ['Postes IP fixes', 'Bornes et combinés DECT', 'Mobiles et application softphone']],
    ['Standard téléphonique', ['Accueil, files d\'attente, horaires', 'Messagerie vocale vers e-mail', 'Annuaire et renvois']],
    ['Opérateur', ['Lignes SIP (trunk)', 'Numéros conservés (portabilité)', 'Réseau téléphonique public']],
    ['Notre support', ['Supervision du service', 'Assistance et modifications', 'Intervention sur site'], true]], { titre: 'Architecture de la solution téléphonique' }),
  Internet: s => colonnes([[s ? `${s} sites de l'acheteur` : "Sites de l'acheteur", ['Réseau local et Wi-Fi', 'Postes, téléphones, copieurs']],
    ['Accès', ['Lien fibre principal', 'Secours 4G / 5G automatique', 'Pare-feu et filtrage']],
    ['Opérateur', ['Cœur de réseau', 'Internet']],
    ['Notre support', ['Supervision des liens', 'Ouverture des incidents', 'Rapport de disponibilité'], true]], { titre: 'Architecture des accès internet' }),
  Informatique: s => colonnes([[s ? `${s} sites de l'acheteur` : "Postes et serveurs", ['Postes de travail', 'Serveur ou stockage réseau', 'Antivirus et mises à jour gérés']],
    ['Sauvegarde', ['Copie locale quotidienne', 'Copie externalisée chiffrée', 'Tests de restauration']],
    ['Notre centre de services', ['Supervision', 'Assistance à distance', 'Intervention sur site'], true]], { titre: 'Architecture informatique et sauvegarde' })
};
ARCHI.Autre = ARCHI.Informatique;

const ETAPES = [['Réunion de lancement', 1], ['Audit et relevé des besoins', 2], ['Préparation et paramétrage', 2], ['Installation et mise en service', 2], ['Formation des utilisateurs', 1], ['Suivi et réception', 2]];
function gantt(etapes) {
  const l = (etapes && etapes.length ? etapes.map(e => [e.etape, Math.max(1, Math.round(+e.semaines || 1))]) : ETAPES).slice(0, 8);
  const total = l.reduce((s, e) => s + e[1], 0), W = 760, g = 230, d = 20, H = 40 + l.length * 34, X = s => g + (W - g - d) * s / total;
  let o = '', s = 0;
  for (let k = 0; k <= total; k++) o += `<line x1="${X(k)}" x2="${X(k)}" y1="24" y2="${H - 6}" stroke="${K.trait}" stroke-width="${k % 4 ? .5 : 1}"/>` + (k < total ? `<text x="${(X(k) + X(k + 1)) / 2}" y="16" text-anchor="middle" font-size="10" fill="${K.gris}" font-family="Barlow,Arial,sans-serif">S${k + 1}</text>` : '');
  l.forEach(([t, n], i) => { const y = 32 + i * 34;
    o += texte(g - 12, y + 12, t, { n: 34, taille: 12, ancre: 'end', max: 2 }) + `<rect x="${X(s) + 1}" y="${y}" width="${Math.max(6, X(s + n) - X(s) - 2)}" height="24" rx="6" fill="${i === l.length - 1 ? K.vert : K.bleu}"/>`;
    s += n; });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Planning de déploiement, en semaines" xmlns="http://www.w3.org/2000/svg">${o}</svg>`;
}
function sav() {
  const etapes = ['Demande : téléphone, e-mail ou portail', 'Prise en charge et diagnostic à distance', 'Intervention sur site si nécessaire', 'Résolution et compte rendu', 'Revue périodique du service'];
  const W = 760, w = 136, h = 70, y = 20; let o = '';
  etapes.forEach((t, i) => { const x = 10 + i * (w + 14), dernier = i === etapes.length - 1;
    o += `<path d="M${x} ${y}H${x + w - 14}L${x + w} ${y + h / 2}L${x + w - 14} ${y + h}H${x}${i ? `L${x + 14} ${y + h / 2}` : ''}Z" fill="${dernier ? K.vertP : K.bleuP}" stroke="${dernier ? '#9fd9cb' : K.bleuL}"/>` + texte(x + w / 2 + (i ? 5 : 0), y + h / 2, t, { n: 18, taille: 11.5 }); });
  o += texte(W / 2, y + h + 26, 'Délais de prise en charge et d\'intervention : ceux de notre offre (voir le tableau des engagements).', { n: 120, taille: 11, couleur: K.gris, max: 1 });
  return `<svg viewBox="0 0 ${W} ${y + h + 44}" width="100%" role="img" aria-label="Organisation du service après-vente" xmlns="http://www.w3.org/2000/svg">${defs}${o}</svg>`;
}

const SCHEMAS = { architecture: 'Architecture de la solution', planning: 'Planning de déploiement', sav: 'Organisation du service après-vente' };
const schema = (code, ctx = {}) => (code === 'architecture' ? (ARCHI[ctx.metier] || ARCHI.Autre)(nbSites(ctx.sites)) : code === 'planning' ? gantt(ctx.planning) : code === 'sav' ? sav() : '');

// ---------- Mémoire technique ----------
const para = t => String(t || '').split(/\n{2,}|\r?\n/).map(x => x.trim()).filter(Boolean).map(x => `<p>${esc(x)}</p>`).join('');
const aCompleter = t => `<p class="aod-vide">[à compléter : ${esc(t)}]</p>`;
const fdate = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };
const fheure = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''; };

// logos : { tete, bande } (HTML des réglages Administration), ou une chaîne pour la tête seule.
function document({ marche, analyse, reponse, references = [], societe = {}, logos = '' }) {
  const a = analyse || {}, r = reponse || {}, ex = a.exigences || [], rep = r.exigences || {}, l = marche._ligne || {};
  const schemas = (r.schemas || []).filter(c => SCHEMAS[c]);
  const nom = societe.nom || '';
  const presentation = societe.presentation || societe.texte || '';
  const lg = typeof logos === 'string' ? { tete: logos, bande: '' } : (logos || {});
  const coord = [societe.adresse, [societe.cp, societe.ville].filter(Boolean).join(' '), societe.telephone, societe.email, societe.site].filter(Boolean).map(esc).join('<br>');
  let n = 0; const sec = t => `<h2>${++n}. ${esc(t)}</h2>`;
  const ctx = { metier: marche.metier, sites: a.sites, planning: r.planning };
  return `<div class="paper ao-doc">
  <div class="aod-tete"><div class="aod-logos">${lg.tete || ''}</div><div class="aod-ste">${esc(nom)}${coord ? `<small>${coord}</small>` : ''}</div></div>
  <p class="aod-sur">Réponse à l'appel d'offres</p>
  <h1 class="aod-titre">Mémoire technique</h1>
  <p class="aod-objet">${esc(a.objet || marche.titre)}</p>
  <table class="aod-id"><tbody>
    <tr><th>Acheteur</th><td>${esc(a.acheteur || marche.acheteur)}</td></tr>
    ${l.reference ? `<tr><th>Référence</th><td>${esc(l.reference)}</td></tr>` : ''}
    ${a.procedure || marche.type ? `<tr><th>Procédure</th><td>${esc(a.procedure || marche.type)}</td></tr>` : ''}
    ${l.date_limite ? `<tr><th>Remise des offres</th><td>${esc(fdate(l.date_limite))} à ${esc(fheure(l.date_limite))}</td></tr>` : ''}
    ${nom ? `<tr><th>Candidat</th><td>${esc(nom)}${societe.siret ? ` (SIRET ${esc(societe.siret)})` : ''}</td></tr>` : ''}
  </tbody></table>
  ${sec('Présentation de notre société')}${presentation ? para(presentation) : aCompleter('présentation de la société (Administration, Société)')}
  ${societe.atouts ? para(societe.atouts) : ''}${lg.bande ? `<div class="aod-bande">${lg.bande}</div>` : ''}
  ${sec('Compréhension du besoin')}${r.comprehension ? para(r.comprehension) : a.resume ? para(a.resume) : aCompleter('compréhension du besoin')}
  ${ex.length ? `${sec('Réponse au cahier des charges')}
  <table class="aod-ex"><thead><tr><th>N°</th><th>Exigence</th><th>Notre réponse</th></tr></thead><tbody>
    ${ex.map(e => `<tr><td class="aod-n">${esc(e.id)}</td><td><b>${esc(e.theme || '')}</b>${e.theme ? '<br>' : ''}${esc(e.exigence)}${e.source ? `<br><small>${esc(e.source)}</small>` : ''}</td><td>${rep[e.id] ? para(rep[e.id]) : '<span class="aod-vide">[à compléter]</span>'}</td></tr>`).join('')}
  </tbody></table>` : ''}
  ${schemas.length ? `${sec('Schémas')}${schemas.map(c => `<figure class="aod-fig">${schema(c, ctx)}<figcaption>${esc(SCHEMAS[c])}</figcaption></figure>`).join('')}` : ''}
  ${r.methodologie || (r.planning && r.planning.length) ? `${sec('Organisation et planning')}${para(r.methodologie)}${!schemas.includes('planning') && r.planning && r.planning.length ? `<figure class="aod-fig">${gantt(r.planning)}<figcaption>Planning de déploiement</figcaption></figure>` : ''}` : ''}
  ${references.length ? `${sec('Références')}
  <table class="aod-refs"><thead><tr><th>Client</th><th>Type</th><th>Prestations</th></tr></thead><tbody>
    ${references.map(c => `<tr><td><b>${esc(c.nom)}</b>${c.ville ? `<br><small>${esc(c.ville)}</small>` : ''}</td><td>${esc(c.type || '')}</td><td>${esc((c.prestations || []).join(', '))}</td></tr>`).join('')}
  </tbody></table>` : ''}
  ${a.pieces_a_fournir && a.pieces_a_fournir.length ? `${sec('Pièces remises avec l\'offre')}
  <ul class="aod-pieces">${a.pieces_a_fournir.map((p, i) => `<li class="${(r.pieces_ok || []).includes(i) ? 'ok' : ''}">${esc(p.piece)}${p.detail ? ` <small>(${esc(p.detail)})</small>` : ''}</li>`).join('')}</ul>` : ''}
</div>`;
}

window.MarchesDoc = { SCHEMAS, schema, document, gantt, colonnes, nbSites };
}
