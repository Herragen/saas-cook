import { publicId } from "@saas-cook/api-contracts/inputs/common";
import { notFound } from "next/navigation";
import { ProjectSettings } from "../../../../../../features/project-settings/project-settings";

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
		<ProjectSettings
			key={`${organizationId}:${projectId}`}
			organizationId={organizationId}
			projectId={projectId}
		/>
	);
}
