import { publicId } from "@saas-cook/api-contracts/inputs/common";
import { notFound, redirect } from "next/navigation";
import { isLocale } from "../../../../../i18n/locales";
export const dynamic = "force-dynamic";
/**
 * Redirects legacy organization privacy bookmarks to the settings tab.
 * @param props - params resolves the locale and/or organization ID from the route.
 * @returns A redirect for valid locale and organization route parameters.
 */
export default async function Page({
	params,
}: {
	params: Promise<{ locale: string; organizationId: string }>;
}) {
	const { locale, organizationId } = await params;
	if (!isLocale(locale) || !publicId.safeParse(organizationId).success)
		notFound();
	redirect(`/${locale}/organizations/${organizationId}#privacy`);
}
