import { NextResponse, type NextRequest } from "next/server"
import { balanceConfig, type BalanceConfig } from "@/lib/balance/config"
import { returnPath, withReturn } from "@/lib/balance/return-path"
import { RETURN_COOKIE, SESSION_COOKIE, STATE_COOKIE, balanceStore } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

interface DiscordUser {
	id: string
	username: string
	global_name: string | null
}

/** Who signed in, and why they may not: they aren't in the Discord server, or lack the role there. */
async function discordUser(code: string, config: BalanceConfig, serverId: string | null, roleId: string | null) {
	const signal = AbortSignal.timeout(15_000)
	const token = await fetch("https://discord.com/api/v10/oauth2/token", {
		method: "POST",
		body: new URLSearchParams({
			grant_type: "authorization_code",
			code,
			redirect_uri: config.redirectUri,
			client_id: config.clientId,
			client_secret: config.clientSecret,
		}),
		cache: "no-store",
		signal,
	})
	if (!token.ok) throw new Error(`Discord refused the sign-in code (${token.status})`)
	const { access_token } = (await token.json()) as { access_token: string }
	const read = (path: string) =>
		fetch(`https://discord.com/api/v10/users/@me${path}`, {
			headers: { Authorization: `Bearer ${access_token}` },
			cache: "no-store",
			signal,
		})
	const profile = await read("")
	if (!profile.ok) throw new Error(`Discord refused the profile request (${profile.status})`)
	const user = (await profile.json()) as DiscordUser
	if (!/^\d+$/.test(user.id)) throw new Error("Discord returned an unexpected profile")
	if (!serverId) return { user, refused: "server" }
	const membership = await read(`/guilds/${serverId}/member`)
	// Owners get in anyway, so a wrong server ID can always be corrected.
	if (!membership.ok && membership.status !== 404 && !config.owners.has(user.id))
		throw new Error(`Discord refused the membership request (${membership.status})`)
	if (!membership.ok) return { user, refused: "server" }
	const { roles } = (await membership.json()) as { roles?: string[] }
	return { user, refused: roleId && !roles?.includes(roleId) ? "role" : null }
}

export async function GET(request: NextRequest) {
	const config = balanceConfig()
	if (!config) return new Response("Not found", { status: 404 })
	const code = request.nextUrl.searchParams.get("code")
	const state = request.nextUrl.searchParams.get("state")

	let token: string | null = null
	let failure = "discord"
	// The cookie ties the answer to the browser that started signing in.
	if (code && state && state === request.cookies.get(STATE_COOKIE)?.value) {
		try {
			const store = balanceStore()
			const role = store.signInRole()
			const { user, refused } = await discordUser(code, config, store.signInServer(), role)
			// Nothing is saved about people who are turned away here.
			if (!refused || store.isOwner(user.id))
				token = store.signIn(
					{ id: user.id, username: user.username, name: user.global_name || user.username },
					// Having the required role is enough to join. Without one set, an owner adds people.
					Boolean(role) && !refused,
				)
			else failure = refused
		} catch (error) {
			console.error("Balance sign-in failed:", error)
		}
	}
	const path = returnPath(request.cookies.get(RETURN_COOKIE)?.value)
	const response = NextResponse.redirect(
		`${config.siteUrl}${token ? path : withReturn(`/balance/login?failed=${failure}`, path)}`,
	)
	response.cookies.set(STATE_COOKIE, "", { path: "/api/balance", maxAge: 0 })
	response.cookies.set(RETURN_COOKIE, "", { path: "/api/balance", maxAge: 0 })
	if (token) {
		response.cookies.set(SESSION_COOKIE, token, {
			httpOnly: true,
			secure: config.secureCookies,
			sameSite: "lax",
			path: "/",
			maxAge: 30 * 24 * 60 * 60,
		})
	}
	return response
}
