import { Fragment } from "react"

/** Text as it was written, with web addresses made into links. */
export default function WrittenText({ text }: { text: string }) {
	return (
		<p className="leading-relaxed break-words whitespace-pre-wrap">
			{text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/).map((part, index) =>
				index % 2 ? (
					<a
						key={index}
						href={part}
						target="_blank"
						rel="noreferrer"
						className="underline underline-offset-4"
					>
						{part}
					</a>
				) : (
					<Fragment key={index}>{part}</Fragment>
				),
			)}
		</p>
	)
}
