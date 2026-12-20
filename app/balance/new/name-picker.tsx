"use client"

import { Check, ChevronsUpDown } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { LIMITS } from "@/lib/balance/parse"
import { cn } from "@/lib/utils"

interface NamePickerProps {
	value: string
	onChange: (name: string) => void
	/** "hero", "boss" or "artifact", for the texts. */
	noun: string
	names: string[]
}

/** Choose a name from the game data, or type one that isn't in it yet. */
export default function NamePicker({ value, onChange, noun, names }: NamePickerProps) {
	const [open, setOpen] = useState(false)
	const [search, setSearch] = useState("")
	const withArticle = `${noun === "artifact" ? "an" : "a"} ${noun}`
	const typed = search.trim().replace(/\s+/g, " ")
	const unknown = typed && !names.some((name) => name.toLowerCase() === typed.toLowerCase())

	function choose(name: string) {
		onChange(name)
		setOpen(false)
		setSearch("")
	}

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="outline"
					role="combobox"
					aria-expanded={open}
					aria-label="Name"
					className={cn("w-full justify-between font-normal", !value && "text-muted-foreground")}
				>
					<span className="truncate">{value || `Choose ${withArticle}`}</span>
					<ChevronsUpDown className="opacity-50" />
				</Button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-64 p-0">
				<Command>
					<CommandInput
						value={search}
						onValueChange={setSearch}
						maxLength={LIMITS.name}
						placeholder="Search"
						aria-label={`Search for ${withArticle}`}
					/>
					<CommandList>
						<CommandGroup>
							{names.map((name) => (
								<CommandItem key={name} value={name} onSelect={() => choose(name)}>
									{name}
									{name === value && <Check className="ml-auto" />}
								</CommandItem>
							))}
						</CommandGroup>
						{unknown && (
							<CommandGroup forceMount>
								<CommandItem forceMount value={`use ${typed}`} onSelect={() => choose(typed)}>
									{`Use “${typed}” anyway`}
								</CommandItem>
							</CommandGroup>
						)}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	)
}
