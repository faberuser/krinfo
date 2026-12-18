import { randomBytes } from "node:crypto"
import { NextResponse, type NextRequest } from "next/server"
import { balanceConfig } from "@/lib/balance/config"
import { returnPath } from "@/lib/balance/return-path"
import { RETURN_COOKIE, STATE_COOKIE, balanceStore } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
	const config = balanceConfig()
	if (!config) return new Response("Not found", { status: 404 })
	const state = randomBytes(24).toString("base64url")
	const url = new URL("https://discord.com/oauth2/authorize")
	url.search = new URLSearchParams({
		client_id: config.clientId,
		redirect_uri: config.redirectUri,
		response_type: "code",
		// Membership is only asked for when sign-in is limited to a server.
		scope: balanceStore().signInServer() ? "identify guilds.members.read" : "identify",
		state,
	}).toString()
	const response = NextResponse.redirect(url)
	const cookie = {
		httpOnly: true,
		secure: config.secureCookies,
		sameSite: "lax" as const,
		path: "/api/balance",
		maxAge: 600,
	}
	response.cookies.set(STATE_COOKIE, state, cookie)
	// Always set, so an earlier unfinished sign-in can't decide where this one ends.
	response.cookies.set(RETURN_COOKIE, returnPath(request.nextUrl.searchParams.get("to")), cookie)
	return response
}
