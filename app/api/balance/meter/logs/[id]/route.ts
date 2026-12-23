import { readFile } from "node:fs/promises"
import { balanceConfig } from "@/lib/balance/config"
import { balanceStore, signedInUser } from "@/lib/balance/session"

export const dynamic = "force-dynamic"

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } })

/**
 * An uploaded fight, for people on the team, packed (gzip) as it is kept: the Meter tab unpacks it. Not sent
 * with Content-Encoding, which the server or a proxy may compress again on top. Never a page of this site.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
	const { id } = await params
	if (!/^[0-9a-f]{32}$/.test(id) || !balanceConfig() || !(await signedInUser())?.role) return notFound()
	const store = balanceStore().meter
	if (!store.log(id)) return notFound()
	let packed: Buffer
	try {
		packed = await readFile(store.logPath(id))
	} catch {
		return notFound()
	}
	return new Response(new Uint8Array(packed), {
		headers: {
			"Cache-Control": "private, no-store",
			"Content-Type": "application/gzip",
			"Content-Security-Policy": "default-src 'none'; sandbox",
			"X-Content-Type-Options": "nosniff",
		},
	})
}
