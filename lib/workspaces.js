import { get, put, BlobPreconditionFailedError } from '@vercel/blob';

const options = { access: 'private', addRandomSuffix: false, contentType: 'application/json' };
const pathFor = (account) => `resume-workspaces/${account}.json`;

export async function readWorkspace(account) {
  const blob = await get(pathFor(account), { access: 'private', useCache: false });
  if (!blob) return null;
  return { revision: blob.blob.etag, workspace: await new Response(blob.stream).json() };
}

export async function openWorkspace(account) {
  const existing = await readWorkspace(account);
  if (existing) return existing;
  try {
    const blob = await put(pathFor(account), 'null', { ...options, allowOverwrite: false });
    return { revision: blob.etag, workspace: null };
  } catch (error) {
    // Two first requests can try to open the same workspace at once.
    const created = await readWorkspace(account);
    if (created) return created;
    throw error;
  }
}

export async function writeWorkspace(account, revision, workspace) {
  try {
    const blob = await put(pathFor(account), JSON.stringify(workspace), { ...options, ifMatch: revision });
    return blob.etag;
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) return null;
    throw error;
  }
}
