import "server-only"
import { cookies } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { cache } from "react"
import { TEST_USER, balanceConfig, balanceNoLogin } from "@/lib/balance/config"
import { withReturn } from "@/lib/balance/return-path"
import { canEdit } from "@/lib/balance/status"
import { BalanceStore } from "@/lib/balance/store"
import type { BalanceUser } from "@/lib/balance/types"

export const SESSION_COOKIE = "krinfo-balance"
export const STATE_COOKIE = "krinfo-balance-state"
export const RETURN_COOKIE = "krinfo-balance-return"

// Next bundles routes separately and reloads modules in development; keep one connection.
const shared = globalThis as typeof globalThis & { balanceStore?: BalanceStore; balanceTestToken?: string }

export function balanceStore(): BalanceStore {
	const config = balanceConfig()
	if (!config) notFound()
	return (shared.balanceStore ??= new BalanceStore(config.database, config.owners))
}

export const signedInUser = cache(async (): Promise<BalanceUser | null> => {
	const token = (await cookies()).get(SESSION_COOKIE)?.value
	const store = balanceStore()
	const user = token ? store.sessionUser(token) : null
	if (user || !balanceNoLogin()) return user
	return store.sessionUser((shared.balanceTestToken ??= store.signIn(TEST_USER)))
})

/**
 * Every balance page calls this first, with its own address. Anyone without a role is sent to the
 * sign-in page, which brings them back to that address.
 */
export async function requireMember(path: string): Promise<BalanceUser> {
	const user = await signedInUser()
	if (!user?.role) redirect(withReturn("/balance/login", path))
	return user
}

/** For pages that only make sense to people who can change something. Viewers go to the board. */
export async function requireEditor(path: string): Promise<BalanceUser> {
	const user = await requireMember(path)
	if (!canEdit(user)) redirect("/balance")
	return user
}

export async function requireOwner(path: string): Promise<BalanceUser> {
	const user = await requireMember(path)
	if (user.role !== "owner") notFound()
	return user
}
