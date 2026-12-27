import "server-only"
import { cookies } from "next/headers"
import { balanceConfig, balanceNoLogin } from "@/lib/balance/config"

/** Whether to show the board in the site's menu. Visitors never learn of it, and no page fails over it. */
export async function showBalanceLink(): Promise<boolean> {
	// The static export has no balance board and can't read cookies.
	if (process.env.NEXT_STATIC_EXPORT === "true" || !balanceConfig()) return false
	const { SESSION_COOKIE, signedInUser } = await import("@/lib/balance/session")
	if (!balanceNoLogin() && !(await cookies()).has(SESSION_COOKIE)) return false
	try {
		return Boolean((await signedInUser())?.role)
	} catch (error) {
		console.error("Balance sign-in check failed:", error)
		return false
	}
}
