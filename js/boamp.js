// Appels d'offres du BOAMP : données ouvertes de la DILA (boamp-datadila.opendatasoft.com), gratuites et sans clé.
// Avis de marché encore ouverts dans les départements suivis, gardés s'ils touchent nos métiers
// (d'après leur objet, puis leurs descripteurs), sous la forme de la table « marches ».
// Boamp.chercher(departements, { signal }) -> { vus, lignes: [ligne de « marches »] }
// Boamp.metierDe(objet, descripteurs) -> 'copieurs' | 'mobile' | 'telephonie' | 'internet' | 'informatique' | null
// Boamp.siretAcheteur(donnees) -> SIRET (14 chiffres) de l'acheteur, ou null
// Boamp.departements('88, 54 ; 2a') -> ['88', '54', '2A']
{
const API = 'https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records';
const PAR_PAGE = 100, MAX = 1000;

const sansAccents = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ');
const liste = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const net = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

// Départements : 01 à 95, 2A, 2B, 971 à 976. Le BOAMP écrit parfois « 8 » pour « 08 ».
const DEPT = /^(0[1-9]|[1-8][0-9]|9[0-5]|2A|2B|97[1-6])$/;
const departements = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[\s,;/]+/))
  .map(d => String(d).trim().toUpperCase()).filter(Boolean).map(d => (/^[1-9]$/.test(d) ? '0' + d : d)).filter(d => DEPT.test(d)))].slice(0, 20);

