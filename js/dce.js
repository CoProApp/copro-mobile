// Pièces du dossier de consultation (DCE) : reconnaissance, archives zip, lecture des documents Word et
// OpenDocument, dépôt dans le seau privé « documents » (dossier marches/<id du marché>/) et relecture.
// Aucune dépendance : zip lu par son répertoire central et DecompressionStream('deflate-raw'), XML par DOMParser.
// Dce.TYPES : code -> [sigle, libellé] ; Dce.typeDePiece('CCTP_lot1.pdf') -> 'cctp' (même règle que la fonction serveur)
// Dce.format(octets, nom) -> 'pdf' | 'docx' | 'odt' | 'xlsx' | 'ods' | 'doc' | 'xls' | 'zip' | 'image' | 'texte' | null
// Dce.fichiersDe(nom, octets) -> Promise<[{ nom, ext, mime, octets }]> (un zip est ouvert, deux niveaux au plus)
// Dce.enHtml(octets, format) -> Promise<string> (Word ou OpenDocument en HTML sûr : titres, listes, tableaux)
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
const MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet', txt: 'text/plain', csv: 'text/csv', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const FICHIER_MAX = 25 * 1024 * 1024, TOTAL_MAX = 120 * 1024 * 1024, FICHIERS_MAX = 60;
const erreur = m => Object.assign(new Error(m), { attendue: true });
const sansAccents = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const extension = nom => ((/\.([a-z0-9]{2,4})$/i.exec(nom || '') || [])[1] || '').toLowerCase();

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
const bureautique = noms => (noms.has('word/document.xml') ? 'docx' : noms.has('xl/workbook.xml') ? 'xlsx' : null);
function format(o, nom = '') {
  if (!o || !o.length) return null;
  if (o[0] === 0x25 && o[1] === 0x50 && o[2] === 0x44 && o[3] === 0x46) return 'pdf';
  if (o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return 'image';
  if (o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4e && o[3] === 0x47) return 'image';
  const ext = extension(nom);
  if (estZip(o)) {
    let noms;
    try { noms = new Set(repertoire(o).map(e => e.nom)); } catch (e) { return null; }
    const b = bureautique(noms); if (b) return b;
    if (noms.has('content.xml') && noms.has('mimetype')) return ext === 'ods' ? 'ods' : 'odt';
    return 'zip';
  }
  if (o[0] === 0xd0 && o[1] === 0xcf && o[2] === 0x11 && o[3] === 0xe0) return ext === 'xls' ? 'xls' : 'doc';
  if (['txt', 'csv'].includes(ext)) return 'texte';
  return null;
}
const EXT = { pdf: 'pdf', docx: 'docx', xlsx: 'xlsx', odt: 'odt', ods: 'ods', doc: 'doc', xls: 'xls' };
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
  const ext = f === 'image' ? (octets[0] === 0xff ? 'jpg' : 'png') : f === 'texte' ? (extension(nom) === 'csv' ? 'csv' : 'txt') : EXT[f];
  const propre = extension(nom) === ext || (ext === 'jpg' && extension(nom) === 'jpeg') ? nom : nom.replace(/\.[a-z0-9]{2,4}$/i, '') + '.' + ext;
  return [{ nom: propre.replace(/[\u0000-\u001f]/g, '').slice(-200), ext, mime: MIME[ext], octets }];
}

