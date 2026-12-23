"use server"

import { refresh } from "next/cache"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import type { EntryInput } from "@/lib/balance/data"
import { BalanceError, isBalanceError } from "@/lib/balance/errors"
import type { ProposalEntry } from "@/lib/balance/parse"
import { SESSION_COOKIE, balanceStore, signedInUser } from "@/lib/balance/session"
import type { BalanceStore } from "@/lib/balance/store"
import type { ToolInput } from "@/lib/balance/tools"
import type { Environment, GivenRole, RevisionRef, Verdict } from "@/lib/balance/types"

export interface ActionState {
	error?: string
}

/**
 * Run one change as the signed-in user. The store checks that user's role. `stay` is false when the
 * current page is about to be left, because it no longer exists.
 */
async function perform(work: (store: BalanceStore, userId: string) => void, stay = true): Promise<ActionState> {
	const user = await signedInUser()
	if (!user) return { error: "Your session ended. Reload the page to sign in again." }
	try {
		work(balanceStore(), user.id)
	} catch (error) {
		if (isBalanceError(error)) return { error: error.message }
		console.error("Balance action failed:", error)
		return { error: "Something went wrong. Nothing was saved." }
	}
	if (stay) refresh()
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

export async function commentAction(key: string, comment: string, images: string[]) {
	if (!Array.isArray(images)) return { error: "The comment is incomplete." }
	return perform((store, userId) => store.comment(userId, key, comment, images.map(String)))
}

export async function reviseAction(form: FormData) {
	return perform((store, userId) => store.revise(userId, parseRefs(form)[0], text(form, "body"), text(form, "note")))
}

export async function setRoleAction(form: FormData) {
	return perform((store, userId) =>
		store.setRole(userId, text(form, "userId"), (text(form, "role") || null) as GivenRole | null),
	)
}

export async function setSignInAction(form: FormData) {
	return perform((store, userId) => store.setSignIn(userId, text(form, "server"), text(form, "role")))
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

export async function proposeAction(entries: (ProposalEntry & { expected: number })[]) {
	return perform((store, userId) => store.propose(userId, entries))
}

export async function saveEntryAction(input: EntryInput): Promise<ActionState & { id?: number }> {
	let id: number | undefined
	const state = await perform((store, userId) => {
		id = store.data.save(userId, input)
	})
	return { ...state, id }
}

function parseIds(form: FormData): number[] {
	const ids = text(form, "ids").split(",").map(Number)
	if (ids.length > 500 || !ids.every((id) => Number.isInteger(id) && id > 0))
		throw new BalanceError("Nothing was selected.")
	return ids
}

/** The chosen folder's ID. "none" means outside any folder. */
function parseFolder(form: FormData): number | null {
	const value = text(form, "folder")
	return value === "none" ? null : Number(value)
}

export async function moveEntriesAction(form: FormData) {
	return perform((store, userId) => store.data.move(userId, parseIds(form), parseFolder(form)))
}

export async function tagEntriesAction(form: FormData) {
	return perform((store, userId) => store.data.tag(userId, parseIds(form), text(form, "tag")))
}

export async function trashEntriesAction(form: FormData) {
	return perform((store, userId) => store.data.trash(userId, parseIds(form)))
}

export async function restoreEntriesAction(form: FormData) {
	return perform((store, userId) => store.data.restore(userId, parseIds(form)))
}

export async function purgeEntriesAction(form: FormData) {
	return perform((store, userId) => store.data.purge(userId, parseIds(form)))
}

export async function addFolderAction(form: FormData) {
	return perform((store, userId) => store.data.addFolder(userId, text(form, "name"), parseFolder(form)))
}

export async function editFolderAction(form: FormData) {
	return perform((store, userId) =>
		store.data.editFolder(userId, Number(text(form, "id")), text(form, "name"), parseFolder(form)),
	)
}

export async function deleteFolderAction(form: FormData) {
	return perform((store, userId) => store.data.deleteFolder(userId, Number(text(form, "id"))))
}

export async function saveToolAction(input: ToolInput): Promise<ActionState & { id?: number }> {
	let id: number | undefined
	const state = await perform((store, userId) => {
		id = store.tools.save(userId, input)
	})
	return { ...state, id }
}

export async function deleteToolAction(form: FormData) {
	return perform((store, userId) => store.tools.delete(userId, Number(text(form, "id"))), false)
}

/** A one-time code for the Meter tab's connect link. The page builds the link around it. */
export async function meterConnectAction(): Promise<ActionState & { code?: string }> {
	let code: string | undefined
	const state = await perform((store, userId) => {
		code = store.meter.connectCode(userId)
	})
	return { ...state, code }
}

export async function revokeMeterKeyAction(form: FormData) {
	return perform((store, userId) => store.meter.revokeKey(userId, Number(text(form, "id"))))
}

export async function deleteMeterLogsAction(form: FormData) {
	return perform((store, userId) => {
		const ids = text(form, "ids").split(",")
		if (!ids.length || ids.length > 500 || !ids.every((id) => /^[0-9a-f]{32}$/.test(id)))
			throw new BalanceError("Nothing was selected.")
		store.meter.deleteLogs(userId, ids)
	})
}

export async function signOutAction() {
	const jar = await cookies()
	const token = jar.get(SESSION_COOKIE)?.value
	if (token) balanceStore().signOut(token)
	jar.delete(SESSION_COOKIE)
	redirect("/balance/login")
}
