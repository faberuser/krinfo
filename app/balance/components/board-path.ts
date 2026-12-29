/** The address of the board with these filters. */
export function boardPath(show: string | null, kind: string | null, q: string): string {
	const query = new URLSearchParams({ ...(show && { show }), ...(kind && { kind }), ...(q && { q }) }).toString()
	return query ? `/balance?${query}` : "/balance"
}
