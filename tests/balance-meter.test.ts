import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { gzipSync } from "node:zlib"
import type Database from "libsql"
import { meterPath, readMeterParams } from "@/app/balance/meter/components/meter-path"
import { METER_LIMITS } from "@/lib/balance/meter"
import { NO_FILTERS, meterMode, type MeterFilters } from "@/lib/balance/meter-filters"
import { BalanceStore } from "@/lib/balance/store"

let folder: string
let board: BalanceStore
const limits = { ...METER_LIMITS }

const fight = (change: Record<string, unknown> = {}) =>
	gzipSync(
		JSON.stringify({
			v: 1,
			app: "KR Meter 0.1.24",
			date: "2026-12-20 19:44:04",
			chapter: 7004,
			dungeon: 1,
			difficulty: 0,
			end: "timeout",
			endMs: 211500,
			units: [
				{ uid: 0, name: "CREATURE_NAME_31000", hero: 31000, team: 1, boss: 0, summoner: 0, maxHp: 10 },
				{ uid: 1, name: "Maya", hero: 14, team: 0, summoner: 0 },
				{ uid: 2, name: "Seves", hero: 25004, team: 0, summoner: 1 },
				{ uid: 3, name: "Xanadus", hero: 5, team: 1, boss: 1, summoner: 0, maxHp: 1000 },
			],
			hits: [],
			casts: [],
			waves: [[2500, 1]],
			...change,
		}),
	)
const connect = (user = "editor") => {
	const { key } = board.meter.redeem(board.meter.connectCode(user))
	return { key, keyId: board.meter.keyUser(key)!.keyId }
}
const stored = () => {
	const place = path.join(folder, "meter-logs")
	return fs.existsSync(place) ? fs.readdirSync(place).length : 0
}

/** Lists and nothing else: tiny when packed, and slow to parse. */
const lists = (bytes: number) => gzipSync(`[${"[],".repeat(Math.floor(bytes / 3) - 1)}[]]`)
/** The longest the event loop stood still while `work` ran. */
async function longestStall(work: () => Promise<unknown>) {
	let longest = 0
	let last = performance.now()
	const tick = () => {
		const now = performance.now()
		longest = Math.max(longest, now - last)
		last = now
	}
	const timer = setInterval(tick, 5)
	try {
		await work()
	} finally {
		clearInterval(timer)
	}
	tick()
	return longest
}

beforeEach(() => {
	folder = fs.mkdtempSync(path.join(os.tmpdir(), "balance-meter-"))
	board = new BalanceStore(":memory:", new Set(["owner"]), folder)
	for (const id of ["owner", "editor", "other", "viewer"]) board.signIn({ id, username: id, name: id })
	board.setRole("owner", "editor", "member")
	board.setRole("owner", "other", "member")
	board.setRole("owner", "viewer", "viewer")
})

afterEach(() => {
	Object.assign(METER_LIMITS, limits)
	board.close()
	fs.rmSync(folder, { recursive: true, force: true })
})

describe("connecting a meter", () => {
	test("a link works once and only for ten minutes", () => {
		const code = board.meter.connectCode("editor")
		expect(board.meter.redeem(code).user.id).toBe("editor")
		expect(() => board.meter.redeem(code)).toThrow("already used")
		const late = board.meter.connectCode("editor", 1000)
		expect(() => board.meter.redeem(late, 1001 + METER_LIMITS.codeMs)).toThrow("expired")
	})

	test("viewers can't connect, and losing the right to edit stops the key", () => {
		expect(() => board.meter.connectCode("viewer")).toThrow()
		const { key } = connect()
		board.setRole("owner", "editor", "viewer")
		expect(board.meter.keyUser(key)).toBeNull()
	})

	test("a key stops when it is disconnected, by its owner or by the meter", () => {
		const a = connect()
		expect(() => board.meter.revokeKey("other", a.keyId)).toThrow("already disconnected")
		board.meter.revokeKey("editor", a.keyId)
		expect(board.meter.keyUser(a.key)).toBeNull()
		const b = connect()
		expect(board.meter.revokeByKey(b.key)).toBe(true)
		expect(board.meter.revokeByKey(b.key)).toBe(false)
		expect(board.meter.keyUser(b.key)).toBeNull()
	})

	test("the oldest key goes when there are too many", () => {
		const first = connect()
		for (let i = 0; i < METER_LIMITS.keysPerPerson; i++) connect()
		expect(board.meter.keys("editor")).toHaveLength(METER_LIMITS.keysPerPerson)
		expect(board.meter.keyUser(first.key)).toBeNull()
	})
})

