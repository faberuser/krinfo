import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { gzipSync } from "node:zlib"
import { POST } from "@/app/api/balance/usage/route"
import { readUsage, type Usage, type UsageContent, type UsageHero } from "@/lib/balance/usage"
import {
	contentGroup,
	filterHeroes,
	formatScore,
	readUsageView,
	scoreLabel,
	sortHeroes,
	sortOptions,
	sortRows,
	usagePath,
	usedShare,
} from "@/lib/balance/usage-view"

let folder: string
beforeEach(() => (folder = fs.mkdtempSync(path.join(os.tmpdir(), "usage-"))))
afterEach(() => fs.rmSync(folder, { recursive: true }))

const content = (key: string, players: number): UsageContent => ({
	key,
	title: key,
	measure: "damage",
	players,
	topPlayers: 10,
	heroes: [
		{ hero: "Kasel", players: 30, share: 60, topShare: 20, medianScore: 5, list: [] },
		{ hero: "Frey", players: 20, share: 40, topShare: 90, list: [] },
	],
	teams: [],
})
const hero = (name: string, owned: number, built: number, used: number): UsageHero => ({
	hero: name,
	owned,
	built,
	used,
	sw2: 0,
	build: null,
	list: [],
})
const usage: Usage = {
	version: 2,
	generatedAt: 1,
	windowDays: 30,
	minPlayers: 10,
	minLevel: 100,
	minTranscend: 5,
	players: ["Ann"],
	activePlayers: 50,
	contents: [content("conquest", 0), content("eclipse", 50)],
	heroes: [hero("Kasel", 40, 30, 30), hero("Frey", 40, 20, 5), hero("Roi", 40, 2, 0)],
}

test("a missing export is no data, and a new one is read without a restart", () => {
	const file = path.join(folder, "usage.json")
	expect(readUsage(file)).toBeNull()
	fs.writeFileSync(file, JSON.stringify(usage))
	expect(readUsage(file)?.activePlayers).toBe(50)
	fs.writeFileSync(file, JSON.stringify({ ...usage, activePlayers: 60 }))
	fs.utimesSync(file, new Date(), new Date(Date.now() + 5000))
	expect(readUsage(file)?.activePlayers).toBe(60)
})

test("an export of another version is refused", () => {
	const file = path.join(folder, "usage.json")
	fs.writeFileSync(file, JSON.stringify({ ...usage, version: 1 }))
	expect(() => readUsage(file)).toThrow("version 1")
})

test("the address opens builds and investment and ignores what doesn't exist", () => {
	const start = { content: "heroes", hero: null, q: "", type: null, sort: null, reverse: false }
	expect(readUsageView(usage, {})).toEqual(start)
	expect(readUsageView(null, {})).toEqual(start)
	const wrong = { content: "nope", hero: "Nobody", type: "King", sort: "toString", order: "up" }
	expect(readUsageView(usage, wrong)).toEqual(start)
	expect(usagePath(start)).toBe("/balance/usage")
	expect(readUsageView(usage, { content: "heroes", sort: "gap" }).sort).toBeNull()
})

test("a filtered list keeps its address", () => {
	const view = { content: "eclipse", hero: "Frey", q: "fr", type: "Priest", sort: "gap", reverse: true }
	const path = usagePath(view)
	expect(path).toBe("/balance/usage?content=eclipse&hero=Frey&q=fr&type=Priest&sort=gap&order=reverse")
	expect(readUsageView(usage, Object.fromEntries(new URL(path, "http://a").searchParams))).toEqual(view)
})

test("heroes are found by name and class", () => {
	const classes = { Kasel: "Warrior", Frey: "Priest", Roi: "Assassin" }
	const names = (q: string, type: string | null) =>
		filterHeroes(usage.heroes, { q, type }, classes).map((one) => one.hero)
	expect(names("", null)).toEqual(["Kasel", "Frey", "Roi"])
	expect(names("KAS", null)).toEqual(["Kasel"])
	expect(names("", "Priest")).toEqual(["Frey"])
	expect(names("kas", "Priest")).toEqual([])
})

