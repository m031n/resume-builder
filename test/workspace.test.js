import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { workspaceHandler } from '../api/workspace.mjs';
import { SITE, accountId, cookie, signCookie } from '../lib/session.js';

process.env.RESUME_SESSION_SECRET = randomBytes(32).toString('base64url');
process.env.RESUME_LEGACY_OWNER = 'original-owner';
const memory = new Map();
const handle = workspaceHandler(
  async (id) => {
    if (!memory.has(id)) memory.set(id, { revision: 'r0', workspace: null });
    return memory.get(id);
  },
  async (id, revision, workspace) => {
    const current = memory.get(id);
    if (revision !== current?.revision) return null;
    const next = `r${Number(revision.slice(1)) + 1}`;
    memory.set(id, { revision: next, workspace });
    return next;
  },
);

async function request(subject, { method = 'GET', origin = SITE, forAccount = subject, revision, body } = {}) {
  const headers = new Headers({ origin });
  if (subject) {
    const token = await signCookie('session', { sub: subject }, 60);
    headers.set('cookie', cookie('session', token, 60).split(';')[0]);
    headers.set('x-resume-account', accountId(forAccount));
  }
  if (revision) headers.set('if-match', revision);
  return handle(new Request(`${SITE}/api/workspace`, { method, headers, body: body && JSON.stringify(body) }));
}

function resume(name) {
  return { active: 'main', versions: [{ id: 'main', name: 'Main', data: { name, contacts: [], sections: [] } }] };
}

test('anonymous sessions and cross-origin changes cannot access workspaces', async () => {
  assert.equal((await request(null)).status, 401);
  assert.equal((await request('original-owner', { method: 'PUT', origin: 'https://other.example' })).status, 403);
  assert.equal((await handle(new Request('https://other.example/api/workspace'))).status, 404);
});

test('users get isolated workspaces and stale writes cannot replace newer edits', async () => {
  const owner = 'original-owner';
  const guest = 'another-vercel-user';
  const first = await (await request(owner)).json();
  const second = await (await request(guest)).json();
  assert.equal(first.importLegacy, true);
  assert.equal(second.importLegacy, false);
  assert.notEqual(first.account, second.account);
  assert.equal((await request(owner, { method: 'PUT', revision: first.revision, body: resume('Owner') })).status, 200);
  const repeated = await request(owner, { method: 'PUT', revision: first.revision, body: resume('Owner') });
  assert.equal(repeated.status, 200);
  assert.deepEqual(await repeated.json(), { revision: 'r1' });
  assert.equal((await request(owner, { method: 'PUT', revision: first.revision, body: resume('Older tab') })).status, 412);
  assert.equal((await request(guest, { forAccount: owner, method: 'PUT', revision: 'r1', body: resume('Wrong account') })).status, 409);
  assert.equal((await request(guest, { method: 'PUT', revision: second.revision, body: resume('Guest') })).status, 200);
  assert.deepEqual((await (await request(owner)).json()).workspace, resume('Owner'));
  assert.deepEqual((await (await request(guest)).json()).workspace, resume('Guest'));
});

test('sign-out clears the session without deleting cloud data', async () => {
  const subject = 'signout-user';
  const document = await (await request(subject)).json();
  await request(subject, { method: 'PUT', revision: document.revision, body: resume('Keeps data') });
  const response = await request(subject, { method: 'DELETE' });
  assert.equal(response.status, 204);
  assert.match(response.headers.get('set-cookie'), /^__Host-resume-session=; Path=\/; Max-Age=0; Secure; HttpOnly; SameSite=Lax$/);
  assert.deepEqual((await (await request(subject)).json()).workspace, resume('Keeps data'));
});