describe("uploaded fights", () => {
	test("are kept packed, with what the list shows", async () => {
		const { keyId } = connect()
		const packed = fight()
		const { id } = await board.meter.addLog("editor", keyId, "..\\..\\a.json", packed)
		const log = board.meter.log(id)!
		expect(log.name).toBe("a.json")
		expect(log.uploaderName).toBe("editor")
		expect(log.summary).toEqual({
			date: "2026-12-20 19:44:04",
			durationMs: 209000,
			chapter: 7004,
			dungeon: 1,
			difficulty: 0,
			end: "timeout",
			result: "time",
			boss: "Xanadus",
			heroes: ["Maya"],
			app: "KR Meter 0.1.24",
		})
		expect(fs.readFileSync(board.meter.logPath(id)).equals(packed)).toBe(true)
	})

	test("are kept once per person, also when sent twice at the same time", async () => {
		const { keyId } = connect()
		const send = () => board.meter.addLog("editor", keyId, "a.json", fight())
		const both = await Promise.all([send(), send()])
		expect(both.map(({ duplicate }) => duplicate).sort()).toEqual([false, true])
		expect(both[0].id).toBe(both[1].id)
		expect(await send()).toEqual({ id: both[0].id, duplicate: true })
		expect(stored()).toBe(1)
	})

	test("take the place of an earlier save of the same fight", async () => {
		const { keyId } = connect()
		const first = await board.meter.addLog("editor", keyId, "a.json", fight(), 1)
		const later = fight({ endMs: 402500 })
		expect(await board.meter.addLog("editor", keyId, "a.json", later, 2)).toEqual({
			id: first.id,
			duplicate: false,
		})
		expect(board.meter.log(first.id)).toMatchObject({ uploadedAt: 2, summary: { durationMs: 400000 } })
		expect(fs.readFileSync(board.meter.logPath(first.id)).equals(later)).toBe(true)
		expect(board.meter.usage("editor")).toEqual({ bytes: later.length, count: 1 })
		expect(stored()).toBe(1)
		// Another start, another name and another person are other fights.
		await board.meter.addLog("editor", keyId, "a.json", fight({ date: "2026-12-21 10:00:00" }))
		await board.meter.addLog("editor", keyId, "b.json", fight({ endMs: 5000 }))
		await board.meter.addLog("other", connect("other").keyId, "a.json", fight({ endMs: 6000 }))
		expect(board.meter.page({}).total).toBe(4)
		expect(stored()).toBe(4)
	})

	test("can be replaced when there is no room for one more", async () => {
		const { keyId } = connect()
		const first = await board.meter.addLog("editor", keyId, "a.json", fight())
		METER_LIMITS.storedBytes = fight().length + 20
		const again = await board.meter.addLog("editor", keyId, "a.json", fight({ endMs: 402500 }))
		expect(again).toEqual({ id: first.id, duplicate: false })
		// The same name, but another fight: that one needs room.
		const other = board.meter.addLog("editor", keyId, "a.json", fight({ date: "2026-12-21 10:00:00" }))
		await expect(other).rejects.toMatchObject({ status: 507 })
		expect(stored()).toBe(1)
	})

	test("list how long the fight was and how it went", async () => {
		const { keyId } = connect()
		let n = 0
		const summary = async (change: Record<string, unknown>) => {
			const { id } = await board.meter.addLog("editor", keyId, `${n++}`, fight(change))
			return board.meter.log(id)!.summary
		}
		const hit = (ms: number, target: number, hp: number) => [ms, 1, target, 3, 0, 0, 5, 0, -1, 0, hp]
		// The player left in the first wave, or in a later one: "endMs" is 0 or the end of an earlier wave.
		const hits = [hit(1500, 3, 90), hit(61500, 3, 50)]
		expect(await summary({ end: "abandoned", endMs: 0, hits })).toMatchObject({ durationMs: 60000, result: "left" })
		expect(await summary({ endMs: 30000, hits })).toMatchObject({ durationMs: 60000 })
		expect(await summary({ endMs: 0, waves: [] })).toMatchObject({ durationMs: 0 })
		// The game's own verdict, from meter 0.1.29 on.
		const ended = { end: "ended" }
		expect((await summary({ ...ended, winner: 0 })).result).toBe("win")
		expect((await summary({ ...ended, winner: 0, waves: [[0, 3]] })).result).toBe("left")
		expect((await summary({ ...ended, winner: 0, left: 1 })).result).toBe("left")
		expect((await summary({ ...ended, winner: 1 })).result).toBe("loss")
		expect((await summary({ end: "timeout", winner: 1 })).result).toBe("time")
		// With several bosses it is about the one that took the most damage.
		const boss = (uid: number, name: string) => ({ uid, name, team: 1, boss: 1, summoner: 0, maxHp: 1 })
		const units = [boss(7, "Left Hand"), boss(3, "Apocalypsion"), { uid: 1, name: "Maya", hero: 14, team: 0 }]
		expect(await summary({ ...ended, units, hits: [hit(1, 3, 9), hit(2, 3, 0), hit(3, 7, 9)] })).toMatchObject({
			boss: "Apocalypsion",
			result: "win",
		})
		// Older logs: who was dead at the end.
		expect((await summary({ ...ended, hits: [hit(1, 3, 0)] })).result).toBe("win")
		expect((await summary({ ...ended, hits: [hit(1, 3, 9), hit(2, 1, 0)] })).result).toBe("loss")
		expect((await summary({ ...ended, hits: [hit(1, 3, 9)] })).result).toBe("")
	})

	test("can come from the Meter tab, without a meter", async () => {
		const first = await board.meter.addLog("editor", null, "a.json", fight())
		expect(board.meter.log(first.id)).toMatchObject({ uploaderName: "editor", summary: { boss: "Xanadus" } })
		// Sent by the meter as well: still one fight.
		const { keyId } = connect()
		const again = await board.meter.addLog("editor", keyId, "a.json", fight({ endMs: 402500 }))
		expect(again.id).toBe(first.id)
		await expect(board.meter.addLog("viewer", null, "a.json", fight())).rejects.toThrow("only read")
		await expect(board.meter.addLog("nobody", null, "a.json", fight())).rejects.toThrow("access")
		expect(stored()).toBe(1)
	})

	test("must be a meter log that the viewer can open", async () => {
		const { keyId } = connect()
		const refused = async (packed: Buffer, message: string) =>
			expect(board.meter.addLog("editor", keyId, "a", packed)).rejects.toThrow(message)
		await refused(Buffer.from("no"), "packed KR Meter log")
		await refused(gzipSync("{"), "KR Meter log")
		await refused(gzipSync("[1]"), "KR Meter log")
		await refused(gzipSync("null"), "KR Meter log")
		for (const change of [
			{ v: 2 },
			{ date: 1 },
			{ units: undefined },
			{ units: [null] },
			{ units: [[]] },
			{ hits: undefined },
			{ hits: [null] },
			{ hits: [{}] },
			{ casts: undefined },
			{ casts: {} },
			{ casts: [1] },
			{ waves: undefined },
			{ waves: "no" },
			{ waves: [null] },
			{ links: [null] },
			{ buffs: {} },
			{ hitCols: 1 },
			{ psets: [1] },
			{ msets: {} },
			// A hit in a state, without the list of states.
			{ hits: [[0, 1, 2, 3, 0, 0, 5, 0, 0]] },
		])
			await refused(fight(change), "doesn't know")
		expect(stored()).toBe(0)
		await board.meter.addLog("editor", keyId, "a", fight({ hits: [[0, 1, 2, 3, 0, 0, 5, 0, 0]], states: ["Stun"] }))
		expect(stored()).toBe(1)
	})

	test("are deleted by their uploader or an owner, file included", async () => {
		const { keyId } = connect()
		const a = await board.meter.addLog("editor", keyId, "a.json", fight())
		const b = await board.meter.addLog("editor", keyId, "b.json", fight({ endMs: 1 }))
		expect(() => board.meter.deleteLogs("other", [a.id])).toThrow("only delete")
		board.meter.deleteLogs("editor", [a.id])
		board.meter.deleteLogs("owner", [b.id])
		expect(board.meter.page({}).total).toBe(0)
		expect(stored()).toBe(0)
	})

	test("stay when the meter is disconnected", async () => {
		const { keyId } = connect()
		await board.meter.addLog("editor", keyId, "a.json", fight())
		board.meter.revokeKey("editor", keyId)
		expect(board.meter.page({}).total).toBe(1)
	})

	test("are refused when the meter is disconnected while they arrive", async () => {
		const { keyId } = connect()
		const upload = board.meter.addLog("editor", keyId, "a.json", fight())
		board.meter.revokeKey("editor", keyId)
		await expect(upload).rejects.toMatchObject({ name: "BalanceError", status: 401 })
		const again = connect()
		const second = board.meter.addLog("editor", again.keyId, "a.json", fight())
		board.setRole("owner", "editor", "viewer")
		await expect(second).rejects.toMatchObject({ name: "BalanceError", status: 401 })
		// Someone else's key doesn't count.
		const other = connect("other")
		await expect(board.meter.addLog("owner", other.keyId, "a", fight())).rejects.toMatchObject({ status: 401 })
		expect(stored()).toBe(0)
	})

	test("stop when someone's space is full, but not for a fight already kept", async () => {
		const { keyId } = connect()
		const packed = fight()
		const next = [fight({ endMs: 1 }), fight({ endMs: 2 })]
		const { id } = await board.meter.addLog("editor", keyId, "a.json", packed)
		expect(board.meter.usage("editor")).toEqual({ bytes: packed.length, count: 1 })
		expect(board.meter.usage("other")).toEqual({ bytes: 0, count: 0 })
		// Room for one more: of two at the same time, one is refused.
		METER_LIMITS.storedBytes = packed.length + Math.max(...next.map((one) => one.length))
		const results = await Promise.allSettled(
			next.map((one, i) => board.meter.addLog("editor", keyId, `b${i}`, one)),
		)
		expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"])
		const refusal = results.find((result) => result.status === "rejected")!.reason
		expect(refusal).toMatchObject({ name: "BalanceError", status: 507 })
		expect(refusal.message).toContain("Delete old fights on the Meter tab")
		expect(await board.meter.addLog("editor", keyId, "a.json", packed)).toEqual({ id, duplicate: true })
		expect(stored()).toBe(2)
		await board.meter.addLog("other", connect("other").keyId, "a.json", packed)
	})
})

