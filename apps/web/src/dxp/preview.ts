import { logEvent } from "@saas-cook/observability";
import type { PreviewConfig } from "visual-dxp/preview-server";

/** Load the signed preview configuration only when a preview is requested. */
export function hostedPreviewConfig(): PreviewConfig | null {
	const editor = URL.parse(process.env.APP_ORIGIN ?? "");
	const preview = URL.parse(process.env.PREVIEW_PROXY_ORIGIN ?? "");
	const secret = process.env.PREVIEW_PROXY_SECRET?.trim();
	if (
		!editor ||
		!preview ||
		!secret ||
		secret.length < 32 ||
		preview.origin !== process.env.PREVIEW_PROXY_ORIGIN ||
		!["http:", "https:"].includes(preview.protocol) ||
		editor.hostname === preview.hostname ||
		(editor.protocol === "https:" && preview.protocol !== "https:")
	)
		return null;
	return { editorOrigin: editor.origin, proxyOrigin: preview.origin, secret };
}

/** Record only the endpoint category and status for upstream failures. */
export function previewResult(kind: "session" | "content", response: Response) {
	if (response.status >= 500)
		logEvent("dxp.preview.failed", { kind, status: response.status });
	return response;
}
