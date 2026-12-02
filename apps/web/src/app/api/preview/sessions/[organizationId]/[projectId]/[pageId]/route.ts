import { randomUUID } from "node:crypto";
import { resourceOperation } from "@saas-cook/api/resource-boundary";
import { publicId } from "@saas-cook/api-contracts/inputs/common";
import {
	pagePath,
	projectPageReference,
} from "@saas-cook/api-contracts/inputs/project-pages";
import { withOperation } from "@saas-cook/observability";
import { createPreviewSession, PreviewError } from "visual-dxp/preview-server";
import {
	hostedPreviewConfig,
	previewResult,
} from "../../../../../../../dxp/preview";

const sessionInput = projectPageReference.extend({ organizationId: publicId });

/** Issue a signed isolated preview only for the selected Page's current Project hostname. */
export async function POST(
	request: Request,
	context: {
		params: Promise<{
			organizationId: string;
			projectId: string;
			pageId: string;
		}>;
	},
) {
	const requestId = randomUUID();
	const input = sessionInput.safeParse(await context.params);
	if (!input.success) return new Response(null, { status: 404 });
	const config = hostedPreviewConfig();
	if (!config)
		return Response.json(
			{
				error:
					"The hosted preview is unavailable. Configure a dedicated preview origin.",
			},
			{ status: 503, headers: { "Cache-Control": "no-store" } },
		);
	const { organizationId, ...page } = input.data;
	return withOperation("dxp.preview.session", { requestId }, async () =>
		previewResult(
			"session",
			await createPreviewSession(request, {
				config,
				async authorize(target) {
					const primary = await resourceOperation(
						{ request, requestId },
						organizationId,
						{ mutate: true, serviceAccounts: false },
						async (runtime, actor) =>
							(await runtime.resources.pages.get(actor, organizationId, page))
								.primaryDomain,
					).catch(() => {
						throw new PreviewError(
							"You must have access to this Page to preview it.",
							403,
						);
					});
					const path = pagePath.safeParse(target.pathname);
					if (
						!primary ||
						target.origin !== `https://${primary}` ||
						target.search ||
						target.hash ||
						!path.success ||
						path.data !== target.pathname
					)
						throw new PreviewError(
							"Preview URLs must use this Project’s primary hostname and a Page path.",
							403,
						);
				},
			}),
		),
	);
}
