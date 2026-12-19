import fs from "node:fs/promises"
import { balanceConfig } from "@/lib/balance/config"
import { balanceStore, signedInUser } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } })

/** An image of the Data tab, only for people on the team. A name ending in -small is the smaller copy. */
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
	const match = /^([0-9a-f]{32})(-small)?$/.exec((await params).name)
	if (!match || !balanceConfig() || !(await signedInUser())?.role) return notFound()
	const small = Boolean(match[2])
	const store = balanceStore().data
	const image = store.image(match[1])
	if (!image) return notFound()
	// Browsers may keep a copy but must ask each time, so it stops working after signing out.
	const headers = {
		"Cache-Control": "private, no-cache",
		"ETag": `"${match[0]}"`,
		"Content-Security-Policy": "default-src 'none'; sandbox",
		"X-Content-Type-Options": "nosniff",
	}
	if (request.headers.get("if-none-match")?.includes(`"${match[0]}"`))
		return new Response(null, { status: 304, headers })
	try {
		return new Response(await fs.readFile(store.imageFile(image.id, small)), {
			headers: {
				...headers,
				"Content-Type": small ? "image/webp" : image.type,
				"Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(image.name.toWellFormed())}`,
			},
		})
	} catch {
		return notFound()
	}
}
