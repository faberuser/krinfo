"use client"

import { useEffect, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import Fuse from "fuse.js"
import { Box, Image as ImageIcon, Shirt, UserRound } from "lucide-react"
import { Text, useLocalizedHeroes, useTranslation } from "@/components/i18n/language-provider"
import DataHeavyContent from "@/components/data-heavy-content"
import ImageZoomModal from "@/components/image-modal"
import { ListPageHeader, ListPageSearch, type ListSortType } from "@/components/list-page-header"
import Image from "@/components/next-image"
import { SearchableFilter } from "@/components/searchable-filter"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { usePreloadNearbyImages } from "@/hooks/use-preload-nearby-images"
import { COSTUME_CATEGORIES, TRAILING_CATEGORY_IDS, getCostumeCategories } from "@/lib/costume-categories"
import type { HeroData } from "@/model/Hero"
import type { Costume } from "@/model/Hero_Model"

// The 3D viewer is heavy, so only load it once someone opens it.
const ModelPreview = dynamic(() => import("@/app/costumes/model-preview"), {
	loading: () => (
		<div className="flex h-full items-center justify-center">
			<Spinner className="h-8 w-8" />
		</div>
	),
	ssr: false,
})

export interface CostumeHero extends Pick<HeroData, "id" | "aliases"> {
	profile: Pick<HeroData["profile"], "name" | "title">
	costumes: Costume[]
	/** Costume name to 3D model name; empty when models aren't installed. */
	models: Record<string, string>
}

interface CostumesClientProps {
	heroes: CostumeHero[]
	releaseOrder: Record<string, string>
}

interface GalleryItem {
	key: string
	heroId: string
	heroName: string
	costumeName: string
	path: string
	modelKey: string | undefined
	categoryIds: string[]
}

function toGalleryItems(heroes: CostumeHero[]): GalleryItem[] {
	return heroes.flatMap((hero) =>
		hero.costumes.map((costume) => ({
			key: costume.path,
			heroId: hero.id,
			heroName: hero.profile.name,
			// Filenames can't contain "?", so the data uses "%" in its place.
			costumeName: costume.displayName.replace("%", "?"),
			path: costume.path,
			modelKey: hero.models[costume.name],
			categoryIds: getCostumeCategories(costume.name).map(({ id }) => id),
		})),
	)
}

function countByCategory(items: GalleryItem[]): Map<string, number> {
	const counts = new Map<string, number>()
	for (const id of items.flatMap((item) => item.categoryIds)) counts.set(id, (counts.get(id) ?? 0) + 1)
	return counts
}

export default function CostumesClient({ heroes: sourceHeroes, releaseOrder }: CostumesClientProps) {
	const { locale, t } = useTranslation()
	const heroes = useLocalizedHeroes(sourceHeroes)
	const searchParams = useSearchParams()
	const [searchQuery, setSearchQuery] = useState("")
	const [sortType, setSortType] = useState<ListSortType>("release")
	const [reverseSort, setReverseSort] = useState(true)
	const [mounted, setMounted] = useState(false)
	const [openKey, setOpenKey] = useState<string | null>(null)
	const [show3d, setShow3d] = useState(false)

	// Restore the saved sort after hydration
	useEffect(() => {
		const storedType = localStorage.getItem("costumesSortType")
		const storedReverse = localStorage.getItem("costumesReverseSort")
		// eslint-disable-next-line
		if (storedType === "alphabetical" || storedType === "release") setSortType(storedType)
		if (storedReverse !== null) setReverseSort(storedReverse === "true")
		setMounted(true)
	}, [])

	// Order categories by overall size, so they don't move around while searching.
	const categories = useMemo(() => {
		const totals = countByCategory(toGalleryItems(sourceHeroes))
		return COSTUME_CATEGORIES.filter(({ id }) => totals.has(id)).sort(
			(a, b) =>
				Number(TRAILING_CATEGORY_IDS.has(a.id)) - Number(TRAILING_CATEGORY_IDS.has(b.id)) ||
				totals.get(b.id)! - totals.get(a.id)!,
		)
	}, [sourceHeroes])

	const requestedCategory = searchParams.get("category")
	const selectedCategory = categories.find(({ id }) => id === requestedCategory)?.id ?? "all"

	const fuse = useMemo(
		() => new Fuse(heroes, { keys: ["profile.name", "id", "profile.title", "aliases"], threshold: 0.3 }),
		[heroes],
	)

	const searchedItems = useMemo(() => {
		const matches = searchQuery.trim() ? fuse.search(searchQuery).map(({ item }) => item) : [...heroes]
		matches.sort((a, b) =>
			sortType === "release"
				? parseInt(releaseOrder[a.id] ?? "9999", 10) - parseInt(releaseOrder[b.id] ?? "9999", 10)
				: a.profile.name.localeCompare(b.profile.name, locale),
		)
		// Reverse heroes only: each hero's costumes keep their usual order.
		if (reverseSort) matches.reverse()
		return toGalleryItems(matches)
	}, [heroes, fuse, searchQuery, sortType, reverseSort, releaseOrder, locale])

	const counts = useMemo(() => countByCategory(searchedItems), [searchedItems])
	const items = useMemo(
		() =>
			selectedCategory === "all"
				? searchedItems
				: searchedItems.filter((item) => item.categoryIds.includes(selectedCategory)),
		[searchedItems, selectedCategory],
	)

	const openIndex = openKey === null ? -1 : items.findIndex((item) => item.key === openKey)
	const openItem = openIndex === -1 ? undefined : items[openIndex]
	usePreloadNearbyImages(items, openIndex)

	function selectSort(nextSortType: ListSortType, nextReverseSort: boolean) {
		setSortType(nextSortType)
		setReverseSort(nextReverseSort)
		localStorage.setItem("costumesSortType", nextSortType)
		localStorage.setItem("costumesReverseSort", nextReverseSort.toString())
	}

	// Next.js keeps useSearchParams in sync with the native history API.
	function selectCategory(id: string) {
		const params = new URLSearchParams(searchParams.toString())
		if (id === "all") params.delete("category")
		else params.set("category", id)
		const query = params.toString()
		window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`)
	}

	function navigateModal(direction: "prev" | "next") {
		const offset = direction === "prev" ? -1 : 1
		setOpenKey(items[(openIndex + offset + items.length) % items.length].key)
	}

	if (!mounted) {
		return (
			<div className="flex items-center justify-center h-96">
				<Spinner className="h-8 w-8" />
			</div>
		)
	}

	return (
		<div>
			<ListPageHeader
				title={<Text messageKey="uiCostumes" />}
				count={items.length}
				countLabel={<Text>costumes</Text>}
				sortType={sortType}
				reverseSort={reverseSort}
				onSortChange={selectSort}
				search={
					<ListPageSearch
						value={searchQuery}
						onValueChange={setSearchQuery}
						placeholder="Search for heroes..."
						aria-label="Search heroes"
					/>
				}
			>
				<SearchableFilter
					label="Filter by category"
					icon={<Shirt className="size-4" aria-hidden="true" />}
					searchPlaceholder="Search categories..."
					value={selectedCategory}
					onValueChange={selectCategory}
					options={[
						{ value: "all", label: `${t("All categories")} (${searchedItems.length})` },
						...categories.map(({ id, label }) => ({
							value: id,
							label: `${t(label)} (${counts.get(id) ?? 0})`,
						})),
					]}
				/>
			</ListPageHeader>

			<div className="flex flex-row gap-2 sm:gap-4 flex-wrap w-full justify-center mt-4">
				{items.map((item) => (
					<button
						key={item.key}
						type="button"
						className="group w-40 sm:w-48 border rounded overflow-hidden cursor-pointer text-center hover:ring-1 focus-visible:ring-2 outline-none"
						onClick={() => setOpenKey(item.key)}
					>
						<div className="relative aspect-square overflow-hidden">
							<Image
								src={`/kingsraid-data/assets/${item.path}`}
								alt={`${item.heroName} - ${item.costumeName}`}
								fill
								sizes="(min-width: 640px) 192px, 160px"
								className="object-contain group-hover:scale-110 transition-transform duration-300"
							/>
							{item.modelKey && (
								<span className="absolute right-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-xs font-bold text-white">
									3D
								</span>
							)}
						</div>
						<div className="p-2 border-t">
							<div className="font-bold truncate">{item.heroName}</div>
							<div className="text-sm text-muted-foreground truncate" title={t(item.costumeName)}>
								<Text>{item.costumeName}</Text>
							</div>
						</div>
					</button>
				))}
			</div>

			{items.length === 0 && (
				<div className="text-center text-muted-foreground mt-8">
					<Text messageKey="uiNoCostumesFoundMatchingYourCriteria" />
				</div>
			)}

			{openItem && (
				<ImageZoomModal
					isOpen
					onOpenChange={(open) => {
						if (open) return
						setOpenKey(null)
						setShow3d(false)
					}}
					imageSrc={`/kingsraid-data/assets/${openItem.path}`}
					imageAlt={`${openItem.heroName} - ${openItem.costumeName}`}
					title={`${openItem.heroName} - ${t(openItem.costumeName)}`}
					showNavigation={items.length > 1}
					currentIndex={openIndex}
					totalCount={items.length}
					onNavigate={navigateModal}
					actions={
						<>
							{openItem.modelKey && (
								<Button type="button" variant="outline" size="sm" onClick={() => setShow3d(!show3d)}>
									{show3d ? <ImageIcon className="w-4 h-4" /> : <Box className="w-4 h-4" />}
									<Text messageKey={show3d ? "uiViewImage" : "uiViewIn3d"} />
								</Button>
							)}
							<Button asChild variant="outline" size="sm">
								<Link
									href={`/heroes/${encodeURIComponent(openItem.heroId.toLowerCase().replace(/\s+/g, "-"))}#costumes`}
									prefetch={false}
									title={t("View Hero Details")}
									aria-label={t("View Hero Details")}
								>
									<UserRound className="w-4 h-4" />
								</Link>
							</Button>
						</>
					}
				>
					{show3d && openItem.modelKey ? (
						<div className="h-[75vh] w-full md:w-[min(85vw,60rem)]">
							<DataHeavyContent
								description="This tab contains large 3D model files and textures that may consume significant mobile data."
								estimatedSize="20-40 MB per costume"
							>
								<ModelPreview heroId={openItem.heroId} modelKey={openItem.modelKey} />
							</DataHeavyContent>
						</div>
					) : null}
				</ImageZoomModal>
			)}
		</div>
	)
}
