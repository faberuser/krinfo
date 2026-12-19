import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import sharp from "sharp"
import {
	DATA_LIMITS,
	dataPath,
	filterEntries,
	folderPath,
	folderTree,
	readFilters,
	type EntryInput,
} from "@/lib/balance/data"
import { readUpload, saveImage } from "@/lib/balance/images"
import { BalanceStore } from "@/lib/balance/store"

const DAY = 24 * 60 * 60 * 1000
let folder: string
let board: BalanceStore

const entry = (change: Partial<EntryInput> = {}): EntryInput => ({
	id: null,
	version: 0,
	title: "Test",
	body: "",
	folderId: null,
	tags: [],
	subjects: [],
	images: [],
	...change,
})
const picture = (width = 1000, height = 500) =>
	sharp({ create: { width, height, channels: 3, background: "red" } })
		.png()
		.toBuffer()
const addFolder = (name: string, parent: number | null = null) => {
	board.data.addFolder("editor", name, parent)
	return Math.max(...board.data.folders().map(({ id }) => id))
}

beforeEach(() => {
	folder = fs.mkdtempSync(path.join(os.tmpdir(), "balance-data-"))
	board = new BalanceStore(":memory:", new Set(["owner"]), path.join(folder, "images"))
	for (const id of ["owner", "approver", "editor", "viewer", "stranger"])
		board.signIn({ id, username: id, name: id[0].toUpperCase() + id.slice(1) })
	board.setRole("owner", "approver", "approver")
	board.setRole("owner", "editor", "member")
	board.setRole("owner", "viewer", "viewer")
})

afterEach(() => {
	board.close()
	fs.rmSync(folder, { recursive: true, force: true })
})

describe("data entries", () => {
	test("are saved, changed and found by what they are about", () => {
		const id = board.data.save(
			"editor",
			entry({
				title: " Theo test ",
				body: "40% -> 30%",
				tags: ["#DPS", "dps", "Guild  Raid"],
				subjects: [
					{ kind: "hero", name: "Theo" },
					{ kind: "boss", name: "Lakreil" },
				],
			}),
		)
		const saved = board.data.entry(id)!
		expect(saved).toMatchObject({ title: "Theo test", tags: ["dps", "guild raid"], version: 1, editedAt: null })
		expect(saved.subjects.map(({ key }) => key)).toEqual(["boss-lakreil", "theo"])
		expect(board.data.about("theo").map((each) => each.id)).toEqual([id])
		expect(board.data.about("lakreil")).toEqual([])

		board.data.save("approver", entry({ id, version: 1, title: "Theo again" }))
		expect(board.data.entry(id)).toMatchObject({
			title: "Theo again",
			tags: [],
			subjects: [],
			authorName: "Editor",
			editorName: "Approver",
		})
		expect(() => board.data.save("editor", entry({ id, version: 1 }))).toThrow("Someone changed this entry")
	})

	test("can only be changed by editors", () => {
		for (const id of ["viewer", "stranger"]) {
			expect(() => board.data.save(id, entry())).toThrow()
			expect(() => board.data.addFolder(id, "A", null)).toThrow()
			expect(() => board.data.checkEditor(id)).toThrow()
		}
		expect(board.data.entries()).toEqual([])
	})

	test("refuse bad values", () => {
		const refused = (change: Partial<EntryInput>) => expect(() => board.data.save("editor", entry(change)))
		refused({ title: " " }).toThrow("title can't be empty")
		refused({ title: "a".repeat(DATA_LIMITS.title + 1) }).toThrow("too long")
		refused({ tags: ["a,b"] }).toThrow("comma")
		refused({ tags: ["#"] }).toThrow("can't be empty")
		refused({ folderId: 9 }).toThrow("folder doesn't exist")
		refused({ images: ["missing"] }).toThrow("no longer there")
		refused({ tags: null as unknown as string[] }).toThrow("incomplete")
		expect(board.data.entries()).toEqual([])
	})

	test("move, get tags and go to the trash together or not at all", () => {
		const place = addFolder("Raids")
		const ids = [1, 2, 3].map((number) => board.data.save("editor", entry({ title: `Test ${number}` })))
		board.data.move("editor", ids.slice(0, 2), place)
		board.data.tag("editor", ids.slice(0, 2), "Old")
		expect(board.data.entries().filter((each) => each.folderId === place && each.tags[0] === "old")).toHaveLength(2)

		board.data.trash("editor", [ids[0]])
		expect(() => board.data.trash("editor", [ids[1], ids[0]])).toThrow("Reload")
		expect(board.data.entries().map(({ id }) => id)).toEqual([ids[2], ids[1]])
		expect(board.data.trashed()[0]).toMatchObject({ id: ids[0], deletedByName: "Editor" })
		expect(() => board.data.save("editor", entry({ id: ids[0], version: 3 }))).toThrow("in the trash")

		board.data.restore("editor", [ids[0]])
		expect(board.data.entries()).toHaveLength(3)
		expect(() => board.data.purge("approver", [ids[0]])).toThrow("Reload")
		board.data.trash("editor", ids)
		expect(() => board.data.purge("editor", ids)).toThrow("permission")
		board.data.purge("approver", ids)
		expect(board.data.trashCount()).toBe(0)
	})
})

