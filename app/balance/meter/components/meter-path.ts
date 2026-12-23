import { METER_MODES, METER_RESULTS, METER_SORTS, NO_FILTERS, type MeterFilters } from "@/lib/balance/meter-filters"

/** As much as the store looks at (METER_LIMITS.searchChars, which the browser can't import). */
export const SEARCH_CHARS = 100

/** Used by the page and by the search box, so that both see the same text as the same search. */
export function cleanSearch(text: string): string {
	return text.trim().slice(0, SEARCH_CHARS).replace(/\p{C}/gu, "").trim()
}

type Param = string | string[] | undefined

const name = (value: Param) => (typeof value === "string" && value ? value.slice(0, 100) : null)
const oneOf = <T extends object>(options: T, value: Param) =>
	typeof value === "string" && Object.hasOwn(options, value) ? (value as keyof T) : null

/** What the address asks for. Anything odd counts as not given. */
export function readMeterParams(params: Record<string, Param>): { filters: MeterFilters; page: number } {
	const { q, mode, boss, hero, result, by, sort, page } = params
	return {
		filters: {
			query: typeof q === "string" ? cleanSearch(q) : "",
			mode: oneOf(METER_MODES, mode),
			boss: name(boss),
			hero: name(hero),
			result: oneOf(METER_RESULTS, result),
			uploader: name(by),
			sort: oneOf(METER_SORTS, sort) ?? NO_FILTERS.sort,
		},
		page: typeof page === "string" && /^[1-9]\d{0,8}$/.test(page) ? Number(page) : 1,
	}
}

export function meterPath({ query, mode, boss, hero, result, uploader, sort }: MeterFilters, page = 1): string {
	const params = new URLSearchParams()
	const given = { q: query, mode, boss, hero, result, by: uploader, sort: sort === NO_FILTERS.sort ? null : sort }
	for (const [key, value] of Object.entries(given)) if (value) params.set(key, value)
	if (page > 1) params.set("page", String(page))
	return params.size ? `/balance/meter?${params}` : "/balance/meter"
}
