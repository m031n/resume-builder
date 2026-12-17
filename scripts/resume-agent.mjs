import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const site = 'https://morabti-resume.vercel.app';
const directory = join(homedir(), '.config', 'resume-builder');
const pendingPath = join(directory, 'pending-agent-key');
const activePath = join(directory, 'agent-key');
const [command, revision, filename] = process.argv.slice(2);

async function loadKey(path) {
  try { return (await readFile(path, 'utf8')).trim(); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function saveKey(path, key) {
  const next = join(directory, `key-${randomUUID()}`);
  await writeFile(next, key, { flag: 'wx', mode: 0o600 });
  await rename(next, path);
}

async function request(key, options) {
  return fetch(`${site}/api/agent`, {
    ...options,
    headers: { ...options?.headers, Authorization: `Bearer ${key}` },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
}

async function run() {
  if (command === 'pair') {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const key = `rb_${randomBytes(32).toString('base64url')}`;
    await saveKey(pendingPath, key);
    const code = createHash('sha256').update(key).digest('hex');
    console.log(`${site}/#agent-pairing=${code}`);
    return;
  }

  if (!['status', 'read', 'append'].includes(command) || (command === 'append' && (!revision || !filename))) {
    throw new Error('Usage: node scripts/resume-agent.mjs pair | status | read | append <revision> <version.json>');
  }
  const options = command === 'append' ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'If-Match': revision },
    body: await readFile(filename, 'utf8'),
  } : undefined;
  const pending = await loadKey(pendingPath);
  const active = await loadKey(activePath);
  let response = (pending || active) && await request(pending || active, options);
  if (response?.ok) {
    if (pending && pending !== active && await loadKey(pendingPath) === pending) await saveKey(activePath, pending);
  } else if (response?.status === 401 && pending && active && pending !== active) {
    response = await request(active, options);
  }
  if (!response || response.status === 401) {
    throw new Error('Agent access is inactive. Approve the pairing link in Resume Builder.');
  }
  const document = await response.json();
  if (!response.ok) {
    console.log(JSON.stringify(document));
    process.exitCode = 1;
  } else if (command === 'status') {
    console.log(JSON.stringify({ active: true, versions: document.workspace?.versions.length ?? 0 }));
  } else {
    console.log(JSON.stringify(document));
  }
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
