{
const C = window.Copro, S = C.S, esc = C.esc;
const eur = C.eur, e2 = C.eur2;
const court = n => n.replace(/^Mairie d(e |')/, '');
const hm = h => h.replace(':', 'h').replace(/^0/, '');
const cpc = n => n.toLocaleString('fr-FR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' €';
const anime = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
S.chat = S.chat || { msgs: [], titre: '' };
S.chatPj = S.chatPj || [];
S.chatDocs = S.chatDocs || {};

// Ce que l'agent consulte. Dans l'appli, Claude appelle ces outils depuis une fonction serveur qui garde la clé API ; ici les étapes sont jouées.
const OUTIL = { compte: ['portefeuille', 'Compte'], analyse: ['globe', 'Analyse IA'], simulation: ['simulateur', 'Simulation'], calcul: ['euro', "Calcul de l'offre"],
  relances: ['refresh', 'Relances'], echeances: ['contrats', 'Échéances'], marche: ['radar', "Appel d'offres"], web: ['search', 'Recherche web'],
  source: ['globe', 'Source publique'], document: ['doc', 'Document'], pj: ['upload', 'Pièce jointe'], comptes: ['search', 'Tes comptes'] };

// Réponses préparées sur les comptes de la démonstration (C.id : nom court -> identifiant de la démo).
const SUGG = () => { const r = D.rdv.find(x => x.compte === C.id('valjoli')), m = D.marches.find(x => x.lie === C.id('pierrefeuille'));
  return [
    ['rdv', 'cal', `Prépare mon rendez-vous${r ? ' de ' + hm(r.h) : ''} à Val-Joli`, 'valjoli', 'Questions, objections, fiche à imprimer'],
    ['prop', 'doc', 'Rédige la proposition pour Val-Joli', 'valjoli', "À partir du simulateur, sans prix d'achat"],
    ['relances', 'refresh', 'Quels comptes relancer cette semaine ?', '', "Relances, échéances, appels d'offres"],
    ['analyse', 'globe', 'Que sait-on du SIVOM du Haut-Ruisseau ?', 'sivom', 'Six sources publiques'],
    ['mail', 'mail', 'Écris un mail à la CC des Hautes-Vallées', 'hautesvallees', 'Futur marché copieurs'],
    ['mapa', 'radar', 'Comment répondre au MAPA de Pierrefeuille ?', 'pierrefeuille', m ? `Réponse dans ${m.limite.j} jours` : 'Plan de réponse']
  ]; };

// ---------- Documents rédigés (aperçu imprimable) ----------
const enregistrer = (id, titre, sous, html) => { S.chatDocs[id] = { titre, sous, html }; return id; };
const docCarte = id => { const d = S.chatDocs[id];
  return `<div class="docc"><span class="docp" aria-hidden="true"><i></i><i></i><i></i><i></i></span><div class="t"><b>${esc(d.titre)}</b><small>${esc(d.sous)}</small></div><button class="btn sm pri" data-doc="${id}">Ouvrir</button></div>`; };
const papierPrep = (c, a, r, obj) => { const k = c.contacts[0];
  return `<div class="paper">${C.entete('Préparation de rendez-vous', r ? `Aujourd'hui, ${hm(r.h)}` : C.fdate(new Date()))}
  <h3 class="rt">${esc(c.nom)}</h3><p class="pm">${esc(c.type)}, ${esc(c.taille)}${k ? `. Contact : ${esc(k.civ)} ${esc(k.nom)}, ${esc(k.fonction.toLowerCase())}` : ''}</p>
  <div class="pb">Objectif</div><p class="pp">${esc(a.verdict)}</p>
  <div class="pb">Ce que l'on sait</div><div class="pg2"><dl class="pkv">${a.identite.map(([x, v]) => `<dt>${esc(x)}</dt><dd>${esc(v)}</dd>`).join('')}</dl><ul>${a.signaux.map(s => `<li>${esc(s.x)} <i>(${esc(s.src)})</i></li>`).join('')}</ul></div>
  <div class="pb">Contrats en place</div>${c.contrats.length ? `<ul>${c.contrats.map(x => `<li><b>${esc(x.type)}</b> : ${esc(x.prestataire)}, ${esc(x.detail)}${x.fin ? `, fin le ${C.fdate(C.rel(x.fin))}` : ''}</li>`).join('')}</ul>` : '<p class="pp">Aucun contrat connu.</p>'}
  <div class="pb">À demander</div><ol>${a.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ol>
  <div class="pb">Objections</div><table class="rtab"><tbody>${obj.map(([o, rep]) => `<tr><td><b>« ${esc(o)} »</b></td><td>${esc(rep)}</td></tr>`).join('')}</tbody></table></div>`; };
// Proposition : le document d'offre du simulateur (le même que celui remis depuis le simulateur).
const papierProp = (c, s, T) => C.simulateur && C.simulateur.papierOffre ? C.simulateur.papierOffre(c, s, T) : papierPropSimple(c, s, T);
const papierPropSimple = (c, s, T) => {
  const loc = s.fin.mode === 'loc', fin = T.L.filter(x => x.per === 'u' && x.p.fin && loc), abo = T.L.filter(x => x.per !== 'u'), mes = T.L.filter(x => x.per === 'u' && !(x.p.fin && loc));
  const nom = x => `${x.l.q > 1 ? x.l.q + ' × ' : ''}${esc(x.p.nom)}${x.l.opts.length ? ' (' + x.l.opts.map(o => esc(window.CAT.options[o].nom.toLowerCase())).join(', ') + ')' : ''}`;
  return `<div class="paper rapport">${C.entete('Proposition commerciale', C.fdate(new Date()), true)}
  <h3 class="rt">${esc(c.nom)} : ${T.eco > 0 ? `${eur(T.eco * 12)} d'économies par an` : 'notre proposition'}</h3>
  <p class="pp">Madame, Monsieur, à partir de vos factures et de votre contrat actuel, nous vous proposons de regrouper ${T.comp.filter(x => x.change).map(x => x.m.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' et $1')} chez un seul interlocuteur, avec un suivi sur place.</p>
  <div class="pb">Ce que nous installons</div>
  ${fin.length ? `<p class="pp"><b>Matériel en location</b>${T.loc && T.loc.ok ? ` : ${e2(T.loc.trim)} HT par trimestre sur ${s.fin.duree} trimestres${T.rach ? ', rachat du contrat en cours compris' : ''}` : ''}</p><ul>${fin.map(x => `<li>${nom(x)}</li>`).join('')}</ul>` : ''}
  ${T.cp.has ? `<p class="pp"><b>Coût copie</b> : ${cpc(s.cpc.nb)} HT la page noir, ${cpc(s.cpc.coul)} HT la page couleur.</p>` : ''}
  ${abo.length ? `<table class="rtab"><thead><tr><th>Abonnements</th><th>Par mois HT</th></tr></thead><tbody>${abo.map(x => `<tr><td>${nom(x)}</td><td>${e2(x.per === 'an' ? x.total / 12 : x.total)}</td></tr>`).join('')}</tbody></table>` : ''}
  ${mes.length ? `<table class="rtab"><thead><tr><th>Mise en service</th><th>Une fois HT</th></tr></thead><tbody>${mes.map(x => `<tr><td>${nom(x)}</td><td>${e2(x.total)}</td></tr>`).join('')}</tbody></table>` : ''}
  <div class="pb">Ce que vous économisez</div>
  <table class="rtab"><thead><tr><th>Poste</th><th>Aujourd'hui</th><th>Avec nous</th><th>Écart</th></tr></thead><tbody>${T.comp.map(x => `<tr><td>${x.m}</td><td>${e2(x.act)}</td><td>${e2(x.prop)}</td><td><b>${x.change ? e2(x.prop - x.act) : 'inchangé'}</b></td></tr>`).join('')}
    <tr class="rtot"><td>Total par mois</td><td>${e2(T.actuel)}</td><td>${e2(T.propose)}</td><td><b>${e2(T.propose - T.actuel)}</b></td></tr></tbody></table>
  <div class="pb">Prochaines étapes</div><ol><li>Validation de la proposition</li><li>Visite technique et demande de portabilité des numéros</li><li>Installation et formation des agents sur place</li></ol>
  <p class="rpied">Prix HT, valables 30 jours. Proposition établie à partir des factures et contrats fournis.</p></div>`; };
const papierMemoire = (c, m) => `<div class="paper">${C.entete('Mémoire technique', esc(court(c.nom)), true)}
  <h3 class="rt">${esc(m.titre)}</h3><p class="pm">Trame à compléter : les passages entre crochets sont à adapter après la visite.</p>
  <div class="pb">1. Votre besoin</div><p class="pp">[Sites, lignes et postes relevés lors de la visite.] La commune souhaite regrouper la téléphonie fixe, les mobiles et l'accès internet, et quitter les lignes cuivre avant leur fermeture.</p>
  <div class="pb">2. La solution proposée</div><ul><li>Fibre pro à débit garanti, avec secours 4G à la mairie</li><li>Téléphonie hébergée : accueil, messagerie, renvois vers les mobiles des élus</li><li>Forfaits mobiles [nombre] avec gestion de la flotte</li><li>Lignes de l'alarme et de l'ascenseur reprises [technologie retenue]</li></ul>
  <div class="pb">3. Mise en service</div><table class="rtab"><tbody><tr><td>Semaine 1</td><td>Visite technique, demande de portabilité</td></tr><tr><td>Semaine 3</td><td>Raccordement fibre [selon l'opérateur d'infrastructure]</td></tr><tr><td>Semaine 4</td><td>Bascule des numéros un matin, sans coupure de l'accueil</td></tr></tbody></table>
  <div class="pb">4. Support et engagements</div><ul><li>Interlocuteur local : ${esc(C.me().nom)}</li><li>Rétablissement [en 4 heures ouvrées] d'une panne bloquante</li><li>Assistance téléphonique [jours et horaires]</li></ul>
  <div class="pb">5. Environnement</div><p class="pp">[Reprise et recyclage des anciens équipements, postes reconditionnés possibles.]</p></div>`;

// ---------- Mails ----------
const salut = k => k ? `Bonjour ${k.civ === 'Mme' ? 'Madame' : 'Monsieur'} ${k.nom.split(' ').slice(1).join(' ')},` : 'Bonjour,';
const mailBloc = (k, objet, corps) => `<div class="mail"><div class="mail-h"><span>À</span><b>${k ? `${esc(k.civ)} ${esc(k.nom)} <span class="sub">${k.email ? esc(k.email) : 'email à trouver'}</span>` : 'Contact à trouver'}</b></div>
  <div class="mail-h"><span>Objet</span><b class="obj-m">${esc(objet)}</b></div><div class="mail-b">${[salut(k), ...corps].map(p => `<p>${esc(p)}</p>`).join('')}<p>Bien cordialement,<br>${esc(C.me().nom)}</p></div>
  <div class="acts"><button class="btn sm" data-copier>${C.icon('copy')}Copier</button><button class="btn sm" data-messagerie>${C.icon('mail')}Ouvrir dans ma messagerie</button></div></div>`;

// ---------- Qui relancer ----------
const aRelancer = () => C.mesComptes().map(c => { const r = [];
  D.relances.filter(x => x.compte === c.id).forEach(x => { const j = x.quand.j || 0; r.push({ s: j < 0 ? 0 : j === 0 ? 2 : 5 + j, pill: j < 0 ? ['en retard', 'red'] : j === 0 ? ["aujourd'hui", 'amb'] : [`dans ${j} j`, ''], x: x.x }); });
  D.marches.filter(m => m.lie === c.id).forEach(m => r.push({ s: m.limite.j <= 15 ? 1 : 4, pill: ['J-' + m.limite.j, m.limite.j <= 15 ? 'red' : 'amb'], x: `Appel d'offres ${m.metier.toLowerCase()} à rendre` }));
  c.contrats.filter(k => k.fin).forEach(k => { const mo = C.mois(C.rel(k.fin)), nous = k.prestataire === 'Nous'; if (mo > 6) return;
    if (nous) r.push({ s: mo < 0 ? 1.5 : 3.5, pill: [mo < 0 ? 'échu' : mo + ' mois', mo < 0 ? 'red' : 'amb'], x: mo < 0 ? `Ton contrat ${k.type.toLowerCase()} est échu : à renouveler` : `Renouvellement de ton contrat ${k.type.toLowerCase()}` });
    else if (mo >= 0) r.push({ s: 3 + mo / 10, pill: [mo + ' mois', mo <= 2 ? 'red' : 'amb'], x: `${k.type} chez ${k.prestataire} : fin dans ${mo} mois` }); });
  return r.length ? { c, top: r.sort((a, b) => a.s - b.s)[0] } : null; }).filter(Boolean).sort((a, b) => a.top.s - b.top.s).slice(0, 5);

// ---------- Réponses de la maquette ----------
const FLUX = {
  rdv(id) { const c = C.compte(id || 'valjoli'), a = C.analyseDe(c), r = D.rdv.find(x => x.compte === c.id), pub = C.public(c);
    const obj = pub ? [["On est engagés jusqu'à la fin du contrat.", 'Le rachat du solde peut entrer dans le nouveau loyer : pas deux contrats à payer en même temps.'], ['Il faut passer par un marché public.', 'Pour un petit montant, la collectivité peut comparer quelques devis : apporte le tien avec une étude chiffrée sur ses factures.']]
      : [['On est contents de notre prestataire.', "Propose une étude des factures : 20 minutes, sans engagement, chiffrée poste par poste."], ["Ce n'est pas le moment.", 'Demande la date de fin de chaque contrat : tu reviens au bon moment, avec l\'étude prête.']];
    const doc = enregistrer('prep-' + c.id, `Préparation : ${c.nom}`, '1 page, pour toi', () => papierPrep(c, a, r, obj));
    return { titre: `Rendez-vous${r ? ' de ' + hm(r.h) : ''} : ${court(c.nom)}`, question: `Prépare mon rendez-vous : ${court(c.nom)}`,
      trace: [['compte', `${c.nom}, ${c.contacts.length} contact${c.contacts.length > 1 ? 's' : ''}, ${c.contrats.length} contrat${c.contrats.length > 1 ? 's' : ''}`], ['analyse', `${a.sources} sources publiques`], ...(D.simu[c.id] ? [['simulation', `${D.simu[c.id].docs.length} documents du client lus`]] : []), ['document', 'Fiche de préparation']],
      blocs: [`<p class="verdict">${esc(a.verdict)}</p>`,
        `<h4>À savoir avant d'entrer</h4><ul class="faits">${a.signaux.slice(0, 3).map(s => `<li>${esc(s.x)}<span class="src">${C.icon('globe')}${esc(s.src)}</span></li>`).join('')}</ul>`,
        `<h4>À demander</h4><ol class="qs">${a.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ol>`,
        `<h4>S'il te répond…</h4><div class="objs">${obj.map(([o, rep]) => `<div class="oq"><b>« ${esc(o)} »</b><p>${esc(rep)}</p></div>`).join('')}</div>`,
        docCarte(doc)],
      suite: [['Rédige la proposition', 'prop', c.id], ['Écris le mail de confirmation', 'mail', c.id]] };
  },
  prop(id) { const c = C.compte(id || 'valjoli'), { s, T } = C.simPour(c.id), base = { titre: `Proposition : ${court(c.nom)}`, question: `Rédige la proposition pour ${court(c.nom)}` };
    if (!T.L.length) return { ...base, trace: [['simulation', 'aucun produit dans la simulation']],
      blocs: [`<p>La simulation de ${esc(c.nom)} est vide. Ajoute les produits dans le simulateur, puis redemande-moi : je rédige la proposition à partir des chiffres.</p>`, `<div class="acts"><button class="btn" data-sim="${c.id}">${C.icon('simulateur')}Ouvrir le simulateur</button></div>`] };
    const doc = enregistrer('prop-' + c.id, `Proposition commerciale : ${c.nom}`, "Pour le client, sans prix d'achat ni marge", () => papierProp(c, s, T)), bad = T.alertes.filter(x => x[0] === 'bad');
    return { ...base, trace: [['simulation', `${s.docs.length} documents lus, ${s.lignes.length} lignes proposées`], ['calcul', T.loc && T.loc.ok ? `loyer de ${e2(T.loc.trim)} par trimestre, coût copie, économies` : 'abonnements et économies'], ['document', 'Modèle de proposition, logo de ta société']],
      blocs: [`<p>Voici la proposition pour ${esc(c.nom)}. Elle part de ses factures et ne montre ni prix d'achat ni marge.</p>`,
        `<div class="k3"><div><small>Aujourd'hui</small><b>${eur(T.actuel)}</b><small>par mois</small></div><div><small>Proposition</small><b>${eur(T.propose)}</b><small>par mois</small></div><div class="hi"><small>${T.eco >= 0 ? 'Économie' : 'Surcoût'}</small><b>${eur(Math.abs(T.eco) * 12)}</b><small>par an</small></div></div>`,
        docCarte(doc),
        bad.length ? `<div class="alerte bad">${C.icon('alerte')}<span>À régler avant l'envoi : ${bad.map(x => esc(x[1])).join(' ; ')}</span></div>` : `<div class="alerte ok">${C.icon('check')}<span>Aucun point bloquant dans le simulateur.</span></div>`],
      suite: [["Écris le mail d'envoi", 'mailprop', c.id], ['Prépare le rendez-vous', 'rdv', c.id]] };
  },
  mailprop(id) { const c = C.compte(id || 'valjoli'), { s, T } = C.simPour(c.id), k = c.contacts[0], porta = s.lignes.some(l => l.ref === 'porta');
    return { titre: `Proposition : ${court(c.nom)}`, question: "Écris le mail d'envoi", trace: [['document', `Proposition commerciale : ${c.nom}`], ['compte', k ? `${k.nom}, ${k.fonction.toLowerCase()}` : c.nom]],
      blocs: ['<p>Court, avec le chiffre qui compte en premier. La proposition part en pièce jointe.</p>',
        mailBloc(k, T.eco > 0 ? `Votre étude : ${eur(T.eco * 12)} d'économies par an` : 'Notre proposition', ['Comme convenu, voici notre proposition, établie à partir de vos factures et de votre contrat actuel.',
          `En résumé : ${T.eco > 0 ? eur(T.eco * 12) + " d'économies par an" : 'un seul interlocuteur pour tout'}${T.loc && T.loc.ok ? ', un seul loyer pour le matériel' + (T.rach ? ', rachat du contrat en cours compris' : '') : ''}${porta ? ', et vos numéros conservés' : ''}.`,
          'Je vous propose d\'en parler 15 minutes cette semaine pour répondre à vos questions.'])],
      suite: [['Prépare le rendez-vous', 'rdv', c.id]] };
  },
  relances() { const l = aRelancer(), mes = C.mesComptes();
    return { titre: 'Relances de la semaine', question: 'Quels comptes relancer cette semaine ?',
      trace: [['relances', `${D.relances.filter(r => mes.some(c => c.id === r.compte)).length} programmées`], ['echeances', 'contrats qui finissent dans les 6 mois'], ['marche', `${D.marches.filter(m => mes.some(c => c.id === m.lie)).length} appels d'offres chez tes comptes`]],
      blocs: [`<p>${l.length} comptes, du plus urgent au moins urgent :</p>`,
        `<div class="todo">${l.map(x => `<div class="td"><span class="pill ${x.top.pill[1]}">${x.top.pill[0]}</span><div class="t"><a href="#" data-compte="${x.c.id}"><b>${esc(x.c.nom)}</b></a><small>${esc(x.top.x)}</small></div><button class="btn sm" data-ask="mail" data-arg="${x.c.id}" aria-label="Écrire un mail à ${esc(x.c.nom)}">${C.icon('mail')}Mail</button></div>`).join('')}</div>`],
      suite: [['Prépare mon rendez-vous de 11h00', 'rdv', 'valjoli']] };
  },
  mail(id) { const c = C.compte(id || 'hautesvallees'), k = c.contacts[0], mk = D.marches.find(m => m.lie === c.id), r = D.rdv.find(x => x.compte === c.id), base = { titre: `Mail : ${court(c.nom)}`, question: `Écris un mail à ${court(c.nom)}` };
    if (mk) return { ...base, trace: [['compte', c.nom], ['marche', `${mk.type}, réponse dans ${mk.limite.j} jours`]],
      blocs: ["<p>Pas de mail commercial pour l'instant : pendant la consultation, les échanges avec l'acheteur passent par sa plateforme, pour que tous les candidats aient les mêmes informations.</p>", '<p>Je peux préparer ta <b>question écrite</b> à déposer sur la plateforme, ou ton plan de réponse.</p>'],
      suite: [['Prépare ma réponse', 'mapa', c.id]] };
    const fin = c.contrats.filter(x => x.fin).map(x => ({ x, mo: C.mois(C.rel(x.fin)) })).sort((a, b) => a.mo - b.mo)[0];
    let objet, corps, pourquoi;
    if (c.id === C.id('hautesvallees')) { objet = 'Votre futur marché copieurs : un échange avant le cahier des charges ?'; pourquoi = "Il rappelle votre échange au salon et s'appuie sur le marché qui se termine en 2027.";
      corps = ["Lors du salon des maires, vous m'aviez demandé de revenir vers vous avant la préparation du budget. Votre marché copieurs arrive à son terme en 2027, et un groupement de commandes avec les communes est à l'étude.", "Je vous propose un échange de 30 minutes sur vos volumes par site et sur ce qui fonctionne bien ou moins bien aujourd'hui. Ces éléments vous seront utiles pour rédiger le cahier des charges.", 'Seriez-vous disponible mardi ou jeudi prochain ?']; }
    else if (r) { objet = `Notre rendez-vous de ${hm(r.h)}`; pourquoi = "Une confirmation courte, avec les documents à préparer : l'étude sera plus précise.";
      corps = [`Je vous confirme notre rendez-vous d'aujourd'hui à ${hm(r.h)}.`, "Pour que l'étude soit précise, pourriez-vous préparer vos dernières factures de téléphone et d'internet, ainsi que le contrat du copieur ? Nous les lirons ensemble."]; }
    else if (fin && fin.x.prestataire === 'Nous') { const t = fin.x.type.toLowerCase(); objet = `Renouvellement de votre contrat ${t}`; pourquoi = 'Un client : on parle de ses besoins avant de parler du contrat.';
      corps = [`Votre contrat ${t} ${fin.mo < 0 ? 'est arrivé à échéance' : `arrive à échéance dans ${fin.mo} mois`}. Je vous propose de faire le point sur vos besoins pour le renouveler dans de bonnes conditions.`, 'Le matériel a évolué depuis votre dernier contrat : je peux vous montrer ce qui changerait pour vous, à loyer comparable.', 'Quel moment vous arrangerait ?']; }
    else if (fin && fin.mo >= 0) { const t = fin.x.type.toLowerCase(); objet = `Votre contrat ${t} : faisons le point avant l'échéance`; pourquoi = `Le bon moment : le contrat ${t} finit dans ${fin.mo} mois.`;
      corps = [`Votre contrat ${t} arrive à échéance ${fin.mo <= 1 ? 'le mois prochain' : `dans ${fin.mo} mois`}. C'est le bon moment pour comparer, sans engagement.`, "Je peux vous préparer une étude chiffrée à partir de vos dernières factures : vous verrez poste par poste ce que vous payez aujourd'hui et ce que vous paieriez avec nous.", `Avez-vous 20 minutes la semaine prochaine ? Je passe régulièrement à ${c.ville}.`]; }
    else { objet = 'Prise de contact'; pourquoi = 'Aucun contrat connu : un premier contact court, pour obtenir un rendez-vous.';
      corps = [`Je suis votre interlocuteur pour les copieurs, la téléphonie, internet et l'informatique autour de ${c.ville}.`, "J'accompagne déjà plusieurs structures voisines. Je vous propose 20 minutes pour faire le point sur vos contrats en cours.", 'Quel moment vous conviendrait ?']; }
    return { ...base, trace: [['compte', `${c.nom}, ${k ? k.nom : 'aucun contact'}`], ['analyse', (C.analyseDe(c).signaux[0] || { x: 'aucun signal récent' }).x]], blocs: [`<p>${esc(pourquoi)}</p>`, mailBloc(k, objet, corps)], suite: [['Prépare le rendez-vous', 'rdv', c.id]] };
  },
  mapa(id) { const c = C.compte(id || 'pierrefeuille'), m = D.marches.find(x => x.lie === c.id) || D.marches[1] || D.marches[0]; if (!m) return FLUX.libre(null, []);
    const j = m.limite.j, d = C.rel(m.limite);
    const jour = x => new Date(d.getTime() - x * 864e5).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    const jalons = [[j, 'Lire le règlement de la consultation, noter la date limite des questions'], [Math.max(1, j - 3), 'Visite : relever lignes, postes, débits, alarmes'], [Math.max(1, j - 5), 'Poser les questions écrites sur la plateforme'], [5, 'Chiffrer dans le simulateur, remplir le bordereau des prix'], [3, 'Faire relire le mémoire technique'], [1, "Déposer l'offre, garder l'accusé de réception"]].filter(([x], i, all) => i === 0 || x < all[0][0]);
    const doc = enregistrer('memoire-' + c.id, 'Mémoire technique : trame', 'Pour l\'acheteur, à compléter après la visite', () => papierMemoire(c, m));
    return { titre: `Appel d'offres : ${court(c.nom)}`, question: `Comment répondre au MAPA de ${court(c.nom)} ?`,
      trace: [['marche', `${m.source} : ${m.type}, ${m.estim}`], ['compte', `${c.nom}, ${c.contrats.length ? c.contrats.map(x => x.type.toLowerCase() + ' chez ' + x.prestataire).join(', ') : 'aucun contrat connu'}`], ['web', 'Règlement de la consultation et pièces demandées'], ['document', 'Trame du mémoire technique']],
      blocs: [`<p>Offre à déposer avant le <b>${C.fdate(d)}</b>, dans ${j} jours. Le plan, à rebours :</p>`,
        `<ol class="jalons">${jalons.map(([x, l], i) => `<li class="${i === 0 ? 'now' : ''}"><b>${i === 0 ? "Aujourd'hui" : 'J-' + x}</b><small>${i === 0 ? '' : jour(x)}</small><span>${esc(l)}</span></li>`).join('')}</ol>`,
        "<h4>Pièces à déposer</h4><ul class='checks'><li>Formulaires DC1 et DC2, ou le DUME</li><li>Mémoire technique</li><li>Bordereau des prix complété</li><li>Attestations fiscales et sociales, demandées au gagnant</li></ul>",
        '<p>Critères du règlement : valeur technique 60 %, prix 40 %. Le mémoire pèse plus que le prix : la trame suit les sous-critères.</p>',
        docCarte(doc)],
      suite: [['Prépare la visite', 'rdv', c.id]] };
  },
  analyse(id) { const c = C.compte(id || 'sivom'), a = C.analyseDe(c); S.ia[c.id] = 'done';
    return { titre: `Ce qu'on sait : ${court(c.nom)}`, question: `Que sait-on de ${court(c.nom)} ?`,
      trace: [['compte', c.nom], ['source', 'Annuaire des entreprises : identité, effectif'], ['source', 'BODACC : annonces légales'], ['source', 'Marchés publics attribués'], ['source', "Annuaire de l'administration"], ['web', 'Site web et presse locale']],
      blocs: [`<p class="verdict">${esc(a.verdict)}</p>`,
        `<div class="angles">${a.angles.map(([m, sc, x]) => `<div class="score" tabindex="0" data-tip="${esc(m)} : ${esc(x)}"><span class="met ${C.mc(m)}">${esc(m)}</span><div class="bar"><i class="${C.mc(m)}" style="width:${sc}%"></i></div><b>${sc}</b><small>${esc(x)}</small></div>`).join('')}</div>`,
        `<h4>Ce qui a bougé</h4><ul class="faits">${a.signaux.map(s => `<li>${esc(s.x)}<span class="src">${C.icon('globe')}${esc(s.src)}</span></li>`).join('')}</ul>`,
        `<div class="acts"><a class="btn" href="#" data-compte="${c.id}">${C.icon('portefeuille')}Ouvrir le compte</a></div>`],
      suite: [['Prépare le rendez-vous', 'rdv', c.id], ['Écris un premier mail', 'mail', c.id]] };
  },
  libre(_, pj) { return { titre: 'Nouvelle conversation', question: pj.join(', '), trace: pj.length ? [['pj', pj.join(', ')]] : [['comptes', 'tes comptes, tes fiches, tes simulations']],
    blocs: [pj.length ? `<p>J'ai bien reçu ${pj.map(esc).join(', ')}. Dans l'appli, je lis le document, je relève les montants et je les range dans le simulateur du bon compte.</p>`
      : "<p>Dans l'appli, je réponds à partir de tes comptes, de tes fiches, de tes simulations et des sources publiques, puis je rédige ce qu'il faut. Cette maquette ne contient que des réponses préparées : choisis-en une.</p>"],
    suite: SUGG().slice(0, 4).map(([f, , l, a]) => [l, f, a]) }; }
};
// Phrase libre : on devine la demande et le compte cité.
const router = v => { const s = v.toLowerCase(), c = C.mesComptes().find(x => s.includes(court(x.nom).toLowerCase()));
  if (/mapa|appel d.offres|march[ée] public|consultation/.test(s)) return ['mapa', c && D.marches.some(m => m.lie === c.id) ? c.id : 'pierrefeuille'];
  if (/relanc|qui appeler|priorit/.test(s) && !/mail|courriel/.test(s)) return ['relances'];
  if (/mail|courriel|écri|ecri/.test(s)) return ['mail', c ? c.id : 'hautesvallees'];
  if (/proposition|offre|devis/.test(s)) return ['prop', c ? c.id : 'valjoli'];
  if (/rendez|rdv|prépar|prepar|visite/.test(s)) return ['rdv', c ? c.id : 'valjoli'];
  if (c) return ['analyse', c.id];
  return ['libre'];
};

// ---------- Affichage ----------
const traceHTML = m => { const n = m.trace.length, k = m.done ? n : m.k, vus = m.trace.slice(0, Math.min(n, k + 1));
  return `<details class="trace" ${m.done ? '' : 'open'}><summary><span class="tr-ic">${m.trace.map(([o]) => C.icon(OUTIL[o][0])).join('')}</span><span>${m.done ? `${n} étape${n > 1 ? 's' : ''}` : 'En cours…'}</span></summary>
    <ol>${vus.map(([o, x], i) => `<li class="${i < k ? 'ok' : 'run'}"><span class="s">${i < k ? C.icon('check') : ''}</span><b>${OUTIL[o][1]}</b><small>${esc(x)}</small></li>`).join('')}</ol></details>`; };
const msgHTML = (m, i) => m.role === 'me'
  ? `<div class="msg me" id="m${i}"><div class="bub">${esc(m.texte)}${m.pj && m.pj.length ? `<div class="pjs">${m.pj.map(p => `<span class="pj">${C.icon('doc')}<span>${esc(p)}</span></span>`).join('')}</div>` : ''}</div></div>`
  : `<div class="msg ia" id="m${i}"><span class="ia-av" aria-hidden="true">${C.icon('assistant')}</span><div class="body">${traceHTML(m)}
    ${m.blocs.slice(0, m.done ? m.blocs.length : m.n).map(b => `<div class="blk">${b}</div>`).join('')}
    ${m.done && m.suite ? `<div class="suite">${m.suite.map(([l, f, a]) => `<button class="chip" data-ask="${f}"${a ? ` data-arg="${a}"` : ''}>${esc(l)}</button>`).join('')}</div>` : ''}</div></div>`;
const accueil = () => `<div class="as-hello"><span class="as-mark" aria-hidden="true">${C.icon('assistant')}</span><h1>Que prépare-t-on ?</h1><p>Il lit tes comptes, tes fiches et tes simulations, cherche dans les sources publiques et rédige tes documents.</p></div>
  <div class="sugg">${SUGG().map(([f, ic, l, a, s]) => `<button class="sg" data-ask="${f}"${a ? ` data-arg="${a}"` : ''}><span class="sg-ic">${C.icon(ic)}</span><span class="t"><b>${esc(l)}</b><small>${esc(s)}</small></span></button>`).join('')}</div>`;
const composer = () => `<form class="composer" id="askform">${S.offline ? `<div class="alerte warn">${C.icon('alerte')}<span>Hors-ligne : l'assistant a besoin du réseau. Le reste de Co'Pro marche sans.</span></div>` : ''}
  <div class="cbox">${S.chatPj.length ? `<div class="pjs">${S.chatPj.map((p, i) => `<span class="pj">${C.icon('doc')}<span>${esc(p)}</span><button type="button" data-pjx="${i}" aria-label="Retirer ${esc(p)}">${C.icon('x')}</button></span>`).join('')}</div>` : ''}
    <textarea id="askin" rows="1" placeholder="${S.chat.msgs.length ? 'Ta réponse ou une autre demande…' : 'Un compte, une offre, un mail à écrire…'}" aria-label="Message pour l'assistant"></textarea>
    <div class="cbar"><label class="btn ghost sm" for="askfile" tabindex="0">${C.icon('upload')}Joindre</label><input type="file" id="askfile" multiple hidden><span class="hint">Entrée pour envoyer, Maj + Entrée pour aller à la ligne</span><button class="btn pri ico send" type="submit" aria-label="Envoyer" ${S.offline ? 'disabled' : ''}>${C.icon('send')}</button></div></div>
  <p class="foot-note">L'assistant peut se tromper : relis avant d'envoyer à un client.</p></form>`;
const majComposer = () => { const f = C.$('#askform'); if (!f) return; const v = C.$('#askin').value; f.outerHTML = C.estDemo() ? composer() : composerProd(); const t = C.$('#askin'); t.value = v; t.focus(); };

// ---------- Avec les vraies données : l'assistant de Copro.ia (fonction serveur « assistant ») ----------
// Pièces jointes (PDF, photos) : déposées dans le stockage privé dès le choix (Copro.ia.joindre), citées dans le message.
const O = window.Outils;
const OUTILS_IA = { lire_tournee: ['tournee', 'Tournée'], creer_tournee: ['tournee', 'Tournée préparée'], planifier_rdv: ['cal', 'Rendez-vous'], creer_relance: ['refresh', 'Relance'],
  noter_echange: ['fiche', 'Échange noté'], ajouter_contact: ['user', 'Contact ajouté'], modifier_compte: ['portefeuille', 'Fiche modifiée'], chercher_comptes: ['search', 'Tes comptes'], lire_compte: ['portefeuille', 'Compte'], lire_simulation: ['simulateur', 'Simulation'],
  calculer_offre: ['euro', "Calcul de l'offre"], creer_document: ['doc', 'Document'], fiche_entreprise: ['entreprise', 'Annuaire des entreprises'],
  annonces_bodacc: ['globe', 'BODACC'], marches_publics: ['radar', 'Marchés publics'], annuaire_mairie: ['mairie', "Annuaire de l'administration"],
  population_commune: ['mairie', 'Données de la commune'], web_search: ['search', 'Recherche web'], web_fetch: ['globe', 'Page web'] };
const outilDe = n => (Object.prototype.hasOwnProperty.call(OUTILS_IA, n) ? OUTILS_IA[n] : ['globe', 'Outil']);
// conv : conversation affichée ; live : réponse en cours (texte et étapes pas encore dans l'historique) ; issue : dernier arrêt autre que « fin ».
const P = { uid: null, conv: null, live: null, ctrl: null, issue: null, brouillon: '', pjs: [], sugg: [], convs: [] };
const uid = () => { const s = window.Store, u = s && s.pret && s.mode === 'production' ? s.etat().utilisateur : null; return u ? u.id : null; };
const horsLigne = () => !!S.offline || navigator.onLine === false;
const msgsConv = () => (P.conv ? C.ia.messages(P.conv.id) : []);
const arreter = () => { if (P.ctrl) P.ctrl.abort(); };
const fermerConv = () => { arreter(); Object.assign(P, { conv: null, live: null, ctrl: null, issue: null }); };
// Données du poste effacées (ou démo remise à zéro) : la conversation affichée n'existe plus.
if (window.Store) window.Store.on('change', d => { if (d && d.table === '*' && d.origine === 'local') fermerConv(); });
const verifierUtilisateur = () => { const u = uid(); if (P.uid !== u) { fermerConv(); P.uid = u; P.brouillon = ''; P.pjs = []; } };
const rendreEcran = () => { if (location.hash === '#assistant') C.render(); };
const titreDe = v => { const t = v.replace(/\s+/g, ' ').trim(); return t.length > 60 ? t.slice(0, 58).replace(/\s+\S*$/, '') + '…' : t; };
const quand = s => { const d = O.lireDate(s), a = new Date(); if (!d) return '';
  return d.toDateString() === a.toDateString() ? `aujourd'hui, ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(d.getFullYear() !== a.getFullYear() ? { year: 'numeric' } : {}) }); };
const nf2 = n => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Suggestions tirées des données du jour : [icône, libellé, précision, demande envoyée].
const suggestions = () => { const l = [];
  try {
    const nom = id => { const c = C.compte(id); return c ? c.nom : ''; }, h = x => (typeof x === 'string' && /^\d{1,2}:\d{2}/.test(x) ? hm(x) : '');
    const r = (D.rdv || []).find(x => nom(x.compte));
    if (r) { const n = nom(r.compte), t = h(r.h); l.push(['cal', `Prépare mon rendez-vous${t ? ' de ' + t : ''} : ${court(n)}`, 'Questions, objections, fiche à imprimer', `Prépare mon rendez-vous${t ? ' de ' + t : ''} avec ${n} : ce qu'il faut savoir, les questions à poser, les objections probables, et une fiche de préparation à imprimer.`]); }
    l.push(['refresh', 'Quels comptes relancer cette semaine ?', "Relances, échéances, appels d'offres", "Quels comptes dois-je relancer cette semaine ? Classe-les du plus urgent au moins urgent, avec la raison pour chacun : relances prévues, contrats qui finissent bientôt, appels d'offres."]);
    const s = Object.keys(D.simu || {}).map(id => C.compte(id)).find(Boolean);
    if (s) l.push(['doc', `Rédige la proposition pour ${court(s.nom)}`, "À partir de la simulation, sans prix d'achat", `Rédige la proposition commerciale pour ${s.nom} à partir de sa dernière simulation, sans prix d'achat ni marge.`]);
    const m = (D.marches || []).find(x => x.lie && nom(x.lie));
    if (m) l.push(['radar', `Comment répondre au marché de ${court(nom(m.lie))} ?`, m.limite && Number.isFinite(m.limite.j) ? `Réponse dans ${m.limite.j} jours` : 'Plan de réponse', `Comment répondre à l'appel d'offres « ${m.titre} » de ${nom(m.lie)} ? Donne-moi le plan de réponse à rebours et les pièces à déposer.`]);
    const re = (D.relances || []).find(x => nom(x.compte));
    if (re) { const n = nom(re.compte), x = typeof re.x === 'string' ? re.x : ''; l.push(['mail', `Écris un mail de relance à ${court(n)}`, x ? x.slice(0, 70) : 'Court, pour obtenir un rendez-vous', `Écris un mail de relance à ${n}${x ? ` (motif : ${x})` : ''}, court, pour obtenir un rendez-vous.`]); }
    const c = (S.compte && C.compte(S.compte)) || C.mesComptes()[0];
    if (c) l.push(['globe', `Que sait-on de ${court(c.nom)} ?`, 'Sa fiche et les sources publiques', `Que sait-on de ${c.nom} ? Résume sa fiche, ses contrats et ce que disent les sources publiques, puis propose un angle d'attaque.`]);
    if (l.length < 4) l.push(['contrats', 'Quels contrats finissent dans les 6 mois ?', 'Chez tes comptes', 'Quels contrats de mes comptes finissent dans les 6 prochains mois ? Classe-les par date de fin.']);
  } catch (e) { console.error(e); }
  return l.slice(0, 6); };

const quotaHTML = () => {
  const mois = O.jourISO().slice(0, 7), c = C.ia.consommation(), l = window.Store.local.lire('ia_conso');
  const usd = c && c.mois === mois ? c.mois_usd : l && l.mois === mois ? Number(l.usd) || 0 : null;
  const plafond = c && c.plafond_usd > 0 ? c.plafond_usd : D.ia && Number(D.ia.budget) > 0 ? Number(D.ia.budget) : null;
  if (usd == null) return '';
  const pc = plafond ? Math.min(100, usd / plafond * 100) : null;
  return `<p class="iaquota${pc >= 90 ? ' haut' : ''}"><span>Assistant ce mois-ci : <b>${nf2(usd)} $</b>${plafond ? ` sur ${nf2(plafond)} $` : ''}</span>${pc != null ? `<span class="iabar" role="img" aria-label="${Math.round(pc)} % du plafond"><i style="width:${pc.toFixed(1)}%"></i></span>` : ''}</p>`; };

const accueilProd = () => { P.sugg = suggestions();
  return `<div class="as-hello"><span class="as-mark" aria-hidden="true">${C.icon('assistant')}</span><h1>Que prépare-t-on ?</h1><p>Il lit tes comptes, tes fiches et tes simulations, cherche dans les sources publiques et rédige tes documents.</p>${quotaHTML()}<p><button class="btn ghost sm" id="iaconvs">${C.icon('fiche')}Conversations précédentes</button></p></div>
  <div class="sugg">${P.sugg.map(([ic, l, s], i) => `<button class="sg" data-iap="${i}"><span class="sg-ic">${C.icon(ic)}</span><span class="t"><b>${esc(l)}</b><small>${esc(s)}</small></span></button>`).join('')}</div>`; };
// Pièces jointes du prochain message : envoi au stockage en cours (« envoi ») ou prêtes (« ok », bloc à citer).
const envoiPj = () => P.pjs.some(p => p.etat === 'envoi');
const pjsHTML = () => P.pjs.map((p, i) => `<span class="pj${p.etat === 'envoi' ? ' envoi' : ''}">${C.icon('doc')}<span>${esc(p.nom)}${p.etat === 'envoi' ? ' (envoi…)' : ''}</span><button type="button" data-iapjx="${i}" aria-label="Retirer ${esc(p.nom)}">${C.icon('x')}</button></span>`).join('');
const majPjs = () => { const z = C.$('#iapjs'); if (z) z.innerHTML = pjsHTML(); const b = C.$('#askform button.send[type=submit]'); if (b) b.disabled = horsLigne() || envoiPj(); };
const placePj = () => C.ia.PJ_PAR_CONV - (P.conv ? C.ia.nbPieces(P.conv.id) : 0) - P.pjs.length;
const joindreProd = fichiers => {
  const place = placePj();
  if (place <= 0) { C.toast(`${C.ia.PJ_PAR_CONV} pièces jointes au plus par conversation : commence-en une nouvelle`); return; }
  if (fichiers.length > place) C.toast(`Encore ${place} pièce${place > 1 ? 's' : ''} jointe${place > 1 ? 's' : ''} au plus dans cette conversation`);
  fichiers.slice(0, place).forEach(f => {
    const p = { nom: f.name || 'document', etat: 'envoi', bloc: null }; P.pjs.push(p);
    C.ia.joindre(f).then(b => { Object.assign(p, { bloc: b, nom: b.nom, etat: 'ok' }); if (!P.pjs.includes(p)) C.ia.oublierPieces([b.chemin]); },
      err => { const i = P.pjs.indexOf(p); if (i >= 0) P.pjs.splice(i, 1); C.toast(err.message || String(err)); }).finally(majPjs);
  });
  majPjs(); };
const retirerPj = i => { const p = P.pjs[i]; if (!p) return; P.pjs.splice(i, 1); if (p.bloc) C.ia.oublierPieces([p.bloc.chemin]); majPjs(); };
const ouvrirPiece = chemin => C.ia.lienPiece(chemin).then(u => { if (!u) throw new Error('lien indisponible'); return window.Natif.ouvrirLien(u); })
  .catch(err => C.toast(`Ouverture impossible : ${err.message || err}`));
const composerProd = () => { const off = horsLigne(), busy = !!P.live;
  return `<form class="composer" id="askform">${off ? `<div class="alerte warn">${C.icon('alerte')}<span>Hors-ligne : l'assistant a besoin d'internet. Le reste de Co'Pro marche sans.</span></div>` : ''}
  <div class="cbox"><div class="pjs" id="iapjs">${pjsHTML()}</div><textarea id="askin" rows="1" maxlength="20000" placeholder="${P.conv ? 'Ta réponse ou une autre demande…' : 'Un compte, une offre, un mail à écrire…'}" aria-label="Message pour l'assistant">${esc(P.brouillon)}</textarea>
    <div class="cbar"><label class="btn ghost sm" for="iafile" tabindex="0" title="PDF ou photo, 10 Mo au plus">${C.icon('upload')}Joindre</label><input type="file" id="iafile" multiple hidden accept="application/pdf,.pdf,image/*"><span class="hint">Entrée pour envoyer, Maj + Entrée pour aller à la ligne</span>${busy ? `<button class="btn ico send" type="button" id="iastop2" aria-label="Arrêter la réponse">${C.icon('x')}</button>` : `<button class="btn pri ico send" type="submit" aria-label="Envoyer" ${off || envoiPj() ? 'disabled' : ''}>${C.icon('send')}</button>`}</div></div>
  <p class="foot-note">L'assistant peut se tromper : relis avant d'envoyer à un client.</p></form>`; };

// Fil : historique (Copro.ia.tours) + réponse en cours.
const toursAffiches = () => {
  const t = C.ia.tours(msgsConv()), L = P.live;
  if (L) {
    const d = t[t.length - 1], texte = L.texte ? [{ type: 'texte', texte: L.texte }] : [];
    if (d && d.role === 'ia') Object.assign(d, { encours: true, etapes: d.etapes.concat(L.etapes), parts: d.parts.concat(texte), reflexion: [d.reflexion, L.reflexion].filter(Boolean).join('\n\n') });
    else t.push({ role: 'ia', encours: true, etapes: L.etapes.slice(), parts: texte, sources: [], reflexion: L.reflexion, repli: false });
  }
  return t; };
const traceProd = (etapes, enc) => { const n = etapes.length;
  return `<details class="trace"${enc ? ' open' : ''}><summary><span class="tr-ic">${[...new Set(etapes.map(x => outilDe(x.nom)[0]))].slice(0, 6).map(i => C.icon(i)).join('')}</span><span>${enc ? 'En cours…' : `${n} étape${n > 1 ? 's' : ''}`}</span></summary>
    <ol>${etapes.map(x => { const c = x.etat === 'ok' ? 'ok' : x.etat === 'erreur' ? 'err' : enc ? 'run' : '';
      return `<li class="${c}"><span class="s">${c === 'ok' ? C.icon('check') : c === 'err' ? C.icon('x') : ''}</span><b>${esc(outilDe(x.nom)[1])}</b><small>${esc(x.detail || (c === 'err' ? 'échec' : ''))}</small></li>`; }).join('')}</ol></details>`; };
const docCarteProd = d => { const x = (P.conv && C.ia.document(P.conv.id, d.id)) || d;
  return `<div class="docc"><span class="docp" aria-hidden="true"><i></i><i></i><i></i><i></i></span><div class="t"><b>${esc(x.titre)}</b><small>${esc(x.libelle || 'Document')}${x.compte ? ', ' + esc(x.compte.nom) : ''}, à relire avant envoi</small></div><button class="btn sm pri" data-iadoc="${esc(d.id)}">Ouvrir</button></div>`; };
const tourHTML = (m, i) => {
  if (m.role === 'me') return `<div class="msg me" id="m${i}"><div class="bub">${esc(m.texte)}${m.pj && m.pj.length ? `<div class="pjs">${m.pj.map(p => `<button type="button" class="pj" data-iapj="${esc(p.chemin)}" title="Ouvrir ${esc(p.nom)}">${C.icon('doc')}<span>${esc(p.nom)}</span></button>`).join('')}</div>` : ''}</div></div>`;
  const enc = !!m.encours, note = enc && P.live ? P.live.note || (!m.parts.length && !m.etapes.length ? 'Réflexion en cours…' : '') : '';
  return `<div class="msg ia${enc ? ' encours' : ''}" id="m${i}"${enc ? ' aria-busy="true"' : ''}><span class="ia-av" aria-hidden="true">${C.icon('assistant')}</span><div class="body">${m.etapes.length ? traceProd(m.etapes, enc) : ''}
    ${m.reflexion ? `<details class="iarefl"><summary>Réflexion</summary><p>${esc(m.reflexion)}</p></details>` : ''}
    ${m.parts.map(p => (p.type === 'document' ? `<div class="blk">${docCarteProd(p.doc)}</div>` : p.type === 'action' ? `<div class="blk">${actionCarte(p.action)}</div>` : `<div class="blk iamd">${C.ia.markdown(p.texte, m.sources)}</div>`)).join('')}
    ${note ? `<p class="iaattente">${esc(note)}</p>` : ''}${m.sources && m.sources.length ? C.ia.sources(m.sources) : ''}${m.repli ? '<p class="sub">Réponse du modèle de secours.</p>' : ''}
    ${enc ? `<div class="acts"><button class="btn sm" id="iastop">${C.icon('x')}Arrêter</button></div>` : ''}</div></div>`; };
const issueHTML = () => { const r = P.issue; if (!r || P.live) return '';
  const warn = ['interrompu', 'delai', 'max_tokens', 'refus'].includes(r.arret);
  const btn = r.reprise === 'reessayer' ? `<button class="btn sm" id="iaretry">${C.icon('refresh')}${r.arret === 'delai' ? 'Continuer' : 'Réessayer'}</button>` : r.reprise === 'suite' ? `<button class="btn sm" id="iasuite">${C.icon('fleche')}Demander la suite</button>` : '';
  return `<div class="alerte ${warn ? 'warn' : 'bad'} iaissue" role="alert">${C.icon('alerte')}<div><span>${esc(r.message || 'Erreur inattendue.')}</span>${btn ? `<div class="acts">${btn}</div>` : ''}</div></div>`; };
// Action faite par l'assistant (tournée, rendez-vous, relance, échange, contact, fiche) : ce qui a été fait, l'ouvrir, l'annuler.
const ACTION_IC = { tournee: ['tournee', 'Tournée'], rdv: ['cal', 'Rendez-vous'], relance: ['refresh', 'Relance'], echange: ['fiche', 'Échange noté'], contact: ['user', 'Contact'], compte: ['portefeuille', 'Fiche du compte'] };
const actionCarte = a => {
  const e = C.ia.etatAction(a.id), [ic, lib] = ACTION_IC[a.genre] || ['check', 'Action'], annulee = e === 'annulee';
  const ouvrir = a.genre === 'tournee' && a.date ? `<button class="btn sm" data-iatour="${esc(a.date)}">Ouvrir la tournée</button>` : a.compte_id && C.compte(a.compte_id) ? `<button class="btn sm" data-compte="${esc(a.compte_id)}">Ouvrir la fiche</button>` : '';
  return `<div class="iaact${annulee ? ' annulee' : ''}"><span class="iaact-ic" aria-hidden="true">${C.icon(annulee ? 'x' : ic)}</span><div class="t"><b>${esc(lib)}${annulee ? ' : annulé' : ''}</b><small>${esc(a.resume)}</small>
    ${!annulee && a.avertissements.length ? `<ul class="iaact-av">${a.avertissements.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
    <div class="acts">${annulee ? '' : ouvrir}${e === 'faite' ? `<button class="btn sm ghost" data-iaannule="${esc(a.id)}">Annuler</button>` : ''}</div></div>`; };
const annulerActionProd = async (id, btn) => {
  if (btn) btn.disabled = true;
  try { const ok = await C.ia.annulerAction(id); C.toast(ok ? 'Action annulée' : 'Déjà annulée'); rendreEcran(); }
  catch (e) { if (btn) btn.disabled = false; C.toast(e.message); } };
// Historique à droite (grand écran) : les conversations du poste, relues après chaque affichage. Renommer et supprimer : fenêtre « Conversations ».
const histHTML = () => { const l = P.convs || [], on = c => !!P.conv && P.conv.id === c.id;
  return `<aside class="as-hist" id="iahist" aria-label="Historique des conversations"><div class="bandh"><h2>Historique</h2><button class="btn sm" data-ianouv>${C.icon('ajout')}Nouvelle</button></div>
    ${l.length ? `<ul class="iaconvs">${l.slice(0, 80).map(c => `<li${on(c) ? ' class="on"' : ''}><button class="iaconv-o" data-iaouvre="${esc(c.id)}"${on(c) ? ' aria-current="true"' : ''}><b>${esc(c.titre)}</b><small>${esc(quand(c.maj_le))}</small></button></li>`).join('')}</ul>
    <button class="btn sm ghost as-gerer" data-iaconvl>Renommer ou supprimer</button>` : '<p class="empty">Tes conversations apparaîtront ici.</p>'}</aside>`; };
const avecHist = h => `<div class="as-grid">${h}${histHTML()}</div>`;
let histEnCours = null;
const majHist = () => { if (histEnCours || !C.ia || !C.ia.actif()) return;
  histEnCours = C.ia.conversations().then(l => { const avant = JSON.stringify(P.convs || null); P.convs = l; const el = C.$('#iahist'); if (el && JSON.stringify(l) !== avant) el.outerHTML = histHTML(); })
    .catch(() => null).finally(() => { histEnCours = null; }); };
const rendreProd = () => {
  verifierUtilisateur();
  if (!C.ia || !C.ia.actif()) return `<div class="head"><div><h1>Assistant</h1></div></div><section class="card"><p class="empty">L'assistant démarre avec tes données : patiente un instant.</p></section>`;
  setTimeout(majHist, 0);
  if (!P.conv) return avecHist(`<div class="as vide">${accueilProd()}${composerProd()}<p class="sr" id="askstatus" aria-live="polite"></p></div>`);
  return avecHist(`<div class="as"><div class="head as-head"><div><h1>${esc(P.conv.titre)}</h1>${quotaHTML()}</div><div class="acts"><button class="btn" id="iaconvs">${C.icon('fiche')}Conversations</button><button class="btn" id="iaconvnew">${C.icon('ajout')}Nouvelle conversation</button></div></div>
    <div class="thread" id="iafil">${toursAffiches().map(tourHTML).join('')}</div>${issueHTML()}${composerProd()}<p class="sr" id="askstatus" aria-live="polite"></p></div>`); };
// Pendant la réponse, seul le dernier message change (au plus une fois par image).
let image = 0;
const majFil = () => { image = 0; const el = C.$('#iafil'); if (!el) return;
  const doc = document.documentElement, bas = innerHeight + scrollY >= doc.scrollHeight - 48, t = toursAffiches();
  if (el.children.length === t.length && el.lastElementChild) {
    const der = el.lastElementChild, ouverts = [...der.querySelectorAll('details')].map(x => x.open);
    der.outerHTML = tourHTML(t[t.length - 1], t.length - 1);
    [...el.lastElementChild.querySelectorAll('details')].forEach((x, i) => { if (ouverts[i] !== undefined) x.open = ouverts[i]; });
  } else el.innerHTML = t.map(tourHTML).join('');
  if (bas) window.scrollTo(0, doc.scrollHeight); };
const planifier = () => { if (!image) image = requestAnimationFrame(majFil); };

const majConso = () => { const c = C.ia.consommation(); if (!c) return; const l = window.Store.local.lire('ia_conso');
  if (!l || l.mois !== c.mois || Number(l.usd) !== c.mois_usd) window.Store.local.ecrire('ia_conso', { mois: c.mois, usd: c.mois_usd }).catch(() => {}); };
// Une demande : envoi ou reprise, avec l'affichage au fil de l'eau.
const tourner = async lancerTour => {
  const conv = P.conv, ctrl = new AbortController(), live = { etapes: [], texte: '', reflexion: '', note: '' };
  Object.assign(P, { ctrl, live, issue: null }); rendreEcran();
  const surEv = (type, d) => {
    if (P.live !== live) return;
    d = d && typeof d === 'object' ? d : {};
    if (type === 'texte' && typeof d.texte === 'string') { live.texte += d.texte; live.note = ''; }
    else if (type === 'reflexion' && typeof d.texte === 'string') live.reflexion += d.texte;
    else if (type === 'outil' && d.client) live.note = d.etat === 'en_cours' ? `${outilDe(d.nom)[1]}…` : '';
    else if (type === 'outil') {
      if (d.etat === 'en_cours') live.etapes.push({ nom: String(d.nom || ''), detail: '', etat: 'attente' });
      else { const x = live.etapes.filter(e => e.nom === d.nom && e.etat === 'attente').pop(); if (x) x.etat = d.etat === 'erreur' ? 'erreur' : 'ok'; }
    } else if (type === 'historique') Object.assign(live, { texte: '', reflexion: '', etapes: [] });
    else if (type === 'relance') live.note = 'La réponse est longue : elle continue…';
    else if (type === 'repli') live.note = 'Modèle principal indisponible : le modèle de secours prend le relais.';
    else return;
    planifier();
  };
  let r;
  try { r = await lancerTour(surEv, ctrl.signal); } catch (e) { console.error(e); r = { arret: 'erreur', message: e.message, reprise: null }; }
  if (P.live !== live) return; // conversation quittée entre-temps
  Object.assign(P, { ctrl: null, live: null, issue: r.arret === 'fin' ? null : r });
  if (r.arret === 'refus' && r.texte && !P.brouillon) P.brouillon = r.texte;
  if (r.arret === 'refus' && r.pieces && r.pieces.length && !P.pjs.length) P.pjs = r.pieces.map(p => ({ nom: p.nom, etat: 'ok', bloc: { type: 'piece_jointe', chemin: p.chemin, nom: p.nom } }));
  majConso(); rendreEcran();
  const s = C.$('#askstatus'); if (s) s.textContent = r.arret === 'fin' ? "Réponse de l'assistant prête" : r.message || '';
};
const envoyerProd = async (texte, opts = {}) => {
  const el = C.$('#askin'), v = String(texte != null ? texte : el ? el.value : '').trim();
  const pjs = texte == null ? P.pjs.filter(p => p.etat === 'ok') : []; // pièces jointes : seulement avec la saisie
  if (!v && !pjs.length) { if (el) el.focus(); return; }
  if (P.live) { C.toast("Attends la fin de la réponse, ou arrête-la"); return; }
  if (horsLigne()) { C.toast("Hors-ligne : l'assistant a besoin d'internet"); return; }
  if (texte == null && envoiPj()) { C.toast("Attends la fin de l'envoi des pièces jointes"); return; }
  if (placePj() < 0) { C.toast(`${C.ia.PJ_PAR_CONV} pièces jointes au plus par conversation : commence-en une nouvelle`); return; }
  try { if (!P.conv) P.conv = await C.ia.creer({ titre: titreDe(v || pjs.map(p => p.nom).join(', ')), compte_id: opts.compte_id || null }); } catch (e) { C.toast(e.message); return; }
  if (texte == null) { P.brouillon = ''; P.pjs = []; }
  const id = P.conv.id, contenu = pjs.length ? [...pjs.map(p => p.bloc), ...(v ? [{ type: 'text', text: v }] : [])] : v;
  await tourner((surEvenement, signal) => C.ia.envoyer(id, contenu, { surEvenement, signal }));
};
const reprendreProd = () => { if (!P.conv || P.live) return; const id = P.conv.id; tourner((surEvenement, signal) => C.ia.reprendre(id, { surEvenement, signal })); };
const ouvrirConv = async id => {
  try {
    const c = (await C.ia.conversations()).find(x => x.id === id); if (!c) { C.toast('Conversation introuvable'); return; }
    fermerConv(); await C.ia.charger(id); P.conv = c;
    if (C.ia.peutReprendre(id)) P.issue = { arret: 'erreur', message: "La dernière demande est restée sans réponse.", reprise: 'reessayer' };
    C.close(); rendreEcran();
  } catch (e) { console.error(e); C.toast(e.message); } };

// Conversations gardées sur ce poste : ouvrir, renommer, supprimer (avec confirmation).
const convsHTML = (edit, conf) => { const l = P.convs;
  return `<h2>Conversations</h2><p class="sub">Gardées sur ce poste uniquement, jamais envoyées à l'équipe.</p>
  ${l.length ? `<ul class="iaconvs">${l.map(c => `<li${P.conv && P.conv.id === c.id ? ' class="on"' : ''}>${edit === c.id
    ? `<form class="iaren" id="iarenform" data-id="${esc(c.id)}"><input id="iarenin" value="${esc(c.titre)}" maxlength="120" aria-label="Nouveau titre"><button class="btn sm pri" type="submit">Enregistrer</button><button class="btn sm" type="button" data-iaconvl>Annuler</button></form>`
    : conf === c.id
    ? `<span class="t"><b>Supprimer « ${esc(c.titre)} » ?</b><small>Ses messages seront effacés de ce poste.</small></span><span class="acts"><button class="btn sm iadanger" data-iasupok="${esc(c.id)}">Supprimer</button><button class="btn sm" data-iaconvl>Annuler</button></span>`
    : `<button class="iaconv-o" data-iaouvre="${esc(c.id)}"><b>${esc(c.titre)}</b><small>${esc(quand(c.maj_le))}</small></button><span class="acts"><button class="btn sm ghost" data-iaren="${esc(c.id)}">Renommer</button><button class="btn sm ghost ico" data-iasup="${esc(c.id)}" aria-label="Supprimer ${esc(c.titre)}">${C.icon('trash')}</button></span>`}</li>`).join('')}</ul>`
    : '<p class="empty">Aucune conversation pour l\'instant.</p>'}
  <div class="acts mt2"><button class="btn pri" data-ianouv>${C.icon('ajout')}Nouvelle conversation</button><button class="btn" data-close>Fermer</button></div>`; };
const listeConvs = async (edit, conf) => { try { P.convs = await C.ia.conversations(); C.modal(convsHTML(edit, conf)); if (edit) { const i = C.$('#iarenin'); if (i) { i.focus(); i.select(); } } } catch (e) { C.toast(e.message); } };

// Documents préparés par l'assistant : aperçu imprimable, export, modification (gardée pour la session).
const ouvrirDocProd = (docId, edition) => {
  const d = P.conv && C.ia.document(P.conv.id, docId); if (!d) { C.toast('Document introuvable'); return; }
  if (edition) {
    C.modal(`<h2>Modifier le document</h2><p class="sub">Tes modifications restent jusqu'à la fermeture de Co'Pro : exporte le document pour le garder.</p>
      <form id="iadocform" class="iadocform" data-id="${esc(docId)}"><label>Titre<input id="iadoct" value="${esc(d.titre)}" maxlength="200"></label>${d.sections.map((s, i) => `<fieldset><label>Section ${i + 1}<input data-iast="${i}" value="${esc(s.titre)}" maxlength="200"></label><textarea data-iasc="${i}" rows="8" maxlength="20000" aria-label="Texte de la section ${i + 1}">${esc(s.contenu)}</textarea></fieldset>`).join('')}
      <div class="acts"><button class="btn pri" type="submit">Enregistrer</button><button class="btn" type="button" data-iadoc="${esc(docId)}">Annuler</button></div></form>`, true);
    return; }
  C.modal(`<h2>${esc(d.titre)}</h2><p class="sub">${esc(d.libelle)}${d.compte ? ', ' + esc(d.compte.nom) : ''}${d.modifie ? ', modifié' : ''}</p>
    ${d.avertissements.map(a => `<div class="alerte warn">${C.icon('alerte')}<span>${esc(a)}</span></div>`).join('')}${C.ia.rendreDocument(d)}
    <div class="acts" data-iadocid="${esc(docId)}"><button class="btn pri" id="iaimprimer">${C.icon('print')}Imprimer ou PDF</button><button class="btn" data-iaexp="docx">${C.icon('doc')}Exporter en Word</button><button class="btn" data-iaexp="md">Markdown</button><button class="btn" data-iacopie>${C.icon('copy')}Copier le texte</button>${d.mailto ? `<button class="btn" data-iamail>${C.icon('mail')}Ouvrir dans ma messagerie</button>` : ''}<button class="btn" data-iaedit="${esc(docId)}">Modifier</button><button class="btn" data-close>Fermer</button></div>`, true); };
const docOuvert = t => { const b = t.closest('[data-iadocid]'); return b && P.conv ? C.ia.document(P.conv.id, b.dataset.iadocid) : null; };
const copier = (texte, ok) => { try { navigator.clipboard.writeText(texte).then(() => C.toast(ok), () => C.toast("La copie n'est pas autorisée ici")); } catch (e) { C.toast("La copie n'est pas autorisée ici"); } };

// Depuis l'analyse d'un compte (« Préparer le RDV ») ou une autre page : une nouvelle conversation part avec la demande.
const apresProd = () => {
  if (S.askPrompt) { const f = S.askPrompt, c = S.compte && C.compte(S.compte); S.askPrompt = null;
    if (f === 'rdv' && c && C.ia && C.ia.actif()) { const r = (D.rdv || []).find(x => x.compte === c.id), t = r && typeof r.h === 'string' && /^\d{1,2}:\d{2}/.test(r.h) ? ` de ${hm(r.h)}` : '';
      fermerConv(); envoyerProd(`Prépare mon rendez-vous${t} avec ${c.nom} : ce qu'il faut savoir, les questions à poser, les objections probables, et une fiche de préparation à imprimer.`, { compte_id: c.id }); return; } }
  const t = C.$('#askin');
  // Suit la fin du fil à l'ouverture, ou si on y était déjà ; sinon la lecture n'est pas dérangée.
  if (P.conv && (!C.memeEcran || C.etaitEnBas)) window.scrollTo(0, document.documentElement.scrollHeight);
  if (t && t.value) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 220) + 'px'; }
  if (t && matchMedia('(pointer: fine)').matches) t.focus({ preventScroll: true });
};

C.screens.assistant = { render() {
  if (!C.estDemo()) return rendreProd();
  const vide = !S.chat.msgs.length;
  return `<div class="as${vide ? ' vide' : ''}">${vide ? accueil() : `<div class="head as-head"><div><h1>${esc(S.chat.titre)}</h1></div><div class="acts"><button class="btn" id="asknew">${C.icon('ajout')}Nouvelle conversation</button></div></div>
    <div class="thread">${S.chat.msgs.map(msgHTML).join('')}</div>`}${composer()}<p class="sr" id="askstatus" aria-live="polite"></p></div>`;
}, after() {
  if (!C.estDemo()) { apresProd(); return; }
  if (S.askPrompt) { const f = S.askPrompt; S.askPrompt = null; lancer(f, S.compte); return; }
  if (S.chat.msgs.length && (!C.memeEcran || C.etaitEnBas)) window.scrollTo(0, document.documentElement.scrollHeight);
  if (matchMedia('(pointer: fine)').matches) { const t = C.$('#askin'); if (t) t.focus({ preventScroll: true }); }
} };

// ---------- Déroulé d'une réponse : étapes, puis blocs ----------
const statut = () => { const s = C.$('#askstatus'); if (s) s.textContent = "Réponse de l'assistant prête"; };
const avancer = m => {
  const pas = () => {
    const i = S.chat.msgs.indexOf(m); if (i < 0) return;
    if (location.hash !== '#assistant') { m.done = true; return; }
    const doc = document.documentElement, bas = innerHeight + scrollY >= doc.scrollHeight - 48;
    if (m.k < m.trace.length) m.k++; else if (m.n < m.blocs.length) m.n++; else m.done = true;
    const el = C.$('#m' + i); if (el) el.outerHTML = msgHTML(m, i);
    if (bas) window.scrollTo(0, doc.scrollHeight);
    if (m.done) statut(); else setTimeout(pas, m.k < m.trace.length ? 450 : 200);
  };
  setTimeout(pas, 300);
};
const lancer = (f, arg, texte) => {
  if (!C.estDemo()) return;
  if (S.offline) { C.toast("Hors-ligne : l'assistant a besoin du réseau"); return; }
  const pj = S.chatPj; S.chatPj = [];
  const r = (FLUX[f] || FLUX.libre)(arg, pj);
  S.chat.msgs.push({ role: 'me', texte: texte || r.question, pj });
  if (!S.chat.titre || S.chat.titre === 'Nouvelle conversation') S.chat.titre = r.titre;
  const m = { role: 'ia', trace: r.trace, blocs: r.blocs, suite: r.suite, k: 0, n: 0, done: !anime() };
  S.chat.msgs.push(m); C.render();
  if (m.done) statut(); else avancer(m);
};
const envoyer = () => { const el = C.$('#askin'); if (!el) return; const v = el.value.trim(); if (!v && !S.chatPj.length) { el.focus(); return; } const [f, a] = v ? router(v) : ['libre']; lancer(f, a, v); };
const ouvrirDoc = id => { const d = S.chatDocs[id];
  C.modal(`<h2>${esc(d.titre)}</h2><p class="sub">${esc(d.sous)}</p>${d.html()}<div class="acts"><button class="btn pri" id="lancerimpression">${C.icon('print')}Imprimer ou PDF</button><button class="btn" id="exportword">${C.icon('doc')}Exporter en Word</button><button class="btn" data-close>Fermer</button></div>`, true); };

document.addEventListener('click', e => {
  const t = e.target.closest('button,a'); if (!t) return;
  if (t.dataset.ask) { e.preventDefault(); lancer(t.dataset.ask, t.dataset.arg, t.classList.contains('sg') ? t.querySelector('b').textContent : t.classList.contains('chip') ? t.textContent.trim() : ''); }
  if (t.dataset.doc) ouvrirDoc(t.dataset.doc);
  if (t.dataset.sim) { S.simCompte = t.dataset.sim; C.go('simulateur'); }
  if (t.id === 'asknew') { S.chat = { msgs: [], titre: '' }; C.render(); }
  if (t.dataset.pjx !== undefined) { S.chatPj.splice(+t.dataset.pjx, 1); majComposer(); }
  if (t.id === 'exportword') C.toast("Dans l'appli : le document s'enregistre en Word pour être retouché");
  if (t.hasAttribute('data-messagerie')) C.toast("Dans l'appli : le brouillon s'ouvre dans ta messagerie, prêt à partir");
  if (t.hasAttribute('data-copier')) { const m = t.closest('.mail'), txt = `Objet : ${m.querySelector('.obj-m').textContent}\n\n${[...m.querySelectorAll('.mail-b p')].map(p => p.innerText).join('\n\n')}`;
    const ok = () => C.toast('Mail copié'), ko = () => C.toast("La copie n'est pas autorisée dans cet aperçu");
    try { navigator.clipboard.writeText(txt).then(ok, ko); } catch (err) { ko(); } }
  if (t.id === 'sync' && location.hash === '#assistant') majComposer();
});

// ---------- Actions de l'écran avec les vraies données ----------
const supprimerConv = async id => {
  try {
    if (P.conv && P.conv.id === id) fermerConv();
    for (let i = 0; ; i++) { try { await C.ia.supprimer(id); break; } catch (e) { if (e.code !== 'occupe' || i > 20) throw e; await O.attendre(100); } }
    C.toast('Conversation supprimée'); await listeConvs(); rendreEcran();
  } catch (e) { C.toast(e.message); } };
const renommerConv = async (id, titre) => { try { const n = await C.ia.renommer(id, titre); if (P.conv && P.conv.id === id) P.conv = n; await listeConvs(); rendreEcran(); } catch (e) { C.toast(e.message); } };
const enregistrerDoc = f => { const id = f.dataset.id, d = P.conv && C.ia.document(P.conv.id, id); if (!d) return;
  const champ = s => { const x = f.querySelector(s); return x ? x.value : ''; };
  C.ia.modifierDocument(id, { titre: champ('#iadoct').trim() || d.titre, sections: d.sections.map((s, i) => ({ titre: champ(`[data-iast="${i}"]`), contenu: champ(`[data-iasc="${i}"]`) })) });
  ouvrirDocProd(id); const fil = C.$('#iafil'); if (fil) fil.innerHTML = toursAffiches().map(tourHTML).join(''); };
document.addEventListener('click', e => {
  if (C.estDemo() || !C.ia) return;
  const t = e.target.closest('button,a'); if (!t) return;
  const d = t.dataset;
  if (d.iap !== undefined) { const s = P.sugg[+d.iap]; if (s) envoyerProd(s[3]); }
  else if (d.iatour) { if (C.tournee) C.tournee.ouvrirJour(d.iatour); }
  else if (d.iaannule) annulerActionProd(d.iaannule, t);
  else if (t.id === 'iastop' || t.id === 'iastop2') arreter();
  else if (t.id === 'iaretry') reprendreProd();
  else if (t.id === 'iasuite') envoyerProd("Continue ta réponse là où elle s'est arrêtée.");
  else if (t.id === 'iaconvs' || d.iaconvl !== undefined) listeConvs();
  else if (t.id === 'iaconvnew' || d.ianouv !== undefined) { fermerConv(); C.close(); rendreEcran(); }
  else if (d.iaouvre) ouvrirConv(d.iaouvre);
  else if (d.iaren) listeConvs(d.iaren);
  else if (d.iasup) listeConvs(null, d.iasup);
  else if (d.iasupok) supprimerConv(d.iasupok);
  else if (d.iadoc) ouvrirDocProd(d.iadoc);
  else if (d.iapj) ouvrirPiece(d.iapj);
  else if (d.iapjx !== undefined) retirerPj(+d.iapjx);
  else if (d.iaedit) ouvrirDocProd(d.iaedit, true);
  else if (t.id === 'iaimprimer') Promise.resolve(window.Natif.imprimer()).catch(err => C.toast(`Impression impossible : ${err.message || err}`));
  else if (d.iaexp) { const x = docOuvert(t); if (x) C.ia.exporter(x, d.iaexp).then(ch => { if (ch) C.toast('Document enregistré'); }, err => C.toast(`Export impossible : ${err.message || err}`)); }
  else if (d.iacopie !== undefined) { const x = docOuvert(t); if (x) copier(C.ia.texteDocument(x), 'Texte du document copié'); }
  else if (d.iamail !== undefined) { const x = docOuvert(t); if (x && x.mailto) window.Natif.ouvrirLien(x.mailto); }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'askform') { if (C.estDemo()) envoyer(); else envoyerProd(); }
  else if (e.target.id === 'iarenform') renommerConv(e.target.dataset.id, (C.$('#iarenin') || {}).value || '');
  else if (e.target.id === 'iadocform') enregistrerDoc(e.target);
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'askin' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (C.estDemo()) envoyer(); else envoyerProd(); }
  if (e.target.id === 'askin' && e.key === 'Escape' && P.live && !C.estDemo()) { e.preventDefault(); arreter(); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('label[for=askfile],label[for=iafile]')) { e.preventDefault(); const x = C.$('#' + e.target.htmlFor); if (x) x.click(); }
});
document.addEventListener('input', e => { if (e.target.id === 'askin') { const t = e.target; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 220) + 'px'; if (!C.estDemo()) P.brouillon = t.value; } });
document.addEventListener('change', e => {
  if (e.target.id === 'askfile' && e.target.files.length) { S.chatPj.push(...[...e.target.files].map(f => f.name)); majComposer(); }
  if (e.target.id === 'iafile' && e.target.files.length && !C.estDemo()) { joindreProd([...e.target.files]); e.target.value = ''; }
});
}
