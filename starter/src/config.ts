import { readFile } from "node:fs/promises";
import path from "node:path";
import { CatalogSchema, type Catalog, type Environment, type Screen } from "./types.js";

export const DEFAULT_CONFIG = "screens.config.json";

/** Reads and validates the catalog. Throws one readable error listing every problem. */
export async function loadCatalog(file = process.env.ALFREDO_CONFIG ?? DEFAULT_CONFIG): Promise<Catalog> {
  const raw = await readFile(path.resolve(file), "utf8");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    throw new Error(`${file} is not valid JSON: ${(err as Error).message}`);
  }
  return parseCatalog(json, file);
}

export function parseCatalog(json: unknown, file = "catalog"): Catalog {
  const parsed = CatalogSchema.safeParse(json);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new Error(`Invalid ${file}:\n${lines.join("\n")}`);
  }
  const catalog = parsed.data;

  const problems: string[] = [];
  const envNames = new Set<string>();
  for (const env of catalog.environments) {
    if (envNames.has(env.name)) problems.push(`duplicate environment "${env.name}"`);
    envNames.add(env.name);
  }
  const screenNames = new Set<string>();
  for (const screen of catalog.screens) {
    if (screenNames.has(screen.name)) problems.push(`duplicate screen "${screen.name}"`);
    screenNames.add(screen.name);
    for (const e of screen.environments ?? []) {
      if (!envNames.has(e)) problems.push(`screen "${screen.name}" references unknown environment "${e}"`);
    }
    if (screen.login && !catalog.auth) problems.push(`screen "${screen.name}" needs login but "auth" is not defined`);
  }
  // A cleanup that does not point at the robot's own mark could delete someone else's record.
  for (const screen of catalog.screens) {
    if (!screen.cleanup) continue;
    if (!screen.cleanup.find((s) => s.action === "click")?.selector.includes("{{mark}}")) {
      problems.push(`screen "${screen.name}": the first click of "cleanup" must have {{mark}} in its selector`);
    }
    if (!screen.steps.some((s) => s.value?.includes("{{mark}}"))) {
      problems.push(`screen "${screen.name}" has "cleanup" but no step types {{mark}} into the record`);
    }
  }
  for (const pattern of [...catalog.settings.ignoreConsoleErrors, ...catalog.settings.ignoreRequests]) {
    try {
      new RegExp(pattern);
    } catch {
      problems.push(`invalid regular expression in settings: ${pattern}`);
    }
  }
  if (problems.length) throw new Error(`Invalid ${file}:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  return catalog;
}

/** Entries that are valid but prove nothing. */
export function lintCatalog(catalog: Catalog): string[] {
  return catalog.screens
    .filter((s) => s.steps.length && !s.elements.length && !s.expectUrl && !s.steps.some((step) => step.action.startsWith("expect")))
    .map((s) => `screen "${s.name}" has steps but checks nothing after them: add "elements" or "expectUrl"`);
}

/** Screens that must run in `env`. */
export function screensFor(catalog: Catalog, env: Environment): Screen[] {
  return catalog.screens.filter((s) => !s.environments || s.environments.includes(env.name));
}

export function selectScreens(catalog: Catalog, options: { modules?: string[]; screens?: string[] }): Screen[] {
  const moduleNames = new Set(catalog.screens.flatMap((s) => s.module ? [s.module] : []));
  for (const name of options.modules ?? []) if (!moduleNames.has(name)) throw new Error(`Unknown module "${name}"`);
  for (const name of options.screens ?? []) if (!catalog.screens.some((s) => s.name === name)) throw new Error(`Unknown screen "${name}"`);
  return catalog.screens.filter((s) =>
    (!options.modules?.length || options.modules.includes(s.module ?? "")) &&
    (!options.screens?.length || options.screens.includes(s.name)),
  );
}

export function resolveUrl(env: Environment, screenPath: string): string {
  if (/^https?:\/\//i.test(screenPath)) return screenPath;
  return new URL(screenPath, env.baseUrl.endsWith("/") ? env.baseUrl : `${env.baseUrl}/`).toString();
}

/** "env:NAME" values come from process.env so passwords never live in the catalog. */
export function resolveSecret(value: string, source: NodeJS.ProcessEnv = process.env): string {
  if (!value.startsWith("env:")) return value;
  const key = value.slice(4);
  const resolved = source[key];
  if (resolved === undefined) throw new Error(`Environment variable ${key} is not set (referenced as "${value}")`);
  return resolved;
}

export function fillTemplate(value: string, env: Environment): string {
  const creds = env.credentials;
  return value
    .replaceAll("{{username}}", creds ? resolveSecret(creds.username) : "")
    .replaceAll("{{password}}", creds ? resolveSecret(creds.password) : "");
}
