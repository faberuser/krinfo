import type { NextRequest } from "next/server"
import { balanceConfig } from "@/lib/balance/config"
import { receiveLog } from "@/lib/balance/meter-upload"
import { balanceStore, signedInUser } from "@/lib/balance/session"
import { canEdit } from "@/lib/balance/status"

export const dynamic = "force-dynamic"

/** Someone uploads a fight they opened on the Meter tab, with their own sign-in. */
export async function POST(request: NextRequest) {
	if (!balanceConfig()) return new Response("Not found", { status: 404 })
	const user = await signedInUser()
	if (!user?.role)
		return Response.json({ error: "Your session ended. Sign in again in another tab." }, { status: 401 })
	if (!canEdit(user)) return Response.json({ error: "Viewers can't upload fights." }, { status: 403 })
	return receiveLog(request, balanceStore().meter, user.id, null)
}
