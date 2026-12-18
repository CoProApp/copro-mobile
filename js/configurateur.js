// Configurateur de matériel (window.Config) : la logique, sans écran (l'écran est dans ecrans-simulateur.js).
//  - options d'un modèle : seulement celles compatibles (catalogue_compatibilites), rangées par nature (alimentation
//    papier, meuble, finition, connectivité, sécurité, logiciels et services) ;
//  - groupe exclusif (attributs.groupe_exclusif) : un seul choix, comme des boutons radio ;
//  - règles du catalogue : une option requise est ajoutée d'office (avec sa raison), une option qui créerait un conflit
//    (incompatible, ou qui remplacerait une option imposée) est grisée avec sa raison ; « recommandé » donne un conseil ;
//  - dessin de la machine et de ses modules quand le catalogue n'a pas de photo ;
//  - photos des produits : espace de stockage privé « catalogue » (liens signés, jamais de lien public).
// Une ligne de proposition garde ses options dans l.opts (prix, offre) et celles ajoutées par une règle dans l.optsAuto.
{
const cat = () => window.CAT;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Nature des options ----------
// attributs.categorie du catalogue si elle est donnée ; sinon d'après le nom (le premier motif qui correspond).
const NATURES = [
  ['meuble', 'Meuble et socle', /socle|meuble|chariot|support|pied\b|table/i],
  ['papier', 'Alimentation papier', /bac|cassette|magasin|grande capacit|\blct\b|alimentat|chargeur|enveloppe/i],
  ['finition', 'Finition', /agraf|finiss|perfor|pliage|plieu|brochure|reliure|empileu|trieu/i],
  ['connectivite', 'Connectivité', /fax|wi-?fi|r[ée]seau|bluetooth|nfc|usb|ethernet|interface/i],
  ['securite', 'Sécurité', /badge|lecteur de carte|carte d.acc|s[ée]curit|chiffr|disque|effacement/i],
  ['logiciels', 'Logiciels et services', /logiciel|licence|pack|ocr|num[ée]ris|cloud|appli|forfait|pose\b|installation|formation|garantie/i]
];
const NOM_NATURE = Object.fromEntries([...NATURES.map(([k, l]) => [k, l]), ['autres', 'Autres options']]);
const ORDRE = [...NATURES.map(n => n[0]), 'autres'];
const opt = id => (cat().options || {})[id] || null;
const natureDe = id => { const o = opt(id) || {}; if (o.cat && NOM_NATURE[o.cat]) return o.cat;
  const n = `${o.nom || ''}`, x = NATURES.find(([, , re]) => re.test(n)); return x ? x[0] : 'autres'; };
// Options proposées pour un modèle : compatibles et présentes au catalogue, par prix croissant.
// Prix d'une option sur ce modèle (achat, sinon vente) : les options vont de la plus simple à la plus complète.
const rang = id => Object.keys(cat().options || {}).indexOf(id);
const prixDe = (p, id) => { const x = cat().prixOption ? cat().prixOption(p, id) : null; return x ? (x.pa != null ? +x.pa : +x.pv || 0) : 0; };
const optionsDe = p => (p && p.opts || []).filter(o => opt(o)).sort((a, b) => prixDe(p, a) - prixDe(p, b) || rang(a) - rang(b));
const nomDe = (id, p) => id && p && id === p.id ? p.nom : (opt(id) || (cat().produit && cat().produit(id)) || {}).nom || 'une option';

// ---------- Règles ----------
// Une règle s'applique quand son sujet est le modèle (ou sa famille) ou une option choisie, et que sa cible est un produit.
const reglesDe = (p, q) => (cat().regles || []).filter(r => r.cibleProduit && ['requiert', 'incompatible', 'recommande'].includes(r.regle)
  && !(r.condition && r.condition.quantite_min && (q || 1) < r.condition.quantite_min));
const sujetActif = (r, p, set) => r.sujetProduit ? r.sujetProduit === p.id || set.has(r.sujetProduit) : !!r.sujetFamille && r.sujetFamille === p.famille;
const raisonRequis = (r, p) => r.message || `requis par ${nomDe(r.sujetProduit || p.id, p)}`;
// Choix de l'utilisateur, plus ce que les règles « requiert » imposent (de proche en proche).
const fermer = (p, manuel, q) => { const opts = optionsDe(p), R = reglesDe(p, q).filter(r => r.regle === 'requiert'), set = new Set(manuel.filter(o => opts.includes(o))), raisons = {};
  for (let tour = 0, change = true; change && tour < 50; tour++) { change = false;
    R.forEach(r => { if (opts.includes(r.cibleProduit) && !set.has(r.cibleProduit) && sujetActif(r, p, set)) { set.add(r.cibleProduit); raisons[r.cibleProduit] = raisonRequis(r, p); change = true; } }); }
  return { set, raisons }; };
// Conflits d'un ensemble d'options : deux choix dans un groupe exclusif, ou une règle « incompatible ».
const conflits = (p, set, q) => { const c = [], g = {};
  set.forEach(o => { const x = (opt(o) || {}).g; if (x) (g[x] = g[x] || []).push(o); });
  Object.values(g).forEach(l => { if (l.length > 1) c.push({ type: 'groupe', ids: l }); });
  reglesDe(p, q).forEach(r => { if (r.regle === 'incompatible' && sujetActif(r, p, set) && (set.has(r.cibleProduit) || r.cibleProduit === p.id)) c.push({ type: 'regle', r, ids: [r.sujetProduit || p.id, r.cibleProduit] }); });
  return c; };
const manuelDe = (p, l) => { const auto = new Set(l.optsAuto || []), o = optionsDe(p); return (l.opts || []).filter(x => o.includes(x) && !auto.has(x)); };
// Choix d'une option : elle remplace les autres de son groupe exclusif.
const avec = (m, id) => { const g = (opt(id) || {}).g; return [...m.filter(x => x !== id && (!g || (opt(x) || {}).g !== g)), id]; };
const appliquer = (p, l, manuel) => { const { set } = fermer(p, manuel, l.q), opts = optionsDe(p).filter(o => set.has(o)); return { opts, optsAuto: opts.filter(o => !manuel.includes(o)) }; };
// Une option requise qui tombe dans un groupe exclusif remplace le choix fait dans ce groupe (comme un configurateur
// en ligne : l'agrafage brochure fait passer du socle simple au socle 2 bacs). garde : l'option qui vient d'être choisie.
const resoudre = (p, manuel, q, garde) => { let m = manuel.slice();
  for (let i = 0; i < 10; i++) { const { set } = fermer(p, m, q), c = conflits(p, set, q).find(x => x.type === 'groupe' && x.ids.some(o => !m.includes(o)) && x.ids.some(o => m.includes(o) && o !== garde));
    if (!c) break; m = m.filter(o => !(c.ids.includes(o) && o !== garde)); }
  return m; };
// Options d'une ligne remises en règle (une option requise ajoutée, une option sortie du catalogue retirée).
const normaliser = (p, l) => appliquer(p, l, manuelDe(p, l));

// État du configurateur pour une ligne { ref, q, opts, optsAuto } : chaque option, cochée ou non, imposée, grisée, conseillée.
const cleConflit = c => `${c.type}|${c.ids.slice().sort().join('|')}`;
const etat = (p, l) => { const q = l.q || 1, opts = optionsDe(p), manuel = manuelDe(p, l), { set, raisons } = fermer(p, manuel, q), actuels = conflits(p, set, q), deja = new Set(actuels.map(cleConflit));
  const items = opts.map(id => { const o = opt(id), on = set.has(id), it = { id, nom: o.nom, d: o.d || '', g: o.g || null, nature: natureDe(id), on, auto: on && !manuel.includes(id), raison: on && !manuel.includes(id) ? raisons[id] : '', bloque: '', conseil: '', image: o.image || null };
    // Grisée si la choisir créerait un conflit qui n'existe pas déjà (elle ou une option qu'elle entraîne) ;
    // si elle fait remplacer un choix (option requise dans un groupe exclusif), on le dit.
    if (!on) { const m2 = resoudre(p, avec(manuel, id), q, id), essai = fermer(p, m2, q), c = conflits(p, essai.set, q).find(x => !deja.has(cleConflit(x)));
      if (c) it.bloque = c.type === 'regle' ? (c.r.message || `incompatible avec ${nomDe(c.ids.find(x => x !== id) || c.ids[0], p)}`)
        : c.ids.includes(id) ? `${nomDe(c.ids.find(x => x !== id), p)} est imposé`
        : `demande ${c.ids.map(x => nomDe(x, p)).join(' et ')}, qui s'excluent`;
      else { const parti = manuel.filter(x => !m2.includes(x) && (opt(x) || {}).g !== it.g); if (parti.length) it.conseil = `remplacera ${parti.map(x => nomDe(x, p)).join(', ')}`; } }
    return it; });
  reglesDe(p, q).forEach(r => { if (r.regle !== 'recommande' || !sujetActif(r, p, set) || set.has(r.cibleProduit)) return; const it = items.find(x => x.id === r.cibleProduit); if (it) it.conseil = r.message || `conseillé avec ${nomDe(r.sujetProduit || p.id, p)}`; });
  // Groupes exclusifs : rangés avec la nature la plus fréquente de leurs options.
  const groupes = {}; items.filter(x => x.g).forEach(x => { (groupes[x.g] = groupes[x.g] || []).push(x); });
  Object.values(groupes).forEach(l => { const n = {}; l.forEach(x => { n[x.nature] = (n[x.nature] || 0) + 1; }); const k = Object.keys(n).sort((a, b) => n[b] - n[a] || ORDRE.indexOf(a) - ORDRE.indexOf(b))[0]; l.forEach(x => { x.nature = k; }); });
  const sections = ORDRE.map(k => ({ k, nom: NOM_NATURE[k], items: items.filter(x => x.nature === k) })).filter(x => x.items.length);
  return { items, sections, opts: opts.filter(o => set.has(o)), conflits: actuels }; };
// Cocher ou décocher une option (une option imposée par une règle reste).
const basculer = (p, l, id) => { const m = manuelDe(p, l); return appliquer(p, l, (l.opts || []).includes(id) ? m.filter(x => x !== id) : resoudre(p, avec(m, id), l.q, id)); };
// « Aucun » dans un groupe exclusif.
const aucun = (p, l, g) => appliquer(p, l, manuelDe(p, l).filter(x => (opt(x) || {}).g !== g));
// Résumé d'une configuration : « 3 options : Socle 2 bacs, Agrafage interne, Carte fax ».
// Nature d'une option d'un groupe exclusif : celle de la plupart des options du groupe (le socle grande capacité reste un meuble).
const natureG = id => { const g = (opt(id) || {}).g; if (!g) return natureDe(id); const n = {}; Object.keys(cat().options || {}).filter(k => cat().options[k].g === g).forEach(k => { const x = natureDe(k); n[x] = (n[x] || 0) + 1; });
  return Object.keys(n).sort((a, b) => n[b] - n[a] || ORDRE.indexOf(a) - ORDRE.indexOf(b))[0] || natureDe(id); };
// Options rangées dans l'ordre des rubriques de la fenêtre (résumé, offre).
const ordonner = opts => (opts || []).filter(o => opt(o)).sort((a, b) => ORDRE.indexOf(natureG(a)) - ORDRE.indexOf(natureG(b)));
const resume = (p, opts) => { const l = ordonner(opts).map(o => opt(o).nom); return l.length ? `${l.length} option${l.length > 1 ? 's' : ''} : ${l.join(', ')}` : 'Configuration de base'; };

// ---------- Dessin de la machine ----------
// Vue de face, modules ajoutés selon les options : socle ou meuble (tiroirs), magasin grande capacité, finisseur
// interne ou externe (brochure), carte fax, lecteur de badges, Wi-Fi. Les classes de couleur sont dans simulateur.css.
const genre = p => { const t = `${p.nom || ''} ${p.g || ''} ${p.d || ''}`;
  if (/projecteur/i.test(p.nom || '')) return 'projecteur'; if (/traceur|grand format|plotter/i.test(t)) return 'traceur'; if (/projecteur/i.test(t)) return 'projecteur';
  if (p.f === 'copieurs' || /copieur|multifonction|imprimante/i.test(t)) return /\bA4\b/.test(t) ? 'a4' : 'a3';
  return 'autre'; };
// Modules lus dans le nom des options. Verrous, kits, supports de lecteur, unités de transport, perforation, pliage…
// portent le nom d'un module sans en être un : ils ne changent pas l'allure de la machine.
const ACCESSOIRE = /verr?ou|docuware|\bkits?\b|guide|m[ée]moire|lecteur|compteur|cartadis|plafond|mural|bobine|rouleau|c[âa]bles?\b|connecteur|garantie|licence|formation|installation|livraison|reprise|abonnement|ticket|appel|technique|sortie|r[ée]cup|enveloppe|transport|trieu|^\s*(?:module de |unit[ée] (?:de )?)?(?:perfor|pliage)|^\s*unit[ée] sans/i;
const FINISSEUR = /agraf|finiss|finition|brochure|livret/i, MEUBLE = /socle|meuble|chariot|pi[ée]tement|roulettes|^\s*supports?\b/i, PAPIER = /\bbacs?\b|cassette|magasin|tiroir/i;
const GRANDE = /grande? capa|\blct\b|\bk7\b|tandem/i;
const nbBacs = n => { const x = n.match(/(\d)\s*(?:[x*×]\s*\d{3}|bacs?\b|tiroirs?\b|cassettes?\b|magasins?\b)/i); return x ? +x[1] : 0; };
const modulesDe = opts => { const m = { tiroirs: 0, meuble: false, grand: false, lct: false, fin: null, fax: false, badge: false, wifi: false, bacs: 0 }, force = { interne: 1, externe: 2, brochure: 3 };
  (opts || []).forEach(id => { const o = opt(id); if (!o) return; const n = String(o.nom || '').replace(/\((?:pour|max|pas)\b[^)]*\)/gi, ' '), k = natureDe(id), socle = MEUBLE.test(n) || /socle|meuble/i.test(o.g || '');
    if (k === 'connectivite') { if (/fax/i.test(n)) m.fax = true; if (/wi-?fi|sans fil/i.test(n)) m.wifi = true; return; }
    if (k === 'securite') { if (/badge|carte|lecteur/i.test(n)) m.badge = true; return; }
    if (k === 'logiciels' || ACCESSOIRE.test(n)) return;
    // Grande capacité : sous la machine (socle, tandem), sinon posée à côté.
    if (GRANDE.test(n)) { if (!/lat[ée]ral/i.test(n) && (socle || /tandem/i.test(n))) { m.meuble = true; m.grand = true; } else m.lct = true; }
    else if (socle) { m.meuble = true; m.tiroirs = Math.max(m.tiroirs, nbBacs(n) || (PAPIER.test(n) ? 1 : 0)); }
    else if (FINISSEUR.test(n)) { const f = /brochure|livret/i.test(n) ? 'brochure' : /\bint/i.test(n) ? 'interne' : /ext/i.test(n) || /finiss|finition/i.test(n) ? 'externe' : 'interne'; if (!m.fin || force[f] > force[m.fin]) m.fin = f; }
    else if (PAPIER.test(n)) m.bacs += nbBacs(n) || 1; });
  return m; };
