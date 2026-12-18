// Власні перевірки розгорнутого API: node --env-file=.dev.vars checks.mjs <BASE>
const base = process.argv[2];
const TOKEN = process.env.ADMIN_TOKEN;
let bad = 0;
const ok = (c, msg) => { console.log(`${c ? "OK  " : "FAIL"} ${msg}`); if (!c) bad++; };
const call = async (method, path, { body, token } = {}) => {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { code: r.status, cc: r.headers.get("cache-control"), reads: r.headers.get("x-read-count"), json };
};
const sorted = (a, f, dir) => a.every((x, i) => i === 0 || (dir === "desc" ? a[i - 1][f] >= x[f] : a[i - 1][f] <= x[f]));
const FORMS = ["таблетки", "сироп", "мазь", "краплі"];
const MAX = "2099-12-31";

// запит 1
let firstId;
for (const f of FORMS) {
  const r = await call("GET", `/api/medicines?form=${encodeURIComponent(f)}&expires_before=${MAX}`);
  ok(r.code === 200 && r.json.items.length === 5, `GET medicines?form=${f} 200, 5 записів, x-read-count=${r.reads}`);
  ok(r.cc === "max-age=30", "  cache-control max-age=30");
  ok(r.json.items.every((m) => m.form === f), "  лише задана форма");
  ok(sorted(r.json.items, "expires_on", "desc"), "  expires_on за спаданням");
  firstId ??= r.json.items[0].id;
}
const bound = await call("GET", `/api/medicines?form=${encodeURIComponent("сироп")}&expires_before=2026-06-30`);
ok(bound.json.items.every((m) => m.expires_on <= "2026-06-30"), "  expires_before: межа включно (≤)");
// сторінки без повторів і пропусків: зсув і курсор дають той самий повний список
const all = async (mode) => {
  const out = []; let off = 0, cur = null;
  for (;;) {
    const q = `/api/medicines?form=${encodeURIComponent("мазь")}&expires_before=${MAX}&limit=7` + (mode === "off" ? `&offset=${off}` : cur ? `&cursor=${cur}` : "");
    const r = await call("GET", q);
    out.push(...r.json.items);
    if (mode === "off") { if (r.json.next_offset === null) break; off = r.json.next_offset; }
    else { if (!r.json.next_cursor || !r.json.items.length) break; cur = r.json.next_cursor; }
  }
  return out;
};
const A = await all("off"), B = await all("cur");
ok(new Set(A.map((m) => m.id)).size === A.length, `сторінки за зсувом без повторів (${A.length} записів)`);
ok(A.length > 0 && JSON.stringify(A.map((m) => m.id)) === JSON.stringify(B.map((m) => m.id)), "курсор дає той самий список, що й зсув");
ok((await call("GET", `/api/medicines?expires_before=${MAX}`)).code === 400, "GET medicines без form → 400");
ok((await call("GET", `/api/medicines?form=xxx&expires_before=${MAX}`)).code === 400, "GET medicines?form=xxx → 400");
ok((await call("GET", `/api/medicines?form=${encodeURIComponent("мазь")}&expires_before=2026-02-30`)).code === 400, "неіснуюча дата → 400");
ok((await call("GET", `/api/medicines?form=${encodeURIComponent("мазь")}&expires_before=${MAX}&offset=5&cursor=2099-01-01_1`)).code === 400, "cursor разом з offset → 400");
// запит 2
for (const t of [0, 1, 100, 400]) {
  const r = await call("GET", `/api/medicines/stats?stock_below=${t}`);
  ok(r.code === 200 && Number.isInteger(r.json.count) && r.cc === "max-age=30", `GET stats?stock_below=${t} ${JSON.stringify(r.json)}`);
}
ok((await call("GET", "/api/medicines/stats?stock_below=0")).json.count === 0, "  поріг 0 → 0");
ok((await call("GET", "/api/medicines/stats")).code === 400, "stats без stock_below → 400");
ok((await call("GET", "/api/medicines/stats?stock_below=-1")).code === 400, "stats?stock_below=-1 → 400");
// запит 3
const s = await call("GET", `/api/medicines/${firstId}/sales?from=2026-01-01&to=2026-12-31`);
ok(s.code === 200 && s.json.items.length > 0, `GET sales ${s.json.items.length} продажів`);
ok(sorted(s.json.items, "total", "desc"), "  total за спаданням");
ok((await call("GET", `/api/medicines/${firstId}/sales?from=2026-12-31&to=2026-01-01`)).code === 400, "from > to → 400");
ok((await call("GET", "/api/medicines/999999/sales?from=2026-01-01&to=2026-12-31")).code === 404, "sales/немає → 404");
ok((await call("GET", `/api/medicines/${firstId}`)).code === 200, "GET medicines/:id");
ok((await call("GET", "/api/medicines/999999")).code === 404, "GET medicines/немає → 404");
ok((await call("GET", "/api/medicines/abc")).code === 404, "GET medicines/abc → 404");
// запис
const good = { name: "Тест", form: "сироп", dose_mg: 5, price: 10, prescription: true, expires_on: "2028-01-01", stock: 1 };
ok((await call("POST", "/api/medicines", { body: good })).code === 401, "POST без токена → 401");
ok((await call("POST", "/api/medicines", { body: good, token: "wrong-token" })).code === 401, "POST з хибним токеном → 401");
const bad1 = await call("POST", "/api/medicines", { body: { ...good, prescription: "так" }, token: TOKEN });
ok(bad1.code === 400 && /prescription/.test(bad1.json.error), `POST prescription рядком → 400 (${bad1.json?.error})`);
ok((await call("POST", "/api/medicines", { body: { ...good, stock: 10001 }, token: TOKEN })).code === 400, "POST stock 10001 → 400");
ok((await call("POST", "/api/medicines", { body: { ...good, form: "пігулки" }, token: TOKEN })).code === 400, "POST form поза переліком → 400");
const { name, ...noName } = good;
ok((await call("POST", "/api/medicines", { body: noName, token: TOKEN })).code === 400, "POST без поля → 400");
const created = await call("POST", "/api/medicines", { body: good, token: TOKEN });
ok(created.code === 201 && created.json.prescription === true, "POST з токеном → 201");
const sale = await call("POST", `/api/medicines/${created.json.id}/sales`, { body: { sold_on: "2026-05-01", qty: 2, total: 20 }, token: TOKEN });
ok(sale.code === 201, "POST sales → 201");
ok((await call("POST", "/api/medicines/999999/sales", { body: { sold_on: "2026-05-01", qty: 2, total: 20 }, token: TOKEN })).code === 404, "POST sales до неіснуючого → 404");
ok((await call("POST", `/api/medicines/${created.json.id}/sales`, { body: { sold_on: "2026-05-01", qty: 0, total: 20 }, token: TOKEN })).code === 400, "POST sales qty 0 → 400");
for (const m of ["DELETE", "PUT", "PATCH"]) ok((await call(m, `/api/medicines/${firstId}`)).code === 405, `${m} → 405`);
console.log(bad ? `\nпровалено перевірок: ${bad}` : "\nусі перевірки пройдено");
process.exit(bad ? 1 : 0);
