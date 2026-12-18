// Збирає вивід усіх команд звіту в out.txt: node --env-file=.dev.vars collect.mjs <BASE>
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const base = process.argv[2]?.replace(/\/$/, "");
const token = process.env.ADMIN_TOKEN;
if (!base || !token) { console.error("використання: node --env-file=.dev.vars collect.mjs https://<адреса>"); process.exit(1); }
const host = new URL(base).hostname, isLocal = ["localhost", "127.0.0.1"].includes(host);
let out = "";
const log = (s = "") => { out += s + "\n"; console.log(s); };
const FORM = "таблетки";

async function req(method, path, { body, auth } = {}) {
  const headers = { "content-type": "application/json" };
  if (auth) headers.authorization = `Bearer ${token}`;
  const r = await fetch(base + path, { method, headers, body });
  const h = (n) => r.headers.get(n) ?? "-";
  return { r, text: await r.text(), line: `${r.status} cache-control: ${h("cache-control")} x-read-count: ${h("x-read-count")}` };
}
async function show(cmd, method, path, opts) {
  log(`$ ${cmd}`);
  const x = await req(method, path, opts);
  log(x.line); log(x.text); log();
  return x;
}
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 30 });
  return r.error ? { ok: false, text: String(r.error.message) } : { ok: r.status === 0, text: (r.stdout || "") + (r.stderr || "") };
};

log(`BASE = ${base}\n`);
log("===== 4.0  ПЕРЕВІРКИ КРОКУ 2.4 =====\n");
const q1 = `/api/medicines?form=${FORM}&expires_before=2027-12-31`;
const p1 = await show(`node req.mjs GET "$BASE${q1}"`, "GET", q1);
const first = JSON.parse(p1.text);
const id = first.items[0].id;
await show(`node req.mjs GET "$BASE${q1}&offset=${first.next_offset}"`, "GET", `${q1}&offset=${first.next_offset}`);
await show(`node req.mjs GET "$BASE/api/medicines/stats?stock_below=100"`, "GET", "/api/medicines/stats?stock_below=100");
await show(`node req.mjs GET "$BASE/api/medicines/stats?stock_below=0"   # без записів`, "GET", "/api/medicines/stats?stock_below=0");
await show(`node req.mjs GET "$BASE/api/medicines/${id}"`, "GET", `/api/medicines/${id}`);
await show(`node req.mjs GET "$BASE/api/medicines/${id}/sales?from=2026-01-01&to=2026-12-31"`, "GET", `/api/medicines/${id}/sales?from=2026-01-01&to=2026-12-31`);
await show(`node req.mjs POST "$BASE/api/medicines"   # без токена: 401`, "POST", "/api/medicines", { body: "{}" });
await show(`POST /api/medicines з токеном і prescription рядком: 400`, "POST", "/api/medicines", { auth: true,
  body: JSON.stringify({ name: "x", form: "сироп", dose_mg: 5, price: 10, prescription: "так", expires_on: "2028-01-01", stock: 1 }) });
await show(`node req.mjs GET "$BASE/api/medicines/999999"   # 404`, "GET", "/api/medicines/999999");
await show(`node req.mjs GET "$BASE/api/medicines?limit=2"   # 400`, "GET", "/api/medicines?limit=2");
await show(`node req.mjs DELETE "$BASE/api/medicines/${id}"   # 405`, "DELETE", `/api/medicines/${id}`);

log("===== 4.0  checks.mjs =====\n");
log("$ node --env-file=.dev.vars checks.mjs $BASE");
log(run(process.execPath, ["--env-file=.dev.vars", "checks.mjs", base]).text);

log("===== 4.1  ЗЗОВНІ =====\n");
if (isLocal) log("(локальна адреса: nslookup, RDAP і curl пропущено; запустіть для адреси workers.dev)\n");
else {
  log(`$ nslookup ${host}`);
  const ns = run("nslookup", [host]); log(ns.text);
  const after = ns.text.slice(Math.max(ns.text.indexOf("Name:"), ns.text.indexOf("Имя:"), ns.text.indexOf("Ім'я:"), 0));
  const ip = (after.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/) ?? [])[1] ?? null;   // перша IPv4 після імені (не адреса DNS-сервера)
  if (ip) {
    log(`$ node -e "fetch('https://rdap-bootstrap.arin.net/bootstrap/ip/${ip}').then((r) => r.json()).then((d) => console.log(d.name))"`);
    try { log((await (await fetch(`https://rdap-bootstrap.arin.net/bootstrap/ip/${ip}`)).json()).name); } catch (e) { log("помилка RDAP: " + e.message); }
    log();
  } else log("(IPv4 з nslookup не знайдено: виконайте RDAP вручну)\n");
  log(`$ curl.exe -si ${base}/api/medicines/${id}`);
  log(run(process.platform === "win32" ? "curl.exe" : "curl", ["-si", `${base}/api/medicines/${id}`]).text);
}

log("===== 4.4  ВИТРАТА КВОТИ =====\n");
log(`$ node measure.mjs $BASE ${FORM} 5`);
log(run(process.execPath, ["measure.mjs", base, FORM, "5"]).text);
log("# для порівняння, сторінки на межі й за межею списку");
for (const o of [70, 100]) {
  const x = await req("GET", `/api/medicines?form=${FORM}&expires_before=2099-12-31&offset=${o}`);
  log(`offset=${o} ${x.line}`);
}
log();

log("===== 4.3  СЕКРЕТИ В ІСТОРІЇ GIT =====\n");
log(`$ git log --all -p | grep -E 'ADMIN_TOKEN=|"private_key":'`);
const g = run("git", ["log", "--all", "-p"]);
if (!g.ok) log("(це не git-репозиторій або немає комітів: виконайте після git commit)");
else { const hits = g.text.split("\n").filter((l) => /ADMIN_TOKEN=|"private_key":/.test(l)); log(hits.length ? `ЗНАЙДЕНО ${hits.length} збігів: секрет в історії!` : "(порожній вивід: секретів в історії немає)"); }
log("$ git status --short"); log(run("git", ["status", "--short"]).text || "(порожньо)");

writeFileSync("out.txt", out, "utf8");
console.log("\nГотово: вивід записано в out.txt");