const tiroir = (x, y, w, h, cls) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/><rect class="mc-poi" x="${x + w / 2 - 14}" y="${y + h / 2 - 2.5}" width="28" height="5" rx="2.5"/>`;
// Copieur de face : le corps (scanner, sortie, moteur avec ses bacs), posé sur son meuble ou au sol, modules autour.
const copieur = (m, a4, neuf) => { const n = k => neuf.includes(k) ? ' mc-n' : '', sol = 292, W = a4 ? 120 : 150, x = 180 - W / 2;
  const hMeuble = m.meuble ? (m.grand ? 78 : m.tiroirs ? 12 + m.tiroirs * 26 : 40) : 0, hBacs = m.bacs * 24, hMoteur = a4 ? 64 : 96, hSortie = a4 ? 20 : 26, hScan = a4 ? 30 : 36;
  const yMeuble = sol - hMeuble, yBacs = yMeuble - hBacs, yMoteur = yBacs - hMoteur, ySortie = yMoteur - hSortie, yScan = ySortie - hScan;
  let s = '';
  if (m.lct) s += `<g class="mc-mod${n('lct')}"><rect class="mc-m" x="${x - 58}" y="${sol - 96}" width="54" height="96" rx="4"/>${tiroir(x - 54, sol - 70, 46, 56, 'mc-t')}</g>`;
  if (m.fin === 'externe' || m.fin === 'brochure') { const L = m.fin === 'brochure' ? 74 : 60, H = sol - yMoteur + 6;
    s += `<g class="mc-mod${n('fin')}"><rect class="mc-m" x="${x + W + 4}" y="${sol - H}" width="${L}" height="${H}" rx="4"/><path class="mc-l" d="M${x + W + 4 + L} ${sol - H + 18} l24 -10 M${x + W + 4 + L} ${sol - H + 40} l24 -10"/>${m.fin === 'brochure' ? `<rect class="mc-t" x="${x + W + 12}" y="${sol - 46}" width="${L - 16}" height="22" rx="2"/><path class="mc-l" d="M${x + W + 4 + L} ${sol - 30} l18 0"/>` : ''}</g>`; }
  if (m.meuble) s += `<g class="mc-mod${n('meuble')}"><rect class="mc-m" x="${x + 4}" y="${yMeuble}" width="${W - 8}" height="${hMeuble - 4}" rx="3"/>${m.grand ? tiroir(x + 12, yMeuble + 8, W - 24, hMeuble - 20, 'mc-t') : Array.from({ length: m.tiroirs }, (_, i) => tiroir(x + 12, yMeuble + 6 + i * 26, W - 24, 22, 'mc-t')).join('')}<rect class="mc-pied" x="${x + 10}" y="${sol - 4}" width="10" height="4"/><rect class="mc-pied" x="${x + W - 20}" y="${sol - 4}" width="10" height="4"/></g>`;
  if (m.bacs) s += `<g class="mc-mod${n('bacs')}">${Array.from({ length: m.bacs }, (_, i) => `<rect class="mc-m" x="${x + 2}" y="${yBacs + i * 24}" width="${W - 4}" height="22" rx="3"/>${tiroir(x + 10, yBacs + i * 24 + 3, W - 20, 16, 'mc-t')}`).join('')}</g>`;
  // Corps : moteur (porte avant, bacs de série), sortie, scanner et chargeur de documents, écran tactile.
  const nb = a4 ? 1 : 2;
  s += `<rect class="mc-b" x="${x}" y="${yMoteur}" width="${W}" height="${hMoteur}" rx="4"/>${Array.from({ length: nb }, (_, i) => tiroir(x + 10, yMoteur + hMoteur - (nb - i) * 26 - 4, W - 20, 22, 'mc-t')).join('')}
    <rect class="mc-creux" x="${x + 6}" y="${ySortie}" width="${W - 12}" height="${hSortie}"/>
    <path class="mc-l" d="M${x + 20} ${yMoteur - 6} h${W - 60}"/>`;
  if (m.fin === 'interne') s += `<g class="mc-mod${n('fin')}"><rect class="mc-m" x="${x + W - 58}" y="${ySortie + 4}" width="46" height="${hSortie - 6}" rx="2"/><path class="mc-l" d="M${x + 14} ${ySortie + hSortie - 6} h${W - 80}"/></g>`;
  s += `<rect class="mc-b" x="${x - 2}" y="${yScan}" width="${W + 4}" height="${hScan}" rx="4"/><path class="mc-adf" d="M${x + 6} ${yScan} l10 -14 h${W - 40} l12 14 z"/>
    <g transform="rotate(-12 ${x + W - 8} ${yScan + 10})"><rect class="mc-ecr" x="${x + W - 46}" y="${yScan + 2}" width="${a4 ? 34 : 44}" height="${a4 ? 20 : 24}" rx="3"/><rect class="mc-ecr2" x="${x + W - 43}" y="${yScan + 5}" width="${a4 ? 28 : 38}" height="${a4 ? 14 : 18}" rx="2"/></g>`;
  if (m.badge) s += `<g class="mc-mod${n('badge')}"><rect class="mc-m" x="${x + W + 2}" y="${yScan + 4}" width="16" height="24" rx="3"/><path class="mc-l" d="M${x + W + 6} ${yScan + 12} h8"/></g>`;
  if (m.fax) s += `<g class="mc-mod${n('fax')}"><rect class="mc-m" x="${x - 20}" y="${yMoteur + 10}" width="18" height="30" rx="3"/><path class="mc-l" d="M${x - 15} ${yMoteur + 18} h8 M${x - 15} ${yMoteur + 24} h8 M${x - 15} ${yMoteur + 30} h8"/></g>`;
  if (m.wifi) { const cx = x + W - 24, cy = yScan - 10; s += `<g class="mc-mod${n('wifi')}"><path class="mc-onde" d="M${cx - 12} ${cy} a17 17 0 0 1 24 0 M${cx - 7} ${cy + 5} a10 10 0 0 1 14 0"/><circle class="mc-poi" cx="${cx}" cy="${cy + 10}" r="2.5"/></g>`; }
  return s; };
const traceur = neuf => `<rect class="mc-b" x="40" y="150" width="280" height="56" rx="6"/><rect class="mc-creux" x="56" y="196" width="248" height="6"/><rect class="mc-ecr" x="270" y="160" width="34" height="18" rx="3"/>
  <path class="mc-l" d="M80 206 v70 M280 206 v70 M80 240 h200"/><circle class="mc-t" cx="80" cy="282" r="7"/><circle class="mc-t" cx="280" cy="282" r="7"/>`;
const projecteur = () => `<rect class="mc-b" x="90" y="150" width="180" height="70" rx="12"/><circle class="mc-creux" cx="138" cy="185" r="22"/><circle class="mc-ecr2" cx="138" cy="185" r="12"/><path class="mc-l" d="M200 175 h50 M200 190 h50"/><rect class="mc-pied" x="110" y="220" width="16" height="6"/><rect class="mc-pied" x="234" y="220" width="16" height="6"/>`;
const autre = () => `<rect class="mc-b" x="110" y="130" width="140" height="120" rx="10"/><rect class="mc-ecr" x="130" y="150" width="100" height="40" rx="4"/><path class="mc-l" d="M130 210 h100 M130 226 h70"/>`;
const dessin = (p, opts, { neuf = [], titre, cache } = {}) => { const g = genre(p), m = modulesDe(opts), cles = [];
  // Modules « neufs » : ceux des options venant d'être ajoutées (mis en valeur un instant).
  neuf.forEach(id => { const x = modulesDe([id]); Object.entries(x).forEach(([k, v]) => { if (v && v !== 0) cles.push(k === 'tiroirs' || k === 'grand' ? 'meuble' : k === 'lct' ? 'lct' : k); }); });
  const corps = g === 'a3' || g === 'a4' ? copieur(m, g === 'a4', cles) : g === 'traceur' ? traceur(cles) : g === 'projecteur' ? projecteur() : autre();
  const lbl = titre || `${p.nom}${opts && opts.length ? ', ' + resume(p, opts).replace(/^\d+ options? : /, 'avec ') : ''}`;
  return `<svg class="mc"${cache ? ' hidden' : ''} viewBox="0 0 360 300" role="img" aria-label="${esc(lbl)}"><path class="mc-sol" d="M20 292.5 h320"/>${corps}</svg>`; };

// ---------- Photos (stockage privé « catalogue ») ----------
// Liens signés gardés 50 minutes ; contenu en data: pour l'impression de l'offre. Démonstration : pas de photo.
const SEAU = 'catalogue', liens = new Map(), donnees = new Map();
const disponible = () => !!(window.Supa && window.Copro && !window.Copro.estDemo());
const lienImage = async chemin => { if (!chemin || !disponible()) return null; const c = liens.get(chemin); if (c && c.exp > Date.now()) return c.url;
  try { const url = await window.Supa.lienSigne(chemin, 3600, SEAU); if (url) liens.set(chemin, { url, exp: Date.now() + 50 * 60e3 }); return url; } catch (e) { console.warn('Photo du catalogue :', e.message); return null; } };
const imageDonnees = async chemin => { if (donnees.has(chemin)) return donnees.get(chemin); const url = await lienImage(chemin); if (!url) return null;
  try { const rep = await fetch(url); if (!rep.ok) { liens.delete(chemin); return null; } const b = await rep.blob(); const d = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(b); }); donnees.set(chemin, d); return d; } catch (e) { return url; } };
// Images marquées data-cfgimg="chemin" dans une zone : remplies quand le lien arrive. data-remplace : le dessin, caché
// à côté, ne sort que si la photo n'arrive pas (hors connexion). L'attribut, pas .hidden : un SVG n'a pas cette propriété.
// Ce qui se charge est gardé dans « enCours » : l'impression l'attend (imagesPretes), 15 secondes au plus.
const enCours = new Set();
const remplirImages = zone => { if (!zone) return Promise.resolve(); const p = Promise.all([...zone.querySelectorAll('img[data-cfgimg]')].map(async img => {
  const d = await imageDonnees(img.dataset.cfgimg); if (!img.isConnected) return;
  const ok = !!d && await new Promise(fin => { img.onload = () => fin(true); img.onerror = () => fin(false); img.src = d; });
  const alt = img.dataset.remplace !== undefined && img.parentNode ? img.parentNode.querySelector('.mc') : null; if (alt) alt.toggleAttribute('hidden', ok);
  if (!ok) return; img.hidden = false;
  const fig = img.closest('figure'), src = fig && fig.querySelector('[data-cfgsrc]'); if (src) src.hidden = false; })).then(() => {});
  enCours.add(p); p.catch(() => {}).then(() => enCours.delete(p)); return p; };
const imagesPretes = () => (enCours.size ? Promise.race([Promise.allSettled([...enCours]), new Promise(ok => setTimeout(ok, 15000))]).then(() => {}) : Promise.resolve());
// Photo envoyée par un administrateur : réduite (1 200 px au plus, JPEG sur fond blanc), déposée, reliée au produit.
const preparerPhoto = fichier => new Promise((ok, ko) => { if (!/^image\/(jpeg|png|webp)$/.test(fichier.type)) return ko(new Error('Photo en JPEG, PNG ou WebP'));
  if (fichier.size > 15e6) return ko(new Error('Photo trop lourde (15 Mo au plus)'));
  const u = URL.createObjectURL(fichier), im = new Image();
  im.onload = () => { const k = Math.min(1, 1200 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
    c.toBlob(b => b ? ok(b) : ko(new Error('Photo illisible')), 'image/jpeg', 0.86); };
  im.onerror = () => { URL.revokeObjectURL(u); ko(new Error('Photo illisible')); }; im.src = u; });
const deposerPhoto = async (produitId, fichier, source) => { const St = window.Store, ligne = St.ligne('catalogue_produits', produitId);
  if (!ligne) throw new Error('Produit absent du catalogue de la base');
  const src = String(source || '').trim(); if (src && !/^https:\/\/[^\s]+$/i.test(src)) throw new Error('Page source : une adresse https:// complète');
  const b = await preparerPhoto(fichier), chemin = `produits/${produitId}/${window.Outils.uuid()}.jpg`;
  await window.Supa.deposer(chemin, b, 'image/jpeg', SEAU);
  const a = ligne.attributs && typeof ligne.attributs === 'object' ? ligne.attributs : {};
  await St.enregistrer('catalogue_produits', { id: String(produitId), attributs: { ...a, image: { chemin, source: src, le: window.Outils.jourISO(new Date()) } } });
  return chemin; };

// ---------- Vues par configuration ----------
// attributs.vues d'un modèle : [{ chemin, source, finition: null | 'interne' | 'externe' | 'brochure', bacs: 0 à 4 (magasins
// ajoutés), grand (magasin grande capacité sous la machine), lateral (grande capacité à côté), socle (meuble simple) }].
// attributs.image, la photo du modèle, montre la machine nue, sauf si elle porte sa propre « vue ».
// La photo montrée est celle de la configuration choisie, sinon la plus proche ; photoDe dit alors ce qui diffère.
const VUES = ['interne', 'externe', 'brochure'];
const attrs = r => (r && r.attributs && typeof r.attributs === 'object' && !Array.isArray(r.attributs) ? r.attributs : {});
const CHAMPS_VUE = ['finition', 'bacs', 'grand', 'lateral', 'socle'];
// Vue lue (ancienne écriture : le seul nom du finisseur) ; null si elle n'est pas reconnue.
const lireVue = v => { if (typeof v === 'string') v = { finition: v }; if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const finition = v.finition == null ? null : v.finition, bacs = v.bacs == null ? 0 : v.bacs; if ((finition !== null && !VUES.includes(finition)) || !Number.isInteger(bacs) || bacs < 0 || bacs > 4) return null;
  return { finition, bacs, grand: v.grand === true, lateral: v.lateral === true, socle: v.socle === true }; };
const cleVue = v => CHAMPS_VUE.map(c => String(v[c])).join('|'), NUE = lireVue({}), estNue = v => cleVue(v) === cleVue(NUE);
const vuesDe = id => { const St = window.Store, r = St && St.ligne ? St.ligne('catalogue_produits', String(id)) : null, v = attrs(r).vues;
  return Array.isArray(v) ? v.map(x => { const l = x && typeof x.chemin === 'string' && x.chemin ? lireVue(x) : null; return l && { ...l, chemin: x.chemin, source: String(x.source || '') }; }).filter(Boolean) : []; };
const configDe = opts => { const m = modulesDe(opts); return { finition: m.fin, bacs: Math.min(4, m.tiroirs + m.bacs), grand: m.grand, lateral: m.lct, socle: m.meuble && !m.grand && !m.tiroirs }; };
// Écart entre la configuration et une vue : jamais un finisseur qui n'a pas été choisi (seul le finisseur externe peut tenir
// lieu de finisseur brochure) ; montrer un module en trop coûte plus que d'en oublier un (le client ne doit pas croire qu'il l'a).
const ecartVue = (c, v) => { let n = 0;
  if (v.finition !== c.finition) { if (v.finition && !(v.finition === 'externe' && c.finition === 'brochure')) return Infinity; n += v.finition ? 10 : 40; }
  const d = v.bacs - c.bacs; n += d > 0 ? d * 5 : -d * 3;
  if (v.grand !== c.grand) n += v.grand ? 9 : 6; if (v.lateral !== c.lateral) n += v.lateral ? 8 : 4; if (v.socle !== c.socle) n += v.socle ? 2 : 1;
  return n; };
const MODULE = { interne: 'finisseur interne', externe: 'finisseur externe', brochure: 'finisseur brochure' }, mag = n => `${n} magasin${n > 1 ? 's' : ''} papier`;
// Ce que la photo montre en plus ou en moins, en toutes lettres (le détail d'un socle simple n'est dit que sans magasin dessous).
const ecartTexte = (c, v) => { const moins = [], plus = [];
  if (c.finition !== v.finition) { if (c.finition) moins.push(MODULE[c.finition]); if (v.finition) plus.push(MODULE[v.finition]); }
  if (v.bacs < c.bacs) moins.push(mag(c.bacs - v.bacs)); if (v.bacs > c.bacs) plus.push(mag(v.bacs - c.bacs));
  [['grand', 'magasin grande capacité'], ['lateral', 'magasin latéral']].forEach(([k, t]) => { if (c[k] && !v[k]) moins.push(t); if (v[k] && !c[k]) plus.push(t); });
  if (c.socle !== v.socle && !c.bacs && !c.grand && !v.bacs && !v.grand) (c.socle ? moins : plus).push('socle');
  return [moins.length ? `sans ${moins.join(' ni ')}` : '', plus.length ? `avec ${plus.join(' et ')} en plus` : ''].filter(Boolean).join(', '); };
const photoDe = (p, opts) => { if (!p) return null; const c = configDe(opts), im = p.image;
  const L = [...(im && im.chemin ? [{ ...(lireVue(im.vue || {}) || NUE), chemin: im.chemin, source: String(im.source || '') }] : []), ...vuesDe(p.id)];
  let x = null, n = Infinity; L.forEach(v => { const e = ecartVue(c, v); if (e < n) { n = e; x = v; } });
  if (!x) return null; const ecart = ecartTexte(c, x); return { chemin: x.chemin, source: x.source, vue: x.finition, exacte: !ecart, ecart }; };

// ---------- Import groupé des photos ----------
// Un dossier préparé : les photos et manifeste.json, { photos: [{ fichier, type: 'modele' | 'option', cles: [...],
// source: 'https://… (page du constructeur)', vue?: { finition, bacs, grand, lateral, socle }, principale?: true }] }.
// Sans vue : la photo du modèle ; avec « principale », la photo du modèle montre cette configuration. Une clé est un modèle ou un
// code d'option, comparé à une suite de mots du libellé sans espaces ni tirets : « IM C2010 » trouve « Ricoh IMC 2010 »
// et « Ricoh IM C2010 », pas « Ricoh IMC 2010A » ; « TA-20 » trouve « TA 20/24' » ; « SR3310 » trouve « FINISSEUR INTERNE SR3310 ».
const compact = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const mots = t => String(t == null ? '' : t).split(/[\s/()[\],;:+*]+/).map(compact).filter(Boolean);
const correspond = (texte, cle) => { const k = compact(cle), m = mots(texte); if (!k) return false;
  for (let i = 0; i < m.length; i++) { let s = ''; for (let j = i; j < m.length && s.length < k.length; j++) { s += m[j]; if (s === k) return true; } }
  return false; };
const PHOTO = /\.(jpe?g|png|webp)$/i, MATERIEL = ['copieur', 'traceur', 'videoprojecteur', 'materiel_occasion'];
const lireManifeste = brut => { let d; try { d = typeof brut === 'string' ? JSON.parse(brut) : brut; } catch (e) { throw new Error('manifeste.json illisible'); }
  if (!d || !Array.isArray(d.photos)) throw new Error('manifeste.json : la liste « photos » manque');
  const photos = [], ecarts = [];
  d.photos.slice(0, 500).forEach((x, i) => { x = x && typeof x === 'object' ? x : {};
    const fichier = String(x.fichier || ''), source = String(x.source || '').trim(), vue = x.vue ? lireVue(x.vue) : null, principale = !vue || x.principale === true;
    const cles = Array.isArray(x.cles) ? x.cles.map(c => String(c).trim()).filter(c => c && c.length <= 60 && compact(c).length >= 3).slice(0, 20) : [];
    if (!PHOTO.test(fichier) || /[\\/]|^\./.test(fichier) || fichier.length > 120) return ecarts.push(`Photo ${i + 1} : nom de fichier refusé`);
    if (x.type !== 'modele' && x.type !== 'option') return ecarts.push(`${fichier} : type « modele » ou « option » attendu`);
    if (!cles.length) return ecarts.push(`${fichier} : aucun modèle ni code d'option`);
    if (!/^https:\/\/[^\s]+$/i.test(source) || source.length > 500) return ecarts.push(`${fichier} : page source https:// manquante`);
    if (x.vue && (x.type !== 'modele' || !vue || (estNue(vue) && !principale))) return ecarts.push(`${fichier} : vue inconnue`);
    photos.push({ fichier, type: x.type, cles, source, vue, principale }); });
  return { photos, ecarts }; };