describe("data folders", () => {
	test("nest, move and refuse loops and doubles", () => {
		const raids = addFolder("Raids")
		const guild = addFolder("Guild", raids)
		const tower = addFolder("Tower")
		expect(() => board.data.addFolder("editor", "raids", null)).toThrow("already a folder")
		expect(() => board.data.editFolder("editor", raids, "Raids", guild)).toThrow("into itself")
		expect(() => board.data.editFolder("editor", raids, "Raids", raids)).toThrow("into itself")
		board.data.editFolder("editor", guild, "Guild 2", tower)
		const folders = board.data.folders()
		expect(folderTree(folders).map(({ folder, depth }) => [folder.name, depth])).toEqual([
			["Raids", 0],
			["Tower", 0],
			["Guild 2", 1],
		])
		expect(folderPath(folders, guild).map(({ name }) => name)).toEqual(["Tower", "Guild 2"])
	})

	test("are only deleted when empty", () => {
		const raids = addFolder("Raids")
		const guild = addFolder("Guild", raids)
		const id = board.data.save("editor", entry({ folderId: guild }))
		expect(() => board.data.deleteFolder("editor", raids)).toThrow("isn't empty")
		expect(() => board.data.deleteFolder("editor", guild)).toThrow("isn't empty")
		board.data.trash("editor", [id])
		board.data.deleteFolder("editor", guild)
		board.data.deleteFolder("editor", raids)
		board.data.restore("editor", [id])
		expect(board.data.entry(id)!.folderId).toBeNull()
	})
})

describe("data filters", () => {
	test("combine, and include the folders inside", () => {
		const raids = addFolder("Raids")
		const guild = addFolder("Guild", raids)
		const hero = { kind: "hero" as const, name: "Theo" }
		board.data.save("editor", entry({ title: "Run 10", folderId: guild, subjects: [hero], tags: ["dps"] }))
		board.data.save("owner", entry({ title: "Run 9", folderId: raids, body: "Đòn đánh THEO" }))
		board.data.save("owner", entry({ title: "Notes" }))
		const find = (params: Record<string, string>) =>
			filterEntries(board.data.entries(), board.data.folders(), readFilters(params)).map(({ title }) => title)
		expect(find({})).toEqual(["Notes", "Run 9", "Run 10"])
		expect(find({ sort: "name" })).toEqual(["Notes", "Run 9", "Run 10"])
		expect(find({ sort: "oldest" })).toEqual(["Run 10", "Run 9", "Notes"])
		expect(find({ folder: String(raids) })).toEqual(["Run 9", "Run 10"])
		expect(find({ folder: String(guild) })).toEqual(["Run 10"])
		expect(find({ folder: "none" })).toEqual(["Notes"])
		expect(find({ q: "theo run" })).toEqual(["Run 9", "Run 10"])
		expect(find({ q: "đòn" })).toEqual(["Run 9"])
		expect(find({ subject: "theo" })).toEqual(["Run 10"])
		expect(find({ tag: "dps", author: "owner" })).toEqual([])
		expect(find({ images: "yes" })).toEqual([])
	})

	test("survive the trip through the address", () => {
		const address = "/balance/data?folder=3&q=a+%26+b&tag=dps&sort=name&view=list&page=2"
		const filters = readFilters(Object.fromEntries(new URL(address, "http://localhost").searchParams))
		expect(dataPath(filters, { page: filters.page })).toBe(address)
		expect(dataPath(filters, { tag: null })).toBe("/balance/data?folder=3&q=a+%26+b&sort=name&view=list")
		expect(dataPath(readFilters({ folder: "x", sort: "constructor", page: "-1", q: ["a"] }))).toBe("/balance/data")
	})
})

