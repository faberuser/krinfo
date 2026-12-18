import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from "@/components/ui/empty"

export default function Nothing({ text, children }: { text: string; children?: React.ReactNode }) {
	return (
		<Empty className="border md:p-8">
			<EmptyHeader>
				<EmptyDescription>{text}</EmptyDescription>
			</EmptyHeader>
			{children && <EmptyContent>{children}</EmptyContent>}
		</Empty>
	)
}