// Modèle (matériel) ou option : les autres produits (abonnements, services…) n'ont pas de photo.
const genreLigne = r => (r.famille === 'option_copieur' || attrs(r).option === true ? 'option' : MATERIEL.includes(r.famille) ? 'modele' : null);
const memeVue = (v, w) => { const l = lireVue(v); return !!l && cleVue(l) === cleVue(w); };
// Plan : pour chaque photo, son fichier et les produits qu'elle illustre. Une photo déjà en place est gardée, sauf « remplacer ».
const planPhotos = (manifeste, fichiers, lignes, { remplacer = false } = {}) => {
  const parNom = new Map([...(fichiers || [])].filter(f => PHOTO.test(f.name)).map(f => [f.name.toLowerCase(), f]));
  const prods = (lignes || []).filter(r => r && !r.deleted_at && r.actif !== false && String(r.libelle || '').trim() && genreLigne(r));
  const plan = manifeste.photos.map(ph => { const file = parNom.get(ph.fichier.toLowerCase()) || null;
    const cibles = prods.filter(r => genreLigne(r) === ph.type && ph.cles.some(k => correspond(r.libelle, k) || correspond(r.modele, k))).map(r => { const a = attrs(r);
      const deja = ph.principale ? !!(a.image && a.image.chemin) : Array.isArray(a.vues) && a.vues.some(v => memeVue(v, ph.vue));
      return { id: String(r.id), nom: String(r.libelle), deja, garde: deja && !remplacer }; });
    return { ...ph, file, cibles }; });
  const couverts = new Set(plan.filter(x => x.file && x.principale).flatMap(x => x.cibles.map(c => c.id)));
  const sans = prods.filter(r => genreLigne(r) === 'modele' && r.famille !== 'materiel_occasion' && !(attrs(r).image && attrs(r).image.chemin) && !couverts.has(String(r.id))).map(r => String(r.libelle));
  return { lignes: plan, sans, ecarts: manifeste.ecarts || [] }; };
