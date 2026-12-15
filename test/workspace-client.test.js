import assert from 'node:assert/strict';
import test from 'node:test';
import { connectWorkspace } from '../workspace-client.js';

const resume = (name) => ({ active: 'main', versions: [{ id: 'main', name: 'Main', data: { name } }] });

test('a saved workspace opens in a fresh browser and a stale draft can be recovered', async (t) => {
  let local = new Map();
  let revision = 'r0';
  let workspace = null;
  const statuses = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    if (options.method !== 'PUT') return Response.json({ account: 'account-a', revision, workspace });
    assert.equal(options.headers['X-Resume-Account'], 'account-a');
    if (options.headers['If-Match'] !== revision) return new Response(null, { status: 412 });
    revision = `r${Number(revision.slice(1)) + 1}`;
    workspace = JSON.parse(options.body);
    return Response.json({ revision });
  });
  globalThis.addEventListener = () => {};
  globalThis.localStorage = {
    getItem: (key) => local.get(key), setItem: (key, value) => local.set(key, value), removeItem: (key) => local.delete(key),
  };
  const status = (text) => statuses.push(text);

  const firstBrowser = await connectWorkspace(status);
  assert.equal(firstBrowser.snapshot, null);
  firstBrowser.save(resume('Original saved edit'));
  assert.equal(await firstBrowser.flush(), true);
  assert.equal(local.size, 0);

  const firstBrowserStorage = local;
  local = new Map();
  const secondBrowser = await connectWorkspace(status);
  assert.deepEqual(secondBrowser.snapshot, resume('Original saved edit'));
  secondBrowser.save(resume('Newer edit from a second browser'));
  assert.equal(await secondBrowser.flush(), true);

  local = firstBrowserStorage;
  firstBrowser.save(resume('First browser draft'));
  assert.equal(await firstBrowser.flush(), false);
  assert.match(statuses.at(-1), /changed elsewhere/);
  const reopened = await connectWorkspace(status);
  assert.equal(reopened.snapshot.versions[0].data.name, 'Newer edit from a second browser');
  assert.equal(reopened.snapshot.versions[1].data.name, 'First browser draft');
  assert.equal(await reopened.flush(), true);
});
