import { beforeEach, describe, expect, test } from "bun:test"
import { parseProposals, targetKey, type KnownNames } from "@/lib/balance/parse"
import { BalanceStore } from "@/lib/balance/store"

const known: KnownNames = { hero: ["Theo", "Jane", "Isolet", "Apocalypsion"], boss: ["Lakreil", "Apocalypsion"] }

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

	test("tells a hero from the boss of the same name", () => {
		const text = "Apocalypsion\n```a```\nApocalypsion (boss)\n```b```\nTypo\n```c```"
		expect(parseProposals(text, known).entries.map((entry) => entry.kind)).toEqual(["hero", "boss", "other"])
		expect(targetKey("hero", "Dark Lord Kasel")).toBe("dark-lord-kasel")
		expect(targetKey("boss", "Apocalypsion")).toBe("boss-apocalypsion")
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
		expect(() => store.addRound("5", "R", [theo()])).toThrow("access")
		expect(() => store.setRole("5", "5", "approver")).toThrow("access")
		expect(() => store.setRole("2", "5", "member")).toThrow("permission")
		expect(() => store.setRequiredApprovals("2", 1)).toThrow("permission")
		expect(store.people("1").requests.map((user) => user.id)).toEqual(["5"])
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

	test("only owners choose the sign-in server", () => {
		expect(store.signInServer()).toBeNull()
		expect(() => store.setSignInServer("2", "123456789012345678")).toThrow("permission")
		expect(() => store.setSignInServer("1", "my server")).toThrow("17 to 20")
		store.setSignInServer("1", " 123456789012345678 ")
		expect(store.signInServer()).toBe("123456789012345678")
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

	test("two approvers approve, not members and not the author", () => {
		store.addRound("2", "Round 1", [theo()])
		expect(() => store.vote("4", r(1), "approve")).toThrow("permission")
		expect(() => store.vote("2", r(1), "approve")).toThrow("someone else")
		store.vote("3", r(1), "approve")
		store.vote("3", r(1), "approve")
		expect(store.target("theo")?.stage).toBe("review")
		store.vote("1", r(1), "approve")
		expect(store.target("theo")?.stage).toBe("approved")
	})

	test("a new revision needs approval again, and stale votes are refused", () => {
		store.addRound("4", "Round 1", [theo()])
		store.vote("2", r(1), "approve")
		store.vote("3", r(1), "approve")
		store.revise("4", r(1)[0], "S2: 40% -> 35%", "")
		expect(store.target("theo")).toMatchObject({ number: 2, stage: "review", votes: [] })
		expect(() => store.vote("2", r(1), "approve")).toThrow("now at r2")
		expect(() => store.deploy("1", r(2), "test")).toThrow("isn't approved")
	})

	test("a change request blocks and reopens", () => {
		store.addRound("4", "Round 1", [theo()])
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
		store.addRound("4", "Round 1", [theo()])
		store.vote("2", r(1), "approve")
		store.setRole("1", "2", "member")
		store.vote("3", r(1), "approve")
		expect(store.target("theo")?.stage).toBe("review")
		store.setRequiredApprovals("1", 1)
		expect(store.target("theo")?.stage).toBe("approved")
		expect(() => store.setRequiredApprovals("1", 0)).toThrow()
	})

	test("only an owner overrides, despite objections and on their own revision", () => {
		store.addRound("1", "Round 1", [theo()])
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

	test("servers keep their own revision and undo restores the previous one", () => {
		store.setRequiredApprovals("1", 1)
		store.addRound("4", "Round 1", [theo()])
		store.vote("2", r(1), "approve")
		expect(() => store.vote("4", r(1), "pass")).toThrow("test server")
		expect(() => store.deploy("2", r(1), "test")).toThrow("permission")
		store.deploy("1", r(1), "test")
		store.deploy("1", r(1), "live")
		store.vote("4", r(1), "fail")
		store.addRound("4", "Round 2", [theo("S2: 35%", 1)])
		store.vote("2", r(2), "approve")
		store.deploy("1", r(2), "test")
		expect(store.target("theo")).toMatchObject({
			stage: "test",
			environments: { test: 2, staging: null, live: 1 },
		})
		store.undeploy("1", r(2)[0], "test")
		expect(store.target("theo")).toMatchObject({ stage: "approved", environments: { test: 1 } })
	})

	test("a failed round saves nothing", () => {
		expect(() => store.addRound("4", "Round 1", [theo(), theo()])).toThrow("twice")
		expect(() => store.addRound("4", "Round 1", [theo("x", 3)])).toThrow("changed while")
		expect(store.targets()).toEqual([])
		expect(store.rounds()).toEqual([])
	})

	test("only the author or an owner closes a revision", () => {
		store.addRound("4", "Round 1", [theo()])
		expect(() => store.closeRevision("2", r(1)[0])).toThrow("author")
		store.closeRevision("4", r(1)[0])
		expect(store.target("theo")?.stage).toBe("closed")
		expect(() => store.vote("2", r(1), "approve")).toThrow("no longer")
	})
})
