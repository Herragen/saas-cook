import {
	defaultLocale,
	localeSchema,
} from "@saas-cook/api-contracts/inputs/common";
import { z } from "zod";

// Explicit allowlist: never spread process.env into a page or client component.
const schema = z.object({
	APP_NAME: z.string().trim().min(1).max(80).default("SaaS Cook"),
	DEFAULT_LOCALE: localeSchema.default(defaultLocale),
});
export function publicConfig(env: Record<string, string | undefined>) {
	const config = schema.parse({
		APP_NAME: env.APP_NAME,
		DEFAULT_LOCALE: env.DEFAULT_LOCALE,
	});
	return { appName: config.APP_NAME, defaultLocale: config.DEFAULT_LOCALE };
}
