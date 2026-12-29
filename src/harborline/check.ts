/** A check is one rule of the specification. The evidence of running it decides the classification. */
import { Refused, ServerError, SystemDown, type Row } from "./api.js";

export type Classification = "passed" | "unstable" | "defect" | "needs-review" | "robot-error";
export type CheckType = "screen" | "calc" | "list" | "api" | "permission" | "validation" | "flow" | "health";
export type Severity = "high" | "medium" | "low";

export interface Observation {
  expected: string;
  observed: string;
  /** Page where a person can see it. */
  path: string;
  /** Tells apart two different problems found by the same check. Never a record id. */
  aspect?: string;
  steps?: string[];
  screenshot?: string;
}

export interface Check {
  id: string;
  type: CheckType;
  /** Specification section. */
  spec: string;
  title: string;
  severity: Severity;
  /** Catalog screen id where the rule is visible. */
  screen: string;
  profile: string;
  /** Returns what contradicts the rule; an empty list means it holds. */
  run: () => Promise<Observation[]>;
}

export interface Outcome {
  check: Omit<Check, "run">;
  classification: Classification;
  observations: Observation[];
  /** How many observations existed before trimming. */
  count: number;
  durationMs: number;
}

/** The rule cannot be decided with the data at hand (or the specification is ambiguous). */
export class Unverifiable extends Error {}

const KEPT = 3;

function trim(observations: Observation[]): Observation[] {
  const perAspect = new Map<string, number>();
  return observations.filter((o) => {
    const seen = perAspect.get(o.aspect ?? "") ?? 0;
    perAspect.set(o.aspect ?? "", seen + 1);
    return seen < KEPT;
  });
}

export async function runCheck({ run, ...check }: Check): Promise<Outcome> {
  const started = Date.now();
  const done = (classification: Classification, observations: Observation[] = []): Outcome =>
    ({ check, classification, observations: trim(observations), count: observations.length, durationMs: Date.now() - started });
  const problem = (error: unknown): Outcome => {
    if (error instanceof SystemDown) throw error;
    const observed = (error instanceof Error ? error.message : String(error)).split("\n")[0]!.slice(0, 300);
    const why = { expected: "the check can run to the end", observed, path: "" };
    // A refusal in the middle of a flow may be the product or our preparation: a person decides.
    return done(error instanceof Unverifiable || error instanceof Refused ? "needs-review" : "robot-error", [why]);
  };
  const attempt = async (): Promise<Observation[]> => {
    try { return await run(); } catch (error) {
      if (!(error instanceof ServerError)) throw error;
      return [{ expected: "no failed request (specification section 2)", observed: error.message, path: error.path, aspect: "server error" }];
    }
  };
  let first: Observation[];
  try { first = await attempt(); } catch (error) { return problem(error); }
  if (first.length === 0) return done("passed");
  // Retry once: only what happens again is a defect.
  let second: Observation[];
  try { second = await attempt(); } catch (error) { return problem(error); }
  const again = new Set(second.map((o) => o.aspect ?? ""));
  const confirmed = first.filter((o) => again.has(o.aspect ?? ""));
  return confirmed.length ? done("defect", confirmed) : done("unstable", first);
}

/* Small comparison helpers shared by the rules. */
export const cents = (value: unknown): number => Math.round(Number(value) * 100);
export const money = (value: number): string => (value / 100).toFixed(2);
export const sum = <T>(items: T[], of: (item: T) => number): number => items.reduce((total, item) => total + of(item), 0);
export function group<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const name = key(item);
    const found = out.get(name);
    if (found) found.push(item); else out.set(name, [item]);
  }
  return out;
}
export const show = (row: Row): string => JSON.stringify(row).slice(0, 200);
