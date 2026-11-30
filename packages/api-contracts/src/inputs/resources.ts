import { z } from "zod";
import { publicId, resourceSlug } from "./common";

export const resourceName = z.string().trim().min(2).max(80);
export const projectDescription = z.string().max(4000);
export const projectStatus = z.enum([
	"active",
	"inactive",
	"completed",
	"archived",
]);
const hostnamePattern =
	/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Canonicalize a DNS hostname, including IDNs and a trailing DNS root dot. */
function hostname(value: string) {
	if (/[\s/:@?#%\\]/u.test(value)) return null;
	const host = URL.parse(`https://${value}`)?.hostname.replace(/\.$/, "");
	return host &&
		host.length <= 253 &&
		hostnamePattern.test(host) &&
		!/^[\d.]+$/.test(host)
		? host
		: null;
}

export const projectHostname = z
	.string()
	.trim()
	.min(1)
	.max(253)
	.transform((value, ctx) => {
		const host = hostname(value);
		if (host) return host;
		ctx.addIssue({
			code: "custom",
			message: "Enter a hostname such as example.com",
		});
		return z.NEVER;
	})
	.pipe(z.string().min(1).max(253));

export const domainSettings = z
	.strictObject({
		primaryDomain: projectHostname,
		additionalDomains: z.array(projectHostname).max(25).optional(),
	})
	.refine(
		({ primaryDomain, additionalDomains = [] }) =>
			new Set([primaryDomain, ...additionalDomains]).size ===
			additionalDomains.length + 1,
		{ path: ["additionalDomains"], message: "Each hostname must be different" },
	);

export const projectVersion = z.number().int().min(1).max(2147483647);
export const projectDomainUpdate = domainSettings.safeExtend({
	id: publicId,
	version: projectVersion,
});

export const projectSettingsUpdate = projectDomainUpdate.safeExtend({
	name: resourceName.optional(),
	description: projectDescription.optional(),
});
export const projectFormFields = z.strictObject({
	name: resourceName,
	slug: resourceSlug,
	description: projectDescription,
	status: projectStatus,
	primaryDomain: projectHostname.optional(),
});
export type ProjectFormValues = z.infer<typeof projectFormFields>;
