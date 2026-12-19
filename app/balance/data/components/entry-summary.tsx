import { FileText, Images } from "lucide-react"
import Link from "next/link"
import { Time } from "@/app/balance/components/display"
import Image from "@/components/image"
import { Badge } from "@/components/ui/badge"
import { folderPath, imageUrl, type DataEntry, type DataFolder } from "@/lib/balance/data"
import { KIND_SUFFIX } from "@/lib/balance/status"

function Labels({ entry }: { entry: DataEntry }) {
	const names = entry.subjects.map(({ kind, name }) => `${name}${KIND_SUFFIX[kind]}`)
	const all = [
		...names.map((text) => ({ text, variant: "secondary" as const })),
		...entry.tags.map((tag) => ({ text: `#${tag}`, variant: "outline" as const })),
	]
	if (!all.length) return null
	return (
		<ul className="flex flex-wrap gap-1">
			{all.slice(0, 5).map(({ text, variant }) => (
				<li key={text}>
					<Badge variant={variant}>{text}</Badge>
				</li>
			))}
			{all.length > 5 && <li className="text-xs text-muted-foreground">+{all.length - 5}</li>}
		</ul>
	)
}

function Details({ entry, folders }: { entry: DataEntry; folders: DataFolder[] }) {
	const folder = folderPath(folders, entry.folderId)
		.map(({ name }) => name)
		.join(" / ")
	return (
		<p className="text-xs break-words text-muted-foreground">
			{entry.deletedAt !== null ? (
				<>
					Deleted by {entry.deletedByName}, <Time at={entry.deletedAt} />
				</>
			) : (
				<>
					{entry.authorName}, <Time at={entry.createdAt} />
				</>
			)}
			{folder && ` in ${folder}`}
		</p>
	)
}

interface EntrySummaryProps {
	entry: DataEntry
	folders: DataFolder[]
	view: "grid" | "list"
}

/** One entry in a grid or list. All of it is a link to the entry. */
export default function EntrySummary({ entry, folders, view }: EntrySummaryProps) {
	const [cover] = entry.images
	const count = entry.images.length
	const link = (
		<Link
			href={`/balance/data/${entry.id}`}
			className="font-medium break-words after:absolute after:inset-0 hover:underline"
		>
			{entry.title}
		</Link>
	)
	if (view === "list")
		return (
			<div className="relative flex items-center gap-4 px-4 py-3 hover:bg-accent/50">
				{cover ? (
					<Image
						src={imageUrl(cover.id, true)}
						alt=""
						loading="lazy"
						className="size-12 shrink-0 rounded-md border object-cover"
					/>
				) : (
					<span
						aria-hidden="true"
						className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted"
					>
						<FileText className="size-5 text-muted-foreground" />
					</span>
				)}
				<div className="min-w-0 flex-1 space-y-1">
					<h3>{link}</h3>
					<Details entry={entry} folders={folders} />
				</div>
				<div className="hidden max-w-[40%] md:block">
					<Labels entry={entry} />
				</div>
			</div>
		)
	return (
		<article className="relative flex h-full flex-col hover:bg-accent/50">
			{cover ? (
				<div className="relative border-b">
					<Image
						src={imageUrl(cover.id, true)}
						alt=""
						loading="lazy"
						className="aspect-video w-full bg-muted object-cover object-top"
					/>
					{count > 1 && (
						<Badge variant="secondary" className="absolute right-2 bottom-2">
							<Images />
							{count}
							<span className="sr-only"> images</span>
						</Badge>
					)}
				</div>
			) : entry.body ? (
				<p className="aspect-video overflow-hidden border-b bg-muted/40 p-3 pr-10 text-xs break-words whitespace-pre-wrap text-muted-foreground">
					{entry.body.slice(0, 600)}
				</p>
			) : (
				<div className="flex aspect-video items-center justify-center border-b bg-muted/40">
					<FileText aria-hidden="true" className="size-6 text-muted-foreground" />
				</div>
			)}
			<div className="flex flex-1 flex-col gap-2 p-3">
				<h3>{link}</h3>
				<Labels entry={entry} />
				<div className="mt-auto">
					<Details entry={entry} folders={folders} />
				</div>
			</div>
		</article>
	)
}
