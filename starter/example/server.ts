// A tiny system to try the starter on. Sign in with demo / demo. Delete this folder once you point at your own system.
// Two copies run: test (PORT, default 4599) and staging (PORT - 1). Open /defect/on or /defect/off on either to break or mend it.
import { createServer } from "node:http";

const PORT = Number(process.env.PORT) || 4599;
const guard = `<script>if (!localStorage.session) location.href = "/";</script>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function start(name: string, port: number): void {
  let defect = false;
  let nextId = 4;
  const customers = new Map([["1", "Ana"], ["2", "Bruno"], ["3", "Carla"]]);

  const pages: Record<string, () => string> = {
    "/": () => `<h1>Sign in</h1>
<form onsubmit="event.preventDefault(); if (user.value === 'demo' && password.value === 'demo') { localStorage.session = 1; location.href = '/orders'; }">
<input id="user" aria-label="User"> <input id="password" type="password" aria-label="Password"> <button id="enter">Enter</button>
</form>`,
    // With the defect on, the total is wrong.
    "/orders": () => `${guard}<h1>Orders</h1>
<table id="orders"><tbody><tr><td>1001</td><td>100</td></tr><tr><td>1002</td><td>150</td></tr><tr><td>1003</td><td>200</td></tr></tbody></table>
<p>Total: <span id="total">${defect ? 440 : 450}</span></p>`,
    "/customers": () => `${guard}<h1>Customers</h1>
<form method="post" action="/customers/add"><input name="name" aria-label="New customer" required> <button>Add</button></form>
<p><input id="search" aria-label="Search"> <button id="go" onclick="for (const li of document.querySelectorAll('li')) li.hidden = !li.querySelector('span').textContent.includes(search.value)">Search</button></p>
<ul id="customers">${[...customers].map(([id, n]) => `<li><span>${esc(n)}</span>
<form method="post" action="/customers/save"><input type="hidden" name="id" value="${id}"><input name="name" aria-label="Name" value="${esc(n)}"> <button>Save</button></form>
<form method="post" action="/customers/delete"><input type="hidden" name="id" value="${id}"><button>Delete</button></form></li>`).join("")}</ul>`,
  };

  createServer(async (req, res) => {
    const url = req.url ?? "";
    if (url === "/defect/on" || url === "/defect/off") {
      defect = url.endsWith("on");
      res.end(`${name}: defect ${defect ? "on" : "off"}`);
      return;
    }
    if (req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const form = new URLSearchParams(body);
      const id = form.get("id") ?? "";
      if (url === "/customers/add") customers.set(String(nextId++), form.get("name") ?? "");
      // With the defect on, saving an edit silently keeps the old name.
      if (url === "/customers/save" && !defect && customers.has(id)) customers.set(id, form.get("name") ?? "");
      if (url === "/customers/delete") customers.delete(id);
      res.writeHead(303, { location: "/customers" }).end();
      return;
    }
    const page = pages[url];
    res.writeHead(page ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><link rel="icon" href="data:,">${page?.() ?? "Not found"}`);
  }).listen(port, "127.0.0.1", () => console.log(`Example ${name} on http://localhost:${port} (Ctrl+C to stop)`));
}

start("test", PORT);
start("staging", PORT - 1);
