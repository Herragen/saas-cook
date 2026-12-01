"use client";

import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	Input,
} from "@saas-cook/ui";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { identityClient } from "../lib/identity-client";
import { IdentityRequestError, identityRequest } from "../lib/identity-request";

type Requirement = "identity" | "mfa" | "passkey" | "authenticator";

/**
 * Runs the selected identity challenge in a modal and returns control to the pending form.
 * @param props - Required assurance, original action to refocus, and callbacks for cancel or verification.
 * @returns A keyboard-accessible dialog, or nothing when no challenge is pending.
 * Callers must submit protected operations through their normal server-side checks.
 */
export function ReauthenticationDialog({
	requirement,
	returnFocus,
	onCancel,
	onVerified,
}: {
	requirement: Requirement | null;
	returnFocus?: HTMLElement | null;
	onCancel: () => void;
	onVerified: () => void;
}) {
	const { data, isPending, refetch } = identityClient.useSession();
	const t = useTranslations("FeatureUi.reauthentication");
	const locale = useLocale();
	const input = useId();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [emailSent, setEmailSent] = useState(false);
	const [recovery, setRecovery] = useState(false);
	const [password, setPassword] = useState(false);
	const emailStarted = useRef<{ sessionId: string; userId: string }>(null);
	const authenticated = data?.session as { mfa?: boolean } | undefined;
	const showIdentity = requirement === "identity";
	const showFactor = requirement !== "passkey" && data?.user.twoFactorEnabled;

	const passwordInput = useRef<HTMLInputElement>(null);
	const codeInput = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (password) passwordInput.current?.focus();
	}, [password]);

	function close(verified: boolean) {
		setError("");
		setEmailSent(false);
		setRecovery(false);
		setPassword(false);
		emailStarted.current = null;
		if (verified) onVerified();
		else onCancel();
	}

	async function verify(work: () => Promise<unknown>, emailOnly = false) {
		if (busy || !data) return;
		setBusy(true);
		setError("");
		try {
			await work();
			if (!emailOnly) {
				await refetch();
				close(true);
			}
		} catch (failure) {
			const status = (failure as { status?: number }).status;
			const session =
				status === 401
					? await identityClient.getSession().catch(() => null)
					: null;
			const expired =
				session &&
				!session.data &&
				(!session.error || session.error.status === 401);
			setError(
				t(status === 429 ? "rateLimited" : expired ? "expired" : "failed"),
			);
		} finally {
			setBusy(false);
		}
	}

	function submit(event: FormEvent<HTMLFormElement>, path: string) {
		event.preventDefault();
		const form = event.currentTarget;
		const values = Object.fromEntries(new FormData(form));
		form.reset();
		void verify(() => identityRequest(path, values));
	}

	function sendEmail() {
		if (!data) return;
		void verify(async () => {
			emailStarted.current = {
				sessionId: data.session.id,
				userId: data.user.id,
			};
			await identityRequest("sign-in/magic-link", {
				email: data.user.email,
				locale,
			});
			setEmailSent(true);
		}, true);
	}

	function continueAfterEmail() {
		void verify(async () => {
			const started = emailStarted.current;
			const current = (await identityClient.getSession()).data;
			if (
				!started ||
				current?.user.id !== started.userId ||
				current.session.id === started.sessionId
			)
				throw new IdentityRequestError(400);
		});
	}

	return (
		<Dialog
			open={requirement !== null}
			onOpenChange={(open) => {
				if (!open && !busy) close(false);
			}}
		>
			<DialogContent
				className="sm:max-w-md"
				showCloseButton={false}
				onInteractOutside={(event) => event.preventDefault()}
				onCloseAutoFocus={(event) => {
					if (returnFocus?.isConnected) {
						event.preventDefault();
						returnFocus.focus();
					}
				}}
			>
				<DialogTitle>{t("title")}</DialogTitle>
				<DialogDescription>
					{t(
						requirement === "passkey"
							? "passkeyRequired"
							: showIdentity
								? "identityRequired"
								: "mfaRequired",
					)}
				</DialogDescription>
				{showFactor && (
					<form
						aria-busy={busy}
						className="grid gap-3"
						onSubmit={(event) =>
							submit(
								event,
								recovery
									? "two-factor/verify-backup-code"
									: "two-factor/verify-totp",
							)
						}
					>
						<label htmlFor={input}>
							{t(recovery ? "recoveryCode" : "code")}
						</label>
						<Input
							key={String(recovery)}
							ref={codeInput}
							id={input}
							name="code"
							required
							disabled={busy}
							autoComplete={recovery ? "off" : "one-time-code"}
							inputMode={recovery ? "text" : "numeric"}
						/>
						<div className="flex flex-wrap gap-2">
							<Button disabled={busy} type="submit">
								{t("verify")}
							</Button>
							<Button
								disabled={busy}
								type="button"
								variant="secondary"
								onClick={() => {
									setRecovery(!recovery);
									requestAnimationFrame(() => codeInput.current?.focus());
								}}
							>
								{t(recovery ? "useAuthenticator" : "useRecovery")}
							</Button>
						</div>
					</form>
				)}
				{password && showIdentity && (
					<form
						className="grid gap-3"
						onSubmit={(event) => submit(event, "reauthenticate/password")}
					>
						<label htmlFor={`${input}-password`}>{t("password")}</label>
						<Input
							id={`${input}-password`}
							ref={passwordInput}
							name="password"
							type="password"
							autoComplete="current-password"
							required
							disabled={busy}
						/>
						<Button disabled={busy} type="submit">
							{t("verify")}
						</Button>
					</form>
				)}
				{emailSent && <p role="status">{t("emailSent")}</p>}
				{busy && <p role="status">{t("working")}</p>}
				{(error || (!data && !isPending)) && (
					<p role="alert" className="text-destructive">
						{error || t("expired")}
					</p>
				)}
				<div className="flex flex-wrap gap-2">
					{requirement !== "authenticator" && (
						<Button
							variant="secondary"
							disabled={busy || !data}
							onClick={() =>
								void verify(async () => {
									const result = await identityClient.signIn.passkey({
										fetchOptions: {
											headers: { "x-saas-cook-reauthenticate": "1" },
										},
									});
									if (result.error)
										throw new IdentityRequestError(result.error.status);
								})
							}
						>
							{t("passkey")}
						</Button>
					)}
					{showIdentity &&
						data &&
						!data.user.twoFactorEnabled &&
						!authenticated?.mfa && (
							<>
								{!password && (
									<Button
										variant="secondary"
										disabled={busy}
										onClick={() => setPassword(true)}
									>
										{t("usePassword")}
									</Button>
								)}
								<Button
									variant="secondary"
									disabled={busy}
									onClick={emailSent ? continueAfterEmail : sendEmail}
								>
									{t(emailSent ? "emailContinue" : "email")}
								</Button>
							</>
						)}
					<Button variant="ghost" disabled={busy} onClick={() => close(false)}>
						{t("cancel")}
					</Button>
				</div>
				{requirement === "authenticator" && !showFactor && (
					<p role="status">{t("authenticatorUnavailable")}</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