// ---------- Word et OpenDocument en HTML ----------
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xml = t => { const d = new DOMParser().parseFromString(t, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw erreur('Document illisible.'); return d; };
const enfants = (n, nom) => [...n.childNodes].filter(x => x.nodeType === 1 && x.localName === nom);
const attr = (n, nom) => { if (!n) return null; const a = [...n.attributes].find(x => x.localName === nom); return a ? a.value : null; };
const premier = (n, nom) => n.getElementsByTagNameNS('*', nom)[0] || null;

function runsWord(p) {
  let h = '';
  for (const n of p.childNodes) {
    if (n.nodeType !== 1) continue;
    if (n.localName === 'r') {
      const pr = enfants(n, 'rPr')[0], gras = pr && enfants(pr, 'b').length && attr(enfants(pr, 'b')[0], 'val') !== '0';
      let t = '';
      for (const x of n.childNodes) {
        if (x.nodeType !== 1) continue;
        if (x.localName === 't') t += esc(x.textContent);
        else if (x.localName === 'tab') t += ' ';
        else if (x.localName === 'br' || x.localName === 'cr') t += '<br>';
      }
      h += gras && t.trim() ? `<b>${t}</b>` : t;
    } else if (['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple'].includes(n.localName)) h += runsWord(n);
  }
  return h;
}
function paraWord(p) {
  const pr = enfants(p, 'pPr')[0], style = sansAccents(attr(pr && enfants(pr, 'pStyle')[0], 'val') || '');
  const html = runsWord(p).trim(), m = /(heading|titre|title)\s?(\d)?/.exec(style);
  if (!html) return '';
  if (m) return `<h${Math.min(6, 2 + (+m[2] || 1))}>${html}</h${Math.min(6, 2 + (+m[2] || 1))}>`;
  if (pr && enfants(pr, 'numPr').length) return `<li>${html}</li>`;
  return `<p>${html}</p>`;
}
function blocsWord(conteneur) {
  let h = '', liste = false;
  for (const n of conteneur.childNodes) {
    if (n.nodeType !== 1) continue;
    let b = '';
    if (n.localName === 'p') b = paraWord(n);
    else if (n.localName === 'tbl') b = `<table>${enfants(n, 'tr').map(tr => `<tr>${enfants(tr, 'tc').map(tc => `<td>${blocsWord(tc)}</td>`).join('')}</tr>`).join('')}</table>`;
    else if (n.localName === 'sdt') { const c = enfants(n, 'sdtContent')[0]; if (c) b = blocsWord(c); }
    if (!b) continue;
    const li = b.startsWith('<li>');
    if (li && !liste) h += '<ul>'; if (!li && liste) h += '</ul>';
    liste = li; h += b;
  }
  return h + (liste ? '</ul>' : '');
}
function blocsOdt(conteneur) {
  let h = '';
  for (const n of conteneur.childNodes) {
    if (n.nodeType !== 1) continue;
    if (n.localName === 'h') h += `<h3>${esc(n.textContent)}</h3>`;
    else if (n.localName === 'p') { const t = esc(n.textContent).trim(); if (t) h += `<p>${t}</p>`; }
    else if (n.localName === 'list') h += `<ul>${enfants(n, 'list-item').map(li => `<li>${blocsOdt(li)}</li>`).join('')}</ul>`;
    else if (n.localName === 'table') h += `<table>${[...n.getElementsByTagNameNS('*', 'table-row')].map(tr => `<tr>${enfants(tr, 'table-cell').map(tc => `<td>${blocsOdt(tc)}</td>`).join('')}</tr>`).join('')}</table>`;
    else if (n.localName === 'section') h += blocsOdt(n);
  }
  return h;
}
async function enHtml(octets, fmt) {
  const f = fmt || format(octets);
  if (f === 'docx') {
    const e = await dezipper(octets, x => x.nom === 'word/document.xml');
    const corps = premier(xml(new TextDecoder().decode(e.get('word/document.xml'))), 'body');
    return corps ? blocsWord(corps) : '';
  }
  if (f === 'odt') {
    const e = await dezipper(octets, x => x.nom === 'content.xml');
    const corps = premier(xml(new TextDecoder().decode(e.get('content.xml'))), 'text');
    return corps ? blocsOdt(corps) : '';
  }
  if (f === 'texte') return `<pre>${esc(new TextDecoder().decode(octets))}</pre>`;
  throw erreur('Aperçu impossible pour ce format : enregistre le fichier pour l\'ouvrir.');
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
window.Dce = { TYPES, ORDRE, MIME, typeDePiece, format, fichiersDe, dezipper, enHtml, deposer, lire, pdfSimple, taille, garderEnCache, _memoire: memoire };
}
