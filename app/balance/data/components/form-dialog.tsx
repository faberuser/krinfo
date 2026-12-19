"use client"

import { useState, type ReactNode } from "react"
import ActionForm from "@/app/balance/components/action-form"
import { Button } from "@/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog"
import type { ActionState } from "@/lib/balance/actions"

interface FormDialogProps {
	/** The button that opens it. */
	trigger: ReactNode
	title: string
	description: string
	confirm: string
	action: (form: FormData) => Promise<ActionState>
	fields: Record<string, string>
	onDone?: () => void
	children: ReactNode
}

/** A short form in a dialog, which closes once it was saved. */
export default function FormDialog({
	trigger,
	title,
	description,
	confirm,
	action,
	fields,
	onDone,
	children,
}: FormDialogProps) {
	const [open, setOpen] = useState(false)
	function done() {
		setOpen(false)
		onDone?.()
	}
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>{description}</DialogDescription>
				</DialogHeader>
				<ActionForm action={action} fields={fields} onDone={done} className="space-y-4">
					{children}
					<DialogFooter>
						<Button>{confirm}</Button>
					</DialogFooter>
				</ActionForm>
			</DialogContent>
		</Dialog>
	)
}
