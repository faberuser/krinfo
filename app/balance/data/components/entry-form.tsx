"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition, type ClipboardEvent, type DragEvent, type FormEvent } from "react"
import Notice from "@/app/balance/components/notice"
import FolderSelect from "@/app/balance/data/components/folder-select"
import ImageField, { addFiles, type Shot } from "@/app/balance/data/components/image-field"
import { SubjectField, TagField } from "@/app/balance/data/components/label-fields"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { saveEntryAction } from "@/lib/balance/actions"
import { DATA_LIMITS, type DataEntry, type DataFolder, type DataSubject } from "@/lib/balance/data"
import { cn } from "@/lib/utils"

interface EntryFormProps {
	/** The entry to change. Without it, the form makes a new one. */
	entry?: DataEntry
	folders: DataFolder[]
	/** Chosen at the start for a new entry. */
	folderId?: number | null
	subjects?: DataSubject[]
	knownSubjects: DataSubject[]
	knownTags: string[]
	/** Where Cancel goes. */
	back: string
}

export default function EntryForm({
	entry,
	folders,
	folderId: startFolder = null,
	subjects: startSubjects = [],
	knownSubjects,
	knownTags,
	back,
}: EntryFormProps) {
	const router = useRouter()
	const [title, setTitle] = useState(entry?.title ?? "")
	const [body, setBody] = useState(entry?.body ?? "")
	const [folderId, setFolderId] = useState(entry ? entry.folderId : startFolder)
	const [tags, setTags] = useState(entry?.tags ?? [])
	const [subjects, setSubjects] = useState(entry?.subjects ?? startSubjects)
	const [shots, setShots] = useState<Shot[]>((entry?.images ?? []).map(({ id, name }) => ({ key: id, id, name })))
	const [error, setError] = useState<string>()
	const [dropping, setDropping] = useState(false)
	const [pending, startTransition] = useTransition()

	const uploading = shots.some((shot) => !shot.id && !shot.error)
	const refused = shots.filter((shot) => shot.error).length

	function paste(event: ClipboardEvent) {
		const files = [...event.clipboardData.files]
		// Copied table cells come as text and as a picture of it. The text is what people want.
		if (!files.length || event.clipboardData.types.includes("text/plain")) return
		event.preventDefault()
		void addFiles(files, setShots)
	}

	const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files")

	function drop(event: DragEvent) {
		setDropping(false)
		if (!hasFiles(event)) return
		event.preventDefault()
		void addFiles([...event.dataTransfer.files], setShots)
	}

	function submit(event: FormEvent) {
		event.preventDefault()
		startTransition(async () => {
			try {
				const result = await saveEntryAction({
					id: entry?.id ?? null,
					version: entry?.version ?? 0,
					title,
					body,
					folderId,
					tags,
					subjects: subjects.map(({ kind, name }) => ({ kind, name })),
					images: shots.flatMap(({ id }) => id ?? []),
				})
				setError(result.error)
				if (result.id) router.push(`/balance/data/${result.id}`)
			} catch {
				setError("The site couldn't be reached. Your text is still here, so try again.")
			}
		})
	}

	return (
		<form
			onSubmit={submit}
			onPaste={paste}
			onDragOver={(event) => {
				if (!hasFiles(event)) return
				event.preventDefault()
				setDropping(true)
			}}
			onDragLeave={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
			}}
			onDrop={drop}
		>
			<Card className={cn(dropping && "border-primary bg-accent/40")}>
				<CardContent>
					<fieldset disabled={pending} className="space-y-5">
						<div className="grid gap-5 md:grid-cols-[1fr_18rem]">
							<div className="space-y-2">
								<Label htmlFor="entry-title">Title</Label>
								<Input
									id="entry-title"
									value={title}
									onChange={(event) => setTitle(event.target.value)}
									required
									maxLength={DATA_LIMITS.title}
									placeholder="Theo S2 damage test, 5 stars"
									autoComplete="off"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="entry-folder">Folder</Label>
								<FolderSelect
									id="entry-folder"
									folders={folders}
									defaultValue={folderId}
									onChange={setFolderId}
								/>
							</div>
						</div>
						<div className="space-y-2">
							<Label htmlFor="entry-body">Text</Label>
							<Textarea
								id="entry-body"
								value={body}
								onChange={(event) => setBody(event.target.value)}
								maxLength={DATA_LIMITS.body}
								rows={Math.min(24, Math.max(8, body.split("\n").length + 2))}
								className="min-h-40"
							/>
						</div>
						<div className="space-y-2">
							<p className="text-sm font-medium">Images</p>
							<ImageField shots={shots} setShots={setShots} />
						</div>
						<div className="space-y-2">
							<p className="text-sm font-medium">About</p>
							<SubjectField known={knownSubjects} value={subjects} onChange={setSubjects} />
							<p className="text-sm text-muted-foreground">
								The entry also shows on the balance proposal of each hero or boss you add.
							</p>
						</div>
						<div className="space-y-2">
							<p className="text-sm font-medium">Tags</p>
							<TagField known={knownTags} value={tags} onChange={setTags} />
						</div>
						{error && <Notice kind="error">{error}</Notice>}
						<div className="flex flex-wrap items-center gap-2 border-t pt-5">
							<Button disabled={pending || uploading || refused > 0 || !title.trim()}>
								{pending ? "Saving" : entry ? "Save changes" : "Add entry"}
							</Button>
							<Button asChild variant="ghost">
								<Link href={back}>Cancel</Link>
							</Button>
							<p role="status" className="text-sm text-muted-foreground">
								{uploading
									? "Uploading images"
									: refused > 0 &&
										`Remove the ${refused === 1 ? "image" : `${refused} images`} that couldn't be uploaded.`}
							</p>
						</div>
					</fieldset>
				</CardContent>
			</Card>
		</form>
	)
}