describe("reading logs away from the main thread", () => {
	test("a small upload that unpacks into 149 MB is refused without a stall", async () => {
		const { keyId } = connect()
		const bomb = lists(149 * 1024 * 1024)
		expect(bomb.length).toBeLessThan(1024 * 1024)
		const stall = await longestStall(() =>
			expect(board.meter.addLog("editor", keyId, "a", bomb)).rejects.toThrow("too big"),
		)
		expect(stall).toBeLessThan(500)
		expect(stored()).toBe(0)
	}, 30_000)

	test("millions of lists that fit in the size limit don't stall it either", async () => {
		const { keyId } = connect()
		const packed = lists(29 * 1024 * 1024)
		const send = () => expect(board.meter.addLog("editor", keyId, "a", packed)).rejects.toThrow("too big")
		expect(await longestStall(send)).toBeLessThan(500)
		// Also when they do get parsed.
		METER_LIMITS.rawParts = Infinity
		const parsed = () => expect(board.meter.addLog("editor", keyId, "a", packed)).rejects.toThrow("KR Meter log")
		expect(await longestStall(parsed)).toBeLessThan(500)
		expect(stored()).toBe(0)
	}, 60_000)

	test("a log that takes too long is given up, and the next one is read", async () => {
		const { keyId } = connect()
		METER_LIMITS.readMs = 1
		for (let i = 0; i < 3; i++)
			await expect(board.meter.addLog("editor", keyId, "a", lists(20 * 1024 * 1024))).rejects.toThrow("too long")
		METER_LIMITS.readMs = limits.readMs
		await board.meter.addLog("editor", keyId, "a", fight())
		expect(stored()).toBe(1)
	}, 60_000)

	test("only a few wait at the same time", async () => {
		const { keyId } = connect()
		const room = METER_LIMITS.readers + METER_LIMITS.waiting
		const results = await Promise.allSettled(
			Array.from({ length: room + 3 }, (_, i) =>
				board.meter.addLog("editor", keyId, `a${i}`, fight({ endMs: i })),
			),
		)
		const refused = results.filter((result) => result.status === "rejected")
		expect(refused).toHaveLength(3)
		for (const { reason } of refused) expect(reason).toMatchObject({ name: "BalanceError", status: 503 })
		expect(stored()).toBe(room)
		expect((await board.meter.addLog("editor", keyId, "b", fight({ endMs: 99 }))).duplicate).toBe(false)
	})
})

