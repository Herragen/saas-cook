import { applicationRuntime } from "@saas-cook/api/runtime";
import { publicId } from "@saas-cook/api-contracts/inputs/common";
import {
	pagePath,
	websiteOriginHostname,
} from "@saas-cook/api-contracts/inputs/project-pages";

export const dynamic = "force-dynamic";

/** Return the published runtime definition for a path on a configured site origin. */
export async function GET(
	request: Request,
	context: { params: Promise<{ projectId: string }> },
) {
	const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
	const origin = request.headers.get("origin");
	const hostname = websiteOriginHostname(origin);
	if (!origin || !hostname || request.headers.has("authorization"))
		return new Response(null, { status: 403, headers });
	// Uncredentialed callers may read the status. The response body is gated
	// independently by the current Project hostname claim.
	headers.set("Access-Control-Allow-Origin", origin);
	const id = publicId.safeParse((await context.params).projectId);
	const path = pagePath.safeParse(
		new URL(request.url).searchParams.get("path"),
	);
	if (!id.success || !path.success)
		return new Response(null, { status: 400, headers });
	try {
		const result = await applicationRuntime().websiteDelivery(
			id.data,
			hostname,
			path.data,
		);
		if (!result) return new Response(null, { status: 403, headers });
		if (!result.workflow) return new Response(null, { status: 204, headers });
		return Response.json(
			{ ...result.workflow, websiteUrl: `${origin}${path.data}` },
			{ headers },
		);
	} catch {
		return new Response(null, { status: 503, headers });
	}
}
