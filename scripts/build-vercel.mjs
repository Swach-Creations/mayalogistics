import { copyFile, cp, mkdir, rm, writeFile } from 'node:fs/promises';

const output = new URL('../.vercel/output/', import.meta.url);
const api = new URL('functions/maya-api.func/', output);
await rm(output, { recursive: true, force: true });
await mkdir(api, { recursive: true });
await copyFile(new URL('vercel-api.cjs', import.meta.url), new URL('index.cjs', api));
await writeFile(new URL('.vc-config.json', api), JSON.stringify({
  runtime: 'nodejs22.x',
  handler: 'index.cjs',
  launcherType: 'Nodejs',
  maxDuration: 20,
}));
await cp(new URL('../dist/', import.meta.url), new URL('static/', output), { recursive: true });
await writeFile(new URL('config.json', output), JSON.stringify({
  version: 3,
  routes: [
    { src: '/api/(.*)', dest: '/maya-api?__maya_path=$1' },
    { handle: 'filesystem' },
    { src: '/(.+?)/?', dest: '/$1/index.html' },
  ],
}));
