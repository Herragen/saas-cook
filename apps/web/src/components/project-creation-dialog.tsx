"use client";

import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
	ProjectForm,
	type ProjectFormValues,
} from "@saas-cook/ui";
import { useTranslations } from "next-intl";
import type { ReactElement, ReactNode } from "react";

/**
 * Opens the shared Project form in a localized dialog over the project list.
 * @param props - The trigger, open and pending states, save callback, and operation feedback.
 * @returns A dialog that keeps the form available after a failed save and blocks dismissal while saving.
 */
export function ProjectCreationDialog({
	trigger,
	open,
	busy,
	feedback,
	onOpenChange,
	onSave,
}: {
	trigger: ReactElement;
	open: boolean;
	busy: boolean;
	feedback?: ReactNode;
	onOpenChange: (open: boolean) => void;
	onSave: (value: ProjectFormValues) => Promise<void>;
}) {
	const t = useTranslations("Projects");
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<DialogContent
				className="max-w-lg"
				showCloseButton={false}
				onInteractOutside={(event) => event.preventDefault()}
				onEscapeKeyDown={(event) => {
					if (busy) event.preventDefault();
				}}
			>
				<DialogHeader>
					<DialogTitle>{t("newProject")}</DialogTitle>
					<DialogDescription>{t("createHint")}</DialogDescription>
				</DialogHeader>
				<div className="mt-5">
					{feedback}
					<ProjectForm
						inDialog
						busy={busy}
						onSave={onSave}
						onCancel={() => onOpenChange(false)}
					/>
				</div>
			</DialogContent>
		</Dialog>
	);
}
