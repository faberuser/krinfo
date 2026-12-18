"use server"

import { refresh } from "next/cache"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import type { ProposalEntry } from "@/lib/balance/parse"
import { SESSION_COOKIE, balanceStore, signedInUser } from "@/lib/balance/session"
import { BalanceError, isBalanceError, type BalanceStore } from "@/lib/balance/store"
import type { Environment, RevisionRef, Verdict } from "@/lib/balance/types"

export interface ActionState {
	error?: string
}

/** Run one change as the signed-in user. The store checks that user's role. */
async function perform(work: (store: BalanceStore, userId: string) => void): Promise<ActionState> {
	const user = await signedInUser()
	if (!user) return { error: "Your session ended. Reload the page to sign in again." }
	try {
		work(balanceStore(), user.id)
	} catch (error) {
		if (isBalanceError(error)) return { error: error.message }
		console.error("Balance action failed:", error)
		return { error: "Something went wrong. Nothing was saved." }
	}
	refresh()
	return {}
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "")

function parseRefs(form: FormData): RevisionRef[] {
	let value: unknown
	try {
		value = JSON.parse(text(form, "refs"))
	} catch {
		value = null
	}
	const valid =
		Array.isArray(value) &&
		value.length > 0 &&
		value.length <= 500 &&
		value.every((ref) => ref && typeof ref.key === "string" && Number.isInteger(ref.number))
	if (!valid) throw new BalanceError("Nothing was selected.")
	return (value as RevisionRef[]).map(({ key, number }) => ({ key, number }))
}

export async function voteAction(form: FormData) {
	return perform((store, userId) =>
		store.vote(userId, parseRefs(form), text(form, "verdict") as Verdict, text(form, "reason")),
	)
}

export async function overrideAction(form: FormData) {
	return perform((store, userId) => store.override(userId, parseRefs(form)))
}

export async function deployAction(form: FormData) {
	return perform((store, userId) => store.deploy(userId, parseRefs(form), text(form, "environment") as Environment))
}

export async function undeployAction(form: FormData) {
	return perform((store, userId) =>
		store.undeploy(userId, parseRefs(form)[0], text(form, "environment") as Environment),
	)
}

export async function closeAction(form: FormData) {
	return perform((store, userId) => store.closeRevision(userId, parseRefs(form)[0]))
}

export async function commentAction(form: FormData) {
	return perform((store, userId) => store.comment(userId, text(form, "key"), text(form, "text")))
}

export async function reviseAction(form: FormData) {
	return perform((store, userId) => store.revise(userId, parseRefs(form)[0], text(form, "body"), text(form, "note")))
}

export async function setRoleAction(form: FormData) {
	return perform((store, userId) =>
		store.setRole(userId, text(form, "userId"), (text(form, "role") || null) as "member" | "approver" | null),
	)
}

export async function setSignInServerAction(form: FormData) {
	return perform((store, userId) => store.setSignInServer(userId, text(form, "server")))
}

export async function setNoticeChannelAction(form: FormData) {
	return perform((store, userId) => store.setNoticeChannel(userId, text(form, "channel")))
}

export async function setPingsAction(form: FormData) {
	return perform((store, userId) => store.setPings(userId, text(form, "userId"), text(form, "pings") === "on"))
}

export async function setRequiredApprovalsAction(form: FormData) {
	return perform((store, userId) => store.setRequiredApprovals(userId, Number(text(form, "count"))))
}

export async function addRoundAction(
	title: string,
	entries: (ProposalEntry & { expected: number })[],
): Promise<ActionState & { roundId?: number }> {
	let roundId: number | undefined
	const result = await perform((store, userId) => {
		roundId = store.addRound(userId, title, entries)
	})
	return { ...result, roundId }
}

export async function signOutAction() {
	const jar = await cookies()
	const token = jar.get(SESSION_COOKIE)?.value
	if (token) balanceStore().signOut(token)
	jar.delete(SESSION_COOKIE)
	redirect("/balance/login")
}
