import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Catalog schema (screens.config.json)                                */
/* ------------------------------------------------------------------ */

/** A user-like action executed before the assertions of a screen. */
export const StepSchema = z.object({
  /** "expect" waits to see the selector (containing `value`, if given); "expectNone" waits for it to be gone. */
  action: z.enum(["click", "fill", "select", "press", "check", "expect", "expectNone"]),
  selector: z.string().min(1),
  /** Text to type (fill), option value (select), key name (press) or text to see (expect). Supports {{username}}, {{password}} and {{mark}}. */
  value: z.string().optional(),
});

/** A "key element" that must be on the page. Every field except `selector` is optional. */
export const ElementCheckSchema = z.object({
  selector: z.string().min(1),
  /** Human description shown in the dashboard. Defaults to the selector. */
  description: z.string().optional(),
  /** The first match must contain this text (case-sensitive substring). */
  text: z.string().optional(),
  /** The first match must be an input holding exactly this value. */
  value: z.string().optional(),
  /** The selector must match exactly N elements. */
  count: z.number().int().nonnegative().optional(),
  /** The selector must match at least N elements (default 1). */
  minCount: z.number().int().nonnegative().optional(),
  /** Every match must have a different value for this attribute (e.g. "src" to catch duplicated images). */
  uniqueAttribute: z.string().optional(),
  /** Every match must have this attribute and it must not be empty. */
  attributeNotEmpty: z.string().optional(),
});

export const ScreenSchema = z.object({
  /** Unique, kebab-case id. Used in file names and URLs of the dashboard. */
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use kebab-case (a-z, 0-9, -)"),
  /** Human title for the dashboard. */
  title: z.string().optional(),
  /** Optional module name used to select groups of screens. */
  module: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).optional(),
  /** Path relative to the environment baseUrl, or an absolute URL. */
  path: z.string().min(1),
  /** Selector that proves the page finished loading. */
  waitFor: z.string().min(1),
  /** Run the auth step (see `auth`) before opening this screen. */
  login: z.boolean().default(false),
  /** Only run in these environments (default: all). */
  environments: z.array(z.string()).optional(),
  /** Actions executed after the page loaded and before `elements`/`expectUrl`. */
  steps: z.array(StepSchema).default([]),
  /** Undoes what `steps` created, even when the screen failed. The first click must point at {{mark}}. */
  cleanup: z.array(StepSchema).optional(),
  /** Screens with the same lock never run at the same time. */
  lock: z.string().optional(),
  /** Regular expression the final URL must match (checked after the steps). */
  expectUrl: z.string().optional(),
  /** Key elements that must be present. */
  elements: z.array(ElementCheckSchema).default([]),
});

export const EnvironmentSchema = z.object({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  label: z.string().optional(),
  /** Only runs when named with --env. */
  onDemand: z.boolean().optional(),
  baseUrl: z.string().url(),
  /** Values for {{username}} and {{password}}. Use "env:VAR_NAME" to read them from the environment. */
  credentials: z
    .object({ username: z.string(), password: z.string() })
    .optional(),
});

export const AuthSchema = z.object({
  /** Login page path relative to the environment baseUrl. */
  path: z.string().default("/"),
  steps: z.array(StepSchema).min(1),
  /** Selector that is visible only after a successful login. */
  waitFor: z.string().min(1),
});

export const SettingsSchema = z
  .object({
    /** Max time for navigation, waitFor and each assertion (ms). */
    timeoutMs: z.number().int().positive().default(15_000),
    /** Screens processed in parallel. Keep it low to be polite to the target. */
    concurrency: z.number().int().positive().default(2),
    viewport: z
      .object({ width: z.number().int(), height: z.number().int() })
      .default({ width: 1280, height: 800 }),
    /** How many runs the dashboard keeps. */
    historyLimit: z.number().int().positive().default(14),
    /** Console error messages / failed request URLs matching these regexes are ignored (third-party noise). */
    ignoreConsoleErrors: z.array(z.string()).default([]),
    ignoreRequests: z.array(z.string()).default([]),
    /**
     * Extra HTTP statuses accepted for page navigations. Single-page apps on static hosting often answer 404 for
     * deep links while still rendering the page; the loaded marker must be visible to accept the response.
     */
    acceptStatus: z.array(z.number().int()).default([]),
  })
  .prefault({});

export const CatalogSchema = z.object({
  project: z.string().default("Alfredo"),
  settings: SettingsSchema,
  auth: AuthSchema.optional(),
  environments: z.array(EnvironmentSchema).min(1),
  screens: z.array(ScreenSchema).min(1),
});

export type Step = z.infer<typeof StepSchema>;
export type ElementCheck = z.infer<typeof ElementCheckSchema>;
export type Screen = z.infer<typeof ScreenSchema>;
export type Environment = z.infer<typeof EnvironmentSchema>;
export type Auth = z.infer<typeof AuthSchema>;
export type Settings = z.infer<typeof SettingsSchema>;
export type Catalog = z.infer<typeof CatalogSchema>;

/* ------------------------------------------------------------------ */
/* Result schema (results/run-*.json)                                  */
/* ------------------------------------------------------------------ */

export type CheckStatus = "pass" | "fail" | "skipped";
export type ScreenStatus = "passed" | "flaky" | "defect" | "robot-error" | "needs-review" | "not-run";

export interface CheckResult {
  name: string;
  status: CheckStatus;
  message?: string;
  failureKind?: "defect" | "robot-error" | "needs-review";
}

export interface ScreenResult {
  screen: string;
  title: string;
  environment: string;
  url: string;
  status: ScreenStatus | "pass" | "fail";
  durationMs: number;
  /** 1 = passed or failed on the first try. */
  attempts: number;
  /** True when it failed at first and passed on a retry. Worth a look: it is a flake signal. */
  flaky: boolean;
  checks: CheckResult[];
  consoleErrors: string[];
  failedRequests: string[];
  /** Path relative to the results directory. Only set on failure. */
  screenshot?: string;
}

export interface RunSummary {
  total: number;
  passed: number;
  failed: number;
  flaky: number;
  defect: number;
  robotError: number;
  needsReview?: number;
  notRun: number;
  checks: number;
  checksPassed: number;
  /** 0-100, one decimal. */
  passRate: number;
}

export interface RunResult {
  id: string;
  project: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  trigger: string;
  commit?: string;
  environments: { name: string; label: string; baseUrl: string }[];
  summary: RunSummary;
  results: ScreenResult[];
}