test("sorting shows what the best players bring more often, and can be reversed", () => {
	const names = (sort: string | null, reverse = false) =>
		sortRows(content("eclipse", 50).heroes, { sort, reverse }).map((row) => row.hero)
	expect(names(null)).toEqual(["Kasel", "Frey"])
	expect(names("gap")).toEqual(["Frey", "Kasel"])
	expect(names("gap", true)).toEqual(["Kasel", "Frey"])
	expect(names("name")).toEqual(["Frey", "Kasel"])
	// Frey has no score, so stays last both ways.
	expect(names("score")).toEqual(["Kasel", "Frey"])
	expect(names("score", true)).toEqual(["Kasel", "Frey"])
})

test("heroes hardly anyone built are last among the most and least used", () => {
	const names = (reverse: boolean) => sortHeroes(usage.heroes, { sort: "used", reverse }, 10).map((one) => one.hero)
	expect(names(false)).toEqual(["Kasel", "Frey", "Roi"])
	expect(names(true)).toEqual(["Frey", "Kasel", "Roi"])
	expect(usedShare(hero("Kasel", 0, 0, 0))).toBe(0)
})

test("content that is won or lost has a rate, not a score", () => {
	const raid: UsageContent = { ...content("raid", 5), measure: "clears", topPlayers: 0 }
	expect(contentGroup(content("eclipse", 50))).toBe("PvE")
	expect(contentGroup(raid)).toBe("PvE")
	expect(contentGroup({ ...raid, measure: "wins" })).toBe("PvP")
	expect(scoreLabel(raid)).toBe("Clear rate")
	expect(sortOptions(raid).map(([key]) => key)).toEqual(["all", "score", "name"])
})

test("scores read as damage, waves or levels", () => {
	expect(formatScore("damage", 1_783_523_968_049)).toBe("1.78T")
	expect(formatScore("waves", 33.5)).toBe("Wave 34")
	expect(formatScore("level", 12)).toBe("Level 12")
})

describe("the game server's upload", () => {
	const KEY = "k".repeat(32)
	const site = { usageKey: KEY as string | null, botKey: "b".repeat(32), database: "" }
	beforeEach(() => {
		Object.assign(site, { usageKey: KEY, database: path.join(folder, "balance.sqlite3") })
		// The meter's tests replace this module too, and Bun keeps that for later files.
		mock.module("@/lib/balance/config", () => ({ balanceConfig: () => site }))
	})
	const send = (body: BodyInit, key = KEY) =>
		POST(
			new Request("https://krinfo.net/api/balance/usage", {
				method: "POST",
				body,
				headers: { Authorization: `Bearer ${key}` },
			}),
		)
	const pack = (value: unknown) => new Uint8Array(gzipSync(JSON.stringify(value)))

	test("replaces the last export", async () => {
		expect((await send(pack(usage))).status).toBe(204)
		expect(readUsage()?.activePlayers).toBe(50)
		expect((await send(pack({ ...usage, activePlayers: 61 }))).status).toBe(204)
		expect(JSON.parse(fs.readFileSync(path.join(folder, "usage.json"), "utf-8")).activePlayers).toBe(61)
		expect(fs.readdirSync(folder)).toEqual(["usage.json"])
	})

	test("needs its own key, and is off without one", async () => {
		expect((await send(pack(usage), "x".repeat(32))).status).toBe(401)
		expect((await send(pack(usage), "b".repeat(32))).status).toBe(401)
		site.usageKey = null
		expect((await send(pack(usage))).status).toBe(404)
		expect(readUsage()).toBeNull()
	})

	test("keeps the last export when the new one isn't usable", async () => {
		await send(pack(usage))
		const [first] = usage.heroes
		const bad: [BodyInit, string][] = [
			["", "empty"],
			["plain text", "gzip"],
			[new Uint8Array(gzipSync("{")), "JSON"],
			[pack(null), "object"],
			[pack({ ...usage, version: 3 }), "version 3"],
			[pack({ ...usage, heroes: [] }), "no heroes"],
			[pack({ ...usage, contents: undefined }), "contents"],
			[pack({ ...usage, heroes: [{ ...first, list: [{ p: 1 }] }] }), "unknown player"],
			[pack({ ...usage, contents: [{ ...usage.contents[0], measure: "luck" }] }), "measure"],
		]
		for (const [body, reason] of bad) {
			const answer = await send(body)
			expect(answer.status).toBe(400)
			expect(await answer.text()).toContain(reason)
		}
		expect(readUsage()?.activePlayers).toBe(50)
		expect(fs.readdirSync(folder)).toEqual(["usage.json"])
	})
})
