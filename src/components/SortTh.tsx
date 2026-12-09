import type { SearchSort } from '@shared/types'

const NEXT: Record<SearchSort, SearchSort> = {
  relevance: 'priceAsc',
  priceAsc: 'priceDesc',
  priceDesc: 'relevance',
}

/** Заголовок колонки цены: клик по кругу — дешёвые, дорогие, по совпадению. */
export default function SortTh({
  label, sort, onSort,
}: {
  label: string
  sort: SearchSort
  onSort: (next: SearchSort) => void
}) {
  return (
    <th
      className="num"
      aria-sort={sort === 'priceAsc' ? 'ascending' : sort === 'priceDesc' ? 'descending' : 'none'}
    >
      <button className="sort" title="Сортировать по цене" onClick={() => onSort(NEXT[sort])}>
        {label}
        {sort === 'priceAsc' && ' ▲'}
        {sort === 'priceDesc' && ' ▼'}
      </button>
    </th>
  )
}
