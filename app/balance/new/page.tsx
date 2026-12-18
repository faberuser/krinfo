import Shell from "@/app/balance/components/shell"
import RoundForm from "@/app/balance/new/round-form"
import { knownNames } from "@/lib/balance/names"
import { balanceStore, requireMember } from "@/lib/balance/session"

export default async function NewRoundPage() {
	const user = await requireMember("/balance/new")
	const store = balanceStore()
	const existing = Object.fromEntries(
		store.targets().map(({ key, number, stage, authorName }) => [key, { number, stage, authorName }]),
	)
	return (
		<Shell
			user={user}
			active="/balance/new"
			title="New round"
			description="Propose one or more balance changes for the team to review."
		>
			<RoundForm
				known={await knownNames()}
				existing={existing}
				suggestedTitle={`Round ${store.rounds().length + 1}`}
				required={store.requiredApprovals()}
			/>
		</Shell>
	)
}
