// Lecture des fichiers Excel (.xlsx, .xlsb) et CSV, et écriture de classeurs .xlsx simples, sans dépendance.
// .xlsx : archive zip lue par son répertoire central, décompression par DecompressionStream('deflate-raw'),
// XML lu par DOMParser. Textes partagés et en ligne, nombres, dates (numéros de série -> AAAA-MM-JJ).
// .csv : séparateur « ; », « , » ou tabulation, guillemets, UTF-8 avec ou sans BOM, sinon Windows-1252.
// Xlsx.lire(octets, nomFichier) -> Promise<{ feuilles: [{ nom, lignes: [[valeur, ...], ...] }] }>
// Xlsx.ecrire([[nomFeuille, lignes], ...], { tableau }) -> octets .xlsx (nombres en nombres, le reste en texte ;
//     tableau : première ligne en titres figés avec filtres, largeurs ajustées, dates AAAA-MM-JJ en vraies dates).
{
const erreur = m => new Error(m);

// ---------- Zip ----------
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const utf8 = new TextDecoder('utf-8');
function repertoire(b) {
  // Fin du répertoire central : signature 0x06054b50, cherchée depuis la fin (commentaire de 64 Kio au plus).
  let fin = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (u32(b, i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw erreur("Ce fichier n'est pas un classeur Excel (.xlsx) lisible.");
  const n = u16(b, fin + 10), debut = u32(b, fin + 16), fichiers = new Map();
  if (debut === 0xffffffff) throw erreur('Classeur trop volumineux (format zip64 non pris en charge).');
  for (let k = 0, o = debut; k < n; k++) {
    if (u32(b, o) !== 0x02014b50) throw erreur('Classeur endommagé (répertoire zip illisible).');
    const methode = u16(b, o + 10), taille = u32(b, o + 20), lnom = u16(b, o + 28), lext = u16(b, o + 30), lcom = u16(b, o + 32), local = u32(b, o + 42);
    const nom = utf8.decode(b.subarray(o + 46, o + 46 + lnom));
    fichiers.set(nom.replace(/^\/+/, ''), { methode, taille, local });
    o += 46 + lnom + lext + lcom;
  }
  return fichiers;
}
async function extraire(b, f) {
  if (u32(b, f.local) !== 0x04034b50) throw erreur('Classeur endommagé (entrée zip illisible).');
  const debut = f.local + 30 + u16(b, f.local + 26) + u16(b, f.local + 28), brut = b.subarray(debut, debut + f.taille);
  if (f.methode === 0) return brut;
  if (f.methode !== 8) throw erreur(`Compression zip non prise en charge (méthode ${f.methode}).`);
  if (typeof DecompressionStream === 'undefined') throw erreur('Décompression indisponible sur ce système.');
  const flux = new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

// ---------- XML ----------
const xml = texte => {
  const d = new DOMParser().parseFromString(texte, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw erreur('Classeur endommagé (XML illisible).');
  return d;
};
const tous = (n, nom) => [...n.getElementsByTagNameNS('*', nom)];
const enfants = (n, nom) => [...n.childNodes].filter(x => x.nodeType === 1 && x.localName === nom);
const attr = (n, nom) => { if (n.hasAttribute(nom)) return n.getAttribute(nom); const a = [...n.attributes].find(x => x.localName === nom); return a ? a.value : null; };
// Texte d'une chaîne (simple ou enrichie), sans les indications phonétiques.
const texteDe = si => { const t = enfants(si, 't'); if (t.length) return t.map(x => x.textContent).join('');
  return enfants(si, 'r').map(r => enfants(r, 't').map(x => x.textContent).join('')).join(''); };

// Formats de date : numéros intégrés (14 à 22, 45 à 47) et formats personnalisés avec j, m, a, h ou s hors texte.
const DATES_INTEGREES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
const formatDate = f => { const s = String(f).replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''); return /[dmyhsDMYHS]/.test(s) && !/^[#0.,%\s]*$/.test(s); };
function stylesDates(doc) {
  if (!doc) return [];
  const perso = new Map(tous(doc, 'numFmt').map(n => [+attr(n, 'numFmtId'), attr(n, 'formatCode') || '']));
  const xfs = tous(doc, 'cellXfs')[0];
  return xfs ? enfants(xfs, 'xf').map(x => { const id = +(attr(x, 'numFmtId') || 0); return DATES_INTEGREES.has(id) || (perso.has(id) && formatDate(perso.get(id))); }) : [];
}
const deux = n => String(n).padStart(2, '0');
// Numéro de série Excel -> « AAAA-MM-JJ » (ou « AAAA-MM-JJTHH:MM:SS » s'il y a une heure).
// Le 1er janvier 1970 porte le numéro 25569 (24107 dans un classeur « 1904 », celui des anciens Mac).
function dateISO(serie, base1904) {
  const ms = Math.round((serie - (base1904 ? 24107 : 25569)) * 864e5);
  const d = new Date(ms), j = `${d.getUTCFullYear()}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`;
  const s = Math.round((serie % 1) * 86400);
  return s ? `${j}T${deux(d.getUTCHours())}:${deux(d.getUTCMinutes())}:${deux(d.getUTCSeconds())}` : j;
}
// « AB12 » -> 27 (colonne, à partir de 0)
const colonne = ref => { let n = 0; for (const ch of String(ref).replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

async function lireXlsx(b) {
  const fichiers = repertoire(b);
  const lire = async chemin => { const f = fichiers.get(chemin); return f ? utf8.decode(await extraire(b, f)) : null; };
  const classeur = await lire('xl/workbook.xml');
  if (!classeur) throw erreur("Ce fichier n'est pas un classeur Excel (.xlsx) lisible.");
  const wb = xml(classeur), liens = xml((await lire('xl/_rels/workbook.xml.rels')) || '<Relationships/>');
  const cibles = new Map(tous(liens, 'Relationship').map(r => [attr(r, 'Id'), attr(r, 'Target')]));
  const pr = tous(wb, 'workbookPr')[0], base1904 = !!pr && /^(1|true)$/.test(attr(pr, 'date1904') || '');
  const ss = await lire('xl/sharedStrings.xml'), partages = ss ? tous(xml(ss), 'si').map(texteDe) : [];
  const st = await lire('xl/styles.xml'), dates = stylesDates(st ? xml(st) : null);
  const feuilles = [];
  for (const sh of tous(wb, 'sheet')) {
    const cible = cibles.get(attr(sh, 'id')); if (!cible) continue;
    const chemin = cible.startsWith('/') ? cible.slice(1) : 'xl/' + cible.replace(/^\.\//, '');
    const contenu = await lire(chemin); if (!contenu) continue;
    const lignes = [];
    tous(xml(contenu), 'row').forEach(row => {
      const r = +(attr(row, 'r') || 0) - 1, i = r >= 0 ? r : lignes.length, ligne = [];
      enfants(row, 'c').forEach(c => {
        const ref = attr(c, 'r'), j = ref ? colonne(ref) : ligne.length, t = attr(c, 't') || 'n', v = enfants(c, 'v')[0], brut = v ? v.textContent : '';
        let val;
        if (t === 's') val = partages[+brut] ?? '';
        else if (t === 'inlineStr') { const is = enfants(c, 'is')[0]; val = is ? texteDe(is) : ''; }
        else if (t === 'b') val = brut === '1';
        else if (t === 'str' || t === 'e') val = brut;
        else if (brut === '') val = '';
        else { const n = Number(brut); val = !isFinite(n) ? brut : dates[+(attr(c, 's') || 0)] ? dateISO(n, base1904) : n; }
        while (ligne.length < j) ligne.push('');
        ligne[j] = val;
      });
      while (lignes.length < i) lignes.push([]);
      lignes[i] = ligne;
    });
    while (lignes.length && !lignes[lignes.length - 1].some(x => x !== '' && x !== null)) lignes.pop();
    feuilles.push({ nom: attr(sh, 'name') || `Feuille ${feuilles.length + 1}`, lignes });
  }
  return { feuilles };
}

// ---------- .xlsb (classeur binaire, enregistrements BIFF12) ----------
// Lu : noms et ordre des feuilles (workbook.bin), textes partagés (sharedStrings.bin), cellules des feuilles :
// textes, nombres (réels et RK), booléens, résultats de formules, dates (styles.bin) en « AAAA-MM-JJ ».
const utf16 = new TextDecoder('utf-16le');
function* enregistrements(b) {
  let o = 0;
  while (o < b.length) {
    let t = b[o++]; if (t & 0x80) t = (t & 0x7f) | ((b[o++] & 0x7f) << 7);
    let n = 0;
    for (let k = 0, d = 0; k < 4; k++, d += 7) { const x = b[o++]; n |= (x & 0x7f) << d; if (!(x & 0x80)) break; }
    if (o + n > b.length) return;
    yield [t, o, n]; o += n;
  }
}
// Chaîne « XLWideString » : longueur sur 4 octets, puis UTF-16. -> [texte, position suivante]
const chaine = (b, o) => { const n = u32(b, o); if (n === 0xffffffff) return ['', o + 4]; return [utf16.decode(b.subarray(o + 4, o + 4 + 2 * n)), o + 4 + 2 * n]; };
const reel = (b, o) => new DataView(b.buffer, b.byteOffset + o, 8).getFloat64(0, true);
const rk = v => { let x; if (v & 2) x = (v | 0) >> 2; else { const d = new DataView(new ArrayBuffer(8)); d.setUint32(4, v & 0xfffffffc, true); x = d.getFloat64(0, true); } return v & 1 ? x / 100 : x; };
async function lireXlsb(b) {
  const fichiers = repertoire(b);
  const brut = async chemin => { const f = fichiers.get(chemin); return f ? extraire(b, f) : null; };
  const wb = await brut('xl/workbook.bin');
  if (!wb) throw erreur("Ce fichier n'est pas un classeur Excel binaire (.xlsb) lisible.");
  const rels = await brut('xl/_rels/workbook.bin.rels'), liens = xml(rels ? utf8.decode(rels) : '<Relationships/>');
  const cibles = new Map(tous(liens, 'Relationship').map(r => [attr(r, 'Id'), attr(r, 'Target')]));
  const ordre = [];
  for (const [t, o] of enregistrements(wb)) if (t === 156) { const [id, p] = chaine(wb, o + 8), [nom] = chaine(wb, p); ordre.push([nom, id]); }
  const ss = await brut('xl/sharedStrings.bin'), partages = [];
  if (ss) for (const [t, o] of enregistrements(ss)) if (t === 19) partages.push(chaine(ss, o + 1)[0]);
  // Mises en forme : format de chaque style de cellule (BrtXF, dans cellXfs), pour reconnaître les dates.
  const st = await brut('xl/styles.bin'), perso = new Map(), dates = [];
  let base1904 = false, dansXfs = false;
  for (const [t, o] of enregistrements(wb)) if (t === 153) base1904 = (wb[o] & 1) === 1;
  if (st) for (const [t, o] of enregistrements(st)) {
    if (t === 44) perso.set(st[o] | (st[o + 1] << 8), chaine(st, o + 2)[0]);
    else if (t === 617) dansXfs = true; else if (t === 618) dansXfs = false;
    else if (t === 47 && dansXfs) { const f = st[o + 2] | (st[o + 3] << 8), code = perso.get(f); dates.push(code !== undefined ? formatDate(code) && /[dy]/i.test(String(code).replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) : DATES_INTEGREES.has(f) && !(f >= 18 && f <= 21) && !(f >= 45 && f <= 47)); }
  }
  const feuilles = [];
  for (const [nom, id] of ordre) {
    const cible = cibles.get(id); if (!cible) continue;
    const contenu = await brut(cible.startsWith('/') ? cible.slice(1) : 'xl/' + cible.replace(/^\.\//, '')); if (!contenu) continue;
    const lignes = []; let r = -1, ligne = null, j = -1;
    for (const [t, o] of enregistrements(contenu)) {
      if (t === 0) { r = u32(contenu, o); ligne = lignes[r] = lignes[r] || []; j = -1; continue; }
      if (!ligne || t < 1 || t > 18) continue;
      const court = t >= 12; j = court ? j + 1 : u32(contenu, o);
      const v = o + (court ? 4 : 8), genre = court ? t - 11 : t;
      let val;
      if (genre === 2) val = rk(u32(contenu, v));
      else if (genre === 5 || genre === 9) val = reel(contenu, v);
      else if (genre === 6 || genre === 8) val = chaine(contenu, v)[0];
      else if (genre === 7) val = partages[u32(contenu, v)] ?? '';
      else if (genre === 4 || genre === 10) val = contenu[v] === 1;
      else continue; // vide ou erreur
      if (typeof val === 'number' && val > 0) { const s = o + (court ? 0 : 4); if (dates[contenu[s] | (contenu[s + 1] << 8) | (contenu[s + 2] << 16)]) val = dateISO(val, base1904); }
      while (ligne.length < j) ligne.push('');
      ligne[j] = val;
    }
    for (let i = 0; i < lignes.length; i++) if (!lignes[i]) lignes[i] = [];
    while (lignes.length && !lignes[lignes.length - 1].some(x => x !== '' && x !== null)) lignes.pop();
    feuilles.push({ nom, lignes });
  }
  return { feuilles };
}

// ---------- CSV ----------
function decoder(b) {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return utf8.decode(b.subarray(3));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); }
}
// Séparateur le plus présent sur la première ligne, hors guillemets : « ; » (Excel français), « , » ou tabulation.
function separateur(t) {
  const n = { ';': 0, ',': 0, '\t': 0 }; let q = false;
  for (const ch of t) { if (ch === '"') q = !q; else if (!q && (ch === '\n' || ch === '\r')) break; else if (!q && ch in n) n[ch]++; }
  return [';', ',', '\t'].reduce((a, s) => (n[s] > n[a] ? s : a), ';');
}
function lireCsv(b) {
  const t = decoder(b), sep = separateur(t), lignes = [];
  let ligne = [], champ = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { champ += '"'; i++; } else q = false; } else champ += ch; continue; }
    if (ch === '"' && champ === '') q = true;
    else if (ch === sep) { ligne.push(champ); champ = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; ligne.push(champ); lignes.push(ligne); ligne = []; champ = ''; }
    else champ += ch;
  }
  if (champ !== '' || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  while (lignes.length && !lignes[lignes.length - 1].some(x => x.trim() !== '')) lignes.pop();
  return lignes;
}

async function lire(octets, nomFichier = '') {
  const b = octets instanceof Uint8Array ? octets : new Uint8Array(octets);
  const ext = (String(nomFichier).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
  if (ext === 'xls') throw erreur('Ancien format Excel (.xls) : enregistre le fichier en .xlsx ou en .csv depuis Excel.');
  const zip = b[0] === 0x50 && b[1] === 0x4b;
  if (ext === 'xlsb') { if (!zip) throw erreur("Ce fichier n'est pas un classeur Excel binaire (.xlsb) lisible."); return lireXlsb(b); }
  if (ext === 'xlsx' || ext === 'xlsm' || (!ext && zip)) return lireXlsx(b);
  if (ext === 'csv' || ext === 'txt' || !ext) return { feuilles: [{ nom: String(nomFichier).replace(/\.[^.]*$/, '') || 'CSV', lignes: lireCsv(b) }] };
  throw erreur(`Format « .${ext} » non pris en charge : choisis un fichier .xlsx ou .csv.`);
}

// ---------- Écriture : classeur .xlsx (zip sans compression, textes en ligne) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const zip = fichiers => {
  const enc = new TextEncoder(), parts = [], centre = []; let off = 0;
  fichiers.forEach(([nom, contenu]) => { const n = enc.encode(nom), d = typeof contenu === 'string' ? enc.encode(contenu) : contenu, crc = crc32(d);
    const h = new Uint8Array(30 + n.length), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint32(14, crc, true); v.setUint32(18, d.length, true); v.setUint32(22, d.length, true); v.setUint16(26, n.length, true); h.set(n, 30);
    const c = new Uint8Array(46 + n.length), w = new DataView(c.buffer);
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true); w.setUint32(16, crc, true); w.setUint32(20, d.length, true); w.setUint32(24, d.length, true); w.setUint16(28, n.length, true); w.setUint32(42, off, true); c.set(n, 46);
    parts.push(h, d); centre.push(c); off += h.length + d.length; });
  const tc = centre.reduce((t, c) => t + c.length, 0), fin = new Uint8Array(22), x = new DataView(fin.buffer);
  x.setUint32(0, 0x06054b50, true); x.setUint16(8, fichiers.length, true); x.setUint16(10, fichiers.length, true); x.setUint32(12, tc, true); x.setUint32(16, off, true);
  const tout = new Uint8Array(off + tc + 22); let p = 0; [...parts, ...centre, fin].forEach(b => { tout.set(b, p); p += b.length; }); return tout;
};
const lettres = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const xe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const feuilleXml = lignes => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="${Math.max(1, ...lignes.map(l => l.length))}" width="22" customWidth="1"/></cols><sheetData>${lignes.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => v === '' || v == null ? '' : typeof v === 'number' ? `<c r="${lettres(c)}${r + 1}"><v>${v}</v></c>` : `<c r="${lettres(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
// Mode tableau : première ligne en titres (gras, figée, filtres), largeurs selon le contenu, « AAAA-MM-JJ » en vraies dates.
const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EDF2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
const JOUR_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const serieJour = v => { const m = typeof v === 'string' && JOUR_ISO.exec(v); if (!m) return null; const t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t); return +m[1] >= 1901 && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? Math.round((t - Date.UTC(1899, 11, 30)) / 864e5) : null; };
const celluleTableau = (v, r, c) => {
  const ref = `${lettres(c)}${r + 1}`, s = r === 0 ? ' s="1"' : '';
  if (v === '' || v == null) return s ? `<c r="${ref}"${s}/>` : '';
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
  if (typeof v === 'boolean') return `<c r="${ref}"${s} t="b"><v>${v ? 1 : 0}</v></c>`;
  const j = r ? serieJour(v) : null; if (j !== null) return `<c r="${ref}" s="2"><v>${j}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xe(String(v).slice(0, 32767))}</t></is></c>`;
};
const feuilleTableau = lignes => {
  const n = Math.max(1, lignes.reduce((m, l) => Math.max(m, l.length), 0)), larg = Array.from({ length: n }, (_, c) => Math.min(60, Math.max(9, 3 + lignes.slice(0, 2000).reduce((m, l) => Math.max(m, ...String(l[c] ?? '').split('\n').map(x => x.length)), 0))));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${larg.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${lignes.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => celluleTableau(v, r, c)).join('')}</row>`).join('')}</sheetData>${lignes.length > 1 ? `<autoFilter ref="A1:${lettres(n - 1)}${lignes.length}"/>` : ''}</worksheet>`;
};
// feuilles : [[nom, lignes]] -> octets .xlsx
const classeurXlsx = (feuilles, { tableau = false } = {}) => zip([
  ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${tableau ? '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' : ''}${feuilles.map((f, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
  ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
  ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${feuilles.map((f, i) => `<sheet name="${xe(f[0])}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${feuilles.map((f, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}${tableau ? `<Relationship Id="rId${feuilles.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` : ''}</Relationships>`],
  ...(tableau ? [['xl/styles.xml', STYLES]] : []),
  ...feuilles.map((f, i) => [`xl/worksheets/sheet${i + 1}.xml`, tableau ? feuilleTableau(f[1]) : feuilleXml(f[1])])
]);
window.Xlsx = { lire, ecrire: classeurXlsx, _csv: lireCsv, _dateISO: dateISO, _zip: zip };
}
