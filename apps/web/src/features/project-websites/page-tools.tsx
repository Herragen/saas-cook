"use client";

import { newPagePath } from "@saas-cook/api-contracts/inputs/project-pages";
import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	Input,
} from "@saas-cook/ui";
import {
	Archive,
	ArchiveRestore,
	Ellipsis,
	GitFork,
	Pencil,
	Power,
	PowerOff,
	Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useRef, useState } from "react";
import { api, websiteError } from "./client";

type Client = ReturnType<typeof api>["pages"];
type Page = Awaited<ReturnType<Client["manage"]>>;
type Command = Parameters<Client["manage"]>[0]["command"];
type ErrorKey = ReturnType<typeof websiteError> | "invalidPath";
type DialogAction = "delete" | "rename";

/** Render versioned management actions for one Page and confirm removal or a path change. */
export function PageTools({
	organizationId,
	projectId,
	page,
	name,
	onChange,
	onFocusFallback,
}: {
	organizationId: string;
	projectId: string;
	page: Page;
	name: string;
	onChange: (next: Page | null) => void;
	onFocusFallback: () => void;
}) {
	const t = useTranslations("ProjectWebsites");
	const pathId = useId();
	const [dialog, setDialog] = useState<DialogAction>();
	const [error, setError] = useState<ErrorKey>();
	const [pending, setPending] = useState(false);
	const locked = useRef(false);
	const menuTrigger = useRef<HTMLButtonElement>(null);
	const controls = [
		page.status === "archived"
			? {
					label: "restorePage",
					icon: ArchiveRestore,
					action: "restore" as const,
					key: "archive",
				}
			: {
					label: "archivePage",
					icon: Archive,
					action: "archive" as const,
					key: "archive",
				},
		{ label: "removePage", icon: Trash2, action: "delete", key: "delete" },
		page.status === "inactive"
			? {
					label: "activatePage",
					icon: Power,
					action: "activate" as const,
					key: "power",
				}
			: {
					label: "disablePage",
					icon: PowerOff,
					action: "disable" as const,
					key: "power",
				},
		{
			label: page.includeSubpages ? "excludeSubpages" : "includeSubpages",
			icon: GitFork,
			action: "subpages",
			key: "subpages",
		},
		{ label: "editPath", icon: Pencil, action: "rename", key: "rename" },
	] as const;

	async function apply(command: Command | { action: "delete" }) {
		if (locked.current) return;
		locked.current = true;
		setPending(true);
		setError(undefined);
		try {
			const pages = api().pages;
			const input = {
				organizationId,
				projectId,
				pageId: page.id,
				version: page.version,
			};
			if (command.action === "delete") {
				await pages.delete(input);
				setDialog(undefined);
				onChange(null);
			} else {
				const next = await pages.manage({ ...input, command });
				setDialog(undefined);
				onChange(next);
			}
		} catch (failure) {
			setError(websiteError(failure));
		} finally {
			locked.current = false;
			setPending(false);
		}
	}

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (dialog === "delete") {
			void apply({ action: "delete" });
		} else if (dialog === "rename") {
			const path = newPagePath.safeParse(
				new FormData(event.currentTarget).get("path"),
			);
			if (!path.success) setError("invalidPath");
			else void apply({ action: "rename", path: path.data });
		}
	}

	return (
		<div className="grid justify-items-end gap-1">
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						ref={menuTrigger}
						variant="ghost"
						size="icon"
						aria-label={t("pageActions", { path: name })}
						aria-disabled={pending}
					>
						<Ellipsis aria-hidden="true" className="size-5" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					onCloseAutoFocus={(event) => {
						if (dialog) event.preventDefault();
					}}
				>
					{controls.map(({ label, icon: Icon, action, key }) => (
						<DropdownMenuItem
							key={key}
							className={
								action === "delete"
									? "gap-2 text-destructive focus:text-destructive"
									: "gap-2"
							}
							disabled={
								pending ||
								(page.status === "archived" &&
									(action === "disable" || action === "subpages"))
							}
							onSelect={() => {
								if (locked.current) return;
								if (action === "rename" || action === "delete") {
									setError(undefined);
									setDialog(action);
								} else if (action === "subpages") {
									void apply({ action, enabled: !page.includeSubpages });
								} else {
									void apply({ action });
								}
							}}
						>
							<Icon aria-hidden="true" className="size-4" />
							{t(label)}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
			{pending && !dialog && <span role="status">{t("saving")}</span>}
			{error && !dialog && (
				<p className="max-w-xs text-sm text-destructive" role="alert">
					{t(error)}
				</p>
			)}
			<Dialog
				open={!!dialog}
				onOpenChange={(open) => {
					if (!open && !locked.current) {
						setDialog(undefined);
						setError(undefined);
					}
				}}
			>
				<DialogContent
					className="sm:max-w-md"
					showCloseButton={false}
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						if (menuTrigger.current) menuTrigger.current.focus();
						else onFocusFallback();
					}}
				>
					<form className="grid gap-4" onSubmit={submit}>
						<DialogHeader>
							<DialogTitle>
								{t(dialog === "delete" ? "removePage" : "editPath")}
							</DialogTitle>
							<DialogDescription>
								{t(dialog === "delete" ? "removePageHelp" : "editPathHelp", {
									path: page.path,
								})}
							</DialogDescription>
						</DialogHeader>
						{dialog === "rename" && (
							<label className="grid gap-1" htmlFor={pathId}>
								{t("path")}
								<Input
									id={pathId}
									name="path"
									defaultValue={page.path}
									maxLength={2048}
									disabled={pending}
								/>
							</label>
						)}
						{error && (
							<p className="text-destructive" role="alert">
								{t(error)}
							</p>
						)}
						<DialogFooter>
							<Button
								variant="secondary"
								disabled={pending}
								onClick={() => setDialog(undefined)}
							>
								{t("cancelPageAction")}
							</Button>
							<Button
								type="submit"
								variant={dialog === "delete" ? "destructive" : "primary"}
								disabled={pending}
							>
								{t(
									pending
										? "saving"
										: dialog === "delete"
											? "removePage"
											: "savePath",
								)}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</div>
	);
}
