/** Specification section 3: who opens what, who may do what, and that each branch sees only its own. */
import { Api, type Row } from "../api.js";
import { CATALOG, resolvePath, type CatalogScreen } from "../catalog.js";
import type { Check, Observation } from "../check.js";
import { PROFILES, userOf, type Branch, type Env, type Profile } from "../config.js";
import type { Snapshot } from "../data.js";

/** Who may do what, by the end of the action's address. "admin" alone means nobody else. */
const ACTIONS: [RegExp, Profile][] = [
  [/^\/orders\/[^/]+\/(edit|lines\/new|confirm|cancel|return)$/, "sales"],
  [/^\/orders\/[^/]+\/ship$/, "warehouse"],
  [/^\/customers\/[^/]+\/(edit|contacts\/new)$/, "sales"],
  [/^\/customers\/[^/]+\/credit$/, "finance"],
  [/^\/orders\/new$/, "sales"],
  [/^\/(products|suppliers)\/[^/]+\/(edit|price)$/, "purchasing"],
  [/^\/purchase-orders\/new$/, "purchasing"],
  [/^\/purchase-orders\/[^/]+\/(lines\/new|send|cancel)$/, "purchasing"],
  [/^\/purchase-orders\/[^/]+\/approve$/, "admin"],
  [/^\/purchase-orders\/[^/]+\/receive$/, "warehouse"],
  [/^\/invoices\/[^/]+\/pay$/, "finance"],
  [/^\/(deliveries|transfers|counts|returns)\/[^/]+\/(schedule|complete|dispatch|receive|enter|post|accept|reject)$/, "warehouse"],
  [/^\/(vehicles|drivers)\/[^/]+\/(edit|maintenance|licence)$/, "warehouse"],
];
export const roleFor = (href: string): Profile | undefined => ACTIONS.find(([pattern]) => pattern.test(href.split("?")[0]!))?.[1];
const may = (profile: Profile, role: Profile): boolean => profile === "admin" || profile === role;

/** Addresses that create something or change the whole system. */
const CREATE: [string, Profile, string][] = [
  ["/orders/new", "sales", "order-new"], ["/customers/new", "sales", "customer-new"], ["/products/new", "purchasing", "product-new"],
  ["/suppliers/new", "purchasing", "supplier-new"], ["/purchase-orders/new", "purchasing", "purchase-order-new"],
  ["/transfers/new", "warehouse", "transfer-new"], ["/counts/new", "warehouse", "count-new"], ["/vehicles/new", "warehouse", "vehicle-new"],
  ["/stock/adjust", "warehouse", "stock-adjust"], ["/users/new", "admin", "user-new"], ["/settings", "admin", "settings"],
];

/** Records that offer actions, one for each state that changes what is offered. */
const RECORDS: [list: string, query: string, screen: string][] = [
  ["orders", "status=Draft", "order-record"], ["orders", "status=Confirmed", "order-record"], ["orders", "status=Shipped", "order-record"],
  ["customers", "", "customer-record"], ["products", "", "product-record"], ["suppliers", "", "supplier-record"],
  ["purchase-orders", "status=Draft", "purchase-order-record"], ["purchase-orders", "status=Sent", "purchase-order-record"],
  ["invoices", "status=Open", "invoice-record"], ["deliveries", "status=Unscheduled", "delivery-record"], ["deliveries", "status=Scheduled", "delivery-record"],
  ["vehicles", "", "vehicle-record"], ["drivers", "", "driver-record"], ["transfers", "status=Draft", "transfer-record"],
  ["transfers", "status=In+transit", "transfer-record"], ["returns", "status=Requested", "return-record"], ["counts", "status=Open", "count-record"],
];

/** Lists that belong to a branch, and the profile that reads them. */
const BRANCHED: [list: string, profile: Profile, screen: string][] = [
  ["customers", "sales", "customer-list"], ["orders", "sales", "order-list"], ["returns", "sales", "return-list"],
  ["invoices", "finance", "invoice-list"], ["payments", "finance", "payment-list"], ["credit-notes", "finance", "credit-note-list"],
  ["stock", "warehouse", "stock-list"], ["movements", "warehouse", "movement-list"], ["counts", "warehouse", "count-list"],
  ["deliveries", "warehouse", "delivery-list"], ["vehicles", "warehouse", "vehicle-list"], ["drivers", "warehouse", "driver-list"],
  ["purchase-orders", "purchasing", "purchase-order-list"], ["receipts", "purchasing", "receipt-list"],
];
const idOf = (row: Row): string => String(row.id ?? `${row.productId}@${row.locationId}`);

