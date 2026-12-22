// Starts the local yugioh server.
//   PORT      (default 4000)
//   HOST      (default 0.0.0.0, so phones on the same Wi-Fi can connect)
//   DATA_DIR  (default ./data: the SQLite database and uploaded files)
//   OPEN_SIGNUP=1  lets anyone create an account; otherwise signup needs an invite code
//                  (npm run invite)
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './server.js';
import { DEFAULT_LIMITS } from './limits.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || '0.0.0.0';
const dataDir = path.resolve(process.env.DATA_DIR || path.join(here, '..', 'data'));

const inviteOnly = process.env.OPEN_SIGNUP !== '1';
const app = createServer({ dataDir, inviteOnly, limits: DEFAULT_LIMITS });
await app.listen(port, host);

const lanAddresses = Object.values(os.networkInterfaces()).flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal)
  .map((i) => `http://${i.address}:${port}`);
console.log(`yugioh server listening on http://localhost:${port}`);
if (lanAddresses.length) console.log(`On your network: ${lanAddresses.join(', ')}  (put one in the app's .env as EXPO_PUBLIC_API_URL)`);
console.log(`Data directory: ${dataDir}`);
console.log(inviteOnly ? 'New accounts need an invite code (npm run invite).' : 'Anyone can create an account (OPEN_SIGNUP=1).');

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
