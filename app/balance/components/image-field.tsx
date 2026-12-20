"use client"

import { ArrowLeft, ArrowRight, CircleAlert, ImagePlus, X } from "lucide-react"
import { useRef, useState, type ClipboardEvent, type Dispatch, type DragEvent, type SetStateAction } from "react"
import Image from "@/components/image"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { DATA_LIMITS, imageUrl } from "@/lib/balance/data"
import { cn } from "@/lib/utils"

/** An image in the form: being uploaded, saved (with an ID) or refused (with an error). */
export interface Shot {
	key: string
	name: string
	id?: string
	error?: string
}

async function upload(file: File): Promise<Pick<Shot, "id" | "error">> {
	if (file.size > DATA_LIMITS.imageBytes)
		return { error: `Too big. The limit is ${DATA_LIMITS.imageBytes / 1024 / 1024} MB.` }
	try {
		const response = await fetch(`/api/balance/images?name=${encodeURIComponent(file.name.toWellFormed())}`, {
			method: "POST",
			headers: { "Content-Type": "application/octet-stream" },
			body: file,
		})
		const { id, error } = (await response.json()) as { id?: string; error?: string }
		return id ? { id } : { error: error ?? "It couldn't be uploaded." }
	} catch {
		return { error: "The site couldn't be reached." }
	}
}

/** Upload files one after another, showing each in the form from the start. */
export async function addFiles(files: File[], setShots: Dispatch<SetStateAction<Shot[]>>) {
	const added = files.map((file) => ({ file, key: crypto.randomUUID() }))
	setShots((shots) => [...shots, ...added.map(({ file, key }) => ({ key, name: file.name }))])
	for (const { file, key } of added) {
		const result = await upload(file)
		setShots((shots) => shots.map((shot) => (shot.key === key ? { ...shot, ...result } : shot)))
	}
}

/** Handlers for a form that takes pasted or dropped files anywhere in it. */
export function useFileDrop(add: (files: File[]) => void) {
	const [dropping, setDropping] = useState(false)
	const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files")
	return {
		dropping,
		handlers: {
			onPaste(event: ClipboardEvent) {
				const files = [...event.clipboardData.files]
				// Copied table cells come as text and as a picture of it. The text is what people want.
				if (!files.length || event.clipboardData.types.includes("text/plain")) return
				event.preventDefault()
				add(files)
			},
			onDragOver(event: DragEvent) {
				if (!hasFiles(event)) return
				event.preventDefault()
				setDropping(true)
			},
			onDragLeave(event: DragEvent) {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
			},
			onDrop(event: DragEvent) {
				setDropping(false)
				if (!hasFiles(event)) return
				event.preventDefault()
				add([...event.dataTransfer.files])
			},
		},
	}
}

/** Why a form with these can't be sent yet, or null when it can. */
export function uploadProblem(files: { id?: string; error?: string }[]): string | null {
	if (files.some((file) => !file.id && !file.error)) return "Uploading"
	const refused = files.filter((file) => file.error).length
	if (!refused) return null
	return `Remove the ${refused === 1 ? "one" : refused} that couldn't be uploaded.`
}

interface ImageFieldProps {
	shots: Shot[]
	setShots: Dispatch<SetStateAction<Shot[]>>
	/** A plain button instead of a box, for short forms. */
	compact?: boolean
}

export default function ImageField({ shots, setShots, compact }: ImageFieldProps) {
	const picker = useRef<HTMLInputElement>(null)

	function move(index: number, by: number) {
		const next = [...shots]
		;[next[index], next[index + by]] = [next[index + by], next[index]]
		setShots(next)
	}

	return (
		<div className="space-y-3">
			<div className={cn("flex flex-wrap items-center gap-3", !compact && "rounded-md border border-dashed p-4")}>
				<Button type="button" variant="outline" size="sm" onClick={() => picker.current?.click()}>
					<ImagePlus />
					{compact ? "Add images" : "Choose images"}
				</Button>
				<p className="text-sm text-muted-foreground">
					{compact
						? "Or paste or drop them here."
						: "Or paste a screenshot with Ctrl+V, or drop files anywhere on this form."}
				</p>
				<input
					ref={picker}
					type="file"
					multiple
					accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
					aria-label="Images"
					className="hidden"
					onChange={(event) => {
						void addFiles([...(event.target.files ?? [])], setShots)
						event.target.value = ""
					}}
				/>
			</div>
			{shots.length > 0 && (
				<ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
					{shots.map((shot, index) => (
						<li key={shot.key}>
							<Card className="gap-0 overflow-hidden py-0 shadow-none">
								<div className="relative flex aspect-video items-center justify-center bg-muted/40">
									{shot.id ? (
										<Image
											src={imageUrl(shot.id, true)}
											alt={shot.name}
											className="absolute inset-0 size-full object-contain"
										/>
									) : shot.error ? (
										<p
											role="alert"
											className="flex flex-col items-center gap-1 p-2 text-center text-xs text-destructive"
										>
											<CircleAlert aria-hidden="true" className="size-4" />
											{shot.error}
										</p>
									) : (
										<Spinner aria-label={`Uploading ${shot.name}`} />
									)}
								</div>
								<div className="flex items-center gap-1 border-t px-2 py-1">
									<span className="min-w-0 flex-1 truncate text-xs" title={shot.name}>
										{shot.name}
									</span>
									{index > 0 && (
										<Button
											type="button"
											size="icon"
											variant="ghost"
											className="size-7"
											aria-label={`Move ${shot.name} earlier`}
											onClick={() => move(index, -1)}
										>
											<ArrowLeft />
										</Button>
									)}
									{index < shots.length - 1 && (
										<Button
											type="button"
											size="icon"
											variant="ghost"
											className="size-7"
											aria-label={`Move ${shot.name} later`}
											onClick={() => move(index, 1)}
										>
											<ArrowRight />
										</Button>
									)}
									<Button
										type="button"
										size="icon"
										variant="ghost"
										className="size-7"
										aria-label={`Remove ${shot.name}`}
										onClick={() => setShots(shots.filter(({ key }) => key !== shot.key))}
									>
										<X />
									</Button>
								</div>
							</Card>
						</li>
					))}
				</ul>
			)}
		</div>
	)
}
