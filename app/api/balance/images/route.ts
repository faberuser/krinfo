import type { NextRequest } from "next/server"
import { balanceConfig } from "@/lib/balance/config"
import { isBalanceError } from "@/lib/balance/errors"
import { readUpload, saveImage } from "@/lib/balance/images"
import { balanceStore, signedInUser } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

/** Takes one image for the Data tab, as the request's body. */
export async function POST(request: NextRequest) {
	if (!balanceConfig()) return new Response("Not found", { status: 404 })
	const user = await signedInUser()
	if (!user?.role)
		return Response.json({ error: "Your session ended. Sign in again in another tab." }, { status: 401 })
	try {
		const store = balanceStore().data
		store.checkEditor(user.id)
		const bytes = await readUpload(request)
		return Response.json(await saveImage(store, user.id, bytes, request.nextUrl.searchParams.get("name") ?? ""))
	} catch (error) {
		if (isBalanceError(error)) return Response.json({ error: error.message }, { status: 400 })
		console.error("Balance image upload failed:", error)
		return Response.json({ error: "Something went wrong. The image wasn't saved." }, { status: 500 })
	}
}
