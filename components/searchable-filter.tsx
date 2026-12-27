"use client"

import { Text, useTranslation } from "@/components/i18n/language-provider"
import { useState, type ReactNode } from "react"
import Image from "@/components/next-image"
import { Check, ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from "@/components/ui/command"

interface SearchableFilterOption {
	value: string
	label: string
	icon?: string
	/** Heading above this option and the ones after it with the same group. */
	group?: string
	/** Shown muted at the end of the row. */
	detail?: string
}

interface SearchableFilterProps {
	label: string
	searchPlaceholder: string
	value: string
	onValueChange: (value: string) => void
	options: readonly SearchableFilterOption[]
	icon?: ReactNode
	/** For the button; the list is as wide as it is. */
	className?: string
	/** Finds only options with every typed word in their name, for long lists where loose matches get in the way. */
	exact?: boolean
}

/** 1 when every typed word is in one of the option's names. */
function matchWords(_value: string, search: string, names: string[] = []): number {
	const words = search.toLowerCase().split(/\s+/)
	return names.some((name) => words.every((word) => name.toLowerCase().includes(word))) ? 1 : 0
}

export function SearchableFilter({
	label,
	searchPlaceholder,
	value,
	onValueChange,
	options,
	icon,
	className,
	exact,
}: SearchableFilterProps) {
	const { t } = useTranslation()
	const [open, setOpen] = useState(false)
	const groups = [...new Set(options.map(({ group }) => group))]
	const selectedOption = options.find((option) => option.value === value)
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					variant="outline"
					role="combobox"
					aria-label={label}
					aria-expanded={open}
					className={cn("w-full sm:w-64 min-w-0 justify-between font-normal", className)}
				>
					<span className="flex min-w-0 items-center gap-2">
						{selectedOption?.icon ? (
							<Image
								src={selectedOption.icon}
								alt=""
								width={20}
								height={20}
								className="size-5 shrink-0 object-contain"
							/>
						) : (
							icon
						)}
						<span className="truncate">
							<Text>{selectedOption?.label ?? label}</Text>
						</span>
					</span>
					<ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
				</Button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
				<Command filter={exact ? matchWords : undefined}>
					<CommandInput placeholder={searchPlaceholder} aria-label={searchPlaceholder} />
					<CommandList>
						<CommandEmpty>
							<Text messageKey="uiNoMatchingOptions" />
						</CommandEmpty>
						{groups.map((group) => (
							<CommandGroup key={group ?? ""} heading={group && t(group)}>
								{options
									.filter((option) => option.group === group)
									.map((option) => (
										<CommandItem
											key={option.value}
											value={option.value}
											keywords={[option.label, t(option.label)]}
											onSelect={() => {
												onValueChange(option.value)
												setOpen(false)
											}}
										>
											<Check className={value === option.value ? "opacity-100" : "opacity-0"} />
											{option.icon ? (
												<Image
													src={option.icon}
													alt=""
													width={20}
													height={20}
													className="size-5 shrink-0 object-contain"
												/>
											) : null}
											<Text>{option.label}</Text>
											{option.detail && (
												<span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
													{option.detail}
												</span>
											)}
										</CommandItem>
									))}
							</CommandGroup>
						))}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	)
}
