import { accountForAgent, pairingCode } from '../lib/agent-grants.js';
import { headers, SITE } from '../lib/session.js';
import { readWorkspace, writeWorkspace } from '../lib/workspaces.js';

const MAX_BYTES = 3 * 1024 * 1024;
const json = (body, status = 200) => Response.json(body, { status, headers });
const validId = (id) => typeof id === 'string' && /^v[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (items, validate) => Array.isArray(items) && items.every(validate);
const strings = (item, keys) => keys.every((key) => item[key] == null || typeof item[key] === 'string');
const link = (item) => record(item) && (item.url == null || item.url === '' ||
  (typeof item.url === 'string' && /^(https?:|mailto:|tel:)/i.test(item.url.trim())));

function validEntry(item) {
  return link(item) && strings(item, ['title', 'org', 'date', 'linkLabel']) &&
    (item.logo == null || (record(item.logo) && strings(item.logo, ['src', 'color']))) &&
    (item.bullets == null || list(item.bullets, (bullet) => typeof bullet === 'string' ||
      (link(bullet) && strings(bullet, ['text', 'linkLabel']))));
}

function validSection(section) {
  if (!record(section) || !strings(section, ['title', 'sep'])) return false;
  if (section?.kind === 'entries') {
    return list(section.items, validEntry) && section.lines == null;
  }
  return section.kind === 'lines' && section.items == null &&
    list(section.lines, (line) => link(line) && strings(line, ['bold', 'text', 'linkLabel']));
}

function validPage(page) {
  if (page == null) return true;
  return record(page) && (page.padding == null || (record(page.padding) &&
    ['top', 'right', 'bottom', 'left'].every((side) => page.padding[side] == null || Number.isFinite(page.padding[side]))));
}

function validVersion(version) {
  const data = version?.data;
  return validId(version?.id) && typeof version.name === 'string' &&
    version.name.trim().length > 0 && version.name.length <= 60 &&
    record(data) && strings(data, ['name', 'title', 'summary']) && validPage(data.page) &&
    list(data.contacts, (contact) => link(contact) && strings(contact, ['label'])) &&
    list(data.sections, validSection);
}

export function agentHandler({ authorize, read, write }) {
  return async (request) => {
    if (new URL(request.url).origin !== SITE) return json({ error: 'not_found' }, 404);
    if (!['GET', 'POST'].includes(request.method)) return json({ error: 'method_not_allowed' }, 405);
    const key = request.headers.get('authorization')?.match(/^Bearer (rb_[\w-]{43})$/i)?.[1];
    if (!key) return json({ error: 'agent_access_required' }, 401);

    try {
      const code = pairingCode(key);
      const account = await authorize(code);
      if (!account) return json({ error: 'agent_access_required' }, 401);
      const current = await read(account);
      if (request.method === 'GET') return json(current ?? { revision: null, workspace: null });
      if (!current?.workspace) return json({ error: 'workspace_empty' }, 409);

      const revision = request.headers.get('if-match');
      if (!revision) return json({ error: 'revision_required' }, 428);
      if (Number(request.headers.get('content-length')) > MAX_BYTES) return json({ error: 'workspace_too_large' }, 413);
      const raw = await request.text();
      if (Buffer.byteLength(raw) > MAX_BYTES) return json({ error: 'workspace_too_large' }, 413);
      let candidate;
      try { candidate = JSON.parse(raw); } catch { return json({ error: 'invalid_version' }, 400); }
      if (!validVersion(candidate)) return json({ error: 'invalid_version' }, 400);

      const { id, name, data } = candidate;
      const existing = current.workspace.versions.find((version) => version.id === id);
      if (existing) {
        const sameContent = existing.name === name &&
          JSON.stringify({ ...existing.data, savedAt: null }) === JSON.stringify({ ...data, savedAt: null });
        if (!sameContent) return json({ error: 'version_id_in_use' }, 409);
        return json({ version: { id, name }, revision: current.revision });
      }
      if (revision !== current.revision) return json({ error: 'workspace_changed' }, 412);

      const version = { id, name, data: { ...data, savedAt: Date.now() } };
      const next = { ...current.workspace, versions: [...current.workspace.versions, version] };
      if (Buffer.byteLength(JSON.stringify(next)) > MAX_BYTES) return json({ error: 'workspace_too_large' }, 413);
      // Check the grant again before committing, since validation and storage reads can take time.
      if (await authorize(code) !== account) return json({ error: 'agent_access_required' }, 401);
      const nextRevision = await write(account, revision, next);
      if (!nextRevision) return json({ error: 'workspace_changed' }, 412);
      return json({ version: { id, name }, revision: nextRevision }, 201);
    } catch (error) {
      console.error('Resume agent workspace failed', error.name);
      return json({ error: 'storage_unavailable' }, 503);
    }
  };
}

export default { fetch: agentHandler({ authorize: accountForAgent, read: readWorkspace, write: writeWorkspace }) };
