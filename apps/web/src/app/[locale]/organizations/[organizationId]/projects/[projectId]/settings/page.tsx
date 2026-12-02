import { publicId } from "@saas-cook/api-contracts/inputs/common";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Page({
	params,
}: {
	params: Promise<{
		locale: string;
		organizationId: string;
		projectId: string;
	}>;
}) {
	const { locale, organizationId, projectId } = await params;
	if ([organizationId, projectId].some((id) => !publicId.safeParse(id).success))
		notFound();
	redirect(
		`/${locale}/organizations/${organizationId}/projects/${projectId}?tab=settings`,
	);
}
