"use client";

import type { ProjectDto } from "@saas-cook/api-contracts";
import {
	projectDescription,
	projectSettingsUpdate,
	resourceName,
} from "@saas-cook/api-contracts/inputs/resources";
import {
	Button,
	Input,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
	Textarea,
} from "@saas-cook/ui";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { DashboardShell } from "../../components/dashboard-shell";
import { ResourceActivity } from "../platform/activity";
import { api, websiteError } from "./client";

type Props = { organizationId: string; projectId: string };
type Settings = Awaited<
	ReturnType<ReturnType<typeof api>["projects"]["domains"]>
>;
type ErrorKey = ReturnType<typeof websiteError>;

const tabs = ["settings", "activity"] as const;

/** Show the settings and activity for an authorized Project. */
export function ProjectSettings({ organizationId, projectId }: Props) {
	const t = useTranslations("ProjectSettings");
	const [tab, setTab] = useState("settings");
	const [project, setProject] = useState<ProjectDto>();
	const [error, setError] = useState<ErrorKey>();

	useEffect(() => {
		let active = true;
		void api()
			.projects.get({ organizationId, id: projectId })
			.then((value) => {
				if (active) setProject(value);
			})
			.catch((failure) => {
				if (active) setError(websiteError(failure));
			});
		return () => {
			active = false;
		};
	}, [organizationId, projectId]);

	return (
		<DashboardShell section="projects" organizationId={organizationId}>
			{error && (
				<p role="alert" className="text-destructive">
					{t(error)}
				</p>
			)}
			{!project && !error && <p role="status">{t("loading")}</p>}
			{project && (
				<div className="grid gap-5">
					<header className="flex flex-wrap items-start justify-between gap-4">
						<div className="grid min-w-0 flex-1 gap-2">
							<h1 className="text-2xl font-semibold wrap-anywhere">
								{project.name}
							</h1>
							{project.description && (
								<p className="dashboard-description whitespace-pre-wrap wrap-anywhere">
									{project.description}
								</p>
							)}
						</div>
					</header>
					<Tabs value={tab} onValueChange={setTab}>
						<TabsList variant="line" aria-label={t("navigate")}>
							{tabs.map((item) => (
								<TabsTrigger key={item} value={item}>
									{t(item)}
								</TabsTrigger>
							))}
						</TabsList>
						<TabsContent value="settings">
							<SettingsForm
								project={project}
								onSave={({ name, description, primaryDomain, version }) =>
									setProject(
										(previous) =>
											previous && {
												...previous,
												name,
												description,
												primaryDomain,
												version,
											},
									)
								}
							/>
						</TabsContent>
						<TabsContent value="activity">
							<ResourceActivity
								organizationId={organizationId}
								resourceType="project"
								resourceId={projectId}
							/>
						</TabsContent>
					</Tabs>
				</div>
			)}
		</DashboardShell>
	);
}

function SettingsForm({
	project,
	onSave,
}: {
	project: ProjectDto;
	onSave: (
		value: Pick<
			ProjectDto,
			"name" | "description" | "primaryDomain" | "version"
		>,
	) => void;
}) {
	const t = useTranslations("ProjectSettings");
	const { organizationId, id } = project;
	const [settings, setSettings] = useState<Settings>();
	const [limited, setLimited] = useState(false);
	const [loadError, setLoadError] = useState<ErrorKey>();
	const [feedback, setFeedback] = useState<
		ErrorKey | "invalidDomains" | "invalidDetails"
	>();
	const [pending, setPending] = useState(false);
	const [saved, setSaved] = useState(false);
	useEffect(() => {
		let active = true;
		void api()
			.projects.domains({ organizationId, id })
			.then((result) => {
				if (active) setSettings(result);
			})
			.catch((error) => {
				if (!active) return;
				const key = websiteError(error);
				if (key === "denied") setLimited(true);
				else setLoadError(key);
			});
		return () => {
			active = false;
		};
	}, [organizationId, id]);

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (pending || (!settings && !limited)) return;
		const fields = new FormData(event.currentTarget);
		const name = resourceName.safeParse(fields.get("name"));
		const description = projectDescription.safeParse(fields.get("description"));
		setSaved(false);
		if (!name.success || !description.success)
			return setFeedback("invalidDetails");
		setPending(true);
		setFeedback(undefined);
		try {
			if (settings) {
				const next = projectSettingsUpdate.safeParse({
					id,
					version: settings.version,
					name: name.data,
					description: description.data,
					primaryDomain: fields.get("primary"),
					additionalDomains: String(fields.get("additional"))
						.split(/\r?\n/)
						.map((hostname) => hostname.trim())
						.filter(Boolean),
				});
				if (!next.success) return setFeedback("invalidDomains");
				const result = await api().projects.setDomains({
					organizationId,
					...next.data,
				});
				setSettings(result);
				onSave(result);
			} else {
				onSave(
					await api().projects.update({
						organizationId,
						id,
						version: project.version,
						name: name.data,
						description: description.data,
					}),
				);
			}
			setSaved(true);
		} catch (error) {
			setFeedback(websiteError(error));
		} finally {
			setPending(false);
		}
	}

	const value = settings ?? project;
	return (
		<div className="grid gap-4">
			{loadError && (
				<p role="alert" className="text-destructive">
					{t(loadError)}
				</p>
			)}
			{!settings && !limited && !loadError && (
				<p role="status">{t("loading")}</p>
			)}
			{limited && (
				<p className="text-muted-foreground">{t("domainsManageOnly")}</p>
			)}
			{(settings || limited) && (
				<form
					key={value.version}
					className="grid max-w-lg gap-4"
					onSubmit={save}
				>
					<div className="grid gap-2">
						<label
							htmlFor="settings-project-name"
							className="text-[13px] font-medium"
						>
							{t("name")}
						</label>
						<Input
							id="settings-project-name"
							name="name"
							defaultValue={value.name}
							required
							maxLength={80}
							disabled={pending}
						/>
					</div>
					<div className="grid gap-2">
						<label
							htmlFor="settings-project-description"
							className="text-[13px] font-medium"
						>
							{t("description")}
						</label>
						<Textarea
							id="settings-project-description"
							name="description"
							defaultValue={value.description}
							rows={3}
							maxLength={4000}
							disabled={pending}
						/>
					</div>
					{settings && (
						<>
							<div className="grid gap-2">
								<label
									htmlFor="primary-domain"
									className="text-[13px] font-medium"
								>
									{t("primary")}
								</label>
								<Input
									id="primary-domain"
									name="primary"
									defaultValue={settings.primaryDomain ?? ""}
									placeholder="example.com"
									required
									maxLength={253}
									disabled={pending}
								/>
							</div>
							<div className="grid gap-2">
								<label
									htmlFor="additional-domains"
									className="text-[13px] font-medium"
								>
									{t("additional")}
								</label>
								<Textarea
									id="additional-domains"
									name="additional"
									defaultValue={settings.additionalDomains.join("\n")}
									rows={4}
									disabled={pending}
								/>
							</div>
						</>
					)}
					<Button
						type="submit"
						className="justify-self-start"
						disabled={pending}
					>
						{pending ? t("saving") : t("saveSettings")}
					</Button>
				</form>
			)}
			{feedback && (
				<p role="alert" className="text-destructive">
					{t(feedback)}
				</p>
			)}
			{saved && <p role="status">{t("savedSettings")}</p>}
		</div>
	);
}
