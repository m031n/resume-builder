const endpoint = '/api/workspace';
const saveDelay = 200;
const saveTimeout = 8_000;
const retryDelays = [2_000, 5_000, 15_000, 30_000];

function recoverDraft(remote, draft) {
  if (!remote || JSON.stringify(remote) === JSON.stringify(draft)) return draft;
  const versions = [...remote.versions];
  let active = remote.active;
  for (const local of draft.versions) {
    const saved = remote.versions.find((version) => version.id === local.id);
    if (JSON.stringify(saved) === JSON.stringify(local)) continue;
    const id = `v${crypto.randomUUID()}`;
    versions.push({ ...local, id, name: `${local.name} (recovered)` });
    if (local.id === draft.active) active = id;
  }
  return { active, versions };
}

export async function connectWorkspace(status) {
  const response = await fetch(endpoint, { cache: 'no-store' });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Workspace unavailable');

  const { account, revision: openedRevision, workspace, importLegacy } = await response.json();
  if (typeof account !== 'string' || !account ||
      typeof openedRevision !== 'string' || !openedRevision) throw new Error('Invalid workspace response');
  const accountHeader = { 'X-Resume-Account': account };
  const draftPrefix = `resume-builder:draft:${account}`;
  const draftKey = `${draftPrefix}:${crypto.randomUUID()}`;
  const drafts = new Map();
  let snapshot = workspace;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== draftPrefix && !key?.startsWith(`${draftPrefix}:`)) continue;
      const raw = localStorage.getItem(key);
      let draft;
      try { draft = JSON.parse(raw); } catch { continue; }
      if (!Array.isArray(draft?.workspace?.versions)) continue;
      snapshot = !drafts.size && draft.revision === openedRevision ? draft.workspace : recoverDraft(snapshot, draft.workspace);
      drafts.set(key, raw);
    }
  } catch { /* Local storage may be unavailable. */ }
  let revision = openedRevision;
  let pending = null;
  let inFlight = null;
  let timer;
  let retries = 0;

  function rememberDraft() {
    try { localStorage.setItem(draftKey, JSON.stringify({ ...pending, revision })); } catch { /* The cloud write can still succeed. */ }
  }

  function save(next) {
    pending = { id: crypto.randomUUID(), workspace: next };
    retries = 0;
    rememberDraft();
    status('Saving…');
    clearTimeout(timer);
    timer = setTimeout(flush, saveDelay);
  }

  function retrySave() {
    const delay = retryDelays[retries++];
    if (delay === undefined) {
      status('Cloud save pending. Use File → Save to account to retry.');
      return;
    }
    status('Cloud save pending. Retrying…');
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  async function send(change, keepalive) {
    try {
      const body = JSON.stringify(change.workspace);
      const result = await fetch(endpoint, {
        method: 'PUT', headers: { ...accountHeader, 'Content-Type': 'application/json', 'If-Match': revision },
        signal: AbortSignal.timeout(saveTimeout),
        body, keepalive: keepalive && new Blob([body]).size < 60_000,
      });
      if (result.status === 412) { status('Workspace changed elsewhere. Reload to recover your edits.'); return false; }
      if (result.status === 413) { status('Workspace is too large. Export a backup or remove a version.'); return false; }
      if (result.status === 401 || result.status === 409) { status('Session changed. Sign in again to recover your edits.'); return false; }
      if (result.status === 429 || result.status >= 500) throw new Error('Temporary save failure');
      if (!result.ok) { status('Cloud save failed. Export a backup.'); return false; }
      const saved = await result.json();
      if (typeof saved.revision !== 'string') throw new Error('Missing save revision');
      revision = saved.revision;
    } catch {
      retrySave();
      return false;
    }

    retries = 0;
    if (pending === change) {
      pending = null;
      try {
        if (JSON.parse(localStorage.getItem(draftKey))?.id === change.id) localStorage.removeItem(draftKey);
        for (const [key, raw] of drafts) {
          if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
        }
      } catch { /* The server has saved the workspace. */ }
      drafts.clear();
      status('Saved to your account');
    } else {
      rememberDraft();
    }
    return true;
  }

  async function flush(keepalive = false) {
    clearTimeout(timer);
    while (pending) {
      if (!inFlight) inFlight = send(pending, keepalive).finally(() => { inFlight = null; });
      if (!await inFlight) return false;
    }
    return true;
  }

  async function logout() {
    if (!await flush() && !confirm('Some edits have not synced. Sign out and keep the draft in this browser?')) return;
    const response = await fetch(endpoint, { method: 'DELETE', headers: accountHeader });
    if (response.ok || response.status === 401 || response.status === 409) location.replace('/');
    else status('Could not sign out. Try again.');
  }

  addEventListener('online', () => flush());
  if (drafts.size) save(snapshot);
  else status(workspace ? 'Saved to your account' : 'Ready to edit');
  return { account, snapshot, importLegacy, save, flush, logout };
}
