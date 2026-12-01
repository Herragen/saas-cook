import { z } from "zod";

const sessionId = z.string().min(1).max(128);

/** Display fields for a session. The ID identifies a row and grants no access. */
export const accountSessionInventory = z.array(
	z.object({
		id: sessionId,
		createdAt: z.iso.datetime(),
		expiresAt: z.iso.datetime(),
	}),
);

/** Selects a session for server-side revocation within the authenticated account. */
export const revokeAccountSessionInput = z.strictObject({
	sessionId,
});
