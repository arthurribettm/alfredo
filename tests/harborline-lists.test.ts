import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPagination } from "../src/harborline/lists.js";

test("pagination checks every page, repeated records and the total", () => {
  const rows = Array.from({ length: 21 }, (_, id) => ({ id: String(id) }));
  const pages = [
    { total: 21, page: 1, pages: 2, rows: rows.slice(0, 20) },
    { total: 21, page: 2, pages: 2, rows: rows.slice(20) },
  ];
  assert.deepEqual(checkPagination(pages, (row) => row.id), []);
  assert.ok(checkPagination(pages.slice(0, 1), (row) => row.id).some((issue) => issue.observed === "20 records"));
  pages[1]!.rows = [rows[0]!];
  assert.ok(checkPagination(pages, (row) => row.id).some((issue) => issue.observed === "repeated record 0"));
});

test("an empty list has zero pages and one empty response", () => {
  assert.deepEqual(checkPagination([{ total: 0, page: 1, pages: 0, rows: [] }], String), []);
});
