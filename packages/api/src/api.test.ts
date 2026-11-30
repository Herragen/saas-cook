import { randomUUID } from "node:crypto";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { DiagnosticDto } from "@saas-cook/api-contracts";
import { describe, expect, it, vi } from "vitest";
import { type ApiClient, createApiClient } from "./client";
import { handleApi, specification } from "./handlers";

function client(): ApiClient {
	return createORPCClient(
		new RPCLink({
			url: "http://localhost/api/rpc",
			fetch: (request) => handleApi(request, "rpc"),
		}),
	);
}
for (const transport of ["rpc", "rest"] as const) {
	describe(`${transport} public diagnostic contract`, () => {
		async function call(input: unknown) {
			if (transport === "rpc") {
				try {
					return {
						status: 200,
						body: await client().diagnostics.echo(input as never),
					};
				} catch (error) {
					const failure = error as {
						status: number;
						code: string;
						data: unknown;
					};
					return {
						status: failure.status,
						body: { code: failure.code, data: failure.data },
					};
				}
			}
			const response = await handleApi(
				new Request("http://localhost/api/v1/diagnostics/echo", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(input),
				}),
				"rest",
			);
			return { status: response.status, body: await response.json() };
		}
		it("returns an explicit DTO from the shared service", async () => {
			const result = await call({ message: " hello ", locale: "es" });
			expect(result).toEqual({
				status: 200,
				body: { message: "hello", locale: "es", requestId: expect.any(String) },
			});
		});
		it.each([
			{ message: "", locale: "en" },
			{ message: "x".repeat(121), locale: "en" },
			{ message: "hello", locale: "xx" },
			{ message: "hello", locale: "en", organizationId: "injected" },
		])(
			"rejects invalid/unknown fields with the same safe error shape",
			async (input) => {
				const result = await call(input);
				expect(result.status).toBe(422);
				expect(result.body).toMatchObject({
					code: "UNPROCESSABLE_CONTENT",
					data: { requestId: expect.any(String), issues: expect.any(Array) },
				});
				expect(JSON.stringify(result.body)).not.toContain("injected");
			},
		);
	});
}
it("generates public OpenAPI from the same schemas", async () => {
	const document = await specification();
	const operation = document.paths?.["/diagnostics/echo"]?.post;
	expect(operation?.responses?.["200"]).toBeDefined();
	expect(operation?.responses?.["422"]).toBeDefined();
	expect(Object.keys(document.paths ?? {})).toContain(
		"/organizations/{organizationId}",
	);
	expect(
		document.paths?.["/organizations"]?.post?.responses?.["401"],
	).toBeDefined();
});
it("returns safe uncached request correlation and rejects invalid resource identifiers", async () => {
	const response = await handleApi(
		new Request("http://localhost/api/v1/organizations/alpha/projects", {
			headers: {
				authorization: "Bearer phase0-alpha",
				"x-request-id": "sensitive-injected-value",
			},
		}),
		"rest",
	);
	expect(response.status).toBe(422);
	expect(response.headers.get("cache-control")).toBe("no-store");
	expect(response.headers.get("x-request-id")).toMatch(/^[a-f0-9-]{36}$/);
});
it("creates a browser-safe inferred client", async () => {
	const requestId = randomUUID();
	const fetcher: typeof fetch = async () =>
		new Response(
			JSON.stringify({ json: { message: "hello", locale: "en", requestId } }),
			{ headers: { "content-type": "application/json" } },
		);
	const output: DiagnosticDto = await createApiClient(
		"http://localhost/api/rpc",
		fetcher,
	).diagnostics.echo({ message: "hello", locale: "en" });
	expect(output.requestId).toBe(requestId);
});
// Compile-time acceptance: public inputs and outputs infer from the contract.
function typeAssertions(api: ApiClient): Promise<DiagnosticDto> {
	// @ts-expect-error Arbitrary locales are not accepted by the typed client.
	void api.diagnostics.echo({ message: "hello", locale: "xx" });
	void api.diagnostics.echo({
		message: "hello",
		locale: "en",
		// @ts-expect-error Tenant/actor claims are not writable diagnostic inputs.
		organizationId: "forged",
	});
	return api.diagnostics.echo({ message: "hello", locale: "en" });
}
void typeAssertions;

