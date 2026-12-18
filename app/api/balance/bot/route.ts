import { createHash, timingSafeEqual } from "node:crypto"
import { handleBot, type BotRequest } from "@/lib/balance/bot"
import { balanceConfig } from "@/lib/balance/config"
import { balanceStore } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

const digest = (text: string) => createHash("sha256").update(text).digest()

/** The Discord bot's only way in. It sends BALANCE_BOT_KEY as a bearer token. */
export async function POST(request: Request) {
	const config = balanceConfig()
	if (!config?.botKey) return new Response("Not found", { status: 404 })
	const given = request.headers.get("authorization") ?? ""
	if (!timingSafeEqual(digest(given), digest(`Bearer ${config.botKey}`)))
		return new Response("Wrong key", { status: 401 })
	let body: BotRequest
	try {
		body = await request.json()
	} catch {
		return new Response("Expected JSON", { status: 400 })
	}
	try {
		const answer = handleBot(balanceStore(), config.siteUrl, body)
		return answer ? Response.json(answer) : new Response("Unknown request", { status: 400 })
	} catch (error) {
		console.error("Balance bot request failed:", error)
		return new Response("Something went wrong", { status: 500 })
	}
}