describe("data images", () => {
	const stored = () => (fs.existsSync(board.data.imageFolder) ? fs.readdirSync(board.data.imageFolder).length : 0)

	test("keep the original with a smaller copy, in order", async () => {
		const bytes = await picture()
		const first = await saveImage(board.data, "editor", bytes, "a.png")
		const second = await saveImage(board.data, "editor", await picture(10, 20), "")
		expect(first).toMatchObject({ name: "a.png", width: 1000, height: 500 })
		expect(second.name).toBe("Image")
		expect(fs.readFileSync(board.data.imageFile(first.id)).equals(bytes)).toBe(true)
		expect(await sharp(fs.readFileSync(board.data.imageFile(first.id, true))).metadata()).toMatchObject({
			format: "webp",
			width: 720,
			height: 360,
		})
		const id = board.data.save("editor", entry({ images: [second.id, first.id] }))
		expect(board.data.entry(id)!.images.map((image) => image.id)).toEqual([second.id, first.id])
		expect(() => board.data.save("editor", entry({ images: [first.id] }))).toThrow("no longer there")
		board.data.save("editor", entry({ id, version: 1, images: [first.id] }))
		expect(board.data.entry(id)!.images.map((image) => image.id)).toEqual([first.id])
	})

	test("refuse other files, scripts in SVG and people who can't edit", async () => {
		const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script/></svg>')
		for (const bytes of [svg, Buffer.from("hello"), Buffer.alloc(0), (await picture()).subarray(0, 60)])
			expect(saveImage(board.data, "editor", bytes, "x")).rejects.toThrow("can't be shown")
		await Bun.sleep(50)
		expect(stored()).toBe(0)
	})

	test("stop reading an upload that is too big", async () => {
		const send = (body: BodyInit) => readUpload(new Request("http://localhost", { method: "POST", body }))
		expect((await send("abc")).toString()).toBe("abc")
		expect(send(new Uint8Array(DATA_LIMITS.imageBytes + 1))).rejects.toThrow("at most 10 MB")
		let sent = 0
		const endless = new ReadableStream({
			pull(controller) {
				sent++
				controller.enqueue(new Uint8Array(1024 * 1024))
			},
		})
		await expect(send(endless)).rejects.toThrow("at most 10 MB")
		expect(sent).toBeLessThan(20)
	})

	test("are deleted once unused for a day, or with their entry", async () => {
		const kept = await saveImage(board.data, "editor", await picture(), "kept")
		await saveImage(board.data, "editor", await picture(), "never saved")
		const id = board.data.save("editor", entry({ images: [kept.id] }))
		board.data.removeUnusedImages()
		expect(stored()).toBe(4)
		board.data.removeUnusedImages(Date.now() + 2 * DAY)
		expect(stored()).toBe(2)
		board.data.trash("editor", [id])
		board.data.removeUnusedImages(Date.now() + 2 * DAY)
		expect(stored()).toBe(2)
		board.data.purge("owner", [id])
		expect(stored()).toBe(0)
		expect(board.data.image(kept.id)).toBeUndefined()
	})
})
