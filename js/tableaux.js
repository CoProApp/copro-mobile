// Tableaux « empilés » sur téléphone : chaque cellule reçoit le titre de sa colonne (data-l),
// affiché devant la valeur quand le tableau passe en une colonne (classe .stack).
{
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c;
    while ((p = p.previousElementSibling)) i += p.colSpan;
    const tete = c.closest('table').rows[0].cells[i];
    c.dataset.l = tete ? tete.textContent : '';
  }
}).observe(document, { childList: true, subtree: true });
}
