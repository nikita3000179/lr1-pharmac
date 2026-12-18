# ЛР1, варіант В12 — «Аптека» (Cloudflare Workers + D1)

Адреса API: https://lr1-pharmacy.nikita3000179.workers.dev  (підставити після deploy)

Параметри: 12 записів у таблиці варіантів, limit за замовчуванням 5, Cache-Control: max-age=30.

Маршрути: GET/POST /api/medicines (запит 1), GET /api/medicines/:id, GET/POST /api/medicines/:id/sales (запит 3),
GET /api/medicines/stats (запит 2).

Запуск: npm install; npx wrangler d1 create lr1-pharmacy (database_id у wrangler.jsonc);
npx wrangler d1 execute lr1-pharmacy --remote --file=schema.sql; npx wrangler deploy; npx wrangler secret bulk .dev.vars.
Секрет ADMIN_TOKEN лише в .dev.vars (у .gitignore) і в секретах Worker.
