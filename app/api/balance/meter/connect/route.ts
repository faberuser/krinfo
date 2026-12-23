import { balanceConfig } from "@/lib/balance/config"
import { isBalanceError } from "@/lib/balance/errors"
import { balanceStore } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

/**
 * The KR Meter app trades a one-time connect link's code for an upload key. The person made the link
 * on the Meter tab while signed in; the key can only upload logs for them.
 */
export async function POST(request: Request) {
	if (!balanceConfig()) return new Response("Not found", { status: 404 })
	let code: unknown
	try {
		;({ code } = await request.json())
	} catch {
		return Response.json({ error: "Expected JSON." }, { status: 400 })
	}
	if (typeof code !== "string" || !/^[\w-]{24}$/.test(code))
		return Response.json({ error: "That isn't a connect link from the Meter tab." }, { status: 400 })
	try {
		const { key, user } = balanceStore().meter.redeem(code)
		return Response.json({ key, name: user.name }, { headers: { "Cache-Control": "no-store" } })
	} catch (error) {
		if (isBalanceError(error)) return Response.json({ error: error.message }, { status: 400 })
		console.error("Meter connect failed:", error)
		return Response.json({ error: "Something went wrong. Try a new connect link." }, { status: 500 })
	}
}

/** The KR Meter app disconnects: its key, sent as a bearer token, stops working. */
export async function DELETE(request: Request) {
	if (!balanceConfig()) return new Response("Not found", { status: 404 })
	const auth = request.headers.get("authorization") ?? ""
	const gone = auth.startsWith("Bearer ") && balanceStore().meter.revokeByKey(auth.slice(7).trim())
	return new Response(null, { status: gone ? 204 : 404 })
}
