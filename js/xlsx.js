// Lecture des fichiers Excel (.xlsx) et CSV, sans dépendance.
// .xlsx : archive zip lue par son répertoire central, décompression par DecompressionStream('deflate-raw'),
// XML lu par DOMParser. Textes partagés et en ligne, nombres, dates (numéros de série -> AAAA-MM-JJ).
// .csv : séparateur « ; », « , » ou tabulation, guillemets, UTF-8 avec ou sans BOM, sinon Windows-1252.
// Xlsx.lire(octets, nomFichier) -> Promise<{ feuilles: [{ nom, lignes: [[valeur, ...], ...] }] }>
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
  if (ext === 'xlsx' || ext === 'xlsm' || (!ext && zip)) return lireXlsx(b);
  if (ext === 'csv' || ext === 'txt' || !ext) return { feuilles: [{ nom: String(nomFichier).replace(/\.[^.]*$/, '') || 'CSV', lignes: lireCsv(b) }] };
  throw erreur(`Format « .${ext} » non pris en charge : choisis un fichier .xlsx ou .csv.`);
}

window.Xlsx = { lire, _csv: lireCsv, _dateISO: dateISO };
}
