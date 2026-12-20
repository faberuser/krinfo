"use client"

import { useState, useTransition, type FormEvent } from "react"
import ImageField, { addFiles, uploadProblem, useFileDrop, type Shot } from "@/app/balance/components/image-field"
import Notice from "@/app/balance/components/notice"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { commentAction } from "@/lib/balance/actions"
import { LIMITS } from "@/lib/balance/parse"
import { cn } from "@/lib/utils"

/** Comment on a proposal with text, images or both. */
export default function CommentForm({ target }: { target: string }) {
	const [text, setText] = useState("")
	const [shots, setShots] = useState<Shot[]>([])
	const [error, setError] = useState<string>()
	const [pending, startTransition] = useTransition()
	const { dropping, handlers } = useFileDrop((files) => void addFiles(files, setShots))
	const problem = uploadProblem(shots)

	function submit(event: FormEvent) {
		event.preventDefault()
		startTransition(async () => {
			try {
				const images = shots.flatMap(({ id }) => id ?? [])
				const result = await commentAction(target, text, images)
				setError(result.error)
				if (result.error) return
				setText("")
				setShots([])
			} catch {
				setError("The site couldn't be reached. Your comment is still here, so try again.")
			}
		})
	}

	return (
		<form onSubmit={submit} {...handlers}>
			<fieldset
				disabled={pending}
				className={cn("space-y-2 rounded-md", dropping && "outline-2 outline-offset-4 outline-primary")}
			>
				<Textarea
					name="text"
					value={text}
					onChange={(event) => setText(event.target.value)}
					maxLength={LIMITS.comment}
					rows={3}
					placeholder="Write a comment"
					aria-label="Comment"
				/>
				<ImageField shots={shots} setShots={setShots} compact />
				{error && <Notice kind="error">{error}</Notice>}
				<div className="flex flex-wrap items-center gap-3">
					<Button size="sm" disabled={pending || problem !== null || (!text.trim() && !shots.length)}>
						{pending ? "Adding" : "Add comment"}
					</Button>
					<p role="status" className="text-sm text-muted-foreground">
						{problem}
					</p>
				</div>
			</fieldset>
		</form>
	)
}
