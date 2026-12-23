import type { NextRequest } from "next/server"
import { BalanceError, isBalanceError } from "@/lib/balance/errors"
import { METER_LIMITS, type MeterError } from "@/lib/balance/meter"
import type { MeterStore } from "@/lib/balance/meter-store"

/**
 * Keep the fight a request brings: the log packed with gzip as the body, its file name in ?name=.
 * `keyId` is the meter's key, or null when the person uploads it on the Meter tab.
 */
export async function receiveLog(request: NextRequest, store: MeterStore, userId: string, keyId: number | null) {
	try {
		const packed = await readBody(request.body, METER_LIMITS.packedBytes)
		const name = request.nextUrl.searchParams.get("name") ?? ""
		const { id, duplicate } = await store.addLog(userId, keyId, name, packed)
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
