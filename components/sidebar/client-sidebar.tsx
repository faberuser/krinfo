"use client"

import { Text, GameLanguageScope } from "@/components/i18n/language-provider"
import LanguageSelector from "@/components/i18n/language-selector"
import {
	Sidebar,
	SidebarContent,
	SidebarGroup,
	SidebarGroupContent,
	SidebarMenu,
	SidebarMenuItem,
	SidebarMenuButton,
	SidebarHeader,
	SidebarFooter,
	SidebarTrigger,
	useSidebar,
} from "@/components/ui/sidebar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Home, Newspaper, UserRound, Amphora, ShieldHalf, Calculator, Users, Scale, Shirt } from "lucide-react"
// import { BarChart2 } from "lucide-react"
import Link from "next/link"
import { ModeToggle } from "@/components/theme-toggle"
import { usePathname, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import GlobalSearch from "@/components/sidebar/global-search"
import type { SearchData } from "@/lib/list-data"
import { useTheme } from "next-themes"
import { useEffect, useState } from "react"

// Menu items
export const items = [
	{ title: "Home", url: "/", icon: Home },
	{ title: "News", url: "/news", icon: Newspaper },
	{ title: "Heroes", url: "/heroes", icon: UserRound },
	{ title: "Costumes", url: "/costumes", icon: Shirt },
	{ title: "Artifacts", url: "/artifacts", icon: Amphora },
	{ title: "Bosses", url: "/bosses", icon: ShieldHalf },
	{ title: "Softcap", url: "/softcap", icon: Calculator },
	{ title: "Team Builder", url: "/team-builder", icon: Users },
	// { title: "Stats", url: "/stats", icon: BarChart2 },
]

// Only for people on the balance team, so it isn't part of `items`.
export const balanceItem = { title: "Balance", url: "/balance", icon: Scale }

interface ClientSidebarProps {
	searchData: SearchData
	showBalance: boolean
}

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""

export default function ClientSidebar({ searchData, showBalance }: ClientSidebarProps) {
	const pathname = usePathname()
	const router = useRouter()
	const { resolvedTheme } = useTheme()
	const [mounted, setMounted] = useState(false)
	const { state, isMobile } = useSidebar()
	const compactFooter = state === "collapsed" && !isMobile

	useEffect(() => {
		// Schedule the state update to avoid synchronous setState in effect
		const timer = setTimeout(() => setMounted(true), 0)
		return () => clearTimeout(timer)
	}, [])

	const githubSrc =
		mounted && resolvedTheme === "dark"
			? `${basePath}/images/GitHub_Invertocat_White.svg`
			: `${basePath}/images/GitHub_Invertocat_Black.svg`

	return (
		<Sidebar collapsible="icon">
			<SidebarHeader className={"px-4 py-2 border-b mt-1 " + (state === "collapsed" ? "p-2" : "")}>
				<div className="flex items-center justify-between gap-2">
					{state === "collapsed" ? null : (
						<Link href="/" className="flex items-center space-x-2 group-data-[collapsible=icon]:hidden">
							<span style={{ fontFamily: "var(--font-comfortaa)", fontWeight: 700 }} className="text-xl">
								<Text>krinfo</Text>
							</span>
						</Link>
					)}
					<SidebarTrigger />
				</div>
			</SidebarHeader>

			<SidebarContent className="gap-0">
				{/* Search Section */}
				<SidebarGroup>
					<SidebarGroupContent
						className={"px-2 mt-2 " + (state === "collapsed" ? "p-0 flex justify-center items-center" : "")}
					>
						<GameLanguageScope version="legacy">
							<GlobalSearch searchData={searchData} state={state} />
						</GameLanguageScope>
					</SidebarGroupContent>
				</SidebarGroup>

				{/* Navigation Menu */}
				<SidebarGroup className="py-0">
					<SidebarGroupContent>
						<SidebarMenu>
							{(showBalance ? [...items, balanceItem] : items).map((item) => {
								// These pages carry large data sets. Prefetch only after navigation intent.
								const prefetchOnIntent =
									item.url === "/stats" || item.url === "/team-builder" || item.url === "/costumes"
								const isActive =
									item.url === "/"
										? pathname === "/" // Home should only match exact "/"
										: pathname.startsWith(item.url)

								return (
									<SidebarMenuItem key={item.title}>
										<Tooltip>
											<TooltipTrigger asChild>
												<SidebarMenuButton asChild>
													<Link
														href={item.url}
														prefetch={prefetchOnIntent ? false : undefined}
														onMouseEnter={() => {
															if (prefetchOnIntent) router.prefetch(item.url)
														}}
														onFocus={() => {
															if (prefetchOnIntent) router.prefetch(item.url)
														}}
														className={`flex items-center space-x-2 pl-5 py-6 rounded-md transition-colors ${
															isActive
																? "bg-gray-200 dark:bg-gray-800"
																: "hover:bg-gray-100 dark:hover:bg-gray-700"
														}`}
													>
														<item.icon />
														<div className="text-lg">
															<Text>{item.title}</Text>
														</div>
													</Link>
												</SidebarMenuButton>
											</TooltipTrigger>
											<TooltipContent side="right" className="group-data-[state=expanded]:hidden">
												<Text>{item.title}</Text>
											</TooltipContent>
										</Tooltip>
									</SidebarMenuItem>
								)
							})}
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>
			</SidebarContent>

			<SidebarFooter
				className={
					compactFooter ? "py-2 items-center" : "px-5 py-4 border-t items-center gap-3"
				}
			>
				<div className={compactFooter ? "flex flex-col items-center gap-2" : "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2"}>
					<ModeToggle />
					<LanguageSelector compact={compactFooter} />
					<Link target="_blank" rel="noreferrer" href="https://github.com/faberuser/krinfo">
						<Button variant="outline" size="icon" className="bg-background">
							{mounted && (
								// eslint-disable-next-line @next/next/no-img-element
								<img src={githubSrc} alt="GitHub Logo" className="h-[1.2rem] w-[1.2rem]" />
							)}
							<div className="sr-only">
								<Text>GitHub</Text>
							</div>
						</Button>
					</Link>
				</div>
			</SidebarFooter>
		</Sidebar>
	)
}
