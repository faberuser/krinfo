import { NextRequest, NextResponse } from "next/server"
import { getHeroModels, getModelHeroNames } from "@/app/heroes/[...slug]/models/getHeroModels"

// This route is only available in non-static builds (requires file system access)
export const dynamic = "force-dynamic"

/** Model files for one hero costume, so the costume gallery can load them on demand. */
export async function GET(request: NextRequest) {
	const hero = request.nextUrl.searchParams.get("hero")
	const costume = request.nextUrl.searchParams.get("costume")
	if (!hero || !costume) {
		return NextResponse.json({ error: "Hero and costume are required" }, { status: 400 })
	}

	// Only accept known folders: the name becomes part of a file path.
	if (!(await getModelHeroNames()).includes(hero)) {
		return NextResponse.json({ error: "Hero not found" }, { status: 404 })
	}

	const models = await getHeroModels(hero)
	if (!Object.hasOwn(models, costume)) {
		return NextResponse.json({ error: "Costume not found" }, { status: 404 })
	}
	return NextResponse.json(models[costume])
}
