import { SITE, accountId, cookie, headers, readCookie } from '../lib/session.js';
import { openWorkspace, writeWorkspace } from '../lib/workspaces.js';

const MAX_BYTES = 3 * 1024 * 1024;
const json = (body, status = 200) => Response.json(body, { status, headers });

function validWorkspace(workspace) {
  if (!Array.isArray(workspace?.versions) || !workspace.versions.length) return false;
  const ids = new Set();
  for (const version of workspace.versions) {
    if (!/^(main|v[a-z0-9-]+)$/i.test(version?.id ?? '') || ids.has(version.id) ||
        typeof version.name !== 'string' || !Array.isArray(version.data?.contacts) ||
        !Array.isArray(version.data?.sections)) return false;
    ids.add(version.id);
  }
  return ids.has(workspace.active);
}

export function workspaceHandler(open, write) {
  return async (request) => {
    if (new URL(request.url).origin !== SITE) return json({ error: 'not_found' }, 404);
    const method = request.method;
    if (!['GET', 'PUT', 'DELETE'].includes(method)) return json({ error: 'method_not_allowed' }, 405);
    if (method !== 'GET' && request.headers.get('origin') !== SITE) return json({ error: 'forbidden' }, 403);
    const session = await readCookie(request, 'session');
    if (typeof session?.sub !== 'string' || !session.sub) return json({ error: 'sign_in_required' }, 401);
    const account = accountId(session.sub);
    if (method !== 'GET' && request.headers.get('x-resume-account') !== account) {
      return json({ error: 'account_changed' }, 409);
    }
    if (method === 'DELETE') {
      return new Response(null, { status: 204, headers: { ...headers, 'Set-Cookie': cookie('session', '', 0) } });
    }

    try {
      if (method === 'GET') {
        const document = await open(account);
        return json({ account, ...document, importLegacy: session.sub === process.env.RESUME_LEGACY_OWNER });
      }

      const revision = request.headers.get('if-match');
      if (!revision || !/^"?[a-zA-Z0-9_-]+"?$/.test(revision)) return json({ error: 'revision_required' }, 428);
      if (Number(request.headers.get('content-length')) > MAX_BYTES) return json({ error: 'workspace_too_large' }, 413);
      const raw = await request.text();
      if (Buffer.byteLength(raw) > MAX_BYTES) return json({ error: 'workspace_too_large' }, 413);
      let workspace;
      try { workspace = JSON.parse(raw); } catch { return json({ error: 'invalid_workspace' }, 400); }
      if (!validWorkspace(workspace)) return json({ error: 'invalid_workspace' }, 400);
      const nextRevision = await write(account, revision, workspace);
      if (nextRevision) return json({ revision: nextRevision });
      // The preceding save may have succeeded before its response timed out.
      const current = await open(account);
      if (JSON.stringify(current.workspace) === JSON.stringify(workspace)) {
        return json({ revision: current.revision });
      }
      return json({ error: 'workspace_changed' }, 412);
    } catch (error) {
      console.error('Resume workspace storage failed', error.name);
      return json({ error: 'storage_unavailable' }, 503);
    }
  };
}

export default { fetch: workspaceHandler(openWorkspace, writeWorkspace) };
