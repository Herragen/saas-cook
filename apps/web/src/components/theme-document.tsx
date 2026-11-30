import { themeAttributes } from "@saas-cook/ui/theme";
import type { ReactNode } from "react";
import type { Locale } from "../i18n/locales";
import { serverPersonalSettings } from "../lib/server-personal-settings";
import { productTheme } from "../product-theme";
import { PersonalSettingsProvider } from "./personal-settings-provider";

export async function ThemeDocument({
	locale,
	children,
}: {
	locale: Locale;
	children: ReactNode;
}) {
	const settings = await serverPersonalSettings();
	const theme = { ...productTheme, mode: settings?.mode ?? productTheme.mode };
	return (
		<html lang={locale} {...themeAttributes(theme)}>
			{/* Browser extensions can add attributes to body before hydration. */}
			<body suppressHydrationWarning>
				<PersonalSettingsProvider initial={settings}>
					{children}
				</PersonalSettingsProvider>
			</body>
		</html>
	);
}
