export function mountReader({client, navigate, siteURL}) {
  const identifier = document.body.dataset.documentId;
  if (!identifier) return;
  const destination = location.href;
  const editURL = siteURL('admin/?id=' + encodeURIComponent(identifier));
  function link(label, url) {
    const anchor = document.createElement('a'); anchor.textContent = label; anchor.href = url; return anchor;
  }
  const nav = document.createElement('nav');
  nav.className = 'wiki-tools'; nav.setAttribute('aria-label', 'Gestione della pagina');
  if (!client.authenticated) nav.append(link('Accedi', siteURL('accedi/?next=' + encodeURIComponent(destination))));
  else {
    nav.append(link('Nuovo articolo', siteURL('admin/?new=article')), link('Modifica', editURL));
    const logout = document.createElement('button'); logout.type = 'button'; logout.textContent = 'Esci';
    logout.addEventListener('click', () => { client.logout(); navigate(location.href, {replace: true}); });
    nav.append(logout);
    for (const heading of document.querySelectorAll('article h2[id], article h3[id]')) {
      const edit = link('modifica', editURL + '&section=' + encodeURIComponent(heading.id));
      edit.className = 'section-edit'; edit.setAttribute('aria-label', 'Modifica la sezione ' + heading.textContent); heading.append(edit);
    }
  }
  document.querySelector('main').prepend(nav);
}
