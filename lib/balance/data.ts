import type { TargetKind } from "@/lib/balance/parse"

export const DATA_LIMITS = {
	title: 120,
	body: 20_000,
	tag: 30,
	tags: 20,
	subjects: 20,
	images: 30,
	commentImages: 10,
	folder: 60,
	imageBytes: 10 * 1024 * 1024,
}

export interface DataFolder {
	id: number
	parentId: number | null
	name: string
}

/** A hero, boss, artifact or other item an entry is about. The key is the same as its proposal's. */
export interface DataSubject {
	key: string
	kind: TargetKind
	name: string
}

export interface DataImage {
	id: string
	name: string
	width: number
	height: number
}

export interface DataEntry {
	id: number
	folderId: number | null
	title: string
	body: string
	/** Goes up with every change, so nobody overwrites an edit they haven't seen. */
	version: number
	authorId: string
	authorName: string
	createdAt: number
	editedAt: number | null
	editorName: string | null
	deletedAt: number | null
	deletedByName: string | null
	tags: string[]
	subjects: DataSubject[]
	images: DataImage[]
}

/** What the form sends. Without an ID it makes a new entry. */
export interface EntryInput {
	id: number | null
	version: number
	title: string
	body: string
	folderId: number | null
	tags: string[]
	subjects: { kind: TargetKind; name: string }[]
	/** IDs of uploaded images, in order. */
	images: string[]
}

export const imageUrl = (id: string, small = false) => `/api/balance/images/${id}${small ? "-small" : ""}`

export const cleanTag = (tag: string) => tag.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim().toLowerCase()

const byName = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" })

/** Every folder under its parent, in the order a tree shows them. */
export function folderTree(folders: DataFolder[]): { folder: DataFolder; depth: number }[] {
	const children = Map.groupBy(folders, (folder) => folder.parentId)
	const walk = (parent: number | null, depth: number): { folder: DataFolder; depth: number }[] =>
		(children.get(parent) ?? [])
			.sort((a, b) => byName(a.name, b.name))
			.flatMap((folder) => [{ folder, depth }, ...walk(folder.id, depth + 1)])
	return walk(null, 0)
}

/** A folder with everything inside it. */
export function folderScope(folders: DataFolder[], id: number): Set<number> {
	const scope = new Set([id])
	// Sets also visit what is added while looping.
	for (const parent of scope) for (const folder of folders) if (folder.parentId === parent) scope.add(folder.id)
	return scope
}

/** From the top folder down to this one. */
export function folderPath(folders: DataFolder[], id: number | null): DataFolder[] {
	const path: DataFolder[] = []
	let folder = folders.find((each) => each.id === id)
	while (folder) {
		path.unshift(folder)
		const { parentId } = folder
		folder = folders.find((each) => each.id === parentId)
	}
	return path
}

export const SORTS = { newest: "Newest", edited: "Last edited", oldest: "Oldest", name: "Name" } as const
export type Sort = keyof typeof SORTS

export interface DataFilters {
	/** "none" is for entries outside any folder. */
	folder: number | "none" | null
	q: string
	tag: string | null
	subject: string | null
	author: string | null
	images: "yes" | "no" | null
	sort: Sort
	view: "grid" | "list"
	page: number
}

export function readFilters(params: Record<string, string | string[] | undefined>): DataFilters {
	const one = (name: string) => {
		const value = params[name]
		return typeof value === "string" && value.length <= 200 ? value : ""
	}
	const whole = (value: string) => (/^[1-9]\d{0,8}$/.test(value) ? Number(value) : null)
	const images = one("images")
	const sort = one("sort")
	return {
		folder: one("folder") === "none" ? "none" : whole(one("folder")),
		q: one("q").trim(),
		tag: one("tag") || null,
		subject: one("subject") || null,
		author: one("author") || null,
		images: images === "yes" || images === "no" ? images : null,
		sort: Object.hasOwn(SORTS, sort) ? (sort as Sort) : "newest",
		view: one("view") === "list" ? "list" : "grid",
		page: whole(one("page")) ?? 1,
	}
}

/** The address of the Data tab with these filters. Changing a filter starts again at page 1. */
export function dataPath(filters: Partial<DataFilters>, change: Partial<DataFilters> = {}): string {
	const { page, ...rest } = { ...filters, page: 1, ...change }
	const query = new URLSearchParams()
	for (const [name, value] of Object.entries(rest)) {
		const usual = (name === "sort" && value === "newest") || (name === "view" && value === "grid")
		if (value && !usual) query.set(name, String(value))
	}
	if (page > 1) query.set("page", String(page))
	return query.size ? `/balance/data?${query}` : "/balance/data"
}

/** Entries that match every filter, sorted. Each searched word may be anywhere in an entry. */
export function filterEntries(entries: DataEntry[], folders: DataFolder[], filters: DataFilters): DataEntry[] {
	const scope = typeof filters.folder === "number" ? folderScope(folders, filters.folder) : null
	const words = filters.q.toLowerCase().split(/\s+/).filter(Boolean)
	const found = entries.filter((entry) => {
		if (filters.folder === "none" && entry.folderId !== null) return false
		if (scope && (entry.folderId === null || !scope.has(entry.folderId))) return false
		if (filters.tag && !entry.tags.includes(filters.tag)) return false
		if (filters.subject && !entry.subjects.some((subject) => subject.key === filters.subject)) return false
		if (filters.author && entry.authorId !== filters.author) return false
		if (filters.images && (filters.images === "yes") !== entry.images.length > 0) return false
		if (!words.length) return true
		const text = [entry.title, entry.body, ...entry.tags, ...entry.subjects.map((subject) => subject.name)]
			.join("\n")
			.toLowerCase()
		return words.every((word) => text.includes(word))
	})
	const edited = (entry: DataEntry) => entry.editedAt ?? entry.createdAt
	const order: Record<Sort, (a: DataEntry, b: DataEntry) => number> = {
		newest: (a, b) => b.createdAt - a.createdAt || b.id - a.id,
		oldest: (a, b) => a.createdAt - b.createdAt || a.id - b.id,
		edited: (a, b) => edited(b) - edited(a) || b.id - a.id,
		name: (a, b) => byName(a.title, b.title) || a.id - b.id,
	}
	return found.sort(order[filters.sort])
}
