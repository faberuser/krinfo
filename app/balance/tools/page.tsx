import { Plus } from "lucide-react"
import Link from "next/link"
import { Time } from "@/app/balance/components/display"
import Nothing from "@/app/balance/components/nothing"
import SearchForm from "@/app/balance/components/search-form"
import Shell from "@/app/balance/components/shell"
import FileList from "@/app/balance/tools/components/file-list"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { balanceStore, requireMember } from "@/lib/balance/session"
import { canEdit } from "@/lib/balance/status"
import { searchTools } from "@/lib/balance/tools"

export default async function ToolsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
	const { q: asked } = await searchParams
	const q = typeof asked === "string" ? asked.trim().slice(0, 200) : ""
	const user = await requireMember(q ? `/balance/tools?${new URLSearchParams({ q })}` : "/balance/tools")
	const tools = balanceStore().tools.list()
	const found = searchTools(tools, q)
	return (
		<Shell
			user={user}
			active="/balance/tools"
			title="Tools"
			description="Files for testing, such as scripts, builds and spreadsheets."
		>
			<div className="flex flex-wrap items-center gap-2">
				{tools.length > 0 && <SearchForm q={q} placeholder="Search titles, descriptions and file names" />}
				{canEdit(user) && (
					<Button asChild size="sm" className="ml-auto">
						<Link href="/balance/tools/new">
							<Plus />
							Post a tool
						</Link>
					</Button>
				)}
			</div>
			{found.length ? (
				<ul className="space-y-4">
					{found.map((tool) => (
						<li key={tool.id}>
							<Card className="gap-4">
								<CardHeader>
									<CardTitle>
										<h2 className="break-words">
											<Link href={`/balance/tools/${tool.id}`} className="hover:underline">
												{tool.title}
											</Link>
										</h2>
									</CardTitle>
									<CardDescription>
										{tool.authorName}, <Time at={tool.createdAt} />
										{tool.editedAt !== null && (
											<>
												. Edited <Time at={tool.editedAt} />
											</>
										)}
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-4 empty:hidden">
									{tool.body && (
										<p className="line-clamp-4 text-sm break-words whitespace-pre-wrap">
											{tool.body}
										</p>
									)}
									{tool.files.length > 0 && <FileList files={tool.files} />}
								</CardContent>
							</Card>
						</li>
					))}
				</ul>
			) : (
				<Nothing text={tools.length ? "No tools match this search." : "No tools have been posted yet."} />
			)}
		</Shell>
	)
}
