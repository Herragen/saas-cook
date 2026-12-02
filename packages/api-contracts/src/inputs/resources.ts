import { z } from "zod";
import { resourceSlug } from "./common";
import { projectDomainUpdate, projectHostname } from "./project-pages";

export const resourceName = z.string().trim().min(2).max(80);
export const projectDescription = z.string().max(4000);
export const projectStatus = z.enum([
	"active",
	"inactive",
	"completed",
	"archived",
]);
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
