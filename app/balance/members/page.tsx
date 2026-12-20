import ActionForm from "@/app/balance/components/action-form"
import { Time } from "@/app/balance/components/display"
import Disclosure from "@/app/balance/components/disclosure"
import Notice from "@/app/balance/components/notice"
import RoleSelect from "@/app/balance/members/role-select"
import Shell from "@/app/balance/components/shell"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import {
	setNoticeChannelAction,
	setPingsAction,
	setRequiredApprovalsAction,
	setRoleAction,
	setSignInAction,
} from "@/lib/balance/actions"
import { balanceConfig } from "@/lib/balance/config"
import { balanceStore, requireOwner } from "@/lib/balance/session"
import { GIVEN_ROLES, ROLE_LABELS, type BalanceUser } from "@/lib/balance/types"
import { cn } from "@/lib/utils"

const CAN = {
	owner: "Approves, can override approval, marks servers and manages the team",
	approver: "Proposes, comments, tests and approves",
	member: "Proposes, comments and tests",
	viewer: "Can only read",
}

function Panel({
	title,
	description,
	highlight,
	children,
}: {
	title: string
	description: string
	highlight?: boolean
	children: React.ReactNode
}) {
	return (
		<Card className={cn("gap-4", highlight && "border-amber-500/60")}>
			<CardHeader>
				<CardTitle>
					<h2>{title}</h2>
				</CardTitle>
				<CardDescription>{description}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-3">{children}</CardContent>
		</Card>
	)
}

function Person({ person, children }: { person: BalanceUser; children?: React.ReactNode }) {
	return (
		<Item asChild className="gap-3 px-0 py-3">
			<li>
				<ItemMedia>
					<Avatar aria-hidden="true" size="lg">
						<AvatarFallback>{[...person.name][0]?.toUpperCase()}</AvatarFallback>
					</Avatar>
				</ItemMedia>
				<ItemContent className="min-w-40">
					<ItemTitle className="flex-wrap">
						{person.name}
						<span className="text-sm font-normal text-muted-foreground">@{person.username}</span>
						{person.role === "owner" && <Badge variant="secondary">{ROLE_LABELS.owner}</Badge>}
						{person.role && !person.pings && <Badge variant="outline">Pings off</Badge>}
					</ItemTitle>
					<ItemDescription>{person.role ? CAN[person.role] : `Discord ID ${person.id}`}</ItemDescription>
				</ItemContent>
				{children && <ItemActions className="flex-wrap">{children}</ItemActions>}
			</li>
		</Item>
	)
}

function AddButtons({ person, children }: { person: BalanceUser; children?: React.ReactNode }) {
	return (
		<div className="flex flex-wrap gap-2">
			<ActionForm action={setRoleAction} fields={{ userId: person.id }} className="flex flex-wrap gap-2">
				{GIVEN_ROLES.map((role) => (
					<Button key={role} size="sm" variant="outline" name="role" value={role} title={CAN[role]}>
						{`Add as ${ROLE_LABELS[role].toLowerCase()}`}
					</Button>
				))}
			</ActionForm>
			{children}
		</div>
	)
}

