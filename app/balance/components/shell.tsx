import { Plus } from "lucide-react"
import Link from "next/link"
import CopyButton from "@/app/balance/components/copy-button"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { signOutAction } from "@/lib/balance/actions"
import { balanceConfig } from "@/lib/balance/config"
import { balanceStore } from "@/lib/balance/session"
import { canEdit } from "@/lib/balance/status"
import { ROLE_LABELS, type BalanceUser } from "@/lib/balance/types"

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
		{ href: "/balance/data", label: "Data", count: 0 },
		{ href: "/balance/tools", label: "Tools", count: 0 },
		{ href: "/balance/meter", label: "Meter", count: 0 },
		{ href: "/balance/usage", label: "Usage", count: 0 },
		...(user.role === "owner" ? [{ href: "/balance/members", label: "Members", count: requests }] : []),
	]
	return (
		<div className="space-y-6 pb-12">
			<div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
				<nav aria-label="Balance board" className="flex flex-wrap items-center gap-1">
					{links.map((link) => (
						<Button
							key={link.href}
							asChild
							size="sm"
							variant={active === link.href ? "secondary" : "ghost"}
						>
							<Link href={link.href} aria-current={active === link.href ? "page" : undefined}>
								{link.label}
								{link.count > 0 && (
									<Badge className="bg-amber-500 text-black">
										{link.count}
										<span className="sr-only"> waiting</span>
									</Badge>
								)}
							</Link>
						</Button>
					))}
					{active !== "/balance/new" && canEdit(user) && (
						<Button asChild size="sm" className="ml-2">
							<Link href="/balance/new">
								<Plus />
								Propose changes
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
