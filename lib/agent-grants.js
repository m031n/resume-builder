import { get, put } from '@vercel/blob';
import { createHash, randomUUID } from 'node:crypto';

const storageOptions = { access: 'private', addRandomSuffix: false, contentType: 'application/json' };
const accountPath = (account) => `resume-agent/accounts/${account}.json`;
const pairingPath = (code) => `resume-agent/pairings/${code}.json`;
export const isPairingCode = (code) => typeof code === 'string' && /^[a-f0-9]{64}$/.test(code);
export const pairingCode = (key) => createHash('sha256').update(key).digest('hex');

async function readBlob(path) {
  const blob = await get(path, { access: 'private', useCache: false });
  if (!blob) return null;
  return { revision: blob.blob.etag, data: await new Response(blob.stream).json() };
}

export function agentGrants(read, write) {
  async function activeGrant(account) {
    return (await read(accountPath(account)))?.data.code ?? null;
  }

  async function grantAccess(account, code) {
    const path = accountPath(account);
    const current = await read(path);
    if (current?.data.code === code) return true;

    const pairing = pairingPath(code);
    try {
      await write(pairing, { account }, { allowOverwrite: false });
    } catch (error) {
      // A pairing link can only be used once, including after its grant is revoked.
      if (await read(pairing)) return (await activeGrant(account)) === code;
      throw error;
    }
    await write(path, { code }, current ? { ifMatch: current.revision } : { allowOverwrite: false });
    return true;
  }

  async function revokeAccess(account) {
    await write(accountPath(account), { code: null, revocation: randomUUID() }, { allowOverwrite: true });
  }

  async function accountForAgent(code) {
    const account = (await read(pairingPath(code)))?.data.account;
    if (!isPairingCode(account)) return null;
    return await activeGrant(account) === code ? account : null;
  }

  return { activeGrant, grantAccess, revokeAccess, accountForAgent };
}

export const { activeGrant, grantAccess, revokeAccess, accountForAgent } = agentGrants(
  readBlob,
  (path, data, options) => put(path, JSON.stringify(data), { ...storageOptions, ...options }),
);
