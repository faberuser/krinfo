import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import sharp from "sharp"
import { DATA_LIMITS } from "@/lib/balance/data"
import { cleanFileName, saveFile } from "@/lib/balance/files"
import { saveImage } from "@/lib/balance/images"
import { BalanceStore } from "@/lib/balance/store"
import { TOOL_LIMITS, searchTools, type ToolInput } from "@/lib/balance/tools"

const DAY = 24 * 60 * 60 * 1000
let folder: string
let board: BalanceStore

const post = (change: Partial<ToolInput> = {}): ToolInput => ({
	id: null,
	version: 0,
	title: "Log reader",
	body: "",
	files: [],
	...change,
})
const upload = (text: string, name = "tool.zip", size = text.length, user = "editor") =>
	saveFile(board.tools, user, new Response(text).body, name, size)
const stored = (name: string) => {
	const place = path.join(folder, name)
	return fs.existsSync(place) ? fs.readdirSync(place).length : 0
}

beforeEach(() => {
	folder = fs.mkdtempSync(path.join(os.tmpdir(), "balance-tools-"))
	board = new BalanceStore(":memory:", new Set(["owner"]), folder)
	for (const id of ["owner", "approver", "editor", "other", "viewer"]) board.signIn({ id, username: id, name: id })
	board.setRole("owner", "approver", "approver")
	board.setRole("owner", "editor", "member")
	board.setRole("owner", "other", "member")
	board.setRole("owner", "viewer", "viewer")
})

afterEach(() => {
	board.close()
	fs.rmSync(folder, { recursive: true, force: true })
})

describe("tools", () => {
	test("keep their files as uploaded, in order", async () => {
		const [a, b] = [await upload("first"), await upload("second", "b.txt")]
		expect(board.tools.file(a.id)).toBeUndefined()
		const id = board.tools.save("editor", post({ files: [b.id, a.id] }))
		const tool = board.tools.tool(id)!
		expect(tool.files.map(({ name, size, uploaderName }) => [name, size, uploaderName])).toEqual([
			["b.txt", 6, "editor"],
			["tool.zip", 5, "editor"],
		])
		expect(fs.readFileSync(board.tools.filePath(a.id), "utf8")).toBe("first")
		expect(board.tools.file(a.id)).toEqual({ name: "tool.zip", size: 5 })
		expect(() => board.tools.save("other", post({ files: [a.id] }))).toThrow("no longer there")
		expect(searchTools(board.tools.list(), "READER b.txt")).toHaveLength(1)
		expect(searchTools(board.tools.list(), "reader c.txt")).toHaveLength(0)
	})

	test("are changed only by their author, approvers and owners", async () => {
		const id = board.tools.save("editor", post())
		expect(() => board.tools.save("viewer", post())).toThrow("only read")
		expect(() => board.tools.save("other", post({ id, version: 1 }))).toThrow("Only the author")
		expect(() => board.tools.delete("other", id)).toThrow("Only the author")
		expect(() => board.tools.delete("viewer", id)).toThrow("only read")
		board.tools.save("editor", post({ id, version: 1, title: "Mine" }))
		board.tools.save("approver", post({ id, version: 2, title: "Fixed" }))
		expect(board.tools.tool(id)).toMatchObject({ title: "Fixed", authorName: "editor", editorName: "approver" })
		expect(() => board.tools.save("editor", post({ id, version: 2 }))).toThrow("Someone changed this post")
		expect(() => board.tools.save("editor", post({ title: "" }))).toThrow("title can't be empty")
	})

	test("lose their files when deleted, and unused uploads go after a day", async () => {
		const used = await upload("used")
		await upload("never posted")
		const id = board.tools.save("editor", post({ files: [used.id] }))
		board.tools.removeUnusedFiles()
		expect(stored("files")).toBe(2)
		board.tools.removeUnusedFiles(Date.now() + 2 * DAY)
		expect(stored("files")).toBe(1)
		board.tools.delete("editor", id)
		expect(stored("files")).toBe(0)
		expect(board.tools.list()).toEqual([])
	})

	test("refuse uploads that are empty, cut off, too big or not allowed", async () => {
		await expect(upload("")).rejects.toThrow("empty")
		await expect(upload("abc", "a", 10)).rejects.toThrow("cut off")
		await expect(upload("abc", "a", TOOL_LIMITS.fileBytes + 1)).rejects.toThrow("at most 95 MB")
		await expect(upload("abc", "a", 3, "viewer")).rejects.toThrow("only read")
		let sent = 0
		const endless = new ReadableStream<Uint8Array>({
			pull(controller) {
				sent++
				controller.enqueue(new Uint8Array(4 * 1024 * 1024))
			},
		})
		await expect(saveFile(board.tools, "editor", endless, "a", 5)).rejects.toThrow("at most 95 MB")
		expect(sent).toBeLessThan(40)
		expect(stored("files")).toBe(0)
	})

	test("show file names as they are", () => {
		expect(cleanFileName("C:\\tools\\a.zip")).toBe("a.zip")
		expect(cleanFileName("../../b.sqlite3")).toBe("b.sqlite3")
		// Reversed by an invisible character, this would read as invoiceexe.pdf.
		expect(cleanFileName("invoice\u202Efdp.exe")).toBe("invoicefdp.exe")
		expect(cleanFileName("Đòn đánh.csv")).toBe("Đòn đánh.csv")
		expect(cleanFileName(`${"a".repeat(300)}.exe`)).toEndWith("a.exe")
		expect(cleanFileName("\n")).toBe("file")
	})
})

describe("comment images", () => {
	const picture = async (user = "editor") =>
		saveImage(
			board.data,
			user,
			await sharp({ create: { width: 20, height: 10, channels: 3, background: "red" } })
				.png()
				.toBuffer(),
			"a.png",
		)

	test("belong to their comment and stay", async () => {
		board.propose("editor", [{ kind: "artifact", name: "Abyssal Crown", note: "", body: "x", expected: 0 }])
		const key = "artifact-abyssal-crown"
		const [a, b] = [await picture(), await picture()]
		board.comment("editor", key, "See these", [b.id, a.id])
		board.comment("other", key, "Text only")
		expect(board.events(key).map(({ detail, images }) => [detail, images.map(({ id }) => id)])).toEqual([
			["Text only", []],
			["See these", [b.id, a.id]],
			["", []],
		])
		board.data.removeUnusedImages(Date.now() + 2 * DAY)
		expect(stored("images")).toBe(4)

		// Nobody can take them out of the comment.
		const entry = { id: null, version: 0, title: "T", body: "", folderId: null, tags: [], subjects: [] }
		expect(() => board.data.save("other", { ...entry, images: [a.id] })).toThrow("no longer there")
		expect(() => board.comment("other", key, "", [a.id])).toThrow("no longer there")
		expect(board.events(key)).toHaveLength(3)
	})

	test("can be a comment on their own, but not too many", async () => {
		board.propose("editor", [{ kind: "bugfix", name: "Login", note: "", body: "x", expected: 0 }])
		board.comment("editor", "bugfix-login", " ", [(await picture()).id])
		expect(board.events("bugfix-login")[0]).toMatchObject({ kind: "comment", detail: "" })
		expect(() => board.comment("editor", "bugfix-login", " ")).toThrow("can't be empty")
		const many = Array.from({ length: DATA_LIMITS.commentImages + 1 }, (_, index) => String(index))
		expect(() => board.comment("editor", "bugfix-login", "x", many)).toThrow("at most 10 images")
	})
})
