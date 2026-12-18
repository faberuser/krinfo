import path from "node:path"

/**
 * Read at request time, so the same image runs with or without the balance board.
 * Returns null unless everything needed is set; every balance route then answers 404.
 */
export function balanceConfig() {
	const clientId = process.env.BALANCE_DISCORD_CLIENT_ID
	const clientSecret = process.env.BALANCE_DISCORD_CLIENT_SECRET
	const siteUrl = process.env.BALANCE_SITE_URL?.replace(/\/+$/, "")
	const owners = (process.env.BALANCE_OWNER_IDS ?? "")
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean)
	if (!clientId || !clientSecret || !siteUrl || !owners.length) return null
	return {
		clientId,
		clientSecret,
		siteUrl,
		secureCookies: siteUrl.startsWith("https://"),
		redirectUri: `${siteUrl}/api/balance/callback`,
		owners: new Set(owners),
		database:
			process.env.BALANCE_DB_PATH ||
			path.join(/* turbopackIgnore: true */ process.cwd(), "data", "balance.sqlite3"),
	}
}

export type BalanceConfig = NonNullable<ReturnType<typeof balanceConfig>>
