const HOME = "/balance"

/**
 * The balance page to open after signing in. The value comes from the address bar or a cookie, so
 * anything that isn't a page of the board becomes the board itself.
 */
export function returnPath(value: unknown): string {
	if (typeof value !== "string" || value.length > 1000 || !URL.canParse(value, "http://localhost")) return HOME
	const { origin, pathname, search } = new URL(value, "http://localhost")
	const onBoard = pathname === HOME || pathname.startsWith(`${HOME}/`)
	if (origin !== "http://localhost" || !onBoard || pathname.startsWith(`${HOME}/login`)) return HOME
	return pathname + search
}

/** The address of a sign-in step, remembering which page was asked for. */
export function withReturn(url: string, path: string): string {
	if (path === HOME) return url
	return `${url}${url.includes("?") ? "&" : "?"}to=${encodeURIComponent(path)}`
}
