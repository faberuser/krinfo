"use client"

import { Check, Plus, X } from "lucide-react"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { DATA_LIMITS, cleanTag, type DataSubject } from "@/lib/balance/data"
import { KIND_SUFFIX } from "@/lib/balance/status"

interface PickerProps {
	label: string
	/** Shown in the search box. */
	hint: string
	groups: { heading?: string; options: { key: string; label: string }[] }[]
	chosen: { key: string; label: string }[]
	onToggle: (key: string) => void
	/** Turns the typed text into something new that can be added. */
	fresh?: (typed: string) => string | null
	maxLength: number
}

/** Chosen labels with a button to remove each, and a searchable list to add more. */
function Picker({ label, hint, groups, chosen, onToggle, fresh, maxLength }: PickerProps) {
	const [search, setSearch] = useState("")
	const extra = fresh?.(search)

	return (
		<div className="flex flex-wrap items-center gap-2">
			{chosen.map((item) => (
				<Badge key={item.key} variant="secondary" className="py-1 pr-1">
					{item.label}
					<button
						type="button"
						onClick={() => onToggle(item.key)}
						aria-label={`Remove ${item.label}`}
						className="rounded-sm p-0.5 hover:bg-background"
					>
						<X className="size-3" />
					</button>
				</Badge>
			))}
			<Popover onOpenChange={() => setSearch("")}>
				<PopoverTrigger asChild>
					<Button type="button" size="sm" variant="outline">
						<Plus />
						{label}
					</Button>
				</PopoverTrigger>
				<PopoverContent align="start" className="w-64 p-0">
					<Command>
						<CommandInput
							value={search}
							onValueChange={setSearch}
							maxLength={maxLength}
							placeholder={hint}
							aria-label={hint}
						/>
						<CommandList>
							{extra && (
								<CommandGroup forceMount>
									<CommandItem
										forceMount
										value={`add ${extra}`}
										onSelect={() => {
											onToggle(extra)
											setSearch("")
										}}
									>
										{`Add “${extra}”`}
									</CommandItem>
								</CommandGroup>
							)}
							{groups
								.filter(({ options }) => options.length)
								.map(({ heading, options }) => (
									<CommandGroup key={heading ?? ""} heading={heading}>
										{options.map((option) => (
											<CommandItem
												key={option.key}
												value={option.key}
												keywords={[option.label]}
												onSelect={() => onToggle(option.key)}
											>
												{option.label}
												{chosen.some(({ key }) => key === option.key) && (
													<Check className="ml-auto" />
												)}
											</CommandItem>
										))}
									</CommandGroup>
								))}
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
		</div>
	)
}

const HEADINGS = { hero: "Heroes", boss: "Bosses", other: "Other" }

interface SubjectFieldProps {
	/** Everything that can be linked. */
	known: DataSubject[]
	value: DataSubject[]
	onChange: (subjects: DataSubject[]) => void
}

export function SubjectField({ known, value, onChange }: SubjectFieldProps) {
	const label = ({ kind, name }: DataSubject) => `${name}${KIND_SUFFIX[kind]}`
	return (
		<Picker
			label="Add hero or boss"
			hint="Search names"
			maxLength={60}
			groups={(["hero", "boss", "other"] as const).map((kind) => ({
				heading: HEADINGS[kind],
				options: known
					.filter((subject) => subject.kind === kind)
					.map((subject) => ({ key: subject.key, label: subject.name })),
			}))}
			chosen={value.map((subject) => ({ key: subject.key, label: label(subject) }))}
			onToggle={(key) => {
				if (value.some((subject) => subject.key === key)) onChange(value.filter((each) => each.key !== key))
				else onChange([...value, known.find((subject) => subject.key === key)!])
			}}
		/>
	)
}

interface TagFieldProps {
	/** Tags that other entries already have. */
	known: string[]
	value: string[]
	onChange: (tags: string[]) => void
}

export function TagField({ known, value, onChange }: TagFieldProps) {
	const all = [...new Set([...known, ...value])].sort()
	return (
		<Picker
			label="Add tag"
			hint="Search or type a new tag"
			maxLength={DATA_LIMITS.tag}
			groups={[{ options: all.map((tag) => ({ key: tag, label: tag })) }]}
			chosen={value.map((tag) => ({ key: tag, label: tag }))}
			onToggle={(tag) => onChange(value.includes(tag) ? value.filter((each) => each !== tag) : [...value, tag])}
			fresh={(typed) => {
				const tag = cleanTag(typed.replaceAll(",", " "))
				return tag && !all.includes(tag) ? tag : null
			}}
		/>
	)
}
