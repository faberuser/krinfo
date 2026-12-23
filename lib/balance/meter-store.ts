import { createHash, randomBytes } from "node:crypto"
import fs from "node:fs"
import { mkdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import type Database from "libsql"
import type { Board } from "@/lib/balance/data-store"
import { BalanceError, isBalanceError } from "@/lib/balance/errors"
import {
	METER_LIMITS,
	MeterError,
	NOT_CONNECTED,
	type MeterKey,
	type MeterLog,
	type MeterSummary,
} from "@/lib/balance/meter"
import type { MeterChoices, MeterFilters, MeterMode } from "@/lib/balance/meter-filters"
import { readMeterLog } from "@/lib/balance/meter-worker"
import type { BalanceUser } from "@/lib/balance/types"

const SCHEMA = `
-- Keys the KR Meter app uploads with. Each can only upload logs, for the person who made it.
CREATE TABLE IF NOT EXISTS meter_keys (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	token_hash TEXT NOT NULL UNIQUE,
	created_at INTEGER NOT NULL,
	last_used_at INTEGER
);
-- One-time connect links: the meter trades one for a key.
CREATE TABLE IF NOT EXISTS meter_codes (
	code_hash TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
);
-- The logs are in the meter-logs folder next to the database, packed (gzip).
CREATE TABLE IF NOT EXISTS meter_logs (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id),
	key_id INTEGER REFERENCES meter_keys(id) ON DELETE SET NULL,
	name TEXT NOT NULL,
	sha256 TEXT NOT NULL,
	size INTEGER NOT NULL,
	packed_size INTEGER NOT NULL,
	summary TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	UNIQUE (user_id, sha256)
);
CREATE INDEX IF NOT EXISTS meter_logs_created ON meter_logs (created_at);
CREATE INDEX IF NOT EXISTS meter_logs_name ON meter_logs (user_id, name);
`

// What a search looks in, one thing per line. Words have no spaces, so none can match across two.
const SEARCHED = `
SELECT l.rowid AS n, concat_ws(char(10),
	json_extract(l.summary, '$.boss'),
	json_extract(l.summary, '$.date'),
	u.name,
	json_extract(l.summary, '$.chapter') || '-' || json_extract(l.summary, '$.dungeon'),
	(SELECT group_concat(value, char(10)) FROM json_each(l.summary, '$.heroes'))
) AS text
FROM meter_logs l JOIN users u ON u.id = l.user_id`

/** Same as meterMode, which the list uses to name them. */
const CHAPTER = "json_extract(l.summary, '$.chapter')"
const MODE_CHAPTERS: Record<MeterMode, string> = {
	worldboss: `${CHAPTER} BETWEEN 7001 AND 7009`,
	conquest: `${CHAPTER} = 9900`,
	raid: `${CHAPTER} = 10`,
	dungeon: `${CHAPTER} NOT BETWEEN 7001 AND 7009 AND ${CHAPTER} NOT IN (10, 9900)`,
}

/** Fights that are equal here go by upload, the newest first. */
const ORDER: Record<MeterFilters["sort"], string> = {
	newest: "l.created_at DESC",
	oldest: "l.created_at, l.rowid",
	played: "json_extract(l.summary, '$.date') DESC",
	longest: "json_extract(l.summary, '$.durationMs') DESC",
	shortest: "json_extract(l.summary, '$.durationMs')",
	// Unknown enemies last.
	boss: "json_extract(l.summary, '$.boss') = '', json_extract(l.summary, '$.boss') COLLATE NOCASE",
}

const hash = (text: string) => createHash("sha256").update(text).digest("hex")

interface LogRow {
	id: string
	name: string
	user_id: string
	uploader: string
	created_at: number
	size: number
	summary: string
}

/** Fights uploaded by the KR Meter app. Everyone on the team can open them; editors can connect a meter. */
export class MeterStore {
	constructor(
		private readonly db: Database.Database,
		/** Where the logs are kept. */
		readonly folder: string,
		private readonly board: Board,
	) {
		db.exec(SCHEMA)
	}

	private all<T>(sql: string, ...params: unknown[]): T[] {
		return this.db.prepare(sql).all(...params) as T[]
	}

	private get<T>(sql: string, ...params: unknown[]): T | undefined {
		return this.db.prepare(sql).get(...params) as T | undefined
	}

	private run(sql: string, ...params: unknown[]) {
		return this.db.prepare(sql).run(...params)
	}

	// ---- connecting a meter ----------------------------------------------------

	/** A one-time code for a connect link. Editors only: a key can upload. */
	connectCode(actorId: string, now = Date.now()): string {
		const code = randomBytes(18).toString("base64url")
		this.board.write(() => {
			this.board.actor(actorId)
			this.run("DELETE FROM meter_codes WHERE expires_at < ?", now)
			this.run("INSERT INTO meter_codes VALUES (?, ?, ?)", hash(code), actorId, now + METER_LIMITS.codeMs)
		})
		return code
	}

	/** The meter trades a code for its key, once. The key is only ever shown to the meter. */
	redeem(code: string, now = Date.now()): { key: string; user: BalanceUser } {
		const key = `krm_${randomBytes(32).toString("base64url")}`
		const user = this.board.write(() => {
			const row = this.get<{ user_id: string; expires_at: number }>(
				"SELECT user_id, expires_at FROM meter_codes WHERE code_hash = ?",
				hash(code),
			)
			if (row) this.run("DELETE FROM meter_codes WHERE code_hash = ?", hash(code))
			if (!row || row.expires_at < now)
				throw new BalanceError(
					"This connect link was already used or has expired. Make a new one on the Meter tab.",
				)
			const user = this.board.actor(row.user_id)
			const keys = this.all<{ id: number }>(
				"SELECT id FROM meter_keys WHERE user_id = ? ORDER BY id DESC",
				row.user_id,
			)
			// Each connect adds a key; the oldest go once there are too many.
			for (const { id } of keys.slice(METER_LIMITS.keysPerPerson - 1))
				this.run("DELETE FROM meter_keys WHERE id = ?", id)
			this.run(
				"INSERT INTO meter_keys (user_id, token_hash, created_at) VALUES (?, ?, ?)",
				row.user_id,
				hash(key),
				now,
			)
			return user
		})
		return { key, user }
	}

	/** Who a key uploads for: still on the team and still allowed to edit. */
	keyUser(key: string, now = Date.now()): { user: BalanceUser; keyId: number } | null {
		if (!/^krm_[\w-]{43}$/.test(key)) return null
		const row = this.get<{ id: number; user_id: string }>(
			"SELECT id, user_id FROM meter_keys WHERE token_hash = ?",
			hash(key),
		)
		if (!row) return null
		let user: BalanceUser
		try {
			user = this.board.actor(row.user_id)
		} catch {
			return null
		}
		this.run("UPDATE meter_keys SET last_used_at = ? WHERE id = ?", now, row.id)
		return { user, keyId: row.id }
	}

	keys(userId: string): MeterKey[] {
		return this.all<{ id: number; created_at: number; last_used_at: number | null }>(
			"SELECT id, created_at, last_used_at FROM meter_keys WHERE user_id = ? ORDER BY id DESC",
			userId,
		).map((row) => ({ id: row.id, createdAt: row.created_at, lastUsedAt: row.last_used_at }))
	}

	/** The meter disconnects itself: it sends its own key, which stops working. */
	revokeByKey(key: string): boolean {
		if (!/^krm_[\w-]{43}$/.test(key)) return false
		return this.board.write(() => this.run("DELETE FROM meter_keys WHERE token_hash = ?", hash(key)).changes > 0)
	}

	/** Disconnect a meter: its key stops working at once. Only for its owner. */
	revokeKey(actorId: string, keyId: number) {
		this.board.write(() => {
			const { changes } = this.run("DELETE FROM meter_keys WHERE id = ? AND user_id = ?", keyId, actorId)
			if (!changes) throw new BalanceError("This meter was already disconnected.")
		})
	}

	// ---- logs --------------------------------------------------------------------

	logPath(id: string): string {
		return path.join(this.folder, id)
	}

	/** Packed bytes and fights someone keeps here. */
	usage(userId: string): { bytes: number; count: number } {
		const { bytes, count } = this.get<{ bytes: number; count: number }>(
			"SELECT coalesce(sum(packed_size), 0) AS bytes, count(*) AS count FROM meter_logs WHERE user_id = ?",
			userId,
		)!
		return { bytes, count }
	}

	/**
	 * Whether this log may be added: the meter is still connected (if it came from one), its person can still edit and has
	 * room, not counting the `replaced` bytes it takes the place of. Answers the copy already kept,
	 * if there is one.
	 */
	private checkUpload(
		userId: string,
		keyId: number | null,
		sha: string,
		size: number,
		replaced: number,
	): string | null {
		if (keyId === null) this.board.actor(userId)
		else this.checkKey(userId, keyId)
		const old = this.get<{ id: string }>("SELECT id FROM meter_logs WHERE user_id = ? AND sha256 = ?", userId, sha)
		if (old) return old.id
		if (this.usage(userId).bytes - replaced + size > METER_LIMITS.storedBytes)
			throw new MeterError(
				`Your uploaded fights take up all of your ${METER_LIMITS.storedBytes / 1024 ** 3} GB. Delete old fights on the Meter tab to make room.`,
				507,
			)
		return null
	}

	/** Refuse a meter that was disconnected, or whose person can't edit any more. */
	private checkKey(userId: string, keyId: number) {
		if (!this.get("SELECT id FROM meter_keys WHERE id = ? AND user_id = ?", keyId, userId))
			throw new MeterError(NOT_CONNECTED, 401)
		try {
			this.board.actor(userId)
		} catch (error) {
			throw isBalanceError(error) ? new MeterError(NOT_CONNECTED, 401) : error
		}
	}

	/** An earlier save of a fight: the meter gives every fight its own file name, with its start time. */
	private earlierSave(userId: string, name: string, date?: string): { id: string; packed_size: number } | undefined {
		return this.get(
			`SELECT id, packed_size FROM meter_logs
			WHERE user_id = ? AND name = ? AND coalesce(json_extract(summary, '$.date') = ?, 1)`,
			userId,
			name,
			date ?? null,
		)
	}

	/**
	 * Keep an uploaded log, packed as it came. The same file uploaded again by the same person is
	 * not kept twice: the answer is the copy already there. A fight that was saved again after its
	 * next wave takes the place, and the id, of what was kept of it. `keyId` is null for an upload
	 * from the Meter tab itself, which needs no meter.
	 */
	async addLog(
		userId: string,
		keyId: number | null,
		name: string,
		packed: Buffer,
		now = Date.now(),
	): Promise<{ id: string; duplicate: boolean }> {
		if (packed.length > METER_LIMITS.packedBytes) throw new BalanceError("This log is too big.")
		const sha = createHash("sha256").update(packed).digest("hex")
		// Refuse what can be refused before the work of reading it.
		const file = cleanName(name)
		const before = this.earlierSave(userId, file)?.packed_size ?? 0
		const kept = this.checkUpload(userId, keyId, sha, packed.length, before)
		if (kept) return { id: kept, duplicate: true }
		const { summary, rawSize } = await readMeterLog(packed)
		let id = randomBytes(16).toString("hex")
		const arrived = this.logPath(id)
		let old: string | null = null
		let saved = false
		try {
			await mkdir(this.folder, { recursive: true })
			await writeFile(arrived, packed)
			this.board.write(() => {
				// Again: the meter can be disconnected, or the same log arrive twice, in the meantime.
				const earlier = this.earlierSave(userId, file, summary.date)
				old = this.checkUpload(userId, keyId, sha, packed.length, earlier?.packed_size ?? 0)
				if (old) return
				if (earlier) {
					this.run(
						`UPDATE meter_logs SET key_id = ?, sha256 = ?, size = ?, packed_size = ?, summary = ?, created_at = ?
						WHERE id = ?`,
						keyId,
						sha,
						rawSize,
						packed.length,
						JSON.stringify(summary),
						now,
						earlier.id,
					)
					// Last, so that the row stays as it was if this fails.
					fs.renameSync(arrived, this.logPath(earlier.id))
					id = earlier.id
					return
				}
				this.run(
					"INSERT INTO meter_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
					id,
					userId,
					keyId,
					file,
					sha,
					rawSize,
					packed.length,
					JSON.stringify(summary),
					now,
				)
			})
			saved = !old
		} finally {
			if (!saved) await rm(arrived, { force: true })
		}
		return old ? { id: old, duplicate: true } : { id, duplicate: false }
	}

	/**
	 * One page of the fights that match every filter. Every word of `query` must be somewhere in the
	 * boss, the date, the uploader, the heroes or the mode's numbers, as in "7004-1".
	 */
	page({
		query = "",
		mode,
		boss,
		hero,
		result,
		uploader,
		sort = "newest",
		page = 1,
	}: Partial<MeterFilters> & { page?: number }): {
		logs: MeterLog[]
		total: number
		page: number
		pages: number
	} {
		const words = query.slice(0, METER_LIMITS.searchChars).split(/\s+/).filter(Boolean)
		const found: string[] = []
		const params: string[] = []
		for (const word of words.slice(0, METER_LIMITS.searchWords)) {
			// SQLite only ignores the case of A to Z, so other letters are tried in both.
			const forms = [...new Set([word, word.toLowerCase(), word.toUpperCase()])]
			found.push(`(${forms.map(() => "text LIKE ? ESCAPE '\\'").join(" OR ")})`)
			params.push(...forms.map((form) => `%${form.replace(/[\\%_]/g, "\\$&")}%`))
		}
		const wanted: string[] = []
		if (found.length)
			wanted.push(
				`l.rowid IN (WITH searched AS MATERIALIZED (${SEARCHED}) SELECT n FROM searched WHERE ${found.join(" AND ")})`,
			)
		if (mode) wanted.push(`(${MODE_CHAPTERS[mode]})`)
		const only = (condition: string, value: string | null | undefined) => {
			if (!value) return
			wanted.push(condition)
			params.push(value)
		}
		only("json_extract(l.summary, '$.boss') = ?", boss)
		only("EXISTS (SELECT 1 FROM json_each(l.summary, '$.heroes') WHERE value = ?)", hero)
		only("json_extract(l.summary, '$.result') = ?", result)
		only("l.user_id = ?", uploader)
		const where = wanted.length ? `WHERE ${wanted.join(" AND ")}` : ""
		const { total } = this.get<{ total: number }>(`SELECT count(*) AS total FROM meter_logs l ${where}`, ...params)!
		const pages = Math.max(1, Math.ceil(total / METER_LIMITS.pageSize))
		const shown = Math.min(Math.max(Math.trunc(page) || 1, 1), pages)
		const logs = this.all<LogRow>(
			`SELECT l.id, l.name, l.user_id, u.name AS uploader, l.created_at, l.size, l.summary
			FROM meter_logs l JOIN users u ON u.id = l.user_id
			${where}
			ORDER BY ${ORDER[sort]}, l.created_at DESC, l.rowid DESC LIMIT ? OFFSET ?`,
			...params,
			METER_LIMITS.pageSize,
			(shown - 1) * METER_LIMITS.pageSize,
		).map(toLog)
		return { logs, total, page: shown, pages }
	}

	/** The bosses, heroes and uploaders of all fights, by name. */
	choices(): MeterChoices {
		const names = (sql: string) => this.all<{ name: string }>(sql).map(({ name }) => name)
		return {
			bosses: names(
				`SELECT DISTINCT json_extract(summary, '$.boss') AS name FROM meter_logs
				WHERE json_extract(summary, '$.boss') <> '' ORDER BY name COLLATE NOCASE`,
			),
			heroes: names(
				`SELECT DISTINCT h.value AS name FROM meter_logs l, json_each(l.summary, '$.heroes') h
				WHERE h.value <> '' ORDER BY h.value COLLATE NOCASE`,
			),
			uploaders: this.all<{ id: string; name: string }>(
				`SELECT id, name FROM users WHERE id IN (SELECT user_id FROM meter_logs)
				ORDER BY name COLLATE NOCASE, id`,
			),
		}
	}

	log(id: string): MeterLog | null {
		const row = this.get<LogRow>(
			`SELECT l.id, l.name, l.user_id, u.name AS uploader, l.created_at, l.size, l.summary
			FROM meter_logs l JOIN users u ON u.id = l.user_id WHERE l.id = ?`,
			id,
		)
		return row ? toLog(row) : null
	}

	/** The uploader can delete their fights; owners can delete any. Deleted for good. */
	deleteLogs(actorId: string, ids: string[]) {
		const gone = this.board.write(() => {
			const actor = this.board.actor(actorId)
			const out: string[] = []
			for (const id of ids) {
				const row = this.get<{ user_id: string }>("SELECT user_id FROM meter_logs WHERE id = ?", id)
				if (!row) continue
				if (row.user_id !== actorId && actor.role !== "owner")
					throw new BalanceError("You can only delete fights you uploaded.")
				this.run("DELETE FROM meter_logs WHERE id = ?", id)
				out.push(id)
			}
			return out
		})
		for (const id of gone)
			try {
				fs.rmSync(this.logPath(id), { force: true })
			} catch (error) {
				// The fight is gone from the list all the same; the other files still have to go.
				console.error("Deleting a meter log failed:", error)
			}
	}
}

function toLog(row: LogRow): MeterLog {
	return {
		id: row.id,
		name: row.name,
		uploaderId: row.user_id,
		uploaderName: row.uploader,
		uploadedAt: row.created_at,
		size: row.size,
		summary: JSON.parse(row.summary) as MeterSummary,
	}
}

/** A plain file name: no folders, no invisible characters. */
function cleanName(name: string): string {
	const last = name.split(/[\\/]/).at(-1) ?? ""
	const clean = last.replace(/\p{C}/gu, "").trim().slice(0, 120)
	return clean || "fight.json"
}
