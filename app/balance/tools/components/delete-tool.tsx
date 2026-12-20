"use client"

import { useRouter } from "next/navigation"
import type { ReactNode } from "react"
import ActionForm from "@/app/balance/components/action-form"
import { Button } from "@/components/ui/button"
import { deleteToolAction } from "@/lib/balance/actions"

/** Deletes a post after asking, then goes back to the list. */
export default function DeleteTool({ id, children }: { id: number; children: ReactNode }) {
	const router = useRouter()
	return (
		<ActionForm
			action={deleteToolAction}
			fields={{ id: String(id) }}
			onDone={() => router.push("/balance/tools")}
			ask={{
				title: "Delete this tool?",
				description: "The post and its files are deleted for good. They can't be restored.",
				confirm: "Delete for good",
			}}
		>
			<Button size="sm" variant="outline">
				{children}
			</Button>
		</ActionForm>
	)
}
