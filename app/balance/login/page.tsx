import { notFound, redirect } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { signOutAction } from "@/lib/balance/actions"
import { balanceConfig } from "@/lib/balance/config"
import { signedInUser } from "@/lib/balance/session"

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ failed?: string }> }) {
	const user = await signedInUser()
	const config = balanceConfig()
	if (!config) notFound()
	if (user?.role) redirect("/balance")
	const { failed } = await searchParams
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
					<p role="alert" className="text-sm text-destructive">
						{failed === "server"
							? "Only members of the team's Discord server can sign in. Join it, or try another Discord account."
							: "Discord sign-in didn't finish. Try again."}
					</p>
				)}
				{user ? (
					<form action={signOutAction}>
						<Button variant="outline">Sign out</Button>
					</form>
				) : (
					// A plain link: this leaves the site, and must start on the address Discord returns to.
					<Button asChild>
						<a href={`${config.siteUrl}/api/balance/login`}>Sign in with Discord</a>
					</Button>
				)}
			</CardContent>
		</Card>
	)
}
