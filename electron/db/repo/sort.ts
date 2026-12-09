// Без импортов из проекта: файл грузит scripts/check-sort.mts в обычном Node,
// где better-sqlite3 под Electron не собран.

export type SearchSort = 'relevance' | 'priceAsc' | 'priceDesc'

// Нулевая цена в прайсах значит «цены нет» — в конец вместе с пустой.
const NO_PRICE_LAST = '(i.price IS NULL OR i.price <= 0) ASC'

const PRICE_ORDER: Record<string, string> = {
  priceAsc: `${NO_PRICE_LAST}, i.price ASC`,
  priceDesc: `${NO_PRICE_LAST}, i.price DESC`,
}

/**
 * Ключи ORDER BY по цене для таблицы с алиасом `i`; null — порядок по
 * совпадению. Значение приходит из renderer, поэтому в SQL идёт только
 * фрагмент из таблицы выше, а не оно само.
 */
export function priceOrderSql(sort: unknown): string | null {
  return typeof sort === 'string' && Object.hasOwn(PRICE_ORDER, sort) ? PRICE_ORDER[sort] : null
}

/** Группы режима сравнения по минимальной цене; без цены — в конце. */
export function sortGroupsByPrice<T extends { minPrice: number | null }>(
  groups: T[],
  sort: unknown,
): T[] {
  if (priceOrderSql(sort) === null) return groups
  const dir = sort === 'priceDesc' ? -1 : 1
  const missing = (g: T) => g.minPrice === null || g.minPrice <= 0
  return [...groups].sort((a, b) =>
    missing(a) || missing(b)
      ? Number(missing(a)) - Number(missing(b))
      : dir * (a.minPrice! - b.minPrice!),
  )
}
