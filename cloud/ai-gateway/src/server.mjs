import { configFromEnv } from './config.mjs';
import { AuthorityKeys } from './auth.mjs';
import { createGateway } from './gateway.mjs';
const log = value => console.log(JSON.stringify(value));
try {
  const config = configFromEnv();
  const keys = new AuthorityKeys({ url: config.authorityUrl, pinnedKey: config.pinnedKey, refreshMs: config.refreshMs, maxStaleMs: config.maxStaleMs, log });
  await keys.start();
  const server = createGateway({ config, keys, log });
  server.listen(config.port, '0.0.0.0', () => log({ event: 'listening', port: config.port }));
  for (const event of ['SIGINT', 'SIGTERM']) process.once(event, () => {
    keys.stop(); server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10000).unref();
  });
} catch { log({ event: 'startup_failed', message: 'Check runtime configuration' }); process.exit(1); }
