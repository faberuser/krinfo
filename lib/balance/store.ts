import { createHash, randomBytes } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import Database from "libsql"
import { DataStore } from "@/lib/balance/data-store"
import { deployedChanges, type DeployedPull } from "@/lib/balance/deployed"
import { BalanceError, checkText } from "@/lib/balance/errors"
import { LIMITS, TARGET_KINDS, targetKey, type ProposalEntry, type TargetKind } from "@/lib/balance/parse"
import { canEdit, mayRelease, needsRelease, needsReview, voters } from "@/lib/balance/status"
import { MeterStore } from "@/lib/balance/meter-store"
import { ToolStore } from "@/lib/balance/tool-store"
import {
	ENVIRONMENTS,
	GIVEN_ROLES,
	type BalanceUser,
	type Environment,
	type EventView,
	type GivenRole,
	type Notice,
	type NoticeKind,
	type RevisionRef,
	type RevisionStatus,
	type RevisionView,
	type Role,
	type Stage,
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
	declined INTEGER NOT NULL DEFAULT 0,
	pings INTEGER NOT NULL DEFAULT 1,
	-- Apart from role, whose check in existing databases only knows the other two.
	viewer INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
	token_hash TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- What was submitted together. Not shown anywhere: every change stands on its own.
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
	-- Approved to go to staging and live, after testing.
	released INTEGER NOT NULL DEFAULT 0,
	release_overridden_by TEXT REFERENCES users(id),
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
CREATE TABLE IF NOT EXISTS notices (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	kind TEXT NOT NULL,
	actor_id TEXT NOT NULL REFERENCES users(id),
	detail TEXT NOT NULL DEFAULT '',
	refs TEXT NOT NULL,
	pings TEXT NOT NULL,
	channel_id TEXT,
	message_id TEXT,
	shown TEXT,
	created_at INTEGER NOT NULL
);
`

const SESSION_MS = 30 * 24 * 60 * 60 * 1000
const BACKUPS_KEPT = 14
const DEFAULT_REQUIRED_APPROVALS = 2
const DISCORD_ID = /^\d{17,20}$/
/** Wait for a pause in the activity, so that approving ten changes one by one makes one post. */
const NOTICE_PAUSE_MS = 10_000
const NOTICE_MAX_WAIT_MS = 60_000
/** The bot checks every 15 seconds; after this long without a check it counts as away. */
const BOT_SILENCE_MS = 2 * 60 * 1000
/** Older posts are no longer kept up to date. */
const NOTICE_LIFE_MS = 30 * 24 * 60 * 60 * 1000

interface UserRow {
	id: string
	username: string
	name: string
	role: "member" | "approver" | null
	declined: number
	pings: number
	viewer: number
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
	released: number
	release_overridden_by: string | null
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

/**
 * Every balance rule lives here, checked against the acting user's current role, so the web
 * pages and any later API enforce the same permissions.
 */
export class BalanceStore {
	private readonly db: Database.Database
	private lastBackup = ""
	/** The Data tab: notes and screenshots behind the changes. */
	readonly data: DataStore
	/** The Tools tab: files for testing. */
	readonly tools: ToolStore
	/** The Meter tab: fights uploaded by the KR Meter app. */
	readonly meter: MeterStore

	constructor(
		private readonly file: string,
		private readonly owners: ReadonlySet<string>,
		/** Where the folders with uploaded images and files are. */
		uploads = path.dirname(file),
	) {
		if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true })
		this.db = new Database(file)
		this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;")
		this.db.exec(SCHEMA)
		this.addColumn("users", "declined", "INTEGER NOT NULL DEFAULT 0")
		this.addColumn("users", "pings", "INTEGER NOT NULL DEFAULT 1")
		this.addColumn("users", "viewer", "INTEGER NOT NULL DEFAULT 0")
		this.addColumn("revisions", "overridden_by", "TEXT REFERENCES users(id)")
		this.addColumn("revisions", "released", "INTEGER NOT NULL DEFAULT 0")
		this.addColumn("revisions", "release_overridden_by", "TEXT REFERENCES users(id)")
		const board = {
			actor: (id: string, ...roles: Role[]) => this.actor(id, ...roles),
			write: <T>(work: () => T) => this.write(work),
		}
		this.data = new DataStore(this.db, path.join(uploads, "images"), board)
		this.addColumn("data_images", "event_id", "INTEGER REFERENCES events(id)")
		this.tools = new ToolStore(this.db, path.join(uploads, "files"), board)
		this.meter = new MeterStore(this.db, path.join(uploads, "meter-logs"), board)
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
		const role: Role | null = this.owners.has(row.id) ? "owner" : (row.role ?? (row.viewer ? "viewer" : null))
		return {
			id: row.id,
			name: row.name,
			username: row.username,
			role,
			declined: !role && Boolean(row.declined),
			pings: Boolean(row.pings),
		}
	}

	/** Load the acting user and refuse anyone without one of the given roles, or who can only read. */
	private actor(id: string, ...roles: Role[]): BalanceUser {
		const row = this.get<UserRow>("SELECT * FROM users WHERE id = ?", id)
		const user = row && this.toUser(row)
		if (!user?.role) throw new BalanceError("You don't have access to the balance board.")
		if (!canEdit(user)) throw new BalanceError("You can only read the board. Ask an owner if you need to edit.")
		if (roles.length && !roles.includes(user.role)) throw new BalanceError("You don't have permission to do that.")
		return user
	}

	/** Someone on the team, by Discord ID. */
	member(id: string): BalanceUser | null {
		const row = this.get<UserRow>("SELECT * FROM users WHERE id = ?", id)
		const user = row && this.toUser(row)
		return user?.role ? user : null
	}

	/**
	 * Record a Discord sign-in. New people get no role, which makes them an access request, unless
	 * `editor` is set: then they join as an editor. That never changes a role an owner gave, nor lets
	 * back in someone an owner declined or removed.
	 */
	signIn(profile: { id: string; username: string; name: string }, editor = false): string {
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
			if (editor && !this.owners.has(profile.id))
				this.run(
					"UPDATE users SET role = 'member' WHERE id = ? AND role IS NULL AND viewer = 0 AND declined = 0",
					profile.id,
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
		const order: Role[] = ["owner", "approver", "member", "viewer"]
		return {
			team: users
				.filter((user) => user.role)
				.sort((a, b) => order.indexOf(a.role!) - order.indexOf(b.role!) || a.name.localeCompare(b.name)),
			requests: users.filter((user) => !user.role && !user.declined).slice(0, 50),
			declined: users.filter((user) => user.declined).slice(0, 50),
		}
	}

	/** No role means no access: it declines a request or removes someone from the team. */
	setRole(actorId: string, userId: string, role: GivenRole | null) {
		if (role !== null && !GIVEN_ROLES.includes(role)) throw new BalanceError("Unknown role.")
		this.write(() => {
			this.actor(actorId, "owner")
			if (this.owners.has(userId)) throw new BalanceError("Owners are set in the server's configuration.")
			const { changes } = this.run(
				"UPDATE users SET role = ?, viewer = ?, declined = ? WHERE id = ?",
				role === "viewer" ? null : role,
				role === "viewer" ? 1 : 0,
				role ? 0 : 1,
				userId,
			)
			if (!changes) throw new BalanceError("That person hasn't signed in yet.")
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

	/** The role people also need in that server, or null when every member may sign in. */
	signInRole(): string | null {
		return this.setting("sign_in_role") || null
	}

	/** Both at once, because a role belongs to one server. An empty role ID lets every member sign in. */
	setSignIn(actorId: string, serverId: string, roleId: string) {
		const id = serverId.trim()
		const role = roleId.trim()
		if (!DISCORD_ID.test(id)) throw new BalanceError("A Discord server ID is a number of 17 to 20 digits.")
		if (role && !DISCORD_ID.test(role)) throw new BalanceError("A Discord role ID is a number of 17 to 20 digits.")
		// Discord gives @everyone the server's ID, but doesn't list it among a person's roles.
		if (role === id)
			throw new BalanceError("That role ID is the server's own ID. Leave it empty to let everyone in the server.")
		this.write(() => {
			this.actor(actorId, "owner")
			this.saveSetting("sign_in_server", id)
			this.saveSetting("sign_in_role", role)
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

	// ---- Discord posts ---------------------------------------------------------

	setPings(actorId: string, userId: string, pings: boolean) {
		this.write(() => {
			this.actor(actorId, "owner")
			this.run("UPDATE users SET pings = ? WHERE id = ?", pings ? 1 : 0, userId)
		})
	}

	/** Where the bot posts, when it last asked for posts, and why the last one failed. */
	noticeStatus(): { channel: string | null; seenAt: number | null; online: boolean; error: string | null } {
		const seenAt = Number(this.setting("bot_seen")) || null
		return {
			channel: this.setting("notice_channel") || null,
			seenAt,
			online: seenAt !== null && Date.now() - seenAt < BOT_SILENCE_MS,
			error: this.setting("notice_error") || null,
		}
	}

	/** An empty ID turns posts off. Turning them on starts from now, without old news. */
	setNoticeChannel(actorId: string, channelId: string) {
		const id = channelId.trim()
		if (id && !DISCORD_ID.test(id)) throw new BalanceError("A Discord channel ID is a number of 17 to 20 digits.")
		this.write(() => {
			const actor = this.actor(actorId, "owner")
			const before = this.noticeStatus().channel
			this.saveSetting("notice_channel", id)
			this.saveSetting("notice_error", "")
			if (!id) this.run("DELETE FROM notices WHERE message_id IS NULL")
			if (!id || id === before) return
			if (!before) {
				const last = this.get<{ id: number | null }>("SELECT MAX(id) AS id FROM events")?.id ?? 0
				this.saveSetting("notice_cursor", String(last))
			}
			this.addNotice("hello", actor.id, [], [])
		})
	}

	private addNotice(kind: NoticeKind, actorId: string, refs: RevisionRef[], pings: string[], detail = "") {
		this.run(
			"INSERT INTO notices (kind, actor_id, detail, refs, pings, created_at) VALUES (?, ?, ?, ?, ?, ?)",
			kind,
			actorId,
			detail,
			JSON.stringify(refs),
			JSON.stringify(pings),
			Date.now(),
		)
	}

	/** Turn new events into posts: one for all changes that took the same step together, not one each. */
	private collectNotices(now: number) {
		const events = this.all<{
			id: number
			target: string
			number: number
			user_id: string
			kind: string
			detail: string
			created_at: number
		}>("SELECT * FROM events WHERE id > ? ORDER BY id", Number(this.setting("notice_cursor") ?? 0))
		const last = events.at(-1)
		if (!last || (now - last.created_at < NOTICE_PAUSE_MS && now - events[0].created_at < NOTICE_MAX_WAIT_MS))
			return
		this.saveSetting("notice_cursor", String(last.id))

		const targets = new Map(this.targets().map((target) => [target.key, target]))
		const groups = new Map<
			string,
			{ kind: NoticeKind; detail: string; actor: string; actors: Set<string>; targets: Map<string, TargetView> }
		>()
		for (const event of events) {
			const target = targets.get(event.target)!
			const newest = target.number === event.number
			const voted = target.votes.some(
				(vote) => vote.userId === event.user_id && vote.verdict === event.kind && vote.counts,
			)
			// Skip what later events already overtook.
			let kind: NoticeKind | undefined
			let group = ""
			const automatic = event.kind === "auto-deployed"
			if (event.kind === "proposed" && newest && target.stage === "review") {
				kind = "review"
				group = event.user_id
			} else if (event.kind === "changes" && newest && target.stage === "review" && voted) kind = "changes"
			else if (event.kind === "fail" && newest && voted) kind = "fail"
			else if ((event.kind === "approved" || event.kind === "override") && newest && target.stage === "approved")
				kind = "approved"
			else if (
				// Only the first person it works for: that's when the approvers' turn comes.
				event.kind === "pass" &&
				newest &&
				target.stage === "test" &&
				!voters(target, "fail").length &&
				target.votes.find((vote) => vote.verdict === "pass" && vote.counts)?.userId === event.user_id
			)
				kind = "tested"
			else if (
				(event.kind === "released" || event.kind === "release-override") &&
				newest &&
				target.stage === "ready"
			)
				kind = "ready"
			else if (event.kind === "deployed" && newest && target.stage === event.detail) {
				kind = target.stage as Environment
			} else if (automatic && newest && target.stage === "test") kind = "test"
			if (!kind) continue
			const answer = kind === "changes" || kind === "fail"
			const key = answer ? `${kind} ${event.target} ${event.user_id}` : `${kind} ${group}`
			const entry = groups.get(key) ?? {
				kind,
				detail: "",
				actor: event.user_id,
				actors: new Set(),
				targets: new Map(),
			}
			if (answer) entry.detail = event.detail
			entry.actor = event.user_id
			// Nobody did an automatic step, so nobody already knows about it.
			entry.actors.add(automatic ? "" : event.user_id)
			entry.targets.set(target.key, target)
			groups.set(key, entry)
		}

		const team = this.all<UserRow>("SELECT * FROM users WHERE pings = 1")
			.map((row) => this.toUser(row))
			.filter(canEdit)
		for (const { kind, detail, actor, actors, targets } of groups.values()) {
			const list = [...targets.values()]
			const wanted = (user: BalanceUser) => {
				if (actors.size === 1 && actors.has(user.id)) return false
				const author = list.some((target) => target.authorId === user.id)
				// Owners can approve too, but reviewing is the approvers' job.
				if (kind === "review")
					return user.role === "approver" && list.some((target) => needsReview(user, target))
				if (kind === "changes") return author
				if (kind === "fail") return author || user.role === "owner"
				if (kind === "tested")
					return user.role === "approver" && list.some((target) => needsRelease(user, target))
				if (kind === "approved" || kind === "ready") return user.role === "owner"
				if (kind === "test") return author || user.role !== "member"
				return false
			}
			this.addNotice(
				kind,
				actor,
				list.map(({ key, number }) => ({ key, number })),
				team.filter(wanted).map((user) => user.id),
				detail,
			)
		}
	}

	private readNotices(where: string, ...params: unknown[]): Notice[] {
		return this.all<{
			id: number
			kind: NoticeKind
			name: string
			detail: string
			refs: string
			pings: string
			channel_id: string | null
			message_id: string | null
			shown: string | null
		}>(
			`SELECT n.*, u.name FROM notices n JOIN users u ON u.id = n.actor_id WHERE ${where} ORDER BY n.id`,
			...params,
		).map((row) => ({
			id: row.id,
			kind: row.kind,
			actorName: row.name,
			detail: row.detail,
			refs: JSON.parse(row.refs) as RevisionRef[],
			pings: JSON.parse(row.pings) as string[],
			channelId: row.channel_id,
			messageId: row.message_id,
			shown: row.shown,
		}))
	}

	/** The bot's regular check: posts still to send, and recent ones that may need an update. */
	pollNotices(now = Date.now()): Notice[] {
		this.saveSetting("bot_seen", String(now))
		if (!this.noticeStatus().channel) return []
		this.write(() => this.collectNotices(now))
		return this.readNotices("n.message_id IS NULL OR n.created_at > ?", now - NOTICE_LIFE_MS)
	}

	notice(id: number): Notice | undefined {
		return this.readNotices("n.id = ?", id)[0]
	}

	noticePosted(id: number, channelId: string, messageId: string, shown: string) {
		this.run(
			"UPDATE notices SET channel_id = ?, message_id = ?, shown = ? WHERE id = ?",
			channelId,
			messageId,
			shown,
			id,
		)
		this.saveSetting("notice_error", "")
	}

	/** A dropped post isn't tried again, for example because its message was deleted. */
	noticeFailed(id: number, error: string, drop: boolean) {
		if (drop) this.run("DELETE FROM notices WHERE id = ?", id)
		if (error) this.saveSetting("notice_error", error.slice(0, 300))
	}

	// ---- reading ---------------------------------------------------------------

	targets(): TargetView[] {
		const users = new Map(this.all<UserRow>("SELECT * FROM users").map((row) => [row.id, this.toUser(row)]))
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
		// A step that was undone and taken again counts from the last time.
		const reached = new Map(
			this.all<{ target: string; number: number; stage: Stage; at: number }>(
				`SELECT target, number, CASE kind
					WHEN 'proposed' THEN 'review'
					WHEN 'approved' THEN 'approved'
					WHEN 'override' THEN 'approved'
					WHEN 'auto-deployed' THEN 'test'
					WHEN 'deployed' THEN detail
					WHEN 'released' THEN 'ready'
					WHEN 'release-override' THEN 'ready'
					WHEN 'closed' THEN 'closed'
				END AS stage, MAX(created_at) AS at FROM events
				WHERE stage IS NOT NULL GROUP BY target, number, stage`,
			).map((row) => [`${row.target}\n${row.number}\n${row.stage}`, row.at]),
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
				const server = ENVIRONMENTS.findLast((environment) => environments[environment] === revision.number)
				const stage: Stage = server === "test" && revision.released ? "ready" : (server ?? revision.status)
				return {
					key: target.key,
					kind: target.kind,
					name: target.name,
					number: revision.number,
					status: revision.status,
					stage,
					body: revision.body,
					note: revision.note,
					authorId: revision.author_id,
					authorName: users.get(revision.author_id)!.name,
					createdAt: revision.created_at,
					environments,
					stageAt: reached.get(`${target.key}\n${revision.number}\n${stage}`) ?? null,
					overriddenBy: revision.overridden_by && users.get(revision.overridden_by)!.name,
					released: Boolean(revision.released),
					releaseOverriddenBy:
						revision.release_overridden_by && users.get(revision.release_overridden_by)!.name,
					votes: (votes.get(`${target.key}\n${revision.number}`) ?? []).map((vote) => {
						const user = users.get(vote.user_id)!
						const testing = vote.verdict === "pass" || vote.verdict === "fail"
						return {
							userId: user.id,
							name: user.name,
							verdict: vote.verdict,
							counts: testing ? canEdit(user) : user.role === "owner" || user.role === "approver",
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
		return this.all<RevisionRow & { author: string }>(
			`SELECT r.*, u.name AS author FROM revisions r JOIN users u ON u.id = r.author_id WHERE r.target = ? ORDER BY r.number DESC`,
			key,
		).map((row) => ({
			number: row.number,
			status: row.status,
			body: row.body,
			note: row.note,
			authorName: row.author,
			createdAt: row.created_at,
		}))
	}

	events(key: string): EventView[] {
		const images = this.data.commentImages(key)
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
			images: images.get(row.id) ?? [],
			createdAt: row.created_at,
		}))
	}

	// ---- changing --------------------------------------------------------------

	private event(target: string, number: number, userId: string, kind: string, detail = ""): number {
		const { lastInsertRowid } = this.run(
			"INSERT INTO events (target, number, user_id, kind, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)",
			target,
			number,
			userId,
			kind,
			detail,
			Date.now(),
		)
		return Number(lastInsertRowid)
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

	private newRound(authorId: string): number {
		const sql = "INSERT INTO rounds (title, author_id, created_at) VALUES ('', ?, ?)"
		return Number(this.run(sql, authorId, Date.now()).lastInsertRowid)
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
	propose(actorId: string, entries: (ProposalEntry & { expected: number })[]) {
		if (!Array.isArray(entries) || !entries.length) throw new BalanceError("Add at least one change.")
		if (entries.length > LIMITS.entries) throw new BalanceError(`Submit at most ${LIMITS.entries} changes at once.`)
		this.write(() => {
			const actor = this.actor(actorId)
			const roundId = this.newRound(actor.id)
			const seen = new Set<string>()
			for (const entry of entries) {
				if (!TARGET_KINDS.includes(entry.kind)) throw new BalanceError("Unknown entry type.")
				const name = checkText(entry.name, "A name", LIMITS.name)
				if (!/[\p{L}\p{N}]/u.test(name)) throw new BalanceError(`"${name}" isn't a usable name.`)
				const body = checkText(entry.body, `${name}'s text`, LIMITS.body)
				const note = checkText(entry.note, `${name}'s note`, LIMITS.note, false)
				const key = targetKey(entry.kind, name)
				if (seen.has(key)) throw new BalanceError(`${name} is listed twice. Merge the two entries.`)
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
			const next = { key: target.key, number: target.number + 1 }
			this.insertRevision(next, this.newRound(actor.id), actor.id, body, note)
		})
	}

	vote(actorId: string, refs: RevisionRef[], verdict: Verdict, reason = "") {
		const detail = checkText(reason, "The explanation", LIMITS.comment, false)
		const review = verdict === "approve" || verdict === "changes"
		const release = verdict === "release"
		if (!review && !release && verdict !== "pass" && verdict !== "fail") throw new BalanceError("Unknown vote.")
		this.write(() => {
			const actor = review || release ? this.actor(actorId, "owner", "approver") : this.actor(actorId)
			for (const ref of refs) {
				const target = this.current(ref)
				if (review) {
					if (target.overriddenBy)
						throw new BalanceError(
							`${target.overriddenBy} already approved ${target.name} r${target.number} as owner. You can leave a comment.`,
						)
					if (target.stage !== "review" && target.stage !== "approved")
						throw new BalanceError(`${target.name} r${target.number} is no longer in review.`)
				} else if (target.environments.test !== target.number) {
					throw new BalanceError(`${target.name} r${target.number} isn't on the test server.`)
				} else if (release && target.stage !== "test") {
					throw new BalanceError(`${target.name} r${target.number} is already approved for release.`)
				}
				// Nobody can both report a problem and approve the release.
				if (release || verdict === "fail")
					this.run(
						"DELETE FROM votes WHERE target = ? AND number = ? AND user_id = ? AND verdict = ?",
						target.key,
						target.number,
						actor.id,
						release ? "fail" : "release",
					)
				this.run(
					`INSERT INTO votes VALUES (?, ?, ?, ?, ?)
					ON CONFLICT (target, number, user_id, phase) DO UPDATE SET verdict = excluded.verdict`,
					target.key,
					target.number,
					actor.id,
					review ? "review" : release ? "release" : "test",
					verdict,
				)
				this.event(target.key, target.number, actor.id, verdict, detail)
				if (review) this.recount(target.key, actor.id)
				else this.recountRelease(target.key, actor.id)
			}
		})
	}

	/** An owner approves right away, whatever the votes say: a review, or the release of one in test. */
	override(actorId: string, refs: RevisionRef[]) {
		this.write(() => {
			const actor = this.actor(actorId, "owner")
			for (const ref of refs) {
				const target = this.current(ref)
				if (target.stage === "test") {
					this.run(
						"UPDATE revisions SET released = 1, release_overridden_by = ? WHERE target = ? AND number = ?",
						actor.id,
						target.key,
						target.number,
					)
					this.event(target.key, target.number, actor.id, "release-override")
					continue
				}
				if (target.stage !== "review")
					throw new BalanceError(`${target.name} r${target.number} is no longer waiting for approval.`)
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

	/** The same for going to staging and live. A problem found before staging takes it back. */
	private recountRelease(key: string, actorId: string) {
		const target = this.target(key)!
		const blocked = voters(target, "fail").length > 0
		if (target.stage === "test" && !blocked && voters(target, "release").length >= this.requiredApprovals()) {
			this.run("UPDATE revisions SET released = 1 WHERE target = ? AND number = ?", key, target.number)
			this.event(key, target.number, actorId, "released")
		} else if (target.stage === "ready" && blocked) {
			this.run(
				"UPDATE revisions SET released = 0, release_overridden_by = NULL WHERE target = ? AND number = ?",
				key,
				target.number,
			)
			this.event(key, target.number, actorId, "unreleased")
		}
	}

	/** After a rule change. Revisions that were already approved stay approved. */
	private recountReviews(actorId: string) {
		for (const target of this.targets()) {
			if (target.status === "review") this.recount(target.key, actorId)
			else if (target.stage === "test") this.recountRelease(target.key, actorId)
		}
	}

	/** A text, images or both. */
	comment(actorId: string, key: string, comment: string, images: string[] = []) {
		const text = checkText(comment, "The comment", LIMITS.comment, !images.length)
		this.write(() => {
			const actor = this.actor(actorId)
			const target = this.target(key)
			if (!target) throw new BalanceError("That proposal doesn't exist.")
			this.data.useInComment(images, this.event(key, target.number, actor.id, "comment", text))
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
				if (environment !== "test" && !mayRelease(target))
					throw new BalanceError(
						`${target.name} r${target.number} isn't approved for release yet. That happens after testing.`,
					)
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

	/**
	 * Mark what the bot saw deployed to the test server, for the owner. Only a newest, approved
	 * revision that isn't there yet is marked.
	 */
	deployedToTest(pulls: DeployedPull[]): RevisionRef[] {
		return this.write(() => {
			const owner = [...this.owners].find((id) => this.get("SELECT id FROM users WHERE id = ?", id))
			const marked: RevisionRef[] = []
			if (!owner) return marked
			for (const [{ key, number }, pull] of deployedChanges(this.targets(), pulls)) {
				this.run("INSERT INTO deployments (target, number, environment) VALUES (?, ?, 'test')", key, number)
				this.event(key, number, owner, "auto-deployed", String(pull))
				marked.push({ key, number })
			}
			return marked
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
