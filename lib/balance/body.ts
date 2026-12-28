import { BalanceError } from "@/lib/balance/errors"

/** The whole body, refusing it with `tooBig` as soon as it is bigger than `max`. */
export async function readBody(body: ReadableStream<Uint8Array> | null, max: number, tooBig: string): Promise<Buffer> {
	if (!body) throw new BalanceError("The upload was empty.")
	const parts: Uint8Array[] = []
	let size = 0
	for await (const part of body as unknown as AsyncIterable<Uint8Array>) {
		size += part.length
		if (size > max) throw new BalanceError(tooBig)
		parts.push(part)
	}
	if (!size) throw new BalanceError("The upload was empty.")
	return Buffer.concat(parts)
}
