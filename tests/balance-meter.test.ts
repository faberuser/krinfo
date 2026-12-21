import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { gzipSync } from "node:zlib"
import { METER_LIMITS } from "@/lib/balance/meter"
import { BalanceStore } from "@/lib/balance/store"

let folder: string
let board: BalanceStore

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

beforeEach(() => {
	folder = fs.mkdtempSync(path.join(os.tmpdir(), "balance-meter-"))
	board = new BalanceStore(":memory:", new Set(["owner"]), folder)
	for (const id of ["owner", "editor", "other", "viewer"]) board.signIn({ id, username: id, name: id })
	board.setRole("owner", "editor", "member")
	board.setRole("owner", "other", "member")
	board.setRole("owner", "viewer", "viewer")
})

afterEach(() => {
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
	test("are kept packed, with what the list shows", () => {
		const { keyId } = connect()
		const packed = fight()
		const { id } = board.meter.addLog("editor", keyId, "..\\..\\a.json", packed)
		const log = board.meter.log(id)!
		expect(log.name).toBe("a.json")
		expect(log.uploaderName).toBe("editor")
		expect(log.summary.boss).toBe("Xanadus")
		expect(log.summary.heroes).toEqual(["Maya"])
		expect(fs.readFileSync(board.meter.logPath(id)).equals(packed)).toBe(true)
	})

	test("are kept once per person", () => {
		const { keyId } = connect()
		const first = board.meter.addLog("editor", keyId, "a.json", fight())
		expect(board.meter.addLog("editor", keyId, "a.json", fight())).toEqual({ id: first.id, duplicate: true })
		expect(stored()).toBe(1)
	})

	test("must be a meter log", () => {
		const { keyId } = connect()
		expect(() => board.meter.addLog("editor", keyId, "a", Buffer.from("no"))).toThrow("packed KR Meter log")
		expect(() => board.meter.addLog("editor", keyId, "a", gzipSync("[1]"))).toThrow("KR Meter log")
		expect(() => board.meter.addLog("editor", keyId, "a", fight({ v: 2 }))).toThrow("doesn't know")
		expect(stored()).toBe(0)
	})

	test("are deleted by their uploader or an owner, file included", () => {
		const { keyId } = connect()
		const a = board.meter.addLog("editor", keyId, "a.json", fight())
		const b = board.meter.addLog("editor", keyId, "b.json", fight({ endMs: 1 }))
		expect(() => board.meter.deleteLogs("other", [a.id])).toThrow("only delete")
		board.meter.deleteLogs("editor", [a.id])
		board.meter.deleteLogs("owner", [b.id])
		expect(board.meter.logs()).toHaveLength(0)
		expect(stored()).toBe(0)
	})

	test("stay when the meter is disconnected", () => {
		const { keyId } = connect()
		board.meter.addLog("editor", keyId, "a.json", fight())
		board.meter.revokeKey("editor", keyId)
		expect(board.meter.logs()).toHaveLength(1)
	})
})
