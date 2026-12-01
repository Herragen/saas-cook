import { z } from "zod";
import { initialVersion, resourceSlug } from "./common";

const displayName = z.string().trim().min(1).max(80);
export const teamFields = z.strictObject({ name: displayName });
export const organizationNameFields = z.strictObject({ name: displayName });
export const organizationFields = organizationNameFields.extend({
	slug: resourceSlug,
});
export const invitationFields = z.strictObject({
	email: z.email(),
	role: z.enum(["admin", "member", "billing"]),
});
export const seatCapacity = z.number().int().min(0).max(100000);

const brandColor = z
	.string()
	.trim()
	.toLowerCase()
	.regex(/^#[0-9a-f]{6}$/);
export const organizationBrandingFields = z.strictObject({
	primaryColor: brandColor,
	secondaryColor: brandColor,
	accentColor: brandColor,
});
export const organizationBrandingInput = organizationBrandingFields.extend({
	expectedVersion: initialVersion,
});
