// Version téléphone : installe le service worker (appli disponible sans réseau), demande au système
// de garder les données de l'appli, et prévient quand une nouvelle version est installée.
{
if ('serviceWorker' in navigator) {
  const avait = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Mode hors connexion indisponible', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (avait && window.Copro && window.Copro.toast) window.Copro.toast("Nouvelle version de Co'Pro installée : elle s'ouvre au prochain lancement");
  });
}
// Sans ce réglage, le navigateur peut effacer les données d'un site quand la place manque.
if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
}
