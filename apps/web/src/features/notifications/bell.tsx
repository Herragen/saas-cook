"use client";

import {
	Button,
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@saas-cook/ui";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api-client";

type Notifications = Awaited<
	ReturnType<ReturnType<typeof api>["notifications"]["list"]>
>;

function Feed({ organizationId }: { organizationId: string }) {
	const t = useTranslations("Notifications.Feed");
	const format = useFormatter();
	const title = useRef<HTMLHeadingElement>(null);
	const [items, setItems] = useState<Notifications>();
	const [busy, setBusy] = useState<string>();
	const [failure, setFailure] = useState<"load" | "read">();

	async function markRead(id: string, button: HTMLButtonElement) {
		if (busy) return;
		setBusy(id);
		setFailure(undefined);
		try {
			await api().notifications.markRead({ organizationId, id });
			if (
				document.activeElement === button ||
				(button.isConnected && document.activeElement === document.body)
			)
				button.closest("li")?.focus();
			setItems((current) =>
				current?.map((item) =>
					item.id === id ? { ...item, read: true } : item,
				),
			);
		} catch {
			setFailure("read");
		} finally {
			setBusy(undefined);
		}
	}

	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		void attempt;
		let active = true;
		void api()
			.notifications.list({ organizationId })
			.then((result) => {
				if (active) setItems(result);
			})
			.catch(() => {
				if (active) setFailure("load");
			});
		return () => {
			active = false;
		};
	}, [organizationId, attempt]);

	return (
		<DialogContent
			className="grid gap-5 bg-card text-card-foreground sm:max-w-lg"
			showCloseButton={false}
			onOpenAutoFocus={(event) => {
				event.preventDefault();
				title.current?.focus();
			}}
		>
			<DialogHeader className="text-left">
				<DialogTitle tabIndex={-1} ref={title}>
					{t("title")}
				</DialogTitle>
				<DialogDescription>{t("description")}</DialogDescription>
			</DialogHeader>
			{failure === "load" ? (
				<div className="grid justify-items-start gap-3">
					<p role="alert" className="text-sm text-destructive">
						{t("loadFailed")}
					</p>
					<Button
						variant="secondary"
						onClick={() => {
							setFailure(undefined);
							setAttempt(attempt + 1);
						}}
					>
						{t("retry")}
					</Button>
				</div>
			) : !items ? (
				<p role="status" className="text-sm text-muted-foreground">
					{t("loading")}
				</p>
			) : items.length === 0 ? (
				<p role="status" className="text-sm text-muted-foreground">
					{t("empty")}
				</p>
			) : (
				<ul className="divide-y divide-border rounded-md border border-border">
					{items.map((item) => (
						<li key={item.id} tabIndex={-1} className="grid gap-2 px-4 py-3">
							<p className="text-sm font-medium">{t("bulkCompleted")}</p>
							<p className="text-sm text-muted-foreground">
								<time dateTime={item.createdAt}>
									{format.dateTime(new Date(item.createdAt), {
										dateStyle: "medium",
										timeStyle: "short",
									})}
								</time>
							</p>
							{item.read ? (
								<p className="text-sm text-muted-foreground" role="status">
									{t("read")}
								</p>
							) : (
								<Button
									variant="secondary"
									className="justify-self-start"
									disabled={Boolean(busy)}
									onClick={(event) =>
										void markRead(item.id, event.currentTarget)
									}
								>
									{t("markRead")}
								</Button>
							)}
						</li>
					))}
				</ul>
			)}
			{failure === "read" && (
				<p role="alert" className="text-sm text-destructive">
					{t("readFailed")}
				</p>
			)}
			<DialogFooter>
				<DialogClose asChild>
					<Button variant="secondary">{t("close")}</Button>
				</DialogClose>
			</DialogFooter>
		</DialogContent>
	);
}

/**
 * Opens the signed-in user's notification feed for the current organization.
 * @param props - Organization ID used by the notification service to authorize and scope requests.
 * @returns A bell button and the associated on-demand notification dialog.
 */
export function NotificationBell({
	organizationId,
}: {
	organizationId: string;
}) {
	const t = useTranslations("Notifications.Feed");
	const [open, setOpen] = useState(false);
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<Button
					type="button"
					size="icon"
					variant="ghost"
					aria-label={t("title")}
				>
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.5"
						aria-hidden="true"
					>
						<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
					</svg>
				</Button>
			</DialogTrigger>
			{open && <Feed organizationId={organizationId} />}
		</Dialog>
	);
}
