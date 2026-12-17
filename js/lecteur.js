// Lecteur de documents : tout se lit dans Co'Pro, sans logiciel ni envoi à un service extérieur.
// PDF, images, Word (.docx, .doc), Excel (.xlsx, .xlsm, .xlsb, .xls, .csv), PowerPoint (.pptx, .ppt), OpenDocument (.odt,
// .ods, .odp), RTF, courriels (.eml, .msg), pages web, texte, et archives zip dont chaque fichier s'ouvre à son tour.
// Lecteur.ouvrir({ nom, sous, page, lire: async () => octets }) : fenêtre de lecture (page : PDF ouvert à cette page)
// Lecteur.contenu(octets, nom) -> Promise<{ html | feuilles | pieces | url… }> ; Lecteur.enHtml(octets, format) -> HTML sûr
// Lecteur.nombre(valeur, format Excel, base1904) -> texte affiché (« 1 234,50 € », « 14/12/2026 »)
// Classeur : { feuilles: [{ nom, lignes: [[{ v, s, t }]], fusions: [[l1, c1, l2, c2]], largeurs, colonnesCachees, lignesCachees }],
//   styles: [{ format, gras, italique, encre, fond, aligne, retour }], base1904 } ; v : valeur, s : style, t : texte déjà mis en forme
{
const D = () => window.Dce, C = () => window.Copro, N = () => window.Natif;
const erreur = m => Object.assign(new Error(m), { attendue: true });
const PROTEGE = 'Document protégé par un mot de passe : enregistre-le pour l\'ouvrir avec ton logiciel.';
const LIGNES_MAX = 3000, COLONNES_MAX = 120;
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const extension = nom => ((/\.([a-z0-9]{1,5})$/i.exec(nom || '') || [])[1] || '').toLowerCase();
const xml = t => { const d = new DOMParser().parseFromString(t, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw erreur('Document endommagé.'); return d; };
const xmlDe = (e, nom) => (e.has(nom) ? xml(new TextDecoder().decode(e.get(nom))) : null);
const enfants = (n, nom) => (n ? [...n.childNodes].filter(x => x.nodeType === 1 && (!nom || x.localName === nom)) : []);
const enfant = (n, nom) => enfants(n, nom)[0] || null;
const tous = (n, nom) => (n ? [...n.getElementsByTagNameNS('*', nom)] : []);
const premier = (n, nom) => (n && n.getElementsByTagNameNS('*', nom)[0]) || null;
const attr = (n, nom) => { if (!n) return null; const a = [...n.attributes].find(x => x.localName === nom); return a ? a.value : null; };
const vrai = n => !!n && !/^(0|false|off|none)$/.test(attr(n, 'val') || '');
// Texte : UTF-8 ou UTF-16 (marque d'ordre), sinon Windows.
const decoder = o => {
  if (o[0] === 0xff && o[1] === 0xfe) return new TextDecoder('utf-16le').decode(o);
  if (o[0] === 0xfe && o[1] === 0xff) return new TextDecoder('utf-16be').decode(o);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(o); } catch (e) { return new TextDecoder('windows-1252').decode(o); }
};

// Adresses provisoires des images et PDF affichés : libérées à l'ouverture suivante ou en quittant l'écran.
let adresses = [];
const adresse = (octets, type) => { const u = URL.createObjectURL(new Blob([octets], { type })); adresses.push(u); return u; };
const liberer = () => { adresses.forEach(u => URL.revokeObjectURL(u)); adresses = []; };
const IMAGES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif', tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif' };
const imageHtml = (o, nom) => (o && IMAGES[extension(nom)] && !/^(tiff?|hei[cf])$/.test(extension(nom)) ? `<img src="${adresse(o, IMAGES[extension(nom)])}" alt="">` : '');
// Liens internes d'un document Office : identifiant -> chemin dans l'archive.
const liens = (doc, dossier) => new Map(tous(doc, 'Relationship').filter(r => attr(r, 'TargetMode') !== 'External').map(r => {
  const c = attr(r, 'Target') || ''; if (c.startsWith('/')) return [attr(r, 'Id'), c.slice(1)];
  const p = dossier.split('/').filter(Boolean); c.split('/').forEach(x => { if (x === '..') p.pop(); else if (x !== '.') p.push(x); });
  return [attr(r, 'Id'), p.join('/')];
}));

// ---------- Nombres et dates, au format de la cellule Excel ----------
const FORMATS = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '#,##0 "€"', 6: '#,##0 "€"', 7: '#,##0.00 "€"', 8: '#,##0.00 "€"', 9: '0%', 10: '0.00%', 14: 'dd/mm/yyyy', 15: 'd mmm yy', 16: 'd mmm', 17: 'mmm yy', 18: 'h:mm', 19: 'h:mm:ss', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm',
  37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 41: '#,##0', 42: '#,##0 "€"', 43: '#,##0.00', 44: '#,##0.00 "€"', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss', 49: '@' };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const deux = n => String(n).padStart(2, '0');
