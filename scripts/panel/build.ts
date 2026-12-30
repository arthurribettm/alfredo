/** `npm run dashboard`: turns a run.json into static pages that answer "can this release ship?", in English and in Portuguese. */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ENVIRONMENTS } from "../../demo-app/src/versions.js";
import { loadClean, loadCriterion, loadKey, score } from "../score.js";
import { ENV_NAMES, MODULES, PHRASES, PROBLEMS_NOBODY_PLANTED, RULES, SCREENS, SECTIONS, stepPt, valuePt } from "./pt.js";
import { headline, step } from "./words.js";

type Env = "production" | "staging" | "development";
type Lang = "en" | "pt";
interface Evidence {
  environment: Env; screen: string; profile: string; expected: string; observed: string; path: string;
  steps: string[]; screenshot?: string; aspect?: string;
}
interface Finding {
  id: string; check: string; title: string; spec: string; severity: string; classification: string;
  environments: Env[]; evidence: Evidence[];
}
export interface Run {
  formatVersion: number; generatedAt: string; durationMs: number;
  environments: { name: Env; version: string }[];
  screens: { id: string; module: string; results: Partial<Record<Env, { status: string; path: string }>> }[];
  checks: { id: string; title: string; screen: string; results: Partial<Record<Env, { classification: string }>> }[];
  findings: Finding[];
  comparison: { newInStaging: string[]; alreadyInProduction: string[]; fixedInStaging: string[]; developmentOnly: string[] };
  decision: { value: "go" | "no-go" | "review" };
}

const REPOSITORY = "https://github.com/arthurribettm/alfredo";

/** Why the blind run missed each one, from reading the robot's code against the seeded data: [English, Portuguese]. */
const MISS_REASONS: Record<string, [string, string]> = {
  R04: ["Its order-to-delivery test ships an order with one line. The defect needs three lines or more.",
    "O teste de pedido até a entrega envia um pedido com uma linha só. O defeito só aparece com três ou mais."],
  R06: ["The customer it picked pays in 15 days, so the due date never crosses into another month, which is when the date comes out a day early.",
    "O cliente escolhido paga em 15 dias, então o vencimento nunca cai em outro mês, que é quando a data sai um dia antes."],
  R07: ["It checks branch limits on lists, search and one report. The ageing report was only recalculated as an administrator, who sees every branch anyway.",
    "O limite por filial é conferido nas listas, na busca e em um relatório. O de atraso só foi recalculado como administrador, que já vê todas as filiais."],
  R11: ["It opens one record per screen. The supplier it opened has notes, and the defect only hits suppliers without notes.",
    "O robô abre um registro por tela. O fornecedor aberto tem observações, e o defeito só atinge quem não tem."],
  R18: ["The orders shipped exactly 31 days ago belong to a branch its sales user cannot see, so it tried a much older order, which is refused even with the defect.",
    "Os pedidos enviados há exatos 31 dias são de uma filial que o vendedor do teste não vê. Ele tentou um bem mais antigo, recusado mesmo com o defeito."],
  R20: ["It tries one delivery that is too heavy for a vehicle, never several deliveries adding up on the same day.",
    "O teste tenta uma entrega pesada demais para o veículo, nunca várias somadas no mesmo dia."],
};
const MISSED_PT: Record<string, string> = {
  R04: "Enviar um pedido com 3 linhas ou mais não baixa a última linha do estoque.",
  R06: "O vencimento sai um dia antes quando cai em um mês diferente do mês da fatura.",
  R07: "O relatório de atraso inclui outras filiais para quem não é administrador.",
  R11: "O resumo da página vem cortado para fornecedor sem observações e gera erro no console.",
  R18: "Uma devolução é aceita um dia depois de o prazo acabar.",
  R20: "A conferência de capacidade ignora a carga já marcada para o veículo naquele dia.",
};

const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rank: Record<string, number> = { high: 0, medium: 1, low: 2 };

