// Onglets des fiches ouvertes (window.Copro.onglets), au-dessus de l'écran, comme dans un navigateur :
// - chaque fiche de compte ouverte (d'où que ce soit) prend un onglet, sans doublon ; les deux derniers écrans
//   de travail (phoning, portefeuille…) restent en tête pour y revenir d'un clic ;
// - 6 fiches au plus : au-delà, celle regardée il y a le plus longtemps se ferme toute seule, sauf si elle a
//   quelque chose à faire aujourd'hui (relance due, rendez-vous du jour, compte rendu à faire) ;
// - un point de couleur dit pourquoi une fiche compte aujourd'hui ; une fiche supprimée ou fusionnée disparaît ;
// - gardés sur ce poste pour cet utilisateur (localStorage), retrouvés à la prochaine ouverture.
{
const C = window.Copro, S = C.S, esc = C.esc, O = window.Outils;
const G = C.onglets = {};
const MAX = 6, SECTIONS = 2;
const cle = () => `copro:onglets:${S.as || ''}`;
const lire = () => { try { const v = JSON.parse(localStorage.getItem(cle()) || 'null'); if (v && Array.isArray(v.ids)) return { ids: v.ids.map(String), vus: v.vus || {}, sections: Array.isArray(v.sections) ? v.sections : [] }; } catch (e) { /* illisible : on repart de zéro */ }
  return { ids: [], vus: {}, sections: [] }; };
const ecrire = v => { try { localStorage.setItem(cle(), JSON.stringify(v)); } catch (e) { /* stockage plein ou refusé : les onglets restent pour cette session */ } };
let etat = null, pour = null;
const E = () => { if (!etat || pour !== S.as) { etat = lire(); pour = S.as; } return etat; };
const NOMS = () => Object.fromEntries((window.Copro.ROUTES || []).map(r => [r.id, r.l]));
const nomSection = id => NOMS()[id] || { accueil: 'Ma journée', portefeuille: 'Portefeuille', phoning: 'Phoning', tournee: 'Tournée', pipeline: 'Pipeline', tableau: 'Tableau de bord', contrats: 'Échéances', radar: 'Marchés publics', fiche: 'Fiche de prospection', simulateur: 'Simulateur', assistant: 'Assistant', import: 'Import', admin: 'Administration' }[id] || id;

// Ce qui rend une fiche importante aujourd'hui (et la protège de la fermeture automatique).
G.signal = id => {
  const r = (D.relances || []).filter(x => x.compte === id), retard = r.filter(x => (x.quand.j || 0) < 0).length, auj = r.filter(x => (x.quand.j || 0) === 0).length;
  if (retard) return { ton: 'red', x: `${retard} relance${retard > 1 ? 's' : ''} en retard` };
  const rdv = (D.rdv || []).find(x => String(x.compte) === id || String(x.compte_id) === id || (x.c && x.c.id === id));
  if (rdv) return { ton: 'ok', x: "Rendez-vous aujourd'hui" };
  if (C.suivi && C.suivi.rdvSansCR().some(x => x.compte === id)) return { ton: 'amb', x: 'Compte rendu à faire' };
  if (auj) return { ton: 'amb', x: `Relance aujourd'hui` };
  return null;
};
// Fiche ouverte : onglet créé ou remis au premier plan ; au-delà de MAX, la moins récemment vue (sans signal) se ferme.
G.ouvrir = id => {
  const e = E(); id = String(id);
  if (!e.ids.includes(id)) e.ids.push(id);
  e.vus[id] = Date.now();
  while (e.ids.length > MAX) {
    const libres = e.ids.filter(x => x !== id && !G.signal(x)), pool = libres.length ? libres : e.ids.filter(x => x !== id);
    const vieux = pool.sort((a, b) => (e.vus[a] || 0) - (e.vus[b] || 0))[0];
    e.ids = e.ids.filter(x => x !== vieux); delete e.vus[vieux];
  }
  ecrire(e);
};
G.fermer = id => {
  const e = E(), i = e.ids.indexOf(String(id)); if (i < 0) return null;
  e.ids.splice(i, 1); delete e.vus[id]; ecrire(e);
  return e.ids[i] || e.ids[i - 1] || null; // voisin à ouvrir si on fermait la fiche affichée
};
G.toutFermer = () => { const e = E(); e.ids = []; e.vus = {}; ecrire(e); };
G.liste = () => E().ids.slice();
const nettoyer = () => { const e = E(), avant = e.ids.length; e.ids = e.ids.filter(id => C.compte(id)); if (e.ids.length !== avant) ecrire(e); };
const noterSection = id => { const e = E(); if (e.sections[0] === id) return; e.sections = [id, ...e.sections.filter(x => x !== id)].slice(0, SECTIONS); ecrire(e); };

const icone = c => C.icon(c.type === 'Entreprise' ? 'entreprise' : 'mairie');
const rendre = route => {
  const view = C.$('#view'); if (!view || !S.logged) return;
  let z = C.$('#ongletsf');
  if (!z) { view.insertAdjacentHTML('beforebegin', '<div class="ongletsf" id="ongletsf"></div>'); z = C.$('#ongletsf'); }
  const e = E(), actif = route === 'compte' ? String(S.compte) : null;
  if (!e.ids.length) { z.hidden = true; z.innerHTML = ''; return; }
  z.hidden = false;
  const sec = (e.sections.length ? e.sections : ['portefeuille']).map(id => `<a class="og-s${route === id ? ' on' : ''}" href="#${esc(id)}" role="tab" aria-selected="${route === id}">${C.icon(id)}<span>${esc(nomSection(id))}</span></a>`).join('');
  const fiches = e.ids.map(id => { const c = C.compte(id); if (!c) return ''; const s = G.signal(id), on = id === actif;
    return `<span class="og-f${on ? ' on' : ''}" data-og="${esc(id)}"><button type="button" class="og-o" role="tab" aria-selected="${on}" data-og-ouvrir="${esc(id)}" title="${esc(c.nom)}${c.ville ? ', ' + esc(c.ville) : ''}${s ? ' : ' + esc(s.x) : ''}">${icone(c)}<span class="og-n">${esc(c.nom)}</span>${s ? `<i class="og-p ${s.ton}" aria-label="${esc(s.x)}"></i>` : ''}</button><button type="button" class="og-x" data-og-fermer="${esc(id)}" aria-label="Fermer l'onglet ${esc(c.nom)}">${C.icon('x')}</button></span>`; }).join('');
  z.innerHTML = `<div class="og-l" role="tablist" aria-label="Écrans récents et fiches ouvertes">${sec}<span class="og-sep" aria-hidden="true"></span>${fiches}</div>
    <div class="og-a"><button type="button" class="og-b" id="og_cherche" title="Ouvrir une fiche (Ctrl+K)" aria-label="Ouvrir une autre fiche">${C.icon('plus')}</button>${e.ids.length > 2 ? `<button type="button" class="og-b" id="og_tout" title="Fermer toutes les fiches" aria-label="Fermer toutes les fiches">${C.icon('x')}</button>` : ''}</div>`;
  const on = z.querySelector('.og-f.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
};
G.maj = () => {
  if (!S.logged) return;
  let route = location.hash.slice(1) || 'accueil';
  if (route === 'compte' && !C.compte(S.compte)) route = 'portefeuille';
  nettoyer();
  if (route === 'compte') G.ouvrir(S.compte); else if (route !== 'connexion') noterSection(route);
  rendre(route);
};
// Après chaque affichage d'écran.
const renderAvant = C.render;
C.render = (...a) => { const r = renderAvant(...a); try { G.maj(); } catch (err) { console.error(err); } return r; };

const ouvrirFiche = id => { S.compte = id; if (location.hash === '#compte') C.render(); else C.go('compte'); };
const fermer = id => {
  const voisin = G.fermer(id);
  if (location.hash === '#compte' && String(S.compte) === String(id)) { if (voisin) ouvrirFiche(voisin); else location.hash = E().sections[0] || 'portefeuille'; }
  else rendre((location.hash.slice(1) || 'accueil'));
};
document.addEventListener('click', e => {
  const t = e.target.closest('#ongletsf button'); if (!t) return;
  if (t.dataset.ogOuvrir) ouvrirFiche(t.dataset.ogOuvrir);
  if (t.dataset.ogFermer) fermer(t.dataset.ogFermer);
  if (t.id === 'og_cherche' && C.suivi) C.suivi.ouvrirPalette();
  if (t.id === 'og_tout') { G.toutFermer(); if (location.hash === '#compte') location.hash = E().sections[0] || 'portefeuille'; else rendre(location.hash.slice(1) || 'accueil'); }
});
// Clic du milieu : ferme l'onglet.
document.addEventListener('auxclick', e => { if (e.button !== 1) return; const f = e.target.closest('#ongletsf .og-f'); if (f) { e.preventDefault(); fermer(f.dataset.og); } });
// Flèches gauche et droite entre les onglets.
document.addEventListener('keydown', e => {
  if (!e.target.closest || !e.target.closest('#ongletsf .og-l') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const l = [...document.querySelectorAll('#ongletsf [role=tab]')], i = l.indexOf(e.target); if (i < 0) return;
  e.preventDefault(); const n = l[(i + (e.key === 'ArrowRight' ? 1 : -1) + l.length) % l.length]; if (n) n.focus();
});
}
