"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
	type ProjectFormValues,
	projectFormFields as schema,
} from "@saas-cook/api-contracts/inputs/resources";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { useForm } from "react-hook-form";

export type { ProjectFormValues } from "@saas-cook/api-contracts/inputs/resources";

import { Button } from "./button";
import { DialogFooter } from "./dialog";
import { Input } from "./input";
import { NativeSelect, NativeSelectOption } from "./native-select";
import { Separator } from "./separator";
import { Textarea } from "./textarea";
import { useSlugSuggestion } from "./use-slug-suggestion";

/**
 * Renders a localized Project form with shared field validation.
 * @param props - Optional initial values, pending and dialog layout flags, and save or cancel callbacks.
 * @returns A create or edit form that submits valid values and disables actions while saving.
 */
export function ProjectForm({
	initial,
	busy = false,
	inDialog = false,
	onSave,
	onCancel,
}: {
	initial?: ProjectFormValues;
	busy?: boolean;
	inDialog?: boolean;
	onSave: (value: ProjectFormValues) => Promise<void>;
	onCancel?: () => void;
}) {
	const t = useTranslations("Projects");
	const id = useId();
	const {
		register,
		setValue,
		handleSubmit,
		formState: { errors, isSubmitted, isSubmitting },
	} = useForm<ProjectFormValues>({
		resolver: zodResolver(schema),
		defaultValues: initial ?? {
			name: "",
			slug: "",
			description: "",
			status: "active",
		},
	});
	const slugSuggestion = useSlugSuggestion("project", (slug) => {
		setValue("slug", slug, { shouldDirty: true, shouldValidate: isSubmitted });
	});
	const pending = busy || isSubmitting;
	const saveButton = (
		<Button type="submit" disabled={pending}>
			{pending ? t("saving") : initial ? t("save") : t("create")}
		</Button>
	);
	const cancelButton = onCancel && (
		<Button
			type="button"
			variant={inDialog ? "secondary" : "primary"}
			className={
				inDialog
					? undefined
					: "border border-border bg-background text-foreground hover:bg-muted"
			}
			disabled={pending}
			onClick={onCancel}
		>
			{t("cancel")}
		</Button>
	);
	return (
		<form
			className="grid gap-field text-sm"
			aria-busy={pending}
			noValidate
			onSubmit={handleSubmit(async (value) => {
				if (!pending) await onSave(value);
			})}
		>
			<div className="grid gap-2">
				<label htmlFor={`${id}-name`}>{t("name")}</label>
				<Input
					id={`${id}-name`}
					autoComplete="off"
					disabled={pending}
					aria-invalid={Boolean(errors.name)}
					aria-describedby={errors.name ? `${id}-name-error` : undefined}
					{...register("name", {
						onChange: initial ? undefined : slugSuggestion.onNameChange,
					})}
				/>
				{errors.name && (
					<p id={`${id}-name-error`} role="alert" className="text-destructive">
						{t("nameInvalid")}
					</p>
				)}
			</div>
			{!initial && (
				<div className="grid gap-2">
					<label htmlFor={`${id}-slug`}>{t("slug")}</label>
					<Input
						id={`${id}-slug`}
						disabled={pending}
						autoComplete="off"
						aria-invalid={Boolean(errors.slug)}
						aria-describedby={`${id}-slug-hint${errors.slug ? ` ${id}-slug-error` : ""}`}
						{...register("slug", {
							onChange: slugSuggestion.onSlugChange,
						})}
					/>
					<p id={`${id}-slug-hint`} className="text-sm text-muted-foreground">
						{t("slugHint")}
					</p>
					{errors.slug && (
						<p
							id={`${id}-slug-error`}
							role="alert"
							className="text-destructive"
						>
							{t("slugInvalid")}
						</p>
					)}
				</div>
			)}
			{!initial && (
				<div className="grid gap-2">
					<label htmlFor={`${id}-domain`}>{t("primaryDomain")}</label>
					<Input
						id={`${id}-domain`}
						placeholder="example.com"
						autoComplete="off"
						disabled={pending}
						aria-invalid={Boolean(errors.primaryDomain)}
						aria-describedby={
							errors.primaryDomain ? `${id}-domain-error` : undefined
						}
						{...register("primaryDomain", {
							setValueAs: (value: string) => value.trim() || undefined,
						})}
					/>
					{errors.primaryDomain && (
						<p
							id={`${id}-domain-error`}
							role="alert"
							className="text-destructive"
						>
							{t("primaryDomainInvalid")}
						</p>
					)}
				</div>
			)}
			<div className="grid gap-2">
				<label htmlFor={`${id}-description`}>{t("description")}</label>
				<Textarea
					id={`${id}-description`}
					className="min-h-28 resize-y rounded-md border border-input bg-background p-3 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
					disabled={pending}
					aria-invalid={Boolean(errors.description)}
					aria-describedby={
						errors.description ? `${id}-description-error` : undefined
					}
					{...register("description")}
				/>
				{errors.description && (
					<p
						id={`${id}-description-error`}
						role="alert"
						className="text-destructive"
					>
						{t("descriptionInvalid")}
					</p>
				)}
			</div>
			{initial && (
				<div className="grid gap-2">
					<label htmlFor={`${id}-status`}>{t("status")}</label>
					<NativeSelect
						id={`${id}-status`}
						disabled={pending}
						className="min-h-10 rounded-md border border-input bg-background p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
						{...register("status")}
					>
						<NativeSelectOption value="active">
							{t("active")}
						</NativeSelectOption>
						<NativeSelectOption value="inactive">
							{t("inactive")}
						</NativeSelectOption>
						<NativeSelectOption value="completed">
							{t("completed")}
						</NativeSelectOption>
						<NativeSelectOption value="archived">
							{t("archived")}
						</NativeSelectOption>
					</NativeSelect>
				</div>
			)}
			{inDialog ? (
				<>
					<div className="mx-2 mt-2">
						<Separator aria-hidden="true" />
					</div>
					<DialogFooter className="pt-2">
						{cancelButton}
						{saveButton}
					</DialogFooter>
				</>
			) : (
				<div className="flex flex-wrap gap-3 border-t border-border pt-5">
					{saveButton}
					{cancelButton}
				</div>
			)}
		</form>
	);
}
