// x-read-count для п'яти сторінок запиту 1 двома способами: node measure.mjs <BASE> <форма> <limit>
const [base, form = "таблетки", limit = "5"] = process.argv.slice(2);
const url = (extra) => `${base}/api/medicines?form=${encodeURIComponent(form)}&expires_before=2099-12-31&limit=${limit}${extra}`;
const get = async (u) => { const r = await fetch(u); return { code: r.status, reads: r.headers.get("x-read-count"), body: await r.json() }; };
console.log(`== зсув (form=${form}, limit=${limit})`);
for (let p = 0; p < 5; p++) {
  const offset = p * +limit, r = await get(url(`&offset=${offset}`));
  console.log(`сторінка ${p + 1} offset=${offset} код=${r.code} x-read-count=${r.reads} записів=${r.body.items.length}`);
}
console.log(`== курсор (form=${form}, limit=${limit})`);
let cursor = "";
for (let p = 0; p < 5; p++) {
  const r = await get(url(cursor && `&cursor=${cursor}`));
  console.log(`сторінка ${p + 1} cursor=${cursor || "-"} код=${r.code} x-read-count=${r.reads} записів=${r.body.items.length}`);
  cursor = r.body.next_cursor;
  if (!cursor) break;
}
