import fs from "node:fs"
import path from "node:path"
import type Database from "libsql"
import {
	DATA_LIMITS,
	cleanTag,
	folderScope,
	type DataEntry,
	type DataFolder,
	type DataImage,
	type DataSubject,
	type EntryInput,
} from "@/lib/balance/data"
import { BalanceError, checkText } from "@/lib/balance/errors"
import { LIMITS, TARGET_KINDS, targetKey } from "@/lib/balance/parse"
import type { BalanceUser, Role } from "@/lib/balance/types"

const SCHEMA = `
CREATE TABLE IF NOT EXISTS data_folders (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	parent_id INTEGER REFERENCES data_folders(id),
	name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS data_entries (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	folder_id INTEGER REFERENCES data_folders(id),
	title TEXT NOT NULL,
	body TEXT NOT NULL,
	version INTEGER NOT NULL DEFAULT 1,
	author_id TEXT NOT NULL REFERENCES users(id),
	created_at INTEGER NOT NULL,
	editor_id TEXT REFERENCES users(id),
	edited_at INTEGER,
	deleted_by TEXT REFERENCES users(id),
	deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS data_tags (
	entry_id INTEGER NOT NULL REFERENCES data_entries(id) ON DELETE CASCADE,
	tag TEXT NOT NULL,
	PRIMARY KEY (entry_id, tag)
);
CREATE TABLE IF NOT EXISTS data_subjects (
	entry_id INTEGER NOT NULL REFERENCES data_entries(id) ON DELETE CASCADE,
	key TEXT NOT NULL,
	kind TEXT NOT NULL,
	name TEXT NOT NULL,
	PRIMARY KEY (entry_id, key)
);
-- The files are in the images folder next to the database.
CREATE TABLE IF NOT EXISTS data_images (
	id TEXT PRIMARY KEY,
	entry_id INTEGER REFERENCES data_entries(id) ON DELETE SET NULL,
	position INTEGER NOT NULL DEFAULT 0,
	name TEXT NOT NULL,
	type TEXT NOT NULL,
	width INTEGER NOT NULL,
	height INTEGER NOT NULL,
	-- Since when nothing uses it: uploaded without saving, or taken out of its entry.
	unused_since INTEGER,
	-- The comment it belongs to, instead of an entry.
	event_id INTEGER REFERENCES events(id)
);
`

/** Time to finish writing an entry after uploading its images. */
const UNUSED_IMAGE_MS = 24 * 60 * 60 * 1000

interface EntryRow {
	id: number
	folder_id: number | null
	title: string
	body: string
	version: number
	author_id: string
	author: string
	created_at: number
	editor: string | null
	edited_at: number | null
	deleted_at: number | null
	deleter: string | null
}

export interface StoredImage extends DataImage {
	type: string
}

/** Permission checks and transactions, shared with the rest of the board. */
export interface Board {
	actor(id: string, ...roles: Role[]): BalanceUser
	write<T>(work: () => T): T
}

