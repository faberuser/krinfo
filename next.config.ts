import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ""
const isStaticExport = process.env.NEXT_STATIC_EXPORT === "true"

const nextConfig: NextConfig = {
	output: isStaticExport ? "export" : undefined,
	basePath: basePath || undefined,
	// Native SQLite module for the balance board.
	serverExternalPackages: ["libsql"],
	experimental: {
		agentUpgrade: "security",
	},
	images: {
		unoptimized: isStaticExport,
		localPatterns: [{ pathname: "/**", search: "" }, { pathname: `${basePath}/api/steam-image` }],
		remotePatterns: [
			{
				protocol: "https",
				hostname: "*.steamstatic.com",
				pathname: "/images/**",
			},
		],
	},
	allowedDevOrigins: ["*.ngrok-free.app", "*.ngrok-free.dev", "*.ngrok.app"],
}

export default createNextIntlPlugin("./i18n/request.ts")(nextConfig)
