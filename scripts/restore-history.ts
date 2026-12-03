import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Downloads the previous runs from the deployed dashboard (GitHub Pages) into results/,
 * so the next dashboard build can show the history of the last N runs.
 * GitHub Pages deployments replace the whole site, so history has to travel with the site itself.
 *
 *   tsx scripts/restore-history.ts https://<user>.github.io/<repo>
 *
 * Missing site (first run) or network problems are not errors: the history simply starts empty.
 */
export async function restoreHistory(baseUrl: string, resultsDir: string, fetchImpl: typeof fetch = fetch): Promise<number> {
  const base = baseUrl.replace(/\/+$/, "");
  const get = async (rel: string) => {
    const res = await fetchImpl(`${base}/history/${rel}`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`${rel}: HTTP ${res.status}`);
    return res;
  };

  let index: { runs: { id: string; screenshots: string[] }[] };
  try {
    index = (await (await get("index.json")).json()) as typeof index;
  } catch (err) {
    console.log(`No previous history to restore (${(err as Error).message}).`);
    return 0;
  }

  let restored = 0;
  for (const run of index.runs) {
    if (!/^[\w-]+$/.test(run.id)) continue; // never trust ids from the network to build paths
    try {
      const json = Buffer.from(await (await get(`run-${run.id}.json`)).arrayBuffer());
      await mkdir(resultsDir, { recursive: true });
      await writeFile(path.join(resultsDir, `run-${run.id}.json`), json);
      for (const shot of run.screenshots) {
        if (!/^screenshots\/[\w-]+\/[\w.-]+\.png$/.test(shot)) continue;
        try {
          const bytes = Buffer.from(await (await get(shot)).arrayBuffer());
          await mkdir(path.dirname(path.join(resultsDir, shot)), { recursive: true });
          await writeFile(path.join(resultsDir, shot), bytes);
        } catch {
          /* a missing screenshot should not lose the run */
        }
      }
      restored++;
    } catch (err) {
      console.warn(`Could not restore run ${run.id}: ${(err as Error).message}`);
    }
  }
  console.log(`Restored ${restored} previous run(s).`);
  return restored;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const url = process.argv[2];
  if (!url) {
    console.error("Usage: tsx scripts/restore-history.ts <dashboard base url>");
    process.exit(2);
  }
  restoreHistory(url, path.resolve(process.argv[3] ?? "results")).catch((err: unknown) => {
    console.warn(`History restore skipped: ${err instanceof Error ? err.message : String(err)}`);
  });
}
