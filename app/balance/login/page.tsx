import { notFound, redirect } from "next/navigation"
import Notice from "@/app/balance/components/notice"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { signOutAction } from "@/lib/balance/actions"
import { balanceConfig } from "@/lib/balance/config"
import { returnPath, withReturn } from "@/lib/balance/return-path"
import { signedInUser } from "@/lib/balance/session"

interface LoginPageProps {
	searchParams: Promise<{ failed?: string; to?: string | string[] }>
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
	const user = await signedInUser()
	const config = balanceConfig()
	if (!config) notFound()
	const { failed, to } = await searchParams
	const path = returnPath(to)
	if (user?.role) redirect(path)
	return (
		<Card className="mx-auto mt-12 max-w-md">
			<CardHeader>
				<CardTitle>
					<h1>{!user ? "Balance board" : user.declined ? "No access" : "Waiting for access"}</h1>
				</CardTitle>
				<CardDescription>
					{!user
						? "Sign in with Discord. If you're new here, signing in also asks an owner to add you."
						: user.declined
							? `You're signed in as ${user.name}, but you're not on the balance team. Ask an owner if that's a mistake.`
							: `You're signed in as ${user.name}. An owner has to add you to the team before you can see the board. Reload this page after they do.`}
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-3">
				{failed && !user && (
					<Notice kind="error">
						{failed === "server"
							? "Only members of the team's Discord server can sign in. Join it, or try another Discord account."
							: failed === "role"
								? "You need a certain role in the team's Discord server. Ask an owner for it, then sign in again."
								: "Discord sign-in didn't finish. Try again."}
					</Notice>
				)}
				{user ? (
					<form action={signOutAction}>
						<Button variant="outline">Sign out</Button>
					</form>
				) : (
					// A plain link: this leaves the site, and must start on the address Discord returns to.
					<Button asChild>
						<a href={withReturn(`${config.siteUrl}/api/balance/login`, path)}>Sign in with Discord</a>
					</Button>
				)}
			</CardContent>
		</Card>
	)
}
