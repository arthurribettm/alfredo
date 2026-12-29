/** The record of one end-to-end flow: what was done, what each screen then said, and what contradicts it. */
import { Api, type Reply, type Row } from "../api.js";
import { cents, money, type Observation } from "../check.js";

/** One name per kind of action, whatever record it was done on. */
export const actionKind = (path: string): string => path.replace(/[A-Z]{1,3}-\d+/g, "ID");

export class Trail {
  readonly observations: Observation[] = [];
  private readonly steps: string[];

  constructor(readonly api: Api) {
    this.steps = [`sign in as ${api.username}`];
  }

  /** Does something that has to work, and holds it against the audit log. Returns where the system sends the user. */
  async act(path: string, body: Row = {}): Promise<string> {
    const before = await this.auditSize();
    this.steps.push(`POST /api${path} ${JSON.stringify(body)}`);
    const redirect = await this.api.act(path, body);
    if (before !== undefined && (await this.auditSize())! <= before) {
      this.note(`audit: ${actionKind(path)}`, "the action is written to the audit log", "no new audit entry", "/audit");
    }
    return redirect;
  }

  /** Does something the rules forbid: it must be refused with 422 and leave `unchanged` as it was. */
  async refuse(aspect: string, path: string, body: Row, unchanged: string): Promise<void> {
    const read = async () => JSON.stringify((await this.api.send("GET", `/api${unchanged}`)).body);
    const before = await read();
    const reply: Reply = await this.api.send("POST", `/api${path}`, body);
    this.steps.push(`POST /api${path} ${JSON.stringify(body)} -> HTTP ${reply.status}`);
    if (reply.status !== 422) this.note(aspect, "refused with an explanation", `HTTP ${reply.status}`, unchanged);
    else if ((await read()) !== before) this.note(aspect, "refused and nothing changes", "refused, but the data changed", unchanged);
  }

  note(aspect: string, expected: string, observed: string, path: string): void {
    this.observations.push({ aspect, expected, observed, path, steps: [...this.steps, `open ${path}`] });
  }

  /** `same` groups several readings that are one problem. */
  is(label: string, expected: unknown, observed: unknown, path: string, same = label): void {
    if (String(expected) !== String(observed)) this.note(same, `${label}: ${expected}`, String(observed), path);
  }

  money(aspect: string, expected: number, observed: unknown, path: string): void {
    if (cents(observed) !== expected) this.note(aspect, `${aspect}: ${money(expected)}`, String(observed), path);
  }

  /** Only the administrator reads the audit log; other sessions are not held against it. */
  private async auditSize(): Promise<number | undefined> {
    return this.api.username === "admin" ? (await this.api.get<{ total: number }>("/api/audit")).total : undefined;
  }
}
