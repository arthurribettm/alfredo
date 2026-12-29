/** The same problem seen on several screens or environments is one finding with several pieces of evidence. */
import { createHash } from "node:crypto";
import type { Classification, Observation, Outcome, Severity } from "./check.js";
import { userOf, type Profile } from "./config.js";

export interface Evidence extends Observation {
  environment: string;
  screen: string;
  profile: string;
  steps: string[];
  /** How many times this check saw it in the environment. */
  occurrences: number;
}

export interface Finding {
  id: string;
  check: string;
  title: string;
  spec: string;
  type: string;
  severity: Severity;
  classification: Exclude<Classification, "passed">;
  environments: string[];
  evidence: Evidence[];
}

/** A request that fails in the server is one problem, whichever check ran into it. */
function failedRequest({ observed, path }: Observation): string | undefined {
  if (!/HTTP 5\d\d/.test(observed) || !path) return undefined;
  return path.split("?")[0]!.replace(/^\/api/, "").replace(/[A-Z]{1,3}-\d+/g, "ID");
}

const STRENGTH: Classification[] = ["passed", "robot-error", "needs-review", "unstable", "defect"];

export function buildFindings(byEnvironment: { environment: string; outcomes: Outcome[] }[]): Finding[] {
  const found = new Map<string, Finding>();
  for (const { environment, outcomes } of byEnvironment) {
    for (const outcome of outcomes) {
      if (outcome.classification === "passed") continue;
      const { check } = outcome;
      for (const observation of outcome.observations) {
        const failed = failedRequest(observation);
        const key = failed ? `server failure|${failed}` : `${check.id}|${observation.aspect ?? ""}`;
        const finding = found.get(key) ?? {
          id: `F-${createHash("sha1").update(key).digest("hex").slice(0, 8)}`,
          check: check.id, title: check.title, spec: check.spec, type: check.type, severity: check.severity,
          classification: outcome.classification, environments: [], evidence: [],
          ...(failed ? { check: "server.failure", title: `The server fails to answer ${failed}`, spec: "2", type: "health", severity: "high" as const } : {}),
        };
        found.set(key, finding);
        if (STRENGTH.indexOf(outcome.classification) > STRENGTH.indexOf(finding.classification)) finding.classification = outcome.classification;
        if (!finding.environments.includes(environment)) finding.environments.push(environment);
        const sameEnvironment = finding.evidence.filter((e) => e.environment === environment);
        const seen = sameEnvironment.find((e) => e.screen === check.screen);
        if (seen) seen.occurrences++;
        else if (sameEnvironment.length < 6) {
          finding.evidence.push({
            ...observation, environment, screen: check.screen, profile: check.profile, occurrences: 1,
            steps: observation.steps ?? [
              `Sign in to ${environment} as ${userOf(check.profile as Profile)}`,
              ...(observation.path ? [`Open ${observation.path}`] : []),
              `Compare with the rule (spec section ${check.spec}): ${check.title}`,
            ],
          });
        }
      }
    }
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return [...found.values()].sort((a, b) => STRENGTH.indexOf(b.classification) - STRENGTH.indexOf(a.classification) || rank[a.severity] - rank[b.severity] || a.check.localeCompare(b.check));
}
