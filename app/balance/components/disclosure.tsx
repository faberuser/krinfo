"use client"

import { ChevronRight } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

interface DisclosureProps {
	title: ReactNode
	children: ReactNode
	defaultOpen?: boolean
	variant?: ComponentProps<typeof Button>["variant"]
	className?: string
}

/** A part that opens on demand. Its content stays in the page, so text typed in it isn't lost on closing. */
export default function Disclosure({ title, children, defaultOpen, variant = "ghost", className }: DisclosureProps) {
	return (
		<Collapsible defaultOpen={defaultOpen} className={className}>
			<CollapsibleTrigger asChild>
				<Button
					type="button"
					variant={variant}
					size="sm"
					className="group h-auto min-h-8 max-w-full justify-start text-left whitespace-normal"
				>
					<ChevronRight className="transition-transform group-data-[state=open]:rotate-90" />
					{title}
				</Button>
			</CollapsibleTrigger>
			<CollapsibleContent forceMount className="pt-3 data-[state=closed]:hidden">
				{children}
			</CollapsibleContent>
		</Collapsible>
	)
}
