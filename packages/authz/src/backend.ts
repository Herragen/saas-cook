import type { Publication } from "./control";
import { checkContext } from "./fga";
import {
	compileContext,
	compileResourceContext,
	type Permission,
	type ResourcePermission,
} from "./model";
import { evaluateRbac } from "./rbac";

/** Trusted policy inputs loaded under the caller's lifecycle and organization fences. */
export type PolicyCheck =
	| {
			kind: "organization";
			input: Parameters<typeof compileContext>[0];
			permission: Permission;
	  }
	| {
			kind: "resource";
			input: Parameters<typeof compileResourceContext>[0];
			permission: ResourcePermission;
	  };

/**
 * Evaluate a validated policy snapshot against the independently published policy.
 * The caller owns identity, tenant, scopes, lifecycle, readiness and final expiry checks.
 * Returns only a permission decision; transport or invalid-context failures throw.
 */
export async function evaluatePolicy(
	state: Publication,
	check: PolicyCheck,
	openfgaUrl?: string,
): Promise<boolean> {
	const context =
		check.kind === "organization"
			? compileContext(check.input)
			: compileResourceContext(check.input);
	if (state.backend === "rbac") return evaluateRbac(check);
	return checkContext(
		openfgaUrl,
		state.storeId,
		state.modelId,
		context,
		check.permission,
	);
}
