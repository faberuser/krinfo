import { Plus } from "lucide-react"
import Link from "next/link"
import CopyButton from "@/app/balance/components/copy-button"
import { Button } from "@/components/ui/button"
import { signOutAction } from "@/lib/balance/actions"
import { balanceConfig } from "@/lib/balance/config"
import { balanceStore } from "@/lib/balance/session"
import { ROLE_LABELS, type BalanceUser } from "@/lib/balance/types"
import { cn } from "@/lib/utils"

interface ShellProps {
	user: BalanceUser
	active?: string
	/** Set on pages worth sending to someone: shows a button that copies their full address. */
	path?: string
	title: React.ReactNode
	description?: React.ReactNode
	children: React.ReactNode
}

export default function Shell({ user, active, path, title, description, children }: ShellProps) {
	const requests = user.role === "owner" ? balanceStore().people(user.id).requests.length : 0
	const links = [
		{ href: "/balance", label: "Board", count: 0 },
		{ href: "/balance/rounds", label: "Rounds", count: 0 },
		...(user.role === "owner" ? [{ href: "/balance/members", label: "Members", count: requests }] : []),
	]
	return (
		<div className="space-y-6 pb-12">
			<div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
				<nav aria-label="Balance board" className="flex flex-wrap items-center gap-1">
					{links.map((link) => (
						<Link
							key={link.href}
							href={link.href}
							aria-current={active === link.href ? "page" : undefined}
							className={cn(
								"flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium hover:bg-accent",
								active === link.href ? "bg-accent" : "text-muted-foreground",
							)}
						>
							{link.label}
							{link.count > 0 && (
								<span className="rounded-full bg-amber-500 px-1.5 text-xs text-black">
									{link.count}
									<span className="sr-only"> waiting</span>
								</span>
							)}
						</Link>
					))}
					{active !== "/balance/new" && (
						<Button asChild size="sm" className="ml-2">
							<Link href="/balance/new">
								<Plus />
								New round
							</Link>
						</Button>
					)}
				</nav>
				<form action={signOutAction} className="flex items-center gap-2 text-sm">
					<span>
						{user.name} <span className="text-muted-foreground">{ROLE_LABELS[user.role!]}</span>
					</span>
					<Button variant="ghost" size="sm" className="text-muted-foreground">
						Sign out
					</Button>
				</form>
			</div>
			<header className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0 space-y-1">
					<h1 className="text-2xl font-bold">{title}</h1>
					{description && <p className="text-sm text-muted-foreground">{description}</p>}
				</div>
				{path && <CopyButton text={`${balanceConfig()!.siteUrl}${path}`}>Copy link</CopyButton>}
			</header>
			{children}
		</div>
	)
}
