/** Every rule-check family. A family receives one environment and returns independent checks. */
import type { Check } from "./check.js";
import { calcChecks } from "./checks/calcs.js";
import { flowChecks } from "./checks/flows.js";
import { healthChecks } from "./checks/health.js";
import { listChecks } from "./checks/lists.js";
import { permissionChecks } from "./checks/permissions.js";
import { reportChecks } from "./checks/reports.js";
import { validationChecks } from "./checks/validations.js";
import type { Snapshot } from "./data.js";

export type Suite = (data: Snapshot) => Check[] | Promise<Check[]>;
export const SUITES: Suite[] = [calcChecks, listChecks, reportChecks, permissionChecks, validationChecks, flowChecks, healthChecks];
