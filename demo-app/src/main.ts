import { behaviourFor } from './releases/index.js';
import { ENVIRONMENTS, type Environment } from './versions.js';
import { createApp } from './web/server.js';

const asked = process.argv.slice(2) as Environment[];
for (const env of asked.length ? asked : (Object.keys(ENVIRONMENTS) as Environment[])) {
  if (!ENVIRONMENTS[env]) throw new Error(`Unknown environment "${env}". Use: ${Object.keys(ENVIRONMENTS).join(', ')}.`);
  const { port, version } = ENVIRONMENTS[env];
  createApp(env, behaviourFor(env)).listen(port, '127.0.0.1', () => console.log(`Harborline ${version} (${env}): http://127.0.0.1:${port}`));
}
