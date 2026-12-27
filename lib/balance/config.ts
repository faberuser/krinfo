import path from "node:path"

/** Who everyone is while BALANCE_NO_LOGIN is on. Discord never gives out this ID. */
export const TEST_USER = { id: "0", username: "test", name: "Test user" }

/**
 * Opens the whole board without signing in, as an owner. Only `next dev` allows it: a built site
 * ignores the setting, so it can never open the real board.
 */
export function balanceNoLogin(): boolean {
	return process.env.NODE_ENV === "development" && process.env.BALANCE_NO_LOGIN === "true"
}

/**
 * Read at request time, so the same image runs with or without the balance board.
 * Returns null unless everything needed is set; every balance route then answers 404.
 */
export function balanceConfig() {
	const noLogin = balanceNoLogin()
	const clientId = process.env.BALANCE_DISCORD_CLIENT_ID || (noLogin && "none")
	const clientSecret = process.env.BALANCE_DISCORD_CLIENT_SECRET || (noLogin && "none")
	const siteUrl = process.env.BALANCE_SITE_URL?.replace(/\/+$/, "") || (noLogin && "http://localhost:3000")
	const owners = (process.env.BALANCE_OWNER_IDS ?? "")
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean)
	if (noLogin) owners.push(TEST_USER.id)
	if (!clientId || !clientSecret || !siteUrl || !owners.length) return null
	const botKey = process.env.BALANCE_BOT_KEY?.trim() ?? ""
	return {
		clientId,
		clientSecret,
		siteUrl,
		secureCookies: siteUrl.startsWith("https://"),
		redirectUri: `${siteUrl}/api/balance/callback`,
		owners: new Set(owners),
		/** Shared with the Discord bot, which can act for anyone on the team. Null when missing or too short. */
		botKey: botKey.length >= 32 ? botKey : null,
		database:
			process.env.BALANCE_DB_PATH ||
			path.join(/* turbopackIgnore: true */ process.cwd(), "data", "balance.sqlite3"),
	}
}

export type BalanceConfig = NonNullable<ReturnType<typeof balanceConfig>>
