import { publicId } from "@saas-cook/api-contracts/inputs/common";
import { notFound } from "next/navigation";
import { ProjectWebsite } from "../../../../../../features/project-websites/project-website";

export const dynamic = "force-dynamic";

export default async function Page({
	params,
}: {
	params: Promise<{ organizationId: string; projectId: string }>;
}) {
	const { organizationId, projectId } = await params;
	if ([organizationId, projectId].some((id) => !publicId.safeParse(id).success))
		notFound();
	return (
		<ProjectWebsite
			key={`${organizationId}:${projectId}`}
			organizationId={organizationId}
			projectId={projectId}
			appOrigin={process.env.APP_ORIGIN}
		/>
	);
}
