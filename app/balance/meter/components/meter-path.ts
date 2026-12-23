/** As much as the store looks at (METER_LIMITS.searchChars, which the browser can't import). */
export const SEARCH_CHARS = 100

/** Used by the page and by the search box, so that both see the same text as the same search. */
export function cleanSearch(text: string): string {
	return text.trim().slice(0, SEARCH_CHARS).replace(/\p{C}/gu, "").trim()
}

/** What the address asks for. Anything odd counts as not given. */
export function readMeterParams(params: Record<string, string | string[] | undefined>): {
	query: string
	page: number
} {
	const { q, page } = params
	return {
		query: typeof q === "string" ? cleanSearch(q) : "",
		page: typeof page === "string" && /^[1-9]\d{0,8}$/.test(page) ? Number(page) : 1,
	}
}

export function meterPath(query: string, page = 1): string {
	const params = new URLSearchParams()
	if (query) params.set("q", query)
	if (page > 1) params.set("page", String(page))
	return params.size ? `/balance/meter?${params}` : "/balance/meter"
}
