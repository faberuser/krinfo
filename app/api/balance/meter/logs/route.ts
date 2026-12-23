import type { NextRequest } from "next/server"
import { balanceConfig } from "@/lib/balance/config"
import { NOT_CONNECTED } from "@/lib/balance/meter"
import { receiveLog } from "@/lib/balance/meter-upload"
import { balanceStore } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

/** The KR Meter app uploads one fight, with its upload key as a bearer token. */
export async function POST(request: NextRequest) {
	if (!balanceConfig()) return new Response("Not found", { status: 404 })
	const store = balanceStore().meter
	const auth = request.headers.get("authorization") ?? ""
	const who = auth.startsWith("Bearer ") ? store.keyUser(auth.slice(7).trim()) : null
	if (!who) return Response.json({ error: NOT_CONNECTED }, { status: 401 })
	return receiveLog(request, store, who.user.id, who.keyId)
}
