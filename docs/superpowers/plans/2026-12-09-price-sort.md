# Сортировка выдачи по цене — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Клик по заголовку «Цена» («Мин. цена» в сравнении) упорядочивает всю найденную выдачу по цене, а не только показанные строки.

**Architecture:** В `SearchQuery` появляется поле `sort`. Main-процесс превращает его в один из готовых фрагментов `ORDER BY` — строка из renderer в SQL не попадает. В режиме сравнения группы собираются в коде, поэтому сортируются там же перед обрезкой.

**Tech Stack:** Electron main (TypeScript, better-sqlite3, FTS5), renderer на React 19. Проверка — скрипт на `node:assert` + `node:sqlite`, без тестового фреймворка.

**Spec:** `docs/superpowers/specs/2026-12-09-price-sort-design.md`

## Global Constraints

- Три состояния по кругу: `relevance` → `priceAsc` → `priceDesc` → `relevance`. По умолчанию `relevance`.
- Позиции без цены и с ценой `0` — всегда в конце, в обоих направлениях.
- Сортировка по `items.price`, не по акционной цене.
- Порядок `relevance` обязан остаться ровно прежним.
- Новых зависимостей нет. Комментарии и тексты интерфейса — на русском, в стиле окружающего кода.
- Коммиты — только если пользователь разрешил; сообщения в стиле истории (`git log --oneline`).

## Review Focus

- Неизвестное или отсутствующее `sort` из renderer → порядок по совпадению, без ошибки. Закреплено в `check:sort` (Task 1).
- Цена `NULL` и `0` при `priceDesc` не всплывают наверх. Закреплено в `check:sort` (Task 1).
- Товар, у которого одно предложение с ценой 0, а другое с настоящей: «Мин. цена» — настоящая, группа не тонет в конец. Ручная проверка (Task 2, шаг 6).
- Запрос с опечаткой («аэртл»): исправленная выдача тоже отсортирована. Ручная проверка (Task 2, шаг 6).
- Переключение «Список» ↔ «Сравнение цен» и смена фильтров не сбрасывают сортировку; заголовок доступен с клавиатуры (Tab, Enter). Ручная проверка (Task 2, шаг 6).

---

### Task 1: Сортировка в main-процессе

**Files:**
- Create: `electron/db/repo/sort.ts`
- Create: `scripts/check-sort.mts`
- Modify: `electron/db/repo/search.ts` (`SearchQuery` 9–17, `ORDER BY` 236–250, `prices` 371, обрезка 392–394)
- Modify: `shared/types.ts` (реэкспорт типов, строки 13–14 и 29–30)
- Modify: `package.json` (scripts)

**Interfaces:**
- Produces:
  - `type SearchSort = 'relevance' | 'priceAsc' | 'priceDesc'` — из `sort.ts`, реэкспорт через `@shared/types`
  - `priceOrderSql(sort: unknown): string | null` — ключи `ORDER BY` по цене для таблицы с алиасом `i`; `null` для `relevance` и любого неизвестного значения
  - `sortGroupsByPrice<T extends { minPrice: number | null }>(groups: T[], sort: unknown): T[]` — новый массив; при `relevance`/неизвестном порядок не меняется
  - `SearchQuery.sort?: SearchSort`

`sort.ts` не импортирует ничего из проекта: его грузит проверочный скрипт в обычном Node, где `better-sqlite3` под Electron не собран.

- [ ] **Step 1: Написать `scripts/check-sort.mts`**

```ts
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { priceOrderSql, sortGroupsByPrice } from '../electron/db/repo/sort.ts'

const db = new DatabaseSync(':memory:')
db.exec(`CREATE TABLE items(id INTEGER PRIMARY KEY, price REAL);
         INSERT INTO items(price) VALUES (5),(NULL),(0),(1),(10)`)
const prices = (sort: string) =>
  (db.prepare(`SELECT price FROM items i ORDER BY ${priceOrderSql(sort)}`).all() as { price: number | null }[])
    .map((r) => r.price)

assert.deepEqual(prices('priceAsc').slice(0, 3), [1, 5, 10])
assert.deepEqual(prices('priceDesc').slice(0, 3), [10, 5, 1])
for (const s of ['priceAsc', 'priceDesc']) {
  assert.deepEqual(new Set(prices(s).slice(3)), new Set([0, null]))  // без цены — в конце
}
for (const bad of ['relevance', undefined, 'price; DROP TABLE items', 42]) {
  assert.equal(priceOrderSql(bad), null)
}

const groups = [{ minPrice: 5 }, { minPrice: null }, { minPrice: 1 }, { minPrice: 0 }]
const mins = (sort: unknown) => sortGroupsByPrice(groups, sort).map((g) => g.minPrice)
assert.deepEqual(mins('priceAsc').slice(0, 2), [1, 5])
assert.deepEqual(mins('priceDesc').slice(0, 2), [5, 1])
assert.deepEqual(mins('relevance'), [5, null, 1, 0])
assert.deepEqual(mins(undefined), [5, null, 1, 0])
console.log('✓ сортировка по цене')
```

Добавить в `package.json`: `"check:sort": "node --no-warnings scripts/check-sort.mts"`.

- [ ] **Step 2: Убедиться, что проверка падает**

Run: `npm run check:sort`
Expected: ошибка `Cannot find module … sort.ts`

- [ ] **Step 3: Написать `electron/db/repo/sort.ts`**

