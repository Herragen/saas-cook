"use client";

import { newPagePath } from "@saas-cook/api-contracts/inputs/project-pages";
import {
	Button,
	Checkbox,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
	Input,
} from "@saas-cook/ui";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useRef, useState } from "react";
import { api, websiteError } from "./client";
import "../../components/project-list-controls.css";

/**
 * Collect a Page path and coverage setting, then open the new draft canvas.
 * @param props - Organization and Project select the authorized API context, and base is the Project's dashboard URL.
 * @returns A modal trigger and form that keeps the same operation key when retrying an unchanged submission.
 */
export function ConnectPageDialog({
	organizationId,
	projectId,
	base,
}: {
	organizationId: string;
	projectId: string;
	base: string;
}) {
	const t = useTranslations("ProjectWebsites");
	const router = useRouter();
	const pathId = useId();
	const subpagesId = useId();
	const [open, setOpen] = useState(false);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<
		ReturnType<typeof websiteError> | "invalidPath"
	>();
	const inFlight = useRef(false);
	const command = useRef<{
		path: string;
		includeSubpages: boolean;
		key: string;
	}>(null);

	async function connect(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (inFlight.current) return;
		const fields = new FormData(event.currentTarget);
		const path = newPagePath.safeParse(fields.get("path"));
		if (!path.success) {
			setError("invalidPath");
			return;
		}
		const includeSubpages = fields.has("includeSubpages");
		if (
			command.current?.path !== path.data ||
			command.current.includeSubpages !== includeSubpages
		)
			command.current = {
				path: path.data,
				includeSubpages,
				key: crypto.randomUUID(),
			};

		inFlight.current = true;
		setPending(true);
		setError(undefined);
		try {
			const result = await api().pages.create({
				organizationId,
				projectId,
				path: path.data,
				includeSubpages,
				operationKey: command.current.key,
			});
			setOpen(false);
			router.push(`${base}/pages/${result.id}`);
		} catch (failure) {
			setError(websiteError(failure));
		} finally {
			inFlight.current = false;
			setPending(false);
		}
	}

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (inFlight.current) return;
				setError(undefined);
				setOpen(next);
			}}
		>
			<DialogTrigger asChild>
				<Button className="ms-auto gap-2">
					<Plus className="size-4" aria-hidden="true" />
					{t("create")}
				</Button>
			</DialogTrigger>
			<DialogContent className="sm:max-w-md" showCloseButton={false}>
				<form className="grid gap-4" onSubmit={connect}>
					<DialogHeader>
						<DialogTitle>{t("create")}</DialogTitle>
						<DialogDescription>{t("connectPageHelp")}</DialogDescription>
					</DialogHeader>
					<label htmlFor={pathId} className="grid gap-1">
						{t("path")}
						<Input
							id={pathId}
							name="path"
							placeholder="/"
							maxLength={2048}
							disabled={pending}
						/>
					</label>
					<label className="project-list-checkbox" htmlFor={subpagesId}>
						<Checkbox
							id={subpagesId}
							name="includeSubpages"
							disabled={pending}
						/>
						{t("includeSubpages")}
					</label>
					{error && (
						<p role="alert" className="text-destructive">
							{t(error)}
						</p>
					)}
					<DialogFooter>
						<Button
							variant="secondary"
							disabled={pending}
							onClick={() => setOpen(false)}
						>
							{t("cancelPageAction")}
						</Button>
						<Button type="submit" disabled={pending}>
							{t(pending ? "saving" : "create")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