function sessions(env: Env) {
  const open = new Map<string, Promise<Api>>();
  return (profile: Profile, branch: Branch = "east"): Promise<Api> => {
    const user = userOf(profile, branch);
    let api = open.get(user);
    if (!api) open.set(user, (api = Api.login(env, user)));
    return api;
  };
}

export function permissionChecks({ api: admin }: Snapshot): Check[] {
  const env = admin.env;
  const as = sessions(env);
  const checks: Check[] = [];
  const add = (id: string, screen: string, profile: string, title: string, run: () => Promise<Observation[]>) =>
    checks.push({ id: `permission.${id}`, type: "permission", spec: "3 Profiles and permissions", title, severity: "high", screen, profile, run });

  const opens = async (screen: CatalogScreen, profile: Profile): Promise<Observation[]> => {
    const allowed = screen.allowed.includes(profile);
    const api = await as(profile);
    // A forbidden user is sent to a record that exists, chosen by the administrator.
    const path = await resolvePath(allowed ? api : await as("admin"), screen.path);
    if (path === undefined) return [];
    const record = screen.path.includes("{");
    const out: Observation[] = [];
    const judge = (surface: string, status: number, address: string) => {
      const fine = allowed ? status === 200 : status === 403 || (record && status === 404);
      if (!fine) out.push({ expected: `${profile} ${allowed ? "opens" : "is refused (403)"} the ${surface}`, observed: `HTTP ${status}`, path: address, aspect: `${screen.id} ${profile} ${surface}` });
    };
    judge("screen", (await api.send("GET", path)).status, path);
    // Forms have no data address: only judge the API where the administrator gets data from it.
    if ((await (await as("admin")).send("GET", `/api${path}`)).status === 200) judge("API", (await api.send("GET", `/api${path}`)).status, `/api${path}`);
    return out;
  };
  for (const screen of CATALOG) {
    for (const profile of PROFILES) {
      if (screen.unclear.includes(profile) || profile === "admin") continue;
      add(`screen.${screen.id}.${profile}`, screen.id, profile, `${screen.id}: ${screen.allowed.includes(profile) ? "open to" : "closed to"} ${profile}`, () => opens(screen, profile));
    }
  }

  /** A forbidden POST must answer 403. 404 means the address is not one that accepts it. */
  const refused = async (profile: Profile, address: string, aspect: string): Promise<Observation[]> => {
    // An empty body changes nothing even where it is accepted, so the profile's session can be shared.
    const reply = await (await as(profile)).send("POST", `/api${address}`, {});
    if (reply.status === 403 || reply.status === 404) return [];
    return [{ expected: `${profile} is refused with 403`, observed: `HTTP ${reply.status} ${JSON.stringify(reply.body).slice(0, 120)}`, path: address, aspect, steps: [`sign in as ${userOf(profile)}`, `POST /api${address} with an empty body`] }];
  };
  for (const [address, role, screen] of CREATE) {
    for (const profile of PROFILES.filter((p) => !may(p, role))) {
      add(`post${address}.${profile}`, screen, profile, `${profile} may not POST ${address}`, () => refused(profile, address, `POST ${address} ${profile}`));
    }
  }

  for (const [list, query, screen] of RECORDS) {
    for (const profile of PROFILES.filter((p) => p !== "admin")) {
      add(`actions.${list}.${query}.${profile}`, screen, profile, `${profile} is only offered, and only allowed, their own actions on ${list}`, async () => {
        const path = `/${list}?${query}`;
        // The record is chosen among those of the user's branch, as the administrator of that branch sees it.
        const reader = await as(profile);
        const found = await reader.send("GET", `/api${path}`);
        if (found.status !== 200 || !found.body.rows?.length) return [];
        const id = found.body.rows[0].id;
        const mine = await reader.send("GET", `/api/${list}/${id}`);
        if (mine.status !== 200) return [];
        const offered: string[] = (mine.body.actions ?? []).map((a: Row) => String(a.href));
        const out: Observation[] = [];
        for (const href of offered) {
          const role = roleFor(href);
          if (role && !may(profile, role)) out.push({ expected: `"${href.replace(id, "{id}")}" is not offered to ${profile}`, observed: "it is offered", path: `/${list}/${id}`, aspect: `offered ${href.replace(id, "{id}").split("?")[0]} ${profile}` });
        }
        const everything = ((await (await as("admin")).send("GET", `/api/${list}/${id}`)).body.actions ?? []) as Row[];
        for (const action of everything) {
          const href = String(action.href).split("?")[0]!;
          const role = roleFor(href);
          if (role && !may(profile, role) && href.includes(id)) out.push(...await refused(profile, href, `POST ${href.replace(id, "{id}")} ${profile}`));
        }
        return out;
      });
    }
  }

  for (const [list, profile, screen] of BRANCHED) {
    add(`branch.${list}`, screen, profile, `${list}: a branch user sees only their branch`, async () => {
      const east = await as(profile);
      const mid = await as(profile, "mid");
      const [mine, theirs] = await Promise.all([east.all(`/${list}`), mid.all(`/${list}`)]);
      const own = new Set(mine.map(idOf));
      const shared = theirs.filter((row) => own.has(idOf(row)));
      const out: Observation[] = [];
      if (shared.length) out.push({ expected: "no record visible to two branches", observed: `${shared.length} rows seen by both, e.g. ${idOf(shared[0]!)}`, path: `/${list}`, aspect: `${list} list` });
      const foreign = theirs.find((row) => !own.has(idOf(row)) && row.id);
      if (foreign) {
        const address = `/${list}/${foreign.id}`;
        const status = (await east.send("GET", `/api${address}`)).status;
        // 404 also covers lists that have no record page.
        if (status === 200) out.push({ expected: "a record of another branch is refused", observed: "HTTP 200", path: address, aspect: `${list} record`, steps: [`sign in as ${east.username}`, `open ${address}, a record of ${mid.username}'s branch`] });
      }
      return out;
    });
  }

  add("branch.search", "search", "sales", "Search finds nothing from another branch", async () => {
    const theirs = await (await as("sales", "mid")).all("/customers");
    const east = await as("sales");
    const own = new Set((await east.all("/customers")).map((row) => row.name));
    const other = theirs.find((row) => !own.has(row.name));
    if (!other) return [];
    const reply = await east.get(`/api/search?q=${encodeURIComponent(other.name)}`);
    return JSON.stringify(reply.rows ?? reply).includes(String(other.id))
      ? [{ expected: "no result from another branch", observed: `${other.id} is found`, path: `/search?q=${encodeURIComponent(other.name)}` }] : [];
  });
  add("branch.report", "report-order-pipeline", "sales", "A branch user's report counts only their branch's orders", async () => {
    const east = await as("sales");
    const listed = (await east.pages("/orders"))[0]!.total;
    const reported = (await east.pages("/reports/order-status"))[0]!.totals?.orders;
    return Number(reported) === listed ? [] : [{ expected: `${listed} orders, as in this user's order list`, observed: `${reported} orders`, path: "/reports/order-status" }];
  });

  add("login.inactive", "dashboard", "sales", "An inactive user cannot sign in", async () => {
    const reply = await new Api(env, "sales.former").send("POST", "/api/login", { username: "sales.former", password: "harbor123" });
    return reply.status === 200 ? [{ expected: "sales.former cannot sign in", observed: "signed in", path: "/login" }] : [];
  });
  add("login.anonymous", "dashboard", "admin", "Without signing in there is no data", async () => {
    const out: Observation[] = [];
    for (const path of ["/api/orders", "/api/users", "/api/reports/margin"]) {
      const reply = await new Api(env, "nobody").send("GET", path);
      if (reply.status !== 401) out.push({ expected: "HTTP 401", observed: `HTTP ${reply.status}`, path, aspect: path });
    }
    return out;
  });
  return checks;
}