export default async function MembersPage() {
	const user = await requireOwner("/balance/members")
	const store = balanceStore()
	const { team, requests, declined } = store.people(user.id)
	const server = store.signInServer()
	const role = store.signInRole()
	const required = store.requiredApprovals()
	const discord = store.noticeStatus()
	const config = balanceConfig()!
	const botKey = config.botKey
	const reviewers = team.filter((person) => person.role === "owner" || person.role === "approver").length
	return (
		<Shell
			user={user}
			active="/balance/members"
			title="Members"
			description="Who can use the board and who can approve. Changes apply right away."
		>
			<div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
				<div className="space-y-6">
					<Panel
						title="Access requests"
						description="People who signed in with Discord and want to join."
						highlight={requests.length > 0}
					>
						{requests.length === 0 && (
							<div className="space-y-1 text-sm">
								<p>Nobody is waiting.</p>
								<p className="text-muted-foreground">
									{server ? (
										<>
											To add someone, send them{" "}
											<code className="break-all text-foreground">{`${config.siteUrl}/balance`}</code>
											{role
												? ". With the required role, they join as an editor when they sign in."
												: ". They show up here after signing in with Discord."}
										</>
									) : (
										"To add people, first set your Discord server under Who can sign in."
									)}
								</p>
							</div>
						)}
						<ul className="divide-y">
							{requests.map((person) => (
								<Person key={person.id} person={person}>
									<AddButtons person={person}>
										<ActionForm action={setRoleAction} fields={{ userId: person.id, role: "" }}>
											<Button size="sm" variant="ghost">
												Decline
											</Button>
										</ActionForm>
									</AddButtons>
								</Person>
							))}
						</ul>
						{declined.length > 0 && (
							<Disclosure title={`Declined or removed (${declined.length})`}>
								<ul className="divide-y">
									{declined.map((person) => (
										<Person key={person.id} person={person}>
											<AddButtons person={person} />
										</Person>
									))}
								</ul>
							</Disclosure>
						)}
					</Panel>

					<Panel title="Team" description="Owners are set in the server's configuration, not here.">
						<ul className="divide-y">
							{team.map((person) => (
								<Person key={person.id} person={person}>
									<ActionForm action={setPingsAction} fields={{ userId: person.id }}>
										<Button
											size="sm"
											variant="ghost"
											name="pings"
											value={person.pings ? "off" : "on"}
											title="Whether the Discord bot may ping them"
										>
											{person.pings ? "Turn pings off" : "Turn pings on"}
										</Button>
									</ActionForm>
									{person.role && person.role !== "owner" && (
										<div className="flex flex-wrap gap-2">
											<RoleSelect userId={person.id} name={person.name} role={person.role} />
											<ActionForm
												action={setRoleAction}
												fields={{ userId: person.id, role: "" }}
												ask={{
													title: `Remove ${person.name} from the team?`,
													description:
														"They lose access right away. Their proposals and comments stay. You can add them back later.",
													confirm: "Remove",
												}}
											>
												<Button size="sm" variant="ghost">
													Remove
												</Button>
											</ActionForm>
										</div>
									)}
								</Person>
							))}
						</ul>
					</Panel>
				</div>

				<div className="space-y-6">
					<Panel
						title="Who can sign in"
						description={
							role
								? "People with this role in this Discord server. They join as editors."
								: "Only members of this Discord server."
						}
						highlight={!server}
					>
						<ActionForm action={setSignInAction} className="space-y-3">
							<div className="space-y-1.5">
								<Label htmlFor="sign-in-server">Server ID</Label>
								<Input
									key={server}
									id="sign-in-server"
									name="server"
									required
									inputMode="numeric"
									defaultValue={server ?? ""}
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="sign-in-role">Required role ID (optional)</Label>
								<p className="text-sm text-muted-foreground">
									Everyone with this role becomes an editor when they sign in, without your approval.
								</p>
								<Input
									key={role}
									id="sign-in-role"
									name="role"
									inputMode="numeric"
									defaultValue={role ?? ""}
									placeholder="Empty: everyone in the server"
								/>
							</div>
							<Button variant="outline">Save</Button>
						</ActionForm>
						{!server && <Notice kind="warning">No server is set, so only owners can sign in.</Notice>}
						<p className="text-sm text-muted-foreground">
							To get an ID, turn on Developer Mode in Discord&apos;s settings. Right-click your server and
							choose Copy Server ID, or right-click a role in Server Settings and choose Copy Role ID.
						</p>
						{server && (
							<p className="text-sm text-muted-foreground">
								{role
									? "People you declined or removed stay out, and people you gave another role keep it. "
									: "Without a required role, people can only ask for access: you add each person yourself. "}
								This is checked when they sign in, so if someone leaves the server or loses the role
								later, remove them from the team too.
							</p>
						)}
					</Panel>

					<Panel
						title="Discord posts"
						description="The bot posts new changes here and pings who is needed."
						highlight={Boolean(discord.channel && (!botKey || !discord.online || discord.error))}
					>
						<ActionForm action={setNoticeChannelAction} className="flex gap-2">
							<Input
								key={discord.channel}
								name="channel"
								inputMode="numeric"
								defaultValue={discord.channel ?? ""}
								placeholder="Channel ID"
								aria-label="Discord channel ID"
							/>
							<Button variant="outline">Save</Button>
						</ActionForm>
						<p className="text-sm">
							{!botKey ? (
								"The bot can't connect yet: set the same BALANCE_BOT_KEY for this site and the bot."
							) : !discord.seenAt ? (
								"The bot hasn't connected yet."
							) : discord.online ? (
								"The bot is connected."
							) : (
								<>
									The bot isn&apos;t answering. Last seen <Time at={discord.seenAt} />.
								</>
							)}
						</p>
						{discord.error && <Notice kind="warning">{discord.error}</Notice>}
						<p className="text-sm text-muted-foreground">
							Pick a private channel: everyone who can see it can read the changes. Leave it empty to stop
							the posts. Voting from Discord needs the same role as here.
						</p>
					</Panel>

					<Panel
						title="Approvals needed"
						description="How many people must approve a change: once before it's built, and again after testing."
					>
						<ActionForm action={setRequiredApprovalsAction} className="flex gap-2">
							<Input
								key={required}
								type="number"
								name="count"
								min={1}
								max={20}
								required
								defaultValue={required}
								aria-label="Approvals needed"
								className="w-20"
							/>
							<Button variant="outline">Save</Button>
						</ActionForm>
						{reviewers < required && (
							<Notice kind="warning">
								{`Only ${reviewers} can approve, counting owners, so no change can reach ${required}. Add an approver or lower the number.`}
							</Notice>
						)}
						<p className="text-sm text-muted-foreground">
							Approvers and owners can approve their own revisions, which counts as one approval. Changes
							that are already approved stay approved.
						</p>
					</Panel>
				</div>
			</div>
		</Shell>
	)
}
