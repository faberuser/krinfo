import { Files, Folder, FolderOpen, Inbox, Trash2, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
	dataPath,
	folderScope,
	folderTree,
	type DataEntry,
	type DataFilters,
	type DataFolder,
} from "@/lib/balance/data"

interface FolderTreeProps {
	folders: DataFolder[]
	entries: DataEntry[]
	/** Missing on the trash page. */
	filters?: DataFilters
	trashed: number
}

interface PlaceProps {
	href: string
	active: boolean
	icon: LucideIcon
	label: string
	count: number
	depth?: number
}

function Place({ href, active, icon: Icon, label, count, depth = 0 }: PlaceProps) {
	return (
		<li>
			<Button
				asChild
				size="sm"
				variant={active ? "secondary" : "ghost"}
				className="w-full justify-start"
				style={{ paddingLeft: `${0.625 + Math.min(depth, 6) * 0.875}rem` }}
			>
				<Link href={href} aria-current={active ? "page" : undefined}>
					<Icon className="text-muted-foreground" />
					<span className="truncate" title={label}>
						{label}
					</span>
					<span className="ml-auto text-muted-foreground">{count}</span>
				</Link>
			</Button>
		</li>
	)
}

/** All folders with how many entries are in them, including the folders inside. Other filters stay on. */
export default function FolderTree({ folders, entries, filters, trashed }: FolderTreeProps) {
	const current = filters?.folder
	const loose = entries.filter((entry) => entry.folderId === null).length
	return (
		<nav aria-label="Folders">
			<ul className="max-h-64 space-y-0.5 overflow-y-auto lg:max-h-none">
				<Place
					href={dataPath(filters ?? {}, { folder: null })}
					active={current === null}
					icon={Files}
					label="All entries"
					count={entries.length}
				/>
				{folderTree(folders).map(({ folder, depth }) => {
					const scope = folderScope(folders, folder.id)
					return (
						<Place
							key={folder.id}
							href={dataPath(filters ?? {}, { folder: folder.id })}
							active={current === folder.id}
							icon={current === folder.id ? FolderOpen : Folder}
							label={folder.name}
							count={entries.filter(({ folderId }) => folderId !== null && scope.has(folderId)).length}
							depth={depth}
						/>
					)
				})}
				{folders.length > 0 && (loose > 0 || current === "none") && (
					<Place
						href={dataPath(filters ?? {}, { folder: "none" })}
						active={current === "none"}
						icon={Inbox}
						label="Not in a folder"
						count={loose}
					/>
				)}
				{(trashed > 0 || !filters) && (
					<Place href="/balance/data/trash" active={!filters} icon={Trash2} label="Trash" count={trashed} />
				)}
			</ul>
		</nav>
	)
}
