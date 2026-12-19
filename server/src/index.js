// Starts the local yugioh server.
//   PORT      (default 4000)
//   HOST      (default 0.0.0.0, so phones on the same Wi-Fi can connect)
//   DATA_DIR  (default ./data: the SQLite database and uploaded files)
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './server.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || '0.0.0.0';
const dataDir = path.resolve(process.env.DATA_DIR || path.join(here, '..', 'data'));

const app = createServer({ dataDir });
await app.listen(port, host);

const lanAddresses = Object.values(os.networkInterfaces()).flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal)
  .map((i) => `http://${i.address}:${port}`);
console.log(`yugioh server listening on http://localhost:${port}`);
if (lanAddresses.length) console.log(`On your network: ${lanAddresses.join(', ')}  (put one in the app's .env as EXPO_PUBLIC_API_URL)`);
console.log(`Data directory: ${dataDir}`);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
