import { BalanceError } from "@/lib/balance/errors"

export const METER_LIMITS = {
	/** A long raid with ten heroes is about 10 MB as saved, about 1 MB packed. */
	packedBytes: 20 * 1024 * 1024,
	rawBytes: 30 * 1024 * 1024,
	/**
	 * Lists, objects and named values in a log. A 10 MB one has about 70,000. This is what keeps
	 * reading a log under `readerMb`: when parsing itself runs out, Node can stop the whole server.
	 */
	rawParts: 1_000_000,
	/** Logs read at the same time, and how many more may wait. The meter gives up after a minute. */
	readers: 2,
	waiting: 4,
	/** How long reading one log may take, and how much memory (in MB). */
	readMs: 15 * 1000,
	readerMb: 512,
	/** Packed logs one person can keep. */
	storedBytes: 1024 * 1024 * 1024,
	/** Fights on one page of the Meter tab. */
	pageSize: 50,
	searchChars: 100,
	searchWords: 8,
	/** How long a connect link works. */
	codeMs: 10 * 60 * 1000,
	keysPerPerson: 10,
}

/** What the Meter tab lists about an uploaded fight. Read from the log when it arrives. */
export interface MeterSummary {
	/** When the fight was played, as the meter wrote it (the player's local time). */
	date: string
	/** From the first wave or hit to the last hit or the end of the last wave. */
	durationMs: number
	/** The meter's names for the mode, e.g. chapter 7004 = World Boss 3. */
	chapter: number
	dungeon: number
	difficulty: number
	end: string
	/** How it went, or "" when the log doesn't say. */
	result: "win" | "loss" | "time" | "left" | ""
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

/**
 * A refusal with its own HTTP status. The meter drops a fight that gets 400, forgets its key on
 * 401, and tries again later on anything else.
 */
export class MeterError extends BalanceError {
	constructor(
		message: string,
		readonly status: 401 | 503 | 507,
	) {
		super(message)
	}
}

export const NOT_CONNECTED = "This meter isn't connected any more. Connect it again from the Meter tab."