const general = n => Number(n.toPrecision(11)).toLocaleString('fr-FR', { useGrouping: false, maximumFractionDigits: 10 });
// Le format en morceaux : textes fixes, et le reste (chiffres, lettres de date) tel quel.
function morceaux(code) {
  const r = []; let brut = '';
  const fixe = t => { if (brut) { r.push([0, brut]); brut = ''; } r.push([1, t]); };
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '"') { const f = code.indexOf('"', i + 1), z = f < 0 ? code.length : f; fixe(code.slice(i + 1, z)); i = z; }
    else if (c === '\\') fixe(code[++i] || '');
    else if (c === '_') { i++; if (i < code.length) fixe(' '); } else if (c === '*') i++;
    else if (c === '[') { const f = code.indexOf(']', i), z = f < 0 ? code.length : f, t = code.slice(i + 1, z); if (t[0] === '$') fixe(t.slice(1).split('-')[0]); else if (/^(h+|m+|s+)$/i.test(t)) brut += '[' + t + ']'; i = z; }
    else brut += c;
  }
  if (brut) r.push([0, brut]);
  return r;
}
const sections = code => { const r = ['']; let q = false; for (let i = 0; i < code.length; i++) { const c = code[i]; if (c === '\\') { r[r.length - 1] += c + (code[++i] || ''); continue; } if (c === '"') q = !q; if (c === ';' && !q) r.push(''); else r[r.length - 1] += c; } return r; };
function dateExcel(n, code, m1904) {
  const ms = Math.round((n - (m1904 ? 24107 : n < 60 ? 25568 : 25569)) * 86400) * 1000, d = new Date(ms); if (isNaN(d)) return general(n);
  const douze = /am\/pm|a\/p/i.test(code); let heure = false;
  return morceaux(code).map(([fixe, t]) => (fixe ? t : t.replace(/\[(h+|m+|s+)\]|am\/pm|a\/p|y+|m+|d+|h+|s+(\.0+)?/gi, (x, duree) => {
    const k = x.toLowerCase(), L = k.length;
    if (duree) { heure = true; return String(Math.floor(n * { h: 24, m: 1440, s: 86400 }[duree[0].toLowerCase()] + 1e-9)); }
    if (k === 'am/pm' || k === 'a/p') return d.getUTCHours() < 12 ? 'AM' : 'PM';
    if (k[0] === 'y') return L > 2 ? d.getUTCFullYear() : deux(d.getUTCFullYear() % 100);
    if (k[0] === 'd') return L > 3 ? JOURS[d.getUTCDay()] : L === 3 ? JOURS[d.getUTCDay()].slice(0, 3) + '.' : L === 2 ? deux(d.getUTCDate()) : d.getUTCDate();
    if (k[0] === 'h') { heure = true; const h = douze ? d.getUTCHours() % 12 || 12 : d.getUTCHours(); return L > 1 ? deux(h) : h; }
    if (k[0] === 's') return deux(d.getUTCSeconds());
    if (heure && L <= 2) { heure = false; return deux(d.getUTCMinutes()); }
    return L > 3 ? MOIS[d.getUTCMonth()] : L === 3 ? MOIS_COURTS[d.getUTCMonth()] : L === 2 ? deux(d.getUTCMonth() + 1) : d.getUTCMonth() + 1;
  }))).join('').trim();
}
function nombre(n, format, m1904) {
  const code = typeof format === 'number' ? FORMATS[format] || '' : String(format || '');
  if (!code || /^(general|standard|@)$/i.test(code)) return general(n);
  const s = sections(code), choix = n < 0 && s[1] !== undefined ? 1 : n === 0 && s[2] !== undefined ? 2 : 0, m = morceaux(s[choix]), brut = m.filter(x => !x[0]).map(x => x[1]).join('');
  if (/general|standard/i.test(brut)) return m.map(x => (x[0] ? x[1] : general(choix === 1 ? -n : n))).join('').trim();
  if (/[dmyhs]/i.test(brut.replace(/e[+-]/gi, '')) && !/[#0]\.?[#0]*\s*$/.test(brut.replace(/s\.0+/gi, 's'))) return n < 0 ? general(n) : dateExcel(n, s[choix], m1904);
  if (/e[+-]/i.test(brut)) return n.toExponential((/\.(0+)/.exec(brut) || ['', ''])[1].length).replace('.', ',').toUpperCase();
  if (/[#0?]\s*\/|\/\s*[#0?]/.test(brut)) return general(n);
  // Chiffres séparés par des textes fixes (téléphone, SIRET) : répartis depuis la droite.
  if (m.filter(x => !x[0] && /[#0?]/.test(x[1])).length > 1 && !/[.%]/.test(brut)) {
    const c = [...String(Math.round(Math.abs(n)))], r = m.slice().reverse().map(([fixe, t]) => (fixe ? t : [...t].reverse().map(k => (k === '0' ? c.pop() ?? '0' : /[#?]/.test(k) ? c.pop() ?? '' : k === ',' ? '' : k)).reverse().join(''))).reverse().join('');
    return (n < 0 && choix === 0 ? '-' : '') + c.join('') + r.trim();
  }
  const motif = /[#0?][#0?,. ]*/.exec(brut); let x = Math.abs(n) * (brut.includes('%') ? 100 : 1), place = false;
  const corps = motif ? motif[0].trimEnd() : '', [ent, dec = ''] = corps.split('.');
  for (const q = /,+$/.exec(ent) && !dec ? /,+$/.exec(ent)[0].length : 0, k = [0]; k[0] < q; k[0]++) x /= 1000; // « 0, » : en milliers
  const chiffres = x === 0 && !corps.includes('0') ? '' : x.toLocaleString('fr-FR', { useGrouping: /[,\s](?=[#0?])/.test(ent), minimumFractionDigits: Math.min(20, (dec.match(/0/g) || []).length), maximumFractionDigits: Math.min(20, dec.replace(/[^#0?]/g, '').length), minimumIntegerDigits: Math.min(21, Math.max(1, (ent.match(/0/g) || []).length)) });
  const signe = n < 0 && choix === 0 && /[1-9]/.test(chiffres) ? '-' : '';
  const texte = m.map(([fixe, t]) => { if (fixe) return t; let r = ''; for (let i = 0; i < t.length; i++) { if (/[#0?,.]/.test(t[i])) { if (!place && motif) r += chiffres; place = true; while (i + 1 < t.length && /[#0?,. ]/.test(t[i + 1]) && /[#0?]/.test(t.slice(i + 1))) i++; while (i + 1 < t.length && /[#0?,.]/.test(t[i + 1])) i++; } else r += t[i]; } return r; }).join('');
  return signe + texte.replace(/\s+/g, ' ').trim();
}

// ---------- Excel (.xlsx, .xlsm) ----------
const teinte = (c, t) => (!t ? c : '#' + [1, 3, 5].map(i => { const x = parseInt(c.slice(i, i + 2), 16); return Math.max(0, Math.min(255, Math.round(t < 0 ? x * (1 + t) : x + (255 - x) * t))).toString(16).padStart(2, '0'); }).join(''));
async function xlsx(o) {
  const e = await D().dezipper(o, x => /^xl\/(workbook|styles|sharedStrings|theme\/theme1|worksheets\/[^/]+|_rels\/workbook)\.xml(\.rels)?$/i.test(x.nom));
  const wb = xmlDe(e, 'xl/workbook.xml'); if (!wb) throw erreur('Classeur illisible.');
  const cibles = liens(xmlDe(e, 'xl/_rels/workbook.xml.rels'), 'xl'), st = xmlDe(e, 'xl/styles.xml'), th = premier(xmlDe(e, 'xl/theme/theme1.xml'), 'clrScheme');
  const theme = enfants(th).map(x => { const c = enfants(x)[0]; return '#' + ((c && (attr(c, 'lastClr') || attr(c, 'val'))) || '000000'); }); [0, 2].forEach(i => { if (theme[i + 1]) [theme[i], theme[i + 1]] = [theme[i + 1], theme[i]]; });
  const couleur = n => { if (!n) return null; const r = attr(n, 'rgb'), t = attr(n, 'theme'), i = attr(n, 'indexed'), c = r ? '#' + r.slice(-6) : t !== null ? theme[+t] : i !== null ? window.Ole.indexee(+i) : null; return c && /^#[0-9a-f]{6}$/i.test(c) ? teinte(c, +(attr(n, 'tint') || 0)) : null; };
  const perso = new Map(tous(st, 'numFmt').map(n => [+attr(n, 'numFmtId'), attr(n, 'formatCode') || '']));
  const polices = enfants(premier(st, 'fonts'), 'font').map(p => ({ gras: !!enfant(p, 'b') && vrai(enfant(p, 'b')), italique: !!enfant(p, 'i') && vrai(enfant(p, 'i')), encre: couleur(enfant(p, 'color')) }));
  const fonds = enfants(premier(st, 'fills'), 'fill').map(f => { const p = enfant(f, 'patternFill'); return p && !/^(none|)$/.test(attr(p, 'patternType') || '') ? couleur(enfant(p, 'fgColor')) : null; });
  const styles = enfants(premier(st, 'cellXfs'), 'xf').map(x => { const id = +(attr(x, 'numFmtId') || 0), al = enfant(x, 'alignment'), h = attr(al, 'horizontal');
    return { format: perso.has(id) ? perso.get(id) : id, ...(polices[+(attr(x, 'fontId') || 0)] || {}), fond: fonds[+(attr(x, 'fillId') || 0)] || null, aligne: /^(left|center|right|justify)$/.test(h || '') ? h : h === 'centerContinuous' ? 'center' : null, retour: /^(1|true)$/.test(attr(al, 'wrapText') || '') }; });
  const texteSi = si => { const t = enfants(si, 't'); return t.length ? t.map(x => x.textContent).join('') : enfants(si, 'r').map(r => enfants(r, 't').map(x => x.textContent).join('')).join(''); };
  const partages = enfants(premier(xmlDe(e, 'xl/sharedStrings.xml'), 'sst'), 'si').map(texteSi);
  const colonne = ref => { let n = 0; for (const ch of ref) { const k = ch.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n - 1; }, ligneDe = ref => +String(ref).replace(/\D+/g, '') - 1;
  const feuilles = [];
  for (const sh of tous(wb, 'sheet')) {
    if (/hidden/i.test(attr(sh, 'state') || '')) continue;
    const f = xmlDe(e, cibles.get(attr(sh, 'id')) || ''); if (!f || !premier(f, 'sheetData')) continue;
    const fe = { nom: attr(sh, 'name') || `Feuille ${feuilles.length + 1}`, lignes: [], fusions: [], largeurs: new Map(), colonnesCachees: new Set(), lignesCachees: new Set() };
    tous(f, 'col').forEach(c => { for (let k = +attr(c, 'min') - 1; k < Math.min(+attr(c, 'max'), COLONNES_MAX); k++) { if (attr(c, 'width')) fe.largeurs.set(k, Math.round(+attr(c, 'width') * 7 + 5)); if (/^(1|true)$/.test(attr(c, 'hidden') || '')) fe.colonnesCachees.add(k); } });
    tous(f, 'mergeCell').forEach(m => { const [a, z] = (attr(m, 'ref') || '').split(':'); if (z) fe.fusions.push([ligneDe(a), colonne(a), ligneDe(z), colonne(z)]); });
    let i = -1;
    enfants(premier(f, 'sheetData'), 'row').forEach(r => {
      i = attr(r, 'r') ? +attr(r, 'r') - 1 : i + 1; if (/^(1|true)$/.test(attr(r, 'hidden') || '')) fe.lignesCachees.add(i);
      const ligne = fe.lignes[i] = []; let j = -1;
      enfants(r, 'c').forEach(c => {
        j = attr(c, 'r') ? colonne(attr(c, 'r')) : j + 1; const t = attr(c, 't') || 'n', v = enfant(c, 'v'), b = v ? v.textContent : ''; let x;
        if (t === 's') x = partages[+b] ?? ''; else if (t === 'inlineStr') x = enfant(c, 'is') ? texteSi(enfant(c, 'is')) : ''; else if (t === 'b') x = b === '1'; else if (t === 'str' || t === 'e' || b === '') x = b;
        else if (t === 'd') x = b.replace(/^(\d{4})-(\d\d)-(\d\d).*$/, '$3/$2/$1'); else x = isFinite(Number(b)) ? Number(b) : b;
        ligne[j] = { v: x, s: +(attr(c, 's') || 0) };
      });
    });
    feuilles.push(fe);
  }
  return { feuilles, styles, base1904: /^(1|true)$/.test(attr(premier(wb, 'workbookPr'), 'date1904') || '') };
}
// Valeurs brutes (CSV, .xlsb) : lues par Xlsx, sans mise en forme.
const classeurBrut = async (o, nom) => ({ feuilles: (await window.Xlsx.lire(o, nom)).feuilles.map(f => ({ nom: f.nom, lignes: f.lignes.map(l => l.map(v => ({ v }))), fusions: [] })), styles: [] });

// ---------- OpenDocument ----------
const texteOdf = n => [...n.childNodes].map(x => (x.nodeType === 3 ? esc(x.textContent) : x.nodeType !== 1 || /^(annotation|note|tracked-changes)$/.test(x.localName) ? '' : x.localName === 's' ? ' '.repeat(Math.min(200, +(attr(x, 'c') || 1))) : x.localName === 'tab' ? ' ' : x.localName === 'line-break' ? '<br>' : texteOdf(x))).join('');
async function ods(o) {
  const corps = premier(xmlDe(await D().dezipper(o, x => x.nom === 'content.xml'), 'content.xml'), 'spreadsheet'), feuilles = [];
  for (const t of enfants(corps, 'table')) {
    const fe = { nom: attr(t, 'name') || `Feuille ${feuilles.length + 1}`, lignes: [], fusions: [], largeurs: new Map() }; let i = 0;
    const lignes = n => enfants(n).flatMap(x => (x.localName === 'table-row' ? [x] : /^table-(header-rows|rows|row-group)$/.test(x.localName) ? lignes(x) : []));
    for (const r of lignes(t)) {
      const l = []; let j = 0;
      for (const c of enfants(r)) {
        if (!/^(covered-)?table-cell$/.test(c.localName)) continue;
        const rep = +(attr(c, 'number-columns-repeated') || 1), txt = enfants(c, 'p').map(p => p.textContent).join('\n'), num = /^(float|currency|percentage)$/.test(attr(c, 'value-type') || '');
        const a = +(attr(c, 'number-rows-spanned') || 1), b = +(attr(c, 'number-columns-spanned') || 1); if (a > 1 || b > 1) fe.fusions.push([i, j, i + a - 1, j + b - 1]);
        if (txt !== '') for (let k = 0; k < Math.min(rep, COLONNES_MAX); k++) l[j + k] = { v: num ? 0 : txt, t: txt };
        j += rep;
      }
      const rep = +(attr(r, 'number-rows-repeated') || 1); for (let k = 0; l.length && k < Math.min(rep, LIGNES_MAX); k++) fe.lignes[i + k] = l;
      i += rep;
    }
    feuilles.push(fe);
  }
  return { feuilles, styles: [] };
}
async function odt(o, presentation) {
  const e = await D().dezipper(o, x => x.nom === 'content.xml' || /^Pictures\//.test(x.nom)), corps = premier(xmlDe(e, 'content.xml'), presentation ? 'presentation' : 'text');
  const images = n => tous(n, 'image').map(i => imageHtml(e.get(attr(i, 'href')), attr(i, 'href'))).join('');
  const blocs = n => enfants(n).map(x => {
    const k = x.localName;
    if (k === 'h') { const h = Math.min(6, 2 + +(attr(x, 'outline-level') || 1)); return `<h${h}>${texteOdf(x)}</h${h}>`; }
    if (k === 'p') { const t = texteOdf(x).trim(); return (t ? `<p>${t}</p>` : '') + images(x); }
    if (k === 'list') return `<ul>${enfants(x, 'list-item').map(li => `<li>${blocs(li)}</li>`).join('')}</ul>`;
    if (k === 'table') return `<table>${tous(x, 'table-row').map(tr => `<tr>${enfants(tr, 'table-cell').map(tc => `<td${+attr(tc, 'number-columns-spanned') > 1 ? ` colspan="${+attr(tc, 'number-columns-spanned')}"` : ''}>${blocs(tc)}</td>`).join('')}</tr>`).join('')}</table>`;
    return /^(section|index-body|table-of-content|frame|text-box|g|custom-shape|span)$/.test(k) ? blocs(x) + (k === 'frame' && !enfant(x, 'text-box') ? images(x) : '') : '';
  }).join('');
  return presentation ? enfants(corps, 'page').map((p, i) => diapo(i, blocs(p))).join('') : blocs(corps);
}

// ---------- Word (.docx) ----------
const romain = n => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((r, [v, s]) => { while (n >= v) { r += s; n -= v; } return r; }, '');
const lettre = n => String.fromCharCode(97 + (n - 1) % 26).repeat(Math.ceil(n / 26));
const rang = (n, f) => ({ lowerLetter: () => lettre(n), upperLetter: () => lettre(n).toUpperCase(), lowerRoman: () => romain(n), upperRoman: () => romain(n).toUpperCase(), decimalZero: () => deux(n) }[f] || (() => String(n)))();
async function docx(o) {
  const e = await D().dezipper(o, x => /^word\/((document\d*|styles|numbering)\.xml|_rels\/document\d*\.xml\.rels|media\/.+)$/i.test(x.nom));
  const nom = [...e.keys()].find(k => /^word\/document\d*\.xml$/i.test(k)), corps = premier(xmlDe(e, nom), 'body'); if (!corps) throw erreur('Document Word illisible.');
  const cibles = liens(xmlDe(e, nom.replace('word/', 'word/_rels/') + '.rels'), 'word');
  // Styles : niveau de titre et numérotation, hérités du style parent.
  const st = new Map(enfants(premier(xmlDe(e, 'word/styles.xml'), 'styles'), 'style').map(s => [attr(s, 'styleId'), s]));
  const duStyle = (id, lire) => { for (let k = 0; id && k < 12; k++) { const s = st.get(id); if (!s) return null; const r = lire(s); if (r !== null && r !== undefined) return r; id = attr(enfant(s, 'basedOn'), 'val'); } return null; };
  const numDe = pr => { const n = enfant(pr, 'numPr'); return n ? { id: attr(enfant(n, 'numId'), 'val'), niv: attr(enfant(n, 'ilvl'), 'val') } : null; };
  const niveauDe = (pr, id) => { const d = attr(enfant(pr, 'outlineLvl'), 'val') ?? duStyle(id, s => attr(enfant(enfant(s, 'pPr'), 'outlineLvl'), 'val')); if (d !== null) return +d < 9 ? +d + 1 : 0;
    const m = /(heading|titre|title)\s?(\d)?/.exec(String(id || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()); return m ? +m[2] || 1 : 0; };
  // Numérotation automatique (« 5.2.1 ») : elle n'est pas dans le texte, il faut la recompter.
  const nu = premier(xmlDe(e, 'word/numbering.xml'), 'numbering'), abstraits = new Map(enfants(nu, 'abstractNum').map(a => [attr(a, 'abstractNumId'), a])), compteurs = new Map(), listes = new Map(), entamees = new Set();
  const niveaux = a => new Map(enfants(a, 'lvl').map(l => [+attr(l, 'ilvl'), { debut: +(attr(enfant(l, 'start'), 'val') ?? 1), genre: attr(enfant(l, 'numFmt'), 'val') || 'decimal', texte: attr(enfant(l, 'lvlText'), 'val') || '', style: attr(enfant(l, 'pStyle'), 'val') }]));
  enfants(nu, 'num').forEach(n => {
    const ia = attr(enfant(n, 'abstractNumId'), 'val'), a = abstraits.get(ia), l = niveaux(a), reprises = new Map();
    enfants(n, 'lvlOverride').forEach(x => { const k = +attr(x, 'ilvl'), s = attr(enfant(x, 'startOverride'), 'val'); niveaux(x).forEach((v, c) => l.set(c, v)); if (s !== null) reprises.set(k, +s); });
    listes.set(attr(n, 'numId'), { ia, l, reprises });
  });
  const etiquette = (id, niv) => {
    const x = listes.get(id), l = x && x.l.get(niv); if (!l) return null;
    if (l.genre === 'bullet') return '•'; if (l.genre === 'none') return '';
    const c = compteurs.get(x.ia) || []; compteurs.set(x.ia, c);
    if (x.reprises.has(niv) && !entamees.has(id + '|' + niv)) { entamees.add(id + '|' + niv); c[niv] = x.reprises.get(niv) - 1; }
    c[niv] = (c[niv] === undefined ? l.debut - 1 : c[niv]) + 1; c.length = niv + 1;
    return l.texte.replace(/%(\d)/g, (t, k) => { const q = x.l.get(k - 1) || l; return rang(c[k - 1] === undefined ? (c[k - 1] = q.debut) : c[k - 1], q.genre); });
  };
  const aplat = (n, noms) => enfants(n).flatMap(x => (noms.includes(x.localName) ? [x] : /^(sdt|sdtContent|ins|moveTo|smartTag|customXml)$/.test(x.localName) ? aplat(x, noms) : []));
  const images = n => tous(n, 'blip').map(b => attr(b, 'embed')).concat(tous(n, 'imagedata').map(b => attr(b, 'id'))).map(id => imageHtml(e.get(cibles.get(id)), cibles.get(id))).join('');
  // Zones de texte et images d'un dessin : affichées à la suite du paragraphe.
  const dessin = (n, apres) => { const z = tous(n, 'txbxContent')[0]; if (z) apres.push(`<div class="lx-zone">${blocs(z)}</div>`); const i = images(n); if (i) apres.push(i); };
  function runs(p, apres) {
    let h = '';
    for (const n of enfants(p)) {
      if (n.localName === 'r') {
        const pr = enfant(n, 'rPr'), a = k => { const x = enfant(pr, k); return !!x && vrai(x); }; let t = '';
        if (a('vanish')) continue;
        for (const x of enfants(n)) {
          const k = x.localName;
          if (k === 't') t += esc(x.textContent); else if (k === 'tab') t += ' '; else if (k === 'br' || k === 'cr') t += attr(x, 'type') === 'page' ? '' : '<br>'; else if (k === 'noBreakHyphen') t += '-';
          else if (k === 'sym') t += /^f0(fe|52|fd|54)$/i.test(attr(x, 'char') || '') ? '☒' : /^f0(a8|6f|71|72)$/i.test(attr(x, 'char') || '') ? '☐' : '•';
          else if (k === 'drawing' || k === 'pict' || k === 'object') dessin(x, apres); else if (k === 'AlternateContent') dessin(enfant(x, 'Choice') || x, apres);
        }
        if (t.trim()) {
          const c = attr(enfant(pr, 'color'), 'val'), s = enfant(pr, 'highlight') && attr(enfant(pr, 'highlight'), 'val') !== 'none';
          if (s) t = `<mark>${t}</mark>`; if (a('u')) t = `<u>${t}</u>`; if (a('strike')) t = `<s>${t}</s>`; if (a('i')) t = `<i>${t}</i>`; if (a('b')) t = `<b>${t}</b>`;
          if (/^[0-9a-f]{6}$/i.test(c || '') && !/^(000000|ffffff)$/i.test(c) && [0, 2, 4].reduce((q, i) => q + parseInt(c.slice(i, i + 2), 16), 0) < 560) t = `<span style="color:#${c}">${t}</span>`;
        }
        h += t;
      } else if (/^(hyperlink|ins|moveTo|smartTag|sdt|sdtContent|fldSimple|customXml)$/.test(n.localName)) h += runs(n, apres);
    }
    return h;
  }
  function para(p) {
    const pr = enfant(p, 'pPr'), id = attr(enfant(pr, 'pStyle'), 'val'), apres = [], html = runs(p, apres).trim(), suite = apres.join('');
    const direct = numDe(pr), herite = duStyle(id, s => numDe(enfant(s, 'pPr'))), numId = (direct && direct.id) ?? (herite && herite.id);
    let niv = (direct && direct.niv) ?? (herite && herite.niv); if (niv == null && numId && listes.has(numId)) { const l = [...listes.get(numId).l].find(([, x]) => x.style && x.style === id); niv = l ? l[0] : 0; }
    if (!html) return suite;
    const numerote = numId && numId !== '0', et = numerote ? etiquette(numId, +niv) : null, titre = niveauDe(pr, id), h = Math.min(6, 2 + titre);
    const num = et && et !== '•' ? `<span class="lx-num">${esc(et)}</span> ` : '';
    if (titre) return `<h${h}>${num}${html}</h${h}>${suite}`;
    if ((direct || numerote) && numId !== '0' && !num) return `<li${+niv ? ` style="margin-left:${Math.min(8, +niv) * 20}px"` : ''}>${html}</li>${suite}`;
    const al = attr(enfant(pr, 'jc'), 'val');
    return `<p${num && +niv ? ` style="margin-left:${Math.min(8, +niv) * 20}px"` : /^(center|right)$/.test(al || '') ? ` style="text-align:${al}"` : ''}>${num}${html}</p>${suite}`;
  }
  function tableau(t) {
    const lignes = aplat(t, ['tr']).map(tr => { let c = 0; return aplat(tr, ['tc']).map(tc => { const pr = enfant(tc, 'tcPr'), n = +(attr(enfant(pr, 'gridSpan'), 'val') || 1), m = enfant(pr, 'vMerge'), x = { tc, c, n, suite: !!m && attr(m, 'val') !== 'restart', fond: attr(enfant(pr, 'shd'), 'fill') }; c += n; return x; }); });
    return `<table>${lignes.map((l, i) => `<tr>${l.map(x => {
      if (x.suite && i && lignes[i - 1].some(y => y.c === x.c)) return '';
      let h = 1; while (lignes[i + h] && lignes[i + h].some(y => y.c === x.c && y.suite)) h++;
      return `<td${x.n > 1 ? ` colspan="${x.n}"` : ''}${h > 1 ? ` rowspan="${h}"` : ''}${/^[0-9a-f]{6}$/i.test(x.fond || '') && !/^f{6}$/i.test(x.fond) ? ` style="background:#${x.fond}"` : ''}>${blocs(x.tc)}</td>`;
    }).join('')}</tr>`).join('')}</table>`;
  }
  function blocs(n) {
    let h = '', liste = false;
    for (const x of aplat(n, ['p', 'tbl'])) {
      const b = x.localName === 'p' ? para(x) : tableau(x); if (!b) continue;
      const li = b.startsWith('<li');
      if (li && !liste) h += '<ul>'; if (!li && liste) h += '</ul>';
      liste = li; h += b;
    }
    return h + (liste ? '</ul>' : '');
  }
  return blocs(corps);
}

// ---------- PowerPoint (.pptx) ----------
const diapo = (i, html) => `<section class="lx-diapo"><span class="lx-dn">${i + 1}</span>${html || '<p class="lx-vide">Diapositive sans texte</p>'}</section>`;
async function pptx(o) {
  const e = await D().dezipper(o, x => /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/.+|media\/.+)$/i.test(x.nom));
  const ordre = liens(xmlDe(e, 'ppt/_rels/presentation.xml.rels'), 'ppt');
  return tous(xmlDe(e, 'ppt/presentation.xml'), 'sldId').map(s => ordre.get([...s.attributes].filter(a => a.localName === 'id' && a.prefix).map(a => a.value)[0])).filter(c => e.has(c)).map((c, i) => {
    const cibles = liens(xmlDe(e, c.replace('slides/', 'slides/_rels/') + '.rels'), 'ppt/slides');
    const texte = p => enfants(p).map(r => (r.localName === 'br' ? '<br>' : /^(r|fld)$/.test(r.localName) ? (/^(1|true)$/.test(attr(enfant(r, 'rPr'), 'b') || '') ? `<b>${esc((enfant(r, 't') || {}).textContent)}</b>` : esc((enfant(r, 't') || {}).textContent)) : '')).join('').trim();
    const paras = n => enfants(n, 'p').map(p => { const t = texte(p), k = +(attr(enfant(p, 'pPr'), 'lvl') || 0); return t ? `<p${k ? ` style="margin-left:${k * 20}px"` : ''}>${t}</p>` : ''; }).join('');
    const formes = n => enfants(n).map(x => {
      if (x.localName === 'grpSp') return formes(x);
      if (x.localName === 'pic') { const id = attr(premier(x, 'blip'), 'embed'); return imageHtml(e.get(cibles.get(id)), cibles.get(id)); }
      if (x.localName === 'graphicFrame') return tous(x, 'tbl').map(t => `<table>${enfants(t, 'tr').map(tr => `<tr>${enfants(tr, 'tc').filter(tc => !attr(tc, 'hMerge') && !attr(tc, 'vMerge')).map(tc => `<td${+attr(tc, 'gridSpan') > 1 ? ` colspan="${+attr(tc, 'gridSpan')}"` : ''}${+attr(tc, 'rowSpan') > 1 ? ` rowspan="${+attr(tc, 'rowSpan')}"` : ''}>${paras(enfant(tc, 'txBody'))}</td>`).join('')}</tr>`).join('')}</table>`).join('');
      if (x.localName !== 'sp') return '';
      const ph = attr(premier(enfant(x, 'nvSpPr'), 'ph'), 'type') || '', corps = enfant(x, 'txBody');
      if (/^(sldNum|dt|ftr)$/.test(ph)) return '';
      return /title/i.test(ph) ? (t => (t ? `<h3>${t}</h3>` : ''))(enfants(corps, 'p').map(texte).filter(Boolean).join('<br>')) : paras(corps);
    }).join('');
    return diapo(i, formes(premier(xmlDe(e, c), 'spTree')));
  }).join('');
}

// ---------- RTF ----------
function rtf(o) {
  const t = new TextDecoder('windows-1252').decode(o), ansi = new TextDecoder('windows-1252'), pile = []; let html = '', para = '', ligne = null, lignes = [], e = { muet: false, uc: 1, gras: false, tableau: false }, sauter = 0;
  const ecrire = s => { if (sauter) { sauter--; return; } if (!e.muet) para += e.gras && s.trim() ? `<b>${s}</b>` : s; };
  const fermer = () => { if (lignes.length) html += `<table>${lignes.map(l => `<tr>${l.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`; lignes = []; };
  const fin = () => { const c = para.replace(/<\/b><b>/g, '').trim(); para = ''; return c; };
  const re = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi; let m;
  while ((m = re.exec(t))) {
    if (m[5] === '{') { pile.push({ ...e }); sauter = 0; } else if (m[5] === '}') { e = pile.pop() || e; sauter = 0; }
    else if (m[3]) ecrire(esc(ansi.decode(Uint8Array.of(parseInt(m[3], 16)))));
    else if (m[4]) { if (m[4] === '*') e.muet = true; else if (m[4] === '~') ecrire(' '); else if (m[4] === '_') ecrire('-'); else if ('\\{}'.includes(m[4])) ecrire(esc(m[4])); }
    else if (m[6]) { let s = m[6]; if (sauter) { const k = Math.min(sauter, s.length); s = s.slice(k); sauter -= k; } if (s && !e.muet) para += e.gras && s.trim() ? `<b>${esc(s)}</b>` : esc(s); }
    else if (m[1]) {
      const k = m[1], n = m[2] === undefined ? null : +m[2];
      if (/^(fonttbl|colortbl|stylesheet|info|pict|header[lrf]?|footer[lrf]?|footnote|object|listtable|fldinst|themedata|generator)$/.test(k)) e.muet = true;
      else if (k === 'bin') re.lastIndex += n || 0;
      else if (k === 'u') { sauter = 0; ecrire(esc(String.fromCharCode(n < 0 ? n + 65536 : n))); sauter = e.uc; }
      else if (k === 'uc') e.uc = n; else if (k === 'b') e.gras = n !== 0; else if (k === 'plain') e.gras = false;
      else if (k === 'pard') e.tableau = false; else if (k === 'intbl') e.tableau = true;
      else if (e.muet) continue;
      else if (k === 'par' || k === 'sect' || k === 'page') { if (e.tableau) para += '<br>'; else { fermer(); const c = fin(); if (c) html += `<p>${c}</p>`; } }
      else if (k === 'cell') (ligne = ligne || []).push(fin().replace(/(<br>)+$/, '')); else if (k === 'row') { if (ligne) lignes.push(ligne); ligne = null; para = ''; }
      else if (k === 'line') para += '<br>'; else if (k === 'tab') para += ' ';
      else { const s = { lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', endash: '–', emdash: '—' }[k]; if (s) ecrire(s); }
    }
  }
  fermer(); const c = fin(); return html + (c ? `<p>${c}</p>` : '');
}

// ---------- Pages web et courriels ----------
// Seules les balises de mise en forme sont gardées : ni script, ni style, ni image distante, ni formulaire.
const GARDEES = new Set('P DIV H1 H2 H3 H4 H5 H6 UL OL LI TABLE THEAD TBODY TR TD TH B STRONG I EM U S BR HR PRE BLOCKQUOTE SUB SUP'.split(' ')), JETEES = new Set('SCRIPT STYLE HEAD TITLE META LINK IFRAME OBJECT EMBED SVG MATH TEMPLATE NOSCRIPT TEXTAREA SELECT BUTTON'.split(' '));
const htmlSur = t => {
  const copier = n => [...n.childNodes].map(x => {
    if (x.nodeType === 3) return esc(x.textContent);
    if (x.nodeType !== 1 || JETEES.has(x.nodeName.toUpperCase())) return '';
    const k = x.nodeName.toUpperCase(), c = copier(x); if (!GARDEES.has(k)) return c;
    if (k === 'BR' || k === 'HR') return `<${k.toLowerCase()}>`;
    const span = ['colspan', 'rowspan'].map(a => (/^T[DH]$/.test(k) && +x.getAttribute(a) > 1 ? ` ${a}="${Math.min(100, +x.getAttribute(a) | 0)}"` : '')).join('');
    return `<${k.toLowerCase()}${span}>${c}</${k.toLowerCase()}>`;
  }).join('');
  const d = new DOMParser().parseFromString(t, 'text/html'); return d.body ? copier(d.body) : '';
};
const decoderEn = (o, jeu) => { try { return new TextDecoder(jeu || 'utf-8').decode(o); } catch (e) { return decoder(o); } };
const octetsB64 = s => { try { return Uint8Array.from(atob(s.replace(/[^A-Za-z0-9+/=]/g, '')), c => c.charCodeAt(0)); } catch (e) { return new Uint8Array(0); } };
const octetsQP = s => Uint8Array.from([...s.replace(/=[ \t]*\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (x, h) => String.fromCharCode(parseInt(h, 16)))], c => c.charCodeAt(0) & 255);
const motsCodes = s => String(s || '').replace(/\r?\n\s+/g, ' ').replace(/\?=\s+=\?/g, '?==?').replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (x, jeu, g, c) => decoderEn(g.toLowerCase() === 'b' ? octetsB64(c) : octetsQP(c.replace(/_/g, ' ')), jeu.split('*')[0])).trim();
function eml(o) {
  let brut = ''; for (let i = 0; i < o.length; i += 8192) brut += String.fromCharCode(...o.subarray(i, i + 8192)); // un caractère par octet
  const r = { corps: '', html: null, pieces: [] };
  const partie = (t, prof) => {
    const m = /\r?\n\r?\n/.exec(t), tete = m ? t.slice(0, m.index) : t, corps = m ? t.slice(m.index + m[0].length) : '', E = {};
    tete.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach(l => { const k = l.indexOf(':'); if (k > 0) E[l.slice(0, k).toLowerCase()] = E[l.slice(0, k).toLowerCase()] || l.slice(k + 1).trim(); });
    const ct = E['content-type'] || 'text/plain', param = (s, n) => { const x = new RegExp(`${n}\\*?=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i').exec(s || ''); return x ? x[1] ?? x[2] : null; }, borne = param(ct, 'boundary');
    if (/^multipart\//i.test(ct) && borne && prof < 8) { corps.split(new RegExp(`(?:^|\\r?\\n)--${borne.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?[ \\t]*(?:\\r?\\n|$)`)).slice(1, -1).forEach(p => partie(p, prof + 1)); return E; }
    const enc = (E['content-transfer-encoding'] || '').toLowerCase(), oct = enc === 'base64' ? octetsB64(corps) : enc === 'quoted-printable' ? octetsQP(corps) : Uint8Array.from(corps, c => c.charCodeAt(0) & 255);
    let nom = param(E['content-disposition'], 'filename') || param(ct, 'name'); if (nom) { const x = /^[\w-]+'[^']*'(.*)$/.exec(nom); try { nom = x ? decodeURIComponent(x[1]) : motsCodes(nom); } catch (e) { nom = motsCodes(nom); } }
    if (nom || /^attachment/i.test(E['content-disposition'] || '') || !/^text\/(plain|html)/i.test(ct)) { if (oct.length) r.pieces.push({ nom: nom || (/^message\//i.test(ct) ? 'Message joint.eml' : 'Pièce jointe'), octets: oct }); }
    else if (/^text\/html/i.test(ct)) r.html = r.html || decoderEn(oct, param(ct, 'charset')); else r.corps = r.corps || decoderEn(oct, param(ct, 'charset'));
    return E;
  };
  const E = partie(brut, 0), d = new Date(E.date || ''), champ = k => motsCodes(decoderEn(Uint8Array.from(E[k] || '', c => c.charCodeAt(0) & 255)));
  return { ...r, sujet: champ('subject'), de: champ('from'), a: champ('to'), cc: champ('cc'), date: isNaN(d) ? null : d };
}
const courriel = m => ({
  html: `<dl class="lx-mail"><dt>Objet</dt><dd><b>${esc(m.sujet) || 'Sans objet'}</b></dd><dt>De</dt><dd>${esc(m.de)}</dd><dt>À</dt><dd>${esc(m.a)}</dd>${m.cc ? `<dt>Copie</dt><dd>${esc(m.cc)}</dd>` : ''}${m.date ? `<dt>Date</dt><dd>${esc(m.date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }))}</dd>` : ''}</dl>`
    + (m.corps && m.corps.trim() ? `<pre class="lx-corps">${esc(m.corps.trim())}</pre>` : m.html ? htmlSur(typeof m.html === 'string' ? m.html : decoder(m.html)) : '<p class="lx-vide">Message sans texte</p>'),
  pieces: m.pieces.map(p => ({ nom: p.nom, taille: p.octets.length, lire: async () => p.octets }))
});

// ---------- Choix du lecteur ----------
const TEXTES = /^(txt|csv|tsv|log|md|json|xml|ini|yml|yaml|ics|vcf|geojson|gpx|kml|dxf|sql)$/;
// Un fichier sans format connu est montré comme du texte s'il en est.
const estTexte = o => { const d = o.subarray(0, 4096); if (!d.length || d.includes(0)) return false; let n = 0; for (const c of d) if (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12) n++; return n / d.length < 0.01; };
const enHtml = async (o, format) => {
  const f = { docx, odt, odp: x => odt(x, true), pptx, rtf, doc: x => window.Ole.doc(x), ppt: x => window.Ole.ppt(x).map((l, i) => diapo(i, l.map((t, k) => (k ? `<p>${esc(t)}</p>` : `<h3>${esc(t)}</h3>`)).join(''))).join(''), html: x => htmlSur(decoder(x)), texte: x => `<pre>${esc(decoder(x))}</pre>` }[format || D().format(o)];
  if (!f) throw erreur('Aperçu impossible pour ce format.');
  return f(o);
};
const classeur = (o, format, nom) => ({ xlsx, ods, xls: x => window.Ole.xls(x), xlsb: x => classeurBrut(x, 'classeur.xlsb') }[format] || (x => classeurBrut(x, nom || 'liste.csv')))(o);
async function contenu(o, nom = '') {
  const ext = extension(nom); let f = D().format(o, nom);
  if (!o || !o.length) throw erreur('Ce fichier est vide.');
  if (f === 'chiffre') throw erreur(PROTEGE);
  if (f === 'pdf') return { genre: 'pdf', url: adresse(o, 'application/pdf') };
  if (f === 'image') return { genre: 'image', url: adresse(o, typeImage(o, ext)) };
  if (f === 'zip') { const l = []; await D().dezipper(o, x => { if (!/(^|\/)(__MACOSX|\.)/.test(x.nom)) l.push(x); return false; });
    return { genre: 'archive', pieces: l.map(x => ({ nom: x.nom, taille: x.brute, lire: async () => [...(await D().dezipper(o, y => y.nom === x.nom)).values()][0] })) }; }
  if (f === 'msg') return { genre: 'courriel', ...courriel(window.Ole.msg(o)) };
  if (f === 'eml') return { genre: 'courriel', ...courriel(eml(o)) };
  if (/^(xlsx|xlsb|xls|ods)$/.test(f || '') || /^(csv|tsv)$/.test(ext)) return { genre: 'classeur', classeur: await classeur(o, f, ext === 'tsv' ? 'liste.csv' : nom) };
  if (!f && (TEXTES.test(ext) || estTexte(o))) f = 'texte';
  if (!f) return { genre: 'inconnu', ext };
  return { genre: 'texte', html: await enHtml(o, f), pages: /^(pptx|ppt|odp)$/.test(f) };
}
const typeImage = (o, ext) => { const h = String.fromCharCode(...o.subarray(0, 12)); return h.startsWith('\x89PNG') ? IMAGES.png : h.startsWith('GIF8') ? IMAGES.gif : h.startsWith('RIFF') ? IMAGES.webp : h.startsWith('BM') ? IMAGES.bmp : o[0] === 0xff ? IMAGES.jpg : IMAGES[ext] || IMAGES.png; };

// ---------- Tableau d'une feuille ----------
const lettres = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const rempli = c => !!c && c.v !== '' && c.v !== null && c.v !== undefined;
function feuilleHtml(f, cl) {
  const cachees = f.colonnesCachees || new Set(), lCachees = f.lignesCachees || new Set(), couverte = new Set(), tetes = new Map(); let nl = 0, nc = 0;
  f.lignes.forEach((l, i) => l.forEach((c, j) => { if (rempli(c)) { nl = Math.max(nl, i + 1); nc = Math.max(nc, j + 1); } }));
  if (!nl) return '<p class="lx-vide">Feuille vide</p>';
  const total = nl; nl = Math.min(nl, LIGNES_MAX); nc = Math.min(nc, COLONNES_MAX);
  for (const [a, b, c, d] of f.fusions) {
    if (a >= nl || b >= nc) continue; const z = Math.min(c, nl - 1), y = Math.min(d, nc - 1); let h = 0, w = 0;
    for (let i = a; i <= z; i++) if (!lCachees.has(i)) h++; for (let j = b; j <= y; j++) if (!cachees.has(j)) w++;
    tetes.set(a + ',' + b, [h, w, y]); for (let i = a; i <= z; i++) for (let j = b; j <= y; j++) if (i !== a || j !== b) couverte.add(i + ',' + j);
  }
  const cols = [...Array(nc).keys()].filter(j => !cachees.has(j));
  // Sans largeur enregistrée (CSV, .ods…) : d'après les cinquante premières lignes.
  const large = j => {
    if (f.largeurs && f.largeurs.size) return Math.max(44, Math.min(700, f.largeurs.get(j) || 75));
    let n = 6; for (let i = 0; i < Math.min(50, nl); i++) { const c = (f.lignes[i] || [])[j]; if (rempli(c) && !tetes.has(i + ',' + j)) n = Math.max(n, String(c.t ?? c.v).length); }
    return 24 + 7.2 * Math.min(44, n);
  };
  const L = new Map(cols.map(j => [j, Math.round(large(j))]));
  let h = `<table class="lx-cl" style="width:${[...L.values()].reduce((a, x) => a + x, 46)}px"><colgroup><col style="width:46px">${cols.map(j => `<col style="width:${L.get(j)}px">`).join('')}</colgroup><thead><tr><th></th>${cols.map(j => `<th>${lettres(j)}</th>`).join('')}</tr></thead><tbody>`;
  for (let i = 0; i < nl; i++) {
    if (lCachees.has(i)) continue;
    const l = f.lignes[i] || [];
    h += `<tr><th>${i + 1}</th>`;
    for (const j of cols) {
      if (couverte.has(i + ',' + j)) continue;
      const c = l[j], s = (c && cl.styles[c.s]) || {}, t = tetes.get(i + ',' + j), num = c && typeof c.v === 'number', css = [];
      const texte = !rempli(c) ? '' : c.t !== undefined ? c.t : num ? nombre(c.v, s.format, cl.base1904) : c.v === true ? 'VRAI' : c.v === false ? 'FAUX' : String(c.v);
      if (s.gras) css.push('font-weight:600'); if (s.italique) css.push('font-style:italic'); if (s.fond && !/^#f{6}$/i.test(s.fond)) css.push(`background:${s.fond}`);
      if (s.encre && !/^#0{6}$/.test(s.encre) && !(/^#f{6}$/i.test(s.encre) && !s.fond)) css.push(`color:${s.encre}`);
      const al = s.aligne || (num ? 'right' : null); if (al) css.push(`text-align:${al}`);
      // Comme dans Excel, un texte trop long déborde sur les cellules vides qui le suivent.
      if (texte && !t && !num && !s.retour && !texte.includes('\n') && (!al || al === 'left')) { let place = L.get(j), k = cols.indexOf(j) + 1; for (; k < cols.length && !rempli(l[cols[k]]) && !couverte.has(i + ',' + cols[k]); k++) place += L.get(cols[k]); if (k === cols.length) place += 600; if (place > L.get(j) && texte.length * 7.4 < place) css.push('white-space:nowrap;overflow:visible'); }
      h += `<td${t ? `${t[1] > 1 ? ` colspan="${t[1]}"` : ''}${t[0] > 1 ? ` rowspan="${t[0]}"` : ''}` : ''}${css.length ? ` style="${esc(css.join(';'))}"` : ''}>${esc(texte)}</td>`;
    }
    h += '</tr>';
  }
  return `${h}</tbody></table>${total > nl ? `<p class="lx-vide">${nl.toLocaleString('fr-FR')} premières lignes sur ${total.toLocaleString('fr-FR')} : enregistre le fichier pour tout voir.</p>` : ''}`;
}

// ---------- Fenêtre ----------
let pile = [], vue = null, passage = 0;
const boite = () => document.getElementById('lxboite');
const alerte = (t, genre = 'info') => `<div class="alerte ${genre}">${C().icon(genre === 'bad' ? 'alerte' : 'info')}<div>${t}</div></div>`;
const poids = n => (n ? D().taille(n) : '');
const listePieces = l => `<div class="lx-pieces">${l.map((p, i) => `<button type="button" class="lx-piece" data-lxpiece="${i}">${C().icon('doc')}<span>${esc(p.nom)}</span><small>${esc(poids(p.taille))}</small></button>`).join('')}</div>`;
const dessiner = r => {
  const { nom, page } = pile[pile.length - 1];
  if (r.genre === 'pdf') return navigator.pdfViewerEnabled === false ? `<p class="lx-seul"><a class="btn pri" href="${r.url}" target="_blank" rel="noopener">Ouvrir le PDF</a></p>`
    : `<iframe class="ao-pdf" src="${r.url}${page > 0 ? `#page=${+page}` : ''}" title="${esc(nom)}"></iframe><p class="foot-note">${C().icon('info')}Le PDF ne s'affiche pas ? <a href="${r.url}" target="_blank" rel="noopener">Ouvrir à part</a> ou enregistre-le.</p>`;
  if (r.genre === 'image') return `<img class="ao-img" src="${r.url}" alt="${esc(nom)}">`;
  if (r.genre === 'archive') return r.pieces.length ? `<p class="sub">Archive : choisis le fichier à lire.</p>${listePieces(r.pieces)}` : alerte('Cette archive est vide.');
  if (r.genre === 'courriel') return `<div class="ao-doc-lu">${r.html}</div>${r.pieces.length ? `<h3>Pièces jointes</h3>${listePieces(r.pieces)}` : ''}`;
  if (r.genre === 'classeur') { const F = r.classeur.feuilles, f = F[vue.feuille || 0]; if (!f) return alerte('Ce classeur ne contient aucune feuille lisible.');
    return `${F.length > 1 ? `<div class="lx-onglets" role="tablist" aria-label="Feuilles du classeur">${F.map((x, i) => `<button type="button" role="tab" aria-selected="${i === (vue.feuille || 0)}" data-lxfeuille="${i}">${esc(x.nom)}</button>`).join('')}</div>` : ''}<div class="lx-grille" tabindex="0">${feuilleHtml(f, r.classeur)}</div>`; }
  if (r.genre === 'inconnu') return alerte(`Ce type de fichier${r.ext ? ` (.${esc(r.ext)})` : ''} ne contient rien que Co'Pro sache afficher : enregistre-le pour l'ouvrir avec son logiciel.`);
  return r.html.trim() ? `<div class="ao-doc-lu${r.pages ? ' lx-pages' : ''}">${r.html}</div>` : alerte('Ce document ne contient pas de texte.');
};
async function montrer() {
  const doc = pile[pile.length - 1], moi = ++passage; liberer(); vue = { feuille: 0 };
  C().modal(`${pile.length > 1 ? `<button type="button" class="btn sm ghost lx-retour" data-lxretour>${C().icon('fleche')}${esc(pile[pile.length - 2].nom)}</button>` : ''}<h2 class="ao-lect-t">${esc(doc.nom.split('/').pop())}</h2>${doc.sous ? `<p class="sub">${esc(doc.sous)}</p>` : ''}
    <div class="ao-lect" id="lxboite"><p class="empty">Ouverture du document…</p></div>
    <div class="acts"><button type="button" class="btn" data-lxgarder>${C().icon('import')}Enregistrer sur ce poste</button><button type="button" class="btn" data-close>Fermer</button></div>`, true);
  document.getElementById('sheet').classList.add('lx-fenetre');
  const la = () => moi === passage && boite();
  try {
    const o = await doc.lire(); if (!la()) return;
    const r = await contenu(o, doc.nom); if (!la()) return;
    vue.r = r; boite().innerHTML = dessiner(r);
    const img = boite().querySelector('.ao-img'); if (img) img.addEventListener('error', () => { if (la()) boite().innerHTML = alerte(`Ce type d'image (.${esc(extension(doc.nom))}) ne s'affiche pas sur ce système : enregistre-la pour l'ouvrir.`); });
  } catch (e) { if (!e.attendue) console.error(e); if (la()) boite().innerHTML = alerte(esc(e.attendue || e.code ? e.message : 'Ce document est endommagé ou d\'un format inattendu : enregistre-le pour l\'ouvrir avec son logiciel.'), 'bad'); }
}
const ouvrir = doc => { pile = [doc]; return montrer(); };
const garder = async () => {
  const doc = pile[pile.length - 1]; if (!doc) return;
  const nom = doc.nom.split('/').pop(), ext = extension(nom);
  if (await N().enregistrerFichier(nom, await doc.lire(), ext ? [{ nom: 'Document', extensions: [ext] }] : [])) C().toast('Document enregistré');
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-lxpiece],[data-lxfeuille],[data-lxretour],[data-lxgarder]'); if (!t || !vue) return;
  if (t.dataset.lxpiece !== undefined) { const p = vue.r.pieces[+t.dataset.lxpiece]; if (p) { pile.push({ nom: p.nom, sous: poids(p.taille), lire: p.lire }); montrer(); } }
  else if (t.dataset.lxfeuille !== undefined) { vue.feuille = +t.dataset.lxfeuille; boite().innerHTML = dessiner(vue.r); const b = boite().querySelector('[aria-selected=true]'); if (b) b.focus(); }
  else if (t.dataset.lxretour !== undefined) { pile.pop(); montrer(); }
  else garder().catch(err => C().toast(err.message || 'Enregistrement impossible'));
});
window.addEventListener('hashchange', liberer);
// Document gardé dans l'espace privé du serveur (facture du simulateur, pièce jointe de l'assistant).
const duServeur = async chemin => {
  const u = await window.Supa.lienSigne(chemin, 120); if (!u) throw erreur('Document introuvable.');
  const r = await fetch(u); if (!r.ok) throw erreur('Document introuvable.');
  return new Uint8Array(await r.arrayBuffer());
};

window.Lecteur = { ouvrir, duServeur, contenu, enHtml, classeur, feuilleHtml, nombre, htmlSur };
}
