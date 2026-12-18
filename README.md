# ЛР1, варіант B12 — «Аптека» (Cloudflare Workers + D1, JavaScript)

**Адреса API:** https://lr1-pharmacy.nikita3000179.workers.dev

Параметри варіанта: записів 12 (у таблиці варіантів), на сторінці 5, `Cache-Control: max-age=30`.
Платформа: Cloudflare Workers + Cloudflare D1. Мова: JavaScript (Hono, zod).

Читати може будь-хто. `POST` лише із заголовком `Authorization: Bearer <ADMIN_TOKEN>`, інакше 401.
Секрет `ADMIN_TOKEN` лежить у `.dev.vars` (у `.gitignore`) і в секретах Worker.

## Маршрути

| Метод і адреса | Що робить | Коди |
|---|---|---|
| `GET /api/medicines` | запит 1 | 200, 400 |
| `POST /api/medicines` | створити препарат | 201, 400, 401 |
| `GET /api/medicines/stats` | запит 2 | 200, 400 |
| `GET /api/medicines/:id` | один препарат | 200, 404 |
| `GET /api/medicines/:id/sales` | запит 3 | 200, 400, 404 |
| `POST /api/medicines/:id/sales` | створити продаж | 201, 400, 401, 404 |
| `PUT`, `PATCH`, `DELETE` `/api/*` | не підтримуються | 405 |

Усі відповіді `GET` з кодом 200 мають `Cache-Control: max-age=30`.

## Запит 1. Препарати заданої форми з терміном придатності до заданої дати

`GET /api/medicines?form=таблетки&expires_before=2026-12-31&limit=5&offset=0`

- `form` (обов'язковий): таблетки, сироп, мазь або краплі.
- `expires_before` (обов'язковий): дата `РРРР-ММ-ДД`. Тлумачення: «до заданої дати» включно, тобто `expires_on <= expires_before`.
- `limit` (за замовчуванням 5, 1…100), `offset` (за замовчуванням 0).
- Додатково: `cursor=РРРР-ММ-ДД_id` (сторінки за курсором; разом з `offset > 0` не можна).
- Порядок: `expires_on` за спаданням, за однакової дати `id` за спаданням.
- Відповідь: `items`, `next_offset` (або `null` на останній сторінці), `next_cursor`.
- Заголовок `x-read-count`: скільки рядків прочитала база даних.

Приклад відповіді (скорочено):

```json
{"items":[{"id":14,"name":"…","form":"таблетки","dose_mg":5,"price":20,"prescription":true,"expires_on":"2026-12-10","stock":0}],"next_offset":5,"next_cursor":"2026-12-10_14"}
```

## Запит 2. Кількість рецептурних препаратів із залишком нижче заданого

`GET /api/medicines/stats?stock_below=100`

- `stock_below` (обов'язковий): ціле від 0. Тлумачення: «нижче заданого» строго, `stock < stock_below`.
- Рецептурні: `prescription = true`.
- Відповідь: `{"stock_below":100,"count":N}`. Для порожньої вибірки `count` дорівнює 0.

## Запит 3. Продажі препарату за заданий період, від найбільшої суми

`GET /api/medicines/:id/sales?from=2026-01-01&to=2026-03-31`

- `from`, `to` (обов'язкові): дати `РРРР-ММ-ДД`, межі включно; `from` не пізніше за `to`.
- Порядок: `total` за спаданням, за однакової суми `id` за зростанням.
- Відповідь: `{"items":[{"id":…,"medicine_id":…,"sold_on":"…","qty":…,"total":…}]}`.
- Немає препарату: 404.

## Тіло POST

`POST /api/medicines`: `name` (рядок), `form` (з переліку), `dose_mg` (число 0,1…2000), `price` (1…20000), `prescription` (логічне), `expires_on` (дата), `stock` (ціле 0…10000).

`POST /api/medicines/:id/sales`: `sold_on` (дата), `qty` (ціле 1…100), `total` (число 0…200000).

Поле не того типу чи за межами: 400 з назвою поля.

## Запуск

```
npm install
npx wrangler d1 create lr1-pharmacy      # database_id у wrangler.jsonc
npx wrangler d1 execute lr1-pharmacy --remote --file=schema.sql
npx wrangler deploy
npx wrangler secret bulk .dev.vars
node --env-file=.dev.vars seed.mjs <BASE> 300 3
```
