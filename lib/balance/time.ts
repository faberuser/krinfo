/** The day in this time zone, as 2026-03-01, which also sorts by time. */
export function dayIn(at: number, timeZone: string): string {
	const format = new Intl.DateTimeFormat("en", { year: "numeric", month: "2-digit", day: "2-digit", timeZone })
	const parts = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, value]))
	return `${parts.year}-${parts.month}-${parts.day}`
}

/** The exact time in this time zone and the zone's name, as "2026-03-01 08:59 GMT+9". */
export function exactTime(at: number, timeZone: string): string {
	const format = new Intl.DateTimeFormat("en", {
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
		timeZoneName: "short",
		timeZone,
	})
	return `${dayIn(at, timeZone)} ${format.format(at)}`
}