`SearchSort`, `priceOrderSql`, `sortGroupsByPrice` по сигнатурам из Interfaces. Фрагменты SQL — из фиксированной таблицы по ключу; первым ключом идёт `(i.price IS NULL OR i.price <= 0) ASC`, вторым `i.price ASC|DESC`. В `sortGroupsByPrice` «нет цены» — это `minPrice === null || minPrice <= 0`.

- [ ] **Step 4: Убедиться, что проверка проходит**

Run: `npm run check:sort`
Expected: `✓ сортировка по цене`

- [ ] **Step 5: Подключить в `search.ts`**

- `SearchQuery`: поле `sort?: SearchSort`.
- `search()`: если `priceOrderSql(q.sort)` не `null`, его ключи встают в `ORDER BY` **перед** существующими четырьмя; существующие остаются как есть и работают разводкой равных цен. Так `@exactArticle` используется в любом варианте и набор параметров не меняется.
- `searchGrouped()`: `sort` уже уходит во внутренний `search` через `...q`. Перед `groups.slice(0, limit)` применить `sortGroupsByPrice(groups, q.sort)`.
- `searchGrouped()`, расчёт `prices` (строка 371): учитывать только цены `> 0`.
- `shared/types.ts`: добавить `SearchSort` в реэкспорт типов.

- [ ] **Step 6: Проверить типы**

Run: `npx tsc --noEmit && npm run check:sort`
Expected: без ошибок, `✓ сортировка по цене`

- [ ] **Step 7: Commit** (если разрешено)

```bash
git add electron/db/repo/sort.ts electron/db/repo/search.ts shared/types.ts scripts/check-sort.mts package.json
git commit -m "Поиск: сортировка выдачи по цене в базе"
```

---

### Task 2: Кликабельные заголовки в окне

**Files:**
- Create: `src/components/SortTh.tsx`
- Modify: `src/components/SearchView.tsx` (состояние 26–36, запрос 64–70, зависимости эффекта 90, `<GroupedResults>` 188–193, `<th>Цена` 204)
- Modify: `src/components/GroupedResults.tsx` (`overpay` 8–11, пропсы 138–144, `<th>Мин. цена` 161)
- Modify: `src/index.css` (рядом с `thead th`, строка 298)
- Modify: `README.md` (раздел «Поиск»)

**Interfaces:**
- Consumes: `SearchSort` из `@shared/types`; `SearchQuery.sort`.
- Produces:
  - `SortTh({ label, sort, onSort }: { label: string; sort: SearchSort; onSort: (next: SearchSort) => void })` — `<th className="num">` с кнопкой внутри
  - `GroupedResults` получает дополнительные пропсы `sort: SearchSort` и `onSort: (next: SearchSort) => void`

- [ ] **Step 1: Написать `SortTh.tsx`**

`<th className="num" aria-sort=…>` с `<button className="sort" title="Сортировать по цене">`. Клик вызывает `onSort` со следующим состоянием круга `relevance → priceAsc → priceDesc → relevance`. После подписи — `▲` при `priceAsc`, `▼` при `priceDesc`, ничего при `relevance`. `aria-sort`: `ascending` / `descending` / `none`.

- [ ] **Step 2: Подключить в `SearchView.tsx`**

Состояние `const [sort, setSort] = useState<SearchSort>('relevance')`. Поле `sort` — в объект `query` и в массив зависимостей эффекта. `<th className="num">Цена</th>` заменить на `<SortTh label="Цена" …>`. В `<GroupedResults>` передать `sort` и `onSort={setSort}`.

- [ ] **Step 3: Подключить в `GroupedResults.tsx`**

`<th className="num">Мин. цена</th>` заменить на `<SortTh label="Мин. цена" …>`. В `overpay` вернуть `''`, если `offer.price <= 0`: после Task 1 минимум считается без нулевых цен, и без этой проверки у предложения с ценой 0 появится «+-100%».

- [ ] **Step 4: Стиль в `index.css`**

`thead th button.sort` — без фона, рамки и отступов, шрифт и цвет наследуются, `cursor: pointer`. У заголовка с активной сортировкой (`th[aria-sort='ascending']`, `'descending'`) текст кнопки — `var(--accent)`.

- [ ] **Step 5: README**

В раздел «Поиск» одно предложение: клик по заголовку «Цена» сортирует всю найденную выдачу, позиции без цены и с ценой 0 идут в конце.

- [ ] **Step 6: Сборка и ручная проверка**

Run: `npm run build`
Expected: без ошибок типов, бандлы собраны.

Затем `npm run dev`, загрузить шесть прайсов из `~/Downloads`, и по списку:
1. «диротон» → клик по «Цена»: цены растут сверху вниз; второй клик — убывают; третий — прежний порядок.
2. «аскорбиновая» с сортировкой по возрастанию: позиция Бимеда с ценой 0 — в конце, не первой.
3. Запрос шире 200 позиций («табл»): первая строка при `priceAsc` дешевле первой строки без сортировки.
4. «Сравнение цен»: «Мин. цена» сортируется; переключение режима и фильтров сортировку не сбрасывает.
5. «аэртл» (опечатка) с сортировкой: выдача исправлена и упорядочена.
6. Tab доходит до заголовка, Enter переключает сортировку.

- [ ] **Step 7: Commit** (если разрешено)

```bash
git add src/components/SortTh.tsx src/components/SearchView.tsx src/components/GroupedResults.tsx src/index.css README.md
git commit -m "Поиск: сортировка по клику на заголовок «Цена»"
```
