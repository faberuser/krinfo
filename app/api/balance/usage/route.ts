import { hasKey } from "@/lib/balance/bearer"
import { readBody } from "@/lib/balance/body"
import { balanceConfig } from "@/lib/balance/config"
import { isBalanceError } from "@/lib/balance/errors"
import { saveUsage, USAGE_LIMITS } from "@/lib/balance/usage-upload"

export const dynamic = "force-dynamic"

/** The game server sends its daily export, packed with gzip, with BALANCE_USAGE_KEY as a bearer token. */
export async function POST(request: Request) {
	const key = balanceConfig()?.usageKey
	if (!key) return new Response("Not found", { status: 404 })
	if (!hasKey(request, key)) return new Response("Wrong key", { status: 401 })
	try {
		await saveUsage(await readBody(request.body, USAGE_LIMITS.packedBytes, "The export is too big."))
		return new Response(null, { status: 204 })
	} catch (error) {
		if (isBalanceError(error)) return new Response(error.message, { status: 400 })
		console.error("Usage upload failed:", error)
		return new Response("Something went wrong. The last export was kept.", { status: 500 })
	}
}
