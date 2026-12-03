import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RunResult } from "./types.js";

const headers = ["date", "screen", "title", "environment", "status", "attempts", "durationMs", "url", "message"];
const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted && c === '"' && line[i + 1] === '"') { value += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) { cells.push(value); value = ""; }
    else value += c;
  }
  cells.push(value);
  return cells;
}

export async function upsertDailyCsv(resultsDir: string, run: RunResult): Promise<string> {
  const date = run.startedAt.slice(0, 10);
  const file = path.join(resultsDir, `${date}.csv`);
  const records = new Map<string, string[]>();
  try {
    const lines = (await readFile(file, "utf8")).trim().split(/\r?\n/);
    const cols = parseCsvLine(lines[0] ?? "");
    for (const line of lines.slice(1)) {
      const row = parseCsvLine(line);
      records.set(`${row[cols.indexOf("screen")]}|${row[cols.indexOf("environment")]}`, row);
    }
  } catch { /* First export of the day. */ }
  for (const r of run.results) {
    const failed = r.checks.find((c) => c.status === "fail");
    records.set(`${r.screen}|${r.environment}`, [date, r.screen, r.title, r.environment, r.status, String(r.attempts), String(r.durationMs), r.url, failed?.message ?? ""]);
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, [headers, ...records.values()].map((row) => row.map(quote).join(",")).join("\n") + "\n");
  return file;
}
