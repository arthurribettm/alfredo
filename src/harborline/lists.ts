import { pagesFor } from "./rules.js";

export interface ListPage<Row> {
  total: number;
  page: number;
  pages: number;
  rows: Row[];
}

export interface ListIssue {
  rule: string;
  expected: string;
  observed: string;
}

/** Check every fetched page against section 2, retaining enough detail to diagnose it. */
export function checkPagination<Row>(pages: ListPage<Row>[], identity: (row: Row) => string): ListIssue[] {
  if (pages.length === 0) return [{ rule: "2.pagination", expected: "at least the first page", observed: "no pages" }];
  const issues: ListIssue[] = [];
  const first = pages[0]!;
  const expectedPages = pagesFor(first.total);
  // An empty list still has a first response even though its mathematical page count is zero.
  const responses = Math.max(1, expectedPages);
  if (pages.length !== responses) issues.push({ rule: "2.pagination", expected: `${responses} page responses`, observed: `${pages.length} page responses` });
  const seen = new Set<string>();
  let count = 0;
  for (const [index, page] of pages.entries()) {
    const expectedPage = index + 1;
    if (page.page !== expectedPage || (page.pages !== expectedPages && !(first.total === 0 && page.pages === 1)) || page.total !== first.total) {
      issues.push({ rule: "2.pagination", expected: `page ${expectedPage}, pages ${expectedPages}, total ${first.total}`, observed: `page ${page.page}, pages ${page.pages}, total ${page.total}` });
    }
    const expectedRows = Math.max(0, Math.min(20, first.total - index * 20));
    if (page.rows.length !== expectedRows) issues.push({ rule: "2.pagination", expected: `${expectedRows} rows on page ${expectedPage}`, observed: `${page.rows.length} rows` });
    for (const row of page.rows) {
      const key = identity(row);
      if (seen.has(key)) issues.push({ rule: "2.pagination", expected: "each record appears once", observed: `repeated record ${key}` });
      seen.add(key);
      count++;
    }
  }
  if (count !== first.total) issues.push({ rule: "2.pagination", expected: `${first.total} records`, observed: `${count} records` });
  return issues;
}
