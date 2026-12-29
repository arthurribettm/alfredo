/** A signed-in API client. Every sign-in gets its own private copy of the data, so checks can write freely. */
import { PASSWORD, type Env } from "./config.js";

/** Harborline stopped answering: the run must stop instead of reporting hundreds of false results. */
export class SystemDown extends Error {}

export type Row = Record<string, any>;
export interface Reply { status: number; body: any; ms: number }
export interface RecordPage { title: string; fields: Row; tabs: Record<string, Row[]>; actions: { label: string; href: string }[] }

/** A read that failed inside the server: that is the product, not the robot. */
export class ServerError extends Error {
  constructor(readonly path: string, message: string) { super(message); }
}

/** Every 5xx answer seen by any client, per environment. */
export const serverErrors: { env: string; request: string; status: number }[] = [];

export class Api {
  private cookie = "";
  private password?: string;
  private wrote = false;
  constructor(readonly env: Env, readonly username: string) {}

  static async login(env: Env, username: string, password = PASSWORD): Promise<Api> {
    const api = new Api(env, username);
    const reply = await api.send("POST", "/api/login", { username, password });
    if (reply.status !== 200) throw new Error(`login of ${username} failed: HTTP ${reply.status}`);
    api.password = password;
    return api;
  }

  /**
   * Harborline keeps only the newest sessions (about 200), so a long-lived one can be dropped mid-run.
   * A dropped session is signed in again, unless it had changed data: the new copy would not have the changes.
   */
  async send(method: "GET" | "POST", path: string, body?: unknown): Promise<Reply> {
    let reply = await this.request(method, path, body);
    if (reply.status === 401 && this.password !== undefined && path !== "/api/login") {
      if (this.wrote) throw new Error(`session of ${this.username} was dropped after it had changed data`);
      this.cookie = (await Api.login(this.env, this.username, this.password)).cookie;
      reply = await this.request(method, path, body);
    }
    if (method === "POST" && reply.status === 200 && path !== "/api/login") this.wrote = true;
    return reply;
  }

  private async request(method: "GET" | "POST", path: string, body?: unknown): Promise<Reply> {
    const started = performance.now();
    let response: Response;
    let text: string;
    try {
      response = await fetch(this.env.baseUrl + path, {
        method,
        redirect: "manual",
        headers: { cookie: this.cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      text = await response.text();
    } catch (error) {
      const code = String((error as { cause?: { code?: string } }).cause?.code ?? "");
      if (code === "ECONNREFUSED") throw new SystemDown(`${this.env.name} (${this.env.baseUrl}) refuses connections`);
      throw error;
    }
    const cookie = response.headers.get("set-cookie");
    if (cookie) this.cookie = cookie.split(";")[0]!;
    if (response.status >= 500) serverErrors.push({ env: this.env.name, request: `${method} ${path}`, status: response.status });
    let parsed: any = text;
    try { parsed = JSON.parse(text); } catch { /* HTML */ }
    return { status: response.status, body: parsed, ms: performance.now() - started };
  }

  async get<T = any>(path: string): Promise<T> {
    const reply = await this.send("GET", path);
    if (reply.status !== 200) {
      const message = `GET ${path} as ${this.username}: HTTP ${reply.status}`;
      throw reply.status >= 500 ? new ServerError(path.replace(/^\/api/, ""), message) : new Error(message);
    }
    return reply.body as T;
  }

  /** Performs an action that the flow needs to succeed. */
  async act(path: string, body: Row = {}): Promise<string> {
    const reply = await this.send("POST", `/api${path}`, body);
    if (reply.status !== 200) throw new Refused(path, body, reply);
    return String(reply.body.redirect ?? "");
  }

  /** All pages of a list, in order. */
  async pages(path: string): Promise<{ total: number; page: number; pages: number; rows: Row[]; totals?: Row }[]> {
    const join = path.includes("?") ? "&" : "?";
    const first = await this.get(`/api${path}${join}page=1`);
    const out = [first];
    for (let page = 2; page <= first.pages; page++) out.push(await this.get(`/api${path}${join}page=${page}`));
    return out;
  }

  async all(path: string): Promise<Row[]> {
    return (await this.pages(path)).flatMap((page) => page.rows);
  }

  record(path: string): Promise<RecordPage> {
    return this.get<RecordPage>(`/api${path}`);
  }
}

export class Refused extends Error {
  constructor(readonly path: string, readonly sent: Row, readonly reply: Reply) {
    super(`POST ${path} ${JSON.stringify(sent)} -> HTTP ${reply.status} ${JSON.stringify(reply.body).slice(0, 160)}`);
  }
}

export async function pool<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await work(items[index]!);
    }
  }));
  return out;
}
