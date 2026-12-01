"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { languageRegionInput } from "@saas-cook/api-contracts/inputs/common";
import {
	Button,
	Combobox,
	NativeSelect,
	NativeSelectOption,
} from "@saas-cook/ui";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useController, useForm } from "react-hook-form";
import type { z } from "zod";
import { localeNames, locales, resolveLocale } from "../i18n/locales";
import { usePersonalSettings } from "./personal-settings-provider";

type RegionInput = z.infer<typeof languageRegionInput>;
const zoneLabel = (zone: string) => zone.replaceAll("_", " ");

/**
 * Renders the localized language and time-zone selectors.
 * @param props - The currently saved display preferences and the account save callback.
 * @returns A form that submits both preferences together with their saved revision.
 */
export function LanguageRegionForm({
	language,
	timeZone,
	expectedVersion,
	onSave,
}: RegionInput & { onSave: (input: RegionInput) => Promise<void> }) {
	const t = useTranslations("LanguageRegion");
	const [zones, setZones] = useState<string[]>([]);
	useEffect(() => {
		setZones(Intl.supportedValuesOf?.("timeZone") ?? []);
	}, []);
	const options = [...new Set(["UTC", ...zones, timeZone])];
	const {
		control,
		handleSubmit,
		register,
		reset,
		formState: { errors, isSubmitting },
	} = useForm<RegionInput>({
		resolver: zodResolver(languageRegionInput),
		defaultValues: { language, timeZone, expectedVersion },
	});
	const { field: zone } = useController({ control, name: "timeZone" });
	useEffect(() => {
		reset({ language, timeZone, expectedVersion });
	}, [language, timeZone, expectedVersion, reset]);
	return (
		<form
			className="grid max-w-sm gap-4"
			aria-busy={isSubmitting}
			noValidate
			onSubmit={handleSubmit(async (input) => {
				if (!isSubmitting) await onSave(input);
			})}
		>
			<div className="grid gap-2">
				<label htmlFor="account-language">{t("language")}</label>
				<NativeSelect
					id="account-language"
					disabled={isSubmitting}
					{...register("language")}
				>
					{locales.map((locale) => (
						<NativeSelectOption key={locale} value={locale} lang={locale}>
							{localeNames[locale]}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</div>
			<div className="grid gap-2">
				<label htmlFor="account-time-zone">{t("timeZone")}</label>
				<Combobox
					id="account-time-zone"
					ref={zone.ref}
					onBlur={zone.onBlur}
					value={zone.value || null}
					onValueChange={(value) => zone.onChange(value ?? "")}
					items={options}
					itemToStringLabel={zoneLabel}
					filter={(item, query) =>
						zoneLabel(item)
							.toLowerCase()
							.includes(zoneLabel(query.trim()).toLowerCase())
					}
					placeholder={t("searchTimeZones")}
					triggerLabel={t("showTimeZones")}
					emptyMessage={t("noTimeZones")}
					disabled={isSubmitting}
					aria-invalid={Boolean(errors.timeZone)}
					aria-describedby={
						errors.timeZone ? "account-time-zone-error" : undefined
					}
				/>
				{errors.timeZone && (
					<p
						id="account-time-zone-error"
						role="alert"
						className="text-destructive"
					>
						{t("invalidTimeZone")}
					</p>
				)}
			</div>
			<div>
				<Button type="submit" disabled={isSubmitting}>
					{isSubmitting ? t("saving") : t("save")}
				</Button>
			</div>
		</form>
	);
}

/** Loads and saves the current account's display preferences through the personal settings provider. */
export function LanguageRegionSettings() {
	const t = useTranslations("LanguageRegion");
	const locale = resolveLocale(useLocale());
	const personal = usePersonalSettings();
	const [status, setStatus] = useState<
		"idle" | "saved" | "conflict" | "failed"
	>("idle");
	const region = personal?.settings?.region;
	return (
		<>
			<div className="account-section-intro">
				<div>
					<h2>{t("title")}</h2>
					<p>{t("description")}</p>
				</div>
			</div>
			{region ? (
				<LanguageRegionForm
					language={region.language ?? locale}
					timeZone={region.timeZone ?? "UTC"}
					expectedVersion={region.version}
					onSave={async (input) => {
						setStatus("idle");
						try {
							if (!(await personal?.changeRegion(input))) return;
							if (input.language !== locale) {
								const url = new URL(window.location.href);
								url.pathname = `/${input.language}/account`;
								url.hash = "language-region";
								window.location.assign(url.href);
							} else setStatus("saved");
						} catch (error) {
							setStatus(
								(error as { code?: string }).code === "conflict"
									? "conflict"
									: "failed",
							);
						}
					}}
				/>
			) : personal?.status === "error" ? (
				<Button
					variant="secondary"
					onClick={() => {
						void personal.refresh().catch(() => setStatus("failed"));
					}}
				>
					{t("retry")}
				</Button>
			) : (
				<p role="status">{t("loading")}</p>
			)}
			{status === "saved" && (
				<p className="mt-3" role="status">
					{t(status)}
				</p>
			)}
			{(status === "conflict" || status === "failed") && (
				<p className="mt-3 text-destructive" role="alert">
					{t(status)}
				</p>
			)}
		</>
	);
}
