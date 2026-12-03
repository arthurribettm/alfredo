# 02 · Mapping your screens into the catalog

The catalog is the heart of the robot. It is one JSON file, [`screens.config.json`](../screens.config.json), and **adding a screen means adding one entry**. No new code.

This chapter shows how to decide which screens go in, and how to write each entry well.

## Step 1: build the inventory

Start with a plain list. Do not open the editor yet. Good sources, in order of usefulness:

1. **The manual regression script** your QA team already runs. It is the most valuable list you have: someone decided those screens matter.
2. **Support tickets and bug history.** Which pages break most often, or hurt most when they break?
3. **Usage analytics or server logs.** Which routes do people actually open?
4. **The menu or sitemap** of the application, for the screens nobody remembers.

Put each screen in a table:

| Name | URL or click path | Needs login | Business impact if broken | Tier |
|---|---|---|---|---|
| inventory | `/inventory.html` | yes | high: customers cannot browse | 1 |
| checkout-info | `/checkout-step-one.html` | yes | high: customers cannot buy | 1 |
| menu | `/inventory.html` then click menu | yes | low | 3 |

**Tiers** decide the order you automate in: tier 1 is "the business stops if this is broken", tier 3 is "nice to have". Chapter 08 starts with the first 10 tier-1 screens.

Claude Code can build the first draft of this inventory for you. See [`prompts/01-inventory-screens.md`](prompts/01-inventory-screens.md).

## Step 2: anatomy of an entry

```json
{
  "name": "inventory",
  "title": "Product list",
  "path": "/inventory.html",
  "login": true,
  "waitFor": ".inventory_list",
  "elements": [
    { "selector": ".inventory_item", "count": 6, "description": "6 products listed" },
    { "selector": ".inventory_item_img img", "uniqueAttribute": "src", "description": "each product has its own image" }
  ]
}
```

| Field | Required | What it does |
|---|---|---|
| `name` | yes | Unique kebab-case id. Used in file names and in dashboard links. |
| `title` | no | Human name for the dashboard. |
| `path` | yes | Path relative to the environment's `baseUrl`, or an absolute URL. |
| `waitFor` | yes | A selector that is visible only when the page has really finished loading. |
| `login` | no | `true` = run the shared login step first (see below). Default `false`. |
| `environments` | no | Run only in these environments. Default: all of them. |
| `steps` | no | Actions before the assertions: `click`, `fill`, `select`, `press`, `check`. |
| `expectUrl` | no | Regular expression the URL must match after the steps (checks navigation). |
| `elements` | no | The key elements, see below. |

### Key elements

Each element entry starts with a `selector`; every other field is an optional assertion:

| Field | Meaning |
|---|---|
| `text` | The first match contains this text. |
| `value` | The first match is an input holding exactly this value. |
| `count` | Exactly N matches. |
| `minCount` | At least N matches (default 1). |
| `uniqueAttribute` | Every match has a different value for this attribute, for example `src` to catch the same image repeated everywhere. |
| `attributeNotEmpty` | Every match has this attribute, not empty. |
| `description` | Text shown in the dashboard instead of the selector. |

Every screen also gets these checks automatically: the page opens with a non-error status, the `waitFor` selector is visible, no console errors, no failed network requests.

### Environments and login

```json
"environments": [
  { "name": "server-a", "label": "Server A", "baseUrl": "https://a.example.com",
    "credentials": { "username": "robot", "password": "env:SERVER_A_PASSWORD" } },
  { "name": "server-b", "label": "Server B", "baseUrl": "https://b.example.com",
    "credentials": { "username": "robot", "password": "env:SERVER_B_PASSWORD" } }
],
"auth": {
  "path": "/login",
  "steps": [
    { "action": "fill", "selector": "#user-name", "value": "{{username}}" },
    { "action": "fill", "selector": "#password", "value": "{{password}}" },
    { "action": "click", "selector": "#login-button" }
  ],
  "waitFor": ".inventory_list"
}
```

- The robot logs in **once per environment** and reuses the session for every screen with `"login": true`. That is faster and gentler on the server.
- `env:NAME` reads the value from an environment variable, so real passwords never live in the file. Use a dedicated, low-privilege robot account.
- A "second server" can be a different URL, a different account, or both. The demo uses one URL with two accounts (`standard_user` and `problem_user`) to show real failures.

## Step 3: choose selectors that survive

Prefer, in this order:

1. `data-testid` or other attributes added for testing. Ask the developers for them: it is a small request with a big payoff.
2. Stable ids and `name` attributes (`#checkout`, `input[name=email]`).
3. Roles and semantic classes (`button[type=submit]`, `.cart_list`).
4. Text, only for things that are part of the contract (a heading, an error message).

Avoid positional selectors (`div > div:nth-child(4)`) and generated class names (`.css-1x2y3z`). They break on the next build and the failure says nothing about the product.

## Step 4: choose `waitFor` and key elements

- `waitFor` should be the **last thing that appears**: the data table, not the page frame.
- Two to four key elements per screen is plenty. Pick the ones whose absence a user would notice: the primary button, the list, the total.
- Assert a **business fact**, not decoration: "6 products", "the cart badge says 1", "the last name field keeps what was typed".

## Definition of done for one entry

- [ ] It passes on every environment where it should pass.
- [ ] You broke it on purpose (changed a selector or text) and saw it fail with a clear message.
- [ ] It passes 5 times in a row.
- [ ] A teammate can tell from the dashboard what the screen is.

## Add a screen: the 60-second version

1. Open the page in your browser and find the `waitFor` selector in DevTools.
2. Copy an existing entry, change `name`, `path`, `waitFor`.
3. `npm run robot -- --screen your-new-screen`
4. Add key elements until a deliberate break is caught.

Next: [03 · Setting up Playwright and the runner](03-setting-up-the-runner.md)
