import { servePreview } from "visual-dxp/preview-server";
import {
	hostedPreviewConfig,
	previewResult,
} from "../../../../../../dxp/preview";

/** Serve signed public content on the dedicated preview origin. */
export async function GET(
	request: Request,
	context: { params: Promise<{ token: string }> },
) {
	const config = hostedPreviewConfig();
	if (!config) return new Response(null, { status: 404 });
	return previewResult(
		"content",
		await servePreview(
			request,
			(await context.params).token,
			undefined,
			config,
		),
	);
}
export const HEAD = GET;
export const OPTIONS = GET;