describe("the list of fights", () => {
	/** Straight into the database: only the list is tested here. */
	const add = (id: string, created: number, summary: Record<string, unknown> = {}, user = "editor") =>
		(board as unknown as { db: Database.Database }).db
			.prepare("INSERT INTO meter_logs VALUES (?, ?, NULL, 'a.json', ?, 1, 1, ?, ?)")
			.run(
				id,
				user,
				id,
				JSON.stringify({ date: "", chapter: 1, dungeon: 1, boss: "", heroes: [], end: "won", ...summary }),
				created,
			)
	const ids = (query: string) => board.meter.page({ query }).logs.map(({ id }) => id)

	test("has every fight, in pages with the newest first", () => {
		expect(board.meter.page({ page: 3 })).toEqual({ logs: [], total: 0, page: 1, pages: 1 })
		// Pairs that arrived in the same millisecond.
		for (let i = 0; i < 620; i++) add(`f${i}`, Math.floor(i / 2))
		const seen: string[] = []
		for (let page = 1; page <= 13; page++) {
			const { logs, ...rest } = board.meter.page({ page })
			expect(rest).toEqual({ total: 620, page, pages: 13 })
			expect(logs).toHaveLength(page < 13 ? METER_LIMITS.pageSize : 20)
			seen.push(...logs.map(({ id }) => id))
		}
		expect(seen).toEqual(Array.from({ length: 620 }, (_, i) => `f${619 - i}`))
		expect(board.meter.page({ page: 99 }).page).toBe(13)
		for (const page of [0, -5, NaN]) expect(board.meter.page({ page }).page).toBe(1)
		expect(board.meter.page({ page: 2.7 }).page).toBe(2)
	})

	test("is searched as a whole, by boss, date, uploader, hero and mode", () => {
		add("old", 1, {
			boss: "Xanadus",
			date: "2026-12-20 19:44",
			heroes: ["Maya", "Élan"],
			chapter: 7004,
			dungeon: 2,
		})
		for (let i = 0; i < 60; i++) add(`f${i}`, 10 + i, { boss: "Lakreil", heroes: ["100%_\\"] }, "other")
		for (const query of ["xanaDUS", "2026-12-20", "maya", "élan", "7004-2", "EDIT", "  maya \n xana 19:44 "])
			expect(ids(query)).toEqual(["old"])
		expect(board.meter.page({ query: "lak other", page: 2 })).toMatchObject({ total: 60, page: 2, pages: 2 })
		expect(board.meter.page({ query: "lak other", page: 2 }).logs).toHaveLength(10)
		expect(board.meter.page({ query: "maya lakreil" })).toEqual({ logs: [], total: 0, page: 1, pages: 1 })
		expect(board.meter.page({ query: " " }).total).toBe(61)
	})

	test("doesn't find names of fields or wildcards", () => {
		add("a", 1, { boss: "Xanadus", heroes: ["Maya"] })
		for (const query of ["boss", "heroes", "won", "%", "_", "\\", '"', "[", "x%s", "xan_dus"])
			expect(ids(query)).toEqual([])
		add("b", 2, { boss: "100%_\\" })
		for (const query of ["%", "_", "\\", "0%_"]) expect(ids(query)).toEqual(["b"])
	})

	test("can be filtered, together with a search", () => {
		add("a", 1, { boss: "Xanadus", heroes: ["Maya", "Seria"], chapter: 7004, result: "win" })
		add("b", 2, { boss: "Xanadus", heroes: ["Maya"], chapter: 7004, result: "loss" }, "other")
		add("c", 3, { boss: "Lakreil", heroes: ["Seria"], chapter: 10, result: "win" })
		add("d", 4, { boss: "", heroes: ["May"], chapter: 9900, result: "" })
		add("e", 5, { boss: "Lakreil 2", heroes: ["Theo"], chapter: 3 })
		const found = (filters: Partial<MeterFilters>) => {
			const { logs, total } = board.meter.page(filters)
			expect(total).toBe(logs.length)
			for (const { summary } of logs) if (filters.mode) expect(meterMode(summary.chapter)).toBe(filters.mode)
			return logs.map(({ id }) => id).join("")
		}
		expect(found({ boss: "Lakreil" })).toBe("c")
		expect(found({ hero: "Maya" })).toBe("ba")
		expect(found({ result: "win" })).toBe("ca")
		expect(found({ uploader: "other" })).toBe("b")
		expect(found({ mode: "worldboss" })).toBe("ba")
		expect(found({ mode: "raid" })).toBe("c")
		expect(found({ mode: "conquest" })).toBe("d")
		expect(found({ mode: "dungeon" })).toBe("e")
		expect(found({ query: "xana", mode: "worldboss", boss: "Xanadus", hero: "Seria", result: "win" })).toBe("a")
		expect(found({ query: "xana", uploader: "editor", result: "loss" })).toBe("")
		expect(found({ boss: "' OR 1=1 --" })).toBe("")
		expect(board.meter.choices()).toEqual({
			bosses: ["Lakreil", "Lakreil 2", "Xanadus"],
			heroes: ["May", "Maya", "Seria", "Theo"],
			uploaders: [
				{ id: "editor", name: "editor" },
				{ id: "other", name: "other" },
			],
		})
	})

	test("can be sorted", () => {
		add("a", 1, { boss: "Xanadus", durationMs: 5, date: "2026-12-21 10:00:00" })
		add("b", 2, { boss: "", durationMs: 9, date: "2026-12-19 10:00:00" })
		add("c", 3, { boss: "lakreil", durationMs: 5, date: "2026-12-20 10:00:00" })
		const sorted = (sort: MeterFilters["sort"]) =>
			board.meter
				.page({ sort })
				.logs.map(({ id }) => id)
				.join("")
		expect(sorted("newest")).toBe("cba")
		expect(sorted("oldest")).toBe("abc")
		expect(sorted("played")).toBe("acb")
		expect(sorted("longest")).toBe("bca")
		expect(sorted("shortest")).toBe("cab")
		expect(sorted("boss")).toBe("cab")
	})

	test("keeps its filters in the address, and ignores odd ones", () => {
		const filters: MeterFilters = {
			query: "a b",
			mode: "raid",
			boss: "Left & Right",
			hero: "Élan",
			result: "time",
			uploader: "1",
			sort: "longest",
		}
		const url = new URL(meterPath(filters, 3), "http://localhost")
		expect(readMeterParams(Object.fromEntries(url.searchParams))).toEqual({ filters, page: 3 })
		expect(readMeterParams({ mode: "toString", result: "x", sort: "x", boss: ["a", "b"], hero: "" })).toEqual({
			filters: NO_FILTERS,
			page: 1,
		})
		expect(meterPath(NO_FILTERS)).toBe("/balance/meter")
	})

	test("takes a very long search", () => {
		add("a", 1, { boss: "aaaa" })
		expect(ids("a ".repeat(50_000))).toEqual(["a"])
		expect(ids("a".repeat(100_000))).toEqual([])
		expect(ids(`${"b".repeat(99)}\u{1f600}`)).toEqual([])
	})
})

