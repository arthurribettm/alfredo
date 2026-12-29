# `run.json`, format version 1

Written by `npm run harborline` to `results/harborline/run.json` (or `--out <file>`). A reader must check `formatVersion` first. The version changes when a field is removed or changes meaning; new fields may be added without changing it.

Options: `--env`, `--module`, `--screen` (comma-separated), `--concurrency` (1 to 10, default 3), `--out`.

```bash
npm run harborline -- --env staging --module orders
```

## Top level

| Field | Content |
|---|---|
| `formatVersion` | `1` |
| `runId` | ISO timestamp of the start, safe as a folder name |
| `generatedAt` | ISO timestamp of the end |
| `durationMs` | Whole run |
| `concurrency` | Parallel workers used |
| `filters` | `{environments: string[], modules: string[] \| null, screens: string[] \| null}` |
| `environments` | One per environment run, see below |
| `screens` | One per catalog screen run |
| `checks` | One per rule and screen |
| `findings` | Distinct problems |
| `comparison` | Differences between environments |
| `decision` | Release decision for staging |

## `environments[]`

`{name, baseUrl, version, durationMs, checks, serverErrors}`

- `checks`: number of outcomes per classification (screen visits and rule checks).
- `serverErrors`: API responses with HTTP 5xx seen by the rule checks.

## `screens[]`

`{id, module, profile, results}`, where `results[environment]` is `{path, status, durationMs, attempts}`. `status` is the visit status of the engine (`src/types.ts`).

## `checks[]`

`{id, type, spec, title, severity, screen, profile, results}`

- `type`: `screen`, `calc`, `list`, `api`, `permission`, `validation`, `flow` or `health`.
- `spec`: section of `docs/harborline-spec.md`.
- `results[environment]`: `{classification, observations, durationMs}`. `observations` is how many contradictions were seen.

## Classification

| Value | Meaning |
|---|---|
| `passed` | The rule holds |
| `unstable` | Failed once and not on the retry |
| `defect` | Failed twice in the same way |
| `needs-review` | Cannot be decided: ambiguous specification, missing data, or the system refused a step the check needed |
| `robot-error` | The robot itself failed |

## `findings[]`

`{id, check, title, spec, type, severity, classification, environments, evidence}`

- `id`: `F-` plus 8 hex characters derived from the problem, so it is stable between runs.
- `classification`: the strongest seen in any environment (`defect` over `unstable` over `needs-review` over `robot-error`).
- `evidence[]`: `{environment, screen, profile, expected, observed, path, aspect?, steps, screenshot?, occurrences}`. At most 6 screens per environment; `occurrences` counts repeats on the same screen.
- `screenshot`: path relative to `results/harborline/`, one per finding and environment when the page could be opened.

## `comparison`

`{newInStaging, alreadyInProduction, fixedInStaging, developmentOnly}`, lists of finding ids. Only `defect` and `unstable` findings are compared. Empty unless both production and staging ran.

## `decision`

`{value, rule, reasons}`. `value` is `go`, `no-go` or `review`; `rule` is the written rule that was applied; `reasons` lists the findings behind it.

- **no-go:** a confirmed defect in staging that is new (not in production) with high or medium severity, or has high severity even if production has it too.
- **review:** staging has any other finding, or staging and production were not both run, or the run was filtered.
- **go:** otherwise.
