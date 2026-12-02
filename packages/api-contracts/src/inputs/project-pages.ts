import { z } from "zod";
import { operationKey, publicId } from "./common";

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

const domainFields = {
	primaryDomain: projectHostname,
	additionalDomains: z.array(projectHostname).max(25).optional(),
};
const duplicateHostname = {
	path: ["additionalDomains"],
	message: "Each hostname must be different",
};
function distinctHostnames({
	primaryDomain,
	additionalDomains = [],
}: {
	primaryDomain?: string;
	additionalDomains?: string[];
}) {
	return (
		new Set([primaryDomain, ...additionalDomains]).size ===
		additionalDomains.length + 1
	);
}

export const domainSettings = z
	.strictObject(domainFields)
	.refine(distinctHostnames, duplicateHostname);

export const projectCreateDomains = z
	.strictObject({ ...domainFields, primaryDomain: projectHostname.optional() })
	.refine(
		({ primaryDomain, additionalDomains }) =>
			primaryDomain !== undefined || !additionalDomains?.length,
		{
			path: ["primaryDomain"],
			message: "A primary hostname is required with additional hostnames",
		},
	)
	.refine(distinctHostnames, duplicateHostname);

export const projectVersion = z.number().int().min(1).max(2147483647);
export const projectDomainUpdate = domainSettings.safeExtend({
	id: publicId,
	version: projectVersion,
});

/**
 * Normalize a website path for exact matching. Query and fragment are excluded,
 * trailing slashes collapse to the same route, and path case is preserved.
 */
export const pagePath = z
	.string()
	.trim()
	.min(1)
	.max(2048)
	.transform((value, ctx) => {
		const path = value.split(/[?#]/, 1)[0];
		if (
			path.startsWith("/") &&
			!path.startsWith("//") &&
			// biome-ignore lint/suspicious/noControlCharactersInRegex: Reject ambiguous browser URL parsing.
			!/[\\\u0000-\u001f\u007f]/.test(path)
		) {
			const url = URL.parse(path, "https://example.invalid");
			const result = url?.pathname.replace(/\/+$/, "") || "/";
			if (result.length <= 2048 && !result.startsWith("//")) return result;
		}
		ctx.addIssue({ code: "custom", message: "Enter a path starting with /" });
		return z.NEVER;
	})
	.pipe(z.string().min(1).max(2048));

export const projectPageReference = z.strictObject({
	projectId: publicId,
	pageId: publicId,
});
export const projectPageVersion = projectPageReference.extend({
	version: projectVersion,
});
export const projectPageSearch = z.string().trim().max(120);
export const newPagePath = z
	.string()
	.trim()
	.transform((path) => (path.startsWith("/") ? path : `/${path}`))
	.prefault("/")
	.pipe(pagePath);
export const projectPageCreate = z.strictObject({
	projectId: publicId,
	path: newPagePath,
	includeSubpages: z.boolean().optional(),
	operationKey,
});
export const workflowDocument = z
	.string()
	.min(1)
	.max(512 * 1024);
export const projectPageSave = projectPageVersion.extend({
	path: pagePath,
	workflow: workflowDocument,
});
export const projectPageStatus = z.enum(["active", "inactive", "archived"]);
export const projectPageManage = projectPageVersion.extend({
	command: z.discriminatedUnion("action", [
		z.strictObject({
			action: z.enum(["archive", "restore", "activate", "disable"]),
		}),
		z.strictObject({ action: z.literal("rename"), path: newPagePath }),
		z.strictObject({ action: z.literal("subpages"), enabled: z.boolean() }),
	]),
});

/**
 * Return the canonical hostname of a serialized HTTP(S) origin on its default
 * port, or null if it cannot be used for public workflow delivery.
 */
export function websiteOriginHostname(value: string | null) {
	if (!value || value.length > 270) return null;
	const url = URL.parse(value);
	if (
		!url ||
		url.origin !== value ||
		url.port ||
		(url.protocol !== "http:" && url.protocol !== "https:")
	)
		return null;
	return hostname(url.hostname);
}
