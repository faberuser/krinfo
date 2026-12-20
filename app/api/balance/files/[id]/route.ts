import { open } from "node:fs/promises"
import { Readable } from "node:stream"
import { balanceConfig } from "@/lib/balance/config"
import { balanceStore, signedInUser } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } })

/** Download a file of the Tools tab, only for people on the team. It never opens as a page of this site. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
	const { id } = await params
	if (!/^[0-9a-f]{32}$/.test(id) || !balanceConfig() || !(await signedInUser())?.role) return notFound()
	const store = balanceStore().tools
	const file = store.file(id)
	if (!file) return notFound()
	let handle
	try {
		handle = await open(store.filePath(id))
	} catch {
		return notFound()
	}
	return new Response(Readable.toWeb(handle.createReadStream()) as ReadableStream, {
		headers: {
			"Cache-Control": "private, no-store",
			"Content-Type": "application/octet-stream",
			"Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
			"Content-Security-Policy": "default-src 'none'; sandbox",
			"X-Content-Type-Options": "nosniff",
		},
	})
}
