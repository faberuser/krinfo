import { randomBytes } from "node:crypto"
import fs from "node:fs"
import { mkdir, rm } from "node:fs/promises"
import { pipeline } from "node:stream/promises"
import { BalanceError } from "@/lib/balance/errors"
import type { ToolStore } from "@/lib/balance/tool-store"
import { TOOL_LIMITS } from "@/lib/balance/tools"

const TOO_BIG = `Files can be at most ${TOOL_LIMITS.fileBytes / 1024 / 1024} MB. Put bigger ones elsewhere and link to them.`

/** Without folders, or invisible characters that could make a program look like another kind of file. */
export function cleanFileName(name: string): string {
	const last = name.split(/[\\/]/).at(-1)!
	const clean = last.replace(/\p{C}/gu, "").trim()
	// Keep the ending, which says what the file is.
	return (clean.length > 200 ? `${clean.slice(0, 150)}…${clean.slice(-40)}` : clean) || "file"
}

/** Write an upload straight to disk. `size` is the file's own size, to notice when the upload was cut off. */
export async function saveFile(
	store: ToolStore,
	actorId: string,
	body: ReadableStream<Uint8Array> | null,
	name: string,
	size: number,
) {
	if (size > TOOL_LIMITS.fileBytes) throw new BalanceError(TOO_BIG)
	if (!body || !size) throw new BalanceError("This file is empty.")
	store.removeUnusedFiles()
	await mkdir(store.fileFolder, { recursive: true })
	const file = { id: randomBytes(16).toString("hex"), name: cleanFileName(name), size: 0 }
	const target = store.filePath(file.id)
	try {
		await pipeline(
			body as unknown as AsyncIterable<Uint8Array>,
			async function* (parts: AsyncIterable<Uint8Array>) {
				for await (const part of parts) {
					file.size += part.length
					if (file.size > TOOL_LIMITS.fileBytes) throw new BalanceError(TOO_BIG)
					yield part
				}
			},
			fs.createWriteStream(target, { flags: "wx" }),
		)
		if (file.size !== size) throw new BalanceError("The upload was cut off. Try again.")
		store.addFile(actorId, file)
	} catch (error) {
		await rm(target, { force: true })
		throw error
	}
	return file
}
