import { getRequestConfig } from "next-intl/server";
import { serverPersonalSettings } from "../lib/server-personal-settings";
import { localeMessages } from "./catalogs";
import { resolveLocale } from "./locales";

export default getRequestConfig(async ({ requestLocale }) => {
	const locale = resolveLocale(await requestLocale);
	const settings = await serverPersonalSettings();
	return {
		locale,
		messages: localeMessages(locale),
		timeZone: settings?.region.timeZone ?? "UTC",
	};
});
