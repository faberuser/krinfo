import { createHash, randomBytes } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import Database from "libsql"
import { LIMITS, TARGET_KINDS, targetKey, type ProposalEntry, type TargetKind } from "@/lib/balance/parse"
import {
	ENVIRONMENTS,
	type BalanceUser,
	type Environment,
	type EventView,
	type RevisionRef,
	type RevisionStatus,
	type RevisionView,
	type Role,
	type RoundView,
	type TargetView,
	type Verdict,
} from "@/lib/balance/types"

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
	id TEXT PRIMARY KEY,
	username TEXT NOT NULL,
	name TEXT NOT NULL,
	role TEXT CHECK (role IN ('member', 'approver')),
	seen_at INTEGER NOT NULL,
	declined INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
	token_hash TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rounds (
	id INTEGER PRIMARY KEY,
	title TEXT NOT NULL,
	author_id TEXT NOT NULL REFERENCES users(id),
	created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS targets (
	key TEXT PRIMARY KEY,
	kind TEXT NOT NULL,
	name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS revisions (
	target TEXT NOT NULL REFERENCES targets(key),
	number INTEGER NOT NULL,
	round_id INTEGER NOT NULL REFERENCES rounds(id),
	author_id TEXT NOT NULL REFERENCES users(id),
	status TEXT NOT NULL DEFAULT 'review',
	body TEXT NOT NULL,
	note TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	overridden_by TEXT REFERENCES users(id),
	PRIMARY KEY (target, number)
);
CREATE INDEX IF NOT EXISTS revisions_round ON revisions (round_id);
CREATE TABLE IF NOT EXISTS votes (
	target TEXT NOT NULL,
	number INTEGER NOT NULL,
	user_id TEXT NOT NULL REFERENCES users(id),
	phase TEXT NOT NULL,
	verdict TEXT NOT NULL,
	PRIMARY KEY (target, number, user_id, phase),
	FOREIGN KEY (target, number) REFERENCES revisions(target, number)
);
CREATE TABLE IF NOT EXISTS deployments (
	id INTEGER PRIMARY KEY,
	target TEXT NOT NULL,
	number INTEGER NOT NULL,
	environment TEXT NOT NULL,
	FOREIGN KEY (target, number) REFERENCES revisions(target, number)
);
CREATE TABLE IF NOT EXISTS events (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	target TEXT NOT NULL REFERENCES targets(key),
	number INTEGER NOT NULL,
	user_id TEXT NOT NULL REFERENCES users(id),
	kind TEXT NOT NULL,
	detail TEXT NOT NULL DEFAULT '',
	created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_target ON events (target, id);
`

const SESSION_MS = 30 * 24 * 60 * 60 * 1000
const BACKUPS_KEPT = 14
const DEFAULT_REQUIRED_APPROVALS = 2

/** A refusal whose message is meant for the person who made the request. */
export class BalanceError extends Error {}

interface UserRow {
	id: string
	username: string
	name: string
	role: "member" | "approver" | null
	declined: number
}

interface RevisionRow {
	target: string
	number: number
	round_id: number
	author_id: string
	status: RevisionStatus
	body: string
	note: string
	created_at: number
	overridden_by: string | null
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

function checkText(value: unknown, label: string, max: number, required = true): string {
	const text = typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : ""
	if (required && !text) throw new BalanceError(`${label} can't be empty.`)
	if (text.length > max) throw new BalanceError(`${label} is too long (${text.length} of ${max} characters).`)
	return text
}

/**
 * Every balance rule lives here, checked against the acting user's current role, so the web
 * pages and any later API enforce the same permissions.
 */
export class BalanceStore {
	private readonly db: Database.Database
	private lastBackup = ""

	constructor(
		private readonly file: string,
		private readonly owners: ReadonlySet<string>,
	) {
		if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true })
		this.db = new Database(file)
		this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;")
		this.db.exec(SCHEMA)
		this.addColumn("users", "declined", "INTEGER NOT NULL DEFAULT 0")
		this.addColumn("revisions", "overridden_by", "TEXT REFERENCES users(id)")
	}

	close() {
		this.db.close()
	}

	/** Bring a database made by an earlier version up to date. */
	private addColumn(table: string, column: string, definition: string) {
		if (!this.all<{ name: string }>(`PRAGMA table_info(${table})`).some(({ name }) => name === column))
			this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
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

	/** Run a change as one transaction: if any part is refused, nothing is saved. */
	private write<T>(work: () => T): T {
		this.backup()
		return this.db.transaction(work).immediate() as T
	}

	/** Copy the database once a day, before that day's first change. */
	private backup() {
		const day = new Date().toISOString().slice(0, 10)
		if (this.file === ":memory:" || this.lastBackup === day) return
		this.lastBackup = day
		try {
			const folder = path.join(path.dirname(this.file), "backups")
			fs.mkdirSync(folder, { recursive: true })
			const copy = path.join(folder, `balance-${day}.sqlite3`)
			if (!fs.existsSync(copy)) this.run("VACUUM INTO ?", copy)
			const copies = fs
				.readdirSync(folder)
				.filter((name) => /^balance-.*\.sqlite3$/.test(name))
				.sort()
			for (const old of copies.slice(0, -BACKUPS_KEPT)) fs.rmSync(path.join(folder, old))
		} catch (error) {
			console.error("Balance backup failed:", error)
		}
	}

	// ---- people ----------------------------------------------------------------

	private toUser(row: UserRow): BalanceUser {
		const role: Role | null = this.owners.has(row.id) ? "owner" : row.role
		return { id: row.id, name: row.name, username: row.username, role, declined: !role && Boolean(row.declined) }
	}

	/** Load the acting user and refuse anyone without one of the given roles. */
	private actor(id: string, ...roles: Role[]): BalanceUser {
		const row = this.get<UserRow>("SELECT * FROM users WHERE id = ?", id)
		const user = row && this.toUser(row)
		if (!user?.role) throw new BalanceError("You don't have access to the balance board.")
		if (roles.length && !roles.includes(user.role)) throw new BalanceError("You don't have permission to do that.")
		return user
	}

	/** Record a Discord sign-in. New people get no role, which makes them an access request. */
	signIn(profile: { id: string; username: string; name: string }): string {
		const token = randomBytes(32).toString("base64url")
		const now = Date.now()
		this.write(() => {
			this.run(
				`INSERT INTO users (id, username, name, seen_at) VALUES (?, ?, ?, ?)
				ON CONFLICT (id) DO UPDATE SET username = excluded.username, name = excluded.name, seen_at = excluded.seen_at`,
				profile.id,
				profile.username,
				profile.name,
				now,
			)
			this.run("DELETE FROM sessions WHERE expires_at < ?", now)
			this.run("INSERT INTO sessions VALUES (?, ?, ?)", hashToken(token), profile.id, now + SESSION_MS)
		})
		return token
	}

	sessionUser(token: string): BalanceUser | null {
		const row = this.get<UserRow>(
			"SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
			hashToken(token),
			Date.now(),
		)
		return row ? this.toUser(row) : null
	}

	signOut(token: string) {
		this.run("DELETE FROM sessions WHERE token_hash = ?", hashToken(token))
	}

	people(actorId: string): { team: BalanceUser[]; requests: BalanceUser[]; declined: BalanceUser[] } {
		this.actor(actorId, "owner")
		const users = this.all<UserRow>("SELECT * FROM users ORDER BY seen_at DESC").map((row) => this.toUser(row))
		const order: Role[] = ["owner", "approver", "member"]
		return {
			team: users
				.filter((user) => user.role)
				.sort((a, b) => order.indexOf(a.role!) - order.indexOf(b.role!) || a.name.localeCompare(b.name)),
			requests: users.filter((user) => !user.role && !user.declined).slice(0, 50),
			declined: users.filter((user) => user.declined).slice(0, 50),
		}
	}

	/** No role means no access: it declines a request or removes someone from the team. */
	setRole(actorId: string, userId: string, role: "member" | "approver" | null) {
		if (role !== null && role !== "member" && role !== "approver") throw new BalanceError("Unknown role.")
		this.write(() => {
			this.actor(actorId, "owner")
			if (this.owners.has(userId)) throw new BalanceError("Owners are set in the server's configuration.")
			if (!this.run("UPDATE users SET role = ?, declined = ? WHERE id = ?", role, role ? 0 : 1, userId).changes)
				throw new BalanceError("That person hasn't signed in yet.")
			this.recountReviews(actorId)
		})
	}

	private setting(key: string): string | undefined {
		return this.get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value
	}

	private saveSetting(key: string, value: string) {
		this.run(
			"INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
			key,
			value,
		)
	}

	isOwner(userId: string): boolean {
		return this.owners.has(userId)
	}

	/** The Discord server whose members may sign in. Until it is set, only owners can. */
	signInServer(): string | null {
		return this.setting("sign_in_server") ?? null
	}

	setSignInServer(actorId: string, serverId: string) {
		const id = serverId.trim()
		if (!/^\d{17,20}$/.test(id)) throw new BalanceError("A Discord server ID is a number of 17 to 20 digits.")
		this.write(() => {
			this.actor(actorId, "owner")
			this.saveSetting("sign_in_server", id)
		})
	}

	requiredApprovals(): number {
		return Number(this.setting("required_approvals") ?? DEFAULT_REQUIRED_APPROVALS)
	}

	setRequiredApprovals(actorId: string, count: number) {
		if (!Number.isInteger(count) || count < 1 || count > 20)
			throw new BalanceError("Required approvals must be a whole number from 1 to 20.")
		this.write(() => {
			this.actor(actorId, "owner")
			this.saveSetting("required_approvals", String(count))
			this.recountReviews(actorId)
		})
	}

	// ---- reading ---------------------------------------------------------------

	targets(): TargetView[] {
		const users = new Map(this.all<UserRow>("SELECT * FROM users").map((row) => [row.id, this.toUser(row)]))
		const rounds = new Map(
			this.all<{ id: number; title: string }>("SELECT id, title FROM rounds").map((row) => [row.id, row.title]),
		)
		const revisions = new Map(
			this.all<RevisionRow>(
				"SELECT r.* FROM revisions r WHERE number = (SELECT MAX(number) FROM revisions WHERE target = r.target)",
			).map((row) => [row.target, row]),
		)
		const votes = Map.groupBy(
			this.all<{ target: string; number: number; user_id: string; verdict: Verdict }>(
				"SELECT * FROM votes ORDER BY rowid",
			),
			(vote) => `${vote.target}\n${vote.number}`,
		)
		// Later rows win, so each server keeps its newest deployment.
		const deployed = new Map(
			this.all<{ target: string; environment: string; number: number }>(
				"SELECT target, environment, number FROM deployments ORDER BY id",
			).map((row) => [`${row.target}\n${row.environment}`, row.number]),
		)
		return this.all<{ key: string; kind: TargetKind; name: string }>("SELECT * FROM targets ORDER BY name").map(
			(target) => {
				const revision = revisions.get(target.key)!
				const environments = Object.fromEntries(
					ENVIRONMENTS.map((environment) => [
						environment,
						deployed.get(`${target.key}\n${environment}`) ?? null,
					]),
				) as Record<Environment, number | null>
				return {
					key: target.key,
					kind: target.kind,
					name: target.name,
					number: revision.number,
					status: revision.status,
					stage:
						ENVIRONMENTS.findLast((environment) => environments[environment] === revision.number) ??
						revision.status,
					body: revision.body,
					note: revision.note,
					authorId: revision.author_id,
					authorName: users.get(revision.author_id)!.name,
					createdAt: revision.created_at,
					roundId: revision.round_id,
					roundTitle: rounds.get(revision.round_id)!,
					environments,
					overriddenBy: revision.overridden_by && users.get(revision.overridden_by)!.name,
					votes: (votes.get(`${target.key}\n${revision.number}`) ?? []).map((vote) => {
						const user = users.get(vote.user_id)!
						const testing = vote.verdict === "pass" || vote.verdict === "fail"
						return {
							userId: user.id,
							name: user.name,
							verdict: vote.verdict,
							counts: testing ? user.role !== null : user.role === "owner" || user.role === "approver",
						}
					}),
				}
			},
		)
	}

	target(key: string): TargetView | undefined {
		return this.targets().find((target) => target.key === key)
	}

	revisions(key: string): RevisionView[] {
		return this.all<RevisionRow & { author: string; title: string }>(
			`SELECT r.*, u.name AS author, o.title FROM revisions r JOIN users u ON u.id = r.author_id
			JOIN rounds o ON o.id = r.round_id WHERE r.target = ? ORDER BY r.number DESC`,
			key,
		).map((row) => ({
			number: row.number,
			status: row.status,
			body: row.body,
			note: row.note,
			authorName: row.author,
			createdAt: row.created_at,
			roundId: row.round_id,
			roundTitle: row.title,
		}))
	}

	events(key: string): EventView[] {
		return this.all<{
			id: number
			kind: string
			number: number
			name: string
			detail: string
			created_at: number
		}>(
			"SELECT e.*, u.name FROM events e JOIN users u ON u.id = e.user_id WHERE e.target = ? ORDER BY e.id DESC",
			key,
		).map((row) => ({
			id: row.id,
			kind: row.kind,
			revision: row.number,
			name: row.name,
			detail: row.detail,
			createdAt: row.created_at,
		}))
	}

	rounds(): RoundView[] {
		const items = Map.groupBy(
			this.all<{ round_id: number; target: string; number: number }>(
				`SELECT round_id, target, MAX(number) AS number FROM revisions
				GROUP BY round_id, target ORDER BY MIN(rowid)`,
			),
			(row) => row.round_id,
		)
		return this.all<{ id: number; title: string; name: string; created_at: number }>(
			"SELECT r.*, u.name FROM rounds r JOIN users u ON u.id = r.author_id ORDER BY r.id DESC",
		).map((row) => ({
			id: row.id,
			title: row.title,
			authorName: row.name,
			createdAt: row.created_at,
			items: (items.get(row.id) ?? []).map(({ target, number }) => ({ key: target, number })),
		}))
	}

	// ---- changing --------------------------------------------------------------

	private event(target: string, number: number, userId: string, kind: string, detail = "") {
		this.run(
			"INSERT INTO events (target, number, user_id, kind, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)",
			target,
			number,
			userId,
			kind,
			detail,
			Date.now(),
		)
	}

	/** The newest revision, provided it is still the one the person was looking at. */
	private current({ key, number }: RevisionRef): TargetView {
		const target = this.target(key)
		if (!target) throw new BalanceError("That proposal doesn't exist.")
		if (target.number !== number)
			throw new BalanceError(
				`${target.name} is now at r${target.number}, not r${number}. Reload and read the new text first.`,
			)
		return target
	}

	private insertRevision(ref: RevisionRef, roundId: number, authorId: string, body: string, note: string) {
		this.run(
			`INSERT INTO revisions (target, number, round_id, author_id, body, note, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)`,
			ref.key,
			ref.number,
			roundId,
			authorId,
			body,
			note,
			Date.now(),
		)
		this.event(ref.key, ref.number, authorId, "proposed")
	}

	/**
	 * Add one revision per entry. `expected` is each target's newest revision when the author
	 * reviewed the import (0 for a new one), so nobody's later work is replaced unseen.
	 */
	addRound(actorId: string, roundTitle: string, entries: (ProposalEntry & { expected: number })[]): number {
		const title = checkText(roundTitle, "The round's name", LIMITS.title)
		if (!Array.isArray(entries) || !entries.length) throw new BalanceError("Add at least one hero or boss.")
		if (entries.length > LIMITS.entries)
			throw new BalanceError(`A round can have at most ${LIMITS.entries} entries.`)
		return this.write(() => {
			const actor = this.actor(actorId)
			const roundId = Number(
				this.run(
					"INSERT INTO rounds (title, author_id, created_at) VALUES (?, ?, ?)",
					title,
					actor.id,
					Date.now(),
				).lastInsertRowid,
			)
			const seen = new Set<string>()
			for (const entry of entries) {
				if (!TARGET_KINDS.includes(entry.kind)) throw new BalanceError("Unknown entry type.")
				const name = checkText(entry.name, "A name", LIMITS.name)
				if (!/[\p{L}\p{N}]/u.test(name)) throw new BalanceError(`"${name}" isn't a usable name.`)
				const body = checkText(entry.body, `${name}'s text`, LIMITS.body)
				const note = checkText(entry.note, `${name}'s note`, LIMITS.note, false)
				const key = targetKey(entry.kind, name)
				if (seen.has(key)) throw new BalanceError(`${name} is in this round twice. Merge the two entries.`)
				seen.add(key)
				const latest = this.get<{ number: number | null }>(
					"SELECT MAX(number) AS number FROM revisions WHERE target = ?",
					key,
				)
				const number = latest?.number ?? 0
				if (number !== entry.expected)
					throw new BalanceError(
						`${name} changed while you were editing (now r${number}). Open it in another tab and check it first.`,
					)
				this.run("INSERT INTO targets VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING", key, entry.kind, name)
				this.insertRevision({ key, number: number + 1 }, roundId, actor.id, body, note)
			}
			return roundId
		})
	}

	revise(actorId: string, ref: RevisionRef, text: string, noteText: string) {
		const body = checkText(text, "The text", LIMITS.body)
		const note = checkText(noteText, "The note", LIMITS.note, false)
		this.write(() => {
			const actor = this.actor(actorId)
			const target = this.current(ref)
			if (target.body === body && target.note === note)
				throw new BalanceError("Nothing changed from the current revision.")
			this.insertRevision({ key: target.key, number: target.number + 1 }, target.roundId, actor.id, body, note)
		})
	}

	vote(actorId: string, refs: RevisionRef[], verdict: Verdict, reason = "") {
		const detail = checkText(reason, "The explanation", LIMITS.comment, false)
		const review = verdict === "approve" || verdict === "changes"
		if (!review && verdict !== "pass" && verdict !== "fail") throw new BalanceError("Unknown vote.")
		this.write(() => {
			const actor = review ? this.actor(actorId, "owner", "approver") : this.actor(actorId)
			for (const ref of refs) {
				const target = this.current(ref)
				if (review) {
					if (target.overriddenBy)
						throw new BalanceError(
							`${target.overriddenBy} already approved ${target.name} r${target.number} as owner. You can leave a comment.`,
						)
					if (target.stage !== "review" && target.stage !== "approved")
						throw new BalanceError(`${target.name} r${target.number} is no longer in review.`)
					if (target.authorId === actor.id)
						throw new BalanceError(
							`You wrote ${target.name} r${target.number}, so someone else has to review it.`,
						)
				} else if (target.environments.test !== target.number) {
					throw new BalanceError(`${target.name} r${target.number} isn't on the test server.`)
				}
				this.run(
					`INSERT INTO votes VALUES (?, ?, ?, ?, ?)
					ON CONFLICT (target, number, user_id, phase) DO UPDATE SET verdict = excluded.verdict`,
					target.key,
					target.number,
					actor.id,
					review ? "review" : "test",
					verdict,
				)
				this.event(target.key, target.number, actor.id, verdict, detail)
				if (review) this.recount(target.key, actor.id)
			}
		})
	}

	/** An owner approves right away, whatever the votes say and even on their own revision. */
	override(actorId: string, refs: RevisionRef[]) {
		this.write(() => {
			const actor = this.actor(actorId, "owner")
			for (const ref of refs) {
				const target = this.current(ref)
				if (target.stage !== "review")
					throw new BalanceError(`${target.name} r${target.number} is no longer in review.`)
				this.run(
					"UPDATE revisions SET status = 'approved', overridden_by = ? WHERE target = ? AND number = ?",
					actor.id,
					target.key,
					target.number,
				)
				this.event(target.key, target.number, actor.id, "override")
			}
		})
	}

	/** Approve a revision with enough approvals; a change request sends an approved one back. */
	private recount(key: string, actorId: string) {
		const target = this.target(key)!
		const counted = target.votes.filter((vote) => vote.counts)
		const blocked = counted.some((vote) => vote.verdict === "changes")
		const approvals = counted.filter((vote) => vote.verdict === "approve").length
		if (target.status === "review" && !blocked && approvals >= this.requiredApprovals()) {
			this.run("UPDATE revisions SET status = 'approved' WHERE target = ? AND number = ?", key, target.number)
			this.event(key, target.number, actorId, "approved")
		} else if (target.status === "approved" && blocked) {
			this.run("UPDATE revisions SET status = 'review' WHERE target = ? AND number = ?", key, target.number)
			this.event(key, target.number, actorId, "reopened")
		}
	}

	/** After a rule change. Revisions that were already approved stay approved. */
	private recountReviews(actorId: string) {
		for (const target of this.targets()) if (target.status === "review") this.recount(target.key, actorId)
	}

	comment(actorId: string, key: string, comment: string) {
		const text = checkText(comment, "The comment", LIMITS.comment)
		this.write(() => {
			const actor = this.actor(actorId)
			const target = this.target(key)
			if (!target) throw new BalanceError("That proposal doesn't exist.")
			this.event(key, target.number, actor.id, "comment", text)
		})
	}

	closeRevision(actorId: string, ref: RevisionRef) {
		this.write(() => {
			const actor = this.actor(actorId)
			const target = this.current(ref)
			if (actor.role !== "owner" && target.authorId !== actor.id)
				throw new BalanceError("Only the author or an owner can close a revision.")
			if (target.stage !== "review" && target.stage !== "approved")
				throw new BalanceError("Only a revision that isn't on a server yet can be closed.")
			this.run(
				"UPDATE revisions SET status = 'closed' WHERE target = ? AND number = ?",
				target.key,
				target.number,
			)
			this.event(target.key, target.number, actor.id, "closed")
		})
	}

	deploy(actorId: string, refs: RevisionRef[], environment: Environment) {
		if (!ENVIRONMENTS.includes(environment)) throw new BalanceError("Unknown server.")
		this.write(() => {
			const actor = this.actor(actorId, "owner")
			for (const ref of refs) {
				const target = this.current(ref)
				if (target.status !== "approved")
					throw new BalanceError(`${target.name} r${target.number} isn't approved.`)
				if (target.environments[environment] === target.number) continue
				this.run(
					"INSERT INTO deployments (target, number, environment) VALUES (?, ?, ?)",
					target.key,
					target.number,
					environment,
				)
				this.event(target.key, target.number, actor.id, "deployed", environment)
			}
		})
	}

	/** Undo the last deployment mark, which brings back the revision that was there before. */
	undeploy(actorId: string, ref: RevisionRef, environment: Environment) {
		this.write(() => {
			const actor = this.actor(actorId, "owner")
			const latest = this.get<{ id: number; number: number }>(
				"SELECT id, number FROM deployments WHERE target = ? AND environment = ? ORDER BY id DESC LIMIT 1",
				ref.key,
				environment,
			)
			if (!latest || latest.number !== ref.number)
				throw new BalanceError("That server's revision already changed. Reload the page.")
			this.run("DELETE FROM deployments WHERE id = ?", latest.id)
			this.event(ref.key, ref.number, actor.id, "undeployed", environment)
		})
	}
}
