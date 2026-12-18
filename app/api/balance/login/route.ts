import { randomBytes } from "node:crypto"
import { NextResponse } from "next/server"
import { balanceConfig } from "@/lib/balance/config"
import { STATE_COOKIE, balanceStore } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

export async function GET() {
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
	response.cookies.set(STATE_COOKIE, state, {
		httpOnly: true,
		secure: config.secureCookies,
		sameSite: "lax",
		path: "/api/balance",
		maxAge: 600,
	})
	return response
}
