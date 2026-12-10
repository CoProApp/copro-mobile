/* Co'Pro : mouvement et retours visuels.
   À l'entrée d'un écran : cartes en cascade, chiffres clés qui défilent jusqu'à leur valeur. Au clic : une onde sur
   les boutons. Onglets du compte et appel suivant du phoning : courte transition. Un simple rafraîchissement (même
   écran, données synchronisées) ne rejoue rien, et rien ne bouge si le système demande moins d'animations. */
(() => {
const C = window.Copro;
if (!C) return;
const calme = () => !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const A = {};

// Rejoue une classe d'animation sur un élément (retirée à la fin).
A.jouer = (el, cls) => { if (!el || calme()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true }); };

// Cascade : les blocs de premier niveau (et les cartes d'une grille) entrent l'un après l'autre.
const MAX = 10;
A.cascade = racine => {
  if (!racine || calme()) return;
  let i = 1;
  const marquer = el => { if (!el || el.matches('.head,.cpt-hero,script,style,[hidden]')) return; el.classList.add('anim-in'); el.style.setProperty('--i', Math.min(i++, MAX)); };
  [...racine.children].forEach(el => {
    if (el.matches('.grid,.g2,.g3,.g4')) [...el.children].forEach(marquer); else marquer(el);
  });
  // Les classes partent après l'entrée : un rendu suivant ne les rejoue pas, et le survol des cartes reste libre.
  setTimeout(() => racine.querySelectorAll('.anim-in').forEach(el => { el.classList.remove('anim-in'); el.style.removeProperty('--i'); }), 1200);
};

// Chiffres clés : défilent de 0 à leur valeur en gardant la mise en forme (espaces, €, %).
const NB = /\d[\d\s  ]*(?:,\d+)?/;
A.compter = (el, duree = 750) => {
  if (!el || calme() || el.children.length || el.dataset.compte) return;
  const t0 = el.textContent, m = NB.exec(t0); if (!m) return;
  const brut = m[0].replace(/[\s  ]+$/, ''), cible = parseFloat(brut.replace(/[\s  ]/g, '').replace(',', '.'));
  if (!isFinite(cible) || cible === 0) return;
  const dec = (brut.split(',')[1] || '').length, avant = t0.slice(0, m.index), apres = t0.slice(m.index + brut.length);
  const fmt = v => v.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  el.dataset.compte = '1';
  const debut = performance.now(), ease = x => 1 - Math.pow(1 - x, 3);
  const pas = t => {
    if (!el.isConnected) return;
    const x = Math.min(1, (t - debut) / duree);
    el.textContent = x < 1 ? avant + fmt(cible * ease(x)) + apres : t0;
    if (x < 1) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
};

// Après chaque rendu : animations d'entrée pour un nouvel écran, transition pour un nouvel appel du phoning.
let dernierAppel = null;
const apres = () => {
  const v = document.querySelector('#view > .fade');
  if (!C.memeEcran && v) { A.cascade(v); v.querySelectorAll('.kpi').forEach(el => A.compter(el)); }
  if (location.hash === '#phoning') {
    const n = document.getElementById('pho_nom'), nom = n ? n.textContent : null;
    if (C.memeEcran && nom && dernierAppel && nom !== dernierAppel) A.jouer(document.querySelector('.pho-appel'), 'anim-glisse');
    dernierAppel = nom;
  }
};
const renderAvant = C.render;
C.render = (...a) => { const r = renderAvant(...a); try { apres(); } catch (err) { console.error(err); } return r; };

// Onde au clic sur les boutons, puces et liens du menu.
document.addEventListener('pointerdown', e => {
  if (e.button !== 0 || calme()) return;
  const b = e.target.closest && e.target.closest('.btn,.chip,.nav a');
  if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
  const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2, o = document.createElement('span');
  o.className = 'onde'; o.setAttribute('aria-hidden', 'true');
  o.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  b.appendChild(o); setTimeout(() => o.remove(), 560);
}, { passive: true });

// Onglets du compte : le contenu choisi apparaît en fondu, le soulignement s'étire.
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('[data-onglet]'); if (!t) return;
  requestAnimationFrame(() => {
    const p = document.getElementById('op_' + t.dataset.onglet); A.jouer(p, 'anim-panneau');
    const l = t.closest('.onglets'); if (l && !calme()) { l.classList.add('anim'); setTimeout(() => l.classList.remove('anim'), 320); }
  });
});

C.anim = A;
})();
