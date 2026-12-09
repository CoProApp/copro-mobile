// Recherche et géocodage d'adresses : API Adresse de l'État (Géoplateforme), gratuite et sans clé,
// puis l'ancienne adresse api-adresse.data.gouv.fr en secours. Hors connexion : aucun résultat.
// Adresses.chercher(texte, { limite }) -> [{ label, adresse, cp, ville, citycode, lat, lon, score, type }]
{
const SERVEURS = ['https://data.geopf.fr/geocodage/search', 'https://api-adresse.data.gouv.fr/search/'];

const resultat = f => {
  const p = f.properties || {}, g = (f.geometry && f.geometry.coordinates) || [];
  return { label: p.label || '', adresse: p.name || '', cp: p.postcode || '', ville: p.city || '', citycode: p.citycode || '',
    lat: g[1] != null ? +g[1] : null, lon: g[0] != null ? +g[0] : null, score: p.score != null ? +p.score : null, type: p.type || '' };
};

async function chercher(texte, { limite = 5, codePostal, signal } = {}) {
  const q = String(texte || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (q.length < 3 || navigator.onLine === false) return [];
  let parametres = `q=${encodeURIComponent(q)}&limit=${Math.max(1, Math.min(20, limite | 0 || 5))}`;
  if (codePostal && /^[0-9][0-9AB][0-9]{3}$/.test(codePostal)) parametres += `&postcode=${codePostal}`;
  for (const serveur of SERVEURS) {
    let r;
    try { r = await fetch(`${serveur}?${parametres}`, { signal, headers: { Accept: 'application/json' } }); }
    catch (e) { if (e && e.name === 'AbortError') throw e; continue; } // réseau : on tente l'autre adresse
    if (r.status === 429 || r.status >= 500) continue;
    if (!r.ok) return []; // requête refusée (texte trop court, caractères invalides)
    try { const d = await r.json(); return (d.features || []).map(resultat).filter(x => x.lat != null && x.lon != null); } catch (e) { return []; }
  }
  return [];
}

// Position d'une adresse de compte (adresse, code postal, ville) : le meilleur résultat s'il est assez sûr.
async function geocoder({ adresse, cp, ville } = {}, { signal } = {}) {
  const q = [adresse, cp, ville].filter(Boolean).join(' ');
  const r = await chercher(q, { limite: 1, codePostal: cp, signal });
  return r[0] && (r[0].score == null || r[0].score >= 0.4) ? r[0] : null;
}

// Pour une saisie au clavier : attend un moment de calme (250 ms) et abandonne la recherche précédente,
// qui se résout alors avec null.
function chercheur(delai = 250, options = {}) {
  let minuteur = null, ctrl = null, precedente = null;
  return texte => new Promise((resolve, reject) => {
    clearTimeout(minuteur); if (ctrl) ctrl.abort(); if (precedente) precedente(null);
    precedente = resolve;
    minuteur = setTimeout(() => {
      ctrl = new AbortController();
      chercher(texte, { ...options, signal: ctrl.signal })
        .then(r => { if (precedente === resolve) precedente = null; resolve(r); })
        .catch(e => { if (precedente === resolve) precedente = null; if (e && e.name === 'AbortError') resolve(null); else reject(e); });
    }, delai);
  });
}

window.Adresses = { chercher, geocoder, chercheur };
}
