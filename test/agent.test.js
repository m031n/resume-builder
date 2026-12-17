import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { agentAccessHandler } from '../api/agent-access.mjs';
import { agentHandler } from '../api/agent.mjs';
import { agentGrants, pairingCode } from '../lib/agent-grants.js';
import { accountId, cookie, signCookie, SITE } from '../lib/session.js';

process.env.RESUME_SESSION_SECRET = randomBytes(32).toString('base64url');
const agentKey = () => `rb_${randomBytes(32).toString('base64url')}`;

function fixture() {
  const records = new Map();
  const grants = agentGrants(
    async (path) => records.get(path) ?? null,
    async (path, data, { ifMatch, allowOverwrite }) => {
      const current = records.get(path);
      if ((current && allowOverwrite === false) || (ifMatch && current?.revision !== ifMatch)) {
        throw new Error('conflicting blob write');
      }
      records.set(path, { revision: randomUUID(), data });
    },
  );
  const workspace = (name) => ({
    revision: 'r0',
    workspace: { active: 'main', versions: [{ id: 'main', name: 'Main', data: { name, contacts: [], sections: [] } }] },
  });
  const workspaces = new Map(['owner', 'other user'].map((subject) => [accountId(subject), workspace(subject)]));
  const access = agentAccessHandler({
    active: grants.activeGrant, grant: grants.grantAccess, revoke: grants.revokeAccess,
  });
  const api = agentHandler({
    authorize: grants.accountForAgent,
    read: async (account) => workspaces.get(account),
    write: async (account, revision, next) => {
      if (workspaces.get(account)?.revision !== revision) return null;
      const nextRevision = randomUUID();
      workspaces.set(account, { revision: nextRevision, workspace: next });
      return nextRevision;
    },
  });
  return { access, api };
}

async function manage(handle, { subject = 'owner', origin = SITE, forAccount = subject, method = 'POST', code } = {}) {
  const headers = { origin, 'X-Resume-Account': accountId(forAccount || 'anonymous') };
  if (subject) headers.cookie = cookie('session', await signCookie('session', { sub: subject }, 60), 60).split(';')[0];
  return handle(new Request(`${SITE}/api/agent-access`, { method, headers, body: code }));
}

function call(handle, key, { method = 'GET', revision, version } = {}) {
  const headers = {};
  if (key) headers.authorization = `Bearer ${key}`;
  if (revision) headers['If-Match'] = revision;
  return handle(new Request(`${SITE}/api/agent`, { method, headers, body: version && JSON.stringify(version) }));
}

test('only the signed-in account can grant access, and revocation and replacement invalidate keys', async () => {
  const { access, api } = fixture();
  const key = agentKey();
  const replacement = agentKey();
  const other = agentKey();
  const code = pairingCode(key);
  assert.equal((await call(api, key)).status, 401);
  assert.equal((await manage(access, { subject: null, code })).status, 401);
  assert.equal((await manage(access, { origin: 'https://other.example', code })).status, 403);
  assert.equal((await manage(access, { forAccount: 'other user', code })).status, 409);
  assert.equal((await manage(access, { code })).status, 200);
  assert.equal((await call(api, code)).status, 401);
  assert.equal((await manage(access, { subject: 'other user', code })).status, 409);
  assert.equal((await manage(access, { subject: 'other user', code: pairingCode(other) })).status, 200);
  assert.equal((await (await call(api, other)).json()).workspace.versions[0].data.name, 'other user');
  assert.equal((await (await call(api, key)).json()).workspace.versions[0].data.name, 'owner');
  assert.equal((await manage(access, { code: pairingCode(replacement) })).status, 200);
  assert.equal((await call(api, key)).status, 401);
  assert.equal((await call(api, replacement)).status, 200);
  assert.deepEqual(await (await manage(access, { method: 'DELETE' })).json(), { active: false });
  assert.equal((await call(api, replacement)).status, 401);
  assert.equal((await manage(access, { code: pairingCode(replacement) })).status, 409);
  assert.equal((await call(api, other)).status, 200);
});

test('an agent appends an isolated version and can retry the same request without duplication', async () => {
  const { access, api } = fixture();
  const key = agentKey();
  await manage(access, { code: pairingCode(key) });
  const { revision, workspace } = await (await call(api, key)).json();
  const version = {
    id: `v${randomUUID()}`, name: 'Design Engineer',
    data: { ...workspace.versions[0].data, title: 'Design Engineer' },
  };
  const append = (value, rev = revision) => call(api, key, { method: 'POST', version: value, revision: rev });
  assert.equal((await call(api, key, { method: 'PUT', version })).status, 405);
  assert.equal((await call(api, key, { method: 'DELETE' })).status, 405);
  assert.equal((await append({ ...version, id: 'main' })).status, 400);
  assert.equal((await append({ ...version, data: { ...version.data, sections: [{ kind: 'entries' }] } })).status, 400);
  assert.equal((await append(version, 'stale')).status, 412);
  assert.equal((await append(version)).status, 201);
  assert.equal((await append(version)).status, 200);
  assert.equal((await append({ ...version, name: 'Overwrite' })).status, 409);
  assert.equal((await append({ ...version, id: `v${randomUUID()}` })).status, 412);
  const saved = (await (await call(api, key)).json()).workspace;
  assert.equal(saved.active, 'main');
  assert.deepEqual(saved.versions[0], workspace.versions[0]);
  assert.equal(saved.versions.length, 2);
  assert.equal(saved.versions[1].data.title, 'Design Engineer');
});