export type Situation = "new" | "known" | "review" | "development" | "fixed";
export function situationOf(run: Run, finding: Finding): Situation {
  const { comparison: c } = run;
  if (c.newInStaging.includes(finding.id)) return "new";
  if (c.alreadyInProduction.includes(finding.id)) return "known";
  if (c.fixedInStaging.includes(finding.id)) return "fixed";
  if (finding.classification === "needs-review" || finding.classification === "robot-error") return "review";
  if (c.developmentOnly.includes(finding.id)) return "development";
  return "review";
}

/** The evidence to lead with: staging if the finding is there, since that is the release in question. */
const lead = (f: Finding) => f.evidence.find((e) => e.environment === "staging") ?? f.evidence[0]!;

const TABS = [
  { key: "new", file: "problems.html" },
  { key: "known", file: "known.html" },
  { key: "fixed", file: "fixed.html" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Every page of the site, by its path inside it. */
export function buildSite(run: Run, blind: Run): Map<string, string> {
  if (run.formatVersion !== 1) throw new Error(`run.json format ${run.formatVersion}; this page reads 1`);
  const site = new Map<string, string>();
  for (const lang of ["en", "pt"] as const) {
    for (const [file, html] of buildLanguage(run, blind, lang)) site.set(lang === "pt" ? `pt/${file}` : file, html);
  }
  return site;
}

function buildLanguage(run: Run, blind: Run, lang: Lang): Map<string, string> {
  const pt = lang === "pt";
  const say = (en: string, br: string) => (pt ? br : en);
  const count = (n: number, en: [string, string], br: [string, string]) => `${n} ${(pt ? br : en)[n === 1 ? 0 : 1]}`;
  const up = pt ? "../" : "";
  const version = run.environments.find((e) => e.name === "staging")?.version ?? ENVIRONMENTS.staging.version;
  const production = run.environments.find((e) => e.name === "production")?.version ?? ENVIRONMENTS.production.version;

  const moduleOf = new Map(run.screens.map((s) => [s.id, s.module]));
  const moduleName = (id: string) => (pt ? MODULES[id] : undefined) ?? id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, " ");
  const screenName = (id: string) => (pt ? SCREENS[id] : undefined) ?? id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, " ");
  const envName = (env: Env) => (pt ? ENV_NAMES[env] : env);
  /** Text the system under test wrote and that has no Portuguese is marked as English. */
  const english = (text: string) => `<span lang="en">${esc(text)}</span>`;
  const value = (text: string) => {
    if (!pt) return esc(text);
    const translated = valuePt(text);
    if (translated === undefined) return /[a-z]{3}/i.test(text) ? english(text) : esc(text);
    return translated === text && /\{.*[a-z]{3}/i.test(text) ? english(text) : esc(translated);
  };
  /** A finding with no phrase of its own is named by what was expected and seen. */
  const title = (f: Finding) => {
    if (!pt) return headline(f);
    const e = f.evidence[0]!;
    const known = PHRASES[f.id];
    if (known) return known;
    const clip = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text);
    const part = (text: string) => clip(valuePt(text) ?? text);
    return `${screenName(e.screen)}: esperado ${part(e.expected)}, obtido ${part(e.observed)}`;
  };

  const severity = (f: Finding) => ({ high: say("Serious", "Grave"), medium: say("Medium", "Médio"), low: say("Minor", "Leve") })[f.severity] ?? esc(f.severity);
  const findings = [...run.findings].sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3) || title(a).localeCompare(title(b), lang));
  const of = (key: Situation) => findings.filter((f) => situationOf(run, f) === key);
  const broke = of("new");
  const serious = broke.filter((f) => f.severity === "high").length;
  const open = findings.length - of("fixed").length;
  const decision = run.decision.value;
  const verdict = decision === "no-go"
    ? say(`Version ${version} cannot ship`, `A versão ${version} não pode sair`)
    : decision === "go"
      ? say(`Version ${version} can ship`, `A versão ${version} pode sair`)
      : say(`I cannot clear version ${version} yet`, `Ainda não dá para liberar a versão ${version}`);
  const tally = broke.length
    ? `${count(broke.length, ["new problem", "new problems"], ["problema novo", "problemas novos"])}, ${count(serious, ["serious", "serious"], ["grave", "graves"])}`
    : say("No new problems in this run", "Nenhum problema novo nesta rodada");
  const speech = broke.length
    ? say(
      `I opened ${run.screens.length} screens. ${count(broke.length, ["thing that worked has stopped working", "things that worked have stopped working"], ["", ""])}, and ${serious === 0 ? "none is" : serious === 1 ? "1 is" : `${serious} are`} serious.`,
      `Abri ${run.screens.length} telas. ${broke.length === 1 ? "1 coisa que funcionava parou de funcionar" : `${broke.length} coisas que funcionavam pararam de funcionar`}, e ${serious === 0 ? "nenhuma é grave" : serious === 1 ? "1 é grave" : `${serious} são graves`}.`,
    )
    : decision === "go"
      ? say(`I opened ${run.screens.length} screens and found no new problem. The version can ship.`, `Abri ${run.screens.length} telas e não achei nenhum problema novo. A versão pode sair.`)
      : say(`I opened ${run.screens.length} screens. I found no new problem, but there are open questions or parts I could not check.`,
        `Abri ${run.screens.length} telas. Não achei problema novo, mas há dúvidas em aberto ou partes que não consegui conferir.`);

  const pages = new Map<string, string>();
  const languages = (file: string) => {
    const en = pt ? `<a href="../${file}" lang="en" hreflang="en">English</a>` : `<span aria-current="true">English</span>`;
    const br = pt ? `<span aria-current="true">Português</span>` : `<a href="pt/${file}" lang="pt-BR" hreflang="pt-BR">Português</a>`;
    return `<p class="lang">${br} ${en}</p>`;
  };
  const document = (file: string, heading: string, body: string, kind: string, extra = "") => {
    pages.set(file, `<!doctype html>
<html lang="${pt ? "pt-BR" : "en"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(heading)} · Alfredo</title>
<link rel="icon" href="${up}alfredo.png">
<link rel="stylesheet" href="${up}style.css">${extra}
</head>
<body class="${kind}">
<a class="skip" href="#main">${say("Skip to the content", "Pular para o conteúdo")}</a>
${body}
</body>
</html>
`);
  };
  /** The menu of every page but the entrance. */
  const framed = (file: string, current: string, heading: string, body: string, kind: string, extra = "") => {
    const item = (href: string, label: string, n?: number) =>
      `<li><a href="${href}"${href === current ? ` aria-current="${file === href ? "page" : "true"}"` : ""}><span>${label}</span>${n === undefined ? "" : ` <span>${n}</span>`}</a></li>`;
    document(file, heading, `<div class="shell">
<header class="menu">
<a class="brand" href="index.html" aria-label="${say("Alfredo, back to the start", "Alfredo, voltar ao começo")}"><img src="${up}alfredo.png" alt="" width="38" height="38">Alfredo</a>
<nav aria-label="${say("Pages", "Páginas")}"><ul>
${item("problems.html", say("Problems", "Problemas"), open)}
${item("screens.html", say("Screens", "Telas"), run.screens.length)}
${item("robot.html", say("The robot's test", "Teste do robô"))}
${item("how.html", say("How it works", "Como funciona"))}
</ul></nav>
${languages(file)}
</header>
${body}
</div>`, kind, extra);
  };

  // Entrance.
  document("index.html", verdict, `<main id="main" class="entry">
${languages("index.html")}
<img class="butler" src="${up}alfredo.png" alt="${say("Alfredo, a butler carrying a covered tray", "Alfredo, um mordomo com uma bandeja coberta")}" width="512" height="512">
<div class="balloon">
<h1>${say("Excuse me.", "Com licença.")} ${verdict}.</h1>
<p>${speech}</p>
</div>
<nav class="choices" aria-label="${say("Where to go", "Para onde ir")}">
<a href="problems.html">${say("Show me what broke", "Me mostre o que quebrou")}</a>
<a href="screens.html">${say("I want to see the screens", "Quero ver as telas")}</a>
<a href="robot.html">${say("Can I trust you?", "Posso confiar em você?")}</a>
<p>${say("What is this? A robot that tests screens before a release.", "O que é isto? Um robô que testa telas antes de uma entrega.")} <a href="${REPOSITORY}${say("#readme", "/blob/main/README.pt-BR.md")}">${say("Read about it", "Saiba mais")}</a></p>
<p>${say("How do I use it on my system?", "Como usar no meu sistema?")} <a href="${REPOSITORY}${say("#use-it-on-your-own-system", "/blob/main/README.pt-BR.md#use-no-seu-sistema")}">${say("See the steps", "Veja os passos")}</a></p>
</nav>
</main>`, "start");

  // Problems: a list and a detail. Each finding is a page of its own, so it can be shared.
  const problemFile = (f: Finding) => `problem-${f.id}.html`;
  const tabOf = (f: Finding): Tab => { const s = situationOf(run, f); return s === "known" || s === "fixed" ? s : "new"; };
  const meta = (f: Finding) => {
    const where: Record<Situation, string> = {
      new: say(`It worked in production and broke in ${version}.`, `Funcionava em produção e quebrou na ${version}.`),
      known: say(`It is already broken in production, version ${production}.`, `Já está quebrado em produção, versão ${production}.`),
      fixed: say(`It was broken in production and ${version} fixed it.`, `Estava quebrado em produção e a ${version} corrigiu.`),
      development: say("It only happens in the development build.", "Só acontece na versão de desenvolvimento."),
      review: say("A person needs to decide whether this is a defect.", "Uma pessoa precisa decidir se isto é defeito."),
    };
    return `${severity(f)}. ${where[situationOf(run, f)]}`;
  };
  const row = (f: Finding, selected?: Finding) =>
    `<li><a class="row" href="${problemFile(f)}"${f === selected ? ` aria-current="page"` : ""}><i class="dot ${esc(f.severity)}" aria-hidden="true"></i><span><span class="what">${esc(title(f))}</span><span class="where">${severity(f)} · ${esc(moduleName(moduleOf.get(lead(f).screen) ?? "home"))}</span></span></a></li>`;

  const detail = (f: Finding, level: "h1" | "h2") => {
    const e = lead(f);
    const shot = e.screenshot
      ? `<a class="shot" href="${up}${esc(e.screenshot)}"><img src="${up}${esc(e.screenshot)}" alt="${esc(say(`The ${screenName(e.screen)} screen as the robot saw it. Open it full size.`, `Tela “${screenName(e.screen)}” como o robô viu. Abra em tamanho real.`))}"></a>`
      : `<p class="note">${say("There is no screenshot of this one.", "Este não tem captura de tela.")}</p>`;
    const steps = e.steps.map((raw) => {
      const told: { words: string; english?: boolean } = pt ? stepPt(raw) : step(raw);
      return `<li>${told.english ? english(told.words) : esc(told.words)}</li>`;
    }).join("");
    const calls = e.steps.map((raw) => step(raw).call).filter((c): c is string => !!c);
    const other = new Map<string, Evidence>();
    for (const x of f.evidence) {
      if (x.screen === e.screen && x.expected === e.expected && x.observed === e.observed) continue;
      other.set(`${x.screen} ${x.expected} ${x.observed}`, x);
    }
    const rule = (pt ? RULES[f.title] : f.title) ?? "";
    const section = f.spec.replace(/^(\S+) ?(.*)$/, (_, n, name) => `${n}${name ? ` (${(pt && SECTIONS[name]) || name})` : ""}`);
    return `<article>
<${level}>${esc(title(f))}</${level}>
<p class="meta">${meta(f)}</p>
<dl class="versus"><div><dt>${say("Should show", "Deveria mostrar")}</dt><dd>${value(e.expected)}</dd></div><div class="bad"><dt>${say("Showed", "Mostrou")}</dt><dd>${value(e.observed)}</dd></div></dl>
${shot}
<h3>${say("How to repeat it", "Como repetir")}</h3>
<ol>${steps}</ol>
<p class="meta">${say("Screen", "Tela")}: ${esc(screenName(e.screen))}. ${say("Seen in", "Visto em")} ${f.environments.map(envName).join(", ")}.</p>
${other.size ? `<details><summary>${say("Also seen as", "Também apareceu assim")}</summary><ul>${[...other.values()].map((x) => `<li>${esc(screenName(x.screen))} (${envName(x.environment)}): ${say("should show", "deveria mostrar")} ${value(x.expected)}; ${say("showed", "mostrou")} ${value(x.observed)}</li>`).join("")}</ul></details>` : ""}
<details><summary>${say("Technical call and rule", "Chamada técnica e regra")}</summary>
<p>${rule ? esc(rule) : english(f.title)}. ${say("Section", "Seção")} ${esc(section)} ${say("of the specification", "da especificação")}.</p>
${calls.length ? calls.map((c) => `<pre><code>${esc(c)}</code></pre>`).join("") : `<p>${say("Page", "Página")} <code>${esc(e.path)}</code></p>`}
<p><code>${esc(f.check)}</code> · <code>${f.id}</code></p>
</details>
</article>`;
  };

  const listing = (file: string, tab: Tab, selected: Finding | undefined, direct: boolean) => {
    const items = of(tab);
    const extra = tab === "new" ? [...of("review"), ...of("development")] : [];
    const labels: Record<Tab, string> = {
      new: say("New", "Novos"),
      known: say("Already there", "Já existiam"),
      fixed: say("Fixed", of("fixed").length === 1 ? "Corrigido" : "Corrigidos"),
    };
    const status = direct ? "p" : "h1";
    const empty: Record<Tab, string> = {
      new: say("No new problems in this run.", "Nenhum problema novo nesta rodada."),
      known: say("Nothing was already broken in production.", "Nada já estava quebrado em produção."),
      fixed: say("This version fixed nothing that was broken in production.", "Esta versão não corrigiu nada que estava quebrado em produção."),
    };
    const rows = (list: Finding[]) => `<ul class="rows">${list.map((f) => row(f, selected)).join("\n")}</ul>`;
    const body = `<section class="list" aria-label="${say("List of problems", "Lista de problemas")}">
<div class="status ${decision}"><${status}>${verdict}</${status}><p>${tally}</p></div>
<nav class="tabs" aria-label="${say("Which problems", "Quais problemas")}">${TABS.map((t) => `<a href="${t.file}"${t.key === tab ? ` aria-current="${direct ? "true" : "page"}"` : ""}>${labels[t.key]} ${of(t.key).length}</a>`).join("")}</nav>
${items.length ? rows(items) : `<p class="note">${empty[tab]}</p>`}
${extra.length ? `<h2 class="extra">${say("For a person to decide, or only in development", "Para uma pessoa decidir, ou só em desenvolvimento")}</h2>${rows(extra)}` : ""}
</section>
<main id="main" class="detail" tabindex="-1">
${direct ? `<p class="back"><a href="${TABS.find((t) => t.key === tab)!.file}">${say("Back to the list", "Voltar para a lista")}</a></p>` : ""}
${selected ? detail(selected, direct ? "h1" : "h2") : `<p class="note">${empty[tab]}</p>`}
</main>
<script>document.querySelector(".row[aria-current]")?.scrollIntoView({block:"nearest"})</script>`;
    framed(file, "problems.html", direct && selected ? title(selected) : `${say("Problems", "Problemas")}: ${labels[tab]}`, body, direct ? "problems one" : "problems");
  };
  for (const t of TABS) listing(t.file, t.key, of(t.key)[0], false);
  for (const f of findings) listing(problemFile(f), tabOf(f), f, true);

  // Screens: one square per screen, grouped by module. Red is a problem in the version under test.
  const onScreen = (id: string) => findings.filter((f) => f.evidence.some((e) => e.environment === "staging" && e.screen === id));
  const flagged = run.screens.filter((s) => onScreen(s.id).length);
  const unsure = (s: Run["screens"][number]) => {
    const status = s.results.staging?.status;
    return !status ? say("not opened", "não foi aberta") : status === "passed" || status === "flaky" ? "" : say("needs a person to look", "precisa de alguém olhar");
  };
  const modules = [...new Set(run.screens.map((s) => s.module))];
  const rooms = modules.map((module) => {
    const screens = run.screens.filter((s) => s.module === module);
    const bad = screens.filter((s) => onScreen(s.id).length).length;
    const squares = screens.map((s) => {
      const name = screenName(s.id);
      const n = onScreen(s.id).length;
      if (n) return `<li><a class="sq bad" href="#s-${s.id}" title="${esc(name)}" aria-label="${esc(`${name}: ${count(n, ["problem", "problems"], ["problema", "problemas"])}`)}">!</a></li>`;
      const doubt = unsure(s);
      return `<li class="sq${doubt ? " maybe" : ""}" title="${esc(name)}">${doubt ? `<span aria-hidden="true">?</span>` : ""}<span class="sr">${esc(name)}: ${doubt || say("no problem", "sem problema")}</span></li>`;
    }).join("");
    const columns = Math.min(5, Math.max(3, Math.ceil(screens.length / 3)));
    return `<section class="room" style="--columns:${columns}"><h2>${esc(moduleName(module))}</h2><p>${bad ? count(bad, ["with a problem", "with a problem"], ["com problema", "com problema"]) : say("all fine", "tudo certo")}</p><ul>${squares}</ul></section>`;
  }).join("\n");
  const panels = flagged.map((s, i) => {
    const [first, ...rest] = onScreen(s.id);
    const e = first!.evidence.find((x) => x.environment === "staging" && x.screen === s.id)!;
    return `<section class="panel${i === 0 ? " first" : ""}" id="s-${s.id}" tabindex="-1">
<p class="meta">${esc(moduleName(s.module))} · ${esc(screenName(s.id))}</p>
<h2>${esc(title(first!))}</h2>
${e.screenshot ? `<img src="${up}${esc(e.screenshot)}" alt="${esc(say(`The ${screenName(s.id)} screen`, `Tela “${screenName(s.id)}”`))}" loading="lazy">` : ""}
<dl><dt>${say("Should show", "Deveria mostrar")}</dt><dd>${value(e.expected)}</dd><dt>${say("Showed", "Mostrou")}</dt><dd class="bad">${value(e.observed)}</dd></dl>
<p><a class="button" href="${problemFile(first!)}">${say("See how to repeat it", "Ver como repetir")}</a></p>
${rest.length ? `<h3>${say("Also on this screen", "Também nesta tela")}</h3><ul>${rest.map((f) => `<li><a href="${problemFile(f)}">${esc(title(f))}</a></li>`).join("")}</ul>` : ""}
<p class="back"><a href="#plan">${say("Back to the screens", "Voltar para as telas")}</a></p>
</section>`;
  }).join("\n");
  // Outline the square whose summary is showing, without any script.
  const selectedCss = flagged.map((s, i) => `body:has(#s-${s.id}:target) a[href="#s-${s.id}"]${i === 0 ? `,body:not(:has(.panel:target)) a[href="#s-${s.id}"]` : ""}`).join(",");
  framed("screens.html", "screens.html", say("Screens", "Telas"), `<main id="main" class="plan" tabindex="-1">
<div class="plan-head" id="plan"><img src="${up}alfredo.png" alt="" width="46" height="46"><div><h1>${verdict}</h1>
<p>${flagged.length
    ? say("Each square is a screen of the system. Choose a red one.", "Cada quadrado é uma tela do sistema. Clique numa vermelha.")
    : say("Each square is a screen of the system. None has a problem in this run.", "Cada quadrado é uma tela do sistema. Nenhuma tem problema nesta rodada.")}</p></div></div>
<p class="legend"><span><i class="sq"></i> ${say("no problem", "sem problema")}</span><span><i class="sq bad">!</i> ${say("has a problem", "com problema")}</span>${run.screens.some((s) => !onScreen(s.id).length && unsure(s)) ? `<span><i class="sq maybe">?</i> ${say("to check", "a conferir")}</span>` : ""}</p>
<div class="rooms">${rooms}</div>
</main>
<aside class="side" aria-label="${say("Summary of the chosen screen", "Resumo da tela escolhida")}">${panels || `<p class="note">${say("No screen has a problem.", "Nenhuma tela com problema.")}</p>`}</aside>`,
    "screens", selectedCss ? `\n<style>${selectedCss}{outline:3px solid #1f3d6e;outline-offset:2px}</style>` : "");

  // The robot's test: the numbers come from scoring the blind run, whatever run the rest shows.
  const result = score(blind.findings, loadKey(), loadCriterion(), loadClean());
  const shown = new Set(run.findings.map((f) => f.id));
  const linked = (id: string | undefined, text: string) => (id ? `<a href="problem-${id}.html">${text}</a>` : text);
  const misses = result.defects.filter((d) => !d.found).map(({ defect }) =>
    `<li><h3>${esc(pt ? MISSED_PT[defect.id] ?? "" : defect.description) || english(defect.description)}</h3><p>${esc(MISS_REASONS[defect.id]?.[pt ? 1 : 0] ?? say("Not analysed.", "Não analisado."))}</p></li>`).join("\n");
  const unplanted = result.unplanted.filter((p) => p.findings.length);
  const extras = unplanted.map((p) => {
    const known = pt ? PROBLEMS_NOBODY_PLANTED[p.id] : p.title;
    return `<li>${linked(p.findings.find((x) => shown.has(x)), known ? esc(known) : english(p.title))}</li>`;
  }).join("\n");
  const doubts = blind.findings.filter((f) => result.needsReview.includes(f.id))
    .map((f) => `<li>${linked(shown.has(f.id) ? f.id : undefined, esc(title(f)))}</li>`).join("");
  const missed = result.missed.length;
  const clean = result.unexplained.length
    ? say(`${count(result.unexplained.length, ["finding", "findings"], ["", ""])} could not be explained and may be a false alarm.`,
      `${count(result.unexplained.length, ["", ""], ["achado não foi explicado e pode ser alarme falso", "achados não foram explicados e podem ser alarmes falsos"])}.`)
    : say(`On a build with the planted defects removed, the robot raised no false alarm, but it did raise a question about the specification, below.`,
      `Numa versão sem os defeitos plantados, o robô não deu alarme falso, mas levantou uma dúvida sobre a especificação, logo abaixo.`);
  framed("robot.html", "robot.html", say("Can I trust you?", "Posso confiar em você?"), `<main id="main" class="text" tabindex="-1">
<h1>${say("Can I trust you?", "Posso confiar em você?")}</h1>
<p class="lead">${say(`Up to a point. In a blind test I found ${result.found} of the ${result.defects.length} defects planted in Harborline.`,
    `Até certo ponto. Num teste às cegas, achei ${result.found} dos ${result.defects.length} defeitos plantados no Harborline.`)}</p>
<p>${say("One AI session built Harborline and hid the defects in it. Another session of the same model wrote the robot with the specification and the running system to explore, without seeing the code or the list of defects. It ran several times while being built; the last two full runs gave the same findings, and the last one is kept unchanged.",
    "Uma sessão de IA construiu o Harborline e escondeu os defeitos. Outra sessão do mesmo modelo escreveu o robô com a especificação e o sistema no ar para explorar, sem ver o código nem a lista de defeitos. Ele rodou várias vezes enquanto era construído; as duas últimas rodadas completas deram os mesmos achados, e a última está guardada sem alteração.")}</p>
<h2>${say(`${missed === 1 ? "The one that got away" : `The ${missed} that got away`}`, missed === 1 ? "O que escapou" : `Os ${missed} que escaparam`)}</h2>
<ul class="misses">${misses}</ul>
<h2>${count(unplanted.length, ["problem nobody planted", "problems nobody planted"], ["problema que ninguém plantou", "problemas que ninguém plantou"])}</h2>
<p>${say("These also show up on the build without the planted defects.", "Eles também aparecem na versão sem os defeitos plantados.")} ${clean}</p>
<ul>${extras}</ul>
${doubts ? `<h2>${say("The doubt about the specification", "A dúvida sobre a especificação")}</h2>
<p>${say("Here I did not decide. A person has to.", "Aqui eu não decidi. Precisa de uma pessoa.")}</p><ul>${doubts}</ul>` : ""}
<h2>${say("What this does not prove", "O que isso não prova")}</h2>
<ul>
<li>${say("The system is fictional and made with AI.", "O sistema é fictício e foi feito com IA.")}</li>
<li>${say("Robot and system come from the same model, so they may share blind spots and habits.", "Robô e sistema vêm do mesmo modelo, então podem ter os mesmos pontos cegos e manias.")}</li>
<li>${say("Planted defects do not show how it would do on a real system.", "Defeitos plantados não mostram como ele iria num sistema de verdade.")}</li>
<li>${say("The rule for counting a defect as found was written after the run.", "A regra para contar um defeito como achado foi escrita depois da rodada.")}</li>
</ul>
</main>`, "reading");

  const day = new Date(run.generatedAt).toLocaleDateString(pt ? "pt-BR" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  framed("how.html", "how.html", say("How it works", "Como funciona"), `<main id="main" class="text" tabindex="-1">
<h1>${say("How it works", "Como funciona")}</h1>
<p>${say(`I am a test robot. Before a release I open every screen, redo the sums and try the rules of the specification, in production, staging and development. Then I compare what each one did, to tell what the new version broke from what was already broken.`,
    `Sou um robô de teste. Antes de uma versão sair, abro todas as telas, refaço as contas e testo as regras da especificação, em produção, homologação e desenvolvimento. Depois comparo o que cada uma fez, para separar o que a versão nova quebrou do que já estava quebrado.`)}</p>
<p>${say(`These pages come from one run on ${day}: ${run.screens.length} screens and ${count(run.checks.length, ["check", "checks"], ["", ""])}, in ${Math.round(run.durationMs / 1000)} seconds. Harborline, the wholesale system tested, is made up.`,
    `Estas páginas vêm de uma rodada de ${day}: ${run.screens.length} telas e ${count(run.checks.length, ["", ""], ["verificação", "verificações"])}, em ${Math.round(run.durationMs / 1000)} segundos. O Harborline, o sistema de atacado testado, é inventado. Ele é em inglês, por isso as capturas de tela aparecem em inglês.`)}</p>
<h2>${say("A defect, or my own mistake?", "É defeito ou erro meu?")}</h2>
<p>${say("When a rule fails, I try it a second time. Then:", "Quando uma regra falha, tento de novo. Aí:")}</p>
<ul>
<li>${say("It failed both times: it is a defect.", "Falhou nas duas vezes: é defeito.")}</li>
<li>${say("It failed once and then passed: unstable.", "Falhou uma vez e depois passou: instável.")}</li>
<li>${say("The data does not allow a decision, or the system refused one of my steps: a person decides.", "Os dados não permitem decidir, ou o sistema recusou um dos meus passos: uma pessoa decide.")}</li>
<li>${say("Something broke on my side: it is marked as the robot's error and does not count against the version.", "Algo quebrou do meu lado: fica marcado como erro do robô e não conta contra a versão.")}</li>
</ul>
<h2>${say("The code", "O código")}</h2>
<p><a href="${REPOSITORY}">${say("Alfredo on GitHub", "Alfredo no GitHub")}</a></p>
</main>`, "reading");

  return pages;
}

