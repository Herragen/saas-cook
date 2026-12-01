export class IdentityRequestError extends Error {
	constructor(
		readonly status: number,
		readonly code?: string,
	) {
		super("identity_failed");
	}
}

/**
 * Posts an identity command to the same-origin authentication handler.
 * @param path - Auth route relative to /api/auth.
 * @param body - JSON command input.
 * @returns The handler's success response.
 * @throws IdentityRequestError for HTTP failures, with the handler's error code when available.
 */
export async function identityRequest(path: string, body: unknown) {
	const response = await fetch(`/api/auth/${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!response.ok) {
		const failure = await response.json().catch(() => null);
		throw new IdentityRequestError(response.status, failure?.code);
	}
	return response.json();
}
