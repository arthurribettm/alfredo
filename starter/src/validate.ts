// Checks the catalog without opening a browser. Usage: npm run validate [-- file.json]
import { lintCatalog, loadCatalog } from "./config.js";

try {
  const catalog = await loadCatalog(process.argv[2]);
  const problems = lintCatalog(catalog);
  for (const p of problems) console.error(`  - ${p}`);
  if (problems.length) process.exitCode = 1;
  else console.log(`Catalog OK: ${catalog.screens.length} screens, ${catalog.environments.length} environment(s).`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
