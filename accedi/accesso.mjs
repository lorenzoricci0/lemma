export function mountLogin({client, navigate, siteURL, safeDestination, signal}) {
  const $ = id => document.getElementById(id);
  const destination = safeDestination(new URLSearchParams(location.search).get('next') || siteURL('index.html'));
  if (client.authenticated) { navigate(destination, {replace: true}); return; }
  $('login-button').disabled = !client.configured;
  if (!client.configured) $('login-status').textContent = 'Il sito non è ancora collegato al repository. La configurazione verrà compilata alla prima pubblicazione su GitHub Pages.';
  $('login-form').addEventListener('submit', async event => {
    event.preventDefault(); $('login-button').disabled = true; $('login-status').textContent = 'Verifica dell’accesso…';
    const input = $('key');
    try {
      await client.login(input.value); input.value = '';
      if (!signal.aborted) navigate(destination, {replace: true});
    } catch (error) {
      if (signal.aborted) return;
      $('login-status').textContent = error.message; $('login-button').disabled = false;
    }
  }, {signal});
}
