import {readFile,writeFile} from 'node:fs/promises';

const source = await readFile(new URL('../cloud/src/index.js',import.meta.url),'utf8');
const clientId = process.env.AROGA_CLOUDFLARE_CLIENT_ID?.trim() || '';
if (clientId && !/^[a-zA-Z0-9_-]{16,128}$/.test(clientId)) throw new Error('Invalid Cloudflare OAuth client ID');
await writeFile(new URL('../app/www/inbox-worker.json',import.meta.url),JSON.stringify({source,clientId}));
