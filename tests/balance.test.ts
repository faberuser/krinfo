import { beforeEach, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Database from "libsql"
import type { DeployedPull } from "@/lib/balance/deployed"
import { handleBot, type BotPost } from "@/lib/balance/bot"
import { lineDiff, type BotMessage } from "@/lib/balance/notices"
import { parseProposals, targetKey, type KnownNames } from "@/lib/balance/parse"
import { diffRevisions } from "@/lib/balance/revision-diff"
import { returnPath, withReturn } from "@/lib/balance/return-path"
import { byStageDay, nextStep, searchTargets } from "@/lib/balance/status"
import { BalanceStore } from "@/lib/balance/store"
import { dayIn, exactTime } from "@/lib/balance/time"

const known: KnownNames = {
	hero: ["Theo", "Jane", "Isolet", "Apocalypsion"],
	boss: ["Lakreil", "Apocalypsion"],
	artifact: ["Abyssal Crown"],
}

describe("parseProposals", () => {
	test("reads name and code block pairs", () => {
		const { entries, ignored } = parseProposals(
			"Round 3\nIsolet\n```\nS2D: CD +4\n\nA2: 35% -> 20%\n```\n\ntheo \n```S2: 40% -> 30%```\nLakreil (GC BOSS ONLY)\n```\nHP: 600T\n```\nthanks all",
			known,
		)
		expect(entries).toEqual([
			{ kind: "hero", name: "Isolet", note: "", body: "S2D: CD +4\n\nA2: 35% -> 20%" },
			{ kind: "hero", name: "Theo", note: "", body: "S2: 40% -> 30%" },
			{ kind: "boss", name: "Lakreil", note: "GC BOSS ONLY", body: "HP: 600T" },
		])
		expect(ignored).toEqual(["Round 3", "thanks all"])
	})

	test("splits on known names when the code fences are missing", () => {
		const { entries, ignored } = parseProposals("Round 3\nTheo\nS2: 30%\n\nS4: Jane bonus\nJane\nS4: 100", known)
		expect(entries.map((entry) => [entry.name, entry.body])).toEqual([
			["Theo", "S2: 30%\n\nS4: Jane bonus"],
			["Jane", "S4: 100"],
		])
		expect(ignored).toEqual(["Round 3"])
	})

	test("knows artifacts and bugfixes", () => {
		const text =
			"abyssal crown\n```a```\nBugfix: Theo S2 (awakened)\n```b```\n**[Bug fix] Login**\n```c```\nBugfixes\n```d```"
		expect(parseProposals(text, known).entries.map(({ kind, name }) => [kind, name])).toEqual([
			["artifact", "Abyssal Crown"],
			["bugfix", "Theo S2 (awakened)"],
			["bugfix", "Login"],
			["other", "Bugfixes"],
		])
		// Without code blocks, a line about a bugfix belongs to the hero above it.
		expect(parseProposals("Theo\nBugfix: S2 hits twice", known).entries).toHaveLength(1)
		expect(targetKey("artifact", "Solenis' Engraving")).toBe("artifact-solenis-engraving")
		expect(targetKey("bugfix", "Login")).toBe("bugfix-login")
	})

	test("tells a hero from the boss of the same name", () => {
		const text = "Apocalypsion\n```a```\nApocalypsion (boss)\n```b```\nTypo\n```c```"
		expect(parseProposals(text, known).entries.map((entry) => entry.kind)).toEqual(["hero", "boss", "other"])
		expect(targetKey("hero", "Dark Lord Kasel")).toBe("dark-lord-kasel")
		expect(targetKey("boss", "Apocalypsion")).toBe("boss-apocalypsion")
	})
})

test("times are shown in the viewer's time zone", () => {
	const at = Date.parse("2026-03-01T15:05:00Z")
	expect(exactTime(at, "UTC")).toBe("2026-03-01 15:05 UTC")
	expect(exactTime(at, "Asia/Seoul")).toBe("2026-03-02 00:05 GMT+9")
	expect(dayIn(at, "Asia/Seoul")).toBe("2026-03-02")
	expect(dayIn(at, "America/New_York")).toBe("2026-03-01")
})

describe("diffRevisions", () => {
	test("marks the edited words, and lines that came or went", () => {
		expect(
			diffRevisions(
				"S1: 20% -> 30%\n\nS2: Cooldown 25 -> 20 seconds\nUT3: Adds a shield",
				"S1: 20% -> 30%\nS2: Cooldown 25 -> 15 seconds\nS4: Heals all allies",
			),
		).toEqual([
			{ kind: "same", text: "S1: 20% -> 30%" },
			{
				kind: "changed",
				parts: [
					{ kind: "same", text: "S2: Cooldown 25 -> " },
					{ kind: "removed", text: "20" },
					{ kind: "added", text: "15" },
					{ kind: "same", text: " seconds" },
				],
			},
			{ kind: "removed", text: "UT3: Adds a shield" },
			{ kind: "added", text: "S4: Heals all allies" },
		])
	})

	test("keeps neighbouring changed words together", () => {
		const lines = diffRevisions("S2: Hits the enemy two more times", "S2: Hits the enemy five extra times")
		expect(lines).toEqual([
			{
				kind: "changed",
				parts: [
					{ kind: "same", text: "S2: Hits the enemy " },
					{ kind: "removed", text: "two more" },
					{ kind: "added", text: "five extra" },
					{ kind: "same", text: " times" },
				],
			},
		])
	})

	test("doesn't compare a rewritten text", () => {
		const from = "UW: [ADD] Increases Boss DMG by\n0.4/0.48/0.57/0.69/0.83/1% every stack"
		const to =
			"S3: Cooldown 25 -> 15 seconds\nUT3: Remove the cooldown reduction effect. And give him -1 mana cost."
		expect(diffRevisions(from, to)).toBeNull()
		expect(lineDiff(`${from}\n\nNote`, `${to}\n\nMore`)).toBeNull()
	})
})

describe("returnPath", () => {
	test("keeps pages of the board", () => {
		for (const path of ["/balance", "/balance/p/theo", "/balance?show=mine&kind=hero", "/balance?show=approved"])
			expect(returnPath(path)).toBe(path)
		const path = "/balance/p/%C3%A9a%3Fb"
		expect(withReturn("/balance/login", "/balance")).toBe("/balance/login")
		const login = new URL(withReturn("/balance/login?failed=server", path), "http://localhost")
		expect(returnPath(login.searchParams.get("to"))).toBe(path)
	})

	test("never leaves the board or loops back to sign-in", () => {
		for (const path of [
			null,
			["/balance/new"],
			"",
			"https://evil.example/balance/p/theo",
			"//evil.example/balance",
			"/\\evil.example/balance",
			"/balance.evil.example",
			"/balance/../api/balance/login",
			"/balance/login?to=/balance/login",
			"javascript:alert(1)",
			`/balance/${"a".repeat(1000)}`,
		])
			expect(returnPath(path)).toBe("/balance")
	})
})

describe("BalanceStore", () => {
	let store: BalanceStore
	const theo = (body = "S2: 40% -> 30%", expected = 0) => ({
		kind: "hero" as const,
		name: "Theo",
		note: "",
		body,
		expected,
	})
	const r = (number: number) => [{ key: "theo", number }]

	beforeEach(() => {
		store = new BalanceStore(":memory:", new Set(["1"]))
		for (const [id, name] of [
			["1", "owner"],
			["2", "ann"],
			["3", "bob"],
			["4", "cat"],
			["5", "stranger"],
		])
			store.signIn({ id, username: name, name })
		store.setRole("1", "2", "approver")
		store.setRole("1", "3", "approver")
		store.setRole("1", "4", "member")
	})

	test("people without a role can do nothing", () => {
		expect(() => store.propose("5", [theo()])).toThrow("access")
		expect(() => store.setRole("5", "5", "approver")).toThrow("access")
		expect(() => store.setRole("2", "5", "member")).toThrow("permission")
		expect(() => store.setRequiredApprovals("2", 1)).toThrow("permission")
		expect(store.people("1").requests.map((user) => user.id)).toEqual(["5"])
	})

	test("people with the required Discord role join as editors", () => {
		const join = (id: string) => {
			const user = store.sessionUser(store.signIn({ id, username: id, name: id }, true))!
			return [user.role, user.declined]
		}
		expect(join("6")).toEqual(["member", false])
		// Someone already waiting joins too.
		expect(join("5")).toEqual(["member", false])
		// Roles given by an owner stay as they are.
		store.setRole("1", "5", "viewer")
		expect([join("1")[0], join("2")[0], join("5")[0]]).toEqual(["owner", "approver", "viewer"])
		// Declined and removed people stay out.
		store.setRole("1", "6", null)
		expect(join("6")).toEqual([null, true])
	})

	test("declined and removed people stop being requests until they are added", () => {
		store.setRole("1", "5", null)
		store.signIn({ id: "5", username: "stranger", name: "stranger" })
		store.setRole("1", "4", null)
		expect(store.people("1").requests).toEqual([])
		expect(
			store
				.people("1")
				.declined.map((user) => user.id)
				.sort(),
		).toEqual(["4", "5"])
		store.setRole("1", "5", "member")
		expect(store.people("1").team.find((user) => user.id === "5")).toMatchObject({
			role: "member",
			declined: false,
		})
	})

	test("only owners choose the sign-in server and role", () => {
		const server = "123456789012345678"
		const role = "223456789012345678"
		expect(store.signInServer()).toBeNull()
		expect(store.signInRole()).toBeNull()
		expect(() => store.setSignIn("2", server, "")).toThrow("permission")
		expect(() => store.setSignIn("1", "my server", "")).toThrow("17 to 20")
		expect(() => store.setSignIn("1", server, "Balance")).toThrow("role ID")
		expect(() => store.setSignIn("1", server, server)).toThrow("server's own ID")
		expect(store.signInServer()).toBeNull()
		store.setSignIn("1", ` ${server} `, ` ${role} `)
		expect([store.signInServer(), store.signInRole()]).toEqual([server, role])
		store.setSignIn("1", server, "")
		expect(store.signInRole()).toBeNull()
	})

	test("viewers can read but change nothing", () => {
		store.setRequiredApprovals("1", 1)
		store.propose("4", [theo()])
		store.setRole("1", "4", "viewer")
		store.setRole("1", "5", "viewer")
		expect(store.member("5")?.role).toBe("viewer")
		expect(store.people("1").requests).toEqual([])
		const refused: (() => void)[] = [
			() => store.propose("5", [{ ...theo(), name: "Jane" }]),
			() => store.revise("5", r(1)[0], "S2: 1%", ""),
			() => store.comment("5", "theo", "hi"),
			() => store.vote("5", r(1), "approve"),
			() => store.override("5", r(1)),
			() => store.closeRevision("4", r(1)[0]),
			() => store.setRole("5", "5", "approver"),
			() => store.setSignIn("5", "123456789012345678", ""),
		]
		for (const attempt of refused) expect(attempt).toThrow("only read")
		store.vote("2", r(1), "approve")
		store.deploy("1", r(1), "test")
		expect(() => store.vote("5", r(1), "pass")).toThrow("only read")
		const press = (id: string, value?: string) =>
			JSON.stringify(handleBot(store, "https://x", { type: "press", userId: "5", id, value }))
		expect(press("view:a:0", "theo:1")).toContain("Theo")
		expect(press("view:a:0", "theo:1")).not.toContain("Works in test")
		expect(press("pass:theo:1")).toContain("only read")
		expect(press("mine")).toContain("Nothing needs you")
		store.setRole("1", "5", "member")
		store.vote("5", r(1), "pass")
		expect(store.target("theo")?.votes.at(-1)?.counts).toBe(true)
		store.setRole("1", "5", "viewer")
		expect(store.target("theo")?.votes.at(-1)?.counts).toBe(false)
		store.setRole("1", "5", null)
		expect(store.member("5")).toBeNull()
	})

	test("sessions follow role changes and end on sign-out", () => {
		const token = store.signIn({ id: "2", username: "ann", name: "Ann" })
		expect(store.sessionUser(token)).toMatchObject({ name: "Ann", role: "approver" })
		store.setRole("1", "2", null)
		expect(store.sessionUser(token)?.role).toBeNull()
		store.signOut(token)
		expect(store.sessionUser(token)).toBeNull()
		expect(store.sessionUser("made-up")).toBeNull()
	})

	test("two approvers approve, not members, and the author counts once", () => {
		store.propose("2", [theo()])
		expect(() => store.vote("4", r(1), "approve")).toThrow("permission")
		store.vote("2", r(1), "approve")
		store.vote("2", r(1), "approve")
		expect(store.target("theo")?.stage).toBe("review")
		store.vote("3", r(1), "approve")
		expect(store.target("theo")?.stage).toBe("approved")
	})

	test("a new revision needs approval again, and stale votes are refused", () => {
		store.propose("4", [theo()])
		store.vote("2", r(1), "approve")
		store.vote("3", r(1), "approve")
		store.revise("4", r(1)[0], "S2: 40% -> 35%", "")
		expect(store.target("theo")).toMatchObject({ number: 2, stage: "review", votes: [] })
		expect(() => store.vote("2", r(1), "approve")).toThrow("now at r2")
		expect(() => store.deploy("1", r(2), "test")).toThrow("isn't approved")
	})

	test("a change request blocks and reopens", () => {
		store.propose("4", [theo()])
		store.vote("2", r(1), "approve")
		store.vote("3", r(1), "approve")
		store.vote("1", r(1), "changes", "Too strong in Guild Conquest")
		expect(store.events("theo").find((event) => event.kind === "changes")?.detail).toBe(
			"Too strong in Guild Conquest",
		)
		expect(store.target("theo")?.stage).toBe("review")
		store.vote("1", r(1), "approve")
		expect(store.target("theo")?.stage).toBe("approved")
	})

	test("a removed approver's vote stops counting; lowering the number approves", () => {
		store.propose("4", [theo()])
		store.vote("2", r(1), "approve")
		store.setRole("1", "2", "member")
		store.vote("3", r(1), "approve")
		expect(store.target("theo")?.stage).toBe("review")
		store.setRequiredApprovals("1", 1)
		expect(store.target("theo")?.stage).toBe("approved")
		expect(() => store.setRequiredApprovals("1", 0)).toThrow()
	})

	test("only an owner overrides, despite objections and on their own revision", () => {
		store.propose("1", [theo()])
		store.vote("2", r(1), "changes", "Too strong")
		expect(() => store.override("3", r(1))).toThrow("permission")
		store.override("1", r(1))
		expect(store.target("theo")).toMatchObject({ stage: "approved", overriddenBy: "owner" })
		expect(() => store.vote("3", r(1), "changes")).toThrow("as owner")
		expect(() => store.override("1", r(1))).toThrow("no longer")
		store.deploy("1", r(1), "test")
		store.revise("4", r(1)[0], "S2: 38%", "")
		expect(store.target("theo")).toMatchObject({ number: 2, stage: "review", overriddenBy: null })
	})

	test("search finds names first, then texts, notes, types and authors", () => {
		const change = (kind: "hero" | "bugfix", name: string, body: string, note = "") =>
			({ kind, name, body, note, expected: 0 }) as const
		store.propose("4", [
			change("hero", "Jane", "S4: with Theo"),
			change("hero", "Theo", "S2: 30%", "PvP"),
			change("bugfix", "Login", "Crash"),
		])
		const find = (q: string) => searchTargets(store.targets(), q).map(({ name }) => name)
		expect(find("THEO")).toEqual(["Theo", "Jane"])
		expect(find("theo pvp")).toEqual(["Theo"])
		expect(find("bugfix")).toEqual(["Login"])
		expect(find("cat")).toHaveLength(3)
		expect(find(" ")).toHaveLength(3)
		expect(find("nobody")).toEqual([])
	})

	test("servers keep their own revision and undo restores the previous one", () => {
		store.setRequiredApprovals("1", 1)
		store.propose("4", [theo()])
		store.vote("2", r(1), "approve")
		expect(() => store.vote("4", r(1), "pass")).toThrow("test server")
		expect(() => store.deploy("2", r(1), "test")).toThrow("permission")
		store.deploy("1", r(1), "test")
		store.vote("3", r(1), "release")
		store.deploy("1", r(1), "live")
		store.vote("4", r(1), "fail")
		store.propose("4", [theo("S2: 35%", 1)])
		store.vote("2", r(2), "approve")
		store.deploy("1", r(2), "test")
		expect(store.target("theo")).toMatchObject({
			stage: "test",
			environments: { test: 2, staging: null, live: 1 },
		})
		store.undeploy("1", r(2)[0], "test")
		expect(store.target("theo")).toMatchObject({ stage: "approved", environments: { test: 1 } })
	})

	test("staging and live need a second approval after testing", () => {
		const stage = () => store.target("theo")?.stage
		store.propose("4", [theo()])
		store.override("1", r(1))
		expect(() => store.vote("2", r(1), "release")).toThrow("test server")
		store.deploy("1", r(1), "test")
		for (const server of ["staging", "live"] as const)
			expect(() => store.deploy("1", r(1), server)).toThrow("approved for release")
		store.vote("4", r(1), "pass")
		expect(nextStep(store.target("theo")!, 2)).toBe(
			"Works for cat. Needs 2 more approvals before staging and live.",
		)
		expect(() => store.vote("4", r(1), "release")).toThrow("permission")
		// A problem blocks it, and replaces that person's own approval.
		store.vote("2", r(1), "release")
		store.vote("2", r(1), "fail", "Too weak")
		store.vote("3", r(1), "release")
		store.vote("1", r(1), "release")
		expect(stage()).toBe("test")
		store.vote("2", r(1), "release")
		expect(stage()).toBe("ready")
		expect(() => store.vote("3", r(1), "release")).toThrow("already approved for release")
		// A problem found before staging takes the approval back.
		store.vote("4", r(1), "fail", "Crash")
		expect(stage()).toBe("test")
		expect(() => store.deploy("1", r(1), "staging")).toThrow("approved for release")
		store.vote("4", r(1), "pass")
		expect(stage()).toBe("ready")
		// One approval covers both servers.
		store.deploy("1", r(1), "staging")
		store.deploy("1", r(1), "live")
		expect(stage()).toBe("live")
		// A new revision starts over.
		store.revise("4", r(1)[0], "S2: 35%", "")
		expect(store.target("theo")).toMatchObject({ stage: "review", released: false })
	})

	test("staging and live are grouped by the day of the mark", () => {
		const now = Date.now
		const on = (time: string, work: () => void) => {
			Date.now = () => Date.parse(time)
			try {
				work()
			} finally {
				Date.now = now
			}
		}
		const jane = [{ key: "jane", number: 1 }]
		const days = (timeZone = "UTC") =>
			byStageDay(
				store.targets().map((target) => ({ target })),
				timeZone,
			).map(({ title, items }) => [title, items.map(({ target }) => target.name)])
		store.propose("4", [theo(), { ...theo(), name: "Jane" }])
		for (const refs of [r(1), jane]) {
			store.override("1", refs)
			store.deploy("1", refs, "test")
			store.override("1", refs)
		}
		on("2026-03-01T23:59:00Z", () => store.deploy("1", r(1), "staging"))
		on("2026-03-02T00:01:00Z", () => store.deploy("1", jane, "staging"))
		expect(days()).toEqual([
			["March 2, 2026", ["Jane"]],
			["March 1, 2026", ["Theo"]],
		])
		// Both were on the same day in Seoul.
		expect(days("Asia/Seoul")).toEqual([["March 2, 2026", ["Jane", "Theo"]]])
		// Going live has its own date, and undoing it brings the staging date back.
		on("2026-03-05T12:00:00Z", () => store.deploy("1", r(1), "live"))
		expect(days()[0]).toEqual(["March 5, 2026", ["Theo"]])
		store.undeploy("1", r(1)[0], "live")
		expect(days()[1]).toEqual(["March 1, 2026", ["Theo"]])
	})

	test("every stage knows when a change reached it", () => {
		const now = Date.now
		let day = 0
		/** Each step is on the next day of the month. */
		const step = (work: () => void) => {
			day++
			Date.now = () => Date.UTC(2026, 2, day)
			try {
				work()
			} finally {
				Date.now = now
			}
			const { stage, stageAt } = store.target("theo")!
			return [stage, stageAt && new Date(stageAt).getUTCDate()]
		}
		store.setRequiredApprovals("1", 1)
		expect(step(() => store.propose("4", [theo()]))).toEqual(["review", 1])
		expect(step(() => store.vote("2", r(1), "approve"))).toEqual(["approved", 2])
		// Sent back, it has been in review since it was proposed.
		expect(step(() => store.vote("2", r(1), "changes", "Too strong"))).toEqual(["review", 1])
		expect(step(() => store.override("1", r(1)))).toEqual(["approved", 4])
		expect(step(() => store.deploy("1", r(1), "test"))).toEqual(["test", 5])
		expect(step(() => store.comment("4", "theo", "Nice"))).toEqual(["test", 5])
		expect(step(() => store.vote("2", r(1), "release"))).toEqual(["ready", 7])
		expect(step(() => store.vote("4", r(1), "fail", "Crash"))).toEqual(["test", 5])
		expect(step(() => store.override("1", r(1)))).toEqual(["ready", 9])
		expect(step(() => store.deploy("1", r(1), "staging"))).toEqual(["staging", 10])
		expect(step(() => store.revise("4", r(1)[0], "S2: 35%", ""))).toEqual(["review", 11])
		expect(step(() => store.closeRevision("4", r(2)[0]))).toEqual(["closed", 12])
	})

	test("an owner can override the release approval too", () => {
		store.propose("4", [theo()])
		store.override("1", r(1))
		store.deploy("1", r(1), "test")
		store.vote("4", r(1), "fail", "Crash")
		expect(() => store.override("2", r(1))).toThrow("permission")
		store.override("1", r(1))
		expect(store.target("theo")).toMatchObject({ stage: "ready", releaseOverriddenBy: "owner" })
		store.deploy("1", r(1), "staging")
		expect(store.target("theo")?.stage).toBe("staging")
	})

	test("changes on staging from before release approvals can still go live", () => {
		const folder = fs.mkdtempSync(path.join(os.tmpdir(), "balance-"))
		const file = path.join(folder, "b.sqlite3")
		const first = new BalanceStore(file, new Set(["1"]))
		first.signIn({ id: "1", username: "owner", name: "owner" })
		first.propose("1", [theo()])
		first.override("1", r(1))
		first.deploy("1", r(1), "test")
		first.override("1", r(1))
		first.deploy("1", r(1), "staging")
		first.close()
		// What an older version left behind: on staging, without the new columns.
		const db = new Database(file)
		db.exec("UPDATE revisions SET release_overridden_by = NULL")
		db.exec("ALTER TABLE revisions DROP COLUMN released")
		db.close()
		const again = new BalanceStore(file, new Set(["1"]))
		expect(again.target("theo")).toMatchObject({ stage: "staging", released: false })
		again.deploy("1", r(1), "live")
		expect(again.target("theo")?.stage).toBe("live")
		again.close()
	})

	test("a failed submission saves nothing", () => {
		expect(() => store.propose("4", [theo(), theo()])).toThrow("twice")
		expect(() => store.propose("4", [theo("x", 3)])).toThrow("changed while")
		expect(store.targets()).toEqual([])
		expect(store.targets()).toEqual([])
	})

	test("only the author or an owner closes a revision", () => {
		store.propose("4", [theo()])
		expect(() => store.closeRevision("2", r(1)[0])).toThrow("author")
		store.closeRevision("4", r(1)[0])
		expect(store.target("theo")?.stage).toBe("closed")
		expect(() => store.vote("2", r(1), "approve")).toThrow("no longer")
	})

	describe("Discord bot", () => {
		const CHANNEL = "123456789012345678"
		const hero = (name: string, body = "S2: 1", expected = 0) => ({
			kind: "hero" as const,
			name,
			note: "",
			body,
			expected,
		})
		/** Let the pause after the last change pass, then ask for posts. */
		const poll = () => {
			const real = Date.now
			Date.now = () => real() + 11_000
			try {
				return (handleBot(store, "https://x.test", { type: "poll" }) as { posts: BotPost[] }).posts
			} finally {
				Date.now = real
			}
		}
		const deliver = () => {
			const posts = poll()
			for (const { id, channelId, messageId, shown } of posts)
				handleBot(store, "https://x.test", {
					type: "posted",
					id,
					channelId,
					messageId: messageId ?? `m${id}`,
					shown,
				})
			return posts
		}
		const press = (userId: string, id: string, extra = {}) =>
			(handleBot(store, "https://x.test", { type: "press", userId, id, ...extra }) as { message: BotMessage })
				.message
		const text = (message: BotMessage) => JSON.stringify(message)

		beforeEach(() => {
			store.propose("4", [hero("Kasel")])
			store.setNoticeChannel("1", CHANNEL)
			expect(deliver().map((post) => post.message.embed?.title)).toEqual(["Balance updates will be posted here"])
		})

		test("only owners set it up, and nothing is posted while it is off", () => {
			expect(() => store.setNoticeChannel("2", CHANNEL)).toThrow("permission")
			expect(() => store.setNoticeChannel("1", "#general")).toThrow("17 to 20")
			expect(() => store.setPings("2", "3", false)).toThrow("permission")
			store.setNoticeChannel("1", "")
			store.propose("4", [theo()])
			expect(poll()).toEqual([])
			store.setNoticeChannel("1", CHANNEL)
			expect(poll().map((post) => post.message.embed?.title)).toEqual(["Balance updates will be posted here"])
		})

		test("changes proposed together are one post that pings the reviewers, and waits for a pause", () => {
			store.propose("2", [theo(), hero("Jane")])
			expect(handleBot(store, "https://x.test", { type: "poll" })).toEqual({ channelId: CHANNEL, posts: [] })
			const posts = deliver()
			expect(posts).toHaveLength(1)
			// Not the author, the member or the owner.
			expect(posts[0].message).toMatchObject({ content: "<@3>", pings: ["3"] })
			expect(posts[0].message.embed?.title).toBe("2 changes to review")
			expect(deliver()).toEqual([])
		})

		test("votes update the post, and approval pings the owner once", () => {
			store.propose("4", [theo()])
			const [post] = deliver()
			expect(text(press("2", "approve:theo:1"))).toContain("Needs 1 more approval")
			const [update] = deliver()
			expect(update).toMatchObject({ id: post.id, messageId: `m${post.id}` })
			expect(update.message.embed?.description).toContain("Approved by ann")
			store.vote("3", r(1), "approve")
			const posts = deliver()
			expect(posts.map((entry) => [entry.message.embed?.title, entry.message.content])).toEqual([
				["Ready to implement: Theo r1", "<@1>"],
				["New change to review: Theo r1", post.message.content],
			])
			expect(text(posts[1].message)).not.toContain("approve:")
		})

		test("a change request pings the author with the reason", () => {
			store.propose("4", [theo()])
			deliver()
			press("2", "changes:theo:1", { reason: "Too ```strong```" })
			const post = deliver().find((entry) => entry.message.embed?.title?.includes("asked for changes"))!
			expect(post.message.pings).toEqual(["4"])
			expect(post.message.embed?.description).toContain("strong")
			expect(post.message.embed?.description?.match(/```/g)).toHaveLength(2)
			store.revise("4", r(1)[0], "S2: 35%", "")
			const next = deliver()
			expect(next[0].message.embed?.title).toBe("New revision to review: Theo r2")
			expect(next[0].message.pings.sort()).toEqual(["2", "3"])
			expect(text(next.at(-1)!.message)).toContain("Replaced by r2")
		})

		test("pressing a button follows the website's rules", () => {
			store.propose("2", [theo()])
			expect(text(press("5", "approve:theo:1"))).toContain("not on the balance team")
			expect(text(press("4", "approve:theo:1"))).toContain("permission")
			expect(text(press("2", "approve:theo:1"))).toContain("Needs 1 more approval")
			store.revise("2", r(1)[0], "S2: 35%", "")
			expect(text(press("3", "approve:theo:1"))).toContain("now at r2")
			expect(text(press("3", "nonsense"))).toContain("no longer works")
			expect(store.target("theo")?.votes).toEqual([])
			expect(handleBot(store, "https://x.test", { type: "board", userId: "5" })).toEqual({ message: null })
		})

		test("forms open only for those who may use them, and comments don't block", () => {
			store.setRole("1", "5", "viewer")
			store.propose("4", [theo()])
			const ask = (userId: string, id: string) =>
				JSON.stringify(handleBot(store, "https://x.test", { type: "ask", userId, id }))
			expect(ask("2", "changes:theo:1")).toContain("What has to change")
			expect(ask("4", "changes:theo:1")).toContain("Only approvers can block")
			expect(ask("4", "comment:theo:1")).toContain("doesn't block")
			expect(ask("5", "comment:theo:1")).toContain("Viewers can only read")
			const [post] = deliver()
			expect(post.message.rows.map((row) => (Array.isArray(row) ? row.map(({ label }) => label) : []))).toEqual([
				["Approve", "Block until changed"],
				["Comment", "Edit", "What needs me?", "Open on the website"],
			])
			expect(text(press("4", "comment:theo:1", { reason: "2 slots are enough" }))).toContain("was saved")
			expect(store.events("theo")[0]).toMatchObject({
				kind: "comment",
				name: "cat",
				detail: "2 slots are enough",
			})
			expect(store.target("theo")).toMatchObject({ stage: "review", votes: [] })
			// Editing starts from the current text and makes the next revision.
			expect(handleBot(store, "https://x.test", { type: "ask", userId: "4", id: "edit:theo:1" })).toMatchObject({
				form: { title: "Edit as revision 2", value: "S2: 40% -> 30%" },
			})
			expect(ask("5", "edit:theo:1")).toContain("Viewers can only read")
			expect(text(press("5", "edit:theo:1", { reason: "S2: 1" }))).toContain("only read")
			expect(text(press("4", "edit:theo:1", { reason: "S2: 35%" }))).toContain("Theo r2")
			expect(store.target("theo")).toMatchObject({ number: 2, body: "S2: 35%", authorId: "4", stage: "review" })
			expect(ask("2", "edit:theo:1")).toContain("now at r2")
			const late = "x".repeat(4000)
			expect(press("2", "edit:theo:1", { reason: late }).embed?.description).toContain(late)
			expect(text(deliver().at(-1)!.message)).not.toContain("edit:theo:1")
			store.revise("4", r(2)[0], "y".repeat(4001), "")
			expect(ask("4", "edit:theo:3")).toContain("too long")
			// A refused form gives the text back.
			const refused = text(press("4", "changes:theo:3", { reason: "2 slots are enough" }))
			expect(refused).toContain("permission")
			expect(refused).toContain("2 slots are enough")
		})

		test("approve all covers only the revisions in that post", () => {
			store.propose("4", [theo(), hero("Jane"), hero("Cleo")])
			const [post] = deliver()
			store.revise("4", { key: "cleo", number: 1 }, "S2: 2", "")
			expect(text(press("2", `all:${post.id}`))).toContain("Approve these 2")
			press("2", `allgo:${post.id}`)
			expect(store.targets().map((target) => [target.key, target.votes.length])).toEqual([
				["cleo", 0],
				["jane", 1],
				["kasel", 0],
				["theo", 1],
			])
		})

		test("a deployment is one post, and earlier steps in the same minute are skipped", () => {
			store.propose("4", [theo(), hero("Jane")])
			const all = [...r(1), { key: "jane", number: 1 }]
			store.override("1", all)
			store.deploy("1", all, "test")
			const posts = deliver()
			expect(posts.map((post) => post.message.embed?.title)).toEqual(["On the test server: 2 changes"])
			expect(posts[0].message.pings.sort()).toEqual(["2", "3", "4"])
			expect(text(press("4", "view", { value: "theo:1" }))).toContain("pass:theo:1")
			press("4", "pass:theo:1")
			expect(text(press("4", "mine"))).not.toContain("Theo")
			expect(text(press("4", "mine"))).toContain("Jane")
		})

		test("a tested change pings approvers, and its approved release pings the owner", () => {
			store.propose("4", [theo()])
			store.override("1", r(1))
			store.deploy("1", r(1), "test")
			deliver()
			store.vote("4", r(1), "pass")
			const tested = deliver()[0].message
			expect(tested.embed?.title).toBe("Works in test, needs release approval: Theo r1")
			expect(tested.pings.sort()).toEqual(["2", "3"])
			expect(text(tested)).toContain("release:theo:1")
			// Someone else it works for isn't news.
			store.vote("2", r(1), "pass")
			expect(deliver().every((post) => post.messageId)).toBe(true)
			expect(text(press("4", "release:theo:1"))).toContain("permission")
			expect(text(press("4", "view", { value: "theo:1" }))).not.toContain("release:")
			expect(text(press("3", "mine"))).toContain("To approve for release")
			expect(text(press("3", "release:theo:1"))).toContain("Needs 1 more approval before staging")
			press("2", "release:theo:1")
			const ready = deliver()[0].message
			expect(ready.embed?.title).toBe("Ready for staging: Theo r1")
			expect(ready.pings).toEqual(["1"])
		})

		const send = (pulls: DeployedPull[]) =>
			(handleBot(store, "https://x.test", { type: "deployed", pulls }) as { marked: { key: string }[] }).marked
				.map(({ key }) => key)
				.sort()

		test("commits that start with an item's name mark it too", () => {
			const names = ["Cleo", "Hanus", "Fantastic Hybrid Animals", "Maya", "Mitra", "Jane", "Theo", "Theo's Sword"]
			const items = names.map((name) => ({ kind: "other" as const, name, note: "", body: "S2: 1", expected: 0 }))
			store.propose("4", items)
			store.override(
				"1",
				names.filter((name) => name !== "Jane").map((name) => ({ key: targetKey("other", name), number: 1 })),
			)
			const now = new Date(Date.now() + 1000).toISOString()
			const commits = [
				"feat: cleo s3l back to 40% dmg",
				"feat: fantastic hybrid animals lasts 210 sec",
				"fix(skill): hanus t5d raises s2 dmg",
				"feat: technomagic gear boosts mitra",
				"docs: mitra notes",
				"feat: jane s1 isn't approved",
				"feat: theo's sword 5 charges",
			].map((message) => ({ message, date: now }))
			// Written before the revision, like an earlier revision's commit.
			commits.push({ message: "feat: maya s2", date: "2026-01-01T00:00:00Z" })
			expect(send([{ number: 90, text: "", commits }])).toEqual(
				["Cleo", "Fantastic Hybrid Animals", "Hanus", "Theo's Sword"].map((name) => targetKey("other", name)),
			)
		})

		test("a deployment marks the approved changes its pull requests name", () => {
			const change = (kind: "hero" | "boss" | "other", name: string) =>
				({ kind, name, note: "", body: "S2: 1", expected: 0 }) as const
			store.propose("4", [
				theo(),
				change("boss", "Theo"),
				change("other", "Nail Ornament"),
				change("hero", "Jane"),
			])
			store.override("1", [...r(1), { key: "boss-theo", number: 1 }, { key: "other-nail-ornament", number: 1 }])
			deliver()
			const deployed = (...pulls: Pick<DeployedPull, "number" | "text">[]) =>
				send(pulls.map((pull) => ({ ...pull, commits: [] })))
			// Other revisions, longer names and unapproved changes don't count.
			expect(deployed({ number: 1, text: "theo-r11, theo-r2, xtheo-r1, boss-theo, jane-r1, Theo" })).toEqual([])
			expect(
				deployed(
					{ number: 88, text: "- **Nail (other-nail-ornament-r1):** 210 sec" },
					{ number: 89, text: "Proposal: Theo-r1" },
				).sort(),
			).toEqual(["other-nail-ornament", "theo"])
			expect(store.target("theo")).toMatchObject({ stage: "test", environments: { test: 1, staging: null } })
			expect(store.events("theo")[0]).toMatchObject({ kind: "auto-deployed", detail: "89" })
			const { message } = deliver()[0]
			expect(message.embed?.title).toBe("On the test server: 2 changes")
			// Also the owner, who didn't do this by hand.
			expect(message.pings.sort()).toEqual(["1", "2", "3", "4"])
			expect(deployed({ number: 89, text: "theo-r1" })).toEqual([])
		})

		test("posts fit Discord's limits", () => {
			const long = "x".repeat(40)
			store.propose(
				"4",
				Array.from({ length: 100 }, (_, index) =>
					hero(`${long} ${index}`, `${"line of text\n".repeat(700)}end`),
				),
			)
			store.revise("4", { key: `${long}-1`, number: 1 }, `${"line of text\n".repeat(650)}end`, "n".repeat(200))
			const { message } = deliver()[0]
			for (const each of [
				message,
				...deliver().map((p) => p.message),
				press("2", "mine"),
				press("2", "view", { value: `${long}-1:2` }),
				press("2", "all:2"),
			]) {
				expect(each.embed!.description.length).toBeLessThanOrEqual(4096)
				expect(each.embed!.title?.length ?? 0).toBeLessThanOrEqual(256)
				expect(each.rows.length).toBeLessThanOrEqual(5)
				for (const row of each.rows) {
					const options = Array.isArray(row) ? [] : row.options
					expect(options.length).toBeLessThanOrEqual(25)
					for (const option of options) expect(option.value.length).toBeLessThanOrEqual(100)
				}
			}
		})

		test("a deleted message is forgotten, and other failures are shown", () => {
			store.propose("4", [theo()])
			const [post] = poll()
			handleBot(store, "", { type: "failed", id: post.id, error: "No permission", drop: false })
			expect(store.noticeStatus().error).toBe("No permission")
			expect(deliver()).toHaveLength(1)
			expect(store.noticeStatus().error).toBeNull()
			handleBot(store, "", { type: "failed", id: post.id, error: "", drop: true })
			store.vote("2", r(1), "approve")
			expect(deliver()).toEqual([])
		})
	})

	test("line comparisons", () => {
		expect(lineDiff("a\nb\nc", "a\nB\nc")).toBe("  a\n- b\n+ B\n  c")
		expect(lineDiff("a", "b")).toBeNull()
	})
})
