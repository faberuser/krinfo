"use client"

import { FileIcon, FilePlus, X } from "lucide-react"
import { useRef, type Dispatch, type SetStateAction } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { TOOL_LIMITS, fileSize } from "@/lib/balance/tools"

/** A file in the form: being uploaded, saved (with an ID) or refused (with an error). */
export interface Upload {
	key: string
	name: string
	size: number
	/** Percent sent so far. */
	progress: number
	id?: string
	error?: string
}

/** Uses XMLHttpRequest, because fetch can't report how much was sent. */
function upload(file: File, onProgress: (percent: number) => void): Promise<Pick<Upload, "id" | "error">> {
	if (file.size > TOOL_LIMITS.fileBytes)
		return Promise.resolve({ error: `Too big. The limit is ${fileSize(TOOL_LIMITS.fileBytes)}.` })
	return new Promise((resolve) => {
		const request = new XMLHttpRequest()
		const query = new URLSearchParams({ name: file.name.toWellFormed(), size: String(file.size) })
		request.open("POST", `/api/balance/files?${query}`)
		request.setRequestHeader("Content-Type", "application/octet-stream")
		request.upload.onprogress = ({ loaded, total }) => onProgress(Math.floor((loaded / total) * 100))
		request.onerror = () => resolve({ error: "It couldn't be read, or the site couldn't be reached." })
		request.onload = () => {
			try {
				const { id, error } = JSON.parse(request.responseText) as { id?: string; error?: string }
				resolve(id ? { id } : { error: error ?? "It couldn't be uploaded." })
			} catch {
				// Not from this site, but from a server in front of it.
				resolve({ error: request.status === 413 ? "Too big for the server." : "It couldn't be uploaded." })
			}
		}
		request.send(file)
	})
}

/** Upload files one after another, showing each in the form from the start. */
export async function addUploads(files: File[], setUploads: Dispatch<SetStateAction<Upload[]>>) {
	const added = files.map((file) => ({ file, key: crypto.randomUUID() }))
	const change = (key: string, values: Partial<Upload>) =>
		setUploads((uploads) => uploads.map((each) => (each.key === key ? { ...each, ...values } : each)))
	setUploads((uploads) => [
		...uploads,
		...added.map(({ file, key }) => ({ key, name: file.name, size: file.size, progress: 0 })),
	])
	for (const { file, key } of added) change(key, await upload(file, (progress) => change(key, { progress })))
}

interface FileFieldProps {
	uploads: Upload[]
	setUploads: Dispatch<SetStateAction<Upload[]>>
}

export default function FileField({ uploads, setUploads }: FileFieldProps) {
	const picker = useRef<HTMLInputElement>(null)
	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed p-4">
				<Button type="button" variant="outline" size="sm" onClick={() => picker.current?.click()}>
					<FilePlus />
					Choose files
				</Button>
				<p className="text-sm text-muted-foreground">
					Or drop them anywhere on this form. Any type, up to {fileSize(TOOL_LIMITS.fileBytes)} each. Zip a
					folder first.
				</p>
				<input
					ref={picker}
					type="file"
					multiple
					aria-label="Files"
					className="hidden"
					onChange={(event) => {
						void addUploads([...(event.target.files ?? [])], setUploads)
						event.target.value = ""
					}}
				/>
			</div>
			{uploads.length > 0 && (
				<Card className="gap-0 py-0 shadow-none">
					<ul className="divide-y">
						{uploads.map((file) => (
							<li key={file.key} className="flex items-center gap-3 px-3 py-2 text-sm">
								<FileIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
								<div className="min-w-0 flex-1 space-y-1">
									<p className="break-words">
										{file.name} <span className="text-muted-foreground">{fileSize(file.size)}</span>
									</p>
									{file.error ? (
										<p role="alert" className="text-destructive">
											{file.error}
										</p>
									) : (
										!file.id && (
											<Progress
												value={file.progress}
												aria-label={`Uploading ${file.name}`}
												className="h-1.5"
											/>
										)
									)}
								</div>
								<Button
									type="button"
									size="icon"
									variant="ghost"
									className="size-7"
									aria-label={`Remove ${file.name}`}
									onClick={() => setUploads(uploads.filter(({ key }) => key !== file.key))}
								>
									<X />
								</Button>
							</li>
						))}
					</ul>
				</Card>
			)}
		</div>
	)
}
