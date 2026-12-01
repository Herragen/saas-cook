import "@saas-cook/ui/styles.css";
import { publicConfig } from "@saas-cook/config/client";
import { readDashboardFeatures } from "@saas-cook/config/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getMessages, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { DashboardBrand } from "../../components/dashboard-shell";
import { PersonalIntlProvider } from "../../components/personal-intl-provider";
import { ThemeDocument } from "../../components/theme-document";
import { isLocale } from "../../i18n/locales";

export const metadata: Metadata = {
	title: "SaaS Cook · Foundation",
	description: "Manage your account, organizations, members and security.",
};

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
				<DashboardBrand
					name={publicConfig(process.env).appName}
					features={readDashboardFeatures()}
				>
					{children}
				</DashboardBrand>
			</PersonalIntlProvider>
		</ThemeDocument>
	);
}
