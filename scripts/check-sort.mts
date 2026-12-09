/**
 * Проверка сортировки выдачи по цене: позиции без цены и с нулевой ценой
 * обязаны оставаться в конце в обоих направлениях.
 *
 *   node scripts/check-sort.mts
 */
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
// Значение приходит из renderer: всё незнакомое — порядок по совпадению.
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
