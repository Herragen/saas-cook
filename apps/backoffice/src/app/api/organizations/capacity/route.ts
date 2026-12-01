import { boundedOperatorRequest } from "@saas-cook/auth/operator-request";
import { publicRequest } from "../../../../lib/request";
import { backoffice } from "../../../../lib/runtime";

/**
 * Handles a bounded JSON capacity command from the Backoffice origin.
 * Returns the committed audit reference or a generic denial.
 */
export async function POST(request: Request) {
	const headers = { "Cache-Control": "no-store" };
	try {
		request = publicRequest(request);
		const runtime = backoffice();
		runtime.identity.validateRequest(request);
		request = await boundedOperatorRequest(request, 2048);
		return Response.json(
			await runtime.setSeatCapacity(request, await request.json()),
			{
				headers,
			},
		);
	} catch {
		return Response.json({ error: "unavailable" }, { status: 403, headers });
	}
}
