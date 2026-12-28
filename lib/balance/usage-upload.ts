import fs from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import { gunzip } from "node:zlib"
import { BalanceError } from "@/lib/balance/errors"
import { usageFile, type Usage } from "@/lib/balance/usage"

export const USAGE_LIMITS = { packedBytes: 20 * 1024 * 1024, bytes: 100 * 1024 * 1024 }

const unpack = promisify(gunzip)

/** Check an export packed with gzip and put it in place of the last one, which stays if anything is wrong. */
export async function saveUsage(packed: Uint8Array, file = usageFile()): Promise<Usage> {
	let text: Buffer
	try {
		text = await unpack(packed, { maxOutputLength: USAGE_LIMITS.bytes })
	} catch {
		throw new BalanceError("The upload isn't packed with gzip, or it is too big.")
	}
	let usage: unknown
	try {
		usage = JSON.parse(text.toString("utf-8"))
	} catch {
		throw new BalanceError("The upload isn't JSON.")
	}
	checkUsage(usage)
	fs.mkdirSync(path.dirname(file), { recursive: true })
	// Renaming is atomic, so the page never reads half a file.
	const temporary = `${file}.${crypto.randomUUID()}.tmp`
	try {
		fs.writeFileSync(temporary, text, { mode: 0o600 })
		fs.renameSync(temporary, file)
	} catch (error) {
		fs.rmSync(temporary, { force: true })
		throw error
	}
	return usage
}

type Fields = Record<string, unknown>

const isObject = (value: unknown): value is Fields =>
	typeof value === "object" && value !== null && !Array.isArray(value)
const isNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value)

/** Refuse what the Usage page couldn't show. */
function checkUsage(usage: unknown): asserts usage is Usage {
	const need = (fine: boolean, what: string) => {
		if (!fine) throw new BalanceError(`The export is not usable: ${what}.`)
	}
	const numbers = (row: Fields, keys: string[], where: string) => {
		for (const key of keys) need(isNumber(row[key]), `${where} has no ${key}`)
	}
	const objects = (value: unknown, where: string): Fields[] => {
		need(Array.isArray(value) && value.every(isObject), `${where} is not a list`)
		return value as Fields[]
	}
	need(isObject(usage), "it is not an object")
	const all = usage as Fields
	need(all.version === 2, `it has version ${String(all.version).slice(0, 20)}, this site reads version 2`)
	numbers(all, ["generatedAt", "windowDays", "minPlayers", "minLevel", "minTranscend", "activePlayers"], "it")
	const names = all.players
	need(Array.isArray(names) && names.every((name) => typeof name === "string"), "players is not a list of names")
	const list = (value: unknown, where: string) => {
		for (const { p } of objects(value, `${where}'s list`))
			need(
				Number.isInteger(p) && (names as string[])[p as number] !== undefined,
				`${where} has an unknown player`,
			)
	}
	const heroes = objects(all.heroes, "heroes")
	need(heroes.length > 0, "it has no heroes")
	for (const row of heroes) {
		need(typeof row.hero === "string", "a hero has no name")
		numbers(row, ["owned", "built", "used", "sw2"], String(row.hero))
		list(row.list, String(row.hero))
	}
	for (const content of objects(all.contents, "contents")) {
		need(typeof content.key === "string" && typeof content.title === "string", "a content has no name")
		const where = String(content.key)
		need(
			["damage", "waves", "level", "clears", "wins"].includes(content.measure as string),
			`${where} has no measure`,
		)
		numbers(content, ["players"], where)
		for (const row of objects(content.heroes, `${where}'s heroes`)) {
			need(typeof row.hero === "string", `a hero in ${where} has no name`)
			numbers(row, ["players", "share"], `${row.hero} in ${where}`)
			list(row.list, `${row.hero} in ${where}`)
		}
		for (const team of objects(content.teams, `${where}'s teams`)) {
			need(
				Array.isArray(team.heroes) && team.heroes.every((hero) => typeof hero === "string"),
				`${where} has a bad team`,
			)
			numbers(team, ["players"], `a team in ${where}`)
		}
	}
}
