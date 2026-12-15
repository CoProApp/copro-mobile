// Contenu d'un document pour l'assistant : n'importe quel fichier -> texte et tableaux exploitables.
// La lecture des formats (Excel, Word, PowerPoint, OpenDocument, RTF, courriels, pages web…) est celle de lecteur.js ;
// ici on en tire du texte simple et des valeurs typées. Rien n'est envoyé ni exécuté.
//
// Extrait.lire(octets, nom) -> Promise<{ nom, genre: 'texte' | 'tableur', texte?, feuilles?: [{ nom, lignes: [[valeur]] }] }>
//     valeur : nombre, « AAAA-MM-JJ » (date), texte, vrai/faux ou ''. Rejette avec un message en français (err.attendue).
// Extrait.pourIA(extrait) -> texte montré au modèle (borné : le reste se lit avec page et interroger)
// Extrait.page(extrait, { feuille, debut }) -> suite du texte ou des lignes
// Extrait.interroger(extrait, demande, { apparier }) -> filtre, tri, regroupement et calculs exacts sur un tableau
// Extrait.developper(fichier) -> Promise<[File]> : archive zip ou courriel ouvert (le courriel, puis ses pièces jointes)
{
const L = () => window.Lecteur, Dc = () => window.Dce;
const erreur = m => Object.assign(new Error(m), { attendue: true });
const TEXTE_IA = 150000, TABLEAU_IA = 40000, PAGE = 45000, CELLULE = 300;
const extension = nom => ((/\.([a-z0-9]{1,7})$/i.exec(nom || '') || [])[1] || '').toLowerCase();
const SONS = /^(mp3|m4a|wav|ogg|opus|aac|flac|wma|mp4|mov|avi|mkv|webm|wmv|m4v|3gp)$/, PROGRAMMES = /^(exe|msi|dll|bat|cmd|ps1|vbs|scr|com|jar|apk|dmg|lnk|iso)$/;

// ---------- Valeurs ----------
const deux = n => String(n).padStart(2, '0');
const vide = v => v === null || v === undefined || v === '' || (typeof v === 'string' && !v.trim());
// « 1 234,56 € », « 12.5 », « 20 % » -> nombre ; null si ce n'en est pas un.
function nombre(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let s = v.replace(/[\s  ]/g, '').replace(/(€|eur|euros?|ht|ttc)+$/i, '').replace(/^€/, '');
  const pc = /%$/.test(s); if (pc) s = s.slice(0, -1);
  if (!/^[-+(]?[\d.,']*\d[\d.,']*\)?$/.test(s)) return null;
  const neg = /^\(.*\)$/.test(s); s = s.replace(/[()']/g, '');
  const a = s.lastIndexOf(','), b = s.lastIndexOf('.');
  if (a >= 0 && b >= 0) s = a > b ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (a >= 0) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (s.split('.').length > 2) s = s.replace(/\./g, '');
  const n = Number(s); if (!Number.isFinite(n)) return null;
  return (neg ? -n : n) / (pc ? 100 : 1);
}
// Date écrite (ISO, 14/12/2026, 14.12.26) -> « AAAA-MM-JJ » ; null sinon.
function jour(v) {
  if (typeof v !== 'string') return null;
  let m = /^\s*(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(v); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:\s.*)?$/.exec(v); if (!m || +m[1] > 31 || +m[2] > 12 || !+m[1] || !+m[2]) return null;
  const a = m[3].length === 2 ? (+m[3] > 69 ? 1900 : 2000) + +m[3] : +m[3];
  return `${a}-${deux(m[2])}-${deux(m[1])}`;
}
const DATES = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
const estDate = f => {
  if (typeof f === 'number') return DATES.has(f);
  const s = String(f || '').split(';')[0].replace(/"[^"]*"|\\.|\[(?!(?:h+|m+|s+)\])[^\]]*\]|_.|\*./gi, '');
  return /[dy]/i.test(s) || (/m/i.test(s) && !/[hs]/i.test(s) && !/[#0]/.test(s));
};
const HEURES = new Set([18, 19, 20, 21, 22, 45, 46, 47]);
const aHeure = f => (typeof f === 'number' ? HEURES.has(f) : /[hs]/i.test(String(f || '').split(';')[0].replace(/"[^"]*"|\\.|\[(?!(?:h+|m+|s+)\])[^\]]*\]/gi, '')));
const arrondi = n => (Number.isInteger(n) ? n : Number(n.toPrecision(12)));
function valeur(c, cl) {
  if (!c) return '';
  let v = c.v;
  // Valeur déjà mise en forme par le tableur (OpenDocument) : c'est elle qui fait foi.
  if (c.t !== undefined && c.t !== null) { const t = String(c.t).trim(), j = jour(t), n = j ? null : typeof v === 'number' ? nombre(t) : null; return j || (n === null ? t : n); }
  if (typeof v === 'number') {
    const s = (cl.styles || [])[c.s];
    // Date, avec l'heure si elle y est ; heure ou durée seule : telle que le tableur l'affiche.
    if (s && v > 0 && v < 2958466 && estDate(s.format)) { const j = window.Xlsx._dateISO(Math.floor(v), cl.base1904), mn = Math.round((v % 1) * 1440); return mn > 0 && mn < 1440 && aHeure(s.format) ? `${j} ${deux(Math.floor(mn / 60))}:${deux(mn % 60)}` : j; }
    if (s && aHeure(s.format) && !estDate(s.format)) { const t = L().nombre(v, s.format, cl.base1904); if (t) return t; }
    return arrondi(v);
  }
  if (typeof v === 'string') return v.replace(/\r\n?/g, '\n').trim();
  return v === null || v === undefined ? '' : v;
}
function feuillesDe(cl) {
  return cl.feuilles.map(f => {
    const lignes = Array.from(f.lignes, l => { const r = Array.from(l || [], c => valeur(c, cl)); while (r.length && r[r.length - 1] === '') r.pop(); return r; });
    while (lignes.length && !lignes[lignes.length - 1].length) lignes.pop();
    return { nom: f.nom, lignes };
  });
}

// ---------- HTML du lecteur -> texte simple (titres, listes et tableaux gardés) ----------
function texteDe(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const plat = n => { let t = ''; n.childNodes.forEach(x => { if (x.nodeType === 3) t += x.textContent; else if (x.nodeType === 1) t += x.nodeName === 'BR' ? '\n' : x.nodeName === 'IMG' ? ' [image] ' : /^(P|DIV|LI|H[1-6]|TR)$/.test(x.nodeName) ? plat(x) + '\n' : plat(x); }); return t; };
  const ligne = t => t.replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').trim();
  const out = [];
  const bloc = n => {
    if (n.nodeType === 3) { const t = ligne(n.textContent); if (t) out.push(t); return; }
    if (n.nodeType !== 1) return;
    const k = n.nodeName;
    if (/^H[1-6]$/.test(k)) { const t = ligne(plat(n)); if (t) out.push('\n' + '#'.repeat(+k[1]) + ' ' + t.replace(/\n/g, ' ')); }
    else if (k === 'PRE') out.push(n.textContent.replace(/\r\n?/g, '\n').trimEnd());
    else if (k === 'TABLE') {
      const r = [...n.querySelectorAll('tr')].filter(tr => tr.closest('table') === n).map(tr => [...tr.children].map(c => ligne(plat(c)).replace(/\n+/g, ' / ').replace(/\|/g, '/')));
      r.filter(x => x.some(Boolean)).forEach(x => out.push('| ' + x.join(' | ') + ' |')); out.push('');
    }
    else if (k === 'UL' || k === 'OL') [...n.children].forEach((li, i) => { const t = ligne(plat(li)); if (t) out.push((k === 'OL' ? `${(+n.getAttribute('start') || 1) + i}. ` : '- ') + t.replace(/\n/g, '\n  ')); });
    else if (k === 'DL') { const t = [...n.children].map(x => (x.nodeName === 'DT' ? '\n' + ligne(plat(x)) + ' : ' : ligne(plat(x)))).join('').trim(); if (t) out.push(t); }
    else if (k === 'HR') out.push('---');
    else if (k === 'IMG') out.push('[image]');
    else if (/^(DIV|SECTION|ARTICLE|MAIN|BODY|HEADER|FOOTER|BLOCKQUOTE|FIGURE|ASIDE|NAV|FORM|FIELDSET)$/.test(k) && [...n.children].some(x => /^(DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|BLOCKQUOTE|FIGURE|ASIDE|NAV|FORM|FIELDSET|P|H[1-6]|UL|OL|DL|TABLE|PRE|HR)$/.test(x.nodeName))) {
      if (n.classList.contains('lx-diapo')) { const d = n.querySelector('.lx-dn'); out.push(`\n## Diapositive ${d ? d.textContent.trim() : ''}`); [...n.childNodes].filter(x => x !== d).forEach(bloc); }
      else n.childNodes.forEach(bloc);
    } else { const t = ligne(plat(n)); if (t) out.push(t); }
  };
  doc.body.childNodes.forEach(bloc);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- Lecture ----------
async function lire(octets, nom = 'document') {
  const o = octets instanceof Uint8Array ? octets : new Uint8Array(octets), ext = extension(nom);
  if (!o.length) throw erreur(`${nom} : fichier vide.`);
  if (SONS.test(ext)) throw erreur(`${nom} : l'assistant ne lit pas les sons ni les vidéos.`);
  if (PROGRAMMES.test(ext) || (o[0] === 0x4d && o[1] === 0x5a)) throw erreur(`${nom} : un programme ne se lit pas.`);
  let r;
  try { r = await L().contenu(o, nom); }
  catch (e) { if (e && e.attendue) throw erreur(`${nom} : ${e.message.charAt(0).toLowerCase()}${e.message.slice(1)}`); console.error(e); throw erreur(`${nom} : fichier endommagé ou d'un format inattendu.`); }
  if (r.genre === 'classeur') {
    const feuilles = feuillesDe(r.classeur).filter(f => f.lignes.length);
    if (!feuilles.length) throw erreur(`${nom} : classeur vide.`);
    return { nom, genre: 'tableur', feuilles };
  }
  if (r.genre === 'courriel') {
    const pj = (r.pieces || []).map(p => p.nom);
    return { nom, genre: 'texte', texte: texteDe(r.html) + (pj.length ? `\n\nPièces jointes de ce message : ${pj.join(', ')}` : '') };
  }
  if (r.genre === 'archive') return { nom, genre: 'texte', texte: `Archive de ${r.pieces.length} fichier${r.pieces.length > 1 ? 's' : ''} :\n${r.pieces.slice(0, 500).map(p => `- ${p.nom} (${Dc().taille(p.taille)})`).join('\n')}` };
  if (r.genre === 'texte') { const t = texteDe(r.html); if (!t) throw erreur(`${nom} : aucun texte trouvé dans ce document.`); return { nom, genre: 'texte', texte: t }; }
  throw erreur(`${nom} : format non reconnu${ext ? ` (.${ext})` : ''}. Enregistre-le en PDF pour le joindre.`);
}

// ---------- Texte montré au modèle ----------
const enLigne = v => (v === true ? 'VRAI' : v === false ? 'FAUX' : String(v ?? '').replace(/\s+/g, ' ').slice(0, CELLULE));
const rangee = (l, i) => `${i + 1}\t${l.map(enLigne).join('\t')}`;
const largeur = f => f.lignes.reduce((m, l) => Math.max(m, l.length), 0);
const titreFeuille = f => `Feuille « ${f.nom} » : ${f.lignes.length} ligne${f.lignes.length > 1 ? 's' : ''}, ${largeur(f)} colonne${largeur(f) > 1 ? 's' : ''}`;
// Lignes à partir de « debut » (numéro de ligne du tableur) tant que le texte tient dans « place ».
function tranche(f, debut, place) {
  const out = []; let n = 0, i = debut - 1;
  for (; i < f.lignes.length; i++) { if (!f.lignes[i].length) continue; const t = rangee(f.lignes[i], i); if (out.length && n + t.length > place) break; out.push(t); n += t.length + 1; }
  return { texte: out.join('\n'), suite: i < f.lignes.length ? i + 1 : null };
}
function pourIA(x) {
  if (x.genre !== 'tableur') {
    if (x.texte.length <= TEXTE_IA) return x.texte;
    return `${x.texte.slice(0, TEXTE_IA)}\n\n[Document coupé ici : ${x.texte.length} caractères au total. La suite se lit avec l'outil lire_document, debut = ${TEXTE_IA}.]`;
  }
  const n = x.feuilles.length, tete = `Classeur de ${n} feuille${n > 1 ? 's' : ''}. Chaque ligne commence par son numéro dans le tableur ; les colonnes sont séparées par une tabulation, les dates sont au format AAAA-MM-JJ.`;
  // Les petites feuilles d'abord en entier, le reste de la place pour les grandes.
  const tailles = x.feuilles.map(f => f.lignes.reduce((t, l, i) => t + (l.length && t < 2 * TABLEAU_IA ? rangee(l, i).length + 1 : 0), 0));
  const parts = new Map(); let place = TABLEAU_IA, reste = n;
  [...tailles.keys()].sort((a, b) => tailles[a] - tailles[b]).forEach(i => { const p = Math.max(400, Math.min(tailles[i], Math.floor(place / reste))); parts.set(i, p); place = Math.max(0, place - p); reste--; });
  return [tete, ...x.feuilles.slice(0, 60).map((f, i) => { const t = tranche(f, 1, parts.get(i));
    return `\n## ${titreFeuille(f)}\n${t.texte}${t.suite ? `\n[Aperçu coupé avant la ligne ${t.suite} sur ${f.lignes.length}. Pour compter, filtrer, trier ou totaliser toute la feuille : outil analyser_tableau. Pour lire la suite : lire_document.]` : ''}`; }),
    ...(n > 60 ? [`\n[${n - 60} autres feuilles : ${x.feuilles.slice(60, 160).map(f => f.nom).join(', ')}]`] : [])].join('\n');
}

const normal = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
function feuilleDe(x, nom) {
  if (x.genre !== 'tableur') throw erreur(`« ${x.nom} » n'est pas un tableur : utiliser lire_document.`);
  if (nom === undefined || nom === null || nom === '') {
    if (x.feuilles.length === 1) return x.feuilles[0];
    return x.feuilles.reduce((a, f) => (f.lignes.length > a.lignes.length ? f : a));
  }
  const n = normal(nom), f = x.feuilles.find(y => y.nom === nom) || x.feuilles.find(y => normal(y.nom) === n) || x.feuilles[/^\d+$/.test(String(nom)) ? +nom - 1 : -1] || x.feuilles.find(y => n && normal(y.nom).includes(n));
  if (!f) throw erreur(`Feuille « ${nom} » introuvable. Feuilles : ${x.feuilles.map(y => y.nom).join(', ')}.`);
  return f;
}
function page(x, { feuille, debut } = {}) {
  const d = Math.max(0, Math.round(Number(debut) || 0));
  if (x.genre !== 'tableur') {
    if (d >= x.texte.length && d) throw erreur(`Ce document s'arrête au caractère ${x.texte.length}.`);
    const t = x.texte.slice(d, d + PAGE), fin = d + t.length;
    return { document: x.nom, caracteres: x.texte.length, texte: t, suite: fin < x.texte.length ? `debut = ${fin}` : null };
  }
  if (!feuille && !d && x.feuilles.length > 1) return { document: x.nom, texte: pourIA(x) };
  const f = feuilleDe(x, feuille), t = tranche(f, Math.max(1, d), PAGE);
  return { document: x.nom, feuille: titreFeuille(f), texte: t.texte, suite: t.suite ? `debut = ${t.suite}` : null };
}

// ---------- Interroger un tableau ----------
const lettre = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
// Ligne de titres probable : la première ligne remplie d'au moins deux textes différents, presque aussi large que le tableau.
function ligneTitres(f) {
  const l = f.lignes.slice(0, 40), rempli = r => r.filter(v => !vide(v)).length, max = Math.max(0, ...l.map(rempli));
  const i = l.findIndex((r, k) => { const n = rempli(r), t = r.filter(v => typeof v === 'string' && v.trim() && nombre(v) === null && !jour(v)); return n >= Math.max(1, max * 0.6) && t.length >= n * 0.7 && new Set(t.map(normal)).size >= Math.min(2, n) && l.slice(k + 1).some(s => rempli(s)); });
  return i < 0 ? 0 : i + 1;
}
const comparer = (a, b) => {
  if (vide(a) || vide(b)) return vide(a) && vide(b) ? 0 : vide(a) ? 1 : -1; // vides à la fin
  const ja = jour(a), jb = jour(b); if (ja && jb) return ja < jb ? -1 : ja > jb ? 1 : String(a).localeCompare(String(b));
  const na = nombre(a), nb = nombre(b); if (na !== null && nb !== null) return na - nb;
  return String(a).localeCompare(String(b), 'fr', { numeric: true, sensitivity: 'base' });
};
const egal = (a, b) => { const na = nombre(a), nb = nombre(b); if (na !== null && nb !== null) return Math.abs(na - nb) < 1e-9; const ja = jour(a), jb = jour(b); if (ja && jb) return ja === jb; return normal(a) === normal(b); };
const TESTS = {
  egal: (v, f) => egal(v, f.valeur), different: (v, f) => !egal(v, f.valeur), parmi: (v, f) => (f.valeurs || []).some(x => egal(v, x)), hors: (v, f) => !(f.valeurs || []).some(x => egal(v, x)),
  contient: (v, f) => normal(v).includes(normal(f.valeur)), ne_contient_pas: (v, f) => !normal(v).includes(normal(f.valeur)), commence_par: (v, f) => normal(v).startsWith(normal(f.valeur)),
  superieur: (v, f) => !vide(v) && comparer(v, f.valeur) > 0, superieur_ou_egal: (v, f) => !vide(v) && comparer(v, f.valeur) >= 0, inferieur: (v, f) => !vide(v) && comparer(v, f.valeur) < 0, inferieur_ou_egal: (v, f) => !vide(v) && comparer(v, f.valeur) <= 0,
  vide: v => vide(v), non_vide: v => !vide(v)
};
const CALCULS = {
  nombre: l => l.length, remplis: l => l.filter(v => !vide(v)).length, distincts: l => new Set(l.filter(v => !vide(v)).map(v => normal(v))).size,
  somme: l => arrondi(l.map(nombre).filter(v => v !== null).reduce((a, b) => a + b, 0)),
  moyenne: l => { const n = l.map(nombre).filter(v => v !== null); return n.length ? arrondi(n.reduce((a, b) => a + b, 0) / n.length) : null; },
  min: l => l.filter(v => !vide(v)).reduce((a, v) => (a === null || comparer(v, a) < 0 ? v : a), null), max: l => l.filter(v => !vide(v)).reduce((a, v) => (a === null || comparer(v, a) > 0 ? v : a), null)
};
// demande : { feuille, ligne_titres, colonnes, filtres: [{ colonne, test, valeur, valeurs }], grouper_par, calculs: [{ calcul, colonne, nom }],
//   trier_par: [{ colonne, ordre }], limite, debut, rapprocher: { nom, ville, code_postal, siret, garder } }
// apparier({ nom, ville, code_postal, siret }) -> { compte_id, compte, statut, sur } | null (comptes du portefeuille)
function interroger(x, q = {}, { apparier, limiteMax = 300 } = {}) {
  const f = feuilleDe(x, q.feuille), nl = q.ligne_titres === undefined || q.ligne_titres === null ? ligneTitres(f) : Math.round(q.ligne_titres);
  const larg = largeur(f), tetes = nl ? f.lignes[nl - 1] || [] : [], noms = [], vus = new Set();
  for (let j = 0; j < larg; j++) { let n = enLigne(tetes[j]).trim() || `Colonne ${lettre(j)}`; if (vus.has(normal(n))) n = `${n} (${lettre(j)})`; vus.add(normal(n)); noms.push(n); }
  const col = (c, l = noms) => {
    const n = normal(c), i = l.findIndex(y => y === c); if (i >= 0) return i;
    const k = l.findIndex(y => normal(y) === n); if (k >= 0) return k;
    const m = /^(?:colonne\s+)?([a-z]{1,3})$/i.exec(String(c).trim()); if (m && l === noms) { const j = [...m[1].toUpperCase()].reduce((t, ch) => t * 26 + ch.charCodeAt(0) - 64, 0) - 1; if (j < larg) return j; }
    const p = l.map((y, j) => [y, j]).filter(([y]) => n && normal(y).includes(n)); if (p.length === 1) return p[0][1];
    throw erreur(`Colonne « ${c} » ${p.length ? 'ambiguë' : 'introuvable'}. Colonnes : ${l.join(', ')}.`);
  };
  let lignes = []; for (let i = nl; i < f.lignes.length; i++) if (f.lignes[i].some(v => !vide(v))) lignes.push({ n: i + 1, v: f.lignes[i] });
  const total = lignes.length;
  // Rapprochement avec le portefeuille : trois colonnes ajoutées, utilisables comme les autres.
  let bilan = null;
  if (q.rapprocher) {
    if (!apparier) throw erreur("Rapprochement indisponible ici.");
    const r = q.rapprocher, c = {}; ['nom', 'ville', 'code_postal', 'siret'].forEach(k => { if (r[k]) c[k] = col(r[k]); });
    if (c.nom === undefined && c.siret === undefined) throw erreur('Pour rapprocher : indiquer la colonne du nom ou du SIRET.');
    noms.push("Compte Co'Pro", "Statut Co'Pro", 'compte_id'); bilan = { trouves: 0, a_verifier: 0, absents: 0 };
    lignes.forEach(l => { const cle = {}; Object.keys(c).forEach(k => { cle[k] = enLigne(l.v[c[k]]); }); const m = apparier(cle); l.m = m;
      l.v = [...Array.from({ length: larg }, (_, j) => l.v[j] ?? ''), m ? m.compte + (m.sur ? '' : ' (à vérifier)') : '', m ? m.statut || '' : '', m ? m.compte_id : '']; bilan[m ? (m.sur ? 'trouves' : 'a_verifier') : 'absents']++; });
    if (r.garder === 'trouves') lignes = lignes.filter(l => l.m); else if (r.garder === 'absents') lignes = lignes.filter(l => !l.m);
  }
  (q.filtres || []).forEach(t => { const j = col(t.colonne), g = TESTS[t.test]; if (!g) throw erreur(`Test « ${t.test} » inconnu.`); lignes = lignes.filter(l => g(l.v[j] ?? '', t)); });
  const retenues = lignes.length, calculs = (q.calculs || []).map(c => { if (!CALCULS[c.calcul]) throw erreur(`Calcul « ${c.calcul} » inconnu.`); const j = c.colonne ? col(c.colonne) : null; if (j === null && c.calcul !== 'nombre') throw erreur(`Calcul « ${c.calcul} » : indiquer la colonne.`);
    return { nom: c.nom || (j === null ? 'nombre' : `${c.calcul} ${noms[j]}`), de: l => CALCULS[c.calcul](j === null ? l : l.map(y => y.v[j] ?? '')) }; });
  let titres, sortie;
  if ((q.grouper_par || []).length) {
    const js = q.grouper_par.map(c => col(c)), g = new Map();
    lignes.forEach(l => { const k = js.map(j => normal(l.v[j])).join('|'); if (!g.has(k)) g.set(k, []); g.get(k).push(l); });
    const cs = calculs.length ? calculs : [{ nom: 'nombre', de: l => l.length }];
    titres = [...js.map(j => noms[j]), ...cs.map(c => c.nom)];
    sortie = [...g.values()].map(l => [...js.map(j => l[0].v[j] ?? ''), ...cs.map(c => c.de(l))]);
    const tri = q.trier_par || []; if (tri.length) { const ks = tri.map(t => [col(t.colonne, titres), t.ordre === 'decroissant' ? -1 : 1]); sortie.sort((a, b) => ks.reduce((r, [j, s]) => r || (vide(a[j]) || vide(b[j]) ? comparer(a[j], b[j]) : s * comparer(a[j], b[j])), 0)); }
  } else {
    if ((q.trier_par || []).length) { const ks = q.trier_par.map(t => [col(t.colonne), t.ordre === 'decroissant' ? -1 : 1]); lignes.sort((a, b) => ks.reduce((r, [j, s]) => r || (vide(a.v[j]) || vide(b.v[j]) ? comparer(a.v[j], b.v[j]) : s * comparer(a.v[j], b.v[j])), 0) || a.n - b.n); }
    const js = (q.colonnes || []).length ? [...q.colonnes.map(c => col(c)), ...(q.rapprocher ? [larg, larg + 1, larg + 2] : [])].filter((j, i, t) => t.indexOf(j) === i) : noms.map((_, j) => j);
    titres = ['ligne', ...js.map(j => noms[j])];
    sortie = lignes.map(l => [l.n, ...js.map(j => l.v[j] ?? '')]);
  }
  const debut = Math.max(0, Math.round(Number(q.debut) || 0)), lim = Math.min(limiteMax, Math.max(0, q.limite === undefined || q.limite === null ? 50 : Math.round(q.limite)));
  const rendues = []; let place = limiteMax > 1000 ? Infinity : 60000;
  for (const l of sortie.slice(debut, debut + lim)) { const c = l.map(v => (typeof v === 'string' ? v.slice(0, limiteMax > 1000 ? 5000 : CELLULE) : v)); place -= JSON.stringify(c).length; if (place < 0 && rendues.length) break; rendues.push(c); }
  const suite = debut + rendues.length < sortie.length && lim > 0;
  return { document: x.nom, feuille: f.nom, ligne_titres: nl, lignes_du_tableau: total, lignes_retenues: retenues, ...((q.grouper_par || []).length ? { groupes: sortie.length } : {}), ...(bilan ? { rapprochement: bilan } : {}),
    ...(calculs.length && !(q.grouper_par || []).length ? { calculs: Object.fromEntries(calculs.map(c => [c.nom, c.de(lignes)])) } : {}), colonnes: titres, lignes: rendues, ...(suite ? { suite: `debut = ${debut + rendues.length}` } : {}) };
}

// ---------- Archives et courriels : un fichier par document ----------
const fichier = (octets, nom) => new File([octets], nom.split('/').pop() || 'document', { type: Dc().MIME[extension(nom)] || '' });
async function developper(f, prof = 0) {
  const ext = extension(f.name);
  if (f.size > 60 * 1024 * 1024 || !/^(zip|eml|msg)$/.test(ext)) return [f];
  const r = await L().contenu(new Uint8Array(await f.arrayBuffer()), f.name), out = ext === 'zip' ? [] : [f];
  for (const p of r.pieces || []) {
    if (out.length >= 60) break;
    const e = extension(p.nom); if (!p.taille || PROGRAMMES.test(e) || SONS.test(e)) continue;
    // Logos de signature d'un courriel : sans intérêt.
    if (ext !== 'zip' && /^(png|jpe?g|gif|bmp)$/.test(e) && (p.taille < 25000 || /^(image\d{3}|logo|signature|outlook-)/i.test(p.nom))) continue;
    const x = fichier(await p.lire(), p.nom);
    out.push(...(prof < 2 ? await developper(x, prof + 1) : [x]));
  }
  if (!out.length) throw erreur(`${f.name} : aucun document lisible dans cette archive.`);
  return out;
}

window.Extrait = { lire, pourIA, page, interroger, developper, feuilleDe, nombre, jour, normal, _tests: { texteDe, ligneTitres, estDate } };
}
