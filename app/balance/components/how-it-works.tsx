import Disclosure from "@/app/balance/components/disclosure"
import { Separator } from "@/components/ui/separator"

const STEPS = [
	[
		"Propose",
		"Write a change, or paste a Discord post with several. Each hero, boss, artifact or bugfix is its own item, starts at revision 1 (r1) and moves ahead without waiting for the others.",
	],
	[
		"Review",
		"Approvers approve it, or block it until it's changed. Comments never block anything. An edit makes a new revision (r2, r3), which needs approval again.",
	],
	["Implement", "With enough approvals, an owner builds it into the game and marks it as on the test server."],
	[
		"Test",
		"Anyone but viewers tries it and says whether it works or what's wrong. Problems and adjustments go back as a new revision.",
	],
	["Approve the release", "Approvers approve a second time, now that it's tested. A reported problem blocks this."],
	["Release", "It moves to staging for a final check, then live. One approval covers both."],
]

const ROLES = [
	["Viewer", "can only read"],
	["Editor", "proposes, comments, tests, and adds data and tools"],
	["Approver", "also approves or blocks changes, even on their own revisions"],
	["Owner", "also marks servers, manages the team and can override approval"],
]

export default function HowItWorks({ open = false }: { open?: boolean }) {
	return (
		<Disclosure title="How it works" defaultOpen={open} variant="outline" className="text-sm">
			<ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{STEPS.map(([title, text], index) => (
					<li key={title}>
						<p className="font-medium">
							{index + 1}. {title}
						</p>
						<p className="mt-1 text-muted-foreground">{text}</p>
					</li>
				))}
			</ol>
			<Separator className="my-4" />
			<ul className="space-y-1">
				{ROLES.map(([role, text]) => (
					<li key={role}>
						<span className="font-medium">{role}</span>{" "}
						<span className="text-muted-foreground">{text}.</span>
					</li>
				))}
			</ul>
		</Disclosure>
	)
}
