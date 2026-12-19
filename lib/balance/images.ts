import { randomBytes } from "node:crypto"
import fs from "node:fs/promises"
import sharp from "sharp"
import { DATA_LIMITS, type DataImage } from "@/lib/balance/data"
import type { DataStore } from "@/lib/balance/data-store"
import { BalanceError } from "@/lib/balance/errors"

/** Formats every browser shows. SVG is left out, because it can contain scripts. */
const TYPES: Record<string, string> = {
	png: "image/png",
	jpeg: "image/jpeg",
	webp: "image/webp",
	gif: "image/gif",
	avif: "image/avif",
}
const MAX_PIXELS = 60_000_000
const SMALL_SIZE = 720

const TOO_BIG = `Images can be at most ${DATA_LIMITS.imageBytes / 1024 / 1024} MB.`

/** Read an upload, stopping as soon as it is too big. */
export async function readUpload(request: Request): Promise<Buffer> {
	if (Number(request.headers.get("content-length")) > DATA_LIMITS.imageBytes) throw new BalanceError(TOO_BIG)
	const parts: Uint8Array[] = []
	let size = 0
	for await (const part of (request.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
		size += part.length
		if (size > DATA_LIMITS.imageBytes) throw new BalanceError(TOO_BIG)
		parts.push(part)
	}
	return Buffer.concat(parts)
}

/** The image's type and size, and a smaller copy for the lists. Null if it can't be shown. */
async function inspect(bytes: Buffer) {
	try {
		const image = sharp(bytes, { limitInputPixels: MAX_PIXELS })
		const info = await image.metadata()
		const type = TYPES[info.format === "heif" && info.compression === "av1" ? "avif" : info.format]
		if (!type) return null
		const small = await image
			.rotate()
			.resize({ width: SMALL_SIZE, height: SMALL_SIZE, fit: "inside", withoutEnlargement: true })
			.webp({ quality: 82 })
			.toBuffer()
		// Photos taken sideways are stored turned, with a note on how to show them.
		const turned = (info.orientation ?? 1) >= 5
		const [width, height] = turned ? [info.height, info.width] : [info.width, info.height]
		return { type, width, height, small }
	} catch {
		return null
	}
}

/** Keep the original as it is, next to its smaller copy. */
export async function saveImage(store: DataStore, actorId: string, bytes: Buffer, name: string): Promise<DataImage> {
	const found = await inspect(bytes)
	if (!found) throw new BalanceError("This file can't be shown as an image. Use PNG, JPEG, WebP, GIF or AVIF.")
	const { small, ...details } = found
	store.removeUnusedImages()
	const image = { id: randomBytes(16).toString("hex"), name: name.trim().slice(0, 200) || "Image", ...details }
	await fs.mkdir(store.imageFolder, { recursive: true })
	await fs.writeFile(store.imageFile(image.id), bytes)
	await fs.writeFile(store.imageFile(image.id, true), small)
	store.addImage(actorId, image)
	return { id: image.id, name: image.name, width: image.width, height: image.height }
}
