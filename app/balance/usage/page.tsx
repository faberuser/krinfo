import { X } from "lucide-react"
import Link from "next/link"
import { Portrait, Time } from "@/app/balance/components/display"
import Nothing from "@/app/balance/components/nothing"
import Shell from "@/app/balance/components/shell"
import ContentTable from "@/app/balance/usage/components/content-table"
import HeroBuild from "@/app/balance/usage/components/hero-build"
import HeroPlayers, { HeroStars } from "@/app/balance/usage/components/hero-players"
import HeroTable from "@/app/balance/usage/components/hero-table"
import UsageFilters from "@/app/balance/usage/components/usage-filters"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { heroClasses } from "@/lib/balance/names"
import { requireMember } from "@/lib/balance/session"
import { readUsage, type Usage, type UsageContent } from "@/lib/balance/usage"
import {
	contentGroup,
	filterHeroes,
	formatScore,
	readUsageView,
	sortHeroes,
	sortOptions,
	sortRows,
	usagePath,
	type UsageView,
} from "@/lib/balance/usage-view"

interface UsagePageProps {
	searchParams: Promise<Record<string, string | string[] | undefined>>
}

function Detail({ usage, view, content }: { usage: Usage; view: UsageView; content?: UsageContent }) {
	const name = view.hero!
	const overall = usage.heroes.find(({ hero }) => hero === name)!
	const row = content?.heroes.find(({ hero }) => hero === name)
	// PvP matches keep no gear, so they show how the hero is built now.
	const kept = content && content.measure !== "wins"
	const here = kept ? row?.build : null
	const build = here ?? overall.build
	// Those who fought here, even when they are too few for a summary of their builds.
	const list = (content ? row?.list : overall.list) ?? []
	const text = here
		? `As ${here.players} players brought them to ${content!.title}`
		: `As worn now by ${overall.built} players with them at level ${usage.minLevel} T${usage.minTranscend}`
	return (
		<Card className="gap-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
			<CardHeader>
				<div className="flex items-start gap-3">
					<Portrait kind="hero" name={name} size={48} />
					<div className="min-w-0 flex-1">
						<CardTitle>
							<h2>{name}</h2>
						</CardTitle>
						<CardDescription>{text}</CardDescription>
					</div>
					<Button asChild size="icon" variant="ghost">
						<Link href={usagePath({ ...view, hero: null })} scroll={false} aria-label="Close">
							<X />
						</Link>
					</Button>
				</div>
			</CardHeader>
			<CardContent className="space-y-4">
				{kept && !here && (
					<p className="text-sm text-muted-foreground">
						Fewer than {usage.minPlayers} players brought them to {content.title}, too few to show those
						builds.
					</p>
				)}
				<HeroPlayers
					list={list}
					names={usage.players}
					content={content}
					soul={!content || list.some(({ sw }) => sw !== undefined)}
				/>
				{build ? (
					<>
						<HeroStars list={here ? list : overall.list} />
						<HeroBuild build={build} />
					</>
				) : (
					<p className="text-sm text-muted-foreground">Too few players built this hero.</p>
				)}
			</CardContent>
		</Card>
	)
}

function Teams({ content }: { content: UsageContent }) {
	// Teams of one are heroes left alone in a run, not a choice.
	const teams = content.teams.filter(({ heroes }) => heroes.length > 1)
	if (!teams.length) return null
	return (
		<section className="space-y-2">
			<h2 className="font-semibold">Same team, several players</h2>
			<ul className="space-y-2">
				{teams.map(({ heroes, players }) => (
					<li key={heroes.join()} className="flex flex-wrap items-center gap-2 text-sm">
						{heroes.map((hero) => (
							<span key={hero} title={hero}>
								<Portrait kind="hero" name={hero} size={32} />
								<span className="sr-only">{hero}</span>
							</span>
						))}
						<span className="text-muted-foreground">{players} players</span>
					</li>
				))}
			</ul>
		</section>
	)
}

