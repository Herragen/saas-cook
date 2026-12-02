import { publicId } from "@saas-cook/api-contracts/inputs/common";
import { notFound } from "next/navigation";
import { PageCanvas } from "../../../../../../../../features/project-websites/page-canvas";

export const dynamic = "force-dynamic";

export default async function Page({
	params,
}: {
	params: Promise<{
		organizationId: string;
		projectId: string;
		pageId: string;
	}>;
}) {
	const { organizationId, projectId, pageId } = await params;
	if (
		[organizationId, projectId, pageId].some(
			(id) => !publicId.safeParse(id).success,
		)
	)
		notFound();
	return (
		<PageCanvas
			key={`${organizationId}:${projectId}:${pageId}`}
			organizationId={organizationId}
			projectId={projectId}
			pageId={pageId}
		/>
	);
}