// Métier d'après l'objet (le plus sûr), sinon d'après les descripteurs du BOAMP.
// Copieurs et téléphonie : mots assez sûrs pour être gardés partout. Internet et informatique : les marchés
// de travaux (bâtiment, voirie) qui citent un lot réseau ou informatique sont écartés.
const EXCLUS = /\btravaux\b|construction|rehabilitation|renovation|amenagement|maitrise d'oeuvre|maitrise d'œuvre|voirie|batiment|enfouissement|genie civil|tranchees?|\bvrd\b|eclairage public/;
const MOTS = [
  ['copieurs', /photocopi|\bcopieurs?\b|\bmultifonctions?\b|reprograph|(parc|systemes?|solutions?|gestion|materiels?) d'impression|impression bureautique|imprimantes?/],
  ['mobile', /telephonie mobile|flottes? (de )?(telephones? |terminaux )?mobiles?|forfaits? mobiles?|terminaux mobiles|smartphones?/],
  ['telephonie', /telephonie\b|autocommutateur|(standards?|systemes?|installations?|lignes?|postes?|reseaux?|solutions?) telephoniques?|ipbx|pabx|toip|voip|centrale? telephonique|communications? unifiees?/],
  ['internet', /acces (a |a l')?internet|connectivite|liens? (de type )?"?(internet|fibre)|fibre noire|liaisons? (internet|fibre|ip|operateurs?)|sd-?wan|operateurs? (internet|telecom)|services? de telecommunications?/],
  ['informatique', /informatique|ordinateurs?|postes? de travail|pc portables?|serveurs? (informatiques?|de stockage)|infogerance|cybersecurite|sauvegarde (des donnees|externalisee)|materiels? numeriques?|tablettes? numeriques?|environnement numerique de travail|licences? (microsoft|logiciel)|videoprojecteurs?|ecrans? numeriques?|ecrans? interactifs?|tableaux? numeriques?/]
];
// 305 Reprographie ; 338 Télécommunications, 339 Matériel de téléphonie ;
// 162 Informatique (matériel), 163 (prestations), 453 (assistance), 454 (maintenance serveurs et réseaux), 68 Consommables informatiques.
const SURS = ['copieurs', 'mobile', 'telephonie'];
const DESCRIPTEURS = { 305: 'copieurs', 338: 'telephonie', 339: 'telephonie', 162: 'informatique', 163: 'informatique', 453: 'informatique', 454: 'informatique', 68: 'informatique' };
// typeMarche : ["TRAVAUX"], ["FOURNITURES"], ["SERVICES"]… Un marché de travaux seul n'est jamais pour nous.
const metierDe = (objet, descripteurs, typeMarche) => {
  const types = liste(typeMarche).map(t => String(t).toUpperCase());
  if (types.length && types.every(t => t === 'TRAVAUX')) return null;
  const o = sansAccents(objet);
  if (!o) return null;
  const exclu = EXCLUS.test(o);
  for (const [m, re] of MOTS) if (re.test(o) && (!exclu || SURS.includes(m))) return m;
  if (exclu) return null;
  for (const c of liste(descripteurs)) { const m = DESCRIPTEURS[String(c)]; if (m) return m; }
  return null;
};

// SIRET de l'acheteur dans l'avis complet (champ « donnees », texte JSON).
const quatorze = v => { const s = String(v && typeof v === 'object' ? v['#text'] : v == null ? '' : v).replace(/\s/g, ''); return /^\d{14}$/.test(s) ? s : null; };
const texte = v => (v && typeof v === 'object' ? v['#text'] : v);
const trouver = (o, cle, prof = 0) => {
  if (!o || typeof o !== 'object' || prof > 10) return undefined;
  if (Object.prototype.hasOwnProperty.call(o, cle)) return o[cle];
  for (const v of Object.values(o)) { const r = trouver(v, cle, prof + 1); if (r !== undefined) return r; }
  return undefined;
};
function siretAcheteur(donnees) {
  let d; try { d = typeof donnees === 'string' ? JSON.parse(donnees) : donnees; } catch (e) { return null; }
  if (!d || typeof d !== 'object') return null;
  if (d.EFORMS && typeof d.EFORMS === 'object') {
    // eForms : l'acheteur (cac:ContractingParty) renvoie à une organisation de la liste efac:Organizations.
    const avis = Object.values(d.EFORMS)[0];
    const partie = liste(trouver(avis, 'cac:ContractingParty'))[0];
    const ident = partie && partie['cac:Party'] && liste(partie['cac:Party']['cac:PartyIdentification'])[0];
    const id = ident && texte(ident['cbc:ID']);
    if (!id) return null;
    const orgs = liste((trouver(avis, 'efac:Organizations') || {})['efac:Organization']);
    for (const org of orgs) {
      const s = org && org['efac:Company'];
      if (!s || texte((liste(s['cac:PartyIdentification'])[0] || {})['cbc:ID']) !== id) continue;
      return quatorze((liste(s['cac:PartyLegalEntity'])[0] || {})['cbc:CompanyID']);
    }
    return null;
  }
  // Formulaires nationaux (FNSimple, MAPA…) : bloc « organisme » de l'avis.
  for (const bloc of Object.values(d)) {
    const org = bloc && typeof bloc === 'object' ? bloc.organisme : null;
    if (!org) continue;
    return quatorze(org.codeIdentificationNational) || quatorze(org.typeIdentificationNational && org.typeIdentificationNational.siret) || quatorze(org.siret);
  }
  return null;
}

// Heure limite (même règle que la fonction serveur, boamp.ts) : l'API range l'heure écrite dans l'avis sous « +00:00 »,
// même quand c'est une heure de Paris. L'avis d'origine (« gestion ») fait foi.
const HORLOGE = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
const decalageParis = t => {
  const p = Object.fromEntries(HORLOGE.formatToParts(t).map(x => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
};
function dateLimite(gestion, api) {
  const g = typeof gestion === 'string' ? gestion : JSON.stringify(gestion == null ? '' : gestion);
  const v = (/"DATE_LIMITE_REPONSE"\s*:\s*"([^"]{10,40})"/.exec(g) || [])[1] || '';
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/.exec(v);
  if (!m) return String(api);
  if (m[6] && !/^(Z|[+-]00:00)$/.test(m[6])) return new Date(v).toISOString();
  const mur = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return new Date(mur - decalageParis(mur - decalageParis(mur))).toISOString();
}

async function page(params, signal) {
  let r;
  try { r = await fetch(`${API}?${new URLSearchParams(params)}`, { signal, headers: { Accept: 'application/json' } }); }
  catch (e) { if (e && e.name === 'AbortError') throw e; throw new Error('BOAMP injoignable : vérifie la connexion puis réessaie.'); }
  if (r.status === 429) throw new Error('BOAMP : trop de demandes, réessaie dans une minute.');
  if (!r.ok) throw new Error(`BOAMP indisponible pour le moment (erreur ${r.status}).`);
  try { return await r.json(); } catch (e) { throw new Error('Réponse du BOAMP illisible.'); }
}

const ligneDe = (x, metier, siret) => {
  const ref = net(x.idweb, 60);
  return {
    source: 'boamp', reference: ref, titre: net(x.objet, 500), acheteur_nom: net(x.nomacheteur, 200) || null, acheteur_siret: siret || null,
    type_procedure: x.procedure_libelle && !/\bNC$/.test(x.procedure_libelle) ? net(x.procedure_libelle, 120) : null, metier,
    date_publication: /^\d{4}-\d{2}-\d{2}$/.test(x.dateparution || '') ? x.dateparution : null, date_limite: dateLimite(x.gestion, x.datelimitereponse),
    url: /^https:\/\//.test(x.url_avis || '') ? x.url_avis : `https://www.boamp.fr/pages/avis/?q=idweb:${encodeURIComponent(ref)}`,
    details: { departements: liste(x.code_departement).map(String).slice(0, 20), descripteurs: liste(x.descripteur_libelle).map(String).slice(0, 10) }
  };
};

async function chercher(deps, { signal } = {}) {
  const d = departements(deps);
  if (!d.length) throw new Error('Indique au moins un département suivi (par exemple 88).');
  if (navigator.onLine === false) throw new Error('Hors connexion : le BOAMP sera consulté au retour du réseau.');
  const codes = [...new Set(d.flatMap(x => (/^0\d$/.test(x) ? [x, x.slice(1)] : [x])))];
  const where = `nature="APPEL_OFFRE" and datelimitereponse>=now() and (${codes.map(x => `code_departement="${x}"`).join(' or ')})`;
  const select = 'idweb,objet,nomacheteur,code_departement,dateparution,datelimitereponse,descripteur_code,descripteur_libelle,procedure_libelle,type_marche,url_avis,gestion';
  const vus = [];
  for (let offset = 0; offset < MAX; offset += PAR_PAGE) {
    const j = await page({ where, select, order_by: 'datelimitereponse', limit: String(PAR_PAGE), offset: String(offset) }, signal);
    const res = Array.isArray(j.results) ? j.results : [];
    vus.push(...res);
    if (res.length < PAR_PAGE || vus.length >= (j.total_count || 0)) break;
  }
  const retenus = vus.filter(x => x && x.idweb && x.objet && x.datelimitereponse && /^[0-9A-Za-z-]{1,60}$/.test(x.idweb))
    .map(x => ({ x, metier: metierDe(x.objet, x.descripteur_code, x.type_marche) })).filter(r => r.metier);
  // SIRET des acheteurs retenus : avis complets, par paquets de 20 (sans eux, le rattachement se fait par le nom).
  const sirets = new Map();
  for (let i = 0; i < retenus.length; i += 20) {
    const ids = retenus.slice(i, i + 20).map(r => `idweb="${r.x.idweb}"`).join(' or ');
    try { const j = await page({ where: ids, select: 'idweb,donnees', limit: '20' }, signal); (j.results || []).forEach(y => sirets.set(y.idweb, siretAcheteur(y.donnees))); }
    catch (e) { if (e && e.name === 'AbortError') throw e; }
  }
  return { vus: vus.length, lignes: retenus.map(({ x, metier }) => ligneDe(x, metier, sirets.get(x.idweb))) };
}

window.Boamp = { chercher, metierDe, siretAcheteur, dateLimite, departements, API };
}
