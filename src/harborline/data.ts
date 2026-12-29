/** One read of an environment as admin, shared by the calculation checks. */
import { Api, pool, type RecordPage, type Row } from "./api.js";

const LISTS = ["customers", "orders", "returns", "products", "stock", "movements", "transfers", "counts", "warehouses",
  "suppliers", "purchase-orders", "receipts", "invoices", "payments", "credit-notes", "deliveries", "vehicles", "drivers",
  "users", "audit", "categories", "reorder"] as const;
const RECORDS = ["customers", "orders", "returns", "products", "transfers", "purchase-orders", "receipts", "invoices",
  "vehicles", "locations", "warehouses"] as const;
export type ListName = (typeof LISTS)[number];
export type RecordName = (typeof RECORDS)[number];

export interface Snapshot {
  api: Api;
  lists: Record<ListName, Row[]>;
  pages: Record<ListName, Awaited<ReturnType<Api["pages"]>>>;
  records: Record<RecordName, Map<string, RecordPage>>;
  settings: Record<string, number>;
}

export async function snapshot(api: Api, concurrency: number): Promise<Snapshot> {
  const pages = {} as Snapshot["pages"];
  const lists = {} as Snapshot["lists"];
  await pool([...LISTS], concurrency, async (name) => {
    pages[name] = await api.pages(`/${name}`);
    lists[name] = pages[name].flatMap((page) => page.rows);
  });
  const records = {} as Snapshot["records"];
  // Warehouses are read before locations: location ids are only listed there.
  for (const name of ["warehouses", ...RECORDS.filter((n) => n !== "warehouses")] as RecordName[]) {
    const ids: string[] = name === "locations"
      ? [...records.warehouses.values()].flatMap((w) => w.tabs.locations!.map((l) => String(l.id)))
      : lists[name].map((row) => String(row.id ?? row.productId));
    records[name] = new Map(await pool(ids, concurrency * 2, async (id) => [id, await api.record(`/${name}/${id}`)] as const));
  }
  const form = await api.get<{ fields: { name: string; value: unknown }[] }>("/api/settings");
  const settings = Object.fromEntries(form.fields.map((f) => [f.name, Number(f.value)]));
  return { api, lists, pages, records, settings };
}
