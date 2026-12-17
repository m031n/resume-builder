import { copyFile, mkdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
await mkdir(output, { recursive: true });
const assets = ['index.html', 'Resume.pdf', 'workspace-client.js', 'agent-client.js', 'oauth-client.json'];
await Promise.all(assets.map((asset) => copyFile(new URL(asset, root), new URL(asset, output))));
