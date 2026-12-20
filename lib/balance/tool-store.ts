import fs from "node:fs"
import path from "node:path"
import type Database from "libsql"
import type { Board } from "@/lib/balance/data-store"
import { BalanceError, checkText } from "@/lib/balance/errors"
import { TOOL_LIMITS, canChangeTool, type Tool, type ToolInput } from "@/lib/balance/tools"
import type { BalanceUser } from "@/lib/balance/types"

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tool_posts (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	title TEXT NOT NULL,
	body TEXT NOT NULL,
	version INTEGER NOT NULL DEFAULT 1,
	author_id TEXT NOT NULL REFERENCES users(id),
	created_at INTEGER NOT NULL,
	editor_id TEXT REFERENCES users(id),
	edited_at INTEGER
);
-- The contents are in the files folder next to the database.
CREATE TABLE IF NOT EXISTS tool_files (
	id TEXT PRIMARY KEY,
	post_id INTEGER REFERENCES tool_posts(id) ON DELETE SET NULL,
	position INTEGER NOT NULL DEFAULT 0,
	name TEXT NOT NULL,
	size INTEGER NOT NULL,
	uploader_id TEXT NOT NULL REFERENCES users(id),
	created_at INTEGER NOT NULL,
	-- Since when no post uses it: uploaded without saving, or taken out of its post.
	unused_since INTEGER
);
`

/** Time to finish writing a post after uploading its files. */
const UNUSED_FILE_MS = 24 * 60 * 60 * 1000

interface PostRow {
	id: number
	title: string
	body: string
	version: number
	author_id: string
	author: string
	created_at: number
	editor: string | null
	edited_at: number | null
}

interface FileRow {
	id: string
	post_id: number
	name: string
	size: number
	uploader: string
	created_at: number
}

/** Posts with files for testing. Everyone on the team can download them; editors can add their own. */
export class ToolStore {
	constructor(
		private readonly db: Database.Database,
		/** Where the files are kept. */
		readonly fileFolder: string,
		private readonly board: Board,
	) {
		db.exec(SCHEMA)
	}

	private all<T>(sql: string, ...params: unknown[]): T[] {
		return this.db.prepare(sql).all(...params) as T[]
	}

	private run(sql: string, ...params: unknown[]) {
		return this.db.prepare(sql).run(...params)
	}

	/** Every post, newest first. */
	list(): Tool[] {
		const files = Map.groupBy(
			this.all<FileRow>(
				`SELECT f.*, u.name AS uploader FROM tool_files f JOIN users u ON u.id = f.uploader_id
				WHERE f.post_id IS NOT NULL ORDER BY f.position`,
			),
			(row) => row.post_id,
		)
		return this.all<PostRow>(
			`SELECT p.*, a.name AS author, c.name AS editor FROM tool_posts p
			JOIN users a ON a.id = p.author_id LEFT JOIN users c ON c.id = p.editor_id ORDER BY p.id DESC`,
		).map((row) => ({
			id: row.id,
			title: row.title,
			body: row.body,
			version: row.version,
			authorId: row.author_id,
			authorName: row.author,
			createdAt: row.created_at,
			editedAt: row.edited_at,
			editorName: row.editor,
			files: (files.get(row.id) ?? []).map(({ id, name, size, uploader, created_at }) => ({
				id,
				name,
				size,
				uploaderName: uploader,
				createdAt: created_at,
			})),
		}))
	}

	tool(id: number): Tool | undefined {
		return this.list().find((tool) => tool.id === id)
	}

	/** The post, if this person may change it. */
	private changeable(actor: BalanceUser, id: number): Tool {
		const tool = this.tool(id)
		if (!tool) throw new BalanceError("That post was deleted.")
		if (!canChangeTool(actor, tool))
			throw new BalanceError("Only the author, an approver or an owner can change this post.")
		return tool
	}

	/** Make or change a post, and return its ID. */
	save(actorId: string, input: ToolInput): number {
		const title = checkText(input.title, "The title", TOOL_LIMITS.title)
		const body = checkText(input.body, "The description", TOOL_LIMITS.body, false)
		if (!Array.isArray(input.files)) throw new BalanceError("The post is incomplete.")
		const files = [...new Set(input.files.map(String))]
		if (files.length > TOOL_LIMITS.files)
			throw new BalanceError(`A post can have at most ${TOOL_LIMITS.files} files.`)
		return this.board.write(() => {
			const actor = this.board.actor(actorId)
			const now = Date.now()
			let id = input.id
			if (id === null) {
				const sql = "INSERT INTO tool_posts (title, body, author_id, created_at) VALUES (?, ?, ?, ?)"
				id = Number(this.run(sql, title, body, actor.id, now).lastInsertRowid)
			} else {
				if (this.changeable(actor, id).version !== input.version)
					throw new BalanceError(
						"Someone changed this post while you were editing. Copy your text, then reload the page.",
					)
				this.run(
					`UPDATE tool_posts SET title = ?, body = ?, version = version + 1, editor_id = ?, edited_at = ?
					WHERE id = ?`,
					title,
					body,
					actor.id,
					now,
					id,
				)
				this.run("UPDATE tool_files SET post_id = NULL, unused_since = ? WHERE post_id = ?", now, id)
			}
			files.forEach((file, position) => {
				const { changes } = this.run(
					`UPDATE tool_files SET post_id = ?, position = ?, unused_since = NULL
					WHERE id = ? AND post_id IS NULL`,
					id,
					position,
					file,
				)
				if (!changes) throw new BalanceError("A file is no longer there. Remove it and add it again.")
			})
			return id
		})
	}

	/** Delete a post and its files for good. */
	delete(actorId: string, id: number) {
		this.board.write(() => {
			this.changeable(this.board.actor(actorId), id)
			this.run("UPDATE tool_files SET post_id = NULL, unused_since = 0 WHERE post_id = ?", id)
			this.run("DELETE FROM tool_posts WHERE id = ?", id)
		})
		this.removeUnusedFiles()
	}

	// ---- files -----------------------------------------------------------------

	/** Refuse anyone who may not upload, before their file is read. */
	checkEditor(actorId: string) {
		this.board.actor(actorId)
	}

	/** Record an uploaded file. It belongs to no post until one is saved with it. */
	addFile(actorId: string, { id, name, size }: { id: string; name: string; size: number }) {
		const now = Date.now()
		this.board.write(() => {
			const actor = this.board.actor(actorId)
			this.run(
				"INSERT INTO tool_files (id, name, size, uploader_id, created_at, unused_since) VALUES (?, ?, ?, ?, ?, ?)",
				id,
				name,
				size,
				actor.id,
				now,
				now,
			)
		})
	}

	/** A file that is in a post. */
	file(id: string): { name: string; size: number } | undefined {
		return this.all<{ name: string; size: number }>(
			"SELECT name, size FROM tool_files WHERE id = ? AND post_id IS NOT NULL",
			id,
		)[0]
	}

	filePath(id: string): string {
		return path.join(this.fileFolder, id)
	}

	/** Delete files that no post has used for a day. */
	removeUnusedFiles(now = Date.now()) {
		const unused = this.all<{ id: string }>(
			"SELECT id FROM tool_files WHERE post_id IS NULL AND unused_since < ?",
			now - UNUSED_FILE_MS,
		)
		for (const { id } of unused) {
			try {
				fs.rmSync(this.filePath(id), { force: true })
				this.run("DELETE FROM tool_files WHERE id = ? AND post_id IS NULL", id)
			} catch (error) {
				console.error("Couldn't delete an unused file:", error)
			}
		}
	}
}
