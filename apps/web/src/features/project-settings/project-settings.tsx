"use client";

import type { ProjectDto } from "@saas-cook/api-contracts";
import {
	projectDescription,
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
		<DashboardShell
			section="projects"
			organizationId={organizationId}
			projectName={project?.name}
		>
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
							<SettingsForm project={project} onSave={setProject} />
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
	onSave: (value: ProjectDto) => void;
}) {
	const t = useTranslations("ProjectSettings");
	const { organizationId, id } = project;
	const [feedback, setFeedback] = useState<ErrorKey | "invalidDetails">();
	const [pending, setPending] = useState(false);
	const [saved, setSaved] = useState(false);

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (pending) return;
		const fields = new FormData(event.currentTarget);
		const name = resourceName.safeParse(fields.get("name"));
		const description = projectDescription.safeParse(fields.get("description"));
		setSaved(false);
		if (!name.success || !description.success)
			return setFeedback("invalidDetails");
		setPending(true);
		setFeedback(undefined);
		try {
			onSave(
				await api().projects.update({
					organizationId,
					id,
					version: project.version,
					name: name.data,
					description: description.data,
				}),
			);
			setSaved(true);
		} catch (error) {
			setFeedback(websiteError(error));
		} finally {
			setPending(false);
		}
	}

	return (
		<div className="grid gap-4">
			<form
				key={project.version}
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
						defaultValue={project.name}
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
						defaultValue={project.description}
						rows={3}
						maxLength={4000}
						disabled={pending}
					/>
				</div>
				<Button type="submit" className="justify-self-start" disabled={pending}>
					{pending ? t("saving") : t("saveSettings")}
				</Button>
			</form>
			{feedback && (
				<p role="alert" className="text-destructive">
					{t(feedback)}
				</p>
			)}
			{saved && <p role="status">{t("savedSettings")}</p>}
		</div>
	);
}
