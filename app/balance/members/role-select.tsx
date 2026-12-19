"use client"

import { useOptimistic, useState, useTransition } from "react"
import Notice from "@/app/balance/components/notice"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { setRoleAction } from "@/lib/balance/actions"
import { GIVEN_ROLES, ROLE_LABELS, type GivenRole } from "@/lib/balance/types"

/** Changes what someone on the team may do, as soon as a role is picked. */
export default function RoleSelect({ userId, name, role }: { userId: string; name: string; role: GivenRole }) {
	const [pending, startTransition] = useTransition()
	const [shown, setShown] = useOptimistic(role)
	const [error, setError] = useState<string>()

	function change(next: string) {
		startTransition(async () => {
			setShown(next as GivenRole)
			const data = new FormData()
			data.set("userId", userId)
			data.set("role", next)
			try {
				setError((await setRoleAction(data)).error)
			} catch {
				setError("The site couldn't be reached. Reload the page and try again.")
			}
		})
	}

	return (
		<div>
			<Select value={shown} onValueChange={change} disabled={pending}>
				<SelectTrigger size="sm" aria-label={`Role of ${name}`}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{GIVEN_ROLES.map((each) => (
						<SelectItem key={each} value={each}>
							{ROLE_LABELS[each]}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			{error && (
				<Notice kind="error" className="mt-2">
					{error}
				</Notice>
			)}
		</div>
	)
}
