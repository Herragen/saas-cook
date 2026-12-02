import { createApiClient } from "@saas-cook/api/client";
import { resolveLocale } from "../../i18n/locales";

export const previewBridgeAnchor = "preview-bridge";

/** Create a same-origin RPC client that redirects to sign-in on HTTP 401. */
export function api() {
	return createApiClient(
		`${window.location.origin}/api/rpc`,
		async (input, init) => {
			const response = await window.fetch(input, init);
			if (response.status === 401) {
				const locale = resolveLocale(window.location.pathname.split("/")[1]);
				window.location.replace(`/${locale}/account`);
			}
			return response;
		},
	);
}

/** Choose an actionable copy key from an API failure. */
export function websiteError(error: unknown) {
	const code = (error as { code?: string } | null)?.code;
	switch (code) {
		case "UNAUTHORIZED":
			return "signedOut";
		case "FORBIDDEN":
			return "denied";
		case "CONFLICT":
			return "conflict";
		case "UNPROCESSABLE_CONTENT":
			return "invalid";
		case "NOT_FOUND":
			return "missing";
		case "PRECONDITION_FAILED":
			return "disabled";
		default:
			return "failed";
	}
}
