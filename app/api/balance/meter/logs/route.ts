import type { NextRequest } from "next/server"
import { balanceConfig } from "@/lib/balance/config"
import { BalanceError, isBalanceError } from "@/lib/balance/errors"
import { METER_LIMITS, NOT_CONNECTED, type MeterError } from "@/lib/balance/meter"
import { balanceStore } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

/**
 * The KR Meter app uploads one fight: the log packed with gzip as the body, its file name in
 * ?name=, and its upload key as a bearer token.
 */
export async function POST(request: NextRequest) {
	if (!balanceConfig()) return new Response("Not found", { status: 404 })
	const store = balanceStore().meter
	const auth = request.headers.get("authorization") ?? ""
	const who = auth.startsWith("Bearer ") ? store.keyUser(auth.slice(7).trim()) : null
	if (!who) return Response.json({ error: NOT_CONNECTED }, { status: 401 })
	try {
		const packed = await readBody(request.body, METER_LIMITS.packedBytes)
		const name = request.nextUrl.searchParams.get("name") ?? ""
		const { id, duplicate } = await store.addLog(who.user.id, who.keyId, name, packed)
		return Response.json({ id, duplicate }, { status: duplicate ? 200 : 201 })
	} catch (error) {
		if (isBalanceError(error))
			return Response.json({ error: error.message }, { status: (error as Partial<MeterError>).status ?? 400 })
		console.error("Meter upload failed:", error)
		return Response.json({ error: "Something went wrong. The fight wasn't saved." }, { status: 500 })
	}
}

/** The whole body, refusing it as soon as it is bigger than `max`. */
async function readBody(body: ReadableStream<Uint8Array> | null, max: number): Promise<Buffer> {
	if (!body) throw new BalanceError("The upload was empty.")
	const parts: Uint8Array[] = []
	let size = 0
	for await (const part of body as unknown as AsyncIterable<Uint8Array>) {
		size += part.length
		if (size > max) throw new BalanceError("This log is too big.")
		parts.push(part)
	}
	if (!size) throw new BalanceError("The upload was empty.")
	return Buffer.concat(parts)
}