// Envoi : chaque photo est réduite et déposée une fois, puis reliée à ses produits (photo du modèle ou vue d'une configuration).
// Un produit est enregistré une seule fois, quand sa dernière photo est envoyée.
const importerPhotos = async (plan, progres = () => {}) => { const St = window.Store, faits = new Set(), erreurs = [], recues = new Map(); let photos = 0;
  const aFaire = plan.lignes.filter(x => x.file && x.cibles.some(c => !c.garde)), ids = x => x.cibles.filter(c => !c.garde).map(c => c.id), derniere = new Map();
  aFaire.forEach((x, i) => ids(x).forEach(id => derniere.set(id, i)));
  const relier = async id => { const L = recues.get(id), r = St.ligne('catalogue_produits', id); if (!L || !r) return; const att = { ...attrs(r) };
    L.forEach(({ x, chemin, le }) => { if (x.principale) att.image = { chemin, source: x.source, le, ...(x.vue && !estNue(x.vue) ? { vue: x.vue } : {}) };
      else att.vues = [...(Array.isArray(att.vues) ? att.vues.filter(v => v && !memeVue(v, x.vue)) : []), { ...x.vue, chemin, source: x.source, le }]; });
    try { await St.enregistrer('catalogue_produits', { id, attributs: att }); faits.add(id); } catch (e) { erreurs.push(`${String(r.libelle)} : ${e.message || 'photos non reliées'}`); } };
  for (let i = 0; i < aFaire.length; i++) { const x = aFaire[i]; progres(i, aFaire.length, x.fichier);
    try { const b = await preparerPhoto(x.file), chemin = `produits/import/${window.Outils.uuid()}.jpg`, le = window.Outils.jourISO(new Date());
      await window.Supa.deposer(chemin, b, 'image/jpeg', SEAU); photos++;
      ids(x).forEach(id => recues.set(id, [...(recues.get(id) || []), { x, chemin, le }])); }
    catch (e) { erreurs.push(`${x.fichier} : ${e.message || 'non importée'}`); }
    for (const id of ids(x)) if (derniere.get(id) === i) await relier(id); }
  progres(aFaire.length, aFaire.length, '');
  return { photos, produits: faits.size, erreurs }; };