for (const transport of ["rpc", "rest"] as const) {
	it(`${transport} refuses spoofed fixture identity and tenant headers`, async () => {
		const headers = {
			"x-user-id": "owner",
			"x-organization-id": "alpha",
			authorization: "Bearer phase0-owner",
		};
		const response = await handleApi(
			new Request(
				transport === "rest"
					? "http://localhost/api/v1/organizations"
					: "http://localhost/api/rpc/organizations/list",
				transport === "rest"
					? { headers }
					: {
							method: "POST",
							headers: { ...headers, "content-type": "application/json" },
							body: JSON.stringify({ json: {} }),
						},
			),
			transport,
		);
		expect(response.status).toBe(401);
		expect(response.headers.get("cache-control")).toBe("no-store");
	});
}

function projectTypeAssertions(api: ApiClient) {
	const organizationId = "10000000-0000-4000-8000-000000000001";
	void api.projects.create({
		organizationId,
		name: "Reference",
		slug: "reference",
		operationKey: "synthetic-create",
		// @ts-expect-error Ownership is derived by the service, never asserted by API callers.
		ownerMembershipId: "20000000-0000-4000-8000-000000000002",
	});
	void api.projects.update({
		organizationId,
		id: "20000000-0000-4000-8000-000000000002",
		version: 1,
		// @ts-expect-error The contract allowlists Project status values.
		status: "unknown",
	});
	return api.projects.list({ organizationId, limit: 20 });
}
void projectTypeAssertions;

describe("dashboard feature switches", () => {
	const organizationId = randomUUID();
	const organizationPath = `/organizations/${organizationId}`;

	async function read(path: string) {
		return handleApi(new Request(`http://localhost/api/v1${path}`), "rest");
	}

	it.each([
		[
			"SEARCH",
			`${organizationPath}/search?query=example`,
			() => client().platform.search({ organizationId, query: "example" }),
		],
		[
			"CUSTOMERS",
			`${organizationPath}/example-customers`,
			() => client().exampleCustomers.list({ organizationId }),
		],
		[
			"API_KEYS",
			`${organizationPath}/service-accounts`,
			() => client().platform.accounts({ organizationId }),
		],
		[
			"PROJECTS",
			`${organizationPath}/projects`,
			() => client().projects.list({ organizationId }),
		],
		[
			"DATA",
			`/platform/bulkList?organizationId=${organizationId}`,
			() => client().dataJobs.list({ organizationId }),
		],
		[
			"INTEGRATIONS_AND_DATA",
			`/platform/integrations?organizationId=${organizationId}`,
			() => client().organizationSettings.integrations({ organizationId }),
		],
	] as const)(
		"keeps %s routes on by default and blocks both transports when disabled",
		async (feature, path, rpc) => {
			const key = `DASHBOARD_${feature}_ENABLED`;
			vi.stubEnv(key, undefined);
			try {
				expect((await read(path)).status).toBe(401);
				vi.stubEnv(key, "false");
				expect((await read(path)).status).toBe(404);
				await expect(rpc()).rejects.toMatchObject({ code: "NOT_FOUND" });
			} finally {
				vi.unstubAllEnvs();
			}
		},
	);

	it("keeps the shared billing read available when either page is enabled", async () => {
		const path = `${organizationPath}/billing`;
		try {
			vi.stubEnv("DASHBOARD_BILLING_ENABLED", "false");
			vi.stubEnv("DASHBOARD_USAGE_ENABLED", "true");
			expect((await read(path)).status).toBe(401);
			vi.stubEnv("DASHBOARD_USAGE_ENABLED", "false");
			expect((await read(path)).status).toBe(404);
			vi.stubEnv("DASHBOARD_BILLING_ENABLED", "true");
			expect((await read(path)).status).toBe(401);
		} finally {
			vi.unstubAllEnvs();
		}
	});
});
