import { gunzipSync } from "node:zlib"
import { BalanceError } from "@/lib/balance/errors"

export const METER_LIMITS = {
	/** A long raid with ten heroes is about 10 MB as saved, about 1 MB packed. */
	packedBytes: 20 * 1024 * 1024,
	rawBytes: 150 * 1024 * 1024,
	/** Fights shown on the Meter tab, newest first. */
	listed: 500,
	/** How long a connect link works. */
	codeMs: 10 * 60 * 1000,
	keysPerPerson: 10,
}

/** What the Meter tab lists about an uploaded fight. Read from the log when it arrives. */
export interface MeterSummary {
	/** When the fight was played, as the meter wrote it (the player's local time). */
	date: string
	durationMs: number
	/** The meter's names for the mode, e.g. chapter 7004 = World Boss 3. */
	chapter: number
	dungeon: number
	difficulty: number
	end: string
	boss: string
	heroes: string[]
	app: string
}

export interface MeterLog {
	id: string
	name: string
	uploaderId: string
	uploaderName: string
	uploadedAt: number
	size: number
	summary: MeterSummary
}

export interface MeterKey {
	id: number
	createdAt: number
	lastUsedAt: number | null
}

const text = (value: unknown, max = 80) => (typeof value === "string" ? value.replace(/\p{C}/gu, "").slice(0, max) : "")
const int = (value: unknown) => (Number.isFinite(value) ? Math.trunc(value as number) : 0)
const realName = (name: string) => (/^CREATURE_NAME_/.test(name) ? "" : name)

/** Unpack an upload, check that it is a KR Meter log, and take what the list shows. */
export function readMeterLog(packed: Buffer): { summary: MeterSummary; rawSize: number } {
	let raw: Buffer
	try {
		raw = gunzipSync(packed, { maxOutputLength: METER_LIMITS.rawBytes })
	} catch {
		throw new BalanceError("This isn't a packed KR Meter log, or it is too big.")
	}
	let log: Record<string, unknown>
	try {
		log = JSON.parse(raw.toString("utf8"))
	} catch {
		throw new BalanceError("This isn't a KR Meter log.")
	}
	if (!log || log.v !== 1 || !Array.isArray(log.hits) || !Array.isArray(log.units) || typeof log.date !== "string")
		throw new BalanceError("This isn't a KR Meter log, or it comes from a meter this site doesn't know.")
	const units = (log.units as Record<string, unknown>[]).filter((unit) => unit && typeof unit === "object")
	const boss =
		units.find((unit) => unit.boss && unit.team === 1) ??
		units.filter((unit) => unit.team === 1).sort((a, b) => int(b.maxHp) - int(a.maxHp))[0]
	const heroes = units
		.filter((unit) => unit.team === 0 && int(unit.hero) > 0 && !unit.summoner)
		.map((unit) => realName(text(unit.name, 40)))
		.filter(Boolean)
		.slice(0, 10)
	return {
		rawSize: raw.length,
		summary: {
			date: text(log.date, 30),
			durationMs: int(log.endMs),
			chapter: int(log.chapter),
			dungeon: int(log.dungeon),
			difficulty: int(log.difficulty),
			end: text(log.end, 20),
			boss: boss ? realName(text(boss.name, 60)) : "",
			heroes,
			app: text(log.app, 40),
		},
	}
}
