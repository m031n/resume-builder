const endpoint = '/api/workspace';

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
  const accountHeader = { 'X-Resume-Account': account };
  const draftKey = `resume-builder:draft:${account}`;
  let draft;
  try { draft = JSON.parse(localStorage.getItem(draftKey)); } catch { /* Local storage may be unavailable. */ }
  const snapshot = draft?.workspace ? (draft.revision === openedRevision ? draft.workspace : recoverDraft(workspace, draft.workspace)) : workspace;
  let revision = openedRevision;
  let pending = null;
  let inFlight = null;
  let timer;

  function rememberDraft() {
    try { localStorage.setItem(draftKey, JSON.stringify({ ...pending, revision })); } catch { /* The cloud write can still succeed. */ }
  }

  function save(next) {
    pending = { id: crypto.randomUUID(), workspace: next };
    rememberDraft();
    status('Saving…');
    clearTimeout(timer);
    timer = setTimeout(flush, 950);
  }

  async function send(change, keepalive) {
    try {
      const body = JSON.stringify(change.workspace);
      const result = await fetch(endpoint, {
        method: 'PUT', headers: { ...accountHeader, 'Content-Type': 'application/json', 'If-Match': revision },
        body, keepalive: keepalive && new Blob([body]).size < 60_000,
      });
      if (result.status === 412) { status('Workspace changed elsewhere. Reload to recover your edits.'); return false; }
      if (result.status === 413) { status('Workspace is too large. Export a backup or remove a version.'); return false; }
      if (result.status === 401 || result.status === 409) { status('Session changed. Sign in again to recover your edits.'); return false; }
      if (!result.ok) throw new Error('Save failed');
      revision = (await result.json()).revision;
    } catch {
      status('Cloud save pending. Reconnect or export a backup.');
      return false;
    }

    if (pending === change) {
      pending = null;
      try {
        if (JSON.parse(localStorage.getItem(draftKey))?.id === change.id) localStorage.removeItem(draftKey);
      } catch { /* The server has saved the workspace. */ }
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
  if (draft?.workspace) save(snapshot);
  return { snapshot, importLegacy, save, flush, logout };
}
