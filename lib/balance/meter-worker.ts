import { Worker } from "node:worker_threads"
import { BalanceError } from "@/lib/balance/errors"
import { METER_LIMITS, MeterError, type MeterSummary } from "@/lib/balance/meter"

/**
 * Unpacks, checks and sums up one log, off the main thread: a small upload can unpack into a file
 * that takes seconds to parse. This is text and not a file of its own because the production image
 * only has what Next built. So: plain JavaScript, only Node's own modules, no backticks.
 */
const CODE = String.raw`
const { parentPort, workerData } = require("node:worker_threads")
const { gunzipSync } = require("node:zlib")

const { packed, rawBytes, rawParts } = workerData
const text = (value, max) => (typeof value === "string" ? value.replace(/\p{C}/gu, "").slice(0, max) : "")
const int = (value) => (Number.isFinite(value) ? Math.trunc(value) : 0)
const realName = (name) => (/^CREATURE_NAME_/.test(name) ? "" : name)
const isRows = (value) => Array.isArray(value) && value.every(Array.isArray)
const isObject = (value) => !!value && typeof value === "object" && !Array.isArray(value)

/** Lists, objects and named values cost far more memory than text. A real log has few for its size. */
function tooManyParts(raw) {
	let parts = 0
	for (let i = 0; i < raw.length; i++) {
		const c = raw[i]
		if (c === 0x5b || c === 0x7b || c === 0x3a) parts++
	}
	return parts > rawParts
}

/** Whether the viewer can open it. Older meters leave out the lists that came later. */
function isMeterLog(log) {
	return (
		isObject(log) &&
		log.v === 1 &&
		typeof log.date === "string" &&
		Array.isArray(log.units) &&
		log.units.every(isObject) &&
		["hits", "casts", "waves"].every((name) => isRows(log[name])) &&
		["buffs", "links", "mlabs", "srcs", "psets", "msets"].every((name) => !log[name] || isRows(log[name])) &&
		["bsets", "hitCols"].every((name) => !log[name] || Array.isArray(log[name])) &&
		(Array.isArray(log.states) || !log.hits.some((hit) => hit[8] >= 0))
	)
}

/** The first and last moment of a fight. "endMs" is only the end of the last wave that ended: 0, or too early, when the player left. */
function duration(log) {
	let first = Infinity
	let last = int(log.endMs)
	for (const wave of log.waves) first = Math.min(first, int(wave[0]))
	for (const hit of log.hits) {
		first = Math.min(first, int(hit[0]))
		last = Math.max(last, int(hit[0]))
	}
	return first < last ? last - first : 0
}

/** How it went, as the viewer has it. "winner" is the team that won the last wave, from meter 0.1.29 on. */
function result(log, boss) {
	const over = !log.waves.length || log.waves.length >= int(log.waves.at(-1)[1])
	if (Number.isFinite(log.winner)) {
		if (log.left) return "left"
		if (log.winner === 0) return over ? "win" : "left"
		return log.end === "timeout" ? "time" : "loss"
	}
	if (log.end === "timeout") return "time"
	if (log.end === "abandoned" || log.end === "quit") return "left"
	if (log.end !== "ended" || !over) return ""
	// Older logs: who was dead at the end.
	const hp = new Map()
	for (const hit of log.hits) hp.set(hit[2], hit[10])
	const mine = log.units.filter((unit) => unit.team === 0 && unit.hero && !unit.summoner)
	if (mine.length && mine.every((unit) => hp.get(unit.uid) <= 0)) return "loss"
	return boss && hp.get(boss.uid) <= 0 ? "win" : ""
}

/** The boss the fight was about, as the viewer picks it: the one that took the most damage. Without a boss, the enemy that did. */
function mainEnemy(log) {
	const taken = new Map()
	for (const hit of log.hits) taken.set(hit[2], (taken.get(hit[2]) ?? 0) + int(hit[6]))
	const damage = (unit) => taken.get(unit.uid) ?? 0
	return log.units
		.filter((unit) => unit.team === 1 && !unit.summoner)
		.sort((a, b) => (b.boss ? 1 : 0) - (a.boss ? 1 : 0) || damage(b) - damage(a) || int(b.maxHp) - int(a.maxHp))[0]
}

function read() {
	let raw
	try {
		raw = gunzipSync(packed, { maxOutputLength: rawBytes })
	} catch {
		return { refused: "This isn't a packed KR Meter log, or it is too big." }
	}
	if (tooManyParts(raw)) return { refused: "This isn't a KR Meter log, or it is too big." }
	let log
	try {
		log = JSON.parse(raw.toString("utf8"))
	} catch {
		return { refused: "This isn't a KR Meter log." }
	}
	if (!isMeterLog(log))
		return { refused: "This isn't a KR Meter log, or it comes from a meter this site doesn't know." }
	const boss = mainEnemy(log)
	const heroes = log.units
		.filter((unit) => unit.team === 0 && int(unit.hero) > 0 && !unit.summoner)
		.map((unit) => realName(text(unit.name, 40)))
		.filter(Boolean)
		.slice(0, 10)
	return {
		rawSize: raw.length,
		summary: {
			date: text(log.date, 30),
			durationMs: duration(log),
			chapter: int(log.chapter),
			dungeon: int(log.dungeon),
			difficulty: int(log.difficulty),
			end: text(log.end, 20),
			result: result(log, boss),
			boss: boss ? realName(text(boss.name, 60)) : "",
			heroes,
			app: text(log.app, 40),
		},
	}
}

parentPort.postMessage(read())
`

