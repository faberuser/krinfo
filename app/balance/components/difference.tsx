import ChangeText from "@/app/balance/components/change-text"
import { diffRevisions } from "@/lib/balance/revision-diff"
import type { RevisionView } from "@/lib/balance/types"
import { cn } from "@/lib/utils"

const MARKS = {
	same: { sign: "", label: "", className: "text-muted-foreground" },
	changed: { sign: "~", label: "Changed: ", className: "bg-accent/50" },
	added: { sign: "+", label: "Added: ", className: "bg-green-500/15" },
	removed: { sign: "−", label: "Removed: ", className: "bg-red-500/15" },
}

/** What a revision changed. A rewritten one shows the earlier text instead, since the two have little in common. */
export default function Difference({ from, to }: { from: RevisionView; to: RevisionView }) {
	const lines = diffRevisions(from.body, to.body)
	if (!lines)
		return (
			<div className="space-y-3">
				<p className="text-sm text-muted-foreground">
					{`r${to.number} is a new text rather than an edit. This is what r${from.number} said:`}
				</p>
				<ChangeText text={from.body} />
			</div>
		)
	if (lines.every((line) => line.kind === "same"))
		return <p className="text-sm text-muted-foreground">Only the note or the spacing changed.</p>
	return (
		<ul className="space-y-1 text-sm leading-relaxed">
			{lines.map((line, index) => {
				const { sign, label, className } = MARKS[line.kind]
				return (
					<li key={index} className={cn("flex gap-2 rounded px-2 py-0.5", className)}>
						<span aria-hidden="true" className="w-3 shrink-0 text-center font-mono text-muted-foreground">
							{sign}
						</span>
						<span className="min-w-0 break-words">
							{label && <span className="sr-only">{label}</span>}
							{line.kind !== "changed"
								? line.text
								: line.parts.map((part, at) =>
										part.kind === "same" ? (
											part.text
										) : part.kind === "added" ? (
											<ins key={at} className="rounded bg-green-500/25 px-0.5 no-underline">
												{part.text}
											</ins>
										) : (
											<del key={at} className="mr-1 rounded bg-red-500/25 px-0.5">
												{part.text}
											</del>
										),
									)}
						</span>
					</li>
				)
			})}
		</ul>
	)
}
