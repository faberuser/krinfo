"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition, type FormEvent } from "react"
import { uploadProblem, useFileDrop } from "@/app/balance/components/image-field"
import Notice from "@/app/balance/components/notice"
import FileField, { addUploads, type Upload } from "@/app/balance/tools/components/file-field"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { saveToolAction } from "@/lib/balance/actions"
import { TOOL_LIMITS, type Tool } from "@/lib/balance/tools"
import { cn } from "@/lib/utils"

/** Change a post, or make a new one when there is none. */
export default function ToolForm({ tool }: { tool?: Tool }) {
	const router = useRouter()
	const [title, setTitle] = useState(tool?.title ?? "")
	const [body, setBody] = useState(tool?.body ?? "")
	const [uploads, setUploads] = useState<Upload[]>(
		(tool?.files ?? []).map(({ id, name, size }) => ({ key: id, id, name, size, progress: 100 })),
	)
	const [error, setError] = useState<string>()
	const [pending, startTransition] = useTransition()
	const { dropping, handlers } = useFileDrop((files) => void addUploads(files, setUploads))
	const problem = uploadProblem(uploads)

	function submit(event: FormEvent) {
		event.preventDefault()
		startTransition(async () => {
			try {
				const files = uploads.flatMap(({ id }) => id ?? [])
				const result = await saveToolAction({
					id: tool?.id ?? null,
					version: tool?.version ?? 0,
					title,
					body,
					files,
				})
				setError(result.error)
				if (result.id) router.push(`/balance/tools/${result.id}`)
			} catch {
				setError("The site couldn't be reached. Your text is still here, so try again.")
			}
		})
	}

	return (
		<form onSubmit={submit} {...handlers}>
			<Card className={cn(dropping && "border-primary bg-accent/40")}>
				<CardContent>
					<fieldset disabled={pending} className="space-y-5">
						<div className="space-y-2">
							<Label htmlFor="tool-title">Title</Label>
							<Input
								id="tool-title"
								value={title}
								onChange={(event) => setTitle(event.target.value)}
								required
								maxLength={TOOL_LIMITS.title}
								placeholder="Damage log reader 1.2"
								autoComplete="off"
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="tool-body">Description</Label>
							<Textarea
								id="tool-body"
								value={body}
								onChange={(event) => setBody(event.target.value)}
								maxLength={TOOL_LIMITS.body}
								placeholder="What it does and how to use it"
								className="min-h-40"
							/>
						</div>
						<div className="space-y-2">
							<p className="text-sm font-medium">Files</p>
							<FileField uploads={uploads} setUploads={setUploads} />
						</div>
						{error && <Notice kind="error">{error}</Notice>}
						<div className="flex flex-wrap items-center gap-2 border-t pt-5">
							<Button disabled={pending || problem !== null || !title.trim()}>
								{pending ? "Saving" : tool ? "Save changes" : "Post tool"}
							</Button>
							<Button asChild variant="ghost">
								<Link href={tool ? `/balance/tools/${tool.id}` : "/balance/tools"}>Cancel</Link>
							</Button>
							<p role="status" className="text-sm text-muted-foreground">
								{problem}
							</p>
						</div>
					</fieldset>
				</CardContent>
			</Card>
		</form>
	)
}