/** The PvE contents that have battles, which decide who counts as used. */
function recordedNames({ contents }: Usage): string {
	const names = contents.filter(({ measure, players }) => measure !== "wins" && players).map(({ title }) => title)
	return new Intl.ListFormat("en", { type: "conjunction" }).format(names)
}

function summary(usage: Usage, content?: UsageContent): string {
	const { windowDays } = usage
	if (!content)
		return `Heroes of the ${usage.activePlayers} players seen in the last ${windowDays} days. Level ${usage.minLevel} T${usage.minTranscend} counts players who have the hero at level ${usage.minLevel} and Transcended to T${usage.minTranscend}. PvE content recorded so far: ${recordedNames(usage)}. Open a hero to see who has them.`
	if (content.measure === "wins")
		return `The newest team of ${content.players} players. Win rates are from the attacker's side, often against teams the game controls, so compare heroes with each other rather than with 50%.`
	if (content.measure === "clears")
		return `The newest clear of each of ${content.players} players in the last ${windowDays} days, or their newest try. The clear rate counts all their battles there.`
	return `The best battle of each of ${content.players} players in the last ${windowDays} days, without banned accounts. Half of them scored ${formatScore(content.measure, content.medianScore ?? 0)} or more. A hero's score is their team's, so strong players' favourites score high.`
}

export default async function UsagePage({ searchParams }: UsagePageProps) {
	const params = await searchParams
	const asked = new URLSearchParams(
		Object.entries(params).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : [])),
	)
	const user = await requireMember(asked.size ? `/balance/usage?${asked}` : "/balance/usage")
	const usage = readUsage()
	const view = readUsageView(usage, params)
	const content = usage?.contents.find(({ key }) => key === view.content)
	const classes = await heroClasses()
	const rows = sortRows(filterHeroes(content?.heroes ?? [], view, classes), view)
	const heroes = usage ? sortHeroes(filterHeroes(usage.heroes, view, classes), view, usage.minPlayers) : []
	const shown = content ? rows.length : heroes.length
	return (
		<Shell
			user={user}
			active="/balance/usage"
			path={usagePath(view)}
			title="Usage"
			description={
				usage ? (
					<>
						Which heroes players use, how they are built and how much went into them. Game data from{" "}
						<Time at={usage.generatedAt * 1000} />.
					</>
				) : (
					"Which heroes players use, how they are built and how much went into them."
				)
			}
		>
			{!usage ? (
				<Nothing text="No game data yet. The server's export goes in this site's data folder as usage.json." />
			) : (
				<>
					<UsageFilters
						view={view}
						contents={usage.contents.map((one) => ({
							value: one.key,
							label: one.title,
							group: contentGroup(one),
							detail: one.players ? `${one.players} players` : "no data yet",
						}))}
						sorts={sortOptions(content).map(([value, label]) => ({ value, label }))}
						shown={shown}
						total={(content ?? usage).heroes.length}
					/>
					{content && !content.players ? (
						<Nothing
							text={`No teams for ${content.title} yet. The game didn't keep them, so they show here once the server records battles.`}
						/>
					) : (
						<div
							className={
								view.hero ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]" : undefined
							}
						>
							{view.hero && (
								<div className="lg:order-2 lg:h-full">
									<Detail usage={usage} view={view} content={content} />
								</div>
							)}
							<div className="min-w-0 space-y-4">
								<p className="text-sm text-muted-foreground">{summary(usage, content)}</p>
								{!shown ? (
									<Nothing text="No heroes match these filters." />
								) : content ? (
									<>
										<ContentTable content={content} rows={rows} view={view} />
										<Teams content={content} />
									</>
								) : (
									<HeroTable usage={usage} rows={heroes} view={view} />
								)}
							</div>
						</div>
					)}
				</>
			)}
		</Shell>
	)
}
