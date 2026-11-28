import "@saas-cook/ui/styles.css";
import { readDashboardFeatures } from "@saas-cook/config/server";
import { notFound } from "next/navigation";
import { getMessages, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { DashboardFeaturesProvider } from "../../components/dashboard-shell";
import { PersonalIntlProvider } from "../../components/personal-intl-provider";
import { ThemeDocument } from "../../components/theme-document";
import { isLocale } from "../../i18n/locales";

export { productMetadata as generateMetadata } from "../../components/theme-document";
export { personalViewport as generateViewport } from "../../lib/server-personal-settings";

export default async function LocaleLayout({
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
		<ThemeDocument locale={locale}>
			<PersonalIntlProvider
				locale={locale}
				messages={await getMessages({ locale })}
			>
				<DashboardFeaturesProvider features={readDashboardFeatures()}>
					{children}
				</DashboardFeaturesProvider>
			</PersonalIntlProvider>
		</ThemeDocument>
	);
}
