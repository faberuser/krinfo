"use client"

import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react"
import { useState, type KeyboardEvent } from "react"
import Image from "@/components/image"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { imageUrl, type DataImage } from "@/lib/balance/data"
import { cn } from "@/lib/utils"

/** The images of an entry or comment. Clicking one opens it as large as the window allows. */
export default function Gallery({ images }: { images: DataImage[] }) {
	const [open, setOpen] = useState<number | null>(null)
	/** At its real size, scrolling if needed, instead of fitted to the window. */
	const [actual, setActual] = useState(false)
	const image = open === null ? null : images[open]
	const single = images.length === 1

	function show(index: number) {
		setOpen((index + images.length) % images.length)
		setActual(false)
	}

	function keys(event: KeyboardEvent) {
		if (open === null || single) return
		if (event.key === "ArrowLeft") show(open - 1)
		if (event.key === "ArrowRight") show(open + 1)
	}

	return (
		<>
			<ul className={cn("grid gap-3", !single && "sm:grid-cols-2")}>
				{images.map((each, index) => (
					<li key={each.id}>
						<button
							type="button"
							onClick={() => show(index)}
							aria-label={`Open image ${index + 1}: ${each.name}`}
							className="flex w-full cursor-zoom-in justify-center overflow-hidden rounded-md border bg-muted/40 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
						>
							<Image
								src={imageUrl(each.id, !single)}
								alt=""
								width={each.width}
								height={each.height}
								loading="lazy"
								className={cn("w-auto object-contain", single ? "max-h-[70vh]" : "max-h-80")}
							/>
						</button>
					</li>
				))}
			</ul>
			<Dialog open={image !== null} onOpenChange={(next) => !next && setOpen(null)}>
				<DialogContent
					onKeyDown={keys}
					className="flex h-[94dvh] w-[96vw] max-w-none flex-col gap-3 p-3 sm:max-w-none"
				>
					{image && open !== null && (
						<>
							<div className="flex flex-wrap items-center gap-2 pr-8">
								<DialogTitle className="min-w-0 truncate text-sm">{image.name}</DialogTitle>
								<DialogDescription className="mr-auto">
									{image.width} × {image.height}
									{!single && `, ${open + 1} of ${images.length}`}
								</DialogDescription>
								{!single && (
									<>
										<Button
											size="icon"
											variant="outline"
											className="size-8"
											onClick={() => show(open - 1)}
											aria-label="Previous image"
										>
											<ChevronLeft />
										</Button>
										<Button
											size="icon"
											variant="outline"
											className="size-8"
											onClick={() => show(open + 1)}
											aria-label="Next image"
										>
											<ChevronRight />
										</Button>
									</>
								)}
								<Button size="sm" variant="outline" onClick={() => setActual(!actual)}>
									{actual ? "Fit to window" : "Actual size"}
								</Button>
								<Button asChild size="sm" variant="outline">
									<a href={imageUrl(image.id)} target="_blank" rel="noreferrer">
										<ExternalLink />
										Open original
									</a>
								</Button>
							</div>
							<div className="flex min-h-0 flex-1 overflow-auto rounded-md bg-muted/40">
								<Image
									key={image.id}
									src={imageUrl(image.id)}
									alt={image.name}
									onClick={() => setActual(!actual)}
									className={cn(
										"m-auto",
										actual
											? "max-w-none cursor-zoom-out"
											: "max-h-full max-w-full cursor-zoom-in object-contain",
									)}
								/>
							</div>
						</>
					)}
				</DialogContent>
			</Dialog>
		</>
	)
}
