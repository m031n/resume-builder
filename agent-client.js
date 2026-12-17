const pairingKey = 'resume-builder:agent-pairing';
const validCode = (code) => /^[a-f0-9]{64}$/.test(code ?? '');

export function pendingAgentPairing() {
  const url = new URL(location.href);
  const code = new URLSearchParams(url.hash.slice(1)).get('agent-pairing');
  if (code !== null) {
    url.hash = '';
    history.replaceState(null, '', url);
    if (validCode(code)) {
      try { sessionStorage.setItem(pairingKey, code); } catch { /* The current page can still pair. */ }
      return code;
    }
  }
  try { return sessionStorage.getItem(pairingKey); } catch { return null; }
}

export function connectAgentAccess(account, pairing) {
  const dialog = document.getElementById('agent-access');
  const message = dialog.querySelector('[role="status"]');
  const allow = dialog.querySelector('[data-agent="allow"]');
  const revoke = dialog.querySelector('[data-agent="revoke"]');
  let busy = false;
  let active;

  function showActions() {
    allow.hidden = !pairing;
    revoke.hidden = !active;
    allow.disabled = busy || active === undefined;
    revoke.disabled = busy;
  }

  async function update(method) {
    if (busy) return;
    busy = true;
    showActions();
    try {
      const response = await fetch('/api/agent-access', {
        method, cache: 'no-store', headers: { 'X-Resume-Account': account },
        body: method === 'POST' ? pairing : undefined,
      });
      if (response.status === 401) throw new Error('Sign in again to manage agent access.');
      if (response.status === 409) throw new Error('This pairing link has already been used or the signed-in account changed.');
      if (!response.ok) throw new Error('Agent access is temporarily unavailable. Try again.');
      ({ active } = await response.json());
      if (method === 'POST') {
        pairing = null;
        try { sessionStorage.removeItem(pairingKey); } catch { /* Access was granted on the server. */ }
        message.textContent = 'Agent access enabled. You can close this page.';
      } else if (method === 'DELETE') {
        message.textContent = 'Agent access revoked.';
      } else if (pairing) {
        message.textContent = active
          ? 'Allowing this agent replaces your current agent access.'
          : 'Allow access only if you opened the pairing link from your agent.';
      } else {
        message.textContent = active ? 'Agent access is active.' : 'Use a pairing link from your agent to enable access.';
      }
    } catch (error) {
      message.textContent = error.message || 'Agent access is temporarily unavailable. Try again.';
    } finally {
      busy = false;
      showActions();
    }
  }

  allow.addEventListener('click', () => update('POST'));
  revoke.addEventListener('click', () => update('DELETE'));

  function open() {
    message.textContent = 'Checking agent access…';
    dialog.showModal();
    update('GET');
  }
  if (pairing) open();
  return open;
}
