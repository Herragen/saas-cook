import type { PolicyCheck } from "./backend";

/**
 * Evaluate the fixed scoped-role policy using a trusted, current source snapshot.
 * Inputs must have passed the shared tenant, identity, scope and lifecycle guards.
 * Returns false for unsupported permissions; performs no I/O or persistent writes.
 */
export function evaluateRbac(check: PolicyCheck): boolean {
	const { input, permission } = check;
	const administrator = input.role === "owner" || input.role === "admin";
	if (check.kind === "organization") {
		if (check.input.teamId) {
			return permission === "manage"
				? administrator
				: permission === "read" &&
						(administrator || check.input.teamMember === true);
		}
		if (permission === "read") return true;
		if (permission === "manage") return administrator;
		if (permission === "transfer") return input.role === "owner";
		return (
			permission === "billing" &&
			(input.role === "owner" || input.role === "billing")
		);
	}
	if (check.input.target.type === "organization") {
		if (permission === "read") return true;
		if (permission === "create") return check.input.creator;
		return (
			permission === "manage" &&
			administrator &&
			check.input.actorType === "user"
		);
	}
	if (administrator && check.input.actorType === "user")
		return ["read", "update", "manage", "share", "delete", "restore"].includes(
			permission,
		);
	const grants = check.input.grants;
	if (grants.some((g) => g.relation === "denied")) return false;
	if (permission === "read")
		return grants.some((g) =>
			["viewer", "editor", "manager"].includes(g.relation),
		);
	if (permission === "update")
		return grants.some((g) => ["editor", "manager"].includes(g.relation));
	return (
		["manage", "share", "delete", "restore"].includes(permission) &&
		grants.some((g) => g.relation === "manager")
	);
}