interface ReadLog {
	summary: MeterSummary
	rawSize: number
}

let running = 0
const waiting: (() => void)[] = []

/** Unpack an upload, check that it is a KR Meter log, and take what the list shows. */
export async function readMeterLog(packed: Uint8Array): Promise<ReadLog> {
	if (running < METER_LIMITS.readers) running++
	else if (waiting.length < METER_LIMITS.waiting) await new Promise<void>((resolve) => waiting.push(resolve))
	else throw new MeterError("The site is busy with other fights. Try again in a minute.", 503)
	try {
		return await readInWorker(packed)
	} finally {
		// Hand the place to the next in line, or give it back.
		const next = waiting.shift()
		if (next) next()
		else running--
	}
}

async function readInWorker(packed: Uint8Array): Promise<ReadLog> {
	const worker = new Worker(CODE, {
		eval: true,
		// A copy: a small Buffer shares its memory with other ones, and all of that would be sent.
		workerData: {
			packed: new Uint8Array(packed),
			rawBytes: METER_LIMITS.rawBytes,
			rawParts: METER_LIMITS.rawParts,
		},
		// Bun ignores this. There, rawBytes and rawParts are what bound the memory.
		resourceLimits: { maxOldGenerationSizeMb: METER_LIMITS.readerMb },
	})
	let timer: NodeJS.Timeout | undefined
	try {
		return await new Promise<ReadLog>((resolve, reject) => {
			timer = setTimeout(() => reject(new BalanceError("This log took too long to read.")), METER_LIMITS.readMs)
			worker.on("message", (answer: ReadLog | { refused: string }) => {
				if ("refused" in answer) reject(new BalanceError(answer.refused))
				else resolve(answer)
			})
			// These stay on until the worker is gone, so a late error is never unhandled.
			worker.on("error", (error: NodeJS.ErrnoException) => {
				if (error.code === "ERR_WORKER_OUT_OF_MEMORY") return reject(new BalanceError("This log is too big."))
				console.error("Reading a meter log failed:", error)
				reject(new MeterError("The fight couldn't be read. Try again in a minute.", 503))
			})
			worker.on("exit", () => reject(new MeterError("The fight couldn't be read. Try again in a minute.", 503)))
		})
	} finally {
		clearTimeout(timer)
		// Its place is only free once it has really stopped.
		await worker.terminate()
	}
}
