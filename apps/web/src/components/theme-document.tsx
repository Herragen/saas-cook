import { productLogoPath, publicConfig } from "@saas-cook/config/client";
import { productTheme, themeAttributes } from "@saas-cook/ui/theme";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import type { Locale } from "../i18n/locales";
import { serverPersonalSettings } from "../lib/server-personal-settings";
import { AppBrand } from "./app-brand";
import { PersonalSettingsProvider } from "./personal-settings-provider";

/**
 * Builds browser metadata for the customer and recovery routes.
 * @returns The validated product title, description and icon.
 */
export function productMetadata(): Metadata {
	return {
		title: publicConfig(process.env).appName,
		description: "Manage your account, organizations, members and security.",
		icons: { icon: { url: productLogoPath, type: "image/svg+xml" } },
	};
}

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
					<AppBrand name={publicConfig(process.env).appName}>
						{children}
					</AppBrand>
				</PersonalSettingsProvider>
			</body>
		</html>
	);
}
