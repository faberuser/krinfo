import { Avatar, AvatarFallback } from "@/components/ui/avatar"

/** Stands in for a picture: the first letter or digit of the name. Empty while there is no name. */
export default function LetterIcon({ name, size }: { name: string; size: number }) {
	const letter = /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase()
	return (
		<Avatar aria-hidden="true" className="rounded-md" style={{ width: size, height: size }}>
			<AvatarFallback className="rounded-md font-semibold" style={{ fontSize: size * 0.45 }}>
				{letter}
			</AvatarFallback>
		</Avatar>
	)
}
