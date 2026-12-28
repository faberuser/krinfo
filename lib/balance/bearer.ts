import { createHash, timingSafeEqual } from "node:crypto"

const digest = (text: string) => createHash("sha256").update(text).digest()

/** Whether a request brings `key` as its bearer token. */
export const hasKey = (request: Request, key: string) =>
	timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${key}`))
