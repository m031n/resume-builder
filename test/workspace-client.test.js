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
    get length() { return local.size; }, key: (index) => [...local.keys()][index],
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

test('sign-out waits for edits to reach the server before a new session opens', async (t) => {
  let signedIn = true;
  let workspace = null;
  const operations = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    if (!signedIn) return new Response(null, { status: 401 });
    const method = options.method ?? 'GET';
    operations.push(method);
    if (method === 'PUT') {
      workspace = JSON.parse(options.body);
      return Response.json({ revision: 'r1' });
    }
    if (method === 'DELETE') {
      signedIn = false;
      return new Response(null, { status: 204 });
    }
    return Response.json({ account: 'returning-user', revision: workspace ? 'r1' : 'r0', workspace });
  });
  globalThis.location = { replace: () => {} };
  const firstSession = await connectWorkspace(() => {});
  firstSession.save(resume('Last edit before sign-out'));
  await firstSession.logout();
  assert.deepEqual(operations, ['GET', 'PUT', 'DELETE']);
  assert.equal(await connectWorkspace(() => {}), null);
  signedIn = true;
  const secondSession = await connectWorkspace(() => {});
  assert.deepEqual(secondSession.snapshot, resume('Last edit before sign-out'));
});

test('a temporary storage failure retries the account save while the browser stays online', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.addEventListener = () => {};
  let savedWorkspace = null;
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    if (options.method !== 'PUT') {
      return Response.json({ account: 'retrying-user', revision: 'r0', workspace: savedWorkspace });
    }
    assert.equal(options.headers['X-Resume-Account'], 'retrying-user');
    assert.equal(options.headers['If-Match'], 'r0');
    assert.ok(options.signal instanceof AbortSignal);
    if (++attempts === 1) return new Response(null, { status: 503 });
    savedWorkspace = JSON.parse(options.body);
    return Response.json({ revision: 'r1' });
  });
  const statuses = [];
  const editor = await connectWorkspace((status) => statuses.push(status));
  editor.save(resume('Recover after temporary outage'));
  t.mock.timers.tick(250);
  await new Promise(setImmediate);
  assert.equal(attempts, 1);
  assert.match(statuses.at(-1), /Retrying/);
  assert.equal(savedWorkspace, null);
  t.mock.timers.tick(2_000);
  await new Promise(setImmediate);
  assert.deepEqual(savedWorkspace, resume('Recover after temporary outage'));
  assert.equal(statuses.at(-1), 'Saved to your account');
  assert.deepEqual((await connectWorkspace(() => {})).snapshot, savedWorkspace);
});