/** Folders and entries of the Data tab. Viewers can read; editors can change anything but delete for good. */
export class DataStore {
	constructor(
		private readonly db: Database.Database,
		/** Where image files are kept. */
		readonly imageFolder: string,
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

	// ---- reading ---------------------------------------------------------------

	folders(): DataFolder[] {
		return this.all<{ id: number; parent_id: number | null; name: string }>("SELECT * FROM data_folders").map(
			(row) => ({ id: row.id, parentId: row.parent_id, name: row.name }),
		)
	}

	private read(where: string, ...params: unknown[]): DataEntry[] {
		const rows = this.all<EntryRow>(
			`SELECT e.*, a.name AS author, c.name AS editor, d.name AS deleter FROM data_entries e
			JOIN users a ON a.id = e.author_id
			LEFT JOIN users c ON c.id = e.editor_id
			LEFT JOIN users d ON d.id = e.deleted_by
			WHERE ${where} ORDER BY e.id DESC`,
			...params,
		)
		const parts = <T>(table: string, order: string) =>
			Map.groupBy(
				this.all<T & { entry_id: number }>(
					`SELECT * FROM ${table} WHERE entry_id IN (SELECT e.id FROM data_entries e WHERE ${where}) ORDER BY ${order}`,
					...params,
				),
				(row) => row.entry_id,
			)
		const tags = parts<{ tag: string }>("data_tags", "tag")
		const subjects = parts<DataSubject>("data_subjects", "name")
		const images = parts<DataImage>("data_images", "position")
		return rows.map((row) => ({
			id: row.id,
			folderId: row.folder_id,
			title: row.title,
			body: row.body,
			version: row.version,
			authorId: row.author_id,
			authorName: row.author,
			createdAt: row.created_at,
			editedAt: row.edited_at,
			editorName: row.editor,
			deletedAt: row.deleted_at,
			deletedByName: row.deleter,
			tags: (tags.get(row.id) ?? []).map(({ tag }) => tag),
			subjects: (subjects.get(row.id) ?? []).map(({ key, kind, name }) => ({ key, kind, name })),
			images: (images.get(row.id) ?? []).map(({ id, name, width, height }) => ({ id, name, width, height })),
		}))
	}

	entries(): DataEntry[] {
		return this.read("e.deleted_at IS NULL")
	}

	trashed(): DataEntry[] {
		return this.read("e.deleted_at IS NOT NULL").sort((a, b) => b.deletedAt! - a.deletedAt!)
	}

	trashCount(): number {
		const sql = "SELECT COUNT(*) AS count FROM data_entries WHERE deleted_at IS NOT NULL"
		return this.get<{ count: number }>(sql)!.count
	}

	/** Also finds entries in the trash. */
	entry(id: number): DataEntry | undefined {
		return this.read("e.id = ?", id)[0]
	}

	/** Entries about one hero, boss or other item, newest first. */
	about(key: string): DataEntry[] {
		return this.read(
			"e.deleted_at IS NULL AND EXISTS (SELECT 1 FROM data_subjects s WHERE s.entry_id = e.id AND s.key = ?)",
			key,
		)
	}

	// ---- entries ---------------------------------------------------------------

	private checkFolder(id: number | null) {
		if (id !== null && !this.get("SELECT 1 FROM data_folders WHERE id = ?", id))
			throw new BalanceError("That folder doesn't exist any more. Reload the page and choose another.")
	}

	private checkTag(value: unknown): string {
		const tag = checkText(typeof value === "string" ? cleanTag(value) : "", "A tag", DATA_LIMITS.tag)
		if (tag.includes(",")) throw new BalanceError("A tag can't contain a comma.")
		return tag
	}

	/** Make or change an entry, and return its ID. */
	save(actorId: string, input: EntryInput): number {
		const { id, version, folderId, tags, subjects, images } = input
		if (![tags, subjects, images].every(Array.isArray)) throw new BalanceError("The entry is incomplete.")
		const title = checkText(input.title, "The title", DATA_LIMITS.title)
		const body = checkText(input.body, "The text", DATA_LIMITS.body, false)
		const tagSet = new Set(tags.map((tag) => this.checkTag(tag)))
		if (tagSet.size > DATA_LIMITS.tags) throw new BalanceError(`Use at most ${DATA_LIMITS.tags} tags.`)
		const about = new Map(
			subjects.map(({ kind, name: text }) => {
				const name = checkText(text, "A name", LIMITS.name)
				if (!TARGET_KINDS.includes(kind) || !/[\p{L}\p{N}]/u.test(name))
					throw new BalanceError(`"${name}" isn't a usable name.`)
				return [targetKey(kind, name), { kind, name }]
			}),
		)
		if (about.size > DATA_LIMITS.subjects)
			throw new BalanceError(`Link at most ${DATA_LIMITS.subjects} heroes, bosses or other items.`)
		const imageIds = [...new Set(images.map(String))]
		if (imageIds.length > DATA_LIMITS.images)
			throw new BalanceError(`An entry can have at most ${DATA_LIMITS.images} images.`)

		return this.board.write(() => {
			const actor = this.board.actor(actorId)
			const now = Date.now()
			this.checkFolder(folderId)
			let entryId = id
			if (entryId === null) {
				const sql =
					"INSERT INTO data_entries (folder_id, title, body, author_id, created_at) VALUES (?, ?, ?, ?, ?)"
				entryId = Number(this.run(sql, folderId, title, body, actor.id, now).lastInsertRowid)
			} else {
				const before = this.entry(entryId)
				if (!before) throw new BalanceError("That entry was deleted for good.")
				if (before.deletedAt !== null) throw new BalanceError("That entry is in the trash. Restore it first.")
				if (before.version !== version)
					throw new BalanceError(
						"Someone changed this entry while you were editing. Copy your text, then reload the page.",
					)
				this.run(
					`UPDATE data_entries SET folder_id = ?, title = ?, body = ?, version = version + 1,
					editor_id = ?, edited_at = ? WHERE id = ?`,
					folderId,
					title,
					body,
					actor.id,
					now,
					entryId,
				)
				this.run("DELETE FROM data_tags WHERE entry_id = ?", entryId)
				this.run("DELETE FROM data_subjects WHERE entry_id = ?", entryId)
				this.run("UPDATE data_images SET entry_id = NULL, unused_since = ? WHERE entry_id = ?", now, entryId)
			}
			for (const tag of tagSet) this.run("INSERT INTO data_tags VALUES (?, ?)", entryId, tag)
			for (const [key, { kind, name }] of about)
				this.run("INSERT INTO data_subjects VALUES (?, ?, ?, ?)", entryId, key, kind, name)
			imageIds.forEach((image, position) => {
				const { changes } = this.run(
					`UPDATE data_images SET entry_id = ?, position = ?, unused_since = NULL
					WHERE id = ? AND entry_id IS NULL AND event_id IS NULL`,
					entryId,
					position,
					image,
				)
				if (!changes) throw new BalanceError("An image is no longer there. Remove it and add it again.")
			})
			return entryId
		})
	}

	/** Change several entries, provided all of them are still where the person saw them. */
	private each(ids: number[], trashed: boolean, work: (id: number) => void) {
		if (!ids.length) throw new BalanceError("Nothing was selected.")
		for (const id of new Set(ids)) {
			const row = this.get<{ deleted_at: number | null }>("SELECT deleted_at FROM data_entries WHERE id = ?", id)
			if (!row || (row.deleted_at !== null) !== trashed)
				throw new BalanceError("Someone changed these entries. Reload the page and try again.")
			work(id)
		}
	}

	move(actorId: string, ids: number[], folderId: number | null) {
		this.board.write(() => {
			this.board.actor(actorId)
			this.checkFolder(folderId)
			this.each(ids, false, (id) =>
				this.run("UPDATE data_entries SET folder_id = ?, version = version + 1 WHERE id = ?", folderId, id),
			)
		})
	}

	tag(actorId: string, ids: number[], value: string) {
		const tag = this.checkTag(value)
		this.board.write(() => {
			this.board.actor(actorId)
			this.each(ids, false, (id) => {
				this.run("INSERT INTO data_tags VALUES (?, ?) ON CONFLICT DO NOTHING", id, tag)
				const tags = this.all("SELECT tag FROM data_tags WHERE entry_id = ?", id)
				if (tags.length > DATA_LIMITS.tags)
					throw new BalanceError(`One of these entries already has ${DATA_LIMITS.tags} tags.`)
				this.run("UPDATE data_entries SET version = version + 1 WHERE id = ?", id)
			})
		})
	}

	trash(actorId: string, ids: number[]) {
		const sql = "UPDATE data_entries SET deleted_by = ?, deleted_at = ?, version = version + 1 WHERE id = ?"
		this.board.write(() => {
			const actor = this.board.actor(actorId)
			this.each(ids, false, (id) => this.run(sql, actor.id, Date.now(), id))
		})
	}

	restore(actorId: string, ids: number[]) {
		this.board.write(() => {
			this.board.actor(actorId)
			this.each(ids, true, (id) =>
				this.run("UPDATE data_entries SET deleted_by = NULL, deleted_at = NULL WHERE id = ?", id),
			)
		})
	}

	/** Delete entries in the trash for good, with their images. */
	purge(actorId: string, ids: number[]) {
		this.board.write(() => {
			this.board.actor(actorId, "owner", "approver")
			this.each(ids, true, (id) => {
				this.run("UPDATE data_images SET entry_id = NULL, unused_since = 0 WHERE entry_id = ?", id)
				this.run("DELETE FROM data_entries WHERE id = ?", id)
			})
		})
		this.removeUnusedImages()
	}

	// ---- folders ---------------------------------------------------------------

	private folderName(value: string, parentId: number | null, self?: number): string {
		const name = checkText(value, "The folder's name", DATA_LIMITS.folder).replace(/\s+/g, " ")
		const same = (folder: DataFolder) =>
			folder.id !== self && folder.parentId === parentId && folder.name.toLowerCase() === name.toLowerCase()
		if (this.folders().some(same)) throw new BalanceError(`There's already a folder called ${name} there.`)
		return name
	}

	addFolder(actorId: string, text: string, parentId: number | null) {
		this.board.write(() => {
			this.board.actor(actorId)
			this.checkFolder(parentId)
			const name = this.folderName(text, parentId)
			this.run("INSERT INTO data_folders (parent_id, name) VALUES (?, ?)", parentId, name)
		})
	}

	/** Rename a folder, move it into another one, or both. */
	editFolder(actorId: string, id: number, text: string, parentId: number | null) {
		this.board.write(() => {
			this.board.actor(actorId)
			this.checkFolder(id)
			this.checkFolder(parentId)
			if (parentId !== null && folderScope(this.folders(), id).has(parentId))
				throw new BalanceError("A folder can't be moved into itself.")
			const name = this.folderName(text, parentId, id)
			this.run("UPDATE data_folders SET parent_id = ?, name = ? WHERE id = ?", parentId, name, id)
		})
	}

	/** Only empty folders, so that nothing disappears along with one. */
	deleteFolder(actorId: string, id: number) {
		this.board.write(() => {
			this.board.actor(actorId)
			this.checkFolder(id)
			const used = this.get(
				`SELECT 1 FROM data_entries WHERE folder_id = ? AND deleted_at IS NULL
				UNION ALL SELECT 1 FROM data_folders WHERE parent_id = ?`,
				id,
				id,
			)
			if (used) throw new BalanceError("This folder isn't empty. Move or delete what's in it first.")
			// Entries in the trash come back outside any folder.
			this.run("UPDATE data_entries SET folder_id = NULL WHERE folder_id = ?", id)
			this.run("DELETE FROM data_folders WHERE id = ?", id)
		})
	}

	// ---- images ----------------------------------------------------------------

	/** Refuse anyone who may not upload, before their file is read. */
	checkEditor(actorId: string) {
		this.board.actor(actorId)
	}

	/** Record an uploaded file. It belongs to no entry until one is saved with it. */
	addImage(actorId: string, { id, name, type, width, height }: StoredImage) {
		const sql = "INSERT INTO data_images (id, name, type, width, height, unused_since) VALUES (?, ?, ?, ?, ?, ?)"
		this.board.write(() => {
			this.board.actor(actorId)
			this.run(sql, id, name, type, width, height, Date.now())
		})
	}

	image(id: string): StoredImage | undefined {
		return this.get<StoredImage>("SELECT id, name, type, width, height FROM data_images WHERE id = ?", id)
	}

	imageFile(id: string, small = false): string {
		return path.join(this.imageFolder, small ? `${id}-small` : id)
	}

	/** Give uploaded images to a comment on a proposal. Part of the transaction that writes the comment. */
	useInComment(images: string[], eventId: number) {
		if (images.length > DATA_LIMITS.commentImages)
			throw new BalanceError(`A comment can have at most ${DATA_LIMITS.commentImages} images.`)
		images.forEach((image, position) => {
			const { changes } = this.run(
				`UPDATE data_images SET event_id = ?, position = ?, unused_since = NULL
				WHERE id = ? AND entry_id IS NULL AND event_id IS NULL`,
				eventId,
				position,
				image,
			)
			if (!changes) throw new BalanceError("An image is no longer there. Remove it and add it again.")
		})
	}

	/** The images in a proposal's comments, by event. */
	commentImages(target: string): Map<number, DataImage[]> {
		const rows = this.all<DataImage & { event_id: number }>(
			`SELECT i.* FROM data_images i JOIN events e ON e.id = i.event_id WHERE e.target = ? ORDER BY i.position`,
			target,
		)
		const image = ({ id, name, width, height }: DataImage) => ({ id, name, width, height })
		return new Map([...Map.groupBy(rows, (row) => row.event_id)].map(([id, images]) => [id, images.map(image)]))
	}

	/** Delete images that nothing has used for a day. */
	removeUnusedImages(now = Date.now()) {
		const unused = this.all<{ id: string }>(
			"SELECT id FROM data_images WHERE entry_id IS NULL AND event_id IS NULL AND unused_since < ?",
			now - UNUSED_IMAGE_MS,
		)
		for (const { id } of unused) {
			try {
				for (const small of [false, true]) fs.rmSync(this.imageFile(id, small), { force: true })
				this.run("DELETE FROM data_images WHERE id = ? AND entry_id IS NULL AND event_id IS NULL", id)
			} catch (error) {
				console.error("Couldn't delete an unused image:", error)
			}
		}
	}
}
