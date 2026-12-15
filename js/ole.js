// Anciens documents Office (Excel, Word et PowerPoint 97 à 2003) et messages Outlook (.msg), sans dépendance.
// Ces fichiers sont des « fichiers composés » : un petit système de fichiers (secteurs, dossiers, flux) dans un fichier.
// Ole.genre(octets) -> 'xls' | 'doc' | 'ppt' | 'msg' | 'chiffre' (document protégé par un mot de passe) | null
// Ole.xls(octets) -> classeur { feuilles, styles, base1904 } (même forme que Lecteur : voir lecteur.js)
// Ole.doc(octets) -> HTML sûr ; Ole.ppt(octets) -> [[textes d'une diapositive]]
// Ole.msg(octets) -> { sujet, de, a, cc, date, corps, html, pieces: [{ nom, octets }] }
{
const erreur = m => Object.assign(new Error(m), { attendue: true });
const PROTEGE = 'Document protégé par un mot de passe : enregistre-le pour l\'ouvrir avec ton logiciel.';
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const utf16 = new TextDecoder('utf-16le'), ansi = new TextDecoder('windows-1252');
const latin = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- Fichier composé ----------
const LIBRE = 0xfffffffa; // au-delà : fin de chaîne, secteur libre ou réservé
function ouvrir(b) {
  if (b.length < 1536 || u32(b, 0) !== 0xe011cfd0) throw erreur('Document illisible.');
  const ts = 1 << u16(b, 30), tm = 1 << u16(b, 32), place = s => (s + 1) * ts, maxi = Math.ceil(b.length / ts) + 1;
  const listes = [];
  for (let i = 0; i < 109; i++) { const s = u32(b, 76 + 4 * i); if (s < LIBRE) listes.push(s); }
  for (let d = u32(b, 68), tour = 0; d < LIBRE && tour < maxi && place(d) + ts <= b.length; tour++) {
    for (let k = 0; k < ts / 4 - 1; k++) { const s = u32(b, place(d) + 4 * k); if (s < LIBRE) listes.push(s); }
    d = u32(b, place(d) + ts - 4);
  }
  const fat = new Uint32Array(listes.length * ts / 4).fill(0xffffffff);
  listes.forEach((s, i) => { for (let k = 0, o = place(s); k < ts / 4 && o + 4 <= b.length; k++, o += 4) fat[i * ts / 4 + k] = u32(b, o); });
  const chaine = (debut, table) => { const l = []; for (let s = debut; s < table.length && l.length <= table.length; s = table[s]) l.push(s); return l; };
  const lireGrand = (debut, taille) => {
    const l = chaine(debut, fat), r = new Uint8Array(l.length * ts);
    l.forEach((s, i) => { if (place(s) < b.length) r.set(b.subarray(place(s), place(s) + ts), i * ts); });
    return taille === undefined ? r : r.subarray(0, taille);
  };
  const rep = lireGrand(u32(b, 48)), brut = [];
  for (let o = 0; o + 128 <= rep.length; o += 128) {
    const n = u16(rep, o + 64);
    brut.push({ nom: n > 2 && n <= 64 ? utf16.decode(rep.subarray(o, o + n - 2)) : '', genre: rep[o + 66], g: u32(rep, o + 68), d: u32(rep, o + 72), fils: u32(rep, o + 76), debut: u32(rep, o + 116), taille: u32(rep, o + 120) });
  }
  if (!brut.length) throw erreur('Document endommagé.');
  let mini = null, fatMini = null;
  const lire = e => {
    if (!e) return new Uint8Array(0);
    if (e.taille >= u32(b, 56)) return lireGrand(e.debut, e.taille);
    if (!mini) { mini = lireGrand(brut[0].debut, brut[0].taille); const t = u32(b, 60) < LIBRE ? lireGrand(u32(b, 60)) : new Uint8Array(0); fatMini = new Uint32Array(t.length / 4); for (let k = 0; k < fatMini.length; k++) fatMini[k] = u32(t, 4 * k); }
    const l = chaine(e.debut, fatMini), r = new Uint8Array(l.length * tm);
    l.forEach((s, i) => { if (s * tm < mini.length) r.set(mini.subarray(s * tm, s * tm + tm), i * tm); });
    return r.subarray(0, e.taille);
  };
  const dossier = e => {
    const r = new Map(), vus = new Set(), pile = [e.fils];
    while (pile.length) { const i = pile.pop(), x = brut[i]; if (!x || vus.has(i)) continue; vus.add(i); if (x.genre === 1 || x.genre === 2) r.set(x.nom, x); pile.push(x.g, x.d); }
    return r;
  };
  return { racine: dossier(brut[0]), dossier, lire };
}
function genre(b) {
  let r; try { r = ouvrir(b).racine; } catch (e) { return null; }
  return r.has('EncryptedPackage') ? 'chiffre' : r.has('Workbook') || r.has('Book') ? 'xls' : r.has('WordDocument') ? 'doc' : r.has('PowerPoint Document') ? 'ppt' : r.has('__properties_version1.0') ? 'msg' : null;
}

// ---------- Excel 97 à 2003 (BIFF8), avec le minimum pour Excel 95 (BIFF5) ----------
const PALETTE = ('000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF '
  + '800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333').split(' ').map(x => '#' + x);
// Couleur indexée d'Excel : 0 à 7 puis 8 à 63 (la palette), au-delà : couleur automatique.
const indexee = (n, palette = PALETTE) => (n < 8 ? PALETTE[n] : n < 64 ? palette[n - 8] : null);
const ALIGNE = [null, 'left', 'center', 'right', null, 'justify', 'center'];
const rk = v => { let x; if (v & 2) x = (v | 0) >> 2; else { const d = new DataView(new ArrayBuffer(8)); d.setUint32(4, v & 0xfffffffc, true); x = d.getFloat64(0, true); } return v & 1 ? x / 100 : x; };
// Textes partagés : un texte peut se poursuivre dans l'enregistrement suivant, qui redonne alors son codage.
function partagesXls(s, segments, nombre) {
  let k = 0, o = segments[0][0]; const r = [];
  const suivant = () => { k++; if (k < segments.length) o = segments[k][0]; return k < segments.length; };
  const octet = () => { while (o >= segments[k][1]) if (!suivant()) throw erreur('Classeur endommagé.'); return s[o++]; };
  const mot = () => { const a = octet(); return a | (octet() << 8); };
  const sauter = n => { while (n > 0) { if (o >= segments[k][1]) { if (!suivant()) return; continue; } const d = Math.min(n, segments[k][1] - o); o += d; n -= d; } };
  try {
    for (let i = 0; i < nombre; i++) {
      let n = mot(), large; const f = octet(), enrichi = f & 8 ? mot() : 0, plus = f & 4 ? mot() + mot() * 65536 : 0; let t = ''; large = f & 1;
      while (n > 0) {
        if (o >= segments[k][1]) { if (!suivant()) break; large = s[o++] & 1; }
        const d = Math.min(n, large ? (segments[k][1] - o) >> 1 : segments[k][1] - o);
        if (d <= 0) { o = segments[k][1]; continue; }
        t += large ? utf16.decode(s.subarray(o, o + 2 * d)) : latin(s.subarray(o, o + d));
        o += large ? 2 * d : d; n -= d;
      }
      sauter(enrichi * 4 + plus); r.push(t);
    }
  } catch (e) { if (!r.length) throw e; } // fin tronquée : ce qui est lu reste lisible
  return r;
}
function xls(b) {
  const f = ouvrir(b), s = f.lire(f.racine.get('Workbook') || f.racine.get('Book')), v = new DataView(s.buffer, s.byteOffset, s.length);
  const biff8 = u16(s, 4) >= 0x600, formats = new Map(), polices = [], xfs = [], palette = PALETTE.slice(), onglets = [];
  let texteAncien = ansi, partages = [], base1904 = false;
  const suite = function* (o) { while (o + 4 <= s.length) { const t = u16(s, o), n = u16(s, o + 2); if (o + 4 + n > s.length) return; yield [t, o + 4, n]; o += 4 + n; } };
  // Texte d'un enregistrement : longueur sur 1 ou 2 octets, puis (BIFF8) un octet de codage.
  const texte = (o, court, fin) => {
    const n = court ? s[o] : u16(s, o); o += court ? 1 : 2;
    if (!biff8) return texteAncien.decode(s.subarray(o, Math.min(fin, o + n)));
    const d = s[o++]; if (d & 8) o += 2; if (d & 4) o += 4;
    return d & 1 ? utf16.decode(s.subarray(o, Math.min(fin, o + 2 * n))) : latin(s.subarray(o, Math.min(fin, o + n)));
  };
  let sst = null;
  for (const [t, o, n] of suite(0)) {
    if (sst && t !== 0x3c) { partages = partagesXls(s, sst.segments, sst.nombre); sst = null; }
    if (t === 0x0a) break;
    if (t === 0x2f) throw erreur(PROTEGE);
    if (t === 0x22) base1904 = u16(s, o) === 1;
    else if (t === 0x42 && !biff8) { try { texteAncien = new TextDecoder('windows-' + u16(s, o)); } catch (e) { /* codage inconnu : Windows-1252 */ } }
    else if (t === 0x85) onglets.push({ debut: u32(s, o), cache: (s[o + 4] & 3) !== 0, cellules: s[o + 5] === 0, nom: texte(o + 6, true, o + n) });
    else if (t === 0x41e) formats.set(u16(s, o), texte(o + 2, !biff8, o + n));
    else if (t === 0x31) polices.push({ italique: !!(u16(s, o + 2) & 2), encre: u16(s, o + 4), gras: u16(s, o + 6) >= 600 });
    else if (t === 0x92) for (let k = 0; k < u16(s, o) && k < 56; k++) palette[k] = '#' + [0, 1, 2].map(j => s[o + 2 + 4 * k + j].toString(16).padStart(2, '0')).join('');
    else if (t === 0xe0) xfs.push({ police: u16(s, o), format: u16(s, o + 2), aligne: s[o + 6], motif: biff8 ? u32(s, o + 14) >>> 26 : 0, fond: biff8 ? u16(s, o + 18) & 0x7f : 64 });
    else if (t === 0xfc) sst = { segments: [[o + 8, o + n]], nombre: u32(s, o + 4) };
    else if (t === 0x3c && sst) sst.segments.push([o, o + n]);
  }
  const styles = xfs.map(x => { const p = polices[x.police > 4 ? x.police - 1 : x.police] || {};
    return { format: formats.has(x.format) ? formats.get(x.format) : x.format, gras: p.gras, italique: p.italique, encre: p.encre === undefined ? null : indexee(p.encre, palette), fond: x.motif ? indexee(x.fond, palette) : null, aligne: ALIGNE[x.aligne & 7], retour: !!(x.aligne & 8) }; });
  const feuilles = [];
  for (const g of onglets) {
    if (g.cache || !g.cellules) continue;
    const fe = { nom: g.nom, lignes: [], fusions: [], largeurs: new Map(), colonnesCachees: new Set(), lignesCachees: new Set() };
    let niveau = 0, formule = null;
    const poser = (l, c, x, val) => { (fe.lignes[l] = fe.lignes[l] || [])[c] = { v: val, s: x }; };
    for (const [t, o, n] of suite(g.debut)) {
      if (t === 0x809) { niveau++; continue; }
      if (t === 0x0a) { if (--niveau <= 0) break; continue; }
      if (niveau !== 1) continue; // graphique incorporé
      const l = u16(s, o), c = u16(s, o + 2), x = u16(s, o + 4);
      if (t === 0xfd) poser(l, c, x, partages[u32(s, o + 6)] ?? '');
      else if (t === 0x204 || t === 0xd6) poser(l, c, x, texte(o + 6, false, o + n));
      else if (t === 0x203) poser(l, c, x, v.getFloat64(o + 6, true));
      else if (t === 0x27e) poser(l, c, x, rk(u32(s, o + 6)));
      else if (t === 0xbd) for (let k = 0; 4 + 6 * k + 6 <= n - 2; k++) poser(l, c + k, u16(s, o + 4 + 6 * k), rk(u32(s, o + 6 + 6 * k)));
      else if (t === 0x06) {
        formule = null;
        if (u16(s, o + 12) !== 0xffff) poser(l, c, x, v.getFloat64(o + 6, true));
        else if (s[o + 6] === 0) formule = [l, c, x];
        else poser(l, c, x, s[o + 6] === 1 ? s[o + 8] === 1 : s[o + 6] === 2 ? '#ERREUR' : '');
      } else if (t === 0x207) { if (formule) poser(...formule, texte(o, false, o + n)); formule = null; }
      else if (t === 0x205) poser(l, c, x, s[o + 7] ? '#ERREUR' : s[o + 6] === 1);
      else if (t === 0x201) poser(l, c, x, '');
      else if (t === 0xbe) for (let k = 0; 4 + 2 * k + 2 <= n - 2; k++) poser(l, c + k, u16(s, o + 4 + 2 * k), '');
      else if (t === 0xe5) for (let k = 0; k < l && 2 + 8 * k + 8 <= n; k++) { const p = o + 2 + 8 * k; fe.fusions.push([u16(s, p), u16(s, p + 4), u16(s, p + 2), u16(s, p + 6)]); }
      else if (t === 0x7d) for (let k = l; k <= Math.min(c, 255); k++) { fe.largeurs.set(k, Math.round(x / 256 * 7 + 5)); if (u16(s, o + 8) & 1) fe.colonnesCachees.add(k); }
      else if (t === 0x208 && u16(s, o + 12) & 0x20) fe.lignesCachees.add(l);
    }
    feuilles.push(fe);
  }
  return { feuilles, styles, base1904 };
}

// ---------- Word 97 à 2003 ----------
// Propriétés des paragraphes (tableau, fin de ligne de tableau, titre, liste) : pages de 512 octets du flux principal.
function paragraphesDoc(w, t) {
  const p = u32(w, 0x102), n = (u32(w, 0x106) - 4) / 8, r = [];
  for (let k = 0; k < n && p + 4 * (n + 1) + 4 * k + 4 <= t.length; k++) {
    const page = (u32(t, p + 4 * (n + 1) + 4 * k) & 0x3fffff) * 512, nb = w[page + 511];
    if (page + 512 > w.length) continue;
    for (let i = 0; i < nb; i++) {
      const pos = w[page + 4 * (nb + 1) + 13 * i] * 2, x = { d: u32(w, page + 4 * i), f: u32(w, page + 4 * i + 4), style: 0 };
      if (pos) {
        const q = page + pos, double = w[q] === 0, deb = double ? q + 2 : q + 1, fin = Math.min(deb + (double ? w[q + 1] * 2 : w[q] * 2 - 1), w.length);
        x.style = u16(w, deb);
        for (let o = deb + 2; o + 2 < fin;) {
          const c = u16(w, o), g = c >> 13; o += 2;
          if (c === 0x2416) x.tableau = w[o] === 1; else if (c === 0x2417) x.finLigne = w[o] === 1; else if (c === 0x460b) x.liste = u16(w, o) > 0; else if (c === 0x2640 && w[o] < 9) x.niveau = w[o] + 1;
          o += c === 0xd608 ? u16(w, o) + 1 : g < 2 ? 1 : g === 2 || g === 4 || g === 5 ? 2 : g === 3 ? 4 : g === 7 ? 3 : w[o] + 1;
        }
      }
      r.push(x);
    }
  }
  return r.sort((a, b) => a.d - b.d);
}
function doc(b) {
  const f = ouvrir(b), w = f.lire(f.racine.get('WordDocument')), drapeaux = u16(w, 10);
  if (u16(w, 0) !== 0xa5ec || u16(w, 2) < 0xc1) throw erreur('Document Word trop ancien (avant Word 97) : enregistre-le pour l\'ouvrir avec Word.');
  if (drapeaux & 0x100) throw erreur(PROTEGE);
  const t = f.lire(f.racine.get(drapeaux & 0x200 ? '1Table' : '0Table')), fin = u32(w, 0x1a2) + u32(w, 0x1a6);
  let o = u32(w, 0x1a2); while (t[o] === 1 && o < fin) o += 3 + u16(t, o + 1);
  if (t[o] !== 2) throw erreur('Document Word endommagé.');
  const n = (u32(t, o + 1) - 4) / 12, p = o + 5, props = paragraphesDoc(w, t);
  const propriete = fc => { let a = 0, z = props.length - 1; while (a <= z) { const m = (a + z) >> 1, x = props[m]; if (fc < x.d) z = m - 1; else if (fc >= x.f) a = m + 1; else return x; } return {}; };
  // Morceaux de texte, dans l'ordre du document ; on s'arrête au corps (les notes et en-têtes viennent après).
  let reste = u32(w, 0x4c), html = '', para = '', cellule = '', ligne = [], lignes = [], liste = false; const champs = [];
  const fermerListe = () => { if (liste) html += '</ul>'; liste = false; };
  const fermerTableau = () => { if (ligne.length) { lignes.push(ligne); ligne = []; } if (lignes.length) html += `<table>${lignes.map(l => `<tr>${l.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`; lignes = []; cellule = ''; };
  const marque = (c, fc) => {
    const x = propriete(fc), contenu = para.trim(); para = '';
    if (c === 7 || x.tableau) {
      fermerListe();
      if (c === 7 && x.finLigne) { if (ligne.length) lignes.push(ligne); ligne = []; cellule = ''; return; }
      if (contenu) cellule += `<p>${contenu}</p>`;
      if (c === 7) { ligne.push(cellule); cellule = ''; }
      return;
    }
    if (lignes.length || ligne.length) fermerTableau();
    if (!contenu) return;
    const niveau = x.style >= 1 && x.style <= 9 ? x.style : x.niveau;
    if (x.liste && !niveau) { if (!liste) html += '<ul>'; liste = true; html += `<li>${contenu}</li>`; return; }
    fermerListe(); const h = Math.min(6, 2 + (niveau || 0));
    html += niveau ? `<h${h}>${contenu}</h${h}>` : `<p>${contenu}</p>`;
  };
  for (let i = 0; i < n && reste > 0; i++) {
    const nb = Math.min(u32(t, p + 4 * i + 4) - u32(t, p + 4 * i), reste), fc = u32(t, p + 4 * (n + 1) + 8 * i + 2), large = !(fc & 0x40000000), deb = large ? fc : (fc & 0x3fffffff) / 2;
    const tout = large ? utf16.decode(w.subarray(deb, deb + 2 * nb)) : ansi.decode(w.subarray(deb, deb + nb)); reste -= nb;
    for (let k = 0; k < tout.length; k++) {
      const c = tout.charCodeAt(k);
      if (c === 0x13) champs.push(true); else if (c === 0x14) { if (champs.length) champs[champs.length - 1] = false; } else if (c === 0x15) champs.pop();
      else if (c === 13 || c === 7 || c === 12) marque(c, deb + k * (large ? 2 : 1));
      else if (champs.includes(true)) continue; // code d'un champ (lien, sommaire…), pas son résultat
      else if (c === 11) para += '<br>'; else if (c === 9) para += ' '; else if (c === 0x1e) para += '-'; else if (c === 0xa0) para += ' ';
      else if (c >= 32) para += esc(tout[k]);
    }
  }
  if (para.trim()) marque(13, -1);
  fermerListe(); fermerTableau();
  return html;
}

// ---------- PowerPoint 97 à 2003 : textes des diapositives ----------
function ppt(b) {
  const f = ouvrir(b), s = f.lire(f.racine.get('PowerPoint Document')), plan = [], dessins = [];
  const texte = (t, d, z) => (t === 0xfa0 ? utf16.decode(s.subarray(d, z)) : latin(s.subarray(d, z))).replace(/\u000b/g, '\r').split('\r').map(x => x.trim()).filter(x => x && x !== '*');
  const parcourir = (o, fin, sortie, dansPlan) => {
    while (o + 8 <= fin) {
      const vi = u16(s, o), t = u16(s, o + 2), d = o + 8, z = Math.min(d + u32(s, o + 4), fin);
      if (t === 0xff0) { if (vi >> 4 === 0) parcourir(d, z, plan, true); }
      else if (t === 0x3ee) { const l = []; parcourir(d, z, l); dessins.push(l); }
      else if (t === 0x3f8 || t === 0x3f0) { /* masque des diapositives, notes */ }
      else if (dansPlan && t === 0x3f3) plan.push([]);
      else if (t === 0xfa0 || t === 0xfa8) { const l = texte(t, d, z); if (dansPlan) { if (plan.length) plan[plan.length - 1].push(...l); } else if (sortie) sortie.push(...l); }
      else if ((vi & 15) === 15) parcourir(d, z, sortie, dansPlan);
      o = z;
    }
  };
  parcourir(0, s.length, null, false);
  if (!plan.some(l => l.length)) return dessins;
  // Les zones de texte libres ne sont pas dans le plan : ajoutées quand chaque diapositive a son dessin.
  return dessins.length === plan.length ? plan.map((l, i) => [...l, ...dessins[i].filter(x => !l.includes(x))]) : plan;
}

// ---------- Message Outlook ----------
function msg(b) {
  const f = ouvrir(b);
  const lire = (d, id) => { const u = d.get(`__substg1.0_${id}001F`), a = d.get(`__substg1.0_${id}001E`); return u ? utf16.decode(f.lire(u)) : a ? ansi.decode(f.lire(a)) : ''; };
  const r = f.racine, props = f.lire(r.get('__properties_version1.0')); let date = null;
  for (let o = 32; o + 16 <= props.length; o += 16) if ([0x00390040, 0x0e060040].includes(u32(props, o)) && !date) date = new Date((u32(props, o + 8) + u32(props, o + 12) * 4294967296) / 1e4 - 11644473600000);
  const html = r.get('__substg1.0_10130102'), de = lire(r, '0C1A'), mail = lire(r, '5D01') || lire(r, '0C1F'), pieces = [];
  for (const [nom, e] of r) {
    if (!nom.startsWith('__attach_version1.0_')) continue;
    const d = f.dossier(e), corps = d.get('__substg1.0_37010102'); if (!corps) continue;
    pieces.push({ nom: lire(d, '3707') || lire(d, '3704') || 'Pièce jointe', octets: f.lire(corps).slice() });
  }
  return { sujet: lire(r, '0037'), de: mail.includes('@') && mail !== de ? `${de} <${mail}>` : de, a: lire(r, '0E04'), cc: lire(r, '0E03'), date: date && !isNaN(date) ? date : null,
    corps: lire(r, '1000'), html: html ? f.lire(html).slice() : lire(r, '1013') || null, pieces };
}

window.Ole = { genre, xls, doc, ppt, msg, indexee, ouvrir };
}
