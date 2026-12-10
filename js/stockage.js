// Base locale. Même interface pour les deux supports :
//  - SQLite (appli Tauri, greffon SQL, base copro.db créée par src-tauri/src/migrations.rs) ;
//  - mémoire + localStorage (navigateur : démo et tests).
// Pas de transaction d'un appel à l'autre (le greffon SQL utilise un groupe de connexions) :
// les écritures groupées passent en une seule requête de plusieurs lignes.
{
const O = window.Outils;
const LOT = 200; // lignes par requête (5 paramètres chacune)
const json = v => (v === undefined || v === null ? null : JSON.stringify(v));
const lireJson = t => { if (t == null) return null; try { return JSON.parse(t); } catch (e) { return t; } };
const parLots = async (liste, faire) => { for (let i = 0; i < liste.length; i += LOT) await faire(liste.slice(i, i + LOT)); };
const params = (n, depuis = 1) => Array.from({ length: n }, (_, i) => '$' + (i + depuis)).join(', ');

// ---------- SQLite ----------
const sqlite = async () => {
  const Database = window.Natif.sql();
  if (!Database) throw new Error('Greffon SQL absent');
  const db = await Database.load('sqlite:copro.db');
  return {
    type: 'sqlite',
    async cacheTout() {
      const r = await db.select('SELECT table_nom, id, donnees FROM cache');
      return r.map(x => ({ table: x.table_nom, id: x.id, donnees: JSON.parse(x.donnees) }));
    },
    // lignes : [{ table, id, donnees }] ; remplace la ligne si elle existe.
    async cacheEcrire(lignes) {
      await parLots(lignes, async l => {
        const v = [], p = [];
        l.forEach((x, i) => { p.push(`(${params(5, i * 5 + 1)})`); v.push(x.table, x.id, JSON.stringify(x.donnees), x.donnees.updated_at || O.maintenantISO(), x.donnees.deleted_at || null); });
        await db.execute(`INSERT INTO cache (table_nom, id, donnees, updated_at, deleted_at) VALUES ${p.join(', ')}
          ON CONFLICT (table_nom, id) DO UPDATE SET donnees = excluded.donnees, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at`, v);
      });
    },
    async cacheSupprimer(table, ids) { await parLots(ids, l => db.execute(`DELETE FROM cache WHERE table_nom = $1 AND id IN (${params(l.length, 2)})`, [table, ...l])); },
    async cacheVider() { await db.execute('DELETE FROM cache'); },
    async outboxTout() {
      const r = await db.select('SELECT id, table_nom, operation, ligne_id, donnees, cree_le, tentatives, derniere_erreur FROM outbox ORDER BY id');
      return r.map(x => ({ id: x.id, table: x.table_nom, operation: x.operation, ligne_id: x.ligne_id, donnees: lireJson(x.donnees), cree_le: x.cree_le, tentatives: x.tentatives || 0, erreur: lireJson(x.derniere_erreur) }));
    },
    async outboxAjouter(e) {
      const r = await db.execute('INSERT INTO outbox (table_nom, operation, ligne_id, donnees) VALUES ($1, $2, $3, $4)', [e.table, e.operation, e.ligne_id, json(e.donnees)]);
      return r.lastInsertId;
    },
    async outboxModifier(e) { await db.execute('UPDATE outbox SET donnees = $1, tentatives = $2, derniere_erreur = $3 WHERE id = $4', [json(e.donnees), e.tentatives || 0, json(e.erreur), e.id]); },
    async outboxSupprimer(ids) { await parLots(ids, l => db.execute(`DELETE FROM outbox WHERE id IN (${params(l.length)})`, l)); },
    async outboxVider() { await db.execute('DELETE FROM outbox'); },
    async curseurs() {
      const r = await db.select('SELECT table_nom, dernier_updated_at, derniere_synchro FROM sync_curseurs'), o = {};
      r.forEach(x => { o[x.table_nom] = { dernier: x.dernier_updated_at, synchro: x.derniere_synchro }; });
      return o;
    },
    async curseurEcrire(table, dernier, synchro) {
      await db.execute(`INSERT INTO sync_curseurs (table_nom, dernier_updated_at, derniere_synchro) VALUES ($1, $2, $3)
        ON CONFLICT (table_nom) DO UPDATE SET dernier_updated_at = excluded.dernier_updated_at, derniere_synchro = excluded.derniere_synchro`, [table, dernier, synchro]);
    },
    async curseursVider() { await db.execute('DELETE FROM sync_curseurs'); },
    async localTout() { const r = await db.select('SELECT cle, valeur FROM parametres_locaux'), o = {}; r.forEach(x => { o[x.cle] = lireJson(x.valeur); }); return o; },
    async localEcrire(cle, valeur) {
      if (valeur === undefined || valeur === null) await db.execute('DELETE FROM parametres_locaux WHERE cle = $1', [cle]);
      else await db.execute('INSERT INTO parametres_locaux (cle, valeur) VALUES ($1, $2) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [cle, JSON.stringify(valeur)]);
    },
    // Historique de l'assistant (gardé sur le poste seulement).
    async iaVider() { await db.execute('DELETE FROM ia_messages'); await db.execute('DELETE FROM ia_conversations'); },
    async iaConversations() { return db.select('SELECT id, titre, compte_id, cree_le, maj_le FROM ia_conversations ORDER BY maj_le DESC'); },
    async iaConversationEcrire(c) {
      await db.execute(`INSERT INTO ia_conversations (id, titre, compte_id, cree_le, maj_le) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id) DO UPDATE SET titre = excluded.titre, compte_id = excluded.compte_id, maj_le = excluded.maj_le`, [c.id, c.titre || null, c.compte_id || null, c.cree_le, c.maj_le]);
    },
    async iaConversationSupprimer(id) { await db.execute('DELETE FROM ia_messages WHERE conversation_id = $1', [id]); await db.execute('DELETE FROM ia_conversations WHERE id = $1', [id]); },
    // Messages tels que reçus du serveur (JSON), dans l'ordre de leur rang.
    async iaMessages(id) { const r = await db.select('SELECT rang, role, message FROM ia_messages WHERE conversation_id = $1 ORDER BY rang', [id]); return r.map(x => ({ rang: x.rang, role: x.role, message: JSON.parse(x.message) })); },
    async iaMessagesAjouter(id, messages) {
      await parLots(messages, async l => {
        const v = [], p = [];
        l.forEach((m, i) => { p.push(`(${params(4, i * 4 + 1)})`); v.push(id, m.rang, m.role, JSON.stringify(m.message)); });
        await db.execute(`INSERT INTO ia_messages (conversation_id, rang, role, message) VALUES ${p.join(', ')}`, v);
      });
    },
    async iaMessagesTronquer(id, depuisRang) { await db.execute('DELETE FROM ia_messages WHERE conversation_id = $1 AND rang >= $2', [id, depuisRang]); }
  };
};

// ---------- Mémoire (+ localStorage ou IndexedDB) ----------
// Magasin : lire(clé, défaut) synchrone (tout est lu à l'ouverture), ecrire(clé, valeur) qui peut rendre une promesse.
// localStorage (démonstration dans le navigateur) : 5 Mo environ.
const magasinLocal = prefixe => {
  let ls = null;
  try { localStorage.setItem(prefixe + 'essai', '1'); localStorage.removeItem(prefixe + 'essai'); ls = localStorage; } catch (e) { return null; }
  return {
    lire: (k, def) => { try { const v = ls.getItem(prefixe + k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
    ecrire: (k, v) => { try { ls.setItem(prefixe + k, JSON.stringify(v)); } catch (e) { console.warn('localStorage plein : la suite reste en mémoire'); } }
  };
};
// IndexedDB (version téléphone, données réelles) : bien plus de place, gardée par le système pour une
// appli installée sur l'écran d'accueil. Les écritures d'un même magasin s'appliquent dans l'ordre ;
// la valeur est copiée au moment de l'appel (clonage structuré), elle peut changer ensuite.
const magasinIdb = async nom => {
  const db = await new Promise((ok, ko) => {
    const r = indexedDB.open(nom, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); r.onblocked = () => ko(new Error('Base locale bloquée par un autre onglet'));
  });
  const valeurs = await new Promise((ok, ko) => {
    const v = {}, t = db.transaction('kv'), c = t.objectStore('kv').openCursor();
    c.onsuccess = () => { const x = c.result; if (x) { v[x.key] = x.value; x.continue(); } };
    t.oncomplete = () => ok(v); t.onerror = () => ko(t.error);
  });
  return {
    lire: (k, def) => (k in valeurs ? valeurs[k] : def),
    ecrire: (k, v) => new Promise(ok => {
      try {
        const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k);
        t.oncomplete = () => ok(); t.onerror = t.onabort = () => { console.warn('Base locale : écriture refusée', t.error); ok(); };
      } catch (e) { console.warn('Base locale : écriture impossible', e); ok(); }
    })
  };
};
// prefixe : début des clés localStorage ; persister : false pour les tests ; magasin : IndexedDB déjà ouvert.
const memoire = ({ prefixe = 'copro:', persister = true, magasin = null } = {}) => {
  const m = magasin || (persister ? magasinLocal(prefixe) : null);
  const lire = (k, def) => (m ? m.lire(k, def) : def);
  const ecrire = (k, v) => (m ? m.ecrire(k, v) : undefined);
  let cache = lire('cache', {}), outbox = lire('outbox', []), seq = lire('outbox_seq', 0), curseurs = lire('curseurs', {}), local = lire('local', {});
  const garderCache = () => ecrire('cache', cache), garderFile = () => Promise.all([ecrire('outbox', outbox), ecrire('outbox_seq', seq)]);
  const iaConv = new Map(), iaMsg = new Map(); // historique de l'assistant : en mémoire seulement
  return {
    type: 'memoire',
    async cacheTout() { const r = []; Object.entries(cache).forEach(([t, l]) => Object.entries(l).forEach(([id, d]) => r.push({ table: t, id, donnees: O.copie(d) }))); return r; },
    async cacheEcrire(lignes) { lignes.forEach(x => { (cache[x.table] = cache[x.table] || {})[x.id] = O.copie(x.donnees); }); await garderCache(); },
    async cacheSupprimer(table, ids) { if (cache[table]) ids.forEach(id => delete cache[table][id]); await garderCache(); },
    async cacheVider() { cache = {}; await garderCache(); },
    async outboxTout() { return O.copie(outbox); },
    async outboxAjouter(e) { const id = ++seq; outbox.push({ id, table: e.table, operation: e.operation, ligne_id: e.ligne_id, donnees: O.copie(e.donnees), cree_le: O.maintenantISO(), tentatives: 0, erreur: null }); await await garderFile(); return id; },
    async outboxModifier(e) { const x = outbox.find(o => o.id === e.id); if (x) { x.donnees = O.copie(e.donnees); x.tentatives = e.tentatives || 0; x.erreur = O.copie(e.erreur) || null; await garderFile(); } },
    async outboxSupprimer(ids) { const s = new Set(ids); outbox = outbox.filter(o => !s.has(o.id)); await garderFile(); },
    async outboxVider() { outbox = []; await garderFile(); },
    async curseurs() { return O.copie(curseurs); },
    async curseurEcrire(table, dernier, synchro) { curseurs[table] = { dernier, synchro }; await ecrire('curseurs', curseurs); },
    async curseursVider() { curseurs = {}; await ecrire('curseurs', curseurs); },
    async localTout() { return O.copie(local); },
    async localEcrire(cle, valeur) { if (valeur === undefined || valeur === null) delete local[cle]; else local[cle] = O.copie(valeur); await ecrire('local', local); },
    async iaVider() { iaConv.clear(); iaMsg.clear(); },
    async iaConversations() { return [...iaConv.values()].map(O.copie).sort((a, b) => (a.maj_le < b.maj_le ? 1 : a.maj_le > b.maj_le ? -1 : 0)); },
    async iaConversationEcrire(c) { const a = iaConv.get(c.id); iaConv.set(c.id, { id: c.id, titre: c.titre || null, compte_id: c.compte_id || null, cree_le: a ? a.cree_le : c.cree_le, maj_le: c.maj_le }); },
    async iaConversationSupprimer(id) { iaConv.delete(id); iaMsg.delete(id); },
    async iaMessages(id) { return O.copie(iaMsg.get(id) || []); },
    async iaMessagesAjouter(id, messages) {
      const l = iaMsg.get(id) || [];
      messages.forEach(m => { if (l.some(x => x.rang === m.rang)) throw new Error('Message déjà enregistré à ce rang'); l.push({ rang: m.rang, role: m.role, message: O.copie(m.message) }); });
      iaMsg.set(id, l.sort((a, b) => a.rang - b.rang));
    },
    async iaMessagesTronquer(id, depuisRang) { const l = iaMsg.get(id); if (l) iaMsg.set(id, l.filter(m => m.rang < depuisRang)); }
  };
};

// type : 'sqlite' (appli), 'navigateur' (version téléphone : IndexedDB, localStorage à défaut)
// ou 'memoire' (démonstration dans le navigateur, tests). nom : base IndexedDB (autre nom pour les tests).
const ouvrir = async ({ type, prefixe, persister, nom = 'copro' } = {}) => {
  if (type === 'sqlite') return sqlite();
  if (type === 'navigateur') {
    try { return { ...memoire({ magasin: await magasinIdb(nom) }), type: 'navigateur' }; }
    catch (e) { console.warn('IndexedDB indisponible : données gardées dans localStorage', e); return memoire({ prefixe: 'copro-reel:' }); }
  }
  return memoire({ prefixe, persister });
};

window.Stockage = { ouvrir };
}
