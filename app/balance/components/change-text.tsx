import { Fragment } from "react"
import { cn } from "@/lib/utils"

const TAGS: [RegExp, string][] = [
	[/^\[(new|add)/i, "bg-green-500/15 text-green-800 dark:text-green-300"],
	[/^\[remov/i, "bg-red-500/15 text-red-800 dark:text-red-300"],
	[/^\[(chang|revert|nerf|buff|adjust)/i, "bg-blue-500/15 text-blue-800 dark:text-blue-300"],
]

function inline(text: string) {
	return text.split(/(\[[^\]\n]+\]|\s*->\s*)/).map((part, index) => {
		if (part.trim() === "->")
			return (
				<span key={index} className="text-muted-foreground">
					{" → "}
				</span>
			)
		const tag = TAGS.find(([pattern]) => pattern.test(part))
		if (!tag) return <Fragment key={index}>{part}</Fragment>
		return (
			<span key={index} className={cn("rounded px-1.5 py-0.5 text-xs font-semibold", tag[1])}>
				{part.slice(1, -1)}
			</span>
		)
	})
}

/** A balance post made easier to scan: skill names stand out, and [NEW] or [REMOVE] get a colour. */
export default function ChangeText({ text, className }: { text: string; className?: string }) {
	return (
		<div className={cn("space-y-1.5 text-sm leading-relaxed break-words", className)}>
			{text.split("\n").map((line, index) => {
				if (!line.trim()) return <div key={index} className="h-1.5" />
				const label = /^\s*([^:[\]]{1,40}):(?=\s|$)(.*)$/.exec(line)
				return (
					<p key={index}>
						{label ? (
							<>
								<strong className="font-semibold">{label[1]}:</strong>
								{inline(label[2])}
							</>
						) : (
							inline(line)
						)}
					</p>
				)
			})}
		</div>
	)
}
