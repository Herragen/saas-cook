import { publicConfig } from "@saas-cook/config/client";
import { serverPersonalSettings } from "../lib/server-personal-settings";

export const dynamic = "force-dynamic";

/** Redirects an unlocalized entry to the current account's language or the configured default. */
export async function GET() {
	const settings = await serverPersonalSettings();
	const language =
		settings?.region.language ?? publicConfig(process.env).defaultLocale;
	return new Response(null, {
		status: 307,
		headers: {
			Location: `/${language}`,
			"Cache-Control": "private, no-store",
			Vary: "Cookie",
		},
	});
}
