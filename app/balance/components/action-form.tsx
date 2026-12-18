"use client"

import { useState, useTransition, type FormEvent, type ReactNode } from "react"
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import type { ActionState } from "@/lib/balance/actions"

/** A dialog shown before the action runs. */
export interface Ask {
	title: string
	description: string
	confirm: string
	/** Also ask for a text, sent as the form field `reason`. */
	reason?: string
}

interface ActionFormProps {
	action: (form: FormData) => Promise<ActionState>
	children: ReactNode
	fields?: Record<string, string>
	className?: string
	ask?: Ask
	/** Empty the form after it was saved. */
	reset?: boolean
}

/** A form for one balance action. What was typed stays in place when the action is refused. */
export default function ActionForm({ action, children, fields, className, ask, reset }: ActionFormProps) {
	const [pending, startTransition] = useTransition()
	const [error, setError] = useState<string>()
	const [waiting, setWaiting] = useState<FormData | null>(null)
	const [reason, setReason] = useState("")

	function run(data: FormData, form?: HTMLFormElement) {
		startTransition(async () => {
			try {
				const result = await action(data)
				setError(result.error)
				if (result.error) return
				setWaiting(null)
				setReason("")
				if (reset) form?.reset()
			} catch {
				setError("The site couldn't be reached. Reload the page and try again.")
			}
		})
	}

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const form = event.currentTarget
		const data = new FormData(form, (event.nativeEvent as SubmitEvent).submitter)
		setError(undefined)
		if (ask) setWaiting(data)
		else run(data, form)
	}

	function confirm() {
		if (!waiting) return
		if (ask?.reason) waiting.set("reason", reason)
		run(waiting)
	}

	const message = error && (
		<p role="alert" className="mt-2 text-sm text-destructive">
			{error}
		</p>
	)

	return (
		<>
			<form onSubmit={submit}>
				{Object.entries(fields ?? {}).map(([name, value]) => (
					<input key={name} type="hidden" name={name} value={value} />
				))}
				<fieldset disabled={pending} className={className}>
					{children}
				</fieldset>
				{!waiting && message}
			</form>
			{ask && (
				<AlertDialog open={waiting !== null} onOpenChange={(open) => !open && !pending && setWaiting(null)}>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>{ask.title}</AlertDialogTitle>
							<AlertDialogDescription>{ask.description}</AlertDialogDescription>
						</AlertDialogHeader>
						{ask.reason && (
							<textarea
								value={reason}
								onChange={(event) => setReason(event.target.value)}
								aria-label={ask.reason}
								placeholder={ask.reason}
								rows={4}
								maxLength={4000}
								className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
							/>
						)}
						{message}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
							<Button
								type="button"
								onClick={confirm}
								disabled={pending || Boolean(ask.reason && !reason.trim())}
							>
								{ask.confirm}
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</>
	)
}