function main(): void {
  const latest = "results/harborline/run.json";
  const blindFile = "results-blind/run.json";
  const { values } = parseArgs({ options: { run: { type: "string", default: existsSync(latest) ? latest : blindFile }, out: { type: "string", default: "site" } } });
  const read = (file: string) => JSON.parse(readFileSync(file, "utf8")) as Run;
  const run = read(values.run!);
  const out = values.out!;
  const here = "scripts/panel";

  rmSync(out, { recursive: true, force: true });
  mkdirSync(path.join(out, "pt"), { recursive: true });
  for (const [file, html] of buildSite(run, read(blindFile))) writeFileSync(path.join(out, file), html);
  copyFileSync(path.join(here, "style.css"), path.join(out, "style.css"));
  cpSync(path.join(here, "fonts"), path.join(out, "fonts"), { recursive: true });
  copyFileSync("docs/assets/alfredo-icon.png", path.join(out, "alfredo.png"));
  for (const shot of new Set(run.findings.flatMap((f) => f.evidence.map((e) => e.screenshot).filter((s): s is string => !!s)))) {
    const from = path.join(path.dirname(values.run!), shot);
    if (!existsSync(from)) continue;
    mkdirSync(path.join(out, path.dirname(shot)), { recursive: true });
    copyFileSync(from, path.join(out, shot));
  }
  console.log(`Dashboard from ${values.run} in ${path.resolve(out, "index.html")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