describe("the upload address", () => {
	let user: { id: string; role: string } | null = null
	/** The same for every route: a module that was loaded once keeps the names it had. */
	function mockSite() {
		mock.module("@/lib/balance/config", () => ({ balanceConfig: () => ({}) }))
		mock.module("@/lib/balance/session", () => ({ balanceStore: () => board, signedInUser: async () => user }))
	}
	const send = async (key: string, body: Buffer, during = () => {}) => {
		mockSite()
		const { POST } = await import("@/app/api/balance/meter/logs/route")
		const { NextRequest } = await import("next/server")
		const parts = new ReadableStream({
			async start(stream) {
				stream.enqueue(new Uint8Array(body.subarray(0, 10)))
				await Bun.sleep(5)
				during()
				stream.enqueue(new Uint8Array(body.subarray(10)))
				stream.close()
			},
		})
		const response = await POST(
			new NextRequest("http://localhost/api/balance/meter/logs?name=a.json", {
				method: "POST",
				headers: { authorization: `Bearer ${key}` },
				body: parts,
			}),
		)
		return { status: response.status, ...((await response.json()) as { error?: string; duplicate?: boolean }) }
	}

	test("says what happened", async () => {
		const { key } = connect()
		expect(await send(key, fight())).toMatchObject({ status: 201, duplicate: false })
		expect(await send(key, fight())).toMatchObject({ status: 200, duplicate: true })
		expect(await send(key, fight({ v: 2 }))).toMatchObject({ status: 400 })
		METER_LIMITS.storedBytes = 1
		expect(await send(key, fight({ endMs: 1 }))).toMatchObject({ status: 507 })
	})

	test("takes uploads from the tab only from signed-in people who can edit", async () => {
		mockSite()
		const { POST } = await import("@/app/api/balance/meter/upload/route")
		const { NextRequest } = await import("next/server")
		const status = async () => {
			const url = "http://localhost/api/balance/meter/upload?name=a.json"
			return (await POST(new NextRequest(url, { method: "POST", body: new Uint8Array(fight()) }))).status
		}
		expect(await status()).toBe(401)
		user = { id: "viewer", role: "viewer" }
		expect(await status()).toBe(403)
		expect(stored()).toBe(0)
		user = { id: "editor", role: "member" }
		expect(await status()).toBe(201)
		expect(await status()).toBe(200)
		expect(board.meter.page({}).logs.map(({ uploaderId }) => uploaderId)).toEqual(["editor"])
	})

	test("gives the same answer when the meter was disconnected before or during the upload", async () => {
		const a = connect()
		const during = await send(a.key, fight(), () => board.meter.revokeByKey(a.key))
		expect(during.status).toBe(401)
		expect(during.error).toContain("isn't connected any more")
		expect(await send(a.key, fight())).toEqual(during)
		const b = connect()
		expect(await send(b.key, fight(), () => board.setRole("owner", "editor", "viewer"))).toEqual(during)
		expect(stored()).toBe(0)
	})
})
