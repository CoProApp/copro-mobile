/* Offres remises au client : un document par métier (copieur, téléphonie, informatique), jamais regroupés, dans la mise
   en page des modèles Word de l'équipe. Ce fichier ne porte que la mise en page : photos, logos, partenaires, références,
   textes et fiches des machines viennent du modèle importé par un administrateur (réglages « offre_modele » et
   « offre_images_N », privés, lus aussi hors connexion). Sans modèle importé, les pages restent neutres.
   Unité : 1 u = 0,4 pt, une page A4 fait 1488 x 2105 u. */
(() => {
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BLEU = '#28467c', VERT = '#5cd49a', BLEU_T = '#284688', VERT_T = '#47b996', GRIS = '#d9d9d9';

// ---------- Les offres ----------
// Chaque métier du simulateur appartient à une seule offre ; l'accès internet et les mobiles vont avec la téléphonie.
const OFFRES = {
  copieur: { nom: 'Offre copieur', court: 'copieur', garde: 'MATERIEL D’IMPRESSION', metiers: ['Copieurs'] },
  telephonie: { nom: 'Offre téléphonie', court: 'téléphonie', garde: 'TÉLÉPHONIE', metiers: ['Téléphonie', 'Internet'] },
  informatique: { nom: 'Offre informatique', court: 'informatique', garde: 'INFORMATIQUE', metiers: ['Informatique'] }
};
const CLES = Object.keys(OFFRES);
const offreDe = metier => CLES.find(k => OFFRES[k].metiers.includes(metier)) || 'copieur';

// ---------- Briques de mise en page ----------
const u = n => `calc(var(--u)*${Math.round(n * 100) / 100})`;
const boite = (x, y, w, h) => `left:${u(x)};top:${u(y)};width:${u(w)};height:${u(h)}`;
// Polices du modèle : [famille, position de la ligne de base sous le milieu de la ligne, en em].
const POL = { ta: ['Tahoma,Verdana,"DejaVu Sans",sans-serif', 0.397], tr: ['"Trebuchet MS","Segoe UI",sans-serif', 0.3585], ve: ['Verdana,Tahoma,"DejaVu Sans",sans-serif', 0.3975],
  sb: ['"Segoe UI Black","Arial Black",Impact,sans-serif', 0.414], ss: ['"Segoe UI Semibold","Segoe UI","Trebuchet MS",sans-serif', 0.414] };
// Largeur d'un texte, en u, mesurée avec la police réellement présente sur l'appareil.
let toile = null; const mesurer = () => (toile = toile || document.createElement('canvas').getContext('2d'));
const plat = h => String(h).replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const large = (t, pt, { p = 'ta', g = 1, e = 0, ws = 0, i = 0 } = {}) => { const c = mesurer(), f = pt * 2.5, s = String(t); c.font = `${i ? 'italic ' : ''}${g === 1 ? 700 : g || 400} 100px ${POL[p][0]}`; return c.measureText(s).width * f / 100 + e * f * s.length + ws * f * (s.split(' ').length - 1); };
// Nombre de lignes d'un texte dans un bloc de largeur w (mêmes options que P).
const lignes = (t, w, pt, { p = 'ta', g = 0, k = 1, e = 0, i = 0 } = {}) => { const o = { p, g, e, i }, max = w / k, esp = large(' ', pt, o); let n = 1, x = 0;
  plat(t).split(/\s+/).filter(Boolean).forEach(m => { const l = large(m, pt, o); if (x && x + esp + l > max) { n++; x = 0; } x += (x ? esp : 0) + l; if (x > max) { n += Math.ceil(x / max) - 1; x = x % max; } }); return n; };
// Une ligne de texte posée sur sa ligne de base y. pt : corps en points ; k : largeur des caractères (« Échelle » de Word) ; l : largeur
// totale visée, en u (remplace k) ; m : largeur à ne pas dépasser ; e, ws : espacement des lettres et des mots, en em ; a : l (x = bord
// gauche), c (x = centre), r (x = bord droit).
const T = (x, y, pt, html, { p = 'ta', g = 1, c = BLEU, k = 1, e = 0, ws = 0, l = 0, m = 0, a = 'l', s = '' } = {}) => {
  if (l || m) { const w = large(plat(html), pt, { p, g, e, ws }) - e * pt * 2.5; if (l && w) k = l / w; if (m && w * k > m) { const r = m / (w * k), rk = Math.max(r, 0.85); k *= rk; pt *= r / rk; } }
  const f = pt * 2.5, tr = a === 'c' ? 'translateX(-50%) ' : a === 'r' ? 'translateX(-100%) ' : ''; k = Math.round(k * 1000) / 1000;
  return `<div class="oft" style="left:${u(x)};top:${u(y - 0.6 * f - POL[p][1] * f)};font:${g === 1 ? 700 : g || 400} ${u(f)}/1.2 ${esc(POL[p][0])};color:${c}${e ? `;letter-spacing:${e}em` : ''}${ws ? `;word-spacing:${ws}em` : ''}${tr || k !== 1 ? `;transform:${tr}scaleX(${k});transform-origin:${a === 'c' ? '50%' : a === 'r' ? '100%' : '0'} 50%` : ''}${s ? ';' + s : ''}">${html}</div>`; };
// Un paragraphe : y = ligne de base de la première ligne ; pas = écart entre deux lignes, en u.
const P = (x, y, w, pt, pas, html, { p = 'ta', g = 0, c = BLEU, k = 1, e = 0, i = 0, s = '' } = {}) => { const f = pt * 2.5;
  return `<div class="ofpp" style="left:${u(x)};top:${u(y - pas / 2 - POL[p][1] * f)};width:${u(w / k)};font:${i ? 'italic ' : ''}${g ? 700 : 400} ${u(f)}/${u(pas)} ${esc(POL[p][0])};color:${c}${e ? `;letter-spacing:${e}em` : ''}${k !== 1 ? `;transform:scaleX(${k});transform-origin:0 0` : ''}${s ? ';' + s : ''}">${html}</div>`; };
const R = (x, y, w, h, c, s = '') => `<div class="ofr" style="${boite(x, y, w, h)};background:${c}${s ? ';' + s : ''}"></div>`;
const I = (src, x, y, w, h, s = '') => (src ? `<img class="ofi" src="${src}" alt="" style="${boite(x, y, w, h)}${s ? ';' + s : ''}">` : '');
// Bas d'image en biais, comme dans le modèle : g et d = hauteur du bord gauche et du bord droit, en % de l'image.
const biais = (g, d) => `clip-path:polygon(0 0,100% 0,100% ${d}%,0 ${g}%)`;
// Photo du haut de page, ou un aplat bleu de même forme tant que le modèle n'est pas importé.
const FOND = 'linear-gradient(115deg,#28467c 0%,#3a62a8 62%,#5c86c9 100%)';
const bandeau = (src, h, g, d, s = '') => (src ? I(src, 0, 0, 1488, h, `object-fit:cover;${biais(g, d)}${s ? ';' + s : ''}`) : R(0, 0, 1488, h, FOND, biais(g, d)));
const page = (nom, contenu) => `<section class="ofp" data-ofp="${nom}">${contenu}</section>`;
// Texte du modèle : {societe} devient le nom de la société, *mots* passe en couleur.
const riche = (t, m, coul) => esc(t).replace(/\{societe\}/g, esc(m.societe || 'notre société')).replace(/\*([^*]+)\*/g, `<b style="color:${coul}">$1</b>`);
const euro = n => `${(Math.round(n * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const jour = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

// ---------- Pages communes ----------
// Le modèle copieur est en Tahoma, celui de la téléphonie en Trebuchet, un peu plus haut dans la page ; l'informatique suit la téléphonie.
const garde = (d, m) => { const cop = d.type === 'copieur', nom = esc(String(d.client).toLocaleUpperCase('fr-FR')), com = esc(String(d.commercial.nom || '').toLocaleUpperCase('fr-FR')), tit = esc(d.garde || OFFRES[d.type].garde), tel = esc(d.commercial.tel || ''), mel = esc(d.commercial.email || '');
  const V = cop ? VERT : VERT_T, o = cop ? {} : { p: 'tr' }, y = cop ? { img: 557, a: 1702, n: 1750, p: 1853, c: 1908, t: 1967, e: 2018, b: 1654 } : { img: 546, a: 1687, n: 1741, p: 1840, c: 1893, t: 1950, e: 2003, b: 1643 }, lien = `<a href="mailto:${mel}">${mel}</a>`;
  return page('garde', `${d.exemple ? `<div class="ofx">Prix du catalogue d'exemple : document de test, à ne pas remettre à un client.</div>` : ''}
    ${cop ? `${T(738.5, 213, 47, 'PROPOSITION', { l: 783, a: 'c' })}${T(736.5, 328, 47, 'COMMERCIALE', { l: 812, a: 'c' })}${T(736.5, 437, 20, tit, { g: 0, c: V, k: 0.95, e: 0.065, m: 1000, a: 'c' })}`
      : `${T(737, 206, 47, 'PROPOSITION', { ...o, e: 0.05, l: 662, a: 'c' })}${T(737, 318, 47, 'COMMERCIALE', { ...o, e: 0.05, l: 708, a: 'c' })}${T(743, 425, 20, tit, { ...o, g: 0, c: V, k: 0.97, e: 0.065, m: 1000, a: 'c' })}`}
    ${m.images.couverture ? I(m.images.couverture, 0, y.img, 1488, 1041, 'object-fit:cover') : `${R(0, y.img, 1488, 1041, FOND)}<div class="ofl" style="${boite(464, y.img + 340, 560, 360)}">${d.logo || ''}</div>`}
    ${T(59, y.a, 20, 'A L’ATTENTION DE :', cop ? { c: V, k: 0.984 } : { ...o, c: V, e: 0.06, l: 461 })}${T(59, y.n, 15, nom, cop ? { c: '#244061', k: 0.95, e: 0.07, m: 860 } : { ...o, k: 0.9, m: 860 })}
    ${T(59, y.p, 20, 'PRÉSENTÉ PAR :', cop ? { c: V, e: 0.006 } : { ...o, c: V, e: 0.05, l: 377 })}${T(59, y.c, 15, com, { ...o, k: cop ? 0.85 : 0.87, m: 860 })}
    ${tel ? T(59, y.t, 15, tel, { ...o, k: 0.95, e: cop ? 0 : 0.03, m: 860 }) : ''}${mel ? T(59, tel ? y.e : y.t, 15, lien, { ...o, c: '#0000ff', k: cop ? 0.95 : 1, m: 860 }) : ''}
    ${cop ? `${R(968, y.b, 446, 374, BLEU)}${T(1182, 1738, 18, `Le ${jour(d.date)}`, { c: '#fff', k: 0.928, a: 'c' })}${R(1046, 1783, 289, 3.5, '#fff')}${T(1188, 1898, 18, 'Valable jusqu’au:', { g: 0, c: '#fff', k: 0.95, e: 0.06, a: 'c' })}${T(1184, 1960, 18, jour(d.validite), { c: '#fff', k: 0.95, e: 0.055, a: 'c' })}`
      : `${R(968, y.b, 482, 374, BLEU)}${T(1193, 1723, 18, `Le ${jour(d.date)}`, { ...o, c: '#fff', e: 0.055, l: 290, a: 'c' })}${R(1053, 1772, 312, 4, '#fff')}${T(1206, 1880, 18, 'Valable jusqu’au :', { ...o, g: 0, c: '#fff', e: 0.07, l: 388, a: 'c' })}${T(1203, 1939, 18, jour(d.validite), { ...o, c: '#fff', e: 0.055, l: 252, a: 'c' })}`}`); };
const EPINGLE = (x, y) => `<svg class="ofi" viewBox="0 0 47 72" style="${boite(x, y, 47, 72)}"><path fill="#fff" fill-rule="evenodd" d="M23.5 0C10.5 0 0 10.5 0 23.5 0 41 23.5 72 23.5 72S47 41 47 23.5C47 10.500 36.500 0 23.500 0Zm0 12a12 12 0 1 1 0 24 12 12 0 0 1 0-24Z"/></svg>`;
const entreprise = (d, m) => { if (!m.entreprise.length) return ''; const cop = d.type === 'copieur', dy = cop ? 12 : 0, n = m.entreprise.length, corpsTxt = { p: 'tr', g: 1, i: cop ? 1 : 0, k: cop ? 0.965 : 0.95 };
  const long = m.entreprise.reduce((t, x) => t + lignes(x.replace(/\{societe\}/g, m.societe || 'notre société'), 1303, 10, corpsTxt), 0) + n - 1, o = cop ? {} : { p: 'tr' };
  // Quatre courts paragraphes dans le modèle (10 lignes) ; un texte plus long se resserre pour tenir au-dessus des agences.
  const pas = long <= 10 ? 35.5 : Math.max(20, 355 / long), pt = Math.min(10, pas / 3.55);
  const nom = m.societe ? esc(m.societe) : '', vert = t => { const h = riche(t, m, VERT); return nom ? h.split(nom).join(`<b style="color:${VERT}">${nom}</b>`) : h; };
  return page('entreprise', `${bandeau(m.images.equipe, 788, 84.1, 100)}${R(0, 344, 149, 446, BLEU)}
    ${T(743.5, 841, 33, 'PRÉSENTATION DE', { g: 0, e: 0.061, a: 'c' })}${T(741.5, cop ? 944 : 936, 44.5, 'NOTRE ENTREPRISE', { ...o, c: VERT, l: cop ? 1072 : 965, e: 0.05, ws: 0.2, a: 'c' })}
    ${P(77, (cop ? 1056 : 1050), 1303, pt, pas, m.entreprise.map(t => `<p style="margin:0 0 ${u(pas)}">${vert(t).replace(/\n/g, '<br>')}</p>`).join(''), { ...corpsTxt, c: '#043238', s: 'text-align:justify' })}
    ${m.agences.length ? `${R(193, 1424 + dy, 1076, 628, BLEU)}${T(cop ? 733.5 : 719, cop ? 1515.5 : 1501, 14, 'NOS AGENCES ET NOTRE COUVERTURE GEOGRAPHIQUE', { ...o, g: 0, c: '#fff', e: 0.045, l: cop ? 966 : 933, a: 'c' })}${I(m.images.carte, 845, 1577 + dy, 381, 448, 'object-fit:contain')}
    ${m.agences.map((a, i) => { const y = (cop ? 1720 : 1701) + i * (cop ? 204 : 206); return `${EPINGLE(cop ? 268 : 271, 1685 + dy + i * 203)}${a.lignes.map((l, j) => T(343, y + j * (cop ? 49 : 50), 14, esc(l), { ...o, g: 0, c: '#fff', k: 0.95, m: 480 })).join('')}
      ${a.vers && m.images.carte ? `${R(a.de || 700, a.vers[1] + dy - 1.7, a.vers[0] - 8 - (a.de || 700), 3.5, '#fff')}<div class="ofr" style="${boite(a.vers[0] - 6, a.vers[1] + dy - 6, 12, 12)};border:${u(3)} solid #fff;transform:rotate(45deg)"></div>` : ''}`; }).join('')}` : ''}`); };

const partenaires = (d, m) => { const p = m.partenaires; if (!p || !(m.images.partenaire_haut || m.images.partenaire_bas)) return ''; const dy = d.type === 'copieur' ? 0 : -12;
  const club = (x, b, o, pts) => (o && o.lignes || []).map((l, i) => T(x, b[i] != null ? b[i] : b[b.length - 1] + 80 * (i - b.length + 1), pts[i] || pts[pts.length - 1], esc(l), { p: 'sb', g: 900, c: '#fff', a: 'c', m: 410 })).join('');
  const haut = p.haut || {}, bas = p.bas || {}, logo = m.images.partenaire_societe || '';
  return page('partenaires', `<div class="ofr" style="${boite(0, 0, 1488, 663)};clip-path:polygon(0 0,100% 0,100% 100%,92.5% 100%,0 89.8%);overflow:hidden">${I(m.images.partenaire_haut, -208, 0, 1264, 674)}${R(1054, 0, 434, 663, haut.couleur || '#3bde2e')}${club(1271, [225, 360, 439, 519], haut, [28, 22])}</div>
    ${R(411.5, 800 + dy, 2, 502, '#000')}${R(1109.5, 800 + dy, 2, 502, '#000')}${I(m.images.partenaire_bas_logo, 53, 876 + dy, 300, 300, 'object-fit:contain')}${logo ? I(logo, 431, 800 + dy, 638, 448, 'object-fit:contain') : `<div class="ofl" style="${boite(470, 850 + dy, 580, 330)}">${d.logo || ''}</div>`}${I(m.images.partenaire_haut_logo, 1163, 885 + dy, 279, 279, 'object-fit:contain')}
    ${T(758, 1231 + dy, 11, esc(p.titre || 'PARTENAIRE OFFICIEL'), { p: 'ss', g: 600, c: '#000', e: 0.54, a: 'c', m: 660 })}${p.saison ? T(756, 1285 + dy, 11, esc(p.saison), { p: 'ss', g: 600, c: '#000', e: 0.25, a: 'c', m: 660 }) : ''}
    <div class="ofr" style="${boite(0, 1466 + dy, 1488, 639 - dy)};clip-path:polygon(0 0,100% 10.7%,100% 100%,0 100%);overflow:hidden">${I(m.images.partenaire_bas, 429, dy ? -71 : -34, 1060, 706)}${R(0, 0, 432, 639 - dy, bas.couleur || '#c00000')}${club(206, [194, 345, 496], bas, [28])}</div>`); };

const references = (d, m) => { if (!m.references.length) return ''; const cop = d.type === 'copieur', y = v => (cop ? v : v - 34 - (v - 915) * 0.0163);
  return page('references', `${bandeau(m.images.references, 690, cop ? 83 : 84.8, cop ? 97.5 : 99, 'object-position:100% 0')}${R(cop ? 2 : 0, cop ? 263 : 239, 149, 446, VERT)}${cop ? T(746.5, 804, 33, 'QUELQUES REFERENCES CLIENTS', { g: 0, c: '#365f91', a: 'c', l: 1256 }) : T(717, 776, 33, 'QUELQUES REFERENCES CLIENTS', { p: 'tr', g: 0, c: '#365f91', a: 'c', l: 1194 })}
    ${m.references.map(r => I(m.images[r.image], r.x, y(r.y), r.w, r.h, 'object-fit:contain')).join('')}${m.avis.length ? R(321, cop ? 1729 : 1682, 823, 2.5, '#4a7ebb') : ''}${m.avis.map(r => I(m.images[r.image], r.x, y(r.y), r.w, r.h, 'object-fit:contain')).join('')}`); };

// Une pastille ronde et son icône (copieur : bleue ; téléphonie : verte), avec une coche tant qu'il n'y a pas d'icône.
const pastille = (x, y, fond, src, o = {}) => { const t = o.taille || 122;
  return `${R(x - 106, y - 106, 212, 212, fond, 'border-radius:50%')}${src ? I(src, x - t / 2 + (o.dx || 0), y - t / 2 + (o.dy || 0), t, t, 'object-fit:contain') : `<svg class="ofi" viewBox="0 0 24 24" style="${boite(x - 50, y - 50, 100, 100)}"><path d="M4 12.5l5.200 5.200L20 7" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/></svg>`}`; };
const pointilles = (x, y0, y1, c) => `<svg class="ofi" viewBox="0 0 4 ${Math.round(y1 - y0)}" preserveAspectRatio="none" style="${boite(x - 2, y0, 4, Math.round(y1 - y0))}"><path d="M2 0V${Math.round(y1 - y0)}" stroke="${c}" stroke-width="4" stroke-dasharray="10 5"/></svg>`;
const entretien = (d, m) => { const L = m.entretien; if (!d.entretien || !L.length) return ''; const y0 = 545, pas = 275.5;
  return page('entretien', `${T(738.5, 160, 30, 'CONTRAT D’ENTRETIEN PREMIUM', { e: 0.034, l: 1228, a: 'c' })}${T(732, 237, 20, '(inclus dans votre offre)', { e: 0.06, l: 616, a: 'c' })}
    ${L.length > 1 ? pointilles(256, y0 + 100, y0 + pas * (L.length - 1) - 100, VERT) : ''}
    ${I(m.images.entretien_gauche, 0, 1787, 630, 372, 'object-fit:contain;object-position:0 0')}${I(m.images.entretien_droite, 624, 1694, 864, 486, 'object-fit:contain;object-position:100% 0')}
    ${L.map((x, i) => { const y = y0 + i * pas; return `${pastille(254.5, y, BLEU, m.images[x.icone], x)}${T(423, y - 50, 15, esc(x.titre), { c: VERT, k: 0.95, e: 0.025, l: x.largeur, m: 1000 })}${P(423, y + 10 + x.ty, 956, 12, 41, x.lignes.map(l => riche(l, m, VERT)).join('<br>'), { g: 1, k: 0.9, e: 0.018 })}`; }).join('')}`); };

// ---------- Copieur : une page par machine, puis le budget ----------
const PUCE = { g: 0, e: 0.018, k: 0.98 };
const puce = (x, y) => `<div class="ofr" style="${boite(x, y - 12.5, 8, 8)};background:${BLEU};transform:rotate(45deg)"></div>`;
// Colonne de droite : la photo (x.photo, celle du catalogue pour la configuration vendue, remplie après coup ; celle de la
// fiche en attendant, ou à défaut), puis les équipements choisis. x.dessin : la démonstration seulement.
const visuelMachine = (m, x) => { const f = x.fiche || {}, secours = f.photo && m.images[f.photo] || '', brut = (x.config || []).map(t => ({ t, n: lignes(t, 430, 11, PUCE) })), nb = brut.reduce((t, l) => t + l.n, 0);
  const pas = 34 * Math.max(0.7, Math.min(1, 12 / Math.max(1, nb))), hc = nb ? 62 + nb * pas : 0, image = x.photo || secours || x.dessin, leg = image && x.approche ? 34 : 0, h = Math.min(nb ? 640 : 760, 2060 - 1120 - hc - leg - (nb ? 40 : 0));
  // Liste longue : lettres plus petites, donc des lignes à recompter.
  const corps = 11 * Math.min(1, pas / 31), conf = corps < 11 ? brut.map(l => ({ t: l.t, n: lignes(l.t, 430, corps, PUCE) })) : brut;
  const c = !x.photo && secours && !nb && f.cadre, photo = !image ? '' : c ? I(secours, c.x, c.y, c.w, c.h, 'object-fit:contain')
    : `<div class="ofm" style="${boite(930, 1120, 470, h)}">${x.photo || ''}${secours ? `<img class="mc" src="${secours}" alt="">` : x.photo ? '' : x.dessin}</div>`;
  let y = image ? 1120 + h + leg + 48 : 1185; const t = nb ? T(930, y, 15, 'VOTRE CONFIGURATION', { c: VERT, k: 0.95, e: 0.045, m: 470 }) : ''; y += 48;
  return `${photo}${leg ? T(1165, 1120 + h + 24, 7.5, 'Photo non contractuelle', { g: 0, c: '#7d848c', a: 'c' }) : ''}${t}${conf.map(l => { const b = `${puce(940, y)}${P(966, y, 430, corps, pas, esc(l.t), PUCE)}`; y += l.n * pas; return b; }).join('')}`; };
const materiel = (d, m, x) => { const f = x.fiche || {}, perso = f.haut && m.images[f.haut], hh = perso && f.haut_h ? f.haut_h : 731; let y = 1185;
  const titre = `${x.q > 1 ? x.q + ' x ' : ''}${f.titre || x.nom}`.toLocaleUpperCase('fr-FR'), nl = l => lignes(l, 690, 11, PUCE);
  // Fiche plus longue que celle du modèle : l'interligne se resserre pour rester sur la page.
  const sect = x.sections.filter(s => s.lignes.length), n = sect.reduce((t, s) => t + s.lignes.reduce((a, l) => a + nl(l), 0), 0), pas = 37.5 * Math.max(0.6, Math.min(1, (2050 - 1140 - sect.length * 135) / Math.max(1, n * 37.5)));
  const corps = sect.map(s => { const t = T(152, y, 23, esc(s.titre), { c: VERT, k: 0.95, e: 0.045, m: 700 }); let z = y + 55;
    const l = s.lignes.map(q => { const b = `${puce(164.5, z)}${P(196, z, 690, 11 * Math.min(1, pas / 33), pas, esc(q), PUCE)}`; z += nl(q) * pas; return b; }).join('');
    y = z + 89; return t + l; }).join('');

  return page('materiel', `${perso ? bandeau(perso, hh, f.haut_g || 81.6, 100) : (m.images.materiel_haut ? I(m.images.materiel_haut, 0, -28, 1488, 731, `object-fit:cover;object-position:100% 50%;${biais(80.4, 99.9)}`) : bandeau('', 703, 81.6, 100))}${perso ? R(0, 370, 149, 446, VERT) : R(0, 259, 143, 446, VERT)}${T(746, 898, 30, 'MATERIEL PROPOSÉ', { e: 0.02, l: 748, a: 'c' })}
    ${T(748, 970, 19, `<span class="ofs">${esc(titre)}</span>`, { k: 0.86, e: 0.055, m: 1180, a: 'c' })}${corps}${visuelMachine(m, x)}`)
    + (f.suite && f.suite.length && f.suite.some(z => m.images[z.image]) ? page('suite', f.suite.map(z => I(m.images[z.image], z.x, z.y, z.w, z.h, 'object-fit:contain')).join('')) : ''); };

// Budget : des blocs posés l'un sous l'autre ; ce qui ne tient pas passe sur une page « suite ».
const paginer = (blocs, { y0, y1, suite = 200 }) => { const pages = [[]]; let y = y0;
  blocs.forEach((b, i) => { // un bandeau ne reste jamais seul en bas de page
    const besoin = b.h + (b.tete && blocs[i + 1] ? blocs[i + 1].avant + blocs[i + 1].h : 0), avant = pages[pages.length - 1].length ? b.avant : 0;
    if (y + avant + besoin > y1 && pages[pages.length - 1].length) { pages.push([]); y = suite; } else y += avant;
    pages[pages.length - 1].push(b.html(y)); y += b.h; });
  return pages; };
// Petit débordement : le tableau remonte sous le titre et resserre ses espaces, pour rester sur une page comme le modèle.
const serrer = (bl, o) => { const gris = bl.slice(1).reduce((a, b) => a + b.avant, 0), trop = o.y0 + gris + bl.reduce((a, b) => a + b.h, 0) - o.y1, monte = Math.min(Math.max(0, trop), o.jeu), reste = trop - monte;
  return trop <= 0 || reste > gris * 0.55 ? [bl, o] : [bl.map(b => ({ ...b, avant: b.avant * (1 - reste / (gris || 1)) })), { ...o, y0: o.y0 - monte }]; };
const budgetPages = (d, m, blocs, o) => paginer(...serrer(blocs, o)).map((p, i) => page('budget', (i ? T(743, 120, 24, 'BUDGET PROPOSÉ (SUITE)', { g: 0, c: o.vert, e: 0.046, a: 'c' })
  : `${bandeau(m.images.budget, 788, 85.3, 100)}${R(0, 344, 149, 446, VERT)}${T(743, 880, 33, 'BUDGET PROPOSÉ', { g: 0, c: o.vert, e: 0.046, a: 'c' })}`) + p.join(''))).join('');
const surligne = t => `<mark>${t}</mark>`;
const rachatTxt = (d, m) => (d.rachat || []).map(r => `${esc(m.societe || 'Notre société')} ${esc(r)}`);

const budgetCopieur = (d, m) => { const N = '#1f1f1f', b = d.budget, V = { p: 've', c: N, k: 0.945 }, bl = [], DET = { c: '#000' }, CON = { p: 've', g: 1, k: 0.945 };
  const bande = (t, avant = 23, x = 89, o = { e: 0.17, k: 0.87 }, prix = true) => bl.push({ tete: true, avant, h: 89, html: y => `${R(x, y, 1309, 89, BLEU)}${T(x + 45, y + 55, 12, esc(t), { c: '#fff', ...o })}${prix ? T(1341, y + 56, 12, 'PRIX HT', { c: '#fff', e: 0.1, l: 137, a: 'r' }) : ''}` });
  if (b.materiel.length) { bande('MATERIEL', 0, 97);
    b.materiel.forEach((x, i) => { const det = x.details.map(t => ({ t, n: lignes(t, 1010, 9, DET) })), hd = det.reduce((a, z) => a + z.n * 33, 0), h = Math.max(i ? 77 : 148, 50 + hd + 18);
      bl.push({ avant: i ? 23 : 14, h, html: y => { let z = y + 66; return `${R(91, y, 1306, h, GRIS)}${T(101, y + 33, 10, esc(x.t), { ...V, m: 1000 })}${x.prix ? T(1340, y + 42, 10, esc(x.prix), { ...V, a: 'r' }) : ''}${det.map(k => { const s = P(115, z, 1010, 9, 33, esc(k.t), DET); z += k.n * 33; return s; }).join('')}`; } }); }); }
  if (b.entretien.length) { bande('CONTRAT D’ENTRETIEN', b.materiel.length ? 23 : 0, 89, { e: 0.17, k: 0.875 });
    b.entretien.forEach((x, i) => { if (!x.details.length) { bl.push({ avant: i ? 23 : 16, h: 77, html: y => `${R(89, y, 1309, 77, GRIS)}${T(134, y + 48, 10, esc(x.t), { ...V, k: 0.955, m: 860 })}${T(1355, y + 48, 10, esc(x.prix), { p: 've', c: '#000', a: 'r' })}` }); return; }
      const h = Math.max(120, 103 + x.details.length * 37); bl.push({ avant: i ? 24 : 16, h, html: y => `${R(91, y, 1306, h, GRIS)}${T(130, y + 66, 10, esc(x.t), { ...V, m: 820 })}${T(1378, y + 74, 10, esc(x.prix), { p: 've', c: N, a: 'r' })}
        ${x.details.map((t, j) => T(130, y + 100 + j * 37, 9, `<span class="ofb"></span>${esc(t)}`, { p: 've', g: 0, c: N, k: 0.95, e: 0.04, m: 1180 })).join('')}` }); }); }
  bande('CONDITIONS CONTRACTUELLES', bl.length ? 24 : 0, 89, { k: 0.9 }, false);
  const cond = [...b.conditions.map(x => ({ h: `<b>${esc(x.t)}${x.v ? ' : ' : ''}</b>${esc(x.v || '')}`, n: lignes(`${x.t} : ${x.v || ''}`, 1285, 10, { ...CON, g: x.v ? 0 : 1 }) })), ...rachatTxt(d, m).map(t => ({ h: surligne(`<b>${t}</b>`), n: lignes(t, 1285, 10, CON) }))], hc = cond.reduce((a, x) => a + x.n * 35, 0) + 12;
  if (cond.length) bl.push({ avant: 19, h: hc, html: y => `${R(90, y, 1308, hc, GRIS)}${P(91, y + 26, 1285, 10, 35, cond.map(x => x.h).join('<br>'), { p: 've', c: N, k: 0.945 })}` });
  return budgetPages(d, m, bl, { y0: b.materiel.length ? 1027 : 1004, y1: 2085, jeu: 85, vert: VERT }); };

// ---------- Téléphonie et informatique : services, solution, budget au mois ----------
const services = (d, m) => { const tel = d.type === 'telephonie', L = tel ? m.services : m.services_informatique; if (!L.length) return ''; const pas = L.length > 4 ? 1187 / (L.length - 1) : 376;
  return page('services', `${T(118, 126, 20, tel ? 'NOS SERVICES DE COMMUNICATIONS' : 'NOS SERVICES INFORMATIQUES', { p: 'tr', c: VERT_T, e: 0.003 })}${L.length > 1 ? pointilles(257, 435, 335 + pas * (L.length - 1) - 100, BLEU) : ''}
    ${L.map((x, i) => { const y = 335 + i * pas, n = x.lignes.length; return `${pastille(257, y, VERT, m.images[x.icone], { ...x, taille: x.taille || 148 })}${P(424 + x.tx, y + 12 - (n - 1) * 17.5 + x.ty, 1010, 12, 35, x.lignes.map(l => riche(l, m, VERT_T)).join('<br>'), { p: 'tr', c: BLEU_T })}`; }).join('')}
    ${tel ? I(m.images.services_bas, 0, 1710, 1488, 395, 'object-fit:cover') : ''}`); };

const solution = (d, m) => { if (!d.solution.length) return ''; const W = x => (x.image ? 1050 : 1270), TI = { p: 'tr', g: 1 }, DE = { p: 'tr' };
  const L = d.solution.map(x => { const det = x.details.slice(0, 6), n = lignes(`${x.q ? x.q + 'x ' : ''}${x.t}`, W(x), 14, TI) + det.reduce((t, z) => t + lignes('-' + z, W(x), 14, DE), 0); return { ...x, details: det, n, h: Math.max(153, n * 40.6 + (n > 2 ? 87 : 79)) }; });
  // Photo du bas de page : seulement si tout le tableau tient au-dessus ; sinon le tableau prend la page, puis une page « suite ».
  const tot = L.reduce((t, x) => t + x.h, 0), bas = m.images.solution_bas && d.type === 'telephonie' && tot <= 1392, pages = [[]]; let y = 249;
  L.forEach(x => { if (y + x.h > (bas ? 1645 : 2050) && pages[pages.length - 1].length) { pages.push([]); y = 249; } pages[pages.length - 1].push({ ...x, y }); y += x.h; });
  return pages.map((p, i) => { const fin = p[p.length - 1].y + p[p.length - 1].h;
    return page('solution', `${T(91, 130, 20, `VOTRE SOLUTION${i ? ' (SUITE)' : ''}`, { p: 'tr', c: VERT_T })}${R(90, 187, 1309, 59, BLEU_T, `border:${u(3)} solid #0070c0;border-bottom:0`)}${T(106, 228, 16, esc(d.titreSolution), { p: 'tr', g: 0, c: '#fff', m: 1260 })}
      <div class="ofr" style="${boite(89, 246, 1310, fin - 246)};border:${u(5)} solid ${BLEU_T}"></div>
      ${p.map((x, j) => `${j ? R(91, x.y - 2.5, 1306, 5, BLEU_T) : ''}${P(106, x.y + (x.n > 1 ? 76 : x.h / 2 + 3), W(x), 14, 40.6, `<b>${x.q ? `${x.q}x ` : ''}${esc(x.t)}</b>${x.details.map(t => `<br>-${esc(t)}`).join('')}`, { p: 'tr', c: '#808080' })}
        ${x.image ? `<div class="ofm" style="${boite(1190, x.y + 12 + (x.h > 200 ? 25 : 0), 200, Math.min(170, x.h - 24))}">${x.image}</div>` : ''}`).join('')}${bas && i === pages.length - 1 ? I(m.images.solution_bas, 385, 1675, 713, 389, 'object-fit:contain') : ''}`); }).join(''); };

const budgetMois = (d, m) => { const bl = [], N = '#000', X = { p: 'tr', g: 0, c: N }, b = d.budget, GR = { p: 'tr', g: 1 }, NO = { p: 'tr' };
  const bande = (t, prix, h, avant = 19) => bl.push({ tete: true, avant, h, html: y => `${R(107, y, 1265, h, BLEU_T)}${T(120, y + 26, 11, esc(t), { p: 'tr', g: 0, c: '#fff' })}${prix ? T(1358, y + 26, 11, esc(prix), { p: 'tr', g: 0, c: '#fff', a: 'r' }) : ''}` });
  b.sections.forEach((s, i) => { bande(s.titre, s.prix, i ? 56 : 52, i ? 19 : 0);
    s.blocs.forEach((g, j) => { const seul = g.length === 1, L = g.map(x => ({ ...x, nt: lignes(x.t, 1060, 10, NO), nd: x.details.reduce((a, t) => a + lignes('-' + t, 1060, 8, NO), 0) }));
      const h = Math.max(!i && !j ? 94 : 44, L.reduce((a, x) => a + (seul ? 28 + (x.nt - 1) * 29 + x.nd * 24 + (x.nd ? 9 : 16) : 44 + (x.nt - 1) * 29 + x.nd * 24), 0));
      bl.push({ avant: 19, h, html: y => { let z = y + 22.5; return R(107, y, 1265, h, GRIS) + L.map(x => { const r = `${P(120, z, 1060, 10, 29, esc(x.t), { p: 'tr', c: N })}${x.prix ? T(1358, z, 10, esc(x.prix), { ...X, a: 'r' }) : ''}${x.nd ? P(120, z + (x.nt - 1) * 29 + 25, 1060, 8, 24, x.details.map(t => `-${esc(t)}`).join('<br>'), { p: 'tr', c: N }) : ''}`; z += 44 + (x.nt - 1) * 29 + x.nd * 24; return r; }).join(''); } }); }); });
  const cond = [...b.conditions.map(x => ({ h: `<b>${esc(x.t)}</b>${x.v ? ` : ${esc(x.v)}` : ''}`, n: lignes(`${x.t}${x.v ? ` : ${x.v}` : ''}`, 1230, 10, GR) })), ...rachatTxt(d, m).map(t => ({ h: surligne(`<b>${t}</b>`), n: lignes(t, 1230, 10, GR) }))], hc = cond.reduce((a, x) => a + 44 + (x.n - 1) * 29, 0);
  if (cond.length) { bande('CONDITIONS CONTRACTUELLES', '', 65, bl.length ? 19 : 0);
    bl.push({ avant: 18, h: hc, html: y => { let z = y + 24; return R(107, y, 1265, hc, GRIS) + cond.map(x => { const r = P(120, z, 1230, 10, 29, x.h, { p: 'tr', c: N }); z += 44 + (x.n - 1) * 29; return r; }).join(''); } }); }
  return budgetPages(d, m, bl, { y0: 974, y1: 2085, jeu: 34, vert: VERT_T }); };

// ---------- Le document ----------
// d : { type, client, commercial: { nom, tel, email }, date, validite, logo (HTML), exemple, entretien (oui / non), machines, solution,
//   titreSolution, budget, rachat: [phrases] } ; m : le modèle (modele()).
const corps = { copieur: (d, m) => entretien(d, m) + d.machines.map(x => materiel(d, m, x)).join('') + budgetCopieur(d, m),
  telephonie: (d, m) => services(d, m) + solution(d, m) + budgetMois(d, m), informatique: (d, m) => services(d, m) + solution(d, m) + budgetMois(d, m) };
const html = (d, m = modele()) => `<div class="paper ofd" data-of="${d.type}">${garde(d, m)}${entreprise(d, m)}${partenaires(d, m)}${references(d, m)}${corps[d.type](d, m)}</div>`;

// ---------- Le modèle de l'équipe (réglages privés) ----------
const IMG = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/, IMG_MAX = 400000, LOT_MAX = 380000, LOTS_MAX = 30, NOM = /^[a-z0-9_]{1,40}$/;
const objet = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), liste = v => (Array.isArray(v) ? v : []);
const txt = (v, n = 200) => String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n), nb = (v, min, max, d = 0) => { const n = Number(v); return v != null && Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : d; };
const cle = v => (NOM.test(String(v || '')) ? String(v) : ''), coul = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : '');
const cadre = r => ({ image: cle(r.image), x: nb(r.x, -600, 1488), y: nb(r.y, -600, 2105), w: nb(r.w, 1, 1600, 200), h: nb(r.h, 1, 2105, 100) });
const textes = (v, n, l = 300) => liste(v).map(x => txt(x, l)).filter(Boolean).slice(0, n);
const bloc = x => ({ titre: txt(x.titre, 60), icone: cle(x.icone), lignes: textes(x.lignes, 6), ...(x.taille ? { taille: nb(x.taille, 40, 200, 122) } : {}), dx: nb(x.dx, -60, 60), dy: nb(x.dy, -60, 60), tx: nb(x.tx, -60, 60), ty: nb(x.ty, -60, 60), largeur: nb(x.largeur, 0, 1000) });
const clesDe = v => liste(v).map(c => txt(c, 60)).filter(Boolean).slice(0, 20);
// Contrôle du modèle : seuls les champs connus passent, avec des tailles bornées ; tout le texte est échappé à l'affichage.
const lireModele = brut => { const b = objet(brut), p = objet(b.partenaires), club = o => ({ lignes: textes(objet(o).lignes, 4, 30), couleur: coul(objet(o).couleur) });
  return { nom: txt(b.nom, 80), entreprise: textes(b.entreprise, 8, 900), agences: liste(b.agences).map(objet).map(a => ({ lignes: textes(a.lignes, 2, 60), ...(liste(a.vers).length === 2 ? { vers: a.vers.map(n => nb(n, 0, 2105)), de: nb(a.de, 0, 1488, 700) } : {}) })).filter(a => a.lignes.length).slice(0, 2),
    partenaires: b.partenaires ? { titre: txt(p.titre, 40), saison: txt(p.saison, 40), haut: club(p.haut), bas: club(p.bas) } : null,
    references: liste(b.references).map(objet).map(cadre).filter(r => r.image).slice(0, 30), avis: liste(b.avis).map(objet).map(cadre).filter(r => r.image).slice(0, 4),
    entretien: liste(b.entretien).map(objet).map(bloc).filter(x => x.titre).slice(0, 5), services: liste(b.services).map(objet).map(bloc).filter(x => x.lignes.length).slice(0, 5), services_informatique: liste(b.services_informatique).map(objet).map(bloc).filter(x => x.lignes.length).slice(0, 5),
    visuels: liste(b.visuels).map(objet).map(v => ({ cles: clesDe(v.cles), image: cle(v.image) })).filter(v => v.image && v.cles.length).slice(0, 60),
    fiches: liste(b.fiches).map(objet).map(f => ({ cles: clesDe(f.cles), titre: txt(f.titre, 60), photo: cle(f.photo), haut: cle(f.haut), haut_h: nb(f.haut_h, 400, 800, 0), haut_g: nb(f.haut_g, 50, 100, 0), ...(f.cadre ? { cadre: cadre(objet(f.cadre)) } : {}),
      sections: liste(f.sections).map(objet).map(s => ({ titre: txt(s.titre, 30), lignes: textes(s.lignes, 8, 90) })).filter(s => s.titre && s.lignes.length).slice(0, 4), suite: liste(f.suite).map(objet).map(cadre).filter(z => z.image).slice(0, 6) })).filter(f => f.cles.length).slice(0, 200) }; };
// Textes de repli, sans engagement ni marque : remplacés par ceux du modèle importé.
const REPLI = { entretien: [{ titre: 'CONSOMMABLES', lignes: ['Envoi automatique pendant toute la durée du contrat'] }, { titre: 'PIÈCES DÉTACHÉES', lignes: ['Pièces comprises dans le contrat'] }, { titre: 'INTERVENTIONS SUR SITE', lignes: ['Intervention de nos techniciens'] },
  { titre: 'PRISE EN MAIN À DISTANCE', lignes: ['Assistance à distance'] }, { titre: 'RELEVÉ AUTOMATIQUE DES COMPTEURS', lignes: ['Suivi de votre volume d’impression'] }],
  services: [{ lignes: ['*Accès internet* : fibre et lien de secours'] }, { lignes: ['*Téléphonie fixe* adaptée à votre organisation'] }, { lignes: ['*Abonnements mobiles* : appels, SMS et données'] }, { lignes: ['*Softphonie* : votre ligne fixe sur ordinateur et smartphone'] }] };
const St = () => window.Store, reglage = k => { try { const s = St(), l = s && s.pret ? s.ligne('parametres', k) : null; return l && !l.deleted_at ? l.valeur : null; } catch (e) { return null; } };
let memo = null;
const modele = () => { const C = window.Copro, soc = C && C.societe ? C.societe() : {}, v = reglage('offre_modele'), present = !!(v && Array.isArray(v.lots)), lots = present ? v.lots.slice(0, LOTS_MAX).map(k => (/^offre_images_\d{1,2}$/.test(k) ? reglage(k) : null)) : [];
  if (memo && memo.v === v && memo.nom === soc.nom && memo.pres === soc.presentation && memo.lots.length === lots.length && memo.lots.every((x, i) => x === lots[i])) return memo.m;
  const r = lireModele(present ? v : {}), images = {};
  lots.forEach(l => Object.entries(objet(objet(l).images)).forEach(([k, d]) => { if (NOM.test(k) && typeof d === 'string' && d.length <= IMG_MAX && IMG.test(d)) images[k] = d; }));
  const m = { ...r, importe: present, le: present ? txt(v.le, 30) : '', images, societe: soc.nom || '' };
  // Présentation : celle du modèle, sinon celle réglée dans « Société et offres ».
  if (!m.entreprise.length && soc.presentation) m.entreprise = String(soc.presentation).split(/\n{2,}/).map(t => t.trim()).filter(Boolean);
  if (!m.agences.length && soc.adresse) m.agences = [{ lignes: [soc.adresse, [soc.cp, soc.ville].filter(Boolean).join(' ')].filter(Boolean) }];
  if (!m.entretien.length) m.entretien = REPLI.entretien.map(bloc); if (!m.services.length) m.services = REPLI.services.map(bloc);
  memo = { v, lots, nom: soc.nom, pres: soc.presentation, m }; return m; };

// Fiche d'une machine et visuel d'un équipement : reconnus par le modèle ou par des mots du libellé (même règle que les photos).
const ficheDe = (nom, m = modele()) => m.fiches.find(f => f.cles.some(k => window.Config.correspond(nom, k))) || null;
const norme = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const visuelDe = (nom, m = modele()) => { const t = norme(nom), v = m.visuels.find(x => x.cles.some(k => norme(k).split(/\s+/).every(w => t.includes(w)))); return v ? m.images[v.image] || '' : ''; };

// ---------- Import du modèle (administrateur) ----------
// Un dossier préparé : modele-offre.json, { nom, images: { cle: 'fichier.jpg' }, entreprise: [...], ... }, et ses images.
const lireFichier = brut => { let b; try { b = typeof brut === 'string' ? JSON.parse(brut) : brut; } catch (e) { throw new Error('modele-offre.json illisible'); }
  if (!b || typeof b !== 'object' || !b.images || typeof b.images !== 'object') throw new Error('modele-offre.json : la liste « images » manque');
  const images = [], ecarts = [];
  Object.entries(b.images).slice(0, 150).forEach(([k, f]) => { if (!NOM.test(k) || typeof f !== 'string' || !/^[^\\/.][^\\/]{0,118}\.(jpe?g|png|webp)$/i.test(f)) ecarts.push(`${txt(k, 40)} : nom d'image refusé`); else images.push({ cle: k, fichier: f }); });
  const m = lireModele(b), citees = [...m.references, ...m.avis, ...m.entretien.map(x => ({ image: x.icone })), ...m.services.map(x => ({ image: x.icone })), ...m.visuels, ...m.fiches.flatMap(f => [{ image: f.photo }, { image: f.haut }, ...f.suite])].map(x => x.image).filter(Boolean);
  [...new Set(citees)].filter(k => !images.some(i => i.cle === k)).forEach(k => ecarts.push(`${k} : image citée mais absente de la liste`));
  return { modele: m, images, ecarts }; };
// Image redessinée par l'appli : ni métadonnées ni contenu actif. PNG gardé pour les logos détourés, JPEG sinon ou si c'est trop lourd.
const preparerImage = fichier => new Promise((ok, ko) => { if (fichier.size > 15e6) return ko(new Error('image trop lourde (15 Mo au plus)'));
  const url = URL.createObjectURL(fichier), im = new Image(), png = /\.png$/i.test(fichier.name);
  im.onload = () => { try { for (const [max, q] of [[1500, 0.86], [1300, 0.8], [1100, 0.75], [900, 0.7]]) { const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const x = c.getContext('2d'); if (png && max === 1500) { x.drawImage(im, 0, 0, c.width, c.height); const d = c.toDataURL('image/png'); if (d.length <= 150000) { URL.revokeObjectURL(url); return ok(d); } x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
      else { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); }
      const d = c.toDataURL('image/jpeg', q); if (d.length <= LOT_MAX) { URL.revokeObjectURL(url); return ok(d); } } URL.revokeObjectURL(url); ko(new Error('image trop détaillée')); } catch (e) { URL.revokeObjectURL(url); ko(new Error('image illisible')); } };
  im.onerror = () => { URL.revokeObjectURL(url); ko(new Error('image illisible')); }; im.src = url; });
// Les images sont rangées par lots : un réglage par lot, de taille bornée.
const enLots = images => { const lots = []; let cur = null, n = 0; Object.entries(images).forEach(([k, d]) => { if (!cur || n + d.length > LOT_MAX) { cur = {}; n = 0; lots.push(cur); } cur[k] = d; n += d.length; }); return lots; };
const importer = async (lu, fichiers, progres = () => {}) => { const parNom = new Map([...fichiers].map(f => [f.name.toLowerCase(), f])), images = {}, erreurs = [];
  for (let i = 0; i < lu.images.length; i++) { const x = lu.images[i], f = parNom.get(x.fichier.toLowerCase()); progres(i, lu.images.length, x.fichier);
    if (!f) { erreurs.push(`${x.fichier} : absent du dossier`); continue; }
    try { images[x.cle] = await preparerImage(f); } catch (e) { erreurs.push(`${x.fichier} : ${e.message}`); } }
  const lots = enLots(images); if (lots.length > LOTS_MAX) throw new Error('Modèle trop lourd : réduis le nombre ou la taille des images.');
  await window.Copro.pilotage.definirModeleOffre(lu.modele, lots); progres(lu.images.length, lu.images.length, '');
  return { images: Object.keys(images).length, erreurs }; };

const ouvrirImport = ({ retour } = {}) => { const C = window.Copro; if (!C || !C.isAdmin()) return;
  let lu = null, fichiers = [], occupe = false; const $ = s => document.querySelector(`#impof ${s}`), zone = h => { const z = $('#impofz'); if (z) z.innerHTML = h; }, pl = n => (n > 1 ? 's' : '');
  const lire = async l => { fichiers = [...(l || [])]; lu = null; const go = $('#impofgo'); if (go) go.disabled = true;
    const f = fichiers.find(x => x.name.toLowerCase() === 'modele-offre.json'); if (!f) return zone(`<p class="imp-err">Le dossier choisi n'a pas de fichier modele-offre.json.</p>`);
    if (f.size > 2e6) return zone(`<p class="imp-err">modele-offre.json trop lourd.</p>`);
    try { lu = lireFichier(await f.text()); } catch (e) { return zone(`<p class="imp-err">${esc(e.message)}</p>`); }
    const noms = new Set(fichiers.map(x => x.name.toLowerCase())), abs = lu.images.filter(x => !noms.has(x.fichier.toLowerCase())), n = lu.images.length - abs.length, M = lu.modele;
    zone(`<p class="imp-res"><b>${n} image${pl(n)}</b>, ${M.references.length} référence${pl(M.references.length)} client, ${M.fiches.length} fiche${pl(M.fiches.length)} de machine.</p>${lu.ecarts.length || abs.length ? `<ul class="imp-err">${[...lu.ecarts, ...abs.map(x => `${x.fichier} : absent du dossier`)].map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <p class="sub">Le modèle en place est remplacé pour toute l'équipe.</p>`); if (go) go.disabled = !n; };
  const envoyer = async () => { if (occupe || !lu) return; occupe = true; ['#impofgo', '#impofdosb', '#impofficb', '#impoffermer'].forEach(s => { const b = $(s); if (b) b.disabled = true; });
    try { const r = await importer(lu, fichiers, (i, n, f) => zone(`<p class="imp-res">Image ${Math.min(i + 1, n)} sur ${n}${f ? ` : ${esc(f)}` : ''}…</p><progress max="${n}" value="${i}"></progress>`));
      zone(`<p class="imp-res"><b>Modèle d'offre importé</b>, ${r.images} image${pl(r.images)}. Les offres de toute l'équipe l'utilisent.</p>${r.erreurs.length ? `<ul class="imp-err">${r.erreurs.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`); C.toast("Modèle d'offre importé"); }
    catch (e) { zone(`<p class="imp-err">${esc(e.message || 'Import impossible')}</p>`); ['#impofdosb', '#impofficb'].forEach(s => { const b = $(s); if (b) b.disabled = false; }); }
    occupe = false; const f = $('#impoffermer'); if (f) { f.disabled = false; f.focus(); } };
  C.modal(`<div class="imp" id="impof"><h2>Importer le modèle d'offre</h2><p class="sub">Choisis le dossier préparé : les images et leur fichier modele-offre.json (textes, partenaires, références, fiches des machines). Il reste privé, réservé à ton équipe.</p>
    <div class="imp-ch"><button class="btn" id="impofdosb">${C.icon('upload')}Choisir le dossier</button><button class="btn" id="impofficb">Ou choisir les fichiers</button>
      <input type="file" id="impofdos" webkitdirectory multiple hidden><input type="file" id="impoffic" multiple accept=".json,application/json,image/jpeg,image/png,image/webp" hidden></div>
    <div id="impofz" aria-live="polite"></div><div class="acts"><button class="btn" id="impoffermer">Fermer</button><button class="btn pri" id="impofgo" disabled>Importer</button></div></div>`, true);
  const z = document.querySelector('#impof');
  z.addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return; if (t.id === 'impofdosb') $('#impofdos').click(); if (t.id === 'impofficb') $('#impoffic').click(); if (t.id === 'impofgo') envoyer(); if (t.id === 'impoffermer' && !occupe) { if (retour) retour(); else C.close(); } });
  z.addEventListener('change', e => { const t = e.target; if (t.id === 'impofdos' || t.id === 'impoffic') { lire(t.files); t.value = ''; } });
  return { lire, envoyer }; };

window.Offre = { OFFRES, CLES, offreDe, html, modele, lireModele, lireFichier, enLots, preparerImage, importer, ouvrirImport, ficheDe, visuelDe, euro, LOTS_MAX };
})();
