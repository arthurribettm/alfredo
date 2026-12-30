// A tiny system to try the starter on. Sign in with demo / demo. Delete this folder once you point at your own system.
import { createServer } from "node:http";

const guard = `<script>if (!localStorage.session) location.href = "/";</script>`;
const pages: Record<string, string> = {
  "/": `<h1>Sign in</h1>
<form onsubmit="event.preventDefault(); if (user.value === 'demo' && password.value === 'demo') { localStorage.session = 1; location.href = '/orders'; }">
<input id="user" aria-label="User"> <input id="password" type="password" aria-label="Password"> <button id="enter">Enter</button>
</form>`,
  "/orders": `${guard}<h1>Orders</h1>
<table id="orders"><tbody><tr><td>1001</td><td>100</td></tr><tr><td>1002</td><td>150</td></tr><tr><td>1003</td><td>200</td></tr></tbody></table>
<p>Total: <span id="total">450</span></p>`,
  "/customers": `${guard}<h1>Customers</h1>
<input id="search" aria-label="Name"> <button id="go" onclick="for (const li of document.querySelectorAll('li')) if (!li.textContent.includes(search.value)) li.remove()">Search</button>
<ul id="customers"><li>Ana</li><li>Bruno</li><li>Carla</li></ul>`,
};

createServer((req, res) => {
  const page = pages[req.url ?? ""];
  res.writeHead(page ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><link rel="icon" href="data:,">${page ?? "Not found"}`);
}).listen(4599, "127.0.0.1", () => console.log("Example system on http://localhost:4599 (Ctrl+C to stop)"));