// Nom d'une vue dans la fenêtre d'import : « finisseur interne, 2 magasins papier ».
const nomVue = v => [v.finition ? MODULE[v.finition] : '', v.bacs ? mag(v.bacs) : '', v.grand ? 'magasin grande capacité' : '', v.lateral ? 'magasin latéral' : '', v.socle ? 'socle' : ''].filter(Boolean).join(', ');

// Fenêtre d'import (administrateur) : choix du dossier, aperçu photo par photo, puis envoi. retour() rouvre l'écran d'avant.
const ouvrirImport = ({ retour } = {}) => { const C = window.Copro; if (!C || !C.isAdmin() || C.estDemo()) return;
  let manifeste = null, fichiers = [], plan = null, urls = [], occupe = false;
  const $ = s => document.querySelector(`#imp ${s}`), liberer = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };
  const zone = h => { const z = $('#impz'); if (z) z.innerHTML = h; };
  const hote = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const nbAEnvoyer = () => (plan ? plan.lignes.filter(x => x.file && x.cibles.some(c => !c.garde)).length : 0);
  const afficher = () => { liberer(); const L = plan.lignes, n = nbAEnvoyer(), prods = new Set(L.filter(x => x.file).flatMap(x => x.cibles.filter(c => !c.garde).map(c => c.id))).size;
    const sansProd = L.filter(x => x.file && !x.cibles.length).length, absents = L.filter(x => !x.file).length, gardees = L.filter(x => x.file && x.cibles.length && x.cibles.every(c => c.garde)).length;
    const ligneHTML = x => { const u = x.file ? URL.createObjectURL(x.file) : ''; if (u) urls.push(u);
      const quoi = x.vue && !estNue(x.vue) ? `${x.principale ? 'modèle' : 'vue'} avec ${nomVue(x.vue)}` : x.type === 'option' ? 'option' : 'modèle';
      const cib = !x.file ? 'Fichier absent du dossier' : !x.cibles.length ? `Aucun produit du catalogue ne correspond (${x.cles.join(', ')})`
        : x.cibles.map(c => `${esc(c.nom)}${c.deja ? ` <em>${c.garde ? '(a déjà une photo, gardée)' : '(photo remplacée)'}</em>` : ''}`).join(', ');
      const ok = x.file && x.cibles.some(c => !c.garde);
      return `<li class="imp-i${ok ? '' : ' non'}">${u ? `<img src="${u}" alt="">` : '<span class="imp-vide"></span>'}<div><b>${esc(x.fichier)}</b> <small>${quoi}, ${esc(hote(x.source))}</small><p>${x.file && x.cibles.length ? cib : esc(cib)}</p></div></li>`; };
    zone(`<p class="imp-res"><b>${n} photo${n > 1 ? 's' : ''} à importer</b> pour ${prods} produit${prods > 1 ? 's' : ''} du catalogue.${[sansProd ? `${sansProd} sans produit correspondant` : '', gardees ? `${gardees} déjà en place` : '', absents ? `${absents} absente${absents > 1 ? 's' : ''} du dossier` : ''].filter(Boolean).map(t => ' ' + t + '.').join('')}</p>
      ${plan.ecarts.length ? `<ul class="imp-err">${plan.ecarts.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <ul class="imp-l">${L.map(ligneHTML).join('')}</ul>
      ${plan.sans.length ? `<details class="imp-sans"><summary>${plan.sans.length} modèle${plan.sans.length > 1 ? 's' : ''} du catalogue toujours sans photo</summary><p>${plan.sans.slice(0, 60).map(esc).join(', ')}${plan.sans.length > 60 ? '…' : ''}</p></details>` : ''}`);
    const go = $('#impgo'); if (go) { go.disabled = !n; go.textContent = n ? `Importer ${n} photo${n > 1 ? 's' : ''}` : 'Importer'; } };
  const calculer = () => { if (!manifeste) return; plan = planPhotos(manifeste, fichiers, window.Store.lignes('catalogue_produits'), { remplacer: !!($('#imprempl') || {}).checked }); afficher(); };
  const lire = async liste => { fichiers = [...(liste || [])]; manifeste = null; plan = null; liberer(); const go = $('#impgo'); if (go) go.disabled = true;
    const m = fichiers.find(f => f.name.toLowerCase() === 'manifeste.json');
    if (!m) return zone(`<p class="imp-err">Le dossier choisi n'a pas de fichier manifeste.json.</p>`);
    if (m.size > 1e6) return zone(`<p class="imp-err">manifeste.json trop lourd.</p>`);
    try { manifeste = lireManifeste(await m.text()); } catch (e) { return zone(`<p class="imp-err">${esc(e.message)}</p>`); }
    calculer(); };
  const envoyer = async () => { if (occupe || !plan || !nbAEnvoyer()) return; occupe = true; ['#impgo', '#impdosb', '#impficb', '#imprempl', '#impfermer'].forEach(s => { const b = $(s); if (b) b.disabled = true; });
    const r = await importerPhotos(plan, (i, n, f) => zone(`<p class="imp-res">Envoi ${Math.min(i + 1, n)} sur ${n}${f ? ` : ${esc(f)}` : ''}…</p><progress max="${n}" value="${i}"></progress>`));
    occupe = false; liberer(); const f = $('#impfermer'); if (f) { f.disabled = false; f.focus(); }
    zone(`<p class="imp-res"><b>${r.photos} photo${r.photos > 1 ? 's' : ''} importée${r.photos > 1 ? 's' : ''}</b>, ${r.produits} produit${r.produits > 1 ? 's' : ''} du catalogue mis à jour.</p>${r.erreurs.length ? `<ul class="imp-err">${r.erreurs.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`);
    C.toast(r.erreurs.length ? `${r.erreurs.length} photo${r.erreurs.length > 1 ? 's' : ''} non importée${r.erreurs.length > 1 ? 's' : ''}` : 'Photos importées dans le catalogue'); };
  C.modal(`<div class="imp" id="imp"><h2>Importer des photos du catalogue</h2>
    <p class="sub">Choisissez le dossier préparé : les photos et leur fichier manifeste.json, qui dit à quels modèles et options chacune s'applique et sur quelle page du constructeur elle a été prise.</p>
    <div class="imp-ch"><button class="btn" id="impdosb">${C.icon('upload')}Choisir le dossier</button><button class="btn" id="impficb">Ou choisir les fichiers</button>
      <input type="file" id="impdos" webkitdirectory multiple hidden><input type="file" id="impfic" multiple accept=".json,application/json,image/jpeg,image/png,image/webp" hidden>
      <label class="imp-r"><input type="checkbox" id="imprempl"> Remplacer les photos déjà en place</label></div>
    <div id="impz" aria-live="polite"></div>
    <div class="acts"><button class="btn" id="impfermer">Fermer</button><button class="btn pri" id="impgo" disabled>Importer</button></div></div>`, true);
  const z = document.querySelector('#imp');
  z.addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'impdosb') $('#impdos').click(); if (t.id === 'impficb') $('#impfic').click(); if (t.id === 'impgo') envoyer();
    if (t.id === 'impfermer' && !occupe) { liberer(); if (retour) retour(); else C.close(); } });
  z.addEventListener('change', e => { const t = e.target; if (t.id === 'impdos' || t.id === 'impfic') { lire(t.files); t.value = ''; } if (t.id === 'imprempl') calculer(); });
  return { lire, envoyer }; };

window.Config = { NATURES: NOM_NATURE, natureDe, ordonner, optionsDe, etat, basculer, aucun, normaliser, resume, modulesDe, dessin, lienImage, imageDonnees, remplirImages, imagesPretes, preparerPhoto, deposerPhoto,
  configDe, photoDe, vuesDe, correspond, lireManifeste, planPhotos, importerPhotos, ouvrirImport };
}
