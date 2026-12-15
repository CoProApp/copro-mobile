// Pièces du dossier de consultation (DCE) : reconnaissance, archives zip, dépôt dans le seau privé « documents »
// (dossier marches/<id du marché>/) et relecture. La lecture à l'écran est dans lecteur.js.
// Aucune dépendance : zip lu par son répertoire central et DecompressionStream('deflate-raw').
// Dce.TYPES : code -> [sigle, libellé] ; Dce.typeDePiece('CCTP_lot1.pdf') -> 'cctp' (même règle que la fonction serveur)
// Dce.format(octets, nom) -> 'pdf', 'image', 'docx', 'xlsx', 'xlsb', 'pptx', 'odt', 'ods', 'odp', 'doc', 'xls', 'ppt', 'msg', 'eml',
//   'rtf', 'html', 'texte', 'dwg', 'zip', 'chiffre' (protégé par un mot de passe) ou null
// Dce.fichiersDe(nom, octets) -> Promise<[{ nom, ext, mime, octets }]> (un zip est ouvert, deux niveaux au plus)
// Dce.deposer(marcheId, fichiers) -> Promise<[ligne de marches_pieces]> ; Dce.lire(piece) -> Promise<Uint8Array>
// Dce.pdfSimple(titre, paragraphes) -> octets d'un PDF texte (pièces d'exemple de la démonstration)
{
const O = window.Outils;
const TYPES = {
  rc: ['RC', 'Règlement de consultation'], ccap: ['CCAP', 'Clauses administratives (CCAP)'], cctp: ['CCTP', 'Clauses techniques (CCTP)'],
  ae: ['AE', "Acte d'engagement"], bpu: ['BPU', 'Bordereau des prix'], dpgf: ['DPGF', 'Décomposition du prix'], dqe: ['DQE', 'Détail quantitatif'],
  avis: ['Avis', "Avis d'appel public"], annexe: ['Annexe', 'Annexe'], autre: ['Pièce', 'Autre pièce']
};
const ORDRE = ['rc', 'cctp', 'ccap', 'ae', 'bpu', 'dpgf', 'dqe', 'avis', 'annexe', 'autre'];
const OOXML = 'application/vnd.openxmlformats-officedocument.', ODF = 'application/vnd.oasis.opendocument.';
const [WORD, EXCEL, DIAPOS] = ['wordprocessingml.document', 'spreadsheetml.sheet', 'presentationml.presentation'].map(x => OOXML + x);
// Types acceptés par le seau « documents » ; une extension absente d'ici est rangée en text/plain.
const MIME = { pdf: 'application/pdf', docx: WORD, docm: WORD, dotx: WORD, dotm: WORD, doc: 'application/msword', dot: 'application/msword', rtf: 'application/rtf',
  xlsx: EXCEL, xlsm: EXCEL, xltx: EXCEL, xltm: EXCEL, xls: 'application/vnd.ms-excel', xlt: 'application/vnd.ms-excel', xlsb: 'application/vnd.ms-excel',
  pptx: DIAPOS, pptm: DIAPOS, ppsx: DIAPOS, potx: DIAPOS, ppt: 'application/vnd.ms-powerpoint', pps: 'application/vnd.ms-powerpoint',
  odt: ODF + 'text', ott: ODF + 'text', ods: ODF + 'spreadsheet', ots: ODF + 'spreadsheet', odp: ODF + 'presentation', msg: 'application/vnd.ms-outlook', eml: 'message/rfc822', dwg: 'image/vnd.dwg',
  txt: 'text/plain', csv: 'text/csv', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', tif: 'image/tiff', heic: 'image/heic' };
const FICHIER_MAX = 25 * 1024 * 1024, TOTAL_MAX = 120 * 1024 * 1024, FICHIERS_MAX = 60;
const erreur = m => Object.assign(new Error(m), { attendue: true });
const sansAccents = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const extension = nom => ((/\.([a-z0-9]{2,7})$/i.exec(nom || '') || [])[1] || '').toLowerCase();

const typeDePiece = nom => {
  const n = ' ' + sansAccents(nom).replace(/\.[a-z0-9]{2,4}$/, '').replace(/[_\-.()[\]]+/g, ' ') + ' ';
  if (/\bcctp\b|\bccp\b|clauses? (techniques|particulieres)|cahier des charges/.test(n) && !/administratives/.test(n)) return 'cctp';
  if (/\bccap\b|clauses? administratives/.test(n)) return 'ccap';
  if (/\brc\b|reglement (de (la )?)?consultation/.test(n)) return 'rc';
  if (/\bae\b|acte d ?engagement|\batri\b/.test(n)) return 'ae';
  if (/\bbpu?\b|bordereau (des |de )?prix/.test(n)) return 'bpu';
  if (/\bdpgf\b|decomposition (globale )?(du|des) prix/.test(n)) return 'dpgf';
  if (/\bdqe\b|detail quantitatif/.test(n)) return 'dqe';
  if (/\baapc\b|\bavis\b/.test(n)) return 'avis';
  if (/annexe/.test(n)) return 'annexe';
  return 'autre';
};

// ---------- Zip ----------
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
// Noms sans le drapeau UTF-8 : page de code DOS d'Europe de l'Ouest (850), celle des archives faites sous Windows.
const CP850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ';
const nomZip = (o, utf8) => {
  if (utf8) return new TextDecoder('utf-8').decode(o);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(o); } catch (e) { return [...o].map(c => (c < 128 ? String.fromCharCode(c) : CP850[c - 128])).join(''); }
};
function repertoire(b) {
  let fin = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (u32(b, i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw erreur('Archive zip illisible.');
  const n = u16(b, fin + 10), debut = u32(b, fin + 16), entrees = [];
  if (debut === 0xffffffff) throw erreur('Archive trop volumineuse (zip64) : décompresse-la puis importe les fichiers.');
  for (let k = 0, o = debut; k < n; k++) {
    if (u32(b, o) !== 0x02014b50) throw erreur('Archive zip endommagée.');
    const drapeaux = u16(b, o + 8), methode = u16(b, o + 10), taille = u32(b, o + 20), brute = u32(b, o + 24), lnom = u16(b, o + 28), lext = u16(b, o + 30), lcom = u16(b, o + 32), local = u32(b, o + 42);
    entrees.push({ nom: nomZip(b.subarray(o + 46, o + 46 + lnom), drapeaux & 0x800).replace(/\\/g, '/').replace(/^\/+/, ''), methode, taille, brute, local, chiffre: !!(drapeaux & 1) });
    o += 46 + lnom + lext + lcom;
  }
  return entrees;
}
async function extraire(b, e) {
  if (e.chiffre) throw erreur(`« ${e.nom} » est protégé par un mot de passe.`);
  const o = e.local + 30 + u16(b, e.local + 26) + u16(b, e.local + 28), brut = b.subarray(o, o + e.taille);
  if (e.methode === 0) return brut.slice();
  if (e.methode !== 8) throw erreur(`« ${e.nom} » : compression non prise en charge.`);
  if (typeof DecompressionStream === 'undefined') throw erreur('Décompression indisponible sur ce système.');
  const flux = new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}
const estZip = o => o && o.length > 4 && o[0] === 0x50 && o[1] === 0x4b && o[2] === 0x03 && o[3] === 0x04;
// Contenu d'une archive : { nom -> octets } pour les entrées choisies.
async function dezipper(b, garder = () => true) {
  const r = new Map();
  for (const e of repertoire(b)) if (!e.nom.endsWith('/') && garder(e)) r.set(e.nom, await extraire(b, e));
  return r;
}

// ---------- Formats ----------
// Extensions acceptées pour chaque format (la première remplace une extension qui ne correspond pas au contenu).
const EXT = { pdf: ['pdf'], docx: ['docx', 'docm', 'dotx', 'dotm'], xlsx: ['xlsx', 'xlsm', 'xltx', 'xltm'], xlsb: ['xlsb'], pptx: ['pptx', 'pptm', 'ppsx', 'potx'], odt: ['odt', 'ott'], ods: ['ods', 'ots'], odp: ['odp'],
  doc: ['doc', 'dot'], xls: ['xls', 'xlt'], ppt: ['ppt', 'pps'], msg: ['msg'], eml: ['eml'], rtf: ['rtf', 'doc'], html: ['html', 'htm'], dwg: ['dwg'], texte: ['txt', 'csv', 'tsv', 'xml', 'json', 'md', 'log', 'dxf', 'ics', 'geojson', 'gpx', 'kml'] };
const bureautique = noms => { for (const n of noms) if (/^word\/document\d*\.xml$/i.test(n)) return 'docx'; return noms.has('xl/workbook.xml') ? 'xlsx' : noms.has('xl/workbook.bin') ? 'xlsb' : noms.has('ppt/presentation.xml') ? 'pptx' : null; };
const debute = (o, s, d = 0) => { for (let i = 0; i < s.length; i++) if (o[d + i] !== s.charCodeAt(i)) return false; return true; };
const typeImage = (o, ext) => (debute(o, '\xff\xd8\xff') ? 'jpg' : debute(o, '\x89PNG') ? 'png' : debute(o, 'GIF8') ? 'gif' : debute(o, 'RIFF') && debute(o, 'WEBP', 8) ? 'webp' : debute(o, 'II*\0') || debute(o, 'MM\0*') ? 'tif'
  : debute(o, 'ftyphei', 4) || debute(o, 'ftypmif1', 4) ? 'heic' : debute(o, 'BM') && ext === 'bmp' ? 'bmp' : ext === 'svg' && !o.subarray(0, 512).includes(0) ? 'svg' : null);
function format(o, nom = '') {
  if (!o || !o.length) return null;
  const ext = extension(nom);
  if (debute(o, '%PDF')) return 'pdf';
  if (typeImage(o, ext)) return 'image';
  if (debute(o, '{\\rtf')) return 'rtf';
  if (debute(o, 'AC10')) return 'dwg';
  if (estZip(o)) {
    let noms;
    try { noms = new Set(repertoire(o).map(e => e.nom)); } catch (e) { return null; }
    const b = bureautique(noms); if (b) return b;
    if (noms.has('content.xml') && noms.has('mimetype')) { // le type est écrit en clair au début de l'archive
      const m = /opendocument\.(text|spreadsheet|presentation)/.exec(String.fromCharCode(...o.subarray(30, 130)));
      return m ? { text: 'odt', spreadsheet: 'ods', presentation: 'odp' }[m[1]] : /^od[sp]$/.test(ext) ? ext : 'odt';
    }
    return 'zip';
  }
  // Ancien Office ou Outlook : d'après le contenu, sinon l'extension.
  if (debute(o, '\xd0\xcf\x11\xe0')) return (window.Ole && window.Ole.genre(o)) || (['xls', 'ppt', 'msg'].includes(ext) ? ext : 'doc');
  return ext === 'eml' ? 'eml' : EXT.html.includes(ext) ? 'html' : EXT.texte.includes(ext) ? 'texte' : null;
}
// Fichiers rangeables d'un fichier choisi ou téléchargé : un zip est ouvert (deux niveaux au plus).
async function fichiersDe(nom, octets, niveau = 0) {
  const f = format(octets, nom);
  if (f === 'zip') {
    if (niveau >= 2) return [];
    const entrees = await dezipper(octets, e => !e.chiffre && e.taille <= FICHIER_MAX * 2 && !/(^|\/)(__MACOSX|\.)/.test(e.nom));
    const sortie = [];
    for (const [n, o] of entrees) sortie.push(...await fichiersDe(n.split('/').pop() || n, o, niveau + 1));
    return sortie;
  }
  if (!f) return [];
  const avant = extension(nom), image = f === 'image' ? typeImage(octets, avant) : null;
  const ext = image || (f === 'chiffre' ? (MIME[avant] ? avant : 'doc') : EXT[f].includes(avant) ? avant : EXT[f][0]);
  const propre = avant === ext || { jpg: 'jpeg', tif: 'tiff', heic: 'heif' }[ext] === avant ? nom : nom.replace(/\.[a-z0-9]{2,7}$/i, '') + '.' + ext;
  return [{ nom: propre.replace(/[\u0000-\u001f]/g, '').slice(-200), ext, mime: MIME[ext] || 'text/plain', octets }];
}

// ---------- Dépôt et relecture ----------
const memoire = new Map(); // chemin -> octets (démonstration, et cache de lecture)
let enCache = 0;
const garderEnCache = (chemin, o) => {
  if (memoire.has(chemin)) return;
  memoire.set(chemin, o); enCache += o.length;
  // Cache borné : les plus anciens sortent (sauf en démonstration, où c'est le seul exemplaire).
  if (window.Store && window.Store.mode !== 'production') return;
  for (const [k, v] of memoire) { if (enCache <= 80 * 1024 * 1024) break; memoire.delete(k); enCache -= v.length; }
};
const propre = nom => sansAccents(nom).replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(-80) || 'piece';
// Un fichier déjà présent (même nom, même taille) n'est pas repris.
async function deposer(marcheId, fichiers, source = 'import') {
  const St = window.Store, prod = St.mode === 'production';
  const deja = new Set(St.lignes('marches_pieces').filter(p => String(p.marche_id) === String(marcheId)).map(p => `${p.nom_fichier}|${p.taille_octets}`));
  const lignes = [], tropLourds = []; let total = 0;
  for (const f of fichiers) {
    if (deja.has(`${f.nom}|${f.octets.length}`)) continue;
    if (f.octets.length > FICHIER_MAX) { tropLourds.push(f.nom); continue; }
    if (lignes.length >= FICHIERS_MAX || total + f.octets.length > TOTAL_MAX) throw erreur('Trop de fichiers d\'un coup : importe le DCE en plusieurs fois.');
    const id = O.uuid(), chemin = `marches/${marcheId}/${id.slice(0, 8)}-${propre(f.nom)}`;
    if (prod) await window.Supa.deposer(chemin, f.octets, f.mime);
    garderEnCache(chemin, f.octets);
    lignes.push(await St.enregistrer('marches_pieces', { id, marche_id: String(marcheId), type: typeDePiece(f.nom), nom_fichier: f.nom, chemin_storage: chemin,
      type_mime: f.mime, taille_octets: f.octets.length, source }));
    deja.add(`${f.nom}|${f.octets.length}`); total += f.octets.length;
  }
  // Un plan trop lourd n'empêche pas de garder le reste du dossier.
  if (tropLourds.length && !lignes.length) throw erreur(`« ${tropLourds[0]} » dépasse 25 Mo.`);
  lignes.tropLourds = tropLourds;
  return lignes;
}
async function lire(piece) {
  const ch = piece.chemin_storage;
  if (memoire.has(ch)) return memoire.get(ch);
  if (!window.Store || window.Store.mode !== 'production') {
    // Démonstration : les pièces d'exemple sont refaites à la demande (Dce.exemple, posé par marches-demo.js).
    const o = window.Dce.exemple ? window.Dce.exemple(piece) : null;
    if (o) { garderEnCache(ch, o); return o; }
    throw erreur('Fichier absent de ce poste.');
  }
  if (navigator.onLine === false) throw erreur('Hors connexion : la pièce s\'ouvrira au retour du réseau.');
  const lien = await window.Supa.lienSigne(ch, 120);
  if (!lien) throw erreur('Pièce introuvable sur le serveur.');
  const r = await fetch(lien);
  if (!r.ok) throw erreur(r.status === 404 || r.status === 400 ? 'Pièce introuvable sur le serveur.' : `Téléchargement impossible (erreur ${r.status}).`);
  const o = new Uint8Array(await r.arrayBuffer());
  garderEnCache(ch, o);
  return o;
}

// ---------- PDF texte (pièces d'exemple de la démonstration) ----------
// Une police standard (Helvetica, codage WinAnsi), pages A4, retour à la ligne simple.
const WIN = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '–': 150, '—': 151, 'œ': 156, 'Œ': 140 };
const winAnsi = s => [...s].map(c => { const k = c.charCodeAt(0); return WIN[c] || (k < 256 ? k : 63); });
const chainePdf = s => winAnsi(s).map(k => (k === 40 || k === 41 || k === 92 ? '\\' + String.fromCharCode(k) : k < 32 || k > 126 ? '\\' + k.toString(8).padStart(3, '0') : String.fromCharCode(k))).join('');
const couper = (t, n) => { const l = []; let c = ''; for (const m of String(t).split(/\s+/)) { if ((c + ' ' + m).trim().length > n) { if (c) l.push(c); c = m; } else c = (c + ' ' + m).trim(); } if (c) l.push(c); return l.length ? l : ['']; };
function pdfSimple(titre, paragraphes) {
  const lignes = [[titre, 15, true], ['', 11, false]];
  paragraphes.forEach(p => { const titreP = /^#\s/.test(p); couper(p.replace(/^#\s/, ''), titreP ? 70 : 92).forEach(l => lignes.push([l, titreP ? 12 : 10, titreP])); lignes.push(['', 6, false]); });
  const pages = []; let y = 800, cour = [];
  for (const [t, taille, gras] of lignes) {
    if (y < 60) { pages.push(cour); cour = []; y = 800; }
    if (t) cour.push(`BT /${gras ? 'F2' : 'F1'} ${taille} Tf 56 ${y} Td (${chainePdf(t)}) Tj ET`);
    y -= taille + 5;
  }
  pages.push(cour);
  const objets = [];
  const n = pages.length, idPages = 2, premierePage = 5;
  objets[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objets[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${premierePage + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`;
  objets[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objets[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((p, i) => {
    const contenu = p.join('\n');
    objets[premierePage + 2 * i] = `<< /Type /Page /Parent ${idPages} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${premierePage + 2 * i + 1} 0 R >>`;
    objets[premierePage + 2 * i + 1] = `<< /Length ${contenu.length} >>\nstream\n${contenu}\nendstream`;
  });
  let s = '%PDF-1.4\n'; const pos = [];
  for (let i = 1; i < objets.length; i++) { pos[i] = s.length; s += `${i} 0 obj\n${objets[i]}\nendobj\n`; }
  const xref = s.length;
  s += `xref\n0 ${objets.length}\n0000000000 65535 f \n${pos.slice(1).map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(s, c => c.charCodeAt(0) & 255);
}

const taille = n => (n >= 1048576 ? `${(n / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
window.Dce = { TYPES, ORDRE, MIME, typeDePiece, format, fichiersDe, dezipper, deposer, lire, pdfSimple, taille, garderEnCache, _memoire: memoire };
}
