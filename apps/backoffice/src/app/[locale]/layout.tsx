import { isLocale } from "@saas-cook/api-contracts/inputs/common";
import { defaultAppName, productLogoPath } from "@saas-cook/config/client";
import { productTheme, themeAttributes } from "@saas-cook/ui/theme";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import "../style.css";

/** Supplies the isolated localized operator catalog without customer configuration. */

export const metadata: Metadata = {
	title: `${defaultAppName} Backoffice`,
	icons: { icon: { url: productLogoPath, type: "image/svg+xml" } },
};

/** Supplies the isolated English/Spanish operator catalog without customer configuration. */
export default async function Layout({
	children,
	params,
}: {
	children: ReactNode;
	params: Promise<{ locale: string }>;
}) {
	const { locale } = await params;
	if (!isLocale(locale)) notFound();
	setRequestLocale(locale);
	return (
		<html lang={locale} {...themeAttributes(productTheme)}>
			<body>
				<NextIntlClientProvider
					locale={locale}
					messages={await getMessages()}
					timeZone="UTC"
				>
					{children}
				</NextIntlClientProvider>
			</body>
		</html>
	);
}
