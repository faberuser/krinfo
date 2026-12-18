import { CircleAlert, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { cn } from "@/lib/utils"

interface NoticeProps {
	/** An error is announced at once. A warning is part of the page. */
	kind: "error" | "warning"
	title?: string
	children: React.ReactNode
	className?: string
}

export default function Notice({ kind, title, children, className }: NoticeProps) {
	const error = kind === "error"
	return (
		<Alert
			role={error ? "alert" : "note"}
			variant={error ? "destructive" : "default"}
			className={cn(!error && "border-amber-500/50 bg-amber-500/10", className)}
		>
			{error ? <CircleAlert /> : <TriangleAlert />}
			{title && <AlertTitle className="line-clamp-none">{title}</AlertTitle>}
			<AlertDescription className={cn(!error && !title && "text-foreground")}>{children}</AlertDescription>
		</Alert>
	)
}
