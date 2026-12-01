"use client";

import { type AbstractIntlMessages, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { usePersonalSettings } from "./personal-settings-provider";

/**
 * Applies the current account's display time zone to client-side date formatting.
 * @param props - The locale and messages selected by the current route, plus its content.
 * @returns The locale provider, with UTC as the fallback when no account preference is available.
 */
export function PersonalIntlProvider({
	locale,
	messages,
	children,
}: {
	locale: string;
	messages: AbstractIntlMessages;
	children: ReactNode;
}) {
	const personal = usePersonalSettings();
	return (
		<NextIntlClientProvider
			locale={locale}
			messages={messages}
			timeZone={personal?.settings?.region?.timeZone ?? "UTC"}
		>
			{children}
		</NextIntlClientProvider>
	);
}
