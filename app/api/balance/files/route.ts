import type { NextRequest } from "next/server"
import { balanceConfig } from "@/lib/balance/config"
import { isBalanceError } from "@/lib/balance/errors"
import { saveFile } from "@/lib/balance/files"
import { balanceStore, signedInUser } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

/** Takes one file for the Tools tab, as the request's body. */
export async function POST(request: NextRequest) {
	if (!balanceConfig()) return new Response("Not found", { status: 404 })
	const user = await signedInUser()
	if (!user?.role)
		return Response.json({ error: "Your session ended. Sign in again in another tab." }, { status: 401 })
	const { searchParams } = request.nextUrl
	try {
		const store = balanceStore().tools
		store.checkEditor(user.id)
		const name = searchParams.get("name") ?? ""
		return Response.json(await saveFile(store, user.id, request.body, name, Number(searchParams.get("size"))))
	} catch (error) {
		if (isBalanceError(error)) return Response.json({ error: error.message }, { status: 400 })
		console.error("Balance file upload failed:", error)
		return Response.json({ error: "Something went wrong. The file wasn't saved." }, { status: 500 })
	}
}
