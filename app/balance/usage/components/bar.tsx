import { cn } from "@/lib/utils"

/** Blue is everyone, orange the best quarter, on every bar of the page. */
export const SERIES = {
	all: "bg-[#257de0] dark:bg-[#338ced]",
	top: "bg-[#f47230] dark:bg-[#e76624]",
}

const percent = (value: number) => `${value < 10 && value % 1 ? value.toFixed(1) : Math.round(value)}%`

/** A share from 0 to 100 and the players it stands for, written out beside its bar. The title says what it counts. */
export default function Bar({
	share,
	count,
	title,
	series = "all",
}: {
	share: number
	count: number
	title: string
	series?: "all" | "top"
}) {
	return (
		<div className="flex items-center gap-2" title={title}>
			<div className="h-2 min-w-12 flex-1 rounded-r bg-muted">
				<div className={cn("h-full rounded-r", SERIES[series])} style={{ width: `${Math.min(100, share)}%` }} />
			</div>
			<span className="w-20 shrink-0 text-right text-xs tabular-nums">
				{count} <span className="text-muted-foreground">({percent(share)})</span>
			</span>
		</div>
	)
}
