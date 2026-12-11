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
    nav.append(link('Raccolta', siteURL('admin/')));
    if (identifier !== 'home') nav.append(link('Gestisci pagina', editURL));
    const logout = document.createElement('button'); logout.type = 'button'; logout.textContent = 'Esci';
    logout.addEventListener('click', () => { client.logout(); navigate(siteURL('index.html'), {replace: true}); });
    nav.append(logout);
  }
  document.querySelector('main').prepend(nav);
}
