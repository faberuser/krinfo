import ActionForm from "@/app/balance/components/action-form"
import { Time } from "@/app/balance/components/display"
import Shell from "@/app/balance/components/shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
	setNoticeChannelAction,
	setPingsAction,
	setRequiredApprovalsAction,
	setRoleAction,
	setSignInServerAction,
} from "@/lib/balance/actions"
import { balanceConfig } from "@/lib/balance/config"
import { balanceStore, requireOwner } from "@/lib/balance/session"
import { ROLE_LABELS, type BalanceUser } from "@/lib/balance/types"
import { cn } from "@/lib/utils"

const CAN = {
	owner: "Approves, can override approval, marks servers and manages the team",
	approver: "Proposes, approves and tests",
	member: "Proposes and tests",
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
		<section className={cn("rounded-lg border bg-card p-4", highlight && "border-amber-500/60")}>
			<h2 className="font-semibold">{title}</h2>
			<p className="text-sm text-muted-foreground">{description}</p>
			<div className="pt-3">{children}</div>
		</section>
	)
}

function Person({ person, children }: { person: BalanceUser; children?: React.ReactNode }) {
	return (
		<li className="flex flex-wrap items-center gap-3 py-3">
			<span
				aria-hidden="true"
				className="flex size-9 items-center justify-center rounded-full bg-muted text-sm font-medium"
			>
				{[...person.name][0]?.toUpperCase()}
			</span>
			<div className="min-w-0 flex-1">
				<p className="flex flex-wrap items-center gap-2 font-medium">
					{person.name}
					<span className="text-sm font-normal text-muted-foreground">@{person.username}</span>
					{person.role && (
						<Badge variant={person.role === "member" ? "outline" : "secondary"}>
							{ROLE_LABELS[person.role]}
						</Badge>
					)}
					{person.role && !person.pings && <Badge variant="outline">Pings off</Badge>}
				</p>
				<p className="text-sm text-muted-foreground">
					{person.role ? CAN[person.role] : `Discord ID ${person.id}`}
				</p>
			</div>
			{children}
		</li>
	)
}

function AddButtons({ person, children }: { person: BalanceUser; children?: React.ReactNode }) {
	return (
		<div className="flex flex-wrap gap-2">
			<ActionForm action={setRoleAction} fields={{ userId: person.id }} className="flex flex-wrap gap-2">
				<Button size="sm" name="role" value="member">
					Add as member
				</Button>
				<Button size="sm" variant="outline" name="role" value="approver">
					Add as approver
				</Button>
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
	const required = store.requiredApprovals()
	const discord = store.noticeStatus()
	const botKey = balanceConfig()?.botKey
	const reviewers = team.filter((person) => person.role !== "member").length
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
						{requests.length === 0 && <p className="text-sm">Nobody is waiting.</p>}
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
							<details className="mt-3 text-sm">
								<summary className="cursor-pointer text-muted-foreground">
									{`Declined or removed (${declined.length})`}
								</summary>
								<ul className="divide-y">
									{declined.map((person) => (
										<Person key={person.id} person={person}>
											<AddButtons person={person} />
										</Person>
									))}
								</ul>
							</details>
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
									{person.role !== "owner" && (
										<div className="flex flex-wrap gap-2">
											<ActionForm action={setRoleAction} fields={{ userId: person.id }}>
												<Button
													size="sm"
													variant="outline"
													name="role"
													value={person.role === "approver" ? "member" : "approver"}
												>
													{person.role === "approver"
														? "Remove as approver"
														: "Make approver"}
												</Button>
											</ActionForm>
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
						description="Only members of this Discord server."
						highlight={!server}
					>
						<ActionForm action={setSignInServerAction} className="flex gap-2">
							<Input
								key={server}
								name="server"
								required
								inputMode="numeric"
								defaultValue={server ?? ""}
								placeholder="Server ID"
								aria-label="Discord server ID"
							/>
							<Button variant="outline">Save</Button>
						</ActionForm>
						{!server && (
							<p className="mt-3 text-sm text-amber-700 dark:text-amber-300">
								No server is set, so only owners can sign in.
							</p>
						)}
						<p className="mt-3 text-sm text-muted-foreground">
							To get the ID, turn on Developer Mode in Discord&apos;s settings, right-click your server
							and choose Copy Server ID.
						</p>
						{server && (
							<p className="mt-2 text-sm text-muted-foreground">
								This is checked when someone signs in. If they leave the server later, remove them from
								the team too.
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
						<p className="mt-3 text-sm">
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
						{discord.error && (
							<p className="mt-3 text-sm text-amber-700 dark:text-amber-300">{discord.error}</p>
						)}
						<p className="mt-3 text-sm text-muted-foreground">
							Pick a private channel: everyone who can see it can read the changes. Leave it empty to stop
							the posts. Voting from Discord needs the same role as here.
						</p>
					</Panel>

					<Panel title="Approvals needed" description="How many people must approve each change.">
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
						{reviewers - 1 < required && (
							<p className="mt-3 text-sm text-amber-700 dark:text-amber-300">
								{`Only ${reviewers} can approve, counting owners. If one of them writes a change, the others can't reach ${required}. Add an approver or lower the number.`}
							</p>
						)}
						<p className="mt-3 text-sm text-muted-foreground">
							Nobody can approve their own revision, except an owner using Override approval. Changes that
							are already approved stay approved.
						</p>
					</Panel>
				</div>
			</div>
		</Shell>
	)
}
