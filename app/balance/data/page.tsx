import { Plus } from "lucide-react"
import Link from "next/link"
import Nothing from "@/app/balance/components/nothing"
import Shell from "@/app/balance/components/shell"
import EntryList from "@/app/balance/data/components/entry-list"
import EntrySummary from "@/app/balance/data/components/entry-summary"
import FilterBar from "@/app/balance/data/components/filter-bar"
import FolderControls from "@/app/balance/data/components/folder-controls"
import FolderTree from "@/app/balance/data/components/folder-tree"
import { Button } from "@/components/ui/button"
import { dataPath, filterEntries, folderPath, readFilters } from "@/lib/balance/data"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { KIND_SUFFIX, canEdit } from "@/lib/balance/status"

const PER_PAGE = 48

interface DataPageProps {
	searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function DataPage({ searchParams }: DataPageProps) {
	const filters = readFilters(await searchParams)
	const user = await requireMember(dataPath(filters, { page: filters.page }))
	const store = balanceStore()
	const folders = store.data.folders()
	const entries = store.data.entries()
	const editor = canEdit(user)

	const path = typeof filters.folder === "number" ? folderPath(folders, filters.folder) : []
	const current = path.at(-1) ?? null
	// A folder that was deleted since the link was made.
	if (typeof filters.folder === "number" && !current) filters.folder = null

	const found = filterEntries(entries, folders, filters)
	const pages = Math.max(1, Math.ceil(found.length / PER_PAGE))
	const page = Math.min(filters.page, pages)
	const shown = found.slice((page - 1) * PER_PAGE, page * PER_PAGE)

	const subjects = new Map(
		entries.flatMap((entry) =>
			entry.subjects.map(({ key, kind, name }) => [key, `${name}${KIND_SUFFIX[kind]}`] as const),
		),
	)
	if (filters.subject && !subjects.has(filters.subject))
		subjects.set(filters.subject, store.target(filters.subject)?.name ?? filters.subject)
	const tags = new Map(entries.flatMap((entry) => entry.tags.map((tag) => [tag, `#${tag}`] as const)))
	if (filters.tag) tags.set(filters.tag, `#${filters.tag}`)
	const authors = new Map(entries.map((entry) => [entry.authorId, entry.authorName]))
	if (filters.author && !authors.has(filters.author)) authors.set(filters.author, "Unknown author")
	const options = (from: Map<string, string>) =>
		[...from].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))

	const add = new URLSearchParams({
		...(current && { folder: String(current.id) }),
		...(filters.subject && { subject: filters.subject }),
	})
	const addButton = editor && (
		<Button asChild size="sm">
			<Link href={add.size ? `/balance/data/new?${add}` : "/balance/data/new"}>
				<Plus />
				Add entry
			</Link>
		</Button>
	)
	const empty =
		!!current &&
		!folders.some(({ parentId }) => parentId === current.id) &&
		!entries.some(({ folderId }) => folderId === current.id)

	return (
		<Shell
			user={user}
			active="/balance/data"
			title="Data"
			description="Test results, screenshots and notes behind the balance changes."
		>
			<div className="grid items-start gap-6 lg:grid-cols-[15rem_1fr]">
				<aside className="space-y-2 lg:sticky lg:top-4">
					<FolderTree
						folders={folders}
						entries={entries}
						filters={filters}
						trashed={store.data.trashCount()}
					/>
					{editor && <FolderControls key={current?.id} folders={folders} current={current} empty={empty} />}
				</aside>
				<div className="min-w-0 space-y-4">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h2 className="min-w-0 font-semibold break-words">
							{path.length
								? path.map(({ id, name }, index) => (
										<span key={id}>
											{index > 0 && <span className="text-muted-foreground"> / </span>}
											{id === current?.id ? (
												name
											) : (
												<Link
													href={dataPath(filters, { folder: id })}
													className="text-muted-foreground hover:underline"
												>
													{name}
												</Link>
											)}
										</span>
									))
								: filters.folder === "none"
									? "Not in a folder"
									: "All entries"}{" "}
							<span className="font-normal text-muted-foreground">{found.length}</span>
						</h2>
						{addButton}
					</div>
					{entries.length > 0 && (
						<FilterBar
							filters={filters}
							subjects={options(subjects)}
							tags={options(tags)}
							authors={options(authors)}
						/>
					)}
					{shown.length > 0 ? (
						<EntryList
							view={filters.view}
							folders={folders}
							canEdit={editor}
							items={shown.map((entry) => ({
								id: entry.id,
								title: entry.title,
								content: <EntrySummary entry={entry} folders={folders} view={filters.view} />,
							}))}
						/>
					) : (
						<Nothing
							text={
								!entries.length
									? "Nothing has been added yet. Entries can have text, images or both."
									: empty
										? "This folder is empty."
										: "No entries match these filters."
							}
						/>
					)}
					{pages > 1 && (
						<nav aria-label="Pages" className="flex items-center justify-center gap-3 text-sm">
							{page > 1 && (
								<Button asChild size="sm" variant="outline">
									<Link href={dataPath(filters, { page: page - 1 })}>Previous</Link>
								</Button>
							)}
							<span>
								Page {page} of {pages}
							</span>
							{page < pages && (
								<Button asChild size="sm" variant="outline">
									<Link href={dataPath(filters, { page: page + 1 })}>Next</Link>
								</Button>
							)}
						</nav>
					)}
				</div>
			</div>
		</Shell>
	)
}
